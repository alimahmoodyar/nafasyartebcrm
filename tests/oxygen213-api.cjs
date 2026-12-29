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
 async function grant(){
  const {envelope}=await ok(api(issue));
  const [secret,u,tag]=crypto.privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(envelope,'base64')).toString().split('|');
  assert.equal(tag,'oxygen213');assert.equal(u,uid);
  return (action,code=issue.run,target=uid)=>api({action,code,uid:target},'Bearer '+secret);
 }
 const rev=await grant();
 set('admin');await ok(api({...policy,revision:1,action:'revoke',role:'admin'}));await deny(rev('authorize'));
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
 if(process.env.HN_213_EXE){
  const gateway=process.env.HN_213_GATEWAY==='1',challenges=new Set(),permitted=new Set();
  let rejected=false;
  const server=require('node:http').createServer(async(req,res)=>{
   try{
    assert.equal(req.url,'/api/board-station/oxygen/managed');assert.ok(req.headers.authorization);
    let b='';for await(const chunk of req)b+=chunk;
    const request=JSON.parse(b);
    if(gateway){
     if(!req.headers.cookie){
      assert.equal(request.action,'authorize');assert(!challenges.has(request.code));
      challenges.add(request.code);
      res.writeHead(307,{Location:req.url,'Set-Cookie':'session=test; Path=/; HttpOnly'});res.end();return;
     }
     assert.equal(req.headers.cookie,'session=test');
     if(request.action==='authorize'){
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
    const task=s.op==='erase213'?{op:s.op,eraseUid:s.uid}:{op:s.op};
    const {envelope}=await ok(api({...issue,uid:s.uid,agent:s.agent,run:s.job,task}));
    events.push(s.op);await local('grant',{body:s.job,envelope});
   }
   assert(closed);assert.equal(panel.exitCode??(await once(panel,'exit'))[0],0);
   if(gateway){assert(rejected);assert.equal(events.shift(),'auto213')}
   assert.deepEqual(events,['auto213','redo213','erase213','auto213','auto213']);
   if(gateway){
    assert.equal(challenges.size,events.length+1);assert.equal(permitted.size,events.length);
    console.log('PASS 307 gateway, one consumed permit per panel operation');
   }
   const results=(await ok(get(op,'&history=1'))).items;
   const rows=results.filter(v=>v.uid!==uid);
   assert.equal(new Set(rows.map(r=>r.uid)).size,2);
   assert.deepEqual(rows.map(r=>r.status),['ok','unknown','ok','ok','ok']);
   for(const v of rows.filter(r=>r.status==='ok'&&r.op!=='erase213'))assert.deepEqual(v.points,[2100,9600]);
   console.log('PASS compiled Windows agent + pipe + original panel + ARM + real managed handler + receipts for two sensor IDs');
  }finally{
   if(panel&&panel.exitCode==null)panel.kill();
   child.stdin.end();server.close();
   if(child.exitCode==null)await once(child,'exit');
   for(const file of ['key.dat','receipt.dat'])if(fs.existsSync(path.join(dir,file)))fs.unlinkSync(path.join(dir,file));
   fs.rmdirSync(dir);
  }
 }
 assert.deepEqual([history(),records(),board()],snapshots);
 console.log('PASS unchanged legacy R2.8 history, records and main board jobs');
};
