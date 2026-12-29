"""Exercise the actual Tk buttons against two sequential Cortex-M0 simulations."""
import os, sys, runpy, time, threading, traceback, tkinter as tk, subprocess
from pathlib import Path
from dataclasses import replace
from types import SimpleNamespace

root = Path(os.environ['HN_O213_HEX']).resolve().parents[1]
package = Path(os.environ['HN_PANEL_DIR'])
bridge = runpy.run_path(str(package / 'bridge.pyw'))
folder = bridge['panel_files'](package)
sys.path[:0] = [str(folder), str(root / 'Panel-2.13.0'), str(root / 'tests')]
import desk, probe, emulator

# Record dispatch at the last boundary before Windows audio. Never use speakers
# or an online voice service in the two-chip fixture.
cues = []
class RecordGuide:
    def say(self, *numbers, replace=False):
        cues.extend(numbers)
    def close(self):
        pass
bridge['with_voice'].__globals__['VoiceGuide'] = RecordGuide

def expect(*numbers):
    assert cues == list(numbers), (cues, numbers)
    cues.clear()

def blocked(*args, **kwargs):
    raise AssertionError('No real hardware in fixture')
native = probe.Probe
unknown = os.environ.get('HN_213_UNKNOWN', os.environ.get('HN_213_GATEWAY')) == '1'
probe.ro = probe.inventory = probe.Probe = blocked
subprocess.run = blocked
probe.ROOT = package
seen = []
current = [None]
class Sim(emulator.Demo):
    def __init__(self, number):
        super().__init__(number)
        self.installs = self.erases = 0
        if number == 2902:
            if unknown:
                self.app = probe.digest(b'unlisted application')
                self.a.write(probe.BASE+probe.SIZE, b'previous settings')
            else:
                self.app = next(k for k,v in probe.PREVIOUS.items() if v == '107')

    def install(self, board, stop):
        board.allow()
        assert board.empty
        self.installs += 1
        super().install(board, stop)

class Adapter:
    def __init__(self, sn):
        self.target = current[0]
        self.sn = sn
        assert self.target.sn == sn
    def __getattr__(self, name):
        return getattr(self.target, name)
    def inspect(self):
        return self.target.inspect()
    # Exercise the original identity recheck, erase command and post-install
    # readback. Only the programmer transport is substituted for this path.
    erase_install = native.erase_install
    _program = native._program

def simulated_cli(args, **kwargs):
    b = current[0]
    assert args[1:8] == ['-c', 'port=SWD', 'sn='+b.sn, 'freq=950', 'mode=NORMAL', '-e', 'all']
    assert args[8]=='-d' and args[10:]==['-v','-rst']
    assert Path(args[9]).read_bytes() == probe.image()[0]
    assert b.app not in (probe.BLANK,probe.HASH)
    b.erases += 1
    b.app = probe.BLANK
    b.a.write(probe.BASE, b'\xff'*32768)
    b.install(b.inspect(),threading.Event())
    return SimpleNamespace(stdout=('ST-LINK SN : '+b.sn+'\n').encode(),stderr=b'',returncode=0)
probe.subprocess = SimpleNamespace(run=simulated_cli,CREATE_NO_WINDOW=0)

desk.Probe = Adapter
desk.inventory = lambda: [(1,current[0].sn,False)]
def prompt(title, text, **kwargs):
    assert '۳۲ کیلوبایت' in text and 'کالیبراسیون' in text and current[0].uid.hex().upper() in text
    assert ('نسخه ناشناخته' if unknown else '107') in text
    return answers.pop(0)
