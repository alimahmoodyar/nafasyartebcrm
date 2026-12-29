"""Interactive user process. No service credentials, downloaded code or persistent HEX."""
import base64
import hashlib
import re
import runpy
import sys
import tempfile
import threading
import io
from pathlib import Path

FILES = {
    'cycle.py': 'c172afc28eb695fcde46d7d68bc75b53bee3e389c61409c92a18fdf92c30427d',
    'desk.py': '9ba9418c1a0950b3ccebfab27dc5f11818a40367240635d6ea8ae7ff087dc764',
    'Panel.pyw': '02a92063ccfb22e55243cb9a94b3114eaedc1f4ab485db742ab1459703b0409f',
    'probe.py': 'a694156de489da83c92f203bbbb7a35865392ed4f18eb3e31df6ad95a4bc0471',
    'station.py': 'a865f909fb95e9968c01d91dfa24f03ec7dc534657e2f5586b937c8b68b7b378',
}


def panel_files(root):
    folder = root / 'Panel-2.13.0'
    for name, expected in FILES.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != expected:
            raise ValueError('فایل پنل با نسخهٔ ۲.۱۳ مطابقت ندارد')
    return folder


# Offline prompts are observers only. The Tk thread never waits for a sound
# device, a file, or the end of an announcement.
class VoiceGuide:
    def __init__(self):
        from queue import SimpleQueue
        self.commands = SimpleQueue()
        try:
            threading.Thread(target=self._worker, daemon=True).start()
        except RuntimeError:
            self.commands = None

    def say(self, *clips, replace=False):
        if self.commands is not None:
            self.commands.put((replace, clips))

    def close(self):
        if self.commands is not None:
            self.commands.put(None)

    def _worker(self):
        try:
            import ctypes as c
            play = c.WinDLL('winmm').PlaySoundW
            play.argtypes = [c.c_wchar_p, c.c_void_p, c.c_uint]
            play.restype = c.c_int
            self._stream(play, Path(__file__).resolve().parent / 'voice-fa')
        except Exception:
            # The isolated runtime can be used without audio support.
            self.commands = None

    def _stream(self, play, folder):
        import time
        import wave
        from queue import Empty
        pending = []
        end = None
        while True:
            try:
                cmd = self.commands.get(timeout=None if end is None else max(0, end-time.monotonic()))
                if cmd is None or cmd[0]:
                    pending.clear()
                    if end is not None:
                        play(None, None, 0)
                        end = None
                if cmd is None:
                    return
                pending.extend(cmd[1])
            except Empty:
                end = None
            while pending and end is None:
                path = str(folder / f'{pending.pop(0):02}.wav')
                try:
                    with wave.open(path, 'rb') as wav:
                        seconds = wav.getnframes() / wav.getframerate()
                    # SND_FILENAME | SND_ASYNC | SND_NODEFAULT
                    if play(path, None, 0x20003):
                        end = time.monotonic() + seconds + 0.12
                except (OSError, EOFError, wave.Error, ValueError):
                    continue


# Pinned desk.py stages -> clip numbers (program, air, switch, high, save, verified).
PHASE_AUDIO = {1: 3, 2: 4, 3: 5, 4: 6, 5: 7, 6: 8}


def failure_prompts(stage, message, mode):
    if message == 'پروگرامر هدف را از فهرست انتخاب کنید':
        return (16,)
    if message == 'پروگرامر با شناسه یکتا پیدا نشد':
        return (1,)
    if message.startswith(('مشکوک به اختلال مسیر صوتی', 'سه پرش برگشتی', 'افت پایدار بیش از')):
        return (14,)
    lost = any(s in message for s in ('قطع USB', 'ارتباط قطع شد', 'پاسخ USB از ST-LINK',
                                      'اتصال به ST-LINK انتخابی برقرار نشد', 'ارتباط با تراشه برقرار نشد'))
    if stage == 5:
        return (15, 12) if lost else (15,)
    if lost:
        return (1,) if not mode else (12,)
    return ()


