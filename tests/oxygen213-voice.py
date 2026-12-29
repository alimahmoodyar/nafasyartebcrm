"""Compare the pinned desk with the voice-enabled desk using the same two ARM fixtures."""
import os
import runpy
import subprocess
import sys
import time
import tkinter as tk
from pathlib import Path
from queue import SimpleQueue

root = Path(os.environ["HN_O213_HEX"]).resolve().parents[1]
package = Path(os.environ["HN_PANEL_DIR"])
bridge = runpy.run_path(str(package / "bridge.pyw"))
sys.path[:0] = [str(bridge["panel_files"](package)), str(root / "Panel-2.13.0"), str(root / "tests")]
import desk, emulator, probe

def blocked(*args, **kwargs):
    raise AssertionError("Unexpected hardware access")

subprocess.run = probe.ro = probe.inventory = probe.Probe = blocked
probe.ROOT = root
cues = []

class Recorder:
    def say(self, *clips, replace=False):
        cues.extend(clips)

    def close(self):
        pass

class NoUnknownBoard:
    pass

bridge["with_voice"].__globals__["VoiceGuide"] = Recorder
Guided = bridge["with_voice"](desk.Desk, NoUnknownBoard)

def exercise(view, fault):
    sensor = emulator.Demo(2901 if not fault else 2902, fault=fault)
    desk.inventory = lambda: [(1,sensor.sn,False)]
    desk.Probe = lambda sn: sensor
    window = tk.Tk()
    window.withdraw()
    errors = []
    window.report_callback_exception = lambda *exc: errors.append(exc)
    cues.clear()
    panel = view(window, True)

    def wait():
        until = time.monotonic() + 70
        while panel.busy or panel.checking:
            assert not errors and time.monotonic() < until, errors
            window.update()
            time.sleep(.01)
        assert not errors, errors

    try:
        wait()
        assert panel.can_start
        panel.start.invoke()
        wait()
        result = (panel.stage, panel.note["text"], sensor.writes, sensor.n, sensor.inspect().settings)
        if view is Guided and not fault:
            # Exercise the repeated UI-only 'unstable' event without changing the model.
            panel.reset()
            for _ in range(10):
                panel.display(4, "روند سیگنال هنوز پایدار نیست", {})
            assert cues[-2:] == [6,13] and cues.count(13)==1
            del cues[-2:]
            for rows,clip in (([],1), ([(1,sensor.sn,False),(2,"D"*24,False)],16)):
                desk.inventory = lambda: rows
                panel.scan()
                wait()
                assert panel.stage==7 and cues.pop()==clip
        return result
    finally:
        window.destroy()

for fault in ("", "edge", "unplug", "receipt", "corrupt", "flash"):
    before = exercise(desk.Desk, fault)
    after = exercise(Guided, fault)
    assert before == after, (fault, before[:4], after[:4])
    if not fault:
        assert cues==[2,3,4,5,6,7,8], cues
    else:
        clip = {"edge":14, "unplug":12}.get(fault,15)
        assert after[0]==7 and 8 not in cues and cues.count(clip)==1, (fault, cues, after[:4])
    print("PASS identical stage, message, writes, sample count, settings",fault or "success",cues,flush=True)

# Execute the real audio loop without emitting sound. Test disabled sound hardware,
# absent files, interruption of a pending prompt, and stopping on panel close.
Guide = bridge["VoiceGuide"]
player = Guide.__new__(Guide)
player.commands = SimpleQueue()
calls = []
def silent(path, device, flags):
    calls.append(Path(path).stem if path else "stop")
    return int(bool(path))

folder = Path(__file__).resolve().parents[1] / "tools/board-station/voice-fa"
player.say(10,9)
player.say(3,replace=True)
player.close()
player._stream(silent,folder)
assert calls == ["10","stop","03","stop"], calls
calls.clear()
player.say(99,*range(1,17))
player.close()
player._stream(lambda *args: silent(*args) and 0, folder)
assert calls == [f"{i:02}" for i in range(1,17)]
print("PASS all 16 voice files, missing file, unavailable audio device, cancellation and close")
