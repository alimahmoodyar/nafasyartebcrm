"""Exercise the actual Tk buttons against two sequential Cortex-M0 simulations."""
import os, sys, runpy, time, threading, traceback, tkinter as tk, subprocess
from pathlib import Path
from dataclasses import replace

root = Path(os.environ['HN_O213_HEX']).resolve().parents[1]
package = Path(os.environ['HN_PANEL_DIR'])
bridge = runpy.run_path(str(package / 'bridge.pyw'))
folder = bridge['panel_files'](package)
sys.path[:0] = [str(folder), str(root / 'Panel-2.13.0'), str(root / 'tests')]
import desk, probe, emulator

def blocked(*args, **kwargs):
    raise AssertionError('No real hardware in fixture')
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
            self.app = next(k for k,v in probe.PREVIOUS.items() if v == '107')

    def install(self, board, stop):
        board.allow()
        assert board.empty
        self.installs += 1
        super().install(board, stop)

    def erase_install(self, board, stop, confirmation):
        board.allow_erase()
        assert confirmation == board.uid.hex()[:8].upper()
        assert self.app in probe.PREVIOUS
        self.erases += 1
        self.app = probe.BLANK
        self.a.write(probe.BASE, b'\xff'*32768)
        self.install(self.inspect(), stop)
        return self.inspect()

class Adapter:
    def __init__(self, sn):
        self.target = current[0]
        self.sn = sn
        assert self.target.sn == sn
    def __getattr__(self, name):
        return getattr(self.target, name)
    def erase_install(self, *args):
        return self.target.erase_install(*args)

desk.Probe = Adapter
desk.inventory = lambda: [(1,current[0].sn,False)]
desk.simpledialog.askstring = lambda *a, **k: answers.pop(0)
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
        assert self.bench and self.can_start and self.board.empty and not a.writes
        if os.environ.get('HN_213_GATEWAY')=='1':
            self.start.invoke()
            yield from self.idle(True)
            detail=self.note['text']
            assert 'HTTP 403' in detail and 'مجوز سنسور' in detail, detail
            assert 'private text' not in detail and 'session=' not in detail
            assert self.stage==7 and not a.installs and not a.writes and not a.erases
            self.start.invoke()
            yield from self.idle()
            assert self.can_start and self.board.empty
            print('PASS 403 in real panel, no write, no automatic retry',flush=True)
        self.start.invoke()
        yield from self.idle()
        assert self.stage==6 and a.writes==[0,1,2] and self.board.active()[0]==1
        assert a.installs==1 and len(self.series)>2
        print('PASS blank start, R2.13, display, automatic 21/96, readback',flush=True)
        self.buttons['live'].invoke()
        while len(self.series)<3:yield
        self.start.invoke()
        yield from self.idle()
        assert a.writes==[0,1,2] and self.board.active()[0]==1
        a.n=0
        self.buttons['redo'].invoke()
        yield from self.idle()
        assert self.stage==6 and self.board.active()[0]==2 and a.installs==1
        assert a.writes==[0,1,2]*2
        print('PASS read-only view, recalibrate, no reinstall',flush=True)
        b=current[0]=Sim(2902)
        self.start.invoke()
        yield from self.idle()
        assert not self.can_start and not b.erases and not b.writes
        self.buttons['erase'].invoke()
        assert not b.erases and not answers
        answers.append(b.uid.hex().upper()[:8])
        self.buttons['erase'].invoke()
        yield from self.idle()
        assert b.erases==1 and self.can_start and b.installs==1
        b.fault='unplug'
        self.start.invoke()
        yield from self.idle(True)
        assert self.stage==7 and b.writes==[0],(self.stage,b.writes,self.note['text'])
        print('PASS 107 cancel/wrong UID/confirmed erase, USB interrupted after air',flush=True)
        b.fault=''
        b.n=0
        b.boot()
        self.start.invoke()
        yield from self.idle()
        assert self.can_start
        self.start.invoke()
        yield from self.idle()
        assert self.stage==6 and self.board.active()[0]==1
        assert b.writes==[0,0,1,2] and b.installs==b.erases==1 and self.board.uid!=a.uid
        seen.append('ok')
        print('PASS reconnect, 2nd chip, no replay, final readback',flush=True)
desk.Desk=TestDesk
sys.argv[1]='hn-o213://open/'+sys.argv[1]
bridge['main']()
assert seen==['ok']