def with_voice(base, unknown):
    class GuidedDesk(base):
        def __init__(self, *args, **kwargs):
            self.voice = VoiceGuide()
            self.spoken = set()
            self.failed_stage = None
            super().__init__(*args, **kwargs)
            self.root.bind('<Destroy>', self._close_voice, add='+')

        def _close_voice(self, event):
            if event.widget is self.root:
                self.voice.close()

        def reset(self):
            self.spoken.clear()
            self.voice.say(replace=True)
            super().reset()

        def ready(self, erased=False):
            super().ready(erased)
            if self.busy or self.mode == 'live':
                return
            if self.can_start:
                self.voice.say(2)
            elif str(self.buttons['redo']['state']) == 'normal':
                self.voice.say(11)

        def action(self, mode):
            if (mode != 'erase' or self.busy or self.checking or
                    str(self.buttons['erase']['state']) != 'normal'):
                return super().action(mode)
            # Speak only while the original confirmation is open.
            clips = (10, 9) if isinstance(self.board, unknown) else (10,)
            self.voice.say(*clips, replace=True)
            try:
                return super().action(mode)
            finally:
                self.voice.say(replace=True)

        def close(self):
            self.voice.say(replace=True)
            return super().close()

        def press(self):
            if self.busy:
                self.voice.say(replace=True)
            return super().press()

        def step(self, i, progress):
            if i == 7:
                self.failed_stage = self.stage
            super().step(i, progress)

        def drain(self):
            super().drain()
            if self.failed_stage is not None:
                # The original drain sets the explanation after the error step.
                clips = failure_prompts(self.failed_stage, self.note['text'], self.mode)
                if clips != (14,) or 14 not in self.spoken:
                    self.voice.say(*clips, replace=True)
                self.failed_stage = None

        def display(self, i, note, kw):
            super().display(i, note, kw)
            if self.mode == 'live' or (self.stop.is_set() and i != 6):
                return
            # One announcement per phase, even on repeated frames/retries.
            if i in PHASE_AUDIO and i not in self.spoken:
                self.spoken.add(i)
                self.voice.say(PHASE_AUDIO[i], replace=i in (3, 5))
            warning = kw.get('warning')
            if warning and 14 not in self.spoken:
                self.spoken.add(14)
                self.voice.say(14)
            elif note == 'روند سیگنال هنوز پایدار نیست' and (i, 13) not in self.spoken:
                self.spoken.add((i, 13))
                self.voice.say(13)
    return GuidedDesk


