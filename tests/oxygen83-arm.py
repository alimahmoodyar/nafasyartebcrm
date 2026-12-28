"""Invoke the test-only agent against two emulated R2.8 targets. No USB."""
from pathlib import Path
import base64, json, os, struct, subprocess, sys
exe = str(Path(sys.argv[1]).resolve())
os.chdir(sys.argv[2])
arm = Path('verify_r28.py').read_text(encoding='utf8').split('def stage(')[0]
for num, xs, refs, gain in [(0x111117,[1010,1610,1670],[2075,9250,9600],1011),
                            (0x222228,[1030,1630,1680],[2065,8940,9475],994)]:
 d = {}
 exec(arm,d)
 d['boot'](num)
 uid=d['read'](d['uid'],12).hex()
 def settle(x):
  for _ in range(56):d['sample'](x,270)
 x=xs[0]
 settle(x)
 ops=[]
 state={'late':True,'cut':False,'corrupt':False}
 initial=d['read'](0x08006000,0x1400)
 with subprocess.Popen([exe,'--arm83'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,errors='replace') as p:
  def send(s):
   p.stdin.write(s+'\n')
   p.stdin.flush()
  def task(op,expect='ok',**data):
   w=d['word']
   if op=='live':
    d['sample'](x,270)
    send(op)
   else:
    t=dict(uid=uid,run='test',hash='abc',channel='lab',image='40add4118342e14b81716b42f2d3c38b34043b12f57ab3eef7276e49af75d6b1',
      op=op,token=w(60),generation=w(5),checksum=w(38)&2047 if op=='gain' else w(38))
    t.update(data)
    send(json.dumps(t))
   while True:
    line=p.stdout.readline().strip()
    if line.startswith('RESULT '):
     r=json.loads(line[7:])
     if op=='live':
      if expect!='ok':
       assert r.get('fault')==expect,r
       return
      assert r['words'][8]==w(8) and r['uid']==uid
      return r['words']
     assert r['receipt']['status']==expect,(op,r,w(59),w(9),w(38),w(61))
     return r['receipt']
    if line=='ERASE':
     assert op=='reflash' and data['eraseUid']==uid
     # Simulate the verified application and blank settings after the CLI phase.
     d['write'](0x08006000,bytes([255])*8192)
     d['boot'](num)
     settle(x)
     send('OK')
    elif line.startswith('R '):
     if state.pop('usb',False):
      send('drop')
      continue
     _,a,n=line.split()
     a,n=int(a),int(n)
     if a==0x40015800:b=struct.pack('<I',0x444)
     elif a==0x1ffff7cc:b=struct.pack('<I',32)
     elif a==0x1ffff7ac and state['corrupt']:b=bytes(12)
     else:b=d['read'](a,n)
     send(base64.b64encode(b).decode())
    elif line.startswith('W '):
     fields=list(map(int,line[2:].split(',')))
     if state['late']:
      d['sample'](x,270)
      state['late']=False
     if state.pop('before',False):
      send('lost')
      continue
     ops.append(fields[0])
     d['write'](0x20000fc0,struct.pack('<11I',*fields))
     d['call']('o2_service')
     for _ in range(56 if fields[0] in (2,5) else 5):d['sample'](x,270)
     send('lost' if state['cut'] else 'OK')
    else:raise ValueError(line)
  try:
   task('connect')
   task('live')
   state['usb']=True
   task('live','usb')
   task('live')
   task('live')
   state['corrupt']=True
   task('capture','failed',index=0,reference=refs[0])
   state['corrupt']=False
   assert not ops
   state['late']=False
   state['before']=True
   task('capture','unknown',index=0,reference=refs[0])
   task('capture','unknown',index=0,reference=refs[0])
   assert not ops
   task('connect')
   assert task('live')[6]==0
   for j in [0,1,1,2]:
    x=xs[j]
    settle(x)
    if j==1 and len(ops)==1:state['late']=True
    if j in (0,2):
     state['cut']=True
     task('capture','unknown',index=j,reference=refs[j])
     count=len(ops)
     task('capture','unknown',index=j,reference=refs[j])
     assert len(ops)==count
     state['cut']=False
     task('connect')
     table=task('live')
     assert table[48:51]==[1,j,refs[j]]
     assert table[6]&(1<<j) and table[23+6*j]==refs[j]
    else:task('capture',index=j,reference=refs[j])
   assert d['word'](6)==7 and ops==[1]*5,ops
   task('finish','failed',gain=1101,estimate=refs[-1]/100)
   assert ops==[1]*5
   partial=num==0x222228
   report=task('finish','partial' if partial else 'ok',gain=gain,estimate=88 if partial else refs[-1]/100)
   assert report['points']==refs
   banks=d['read'](0x08007800,2048)
   if partial:
    assert ops[-1]==2 and d['word'](38)&2047==1000
    settle(x)
    report=task('gain',gain=gain,estimate=refs[-1]/100)
   assert report['gain']==gain and ops==[1]*5+[2,5]
   d['boot'](num)
   settle(x)
   task('connect')
   b=task('live')
   assert b[38]&2047==gain and b[23:36:6]==refs
   task('gain',gain=gain,estimate=refs[-1]/100)
   assert ops.count(5)==1
   state['cut']=True
   task('gain','unknown',gain=gain+1,estimate=refs[-1]/100)
   task('gain','unknown',gain=gain+1,estimate=refs[-1]/100)
   assert ops.count(5)==2 and banks==d['read'](0x08007800,2048)
   assert initial==d['read'](0x08006000,0x1400)
   state['cut']=False
   x=xs[0]
   task('reflash',eraseUid=uid)
   b=task('live')
   assert b[5]==0 and b[6]==0
   task('capture',index=0,reference=refs[0])
   assert task('live')[6]==1
   print('PASS ARM, USB reconnect and calibration after reflash',uid,refs,gain,'partial recovery' if partial else 'single submit','disconnect before and after capture, readback, restart, UID mismatch, late sample, no replay after lost reply')
  finally:p.stdin.close()
