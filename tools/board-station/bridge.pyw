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
        except Exception:
            try:
                self.ask('UNKNOWN')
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

        def run(port, board, *args, **kwargs):
            op = 'redo213' if kwargs.get('recalibrate') is not None else 'auto213'
            return session.execute(op, board, lambda: original_run(port, board, *args, **kwargs))

        class ManagedProbe(base):
            def erase_install(self, board, stop, confirmation):
                erase = super().erase_install
                return session.execute('erase213', board, lambda: erase(board, stop, confirmation))

        desk.run, desk.Probe = run, ManagedProbe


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