desk.simpledialog.askstring = prompt
desk.messagebox.askyesno = lambda *a, **k: True
answers = [None, 'incorrect']
current[0] = Sim(2901)
original = desk.Desk
class TestDesk(original):
    def __init__(self, window, *args):
        window.withdraw()
        super().__init__(window, *args)
        self.checks = self.exercise()
        self.until = time.monotonic()+95
        window.after(50, self.tick)
    def tick(self):
        try:
            assert time.monotonic()<self.until, (self.stage, self.head['text'],self.note['text'])
            next(self.checks)
            self.root.after(25,self.tick)
        except StopIteration:
            self.root.destroy()
        except BaseException:
            traceback.print_exc()
            os._exit(2)
    def idle(self, error=False):
        while self.busy or self.checking:
            yield
        if not error:
            assert self.stage!=7, self.note['text']
    def exercise(self):
        yield from self.idle()
        a=current[0]
        expect(2)
        assert self.bench and self.can_start and self.board.empty and not a.writes
        if os.environ.get('HN_213_GATEWAY')=='1':
            self.start.invoke()
            yield from self.idle(True)
            expect()  # grant failure is not a sensor disconnect
            detail=self.note['text']
            assert 'HTTP 403' in detail and 'مجوز سنسور' in detail, detail
            assert 'private text' not in detail and 'session=' not in detail
            assert self.stage==7 and not a.installs and not a.writes and not a.erases
            self.start.invoke()
            yield from self.idle()
            assert self.can_start and self.board.empty
            expect(2)
            print('PASS 403 in real panel, no write, no automatic retry',flush=True)
        self.start.invoke()
        yield from self.idle()
        assert self.stage==6 and a.writes==[0,1,2] and self.board.active()[0]==1
        assert a.installs==1 and len(self.series)>2
        expect(3,4,5,6,7,8)
        print('PASS blank start, R2.13, display, automatic 21/96, readback',flush=True)
        self.buttons['live'].invoke()
        while len(self.series)<3:yield
        self.start.invoke()
        yield from self.idle()
        assert a.writes==[0,1,2] and self.board.active()[0]==1
        expect()  # no calibration cues in live view
        a.n=0
        self.buttons['redo'].invoke()
        yield from self.idle()
        assert self.stage==6 and self.board.active()[0]==2 and a.installs==1
        assert a.writes==[0,1,2]*2
        expect(4,5,6,7,8)
        self.scan()
        yield from self.idle()
        expect(11)
        print('PASS read-only view, recalibrate, no reinstall',flush=True)
        b=current[0]=Sim(2902)
        self.start.invoke()
        yield from self.idle()
        assert not self.can_start and not b.erases and not b.writes
        assert str(self.buttons['erase']['state'])=='normal' and self.buttons['erase']['bg']==desk.RED
        assert self.controls()=={'erase'} and self.board.app==b.app
        expect(10,9) if unknown else expect(10)
        assert 'انصراف' in self.record['text']
        if unknown:
            assert 'نسخه ناشناخته' in self.link['text'] and 'نسخه ناشناخته' in self.head['text']
            assert 'پاک‌سازی' in self.head['text'] and 'کالیبراسیون' in self.warn['text']
            board=self.board
            assert board.settings.startswith(b'previous settings')
            assert self.port.inspect()==board and not board.matches_running(replace(board,uid=bytes(12)))
            for invalid in [dict(uid=bytes(12)),dict(uid=b'\xff'*12),dict(sn=''),dict(settings=b''),
                            dict(options=bytes(16)),dict(options=board.options[:8]+bytes(8))]:
                try:replace(board,**invalid).allow_erase()
                except probe.Stop:pass
                else:raise AssertionError(invalid)
            print('PASS unknown label, erase only, no automatic write, invalid identity and protection rejected',flush=True)
        self.buttons['erase'].invoke()
        expect(10,9) if unknown else expect(10)
        assert 'اشتباه' in self.warn['text']
        assert not b.erases and not answers and not b.installs and not b.writes
        assert self.board==self.port.inspect()
        answers.append(b.uid.hex().upper()[:8])
        self.buttons['erase'].invoke()
        yield from self.idle()
        expect(10,9,3,2) if unknown else expect(10,3,2)
        assert b.erases==1 and self.can_start and b.installs==1
        assert self.board.app==probe.HASH and self.board.uid==b.uid and not b.writes
        assert 'R2.13' in self.head['text'] and not self.board.settings.startswith(b'previous settings')
        print('PASS', 'unknown' if unknown else '107', 'cancel, wrong UID, explicit erase, verified install and ready',flush=True)
        if os.environ.get('HN_213_GATEWAY')=='1':
            # The fixture has cut the network before the first sensor, including this change of UID.
            self.start.invoke()
            yield from self.idle()
            assert self.stage==6 and self.board.active()[0]==1
            assert b.writes==[0,1,2] and b.installs==b.erases==1
            expect(4,5,6,7,8)
            print('PASS offline voice prompts on both sensors',flush=True)
            seen.append('ok')
            print('PASS offline after erase through final two-point readback',flush=True)
            return
        b.fault='unplug'
        self.start.invoke()
        yield from self.idle(True)
        assert self.stage==7 and b.writes==[0],(self.stage,b.writes,self.note['text'])
        assert cues[0:2]==[4,5] and cues[-1]==12 and 8 not in cues, cues
        cues.clear()
        print('PASS USB interrupted after air',flush=True)
        b.fault=''
        b.n=0
        b.boot()
        self.start.invoke()
        yield from self.idle()
        assert self.can_start
        self.start.invoke()
        yield from self.idle()
        assert self.stage==6 and self.board.active()[0]==1
        expect(2,4,5,6,7,8)
        print('PASS voice prompts after interruption and reconnect',flush=True)
        assert b.writes==[0,0,1,2] and b.installs==b.erases==1 and self.board.uid!=a.uid
        seen.append('ok')
        print('PASS reconnect, 2nd chip, no replay, final readback',flush=True)
desk.Desk=TestDesk
sys.argv[1]='hn-o213://open/'+sys.argv[1]
bridge['main']()
assert seen==['ok']
