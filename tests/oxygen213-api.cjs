// HN_O213_HEX points to the private original. No firmware is checked into this tree.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events');
module.exports=async({db0,load,common,ctx,files,fw,bucket,agent,keys,set})=>{
 const route=load('app/api/board-station/oxygen/managed/route.ts',{...common,'@/lib/training-context':ctx,'@/lib/firmware':fw,'@/lib/firmware-storage':files});
 const url='https://test.local/api/board-station/oxygen/managed';
 const api=(p,authorization)=>route.POST(new Request(url,{method:'POST',headers:authorization?{authorization}:{origin:'https://test.local'},body:JSON.stringify(p)}));
 const get=(role,s='')=>route.GET(new Request(url+'?role='+role+s));
 const ok=async p=>{const r=await p,j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j};
 const deny=async(p,n=403)=>assert.equal((await p).status,n);
 const source=Uint8Array.from(fs.readFileSync(process.env.HN_O213_HEX)),hash=await fw.sha256(source);
 const id='firmware:'+hash,uid='17111100ca0000002f010000',op='board-operator';
 db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'firmware',?,'now')").run(id,JSON.stringify({name:'O2',version:'R2.13',board:'STM32F030K6',deviceModel:'O2-K6T6'}));
 db0.prepare("INSERT INTO firmware_files VALUES(?,?, 'test.hex',?,?,'now','test')").run(id,id,source.length,hash);
 db0.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES('preserve','local:board-operator',?,'oxygen83_result',?,'now')").run(uid,JSON.stringify({version:'R2.8',status:'ok',points:[2100,9000,9600],gain:1010}));
 const history=()=>db0.prepare("SELECT * FROM access_audit WHERE id='preserve'").get();
 const records=()=>db0.prepare("SELECT * FROM records ORDER BY id").all();
 const board=()=>db0.prepare("SELECT * FROM board_station_jobs ORDER BY rowid").all();
 const snapshots=[history(),records(),board()];
 let damaged=true;
 bucket.get=async()=>({arrayBuffer:async()=>damaged?new ArrayBuffer(4):source.buffer});
 const policy={role:'technical',action:'approve',channel:'production',confirm:true,id,hash,revision:0};
 for(const role of ['quality','line-manager','firmware-engineer',op]){set(role);await deny(api({...policy,role}))}
 set('technical');await deny(api(policy),409);damaged=false;
 const v=(await ok(api(policy))).policy.production;
 assert.equal(v.image,'c1ae11de1dd42be653f7101f89e4d510de91c3c91b3a5bf076c140bdcaf87a15');
 const issue={...policy,role:op,action:'issue',agent,uid,run:crypto.randomUUID(),task:{op:'auto213'},revision:1};
 set(op);await deny(api({...issue,task:{op:'finish'}}));await deny(api({...issue,task:{op:'erase213'}}));
 await deny(api({...issue,task:{op:'auto213',gain:1000}}));await deny(api({...issue,channel:'lab'}));
 for(const flags of [[true],[false,true],[false,false,true]]){set(op,...flags);await deny(api(issue))}
 set(op);
 async function grant(task=issue.task){
  const {envelope}=await ok(api({...issue,task}));
  const [secret,u,tag]=crypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(envelope,'base64')).toString().split('|');
  assert.equal(tag,'oxygen213');assert.equal(u,uid);
  return (action,code=issue.run,target=uid)=>api({action,code,uid:target},'Bearer '+secret);
 }
 const rev=await grant();
 set('admin');await ok(api({...policy,revision:1,action:'revoke',role:'admin'}));await deny(rev('authorize'));await deny(rev('prepare213'));
 await ok(api({...policy,revision:2,role:'admin'}));issue.revision=3;
 set(op);const ticket=await grant();
 await deny(ticket('authorize',issue.run,'28222200ca0000002f010000'));await deny(ticket('image'));
 await ok(ticket('authorize'));await deny(ticket('authorize'),409);
 const receipt=points=>ticket('receipt',JSON.stringify({status:'ok',detail:'OK',points}));
 await deny(receipt([2100,9600]));assert.equal(await fw.sha256(await (await ticket('image')).arrayBuffer()),hash);
 await deny(ticket('image'),409);
 await deny(receipt([2100,9000,9600]));await deny(receipt([2200,9600]));
 await ok(receipt([2100,9600]));await ok(receipt([2100,9600]));
 await deny(ticket('receipt',JSON.stringify({status:'unknown',detail:'changed'})),409);
 console.log('PASS production, exact image, roles, preview, revocation, UID, replay, two points, lost ACK');
 const shift={...issue,action:'shift213',uid:undefined,task:undefined};
 const batch=async(opts={})=>{
  const {envelope}=await ok(api({...shift,...opts}));
  const [secret]=crypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(envelope,'base64')).toString().split('|');
  return (action,code,target='')=>api({action,code:typeof code==='string'?code:JSON.stringify(code),uid:target},'Bearer '+secret);
 };
 await deny(api({...shift,channel:'lab'}));await deny(api({...shift,role:'admin'}));
 set('technical');await deny(api(shift));set(op);
 const active=await batch(),runId=shift.run;
 await deny(active('prepare213',{run:'different'}));
 damaged=true;await deny(active('prepare213',{run:runId}),409);damaged=false;
 const prepared=await ok(active('prepare213',{run:runId}));
 assert.equal(await fw.sha256(Buffer.from(prepared.file,'base64')),hash);assert.equal(prepared.seconds,28800);
 await deny(active('prepare213',{run:runId}),409);await deny(active('image',''));await deny(active('authorize',runId));
 assert((await ok(active('status213',runId))).active);
 const cached=await batch();damaged=true;
 assert.equal((await ok(cached('prepare213',{run:runId,cached:hash}))).file,null);damaged=false;
 const job=crypto.randomUUID(),data={job,op:'auto213',elapsed:1,performedAt:'2026-03-19T20:31:00.001Z',points:[2100,9600],status:'ok',detail:'test'};
 const post=(params={},target=uid)=>active('receipt',{...data,...params},target);
 await deny(post({elapsed:prepared.seconds*1000}));await deny(post({points:[2100,9500]}));await deny(post({},'0'.repeat(24)));
 set('technical');await ok(api({...policy,revision:3,action:'revoke'}));
 assert.equal((await ok(active('status213',runId))).active,false);
 await ok(post());await ok(post());await deny(post({status:'unknown',points:null}),409);await deny(post({},'28222200ca0000002f010000'),409);
 await ok(api({...policy,revision:4}));shift.revision=5;
 set(op);
 const summary='&summary=1&from=2026-03-20&to=2026-03-20';
 await deny(get(op,summary));set('technical');await deny(get('technical',summary));set('admin');
 await deny(get('admin','&summary=1&from=2026-02-31&to=2026-03-20'),400);
 const one=(await ok(get('admin',summary))).totals;
 assert.equal(one.calibrated,1);assert.equal(one.programmed,0);assert.equal(one.sensors,1);
 set(op);
 console.log('PASS shift expiry, preflight, cache, revocation, offline ACK, one-use redemption, Tehran date boundary and role isolation');
 if(process.env.HN_213_EXE){
  const gateway=process.env.HN_213_GATEWAY==='1',challenges=new Set(),permitted=new Set();
  let rejected=false,offline=false,lostAck=false,dropped=0;
  let restart;
  const server=require('node:http').createServer(async(req,res)=>{
   try{
    assert.equal(req.url,'/api/board-station/oxygen/managed');assert.ok(req.headers.authorization);
    let b='';for await(const chunk of req)b+=chunk;
    const request=JSON.parse(b);
    if(offline){dropped++;req.socket.destroy();return}
    if(gateway){
     if(request.action==='receipt'&&!req.headers.cookie){
      res.writeHead(307,{Location:req.url,'Set-Cookie':'session=test; Path=/; HttpOnly'});res.end();return;
     }
     if(!req.headers.cookie){
      assert.equal(request.action,'prepare213');assert(!challenges.has(request.code));
      challenges.add(request.code);
      res.writeHead(307,{Location:req.url,'Set-Cookie':'session=test; Path=/; HttpOnly'});res.end();return;
     }
     assert.equal(req.headers.cookie,'session=test');
     if(request.action==='prepare213'){
      assert(challenges.has(request.code)&&!permitted.has(request.code));
      if(!rejected){
       rejected=true;
       res.writeHead(403,{'Content-Type':'application/json'});res.end('{"error":"private text"}');return;
      }
      permitted.add(request.code);
     }
    }
    const r=await api(request,req.headers.authorization);
    const buf=Buffer.from(await r.arrayBuffer());
    if(gateway&&request.action==='prepare213'&&r.status===200)offline=true;
    if(gateway&&request.action==='receipt'&&JSON.parse(request.code).op==='auto213'&&!lostAck){
     assert.equal(r.status,200);lostAck=true;req.socket.destroy();return;
    }
    res.writeHead(r.status,{'content-type':r.headers.get('content-type'),'content-length':buf.length});res.end(buf);
   }catch(e){res.writeHead(500);res.end();console.error(e.message)}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const dir=fs.mkdtempSync(path.join(process.env.TEMP,'hn213-'));
  const child=spawn(process.env.HN_213_EXE,['--desktop213',dir,''+server.address().port],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const run=crypto.randomUUID();
  async function local(action,extra={}){
   child.stdin.write(JSON.stringify({protocol:'HN-O2-213',action:'o213-'+action,run,...extra})+'\n');
   const line=await lines.next();assert(!line.done);return JSON.parse(line.value);
  }
  let panel;
  try{
   assert.equal((await local('open')).phase,'opening');
   assert((await local('open',{run:crypto.randomUUID()})).error);
   panel=spawn(process.env.HN_PY,['-B','tests/oxygen213-panel.py',run],{windowsHide:true,stdio:'inherit'});
   let events=[],closed=false;
   for(let i=0;i<2400;i++){
    await new Promise(f=>setTimeout(f,55));
    const s=await local('state');
    if(s.phase==='closed'){closed=true;break}
    if(panel.exitCode!==null&&panel.exitCode!==0)throw Error('panel exit '+panel.exitCode);
    if(s.phase!=='request')continue;
    assert(!offline,'no browser grant while offline');
    assert.equal(s.op,'shift213');assert(s.multi213);
    const {envelope}=await ok(api({...shift,agent:s.agent,run:s.job}));
    events.push(s.op);await local('grant',{body:s.job,envelope});
   }
   assert(closed);assert.equal(panel.exitCode??(await once(panel,'exit'))[0],0);
   if(gateway){assert(rejected);assert.equal(events.shift(),'shift213')}
   assert.deepEqual(events,['shift213']);
   const flush=()=>local('state',{action:'fixture-flush'});
   await flush();
   if(gateway){
    assert.equal(challenges.size,events.length+1);assert.equal(permitted.size,events.length);
    assert(offline&&dropped>0);
    child.stdin.end();if(child.exitCode==null)await once(child,'exit');
    const files=fs.readdirSync(dir).filter(v=>v.startsWith('o213-')&&v.endsWith('.dat'));
    assert.equal(files.length,5);
    for(const f of files)assert(!fs.readFileSync(path.join(dir,f)).includes(Buffer.from('status')));
    // Simulate process loss just before rename of a fully flushed encrypted result.
    const orphan=path.join(dir,files.find(f=>f.endsWith('-1.dat')));
    fs.renameSync(orphan,orphan+'.tmp');
    offline=false;
    restart=spawn(process.env.HN_213_EXE,['--desktop213',dir,''+server.address().port],{windowsHide:true,stdio:['pipe','pipe','inherit']});
    const replyLines=require('node:readline').createInterface({input:restart.stdout})[Symbol.asyncIterator]();
    const retry=async()=>{restart.stdin.write('{"action":"fixture-flush"}\n');return JSON.parse((await replyLines.next()).value).pending};
    assert((await retry())>=1);assert(lostAck);assert.equal(await retry(),0);assert.equal(await retry(),0);
    console.log('PASS 307, offline paired operation, protected receipts recovered after service restart, lost ACK without replay');
   }
   if(!gateway){
    let left=1;
    for(let i=0;i<30&&left;i++){await new Promise(f=>setTimeout(f,100));left=(await flush()).pending}
    assert.equal(left,0);
   }
   const results=(await ok(get(op,'&history=1'))).items;
   const rows=results.filter(v=>v.uid!==uid);
   assert.equal(new Set(rows.map(r=>r.uid)).size,2);
   const second=rows.filter(v=>v.uid===rows.find(v=>v.op==='erase213').uid);
   assert.deepEqual(second.map(r=>r.op),gateway?['auto213','erase213']:['auto213','auto213','erase213']);
   assert.deepEqual(rows.map(r=>r.status).sort(),(gateway?['ok','ok','ok','ok','ok']:['ok','unknown','ok','ok','ok','ok']).sort());
   for(const v of rows.filter(r=>r.status==='ok'&&r.op!=='erase213'&&r.op!=='install213'))assert.deepEqual(v.points,[2100,9600]);
   if(!gateway)assert.equal((await local('state')).minutes,0);
   const sealed=fs.readFileSync(path.join(dir,'r213.cache'));
   assert(!sealed.includes(Buffer.from(source.subarray(0,40))));
   if(!gateway){
    // Reopen on this station. With the bucket unavailable the verified local
    // image is sufficient, but closing a panel still invalidates its lease.
    const next=crypto.randomUUID();
    assert.equal((await local('open',{run:next})).phase,'opening');
    const socket=require('node:net').connect('\\\\.\\pipe\\HamNafas213-'+next);
    await once(socket,'connect');
    const responses=require('node:readline').createInterface({input:socket})[Symbol.asyncIterator]();
    const send=async line=>{socket.write(line+'\n');return (await responses.next()).value};
    const waitFor=async phase=>{
     for(let i=0;i<80;i++){
      const s=await local('state',{run:next});if(s.phase===phase)return s;
      await new Promise(resolve=>setTimeout(resolve,35));
     }
     throw Error('waiting for '+phase);
    };
    try{
     damaged=true;
     assert.equal(await send('HELLO213'),'OK');
     const authorize=async()=>{
      const s=await waitFor('request');
      const {envelope}=await ok(api({...shift,agent:s.agent,run:s.job}));
      await local('grant',{run:next,body:s.job,envelope});
     };
     await authorize();
     assert.equal((await waitFor('open')).minutes,480);
     const target=rows[0].uid;
     assert.equal(await fw.sha256(Buffer.from(await send('auto213 '+target),'base64')),hash);
     await local('state',{action:'fixture-expire'});
     offline=true;
     assert.equal(await send('UNKNOWN'),'QUEUED');
     for(let i=0;i<20&&!dropped;i++)await new Promise(r=>setTimeout(r,50));
     assert(dropped>0);assert((await flush()).pending>0);
     offline=false;
     for(let i=0;i<20&&(await flush()).pending;i++)await new Promise(r=>setTimeout(r,50));
     assert.equal((await flush()).pending,0);
     const pending=send('auto213 '+target);
     await authorize();
     assert.equal(await fw.sha256(Buffer.from(await pending,'base64')),hash);
     assert.equal(await send('DONE'),'QUEUED');
     await local('state',{action:'fixture-check'});
     assert((await waitFor('open')).minutes>0);
     set('technical');await ok(api({...policy,revision:5,action:'revoke'}));set(op);
     await local('state',{action:'fixture-check'});
     assert.equal((await waitFor('open')).minutes,0);
     socket.write('CLOSE\n');await waitFor('closed');
     console.log('PASS second shift cached image with unavailable bucket, 480 minutes, expiry mid-job, renewal, online revocation and panel close');
    }finally{damaged=false;socket.destroy()}
    for(let i=0;i<20&&(await flush()).pending;i++)await new Promise(r=>setTimeout(r,75));
    assert.equal((await flush()).pending,0);
   }
   set('admin');
   // Synthetic results on a separate day, two operators and two UIDs.
   const add=(name,who,op,status,at,channel='production')=>{
    db0.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'oxygen83_result',?,?)")
      .run(crypto.randomUUID(),name,who,JSON.stringify({by:name,channel,op,status,performedAt:'2026-03-22T'+at+':00.000Z'}),'2026-03-30T12:00:00Z');
   };
   const [first,other]=[...new Set(rows.map(r=>r.uid))];
   add('A',first,'install213','ok','05:00');add('A',first,'auto213','ok','05:01');add('A',first,'redo213','ok','05:02');
   add('B',other,'erase213','failed','06:01');add('B',other,'erase213','ok','06:02');add('B',other,'auto213','unknown','06:03');
   add('A',other,'install213','ok','05:03','lab');
   const period='&summary=1&from=2026-03-22&to=2026-03-22';
   const report=await ok(get('admin',period));
   assert.deepEqual(report.totals,{total:1,day:null,name:null,sensors:2,programmed:2,failed:1,calibrated:1,unfinished:1});
   assert.equal(report.items.length,2);
   assert.equal((await ok(get('admin',period+'&operator=A'))).totals.sensors,1);
   assert.equal((await ok(get('admin',period+'&operator=B'))).totals.unfinished,1);
   assert.equal((await ok(get('admin',period+'&operator=absent'))).items.length,0);
   add('B',other,'auto213','ok','06:04');
   assert.equal((await ok(get('admin',period))).totals.unfinished,0);
   assert.equal((await ok(get('admin',period))).totals.calibrated,2);
   for(let i=0;i<20;i++)add('demo'+i,other,'auto213','ok','06:05');
   const p1=await ok(get('admin',period)),p2=await ok(get('admin',period+'&offset=19'));
   assert(p1.more&&!p2.more);assert.equal(p1.items.length,19);assert.equal(p2.items.length,3);
   assert.equal(new Set([...p1.items,...p2.items].map(r=>r.name)).size,22);
   assert.equal(p1.totals.sensors,2);
   console.log('PASS two operators, production-only, failure + retry, partial + recovered, duplicate calibration, station date and operator filters');
   console.log('PASS compiled Windows agent + pipe + original panel + ARM + real managed handler + receipts for two sensor IDs');
  }finally{
   if(panel&&panel.exitCode==null)panel.kill();
   if(restart){restart.stdin.end();if(restart.exitCode==null)await once(restart,'exit')}
   child.stdin.end();server.close();
   if(child.exitCode==null)await once(child,'exit');
   for(const file of ['key.dat','receipt.dat'])if(fs.existsSync(path.join(dir,file)))fs.unlinkSync(path.join(dir,file));
   if(fs.existsSync(path.join(dir,'r213.cache')))fs.unlinkSync(path.join(dir,'r213.cache'));
   if(!fs.readdirSync(dir).length)fs.rmdirSync(dir);
  }
 }
 assert.deepEqual([history(),records(),board()],snapshots);
 console.log('PASS unchanged legacy R2.8 history, records and main board jobs');
};