class Session:
    def __init__(self, pipe):
        self.pipe = pipe
        self.reader = io.BufferedReader(pipe)
        self.lock = threading.Lock()

    def send(self, line):
        self.pipe.write((line + '\n').encode('ascii'))
        self.pipe.flush()

    def ask(self, line):
        self.send(line)
        result = self.reader.readline(1500000)
        if not result.endswith(b'\n'):
            raise ValueError('ارتباط با واسط هم‌نفس قطع شد')
        return result.rstrip(b'\n')

    def execute(self, op, board, fn):
        with self.lock:
            return self.transaction(op, board, fn)

    def transaction(self, op, board, fn):
        import probe
        reply = self.ask(op + ' ' + board.uid.hex())
        if reply.startswith(b'DENIED '):
            reason = base64.b64decode(reply[7:], validate=True).decode('utf-8')
            raise ValueError(reason)
        if reply == b'DENIED':
            raise ValueError('مجوز یا فایل R2.13 دریافت نشد. صفحهٔ هم‌نفس را بررسی کنید')
        before = probe.ROOT
        try:
            with tempfile.TemporaryDirectory() as work:
                probe.ROOT = Path(work)
                path = probe.ROOT / 'Proj' / 'O2_K6_2PT_R2_13.hex'
                path.parent.mkdir()
                path.write_bytes(base64.b64decode(reply, validate=True))
                probe.image()
                result = fn()
        except Exception as error:
            try:
                self.ask('FAILED' if op in ('erase213','install213') and 'تطبیق برنامه ناموفق' in str(error) else 'UNKNOWN')
            except (OSError, ValueError):
                pass
            raise
        finally:
            probe.ROOT = before
        # The panel has already verified the physical result. A lost
        # server acknowledgement must never repeat or undo that operation.
        try:
            self.ask('DONE')
        except (OSError, ValueError):
            pass
        return result

    def bind(self, desk):
        original_run, base = desk.run, desk.Probe
        session = self

        def run(port, board, stop, publish, *args, **kwargs):
            blank = board.empty
            op = 'redo213' if kwargs.get('recalibrate') is not None else ('install213' if blank else 'auto213')

            def observed(stage, message, **data):
                # station.run publishes this board only after verify_install.
                if blank and stage == 2 and 'board' in data:
                    if data['board'].uid != board.uid or session.ask('INSTALLED') != b'OK':
                        raise ValueError('تأیید ثبت محلی نصب نرسید. وضعیت سنسور را بررسی کنید.')
                publish(stage, message, **data)

            return session.execute(op, board, lambda: original_run(port, board, stop, observed, *args, **kwargs))

        import probe

        class UnknownFirmware(probe.Board):
            # Only a complete, successfully inspected sensor can reach this path.
            # No entry in PREVIOUS and no implicit installation or calibration.
            name = 'نسخه ناشناخته'
            needs_erase_offer = True

            def allow(self):
                raise probe.Stop('نسخه ناشناخته است. ابتدا پاک‌سازی و نصب را تأیید کنید.')

            def allow_erase(self):
                # Preserve the pinned panel's identity and protection checks
                # independently of the display name for unknown applications.
                probe.serial(self.sn)
                probe.check(len(self.uid) == 12 and self.uid not in (bytes(12), b'\xff'*12)
                            and len(self.settings) == 8192, 'هویت سنسور تأیید نشد')
                probe.check(self.options[:2] == b'\xaa\x55' and self.options[8::2] == b'\xff'*4,
                            'حفاظت حافظه مانع عملیات است')

        class ManagedProbe(base):
            def inspect(self):
                board = super().inspect()
                if board.app in (probe.HASH, probe.BLANK) or board.app in probe.PREVIOUS:
                    return board
                return UnknownFirmware(board.uid, board.sn, board.app, board.settings,
                                       board.options, board.factory)

            def erase_install(self, board, stop, confirmation):
                erase = super().erase_install
                return session.execute('erase213', board, lambda: erase(board, stop, confirmation))

        desk.run, desk.Probe = run, ManagedProbe
        desk.Desk = with_voice(desk.Desk, UnknownFirmware)


def connect(run):
    # The interactive account may read/write but may not create pipe instances.
    # Ask for data rights only, without GENERIC_WRITE (which includes APPEND).
    import ctypes as c
    import msvcrt
    import os
    from ctypes import wintypes as w
    kernel = c.WinDLL('kernel32', use_last_error=True)
    create = kernel.CreateFileW
    create.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, w.LPVOID, w.DWORD, w.DWORD, w.HANDLE]
    create.restype = w.HANDLE
    name = r'\\.\pipe\HamNafas213-' + run
    handle = create(name, 0x100003, 0, None, 3, 0x100000, None)
    if handle == w.HANDLE(-1).value:
        raise c.WinError(c.get_last_error())
    try:
        fd = msvcrt.open_osfhandle(handle, os.O_RDWR | os.O_BINARY)
    except Exception:
        kernel.CloseHandle(w.HANDLE(handle))
        raise
    return os.fdopen(fd, 'r+b', buffering=0)


def main():
    if len(sys.argv) != 2:
        return
    match = re.fullmatch(r'hn-o213://open/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/?', sys.argv[1])
    if not match:
        return
    root = Path(__file__).resolve().parent
    folder = panel_files(root)
    sys.path.insert(0, str(folder))
    import desk, probe
    bundled = root.parent / 'ST-2.24' / 'bin' / 'STM32_Programmer_CLI.exe'
    if not Path(probe.prog).exists() and bundled.is_file():
        probe.prog = str(bundled)
    with connect(match[1]) as pipe:
        channel = Session(pipe)
        if channel.ask('HELLO213') != b'OK':
            return
        channel.bind(desk)
        sys.argv = [str(folder / 'Panel.pyw'), '--bench']
        runpy.run_path(sys.argv[0], run_name='__main__')
        with channel.lock:
            channel.send('CLOSE')


if __name__ == '__main__':
    main()
