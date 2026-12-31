// Isolated station fixture. No remote connections, production data or USB access.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict');
const db0=new (require('node:sqlite').DatabaseSync)(':memory:');
db0.exec('PRAGMA foreign_keys=ON');
const legacy=!!process.env.HN_STATION_0046;
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&(!legacy||f<'0047')).sort())db0.exec(fs.readFileSync('drizzle/'+f,'utf8'));
const db={prepare(s){let q=db0.prepare(s);return{async first(){return q.get()??null},bind(...p){return{async run(){return q.run(...p)},async first(){return q.get(...p)??null},async all(){return {results:q.all(...p)}}}}}}};
function load(file,imports={}){
 const x={};const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 new Function('exports','require',js)(x,key=>{assert.ok(key in imports,key);return imports[key]});return x;
}
db.batch=async ops=>{db0.exec('SAVEPOINT batch');try{for(const op of ops)await op.run();db0.exec('RELEASE batch')}catch(e){db0.exec('ROLLBACK TO batch;RELEASE batch');throw e}};
let role=true,training=false,damaged=false,preview=false,profileReview=false,onFetch=null;
class AccessError extends Error{constructor(m,status){super(m);this.status=status}}
const auth={AccessError,can:()=>role,requireAccess:async()=>({userId:'local:'+current,name:current,rolePreview:preview,profileReview,isAdmin:current==='admin'}),checkOrigin:r=>{if(r.headers.get('origin')!=='https://test.local')throw new AccessError('origin',403)},accessResponse:e=>{if(!(e instanceof AccessError))return null;return Response.json({error:e.message},{status:e.status})}};
const sixBridge=process.env.SIX_EMULATOR, image=sixBridge?Uint8Array.from(fs.readFileSync(process.argv[2])):new TextEncoder().encode(':020000040800F2\n:0A000000C01F0020090000080000E6\n:00000001FF\n');
const sha=require('node:crypto').createHash('sha256').update(image).digest('hex');
const fw=load('lib/firmware.ts',{'./batch-number':load('lib/batch-number.ts')});
const common={'@/lib/storage':{storage:()=>db},'@/lib/authorization':auth};
const ctx={trainingContext:{getStore:()=>training}};
const bucket={get:async()=>{onFetch?.();return {arrayBuffer:async()=>damaged?new ArrayBuffer(1):image.buffer}}};
const files=load('lib/firmware-storage.ts',{...common,'./training-context':ctx,'cloudflare:workers':{env:{BUCKET:bucket}}});
const releaseRules=(lab=[],approved=[])=>load('lib/board-station.ts',{'./board-match':load('lib/board-match.ts'),'./board-station-approved.json':{default:approved},'./board-station-lab.json':{default:lab}});
assert.throws(()=>releaseRules([{protocol:'HN-SWD-1'}]),/Unsupported lab firmware protocol/);
assert.throws(()=>releaseRules([],[{protocol:'unknown'}]),/Unsupported production firmware protocol/);
assert.deepEqual(releaseRules([],[{},{protocol:'HN-SWD-1'},{protocol:'HN-SWD-2'}]).testedReleases.map(v=>v.protocol),[undefined,'HN-SWD-1','HN-SWD-2']);
const rules=(process.env.HN_SA10_HEX||process.env.HN_SA5_HEX)?releaseRules(require('../lib/board-station-lab.json'),require('../lib/board-station-approved.json')):releaseRules();
const calendar=load('lib/persian-date.ts'),activation=load('lib/activation-code.ts',{'./activation-input':load('lib/activation-input.ts')});
common['@/lib/service-device-contract']=load('lib/service-device-contract.ts');
const registry=load('lib/registered-board.ts',{'./activation-code':activation,'./board-match':rules,'./authorization':auth,'./service-device-contract':common['@/lib/service-device-contract']});
const dates={receiptDay:()=>({display:'test'})};
const serialTools=load('lib/serials.ts',{'./batch-number':dates,'./board-station':rules});
const reserve=load('lib/reserve-serials.ts',{'./storage':common['@/lib/storage'],'./authorization':auth,'./model':{productSerialIssue:()=>''},'./batch-number':dates,'./serials':serialTools});
common['@/lib/station-role-operation']=load('lib/station-role-operation.ts',{'./storage':common['@/lib/storage']});
common['@/lib/board-chip-review']=load('lib/board-chip-review.ts',common);
const boardHistory=load('app/api/board-station/history/route.ts',{...common,'@/lib/training-context':ctx});
const historyLookup=params=>boardHistory.GET(new Request('https://test.local/api/board-station/history?'+new URLSearchParams(params)));
const route=load('app/api/board-station/route.ts',{...common,'@/lib/activation-code':activation,'@/lib/registered-board':registry,'@/lib/reserve-serials':reserve,'@/lib/persian-date':calendar,'@/lib/firmware-storage':files,'@/lib/firmware':fw,'@/lib/board-station':rules,'@/lib/training-context':ctx});
const body='DEMO-14050925-0001',firmware='firmware:test',uid='0102030405060708090a0b0c';
db0.exec("INSERT INTO records(id,kind,payload,created) VALUES('p','product','{}','now'),('firmware:test','firmware','{\"version\":\"DEMO\",\"board\":\"STM32F030C8\",\"deviceModel\":\"PERSIA\"}','now'); INSERT INTO serial_runs VALUES('r','p','tester','today','{\"operator\":\"issuer\"}','now');");
for(const serial of [body,'OTHER'])db0.prepare("INSERT INTO serial_reservations VALUES(?,'r','p')").run(serial);
db0.prepare("INSERT INTO firmware_files VALUES('firmware:test','key','fixture.hex',?,?,'now','test')").run(image.length,sha);
const post=(payload,key,query='')=>route.POST(new Request('https://test.local/api/board-station'+query,{method:'POST',headers:key?{authorization:'Bearer '+key}:{origin:'https://test.local'},body:JSON.stringify(payload)}));
let current='board-operator';
for(const id of ['technical','board-operator','line-manager','quality','firmware-engineer']){
 db0.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'unit','active','{}','now','now')").run(id,id+'@test.local',id);
 db0.prepare("INSERT INTO flow_entities(id,type,data,created,updated,revision) VALUES(?,'member_role_assignment',?,'now','now',1)").run('member-role-assignment:'+id,JSON.stringify({memberId:id,bindings:[{profileId:id}]}));
}
const keys=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:2048});
const agent=Buffer.from(keys.publicKey.export({format:'jwk'}).n,'base64url').toString('hex');
const fingerprint=require('node:crypto').createHash('sha256').update(agent).digest('hex');
function unwrap(t,expectedUid=uid,expectedMode='keep'){
 assert.equal(t.secret,undefined);assert.equal(t.fingerprint,fingerprint);
 const [secret,identity,mode]=require('node:crypto').privateDecrypt({key:keys.privateKey,oaepHash:'sha256'},Buffer.from(t.sealed,'base64')).toString().split('|');
 assert.equal(identity,expectedUid);assert.equal(mode,expectedMode);return {...t,secret};
}
const issue={agent,chip:uid,memory:'keep',action:'issue',body,product:'p',revision:'1'};
const approve={action:'approve',product:'p',firmware,revision:'0'};
const oxygenRoute=load('app/api/board-station/oxygen/route.ts',{...common,'@/lib/firmware-storage':files,'@/lib/firmware':fw,'@/lib/training-context':ctx});
const get=(view,fields={})=>view==='oxygen'?oxygenRoute.GET(new Request('https://test.local/api/board-station/oxygen?'+new URLSearchParams(fields))):route.GET(new Request('https://test.local/api/board-station?'+new URLSearchParams({view,role:current,...fields})));
async function managedDownload(issued,lab){
 const http=require('node:http').createServer(async(req,res)=>{
  const chunks=[];for await(const part of req)chunks.push(part);
  const query=lab?'?lab=1':'';
  assert.equal(req.url,'/api/board-station'+query);
  const r=await post(JSON.parse(Buffer.concat(chunks)),req.headers.authorization.slice(7),query);
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 });
 await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
 try{
  const child=require('node:child_process').spawn(process.env.HN_MANAGED_TEST,['--managed-session',String(http.address().port)],{stdio:['pipe','inherit','inherit'],windowsHide:true});
  const result=new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject)});
  child.stdin.end(JSON.stringify(issued));assert.equal(await result,0);
 }finally{http.close()}
}
async function testManagedModels(){
 db0.exec('SAVEPOINT newModel');
 const product='product:new',chip='aa'.repeat(12),body='123987';
 const meta={name:'Fixture',version:'release-1',deviceModel:'TEST-8',board:'SOSHYA STM32F030C8'};
 const trial='firmware:'+await fw.sha256(new TextEncoder().encode(fw.firmwareIdentity(meta)));
 const admin=payload=>post(payload,null,'?role=admin');
 const choose={action:'set-trials',product,ids:trial,labHashes:sha,revision:'0'};
 const production={...approve,product,firmware:trial,productionHash:sha};
 const prod={...issue,product,body,chip,memory:'erase',catalog:'models'};
 const lab={action:'issue',product,trial,chip,memory:'erase',agent,catalog:'models'};
 const visible=async()=> (await (await get('models',{lab:'1'})).json()).models.find(m=>m.productId===product).trials;
 const policy=()=>db0.prepare('SELECT * FROM board_station_policy WHERE product_id=?').get(product);
 try{
  for(const [id,kind,data] of [[product,'product',{model:'TEST-8',name:'Fixture'}],[trial,'firmware',meta]])
   db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,'now')").run(id,kind,JSON.stringify(data));
  db0.prepare("INSERT INTO firmware_files VALUES(?,'test8','trial.hex',?,?,'now','test')").run(trial,image.length,sha);
  db0.prepare("INSERT INTO serial_runs VALUES('new6',?,'tester','today',?,'now')").run(product,JSON.stringify({serialGeneration:'HN-SWD-2'}));
  db0.prepare("INSERT INTO serial_reservations VALUES(?,'new6',?)").run(body,product);
  assert.deepEqual(await visible(),[]);
  assert.equal((await post(lab,null,'?lab=1')).status,409);
  assert.equal((await admin(choose)).status,403);
  assert.equal((await admin(production)).status,403);
  current='technical';assert.equal((await post(production)).status,403);
  current='admin';
  const versions=async()=> (await(await get('versions',{product})).json()).candidates.map(c=>c.id);
  assert.deepEqual(await versions(),[trial]);
  for(const data of [{...meta,board:'OTHER'},{...meta,deviceModel:'OTHER'},meta]){
   db0.prepare('UPDATE records SET payload=? WHERE id=?').run(JSON.stringify(data),trial);
   assert.deepEqual(await versions(),data===meta?[trial]:[]);
  }
  assert.equal((await admin({...production,productionHash:'0'.repeat(64)})).status,403);
  assert.equal((await admin({...choose,labHashes:'0'.repeat(64)})).status,409);
  assert.equal((await admin(choose)).status,200);
  assert.equal((await admin(choose)).status,409);
  assert.equal(policy(),undefined);
  current='board-operator';
  assert.equal((await visible())[0].id,trial);
  assert.equal((await post(prod)).status,409);
  assert.equal((await post({...lab,catalog:'1'},null,'?lab=1')).status,409);
  for(const test of [true,false]){
   const query=test?'?lab=1':'';
   if(!test){
    current='admin';
    db0.exec("CREATE TRIGGER reject_policy BEFORE INSERT ON board_station_policy BEGIN SELECT RAISE(ABORT,'write stopped'); END");
    assert.equal((await admin(production)).status,503);
    db0.exec('DROP TRIGGER reject_policy');
    assert.equal(policy(),undefined);
    assert.equal((await (await get('decisions',{product})).json()).items.length,1);
    assert.equal((await admin(production)).status,200);
    assert.equal((await admin(production)).status,409);
    const active=policy();assert.equal(active.approved_by,'local:admin');
    const events=await (await get('decisions',{product})).json();
    assert.equal(events.items.length,2);
    assert.deepEqual(events.items.map(d=>[d.lab,d.previous,d.next,d.by]),[[false,[],[trial],'admin'],[true,[],[trial],'admin']]);
    assert.equal((await (await get('models',{overview:'1'})).json()).models.find(m=>m.productId===product).trialCount,1);
    assert.equal((await admin({...choose,ids:'',labHashes:'',revision:'1'})).status,200);
    assert.deepEqual(policy(),active);
    current='board-operator';assert.deepEqual(await visible(),[]);
    assert.equal((await post(lab,null,'?lab=1')).status,409);
    assert.equal((await post({...prod,catalog:'1'})).status,409);
    assert.equal((await post({action:'reserve',product,requestId:'test8',agent})).status,409);
   }
   const result=await post(test?lab:prod,null,query);
   assert.equal(result.status,200);
   const t=unwrap(await result.json(),chip,'erase');
   const act=(action,extra={})=>post({action,uid:chip,body:t.body,sha256:sha,...extra},t.secret,query);
   assert.equal((await(await act('inspect')).json()).target,'TEST-8');
   if(process.env.HN_MANAGED_TEST)await managedDownload(t,test);
   else assert.equal(await fw.sha256(await(await act('image')).arrayBuffer()),sha);
   assert.equal((await act('image')).status,409);
   const suffix=String(BigInt('0x'+chip)%1000n).padStart(3,'0');
   const code=Array.from({length:10},(_,i)=>t.body+suffix+i).find(c=>rules.matchesBoard(t.body,chip,c));
   const receipt=await(await act('complete',{code})).json();
   assert.ok(receipt.recorded);assert.equal(!!receipt.lab,test);
  }
  console.log('PASS new compatible model, admin only, file binding, independent channels, revoke, old bridge, single download and separate receipts');
 }finally{current='board-operator';db0.exec('ROLLBACK TO newModel; RELEASE newModel')}
}
async function testFive(filename){
 const product='product:30100012',chip='aa'.repeat(12),raw=Uint8Array.from(fs.readFileSync(filename));
 const meta={name:'SOSHYA LAB',version:'qc-reset-r1-5200-500-7cf71b8a',deviceModel:'SA5',board:'SOSHYA STM32F030C8'};
 const trial='firmware:'+await fw.sha256(new TextEncoder().encode(fw.firmwareIdentity(meta)));
 const sha256=await fw.sha256(raw);
 fw.validateIntelHex(raw,path.basename(filename));
 assert.ok(rules.labReleases.some(v=>v.productId===product&&v.adminOnly&&v.versionId===trial&&v.sha256===sha256));
 assert.ok(!rules.testedReleases.some(v=>v.sha256===sha256||v.versionId===trial));
 const prod=()=>['board_station_jobs','board_station_policy','serial_reservations','service_activations'].map(table=>db0.prepare('SELECT * FROM '+table).all());
 const before=prod();
 for(const [id,kind,data] of [[product,'product',{model:'SA5',name:'سوشیا 5 لیتری',code:'30100012',status:'فعال'}],[trial,'firmware',meta]])
  db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,'now')").run(id,kind,JSON.stringify(data));
 const select=(ids,revision='0')=>post({action:'set-trials',product,ids,revision},null,'?role=admin');
 const visible=async()=> (await (await get('models',{lab:'1'})).json()).models.find(m=>m.productId===product).trials;
 const lab=(data,key)=>post(data,key,'?lab=1');
 const spec={agent,chip,memory:'erase',action:'issue',product,trial,catalog:'models'};
 current='admin';assert.equal((await select(trial)).status,409);
 db0.prepare("INSERT INTO firmware_files VALUES(?,'five','trial.hex',?,?,'now','test')").run(trial,raw.length,sha256);
 bucket.get=async()=>({arrayBuffer:async()=>raw.buffer});
 assert.equal((await post({...approve,product,firmware:trial},null,'?role=admin')).status,403);
 const catalog=await(await get('versions',{product})).json();
 assert.deepEqual(catalog.versions,[]);assert.ok(catalog.trials.items[0].available&&!catalog.trials.items[0].selected);
 current='board-operator';assert.deepEqual(await visible(),[]);
 assert.equal((await lab(spec)).status,409);assert.equal((await select(trial)).status,403);
 current='admin';assert.equal((await select(trial)).status,200);
 current='board-operator';assert.ok((await visible())[0].managed);
 assert.equal((await lab({...spec,catalog:'1'})).status,409);
 assert.equal((await lab({...spec,product:'product:PRD-1001'})).status,409);
 // A lost DB response can surface the same 503 both before and after the insert.
 const prepare=db.prepare, count=()=>db0.prepare('SELECT count(*) n FROM board_station_lab').get().n;
 for(const inserted of [false,true]){
  const n=count();
  db0.exec('SAVEPOINT fault');
  try{
   db.prepare=function(sql){
    const query=prepare(sql);
    if(!sql.includes('INSERT INTO board_station_lab('))return query;
    return {bind(...values){return {async first(){
     if(inserted)await query.bind(...values).first();
     throw new Error('test unavailable');
    }}}};
   };
   const result=await lab({...spec,memory:'keep'});
   assert.equal(result.status,503);
   assert.match((await result.json()).error,/ثبت سریال آزمایشی در سرور قطعی نیست/);
   assert.equal(count(),n+Number(inserted));
  }finally{db.prepare=prepare;db0.exec('ROLLBACK TO fault; RELEASE fault')}
 }
 db0.exec('SAVEPOINT keepMode');
 try{
  const kept=unwrap(await(await lab({...spec,memory:'keep'})).json(),chip,'keep');
  const img=await lab({action:'image',uid:chip,body:kept.body,sha256},kept.secret);
  assert.equal(img.status,200);assert.equal(img.headers.get('X-HN-Lab-Erase-Uid'),null);
  assert.equal(await fw.sha256(await img.arrayBuffer()),sha256);
 }finally{db0.exec('ROLLBACK TO keepMode; RELEASE keepMode')}
 console.log('PASS SA5 keep mode, no erase header, mocked 503 before and after reservation');
 const issued=unwrap(await(await lab(spec)).json(),chip,'erase');
 const act=(action,extra={})=>lab({action,uid:chip,body:issued.body,sha256,...extra},issued.secret);
 assert.equal((await(await act('inspect')).json()).target,'SA5');
 assert.equal((await act('image',{uid:'bb'.repeat(12)})).status,409);
 if(process.env.HN_MANAGED_TEST){
  await managedDownload(issued,true);
 }else{
  const img=await act('image');assert.equal(img.headers.get('X-HN-Lab-Erase-Uid'),chip);
  assert.equal(await fw.sha256(await img.arrayBuffer()),sha256);
 }
 assert.equal((await act('image')).status,409);
 const suffix=String(BigInt('0x'+chip)%1000n).padStart(3,'0');
 const code=Array.from({length:10},(_,i)=>issued.body+suffix+i).find(c=>rules.matchesBoard(issued.body,chip,c));
 assert.ok(code);
 const receipt=await(await act('complete',{code})).json();
 assert.ok(receipt.recorded&&receipt.lab&&receipt.activation===activation.activationFromValidatedDigits(code));
 current='admin';assert.equal((await select('','1')).status,200);
 current='board-operator';assert.deepEqual(await visible(),[]);assert.deepEqual(prod(),before);
 console.log('PASS actual SA5 HEX, lab consent, agent capability, delivery, receipt, revocation and unchanged production');
 // Exercise a separate production approval entirely inside this in-memory fixture.
 db0.exec('SAVEPOINT fiveProduction');
 try{
  current='admin';
  assert.equal((await post({...approve,product,firmware:trial,productionHash:sha256},null,'?role=admin')).status,200);
  current='board-operator';assert.deepEqual(await visible(),[]);
  const reserve={action:'reserve',product,requestId:crypto.randomUUID(),agent,resume:'1'};
  assert.equal((await post(reserve)).status,409);
  assert.deepEqual(prod()[2],before[2]);
  const order=await(await post({...reserve,catalog:'models'})).json();
  assert.match(order.body,/^[0-9]{6}$/);assert.equal(order.model,'SA5');
  const t=unwrap(await(await post({...issue,product,chip,body:order.body,catalog:'models',memory:'erase'})).json(),chip,'erase');
  const send=(action,extra={})=>post({action,uid:chip,body:t.body,sha256,...extra},t.secret);
  assert.equal((await(await send('inspect')).json()).target,'SA5');
  if(process.env.HN_MANAGED_TEST)await managedDownload(t,false);
  else assert.equal(await fw.sha256(await(await send('image')).arrayBuffer()),sha256);
  const verified=Array.from({length:10},(_,i)=>t.body+suffix+i).find(c=>rules.matchesBoard(t.body,chip,c));
  assert.ok((await(await send('complete',{code:verified})).json()).recorded);
 }finally{db0.exec('ROLLBACK TO fiveProduction; RELEASE fiveProduction')}
 assert.deepEqual(prod(),before);
 console.log('PASS SA5 isolated production approval, old station before allocation, auto serial, exact HEX, receipt and rollback');
}
// Exercise the real SA10 manifests with explicitly supplied local images.
// No device or network access. The file is never copied to the repository.
async function testSoshyaLab(filename){
 const raw=Uint8Array.from(fs.readFileSync(filename));
 const sha256=await fw.sha256(raw);
 const data={name:'SOSHYA LAB',version:'31-lab-67ba33fc',deviceModel:'SA10',board:'SOSHYA STM32F030C8'};
 const product='product:PRD-1001',other='product:PRD-1002';
 const trial='firmware:'+await fw.sha256(new TextEncoder().encode(fw.firmwareIdentity(data)));
 const lab=(data,key)=>route.POST(new Request('https://test.local/api/board-station?lab=1',{method:'POST',headers:key?{authorization:'Bearer '+key}:{origin:'https://test.local'},body:JSON.stringify(data)}));
 fw.validateIntelHex(raw,path.basename(filename));
 assert.ok(!rules.testedReleases.some(v=>v.sha256===sha256));
 const entry=rules.labReleases.find(v=>v.productId===product);
 assert.equal(entry?.versionId,trial);assert.equal(entry.sha256,sha256);
 bucket.get=async()=>({arrayBuffer:async()=>raw.buffer});
 for(const [id,kind,fields] of [[product,'product',{model:'sa10',name:'SOSHYA 10'}],[other,'product',{model:'SA6'}],[trial,'firmware',data]])
  db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,'now')").run(id,kind,JSON.stringify(fields));
 db0.prepare("INSERT INTO firmware_files VALUES(?,'test-key','trial.hex',?,?,'now','test')").run(trial,raw.length,sha256);
 const meta={...data,name:'SOSHYA',version:'fixed-5600-500-889db2e4'};
 const fixedId='firmware:'+await fw.sha256(new TextEncoder().encode(fw.firmwareIdentity(meta)));
 const prod=rules.testedReleases.find(v=>v.productId===product);
 assert.equal(prod?.versionId,fixedId);assert.equal(prod.protocol,'HN-SWD-2');
 assert.ok(!rules.labReleases.some(v=>v.sha256===prod.sha256));
 db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'firmware',?,'now')").run(fixedId,JSON.stringify(meta));
 db0.prepare("INSERT INTO firmware_files VALUES(?,'prod-key','fixed.hex',?,?,'now','test')").run(fixedId,156362,prod.sha256);
 current='technical';
 assert.equal((await post({...approve,product,firmware:trial})).status,403);
 assert.deepEqual((await (await get('versions',{product})).json()).versions.map(v=>v.id),[fixedId]);
 current='board-operator';
 const models=(await(await get('models',{lab:'1'})).json()).models;
 assert.equal(models.find(v=>v.productId===product).trial,trial);
 assert.equal(models.find(v=>v.productId===other).trial,null);
 const spec={agent,chip:uid,memory:'keep',action:'issue',product,trial};
 assert.equal((await lab({...spec,product:other})).status,409);
 const job=unwrap(await(await lab(spec)).json());
 const act=(action,fields={})=>lab({body:job.body,action,uid,sha256,...fields},job.secret);
 assert.equal((await post({action:'inspect',body:job.body},job.secret)).status,403);
 assert.equal((await(await act('inspect')).json()).lab,true);
 assert.equal((await act('image',{sha256:'0'.repeat(64)})).status,409);
 const file=await act('image');assert.equal(file.status,200);
 assert.equal(await fw.sha256(await file.arrayBuffer()),sha256);
 assert.equal((await act('image')).status,409);
 assert.equal(db0.prepare('SELECT count(*) n FROM board_station_jobs').get().n,0);
 assert.equal(db0.prepare('SELECT count(*) n FROM board_station_policy').get().n,0);
 console.log('PASS SA10 lab only: verified exact HEX, single delivery, blocked other model, production approval and reuse');
 const productionFile=process.env.HN_SA10_PRODUCTION_HEX;
 if(!productionFile)return;
 const fixed=Uint8Array.from(fs.readFileSync(productionFile));
 fw.validateIntelHex(fixed,path.basename(productionFile));
 assert.equal(fixed.length,156362);assert.equal(await fw.sha256(fixed),prod.sha256);
 const choice={...approve,product,firmware:fixedId};
 await adminApproval(choice);
 assert.equal((await post(choice)).status,403);
 current='technical';
 assert.equal((await post({...choice,product:other})).status,403);
 assert.equal((await post(choice)).status,403);
 current='admin';
 assert.equal((await post(choice,null,'?role=admin')).status,200);
 current='board-operator';
 db0.prepare("INSERT INTO serial_runs VALUES('fixed6',?,'tester','today',?,'now')").run(product,JSON.stringify({serialGeneration:'HN-SWD-2'}));
 const body='123987';
 db0.prepare("INSERT INTO serial_reservations VALUES(?,'fixed6',?)").run(body,product);
 const ticket=unwrap(await(await post({...issue,product,body})).json());
 assert.equal(ticket.protocol,'HN-SWD-2');assert.equal(ticket.serial,body);
 const send=(action,digest=prod.sha256)=>post({body,action,uid,sha256:digest},ticket.secret);
 const bound=await(await send('inspect')).json();
 assert.equal(bound.serial,body);assert.equal(bound.sha256,prod.sha256);
 // Reject storage returning the lab bytes. The client cannot override the job's file.
 assert.equal((await send('image')).status,409);
 bucket.get=async()=>({arrayBuffer:async()=>fixed.buffer});
 const download=await send('image',sha256);assert.equal(download.status,200);
 assert.equal(download.headers.get('X-Content-SHA256'),prod.sha256);
 assert.equal(await fw.sha256(await download.arrayBuffer()),prod.sha256);
 assert.equal((await send('image')).status,409);
 if(process.env.HN_QC_HEX){
  const qc=Uint8Array.from(fs.readFileSync(process.env.HN_QC_HEX));
  const qcHash=await fw.sha256(qc);
  const rec={...data,version:'qc-reset-r1-26f9726c'},id='firmware:'+await fw.sha256(new TextEncoder().encode(fw.firmwareIdentity(rec)));
  const admin=(payload)=>post(payload,null,'?role=admin');
  const select=(ids,revision='0')=>admin({action:'set-trials',product,ids,revision});
  const catalog=async()=> (await (await get('versions',{product})).json()).trials;
  const trialList=async()=> (await (await get('models',{lab:'1'})).json()).models.find(m=>m.productId===product).trials;
  const main=()=>db0.prepare('SELECT * FROM board_station_policy WHERE product_id=?').get(product);
  const original=main();
  current='admin';
  assert.equal((await catalog()).items.find(v=>v.id===id).available,false);
  assert.equal((await select(id)).status,409);
  db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'firmware',?,'now')").run(id,JSON.stringify(rec));
  db0.prepare("INSERT INTO firmware_files VALUES(?,'qc-key','review.hex',?,?,'now','test')").run(id,qc.length,qcHash);
  assert.equal((await catalog()).items.find(v=>v.id===id).available,true);
  assert.equal((await admin({...choice,firmware:id,revision:'1'})).status,403);
  current='board-operator';
  assert.deepEqual((await trialList()).map(v=>v.id),[trial]);
  const qcSpec={...spec,trial:id,catalog:'1',chip:'aa'.repeat(12)};
  assert.equal((await lab(qcSpec)).status,409);
  for(const viewer of ['technical','board-operator','quality']){current=viewer;assert.equal((await select(id)).status,403)}
  current='admin';
  assert.equal((await select(fixedId)).status,409);
  assert.equal((await select(trial+','+id)).status,200);
  assert.equal((await select('')).status,409);
  current='board-operator';
  assert.deepEqual((await trialList()).map(v=>v.id),[trial,id]);
  assert.equal((await lab({...qcSpec,catalog:'0'})).status,409);
  const issued=unwrap(await(await lab(qcSpec)).json(),qcSpec.chip);
  const use=(action,ticket=issued)=>lab({action,uid:qcSpec.chip,body:ticket.body,sha256:qcHash},ticket.secret);
  assert.equal((await(await use('inspect')).json()).target,'SA10');
  current='admin';assert.equal((await select('', '1')).status,200);current='board-operator';
  assert.equal((await use('image')).status,409);
  assert.equal((await trialList()).length,0);
  current='admin';assert.equal((await select(id,'2')).status,200);current='board-operator';
  assert.equal((await use('image')).status,409,'wrong storage bytes');
  bucket.get=async()=>({arrayBuffer:async()=>qc.buffer});
  if(process.env.HN_MANAGED_TEST){
   const http=require('node:http').createServer(async(req,res)=>{
    const chunks=[];for await(const part of req)chunks.push(part);
    assert.equal(req.url,'/api/board-station?lab=1');
    const r=await lab(JSON.parse(Buffer.concat(chunks)),req.headers.authorization.slice(7));
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
   });
   await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
   try{
    const child=require('node:child_process').spawn(process.env.HN_MANAGED_TEST,['--managed-session',String(http.address().port)],{stdio:['pipe','inherit','inherit'],windowsHide:true});
    const result=new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject)});
    child.stdin.end(JSON.stringify(issued));assert.equal(await result,0);
   }finally{http.close()}
  }else{
   const downloaded=await use('image');
   assert.equal(downloaded.status,200);assert.equal(await fw.sha256(await downloaded.arrayBuffer()),qcHash);
  }
  assert.deepEqual(main(),original);assert.equal((await use('image')).status,409);
  console.log('PASS actual QC R1, admin-only multi-select, stale revision, revoke before delivery, old station, separate production and exact HEX');
 }
 console.log('PASS SA10 production: admin selection, model restriction, exact fixed HEX, six digits and single delivery');
}
async function adminApproval(choice){
 const {product,firmware}=choice;
 const submit=(data=choice)=>post(data,null,'?role=admin');
 const previous=current;
 db0.exec('SAVEPOINT approval_fixture');
 try{
  for(const viewer of ['board-operator','quality','line-manager','firmware-engineer','technical']){
   current=viewer;
   assert.equal((await get('versions',{product,role:'admin'})).status,403);
   assert.equal((await submit()).status,403);
  }
  current='admin';
  assert.equal((await post(choice,null,'?role=technical')).status,403);
  preview=true;assert.equal((await submit()).status,403);preview=false;
  profileReview=true;assert.equal((await submit()).status,403);profileReview=false;
  training=true;assert.equal((await submit()).status,403);training=false;
  const models=(await(await get('models')).json()).models;
  assert.ok(models.some(m=>m.productId===product));
  assert.deepEqual((await(await get('versions',{product})).json()).versions.map(v=>v.id),[firmware]);
  assert.equal((await submit({...choice,firmware:'firmware:missing'})).status,404);
  const trial=rules.labReleases.find(v=>v.productId===product);
  if(trial)assert.equal((await submit({...choice,firmware:trial.versionId})).status,403);
  assert.equal((await submit({...choice,product:'wrong'})).status,403);
  assert.equal((await submit()).status,200);
  assert.equal((await submit()).status,409);
  const saved=db0.prepare('SELECT approved_by,firmware_id FROM board_station_policy WHERE product_id=?').get(product);
  assert.equal(saved.approved_by,'local:admin');assert.equal(saved.firmware_id,firmware);
  assert.equal((await post({...issue,product},null,'?role=admin')).status,403);
  console.log('PASS real admin approval, attribution, model and file checks, stale revision, no operator or preview access');
 }finally{
  current=previous;preview=profileReview=training=false;
  db0.exec('ROLLBACK TO approval_fixture; RELEASE approval_fixture');
 }
}
async function oxygenLab(){
 const issueO2={agent,chip:uid,action:'issue',release:'R2.1',confirmBench:true};
 const call=(data,secret)=>oxygenRoute.POST(new Request('https://test.local/api/board-station/oxygen',{
  method:'POST',headers:secret?{authorization:'Bearer '+secret}:{origin:'https://test.local'},body:JSON.stringify(data)
 }));
 assert.equal((await call(issueO2)).status,409);
 assert.equal((await call({...issueO2,confirmBench:false})).status,403);
 training=true;assert.equal((await call(issueO2)).status,403);training=false;
 preview=true;assert.equal((await call(issueO2)).status,403);preview=false;
 current='admin';assert.equal((await call(issueO2)).status,403);current='board-operator';
 if(!process.env.HN_O2_HEX)return;
 const raw=Uint8Array.from(fs.readFileSync(process.env.HN_O2_HEX));
 const id='firmware:187689a8b3e2efd4d70f137c6410b61c0b9d28756edc35a75d5580b6e4c6691e';
 const old=bucket.get;
 db0.exec('SAVEPOINT sensor_test');
 try{
  db0.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'firmware',?,'now')").run(id,JSON.stringify({name:'Oxygen Sensor LAB',version:'R2.1',board:'STM32F030K6',deviceModel:'O2-K6T6'}));
  db0.prepare("INSERT INTO firmware_files VALUES(?,'sensor','sensor.hex',?,?,'now','tester')").run(id,raw.length,await fw.sha256(raw));
  assert.equal((await call(issueO2)).status,409);
  db0.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES('o83-policy:1','admin','O2-K6T6','oxygen83_policy',?,'now')").run(JSON.stringify({policy:{revision:1,lab:[{id,hash:await fw.sha256(raw)}],production:null}}));
  assert.equal((await (await get('oxygen')).json()).release,'R2.1');
  const ticket=await call(issueO2);assert.equal(ticket.status,200);
  const sealed=await ticket.json();assert.deepEqual(Object.keys(sealed),['envelope']);
  const {secret}=unwrap({sealed:sealed.envelope,fingerprint},uid,'oxygen-r21');
  const fetchImage=()=>call({action:'image',uid},secret);
  assert.equal((await call({action:'image',uid:'0'.repeat(24)},secret)).status,403);
  db0.exec("UPDATE app_members SET status='inactive' WHERE id='board-operator'");
  assert.equal((await fetchImage()).status,403);
  db0.exec("UPDATE app_members SET status='active' WHERE id='board-operator'");
  const corrupt=raw.slice();corrupt[2]^=1;
  bucket.get=async()=>({arrayBuffer:async()=>corrupt.buffer});
  assert.equal((await fetchImage()).status,403);
  bucket.get=async key=>{assert.equal(key,'sensor');return {arrayBuffer:async()=>raw.buffer}};
  const res=await fetchImage();assert.equal(res.status,200);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),raw);
  assert.equal((await fetchImage()).status,403);
  console.log('PASS oxygen R2.1 real image, consent, role revocation, UID, damaged bytes and replay');
 }finally{bucket.get=old;db0.exec('ROLLBACK TO sensor_test; RELEASE sensor_test')}
}
async function roleOnly(){
 current='board-operator';
 await oxygenLab();
 current='board-operator';
 assert.deepEqual(await (await get('oxygen')).json(),{protocol:'HN-O2-1',target:'STM32F030K6',release:null});
 for(const viewer of ['technical','quality','line-manager','admin']){
  current=viewer;
  assert.equal((await get('oxygen')).status,403);
  assert.equal((await get('oxygen',{role:'board-operator'})).status,403);
 }
 current='board-operator';
 preview=true;assert.equal((await get('oxygen')).status,403);preview=false;
 training=true;assert.equal((await get('oxygen')).status,403);training=false;
 profileReview=true;assert.equal((await get('oxygen')).status,403);profileReview=false;
 console.log('PASS oxygen capability, role isolation, unavailable release, no training / preview access');
 current='admin';
 assert.equal((await get('stations')).status,403);
 assert.equal((await post({action:'enroll',fingerprint})).status,403);
 assert.equal((await post(issue)).status,403);
 current='board-operator';
 assert.equal((await get('agent',{key:fingerprint})).status,403);
 assert.equal((await post({action:'requestStation',agent})).status,400);
 preview=true;assert.equal((await post(issue)).status,403);preview=false;
 db0.exec('ALTER TABLE board_station_jobs RENAME TO missing_jobs');
 const missing=await get('history');assert.equal(missing.status,503);assert.match((await missing.json()).error,/۰۰۴۴/);
 db0.exec('ALTER TABLE missing_jobs RENAME TO board_station_jobs');
 current='board-operator';
 console.log('PASS role-only access, preview denied, retired enrollment, missing history error, schema',legacy?'0046':'current');
}
async function run(){
 if(process.env.HN_O213_HEX)return require('./oxygen213-api.cjs')({db0,load,common,ctx,files,fw,bucket,agent,keys,set:(id,t=false,v=false,p=false)=>{current=id;training=t;preview=v;profileReview=p}});
 if(process.env.HN_O83_HEX)return require('./oxygen83-api.cjs')({db0,load,common,ctx,files,fw,bucket,agent,keys,set:(id,t=false,v=false,p=false)=>{current=id;training=t;preview=v;profileReview=p}});
 if(process.env.HN_LAB_D1)return require('./board-station-lab-d1.cjs')({db0,db,rules,post,agent,unwrap,image,sha,fw});
 if(process.env.HN_SA5_HEX)return testFive(process.env.HN_SA5_HEX);
 if(process.env.HN_SA10_HEX)return testSoshyaLab(process.env.HN_SA10_HEX);
 if(!legacy&&!sixBridge)await testManagedModels();
 await roleOnly();
 assert.equal((await post(approve)).status,403);
 current='technical';
 assert.equal((await post(approve)).status,403);
 rules.testedReleases.push({versionId:firmware,productId:'p',board:'STM32F030C8',deviceModel:'PERSIA',sha256:sha});
 await adminApproval(approve);
 assert.equal((await post(approve)).status,200);
 assert.equal((await post(approve)).status,409);
 assert.equal((await post(issue)).status,403);
 assert.equal((await (await get('versions',{product:'p'})).json()).versions[0].version,'DEMO');
 current='firmware-engineer';assert.equal((await post(issue)).status,403);
 current='board-operator';
 assert.equal((await (await get('models')).json()).models[0].productId,'p');
 assert.equal((await get('resolve',{body,product:'wrong'})).status,409);
 assert.equal((await (await get('resolve',{body})).json()).product,'p');
 assert.equal((await post({...issue,firmware})).status,400);
 assert.equal((await post({...issue,revision:'0'})).status,409);
 assert.equal((await post({...issue,product:'wrong'})).status,409);
 training=true;assert.equal((await post(issue)).status,403);training=false;
 assert.equal((await post({...issue,body:'missing'})).status,404);
 assert.equal((await post({...issue,agent:'invalid'})).status,400);
 const ticket=unwrap(await (await post(issue)).json());assert.ok(ticket.secret);assert.equal(ticket.serial,'00001');
 assert.equal((await post({...issue,body:'OTHER',serial:'11111'})).status,400);
 assert.equal((await post({body,action:'inspect',serial:'11111'},ticket.secret)).status,400);
 assert.equal((await post(issue)).status,409);
 const submit=(action,extra={})=>post({action,uid,body,sha256:sha,...extra},ticket.secret);
 db0.exec("UPDATE app_members SET status='inactive' WHERE id='board-operator'");
 assert.equal((await submit('inspect')).status,403);
 assert.equal((await submit('image')).status,403);
 db0.exec("UPDATE app_members SET status='active' WHERE id='board-operator'");
 assert.equal((await submit('failed')).status,200);
 assert.equal((await(await get('history')).json()).jobs[0].state,'failed');
 assert.equal((await( await submit('inspect')).json()).serial,'00001');
 assert.equal((await post({body,action:'inspect'},'b'.repeat(64))).status,403);
 const code='0000105088';
 assert.equal((await submit('complete',{code})).status,409);
 damaged=true;assert.equal((await submit('image')).status,409);damaged=false;
 onFetch=()=>db0.exec("UPDATE app_members SET status='inactive' WHERE id='board-operator'");
 assert.equal((await submit('image')).status,409,'role revoked during file read');
 onFetch=null;db0.exec("UPDATE app_members SET status='active' WHERE id='board-operator'");
 const img=await submit('image');assert.equal(img.status,200);assert.deepEqual(new Uint8Array(await img.arrayBuffer()),image);
 assert.equal((await submit('image',{uid:'a'.repeat(24)})).status,409);
 const ticket2=unwrap(await (await post({...issue,body:'OTHER'})).json());
 assert.equal((await post({body:'OTHER',uid,action:'image'},ticket2.secret)).status,409);
 assert.equal((await submit('complete',{code:'0000105080'})).status,409);
 assert.equal((await submit('complete',{code,sha256:'bad'})).status,409);
 // A default change blocks more downloads but not the original readback.
 db0.prepare("INSERT INTO records(id,kind,payload,created) SELECT 'firmware:next',kind,payload,created FROM records WHERE id=?").run(firmware);
 db0.prepare("INSERT INTO firmware_files VALUES('firmware:next','next','next.hex',?,?,'now','test')").run(image.length,sha);
 rules.testedReleases.push({...rules.testedReleases[0],versionId:'firmware:next'});
 current='technical';
 assert.equal((await post({...approve,firmware:'firmware:next',revision:'1'})).status,200);
 current='board-operator';
 assert.equal((await submit('image')).status,409);
 for(let i=0;i<2;i++)assert.equal((await(await submit('complete',{code})).json()).code,code);
 assert.equal((await submit('complete',{code:'0000105081'})).status,409);
 assert.equal((await submit('image')).status,409);
 for(const viewer of ['quality','line-manager','admin','board-operator']){
  current=viewer;
  if(viewer==='quality')assert.equal((await get('history')).status,400);
  const history=await(await get('history',{body})).json();
  assert.equal(history.jobs[0].serial,ticket.serial);assert.equal(history.jobs[0].code,code);assert.equal(history.jobs[0].state,'done');
  assert.ok(!JSON.stringify(history).includes('ticket_hash'));
  assert.equal(history.jobs[0].operatorName,viewer==='admin'?'board-operator':undefined);
  assert.equal(history.jobs[0].issuerName,viewer==='admin'?'issuer':undefined);
  assert.equal((await(await get('history',{code})).json()).jobs[0].body,body);
 }
 current='technical';
 assert.equal((await post({...approve,revision:'2'})).status,200);
 current='board-operator';issue.revision='3';
 db0.exec("UPDATE board_station_jobs SET expires=0 WHERE body='OTHER'");
 assert.equal((await post({body:'OTHER',action:'inspect'},ticket2.secret)).status,403);
 const renewed=unwrap(await (await post({...issue,body:'OTHER'})).json());assert.equal(renewed.serial,ticket2.serial);
 assert.equal((await(await post({body:'OTHER',action:'inspect'},renewed.secret)).json()).serial,'00002');
 console.log('PASS role, training, digest, body, ticket scope, expiry, uniqueness, leading zeros, code, idempotency, lookup');
 // A serial6 job is bound to the issued device, even when jobs are out of sequence.
 db0.exec("INSERT INTO serial_runs VALUES('r6','p','tester','today','{\"serialGeneration\":\"HN-SWD-2\"}','now'); INSERT INTO serial_reservations VALUES('123987','r6','p');");
 const sixIssue={...issue,body:'123987'};
 assert.equal((await post(sixIssue)).status,409,'v1 release cannot program a v2 reservation');
 rules.testedReleases[0].protocol='HN-SWD-2';
 const ordinaryGeneration=async()=> (await serialTools.planSerials(db,'p','P','2026-12-19',1)).serialGeneration;
 assert.equal(await ordinaryGeneration(),'HN-SWD-2','matching approved policy outside station');
 const v2=unwrap(await (await post(sixIssue)).json());
 assert.equal(v2.serial,'123987');assert.equal(v2.protocol,'HN-SWD-2');
 const uid6='0102030405060708090a0b0d';
 const act=(action,code)=>post({body:'123987',action,uid:uid6,sha256:sha,...(code?{code}:{})},v2.secret);
 assert.equal((await(await act('inspect')).json()).serial,'123987');
 assert.equal((await act('image')).status,200);
 assert.equal((await act('image')).status,409);
 db0.exec("UPDATE board_station_jobs SET expires=0 WHERE body='123987'");
 assert.equal((await act('inspect')).status,403);
 assert.equal((await post(sixIssue)).status,409);
 assert.equal((await act('complete','1239875087')).status,409,'wrong chip');
 const correct=Array.from({length:10},(_,i)=>'123987509'+i).find(c=>rules.matchesBoard('123987',uid6,c));
 if(!legacy){
  const digest=t=>require('node:crypto').createHash('sha256').update(t).digest('hex');
  const recover=(secret,body='123987')=>({body,action:'return-interrupted',confirm:'return',agent,ref:digest('hn-interrupted-v1:'+digest(secret))});
  const old=recover(v2.secret),other='0102030405060708090a0b0e';
  db0.exec('SAVEPOINT simulated_return');
  assert.equal((await act('returned')).status,409);
  assert.equal((await post({...old,body:'123988'})).status,409);
  assert.equal((await post({...old,ref:'1'.repeat(64)})).status,409);
  assert.equal((await post({...old,agent:'2'.repeat(512)})).status,409);
  current='quality';assert.equal((await post(old)).status,403);current='board-operator';
  preview=true;assert.equal((await post(old)).status,403);preview=false;
  training=true;assert.equal((await post(old)).status,403);training=false;
  db0.exec("CREATE TRIGGER fail_hold BEFORE INSERT ON inventory_operations WHEN NEW.kind='board_erase_hold' BEGIN SELECT RAISE(ABORT,'constraint'); END");
  assert.equal((await post(old)).status,409);assert.equal((await act('returned')).status,409);
  db0.exec("DROP TRIGGER fail_hold");
  const auto={...old};delete auto.body;
  assert.equal((await post(auto)).status,200);assert.equal((await post(old)).status,200);
  assert.equal((await act('returned')).status,200);
  assert.equal((await act('complete',correct)).status,403);
  assert.equal((await(await get('history',{body:'123987'})).json()).jobs[0].state,'returned');
  assert.equal((await(await get('resolve',{body:'123987'})).json()).requiresErase,true);
  assert.equal((await post({...sixIssue,chip:other})).status,409);
  const retry={...sixIssue,chip:other,memory:'erase',retryCapable:'1'};
  const replacement=unwrap(await(await post(retry)).json(),other,'retry:000000');
  assert.equal((await post(retry)).status,409);
  assert.equal((await post({body:retry.body,action:'image',uid:other},replacement.secret)).status,200);
  assert.equal((await post(recover(replacement.secret))).status,200);
  assert.equal(db0.prepare("SELECT count(*) n FROM inventory_operations WHERE kind='board_interrupted'").get().n,2);
  db0.exec("INSERT INTO serial_reservations VALUES('123981','r6','p')");
  const reuse={...retry,body:'123981'};
  assert.equal((await post({...reuse,memory:'keep'})).status,409);
  const again=unwrap(await(await post(reuse)).json(),other,'retry:123987');
  assert.equal((await post({body:reuse.body,action:'image',uid:other},again.secret)).status,200);
  const same=unwrap(await(await post({...retry,chip:uid6})).json(),uid6,'retry:123987');
  const result={body:retry.body,uid:uid6,sha256:sha,code:correct};
  assert.equal((await post({...result,action:'image'},same.secret)).status,200);
  assert.equal((await post({...result,action:'complete'},same.secret)).status,200);
  assert.equal((await post(recover(same.secret))).status,409);
  assert.equal((await post(retry)).status,409);
  assert.equal((await act('complete',correct)).status,403);
  db0.exec('ROLLBACK TO simulated_return;RELEASE simulated_return');
  console.log('PASS production interruption, rollback, replay, replacement, mandatory wipe, old UID reuse and late receipt');
 }
 assert.equal((await act('complete',correct)).status,200);
 const key=()=>db0.prepare("SELECT activation_key FROM board_station_jobs WHERE body='123987'").get().activation_key;
 const firstKey=key();assert.match(firstKey,/^[a-f0-9]{32}$/);
 assert.equal((await act('complete',correct)).status,200);assert.equal(key(),firstKey);
 assert.equal((await(await get('history',{body:'123987'})).json()).jobs[0].serial,'123987');
 console.log('PASS six-digit reservation, firmware version fence, readback, stable opaque QR key, history');
 if(!process.argv[2]){
 db0.exec('SAVEPOINT label_snapshot');
 db0.prepare("UPDATE records SET payload=? WHERE id='p'").run(JSON.stringify({name:'نام فعلی',model:'NEW'}));
 const oldLabel=await(await get('resolve',{body:'123987'})).json();
 assert.equal(oldLabel.labelName,'نام فعلی');assert.equal(oldLabel.labelModel,oldLabel.model);
 db0.prepare("UPDATE serial_runs SET payload=? WHERE id='r6'").run(JSON.stringify({serialGeneration:'HN-SWD-2',name:'نام زمان صدور',model:'SA10'}));
 const original=await(await get('resolve',{body:'123987'})).json();
 assert.equal(original.labelName,'نام زمان صدور');assert.equal(original.labelModel,'SA10');
 assert.equal(original.qr,oldLabel.qr);assert.equal(original.model,oldLabel.model);
 db0.exec('ROLLBACK TO label_snapshot; RELEASE label_snapshot');
 console.log('PASS production label identity, historical name, fallback and stable QR');
 const completed=await (await get('resolve',{body:'123987'})).json();
 assert.equal(completed.printedOnly,true);assert.equal(completed.qr,'https://newcrm.nafasyar.com/warranty/activate?q='+firstKey);
 const proxied=await route.GET(new Request('http://127.0.0.1:8787/api/board-station?view=resolve&body=123987&role=board-operator',{
  headers:{'x-forwarded-host':'wrong.invalid','x-forwarded-proto':'http'}
 }));
 assert.equal(proxied.status,200);
 const reprinted=await proxied.json();
 assert.equal(reprinted.qr,completed.qr);assert.equal(key(),firstKey);
 const form=load('app/warranty/activate/route.ts',{...common,'@/lib/registered-board':registry,'@/lib/release-number':{releaseNumber:268}});
 const response=await form.GET(new Request(reprinted.qr));
 assert.equal(response.status,200);
 const page=await response.text();
 assert.ok(page.includes('name="serial" readonly value="123987"'));
 assert.ok(page.includes('name="deviceCode" readonly value="'+correct+'"'));
 console.log('PASS production reprint via internal proxy preserves the public activation link and locked device fields');
 assert.equal((await (await get('resolve',{qr:firstKey})).json()).body,'123987');
 assert.equal((await post(sixIssue)).status,409);
 const prefix='phone-activation-event:'+require('node:crypto').createHash('sha256').update('123987').digest('hex')+':';
 for(const [i,purpose] of ['board','board','activate','code'].entries())db0.prepare('INSERT INTO flow_entities(id,type,data,created,updated,revision) VALUES(?,?,?,?,?,1)').run(prefix+i,'phone_activation_event',JSON.stringify({serial:'123987',purpose}),new Date().toISOString(),'now');
 const coverage=await(await get('warranty',{body:'123987'})).json();assert.equal(coverage.total,2);
 assert.equal((await get('warranty',{body:'123987',code:correct})).status,403);
 db0.prepare("UPDATE records SET payload=? WHERE id='p'").run(JSON.stringify({name:'Trial',model:'PERSIA',status:'فعال'}));
 const one={action:'reserve',product:'p',requestId:crypto.randomUUID()};
 for(let i=0;i<2;i++)assert.equal((await(await post(one)).json()).body,'123988');
 if(!legacy){
  db0.exec('SAVEPOINT automatic_reuse');
  const read=async r=>{const res=await r,value=await res.json();assert.equal(res.status,200,JSON.stringify(value));return value};
  const pick=(station=agent)=>({...one,agent:station,requestId:crypto.randomUUID()});
  const chip='0102030405060708090a0b0e',body='123987',old=()=>db0.prepare('SELECT * FROM board_station_jobs WHERE body=?').get(body);
  const original=old();
  for(const [serial,time,fail,sent] of [['123910',1,'verification',null],['123911',2,'returned',null],['123912',0,null,1],['123913',3,null,null]]){
   db0.prepare("INSERT INTO serial_reservations VALUES(?,'r6','p')").run(serial);
   db0.prepare("INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash,delivered_at,failure) VALUES(?,?,?,'local:board-operator',?,0,'HN-SWD-2',?,?,?)").run(serial,firmware,sha,time,'old:'+serial,sent,fail);
  }
  const first=pick(),second=pick('d'.repeat(512));
  const results=await Promise.all([read(post(first)),read(post(second))]);
  assert.deepEqual(results.map(x=>x.body).sort(),['123910','123911']);
  assert.equal((await read(post(first))).body,results[0].body);
  assert.equal(results.every(x=>x.requiresErase),true);
  const lease={...sixIssue,body:results[0].body,claim:first.requestId,retryCapable:'1',chip,memory:'erase'};
  for(const change of [{claim:'wrong'},{agent:second.agent},{memory:'keep'}])assert.equal((await post({...lease,...change})).status,409);
  const renewed=unwrap(await read(post(lease)),chip,'retry:000000');
  assert.equal((await post(lease)).status,409);
  assert.equal((await read(post({body:lease.body,action:'inspect'},renewed.secret))).durableFetch,true);
  assert.equal((await post({body:lease.body,action:'image',uid:chip},renewed.secret)).status,200);
  for(let n=0;n<2;n++)await read(post({body:lease.body,action:'fetch-failed'},renewed.secret));
  assert.equal((await post({body:'123987',action:'fetch-failed'},renewed.secret)).status,403);
  assert.equal((await post({body:lease.body,action:'image',uid:chip},renewed.secret)).status,403);
  const expired=await read(post(pick()));
  assert.equal(expired.body,'123913');
  db0.exec("UPDATE board_station_jobs SET expires=0 WHERE body='123913'");
  assert.equal((await read(post(pick()))).body,'123913');
  assert.equal((await read(post(pick()))).body,lease.body);
  assert.equal((await read(post(pick()))).body,'123989');
  assert.deepEqual(old(),original);
  db0.exec('ROLLBACK TO automatic_reuse;RELEASE automatic_reuse');
  console.log('PASS oldest failed first, simultaneous stations, claim binding, expiry, no delivered/verified reuse and fresh fallback');

  db0.exec('SAVEPOINT unused_test');
  const reserveIdle=(serial,overrides={},age=1200000)=>{
   const data={count:1,serialGeneration:'HN-SWD-2',...overrides};
   db0.prepare("INSERT INTO serial_runs VALUES(?,'p','tester','today',?,?)").run('run-'+serial,JSON.stringify(data),new Date(Date.now()-age).toISOString());
   db0.prepare("INSERT INTO serial_reservations VALUES(?,?,'p')").run(serial,'run-'+serial);
  };
  reserveIdle('000002',{count:2},2400000);
  reserveIdle('000003',{source:'serials'},2400000);
  reserveIdle('000004',{},2000000);
  db0.exec("INSERT INTO records(id,kind,payload,created) VALUES('device:000004','device','{}','now')");
  reserveIdle('000005',{},30000);
  reserveIdle('000008',{},2400000);
  db0.prepare("INSERT INTO flow_entities(id,type,data,created,updated,revision) VALUES('legacy-test','legacy_activation_event',?,'now','now',1)").run(JSON.stringify({event:{setSerial:'000008'}}));
  reserveIdle('000006',{},1500000);
  reserveIdle('000007');
  const runHistory=()=>db0.prepare("SELECT * FROM serial_runs ORDER BY id").all(),snapshot=runHistory();
  const grab=(key=agent)=>({...pick(key),resume:'1'});
  const request=grab(),earliest=await read(post(request));
  assert.equal(earliest.body,'000006');assert.ok(earliest.unused&&earliest.requiresErase);
  assert.deepEqual(await read(post(request)),earliest);
  assert.deepEqual(await read(post(grab())),earliest,'same operator and station resume the open lease');
  const otherStation=await read(post(grab(second.agent)));assert.equal(otherStation.body,'000007');
  const reclaim={...sixIssue,body:earliest.body,claim:earliest.claim,retryCapable:'1',chip,memory:'erase'};
  for(const change of [{agent:second.agent},{claim:otherStation.claim},{memory:'keep'},{chip:uid6}]){
   assert.equal((await post({...reclaim,...change})).status,409);
  }
  const reuse=unwrap(await read(post(reclaim)),chip,'retry:000000');
  const download=await post({body:reclaim.body,action:'image',uid:chip},reuse.secret);
  assert.equal(download.status,200);assert.equal(download.headers.get('X-HN-Unregistered-Uid'),chip);
  assert.deepEqual(runHistory(),snapshot);assert.deepEqual(old(),original);
  db0.exec("UPDATE board_station_jobs SET expires=0 WHERE body='000007'");
  assert.equal((await read(post(grab()))).body,'000007');
  db0.exec('ROLLBACK TO unused_test; RELEASE unused_test');
  db0.exec('SAVEPOINT race_test');
  reserveIdle('000002');reserveIdle('000003');
  const races=await Promise.all([read(post(grab())),read(post(grab(second.agent)))]);
  assert.deepEqual(races.map(x=>x.body).sort(),['000002','000003']);
  const freshStation='e'.repeat(512);
  const fresh=await read(post(grab(freshStation)));
  assert.equal(fresh.body,'123989');
  assert.equal((await read(post(grab(freshStation)))).body,fresh.body);
  assert.equal((await read(post(grab('b'.repeat(512))))).body,'123990');
  db0.exec('ROLLBACK TO race_test; RELEASE race_test');
  db0.exec('SAVEPOINT success_guard');
  const normalErase={...sixIssue,body:'123988',chip,memory:'erase'};
  assert.equal((await post({...normalErase,chip:uid6})).status,409);
  const grant=unwrap(await read(post(normalErase)),chip,'erase');
  onFetch=()=>db0.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES('board-previous:test','board_previous',?,'tester','now',1)").run(JSON.stringify({uid:chip}));
  const denied=await post({body:grant.body,action:'image',uid:chip},grant.secret);onFetch=null;
  assert.equal(denied.status,409);assert.equal(denied.headers.get('X-HN-Unregistered-Uid'),null);
  assert.deepEqual(old(),original);
  db0.exec('ROLLBACK TO success_guard; RELEASE success_guard');
  console.log('PASS orphaned single reservations, oldest first, station lease, concurrent picks, archive race, successful UID and immutable history');

  db0.exec('SAVEPOINT exchange_test');
  const proposal={action:'request-exchange',agent,chip,body,reason:'آزمون خرابی برد'};
  const start={...sixIssue,action:'issue-exchange',chip,memory:'erase',retryCapable:'1'};
  assert.equal((await post({...proposal,chip:uid6})).status,409);
  assert.equal((await post({...proposal,reason:''})).status,400);
  const send=async()=> (await read(post(proposal))).swap;
  const decide=(id,decision='approved')=>post({action:'decide-exchange',id,chip,body,decision},null,'?role=admin');
  for(const name of ['board-operator','technical','line-manager','quality','sales']){
   current=name;assert.equal((await historyLookup({serial:body})).status,403);
  }
  current='admin';
  for(const args of [{},{uid:'1'},{serial:'000000'},{serial:body,uid:chip},{serial:body,action:'inspect'},{serial:body,offset:-1}])
   assert.equal((await historyLookup(args)).status,400);
  preview=true;assert.equal((await historyLookup({serial:body})).status,403);preview=false;
  training=true;assert.equal((await historyLookup({serial:body})).status,403);training=false;
  const serialReport=await read(historyLookup({serial:body}));
  assert.equal(serialReport.job.code,correct);assert.equal(serialReport.job.uid,uid6);
  assert.deepEqual(await read(historyLookup({uid:uid6.toUpperCase()})),serialReport);
  assert.ok(!/ticket|activation|sha256|station_key|fingerprint|password|sealed/i.test(JSON.stringify(serialReport)));
  current='board-operator';
  const reviewCase=async(state)=>{
   db0.exec('SAVEPOINT review_case');
   const serial='123910';
   db0.prepare("INSERT INTO serial_reservations VALUES(?,'r6','p')").run(serial);
   db0.prepare("INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash,uid,delivered_at,failure,code,recorded_at) VALUES(?,?,?,'local:board-operator',14,0,'HN-SWD-2','fixture:private',?,15,?,?,?)")
    .run(serial,firmware,sha,chip,state==='failed'?'verification':null,state==='registered'?'1239101234':null,state==='registered'?16:null);
   const other=()=>db0.prepare('SELECT * FROM board_station_jobs WHERE body=?').get(serial),before=other();
   const request=await send();assert.equal(request.state,'pending');assert.equal(request.direct,undefined);
   assert.equal((await post({...start,swap:request.id})).status,409);
   assert.equal(request.review.body,serial);assert.equal(request.review.state,state);
   assert.deepEqual(other(),before);assert.deepEqual(old(),original);
   const continuation={action:'continue-exchange',id:request.id,agent,body,chip,releaseKey:request.review.releaseKey||''};
   for(const edits of [{agent:second.agent},{body:serial},{chip:uid6}]){
    assert.equal((await post({...continuation,...edits})).status,403);
   }
   for(const role of ['technical','quality','sales','line-manager']){
    current=role;assert.equal((await post(continuation)).status,403);
   }
   current='board-operator';
   preview=true;assert.equal((await post(continuation)).status,403);preview=false;
   training=true;assert.equal((await post(continuation)).status,403);training=false;
   if(state!=='failed'){
    assert.equal((await post(continuation)).status,409);
   }else{
    db0.exec('SAVEPOINT self_release');
    assert.equal((await post({...continuation,releaseKey:''})).status,409);
    assert.equal((await post({...continuation,releaseKey:'4-99'})).status,409);
    db0.exec("UPDATE board_station_jobs SET failure=NULL WHERE body='123910'");
    assert.equal((await post(continuation)).status,409);
    db0.exec("UPDATE board_station_jobs SET failure='verification' WHERE body='123910'");
    const released=(await read(post(continuation))).swap;
    assert.equal(released.state,'approved');assert.ok(released.direct);
    assert.equal(released.decisionBy,released.requester);assert.equal(released.released.body,serial);
    assert.deepEqual({...other()},{...before,uid:null});
    assert.equal((await post(continuation)).status,409);
    unwrap(await read(post({...start,swap:request.id})),chip,'retry:'+serial);
    assert.deepEqual(old(),original);
    db0.exec('ROLLBACK TO self_release; RELEASE self_release');
   }
   current='admin';
   const page=await read(get('exchanges'));assert.equal(page.items[0].review.state,state);
   const report=await read(historyLookup({uid:chip}));assert.equal(report.history[0].id,request.id);
   assert.equal(report.review.state,state);assert.equal(report.job.body,serial);
   assert.ok(!JSON.stringify(report).includes('fixture:private'));
   assert.equal((await decide(request.id)).status,409);
   const approve=()=>post({action:'decide-exchange',id:request.id,chip,body,decision:'approved',releaseKey:request.review.releaseKey||'fake'},null,'?role=admin');
   if(state!=='failed'){
    assert.equal((await approve()).status,409);assert.deepEqual(other(),before);await read(decide(request.id,'rejected'));
   }else{
    db0.exec("UPDATE board_station_jobs SET issued_at=18 WHERE body='123910'");
    assert.equal((await approve()).status,409);
    db0.exec("UPDATE board_station_jobs SET issued_at=14 WHERE body='123910'");
    db0.exec("CREATE TRIGGER stop_release BEFORE UPDATE ON board_station_jobs WHEN OLD.body='123910' BEGIN SELECT RAISE(ABORT,'constraint'); END");
    assert.equal((await approve()).status,409);assert.deepEqual(other(),before);
    db0.exec("DROP TRIGGER stop_release");
    await read(approve());assert.equal((await approve()).status,409);
    assert.deepEqual({...other()},{...before,uid:null});
    const prior=await read(historyLookup({serial}));assert.equal(prior.job.state,'failed');assert.equal(prior.history[0].releasedFrom,serial);
    assert.equal((await read(historyLookup({uid:chip}))).review.state,'reserved');
    current='board-operator';unwrap(await read(post({...start,swap:request.id})),chip,'retry:'+serial);
   }
   assert.deepEqual(old(),original);
   db0.exec('ROLLBACK TO review_case; RELEASE review_case');current='board-operator';
  };
  for(const state of ['registered','unresolved','failed'])await reviewCase(state);
  console.log('PASS admin exact serial/UID, role isolation, conflict review, explicit failure release, replay, stale and rollback protections');
  for(const state of ['registered','unresolved','retired']){
   db0.exec('SAVEPOINT prior_board');
   const serial='123910',done=state==='registered',label='e'.repeat(32);
   const other=()=>db0.prepare('SELECT * FROM board_station_jobs WHERE body=?').get(serial);
   const validCode=(n,suffix,u)=>Array.from({length:10},(_,i)=>n+suffix+i).find(c=>rules.matchesBoard(n,u,c));
   const previousCode=validCode(serial,'510',chip);assert.ok(previousCode);
   db0.prepare("INSERT INTO serial_reservations VALUES(?,'r6','p')").run(serial);
   if(state==='retired'){
    db0.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES('board-previous:old-fixture','board_previous',?,'local:board-operator','now',1)")
     .run(JSON.stringify({body:serial,uid:chip,protocol:'HN-SWD-2',operator:'local:board-operator',code:previousCode,firmware,issued:10,recorded:12}));
   }else{
    db0.prepare("INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash,uid,delivered_at,failure,code,recorded_at,station_key,activation_key) VALUES(?,?,?,'local:board-operator',14,0,'HN-SWD-2','fixture:private',?,15,NULL,?,?,?,?)")
      .run(serial,firmware,sha,chip,done?previousCode:null,done?16:null,fingerprint,done?label:null);
   }
   const late='9'.repeat(64),lateHash=require('node:crypto').createHash('sha256').update(late).digest('hex');
   if(state==='unresolved')db0.prepare('UPDATE board_station_jobs SET ticket_hash=? WHERE body=?').run(lateHash,serial);
   const reportLate=()=>post({action:'complete',body:serial,uid:chip,code:previousCode,sha256:sha},late);
   const before=other(),request=await send();
   assert.equal(request.state,'pending');assert.equal(request.review.state,state);assert.ok(request.review.releaseKey);
   assert.deepEqual(other(),before);
   const action={action:'continue-exchange',agent,body,chip,id:request.id,releaseKey:request.review.releaseKey,previous:serial,confirm:'separated'};
   for(const edits of [{previous:body},{releaseKey:''},{confirm:''},{releaseKey:'4-8'}])
    assert.equal((await post({...action,...edits})).status,409);
   assert.equal((await post({...action,agent:second.agent})).status,403);
   for(const role of ['technical','quality','sales','line-manager','admin']){
    current=role;assert.equal((await post(action)).status,403);
   }
   current='board-operator';
   db0.exec('SAVEPOINT changed_owner');
   if(done){
    db0.exec("INSERT INTO flow_entities(id,type,data,created,updated,revision) VALUES('device:123910','device','{}','now','now',1)");
   }else if(state==='retired'){
    db0.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_exchange_lock','unconfirmed','tester','now',1)").run('board-exchanging:'+chip);
   }else{
    assert.equal((await reportLate()).status,200);
    assert.equal(other().code,previousCode);
   }
   assert.equal((await post(action)).status,409);
   db0.exec('ROLLBACK TO changed_owner; RELEASE changed_owner');
   if(state!=='retired'){
    db0.exec("CREATE TRIGGER stop_detach BEFORE UPDATE ON board_station_jobs WHEN OLD.body='123910' BEGIN SELECT RAISE(ABORT,'constraint'); END");
    assert.equal((await post(action)).status,409);assert.deepEqual(other(),before);
    db0.exec('DROP TRIGGER stop_detach');
   }
   const released=(await read(post(action))).swap;
   assert.equal(released.state,'approved');assert.ok(released.direct);assert.equal(released.released.body,serial);
   assert.equal((await post(action)).status,409);
   assert.deepEqual(old(),original);
   if(state!=='retired'){
    assert.equal(other().uid,null);assert.equal(other().failure,'returned');assert.equal(other().activation_key,null);
    assert.notEqual(other().ticket_hash,before.ticket_hash);
    if(state==='unresolved')assert.equal((await reportLate()).status,403);
   }
   current='admin';
   const report=await read(historyLookup({serial}));
   assert.ok(report.history.some(row=>row.kind===(state==='unresolved'?'board_interrupted':'board_previous')&&row.uid===chip));
   assert.ok(!JSON.stringify(report).includes(label));assert.ok(!JSON.stringify(report).includes('fixture:private'));
   current='board-operator';
   const grant=unwrap(await read(post({...start,swap:request.id})),chip,state==='retired'?'retry:000000':'retry:'+serial);
   assert.equal((await post({action:'image',uid:chip,body},grant.secret)).status,200);
   const code=validCode(body,'510',chip);
   assert.equal((await post({action:'complete',uid:chip,body,sha256:sha,code},grant.secret)).status,200);
   assert.equal(old().code,code);assert.equal(old().activation_key,original.activation_key);
   if(done){
    const fresh='0102030405060708090a0b0f';
    const renew=unwrap(await read(post({...sixIssue,body:serial,chip:fresh,memory:'erase',retryCapable:'1'})),fresh,'retry:000000');
    assert.equal((await post({action:'image',uid:fresh,body:serial},renew.secret)).status,200);
    assert.equal((await post({action:'complete',uid:fresh,body:serial,sha256:sha,code:validCode(serial,'511',fresh)},renew.secret)).status,200);
    assert.equal(other().activation_key,label);assert.equal(other().uid,fresh);
    assert.ok((await read(get('resolve',{body:serial}))).qr.includes(label));
   }
   db0.exec('ROLLBACK TO prior_board; RELEASE prior_board');
   assert.deepEqual(old(),original);
   console.log('PASS operator reuse, audit, stale approval, replay, same station and QR',state);
  }
  db0.exec('SAVEPOINT reserved_board');
  // A normal ticket created before the approval cannot deliver the reserved board.
  const beforeHold=unwrap(await read(post(normalErase)),chip,'erase');
  const held=await send();
  const cancel={action:'cancel-exchange',id:held.id,body,chip,agent};
  db0.exec("SAVEPOINT same_role; UPDATE flow_entities SET data=json_set(data,'$.bindings[0].profileId','board-operator') WHERE id='member-role-assignment:quality'");
  current='quality';assert.equal((await post(cancel)).status,403);
  db0.exec("ROLLBACK TO same_role; RELEASE same_role");current='board-operator';
  assert.equal(held.state,'approved');
  const busy=await post(normalErase);
  assert.equal(busy.status,409);assert.ok((await busy.json()).error.includes(body));
  const take=()=>post({action:'image',uid:chip,body:normalErase.body},beforeHold.secret);
  assert.equal((await take()).status,409);
  db0.exec("SAVEPOINT previous_conflict");
  db0.prepare("UPDATE board_station_jobs SET uid=? WHERE body=?").run(chip,normalErase.body);
  assert.ok((await read(get('resolve',{body}))).swap.blocked.includes(normalErase.body));
  await read(post(cancel));
  assert.equal(db0.prepare("SELECT uid FROM board_station_jobs WHERE body=?").get(normalErase.body).uid,chip);
  assert.deepEqual(old(),original);
  db0.exec("ROLLBACK TO previous_conflict; RELEASE previous_conflict");
  for(const other of ['quality','technical','line-manager','sales']){
   current=other;assert.equal((await post(cancel)).status,403);
  }
  current='board-operator';
  for(const changed of [{agent:second.agent},{body:'123988'},{chip:uid6}])assert.equal((await post({...cancel,...changed})).status,403);
  preview=true;assert.equal((await post(cancel)).status,403);preview=false;
  assert.equal((await read(post(cancel))).cancelled,true);
  assert.equal((await post(cancel)).status,409);
  assert.equal((await post({...start,swap:held.id})).status,409);
  const savedSwap=id=>JSON.parse(db0.prepare('SELECT payload FROM inventory_operations WHERE id=?').get('board-swap:'+id).payload);
  assert.equal(savedSwap(held.id).cancelledBy,'local:board-operator');
  assert.equal(savedSwap(held.id).reason,proposal.reason);
  assert.equal((await take()).status,200);
  const another='0102030405060708090a0b0f';
  const changed=(await read(post({...proposal,chip:another}))).swap;
  assert.equal(changed.state,'approved');assert.notEqual(changed.id,held.id);
  assert.deepEqual(old(),original);
  db0.exec('ROLLBACK TO reserved_board; RELEASE reserved_board');
  db0.exec('SAVEPOINT policy_swap');
  const stale=await send(),oldStart={...start,swap:stale.id};
  const nextRule=rules.testedReleases.find(r=>r.versionId==='firmware:next');
  nextRule.protocol='HN-SWD-2';
  db0.exec("UPDATE records SET payload=json_set(payload,'$.version','NEW') WHERE id='firmware:next'");
  current='technical';await read(post({...approve,firmware:'firmware:next',revision:start.revision}));current='board-operator';
  assert.equal((await post(oldStart)).status,409);
  const refreshed=(await read(get('resolve',{body}))).swap;
  assert.equal(refreshed.production.version,'NEW');
  assert.equal(refreshed.id,stale.id);assert.equal(savedSwap(stale.id).version,stale.version);
  const switched=unwrap(await read(post({...oldStart,revision:String(refreshed.production.revision)})),chip,'retry:000000');
  assert.equal(savedSwap(stale.id).previousProduction.version,stale.version);
  assert.equal(savedSwap(stale.id).firmware,'firmware:next');
  assert.equal((await post({...cancel,id:stale.id})).status,409);
  assert.equal((await post({...normalErase,revision:String(refreshed.production.revision)})).status,409);
  assert.equal((await read(post({action:'inspect',body,uid:chip},switched.secret))).version,'NEW');
  assert.equal((await post({action:'image',body,uid:chip},switched.secret)).status,200);
  assert.equal((await post({...cancel,id:stale.id})).status,409);
  assert.deepEqual(old(),original);
  const updatedCode=Array.from({length:10},(_,i)=>'123987510'+i).find(c=>rules.matchesBoard(body,chip,c));
  await read(post({action:'complete',body,uid:chip,code:updatedCode,sha256:sha},switched.secret));
  assert.equal(old().firmware_id,'firmware:next');assert.equal(old().activation_key,original.activation_key);
  assert.equal(savedSwap(stale.id).previousProduction.firmware,firmware);
  delete nextRule.protocol;
  db0.exec('ROLLBACK TO policy_swap; RELEASE policy_swap');
  console.log('PASS exclusive reservation, owned cancellation, station, roles, changed UID, revision refresh and delivery');
  let s=await send();
  assert.equal(s.state,'approved');assert.equal(s.direct,true);assert.equal(s.decisionBy,undefined);
  assert.deepEqual(old(),original);assert.equal((await post({...proposal,agent:second.agent})).status,409);
  const repeated=await read(post(proposal));assert.equal(repeated.existing,true);assert.equal(repeated.swap.id,s.id);
  assert.equal((await post({...proposal,chip:'a'.repeat(24)})).status,409);
  assert.equal((await get('exchanges')).status,403);
  assert.equal((await decide(s.id)).status,403);
  assert.equal((await post({...start,swap:s.id,agent:second.agent})).status,409);
  current='admin';preview=true;assert.equal((await decide(s.id)).status,403);preview=false;
  assert.equal((await read(get('exchanges'))).items.length,0);
  assert.equal((await read(get('exchanges',{all:'1'}))).items[0].id,s.id);
  await read(decide(s.id,'rejected'));assert.equal((await decide(s.id)).status,409);
  current='board-operator';assert.equal((await post({...start,swap:s.id})).status,409);
  const approveSwap=async()=>{
   const next=await send();assert.equal(next.state,'approved');assert.equal(next.direct,true);assert.equal(next.decisionBy,undefined);
   return {...start,swap:next.id};
  };
  const revoked=await approveSwap();
  current='admin';await read(decide(revoked.swap,'rejected'));current='board-operator';
  assert.equal((await post(revoked)).status,409);
  const failedSwap=await approveSwap();
  const stopped=unwrap(await read(post(failedSwap)),chip,'retry:000000');
  const invoke=(ticket,action,extra={})=>post({action,uid:chip,body,sha256:sha,...extra},ticket.secret);
  assert.equal((await invoke(stopped,'image')).status,200);
  const hash=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
  const recycle={action:'return-interrupted',agent,confirm:'return',ref:hash('hn-interrupted-v1:'+hash(stopped.secret))};
  await read(post(recycle));await read(post(recycle));
  assert.equal((await invoke(stopped,'returned')).status,200);
  assert.deepEqual(old(),original);
  assert.equal((await post(failedSwap)).status,409);
  const approved=await approveSwap();
  for(const change of [{chip:uid},{memory:'keep'},{body:'123988'},{agent:second.agent}])assert.equal((await post({...approved,...change})).status,409);
  const issued=await Promise.all([post(approved),post(approved)]);
  assert.deepEqual(issued.map(r=>r.status).sort(),[200,409]);
  const ticket=unwrap(await read(issued.find(r=>r.ok)),chip,'retry:'+body);
  assert.equal((await read(invoke(ticket,'inspect'))).body,body);
  assert.equal((await invoke(ticket,'image',{uid:uid6})).status,409);
  assert.equal((await invoke(ticket,'image')).status,200);
  assert.equal((await invoke(ticket,'image')).status,409);
  assert.equal((await post({...sixIssue,body:'123988',chip,memory:'erase',retryCapable:'1'})).status,409);
  assert.equal((await invoke(ticket,'complete',{code:correct})).status,409);
  assert.deepEqual(old(),original);
  const newCode=Array.from({length:10},(_,i)=>'123987510'+i).find(c=>rules.matchesBoard(body,chip,c));
  assert.ok(newCode);
  const finish=()=>invoke(ticket,'complete',{code:newCode});
  db0.exec("CREATE TRIGGER reject_switch BEFORE UPDATE ON board_station_jobs WHEN OLD.body='123987' BEGIN SELECT RAISE(ABORT,'constraint'); END");
  assert.equal((await finish()).status,409);assert.deepEqual(old(),original);
  db0.exec("DROP TRIGGER reject_switch");
  await read(finish());await read(finish());
  assert.equal(old().code,newCode);assert.equal(old().uid,chip);assert.equal(key(),firstKey);
  assert.equal((await read(get('resolve',{qr:firstKey}))).completedSwap,approved.swap);
  assert.equal((await read(get('warranty',{body}))).total,coverage.total);
  assert.equal((await post(sixIssue)).status,409);
  assert.equal((await invoke(ticket,'image')).status,409);
  const previousResult=await read(get('history',{body}));
  assert.deepEqual(previousResult.jobs.map(x=>x.state),['done','retired']);
  current='quality';assert.equal((await read(get('history',{code:correct}))).jobs[0].state,'retired');current='board-operator';
  const archive=JSON.parse(db0.prepare("SELECT payload FROM inventory_operations WHERE id=?").get('board-previous:'+approved.swap).payload);
  assert.equal((await post({...sixIssue,body:'123988',memory:'erase',retryCapable:'1',chip:uid6})).status,409,'retired successful UID is protected');
  assert.equal(archive.code,correct);assert.equal(archive.uid,uid6);assert.equal(archive.recorded,original.recorded_at);
  current='admin';
  const retired=await read(historyLookup({uid:uid6}));
  assert.equal(retired.review.state,'retired');assert.equal(retired.history.find(x=>x.kind==='board_previous').code,correct);
  const updated=await read(historyLookup({serial:body}));assert.equal(updated.job.uid,chip);assert.equal(updated.job.code,newCode);
  assert.ok(updated.history.some(x=>x.kind==='board_interrupted'));
  assert.ok(!/activation_key|station_key|sha256|ticket|fixture:private/.test(JSON.stringify(updated)));
  current='admin';const history=await read(get('exchanges',{all:'1'}));current='board-operator';
  assert.equal(history.items.length,4);assert.ok(history.items.every(row=>!row.ticket&&row.direct&&row.requester==='local:board-operator'&&
   (row.state==='rejected'?row.decisionBy==='local:admin':!row.decisionBy)));
  db0.exec('ROLLBACK TO exchange_test;RELEASE exchange_test');
  console.log('PASS direct operator exchange, admin cancellation, rejected/interrupted swaps, atomic rollback, UID exclusivity, double issue, QR, warranty, receipt replay and history');
 }
 const lab=(data,key)=>route.POST(new Request('https://test.local/api/board-station?lab=1',{method:'POST',headers:key?{authorization:'Bearer '+key}:{origin:'https://test.local'},body:JSON.stringify(data)}));
 assert.equal(db0.prepare("SELECT actor FROM serial_runs WHERE id=?").get(one.requestId).actor,'local:board-operator');
 const spec={agent,chip:uid,memory:'keep',action:'issue',product:'p',trial:firmware};
 assert.equal((await lab(spec)).status,409);
 rules.labReleases.push({...rules.testedReleases[0]});
 assert.equal((await(await get('models',{lab:'1'})).json()).models[0].trial,firmware);
 current='quality';assert.equal((await lab(spec)).status,403);assert.equal((await get('history',{lab:'1'})).status,403);current='board-operator';
 assert.equal((await lab({...spec,body:'123987'})).status,400);
 const test=unwrap(await (await lab(spec)).json());assert.equal(test.serial,'990002');
 const labUid='0102030405060708090a0b0e',runLab=(action,extra={})=>lab({body:test.body,action,uid:labUid,sha256:sha,...extra},test.secret);
 assert.equal((await post({body:test.body,action:'inspect'},test.secret)).status,403);
 assert.equal((await(await runLab('inspect')).json()).lab,true);
 db0.exec("UPDATE flow_entities SET data=json_set(data,'$.bindings',json('[]')) WHERE id='member-role-assignment:board-operator'");
 assert.equal((await runLab('image')).status,403);assert.equal((await lab(spec)).status,403);
 db0.exec("UPDATE flow_entities SET data=json_set(data,'$.bindings',json_array(json_object('profileId','board-operator'))) WHERE id='member-role-assignment:board-operator'");
 assert.equal((await runLab('image',{uid:uid6})).status,409);
 db0.exec('SAVEPOINT simulated_chip_hold');
 db0.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_erase_hold','{}','tester','now',1)").run('board-erase:'+labUid);
 assert.equal((await runLab('image')).status,409,'interrupted production chip stays out of lab');
 db0.exec('ROLLBACK TO simulated_chip_hold; RELEASE simulated_chip_hold');
 assert.equal((await runLab('image')).status,200);
 assert.equal((await runLab('image')).status,409);db0.exec('UPDATE board_station_lab SET expires=0');
 assert.equal((await runLab('complete',{code:correct})).status,409);
 const valid=Array.from({length:10},(_,i)=>'990002510'+i).find(c=>rules.matchesBoard(test.body,labUid,c));
 const ack=await(await runLab('complete',{code:valid})).json();assert.equal(ack.activation,activation.activationFromValidatedDigits(valid));
 assert.equal((await runLab('complete',{code:valid})).status,200);
 assert.equal((await(await get('history',{body:test.body})).json()).jobs.length,0);
 const day=calendar.solarDateText(calendar.localDay());
 const trialHistory=await(await get('history',{lab:'1',day:calendar.persianDigits(day),model:'persia'})).json();
 assert.equal(trialHistory.jobs[0].labelModel,'PERSIA');assert.equal(trialHistory.jobs[0].activation,ack.activation);assert.equal(trialHistory.jobs[0].uid,undefined);
 const labJob=trialHistory.jobs[0];
 const report={action:'lab-result',body:test.body,job:String(labJob.id),verdict:'fail',note:'تست کارکرد'};
 const submitReport=r=>post(r,null,'?role=board-operator');
 const productionBefore=db0.prepare('SELECT * FROM board_station_policy').all();
 assert.equal((await submitReport({...report,note:''})).status,400);
 assert.equal((await submitReport({...report,body:'990099'})).status,409);
 assert.equal((await get('decisions',{product:'p'})).status,403);
 current='quality';assert.equal((await submitReport(report)).status,403);current='board-operator';
 db0.exec('SAVEPOINT ownership');
 db0.prepare("UPDATE board_station_lab SET operator='local:other' WHERE id=?").run(labJob.id);
 assert.equal((await submitReport(report)).status,409);
 db0.exec('ROLLBACK TO ownership; RELEASE ownership');
 preview=true;assert.equal((await submitReport(report)).status,403);preview=false;
 assert.equal((await submitReport(report)).status,200);
 assert.equal((await submitReport({...report,verdict:'pass'})).status,409);
 current='admin';
 const labRow=db0.prepare('SELECT product_id,firmware_id FROM board_station_lab WHERE id=?').get(labJob.id);
 const scope={lab:'1',product:labRow.product_id,firmware:labRow.firmware_id};
 const history=(await(await get('history',scope)).json()).jobs;
 assert.equal(history[0].report.verdict,'fail');assert.equal(history[0].report.by,'board-operator');
 assert.equal(history[0].activation,null);assert.equal(history[0].uid,undefined);
 assert.equal((await(await get('history',{...scope,firmware:'other'})).json()).jobs.length,0);
 assert.deepEqual(db0.prepare('SELECT * FROM board_station_policy').all(),productionBefore);
 current='board-operator';
 assert.equal((await get('history',{day:'1405/13/30'})).status,400);
 assert.equal((await(await get('history',{day:'1402/01/01'})).json()).jobs.length,0);
 assert.equal((await get('resolve',{body:test.body})).status,404);
 assert.equal(db0.prepare('SELECT count(*) n FROM service_activations').get().n,0);
 if(legacy){
  const next=unwrap(await (await lab(spec)).json());
  db0.exec(fs.readFileSync('drizzle/0047_board_station_agents.sql','utf8'));
  assert.equal(await ordinaryGeneration(),'HN-SWD-2','migration default preserves approved numbering');
  assert.equal((await runLab('complete',{code:valid})).status,200,'offline receipt after upgrade');
  const getNew=()=>lab({body:next.body,action:'image',uid:'ab'.repeat(12),sha256:sha},next.secret);
  assert.equal((await getNew()).status,200);assert.equal((await getNew()).status,409);
  assert.equal((await act('complete',correct)).status,200,'production receipt after upgrade');
  const pre=db0.prepare("SELECT * FROM board_station_lab ORDER BY id").all();
  const blocked=await lab({...spec,chip:labUid,memory:'erase'});
  assert.equal(blocked.status,503);assert.match((await blocked.json()).error,/۰۰۴۸/);
  db0.exec(fs.readFileSync('drizzle/0048_board_station_lab_erase.sql','utf8'));
  const upgraded=db0.prepare('SELECT * FROM board_station_lab ORDER BY id').all();
  assert.deepEqual(upgraded.map(({erase_uid,...rest})=>({...rest})),pre.map(r=>({...r})));
  assert.equal((await runLab('complete',{code:valid})).status,200);
  assert.equal((await getNew()).status,409);
  console.log('PASS schema upgrade with pending trial and offline receipts');
 }
 // Multiple serials for one lab UID require erase in the sealed order.
 const repeat=async(chip,memory='erase',extra={})=>{
  const issued=await lab({...spec,chip,memory,...extra});
  assert.equal(issued.status,200,await issued.clone().text());
  const t=unwrap(await issued.json(),chip,memory);
  return {body:t.body,act:(action,extra={})=>lab({body:t.body,action,uid:chip,sha256:sha,...extra},t.secret)};
 };
 const prodBefore=db0.prepare('SELECT * FROM board_station_jobs ORDER BY id').all();
 const serialCount=db0.prepare('SELECT count(*) n FROM serial_reservations').get().n;
 const blockedErase=async(chip,reason,body,extra={})=>{
  const count=()=>db0.prepare('SELECT count(*) n FROM board_station_lab').get().n;
  const before=count(),r=await lab({...spec,chip,memory:'erase',...extra});
  assert.equal(r.status,409);assert.equal(r.headers.get('X-HN-Lab-Stop'),reason);
  const {error}=await r.json();assert.ok(error.includes(body),error);
  assert.equal(error.includes('مدیر سیستم'),reason==='registered');assert.equal(count(),before);
 };
 await blockedErase(uid6,'registered','123987');
 await blockedErase(uid,'registered',body);
 const registered=prodBefore.find(row=>row.body==='123987');
 await blockedErase(registered.uid,'registered','123987',{retryLab:'1'});
 db0.exec('SAVEPOINT lab_guard');
 const chip='ababcdcd0102030405060708';
 const late=await repeat(chip);
 db0.prepare("UPDATE board_station_jobs SET uid=? WHERE body='123987'").run(chip);
 const collision=await late.act('image');
 assert.equal(collision.status,409);assert.equal(collision.headers.get('X-HN-Lab-Serial'),'123987');
 assert.equal(collision.headers.get('X-HN-Lab-Erase-Uid'),null);
 db0.prepare("UPDATE board_station_jobs SET activation_key=NULL,recorded_at=NULL,code=NULL,failure=NULL,delivered_at=?,expires=0 WHERE body='123987'").run(Date.now());
 await blockedErase(chip,'active','123987');
 db0.prepare("UPDATE board_station_jobs SET delivered_at=NULL,expires=? WHERE body='123987'").run(Date.now()+60000);
 await blockedErase(chip,'active','123987');
 db0.exec("UPDATE board_station_jobs SET failure='verification',expires=0 WHERE body='123987'");
 const insertOp=db0.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,'tester','now',1)");
 insertOp.run('board-erase:'+chip,'board_erase_hold',JSON.stringify({body:'123987'}));
 const refused=await repeat(chip,'keep');
 assert.equal((await refused.act('image',{memory:'erase'})).status,409);
 insertOp.run('board-swap:fixture','board_exchange',JSON.stringify({body:'123987',uid:chip,state:'approved'}));
 await blockedErase(chip,'active','123987');
 assert.equal((await late.act('image')).status,409);
 db0.exec("DELETE FROM inventory_operations WHERE id='board-swap:fixture'");
 const snapshot=()=>['board_station_jobs','inventory_operations'].map(table=>db0.prepare('SELECT * FROM '+table+' ORDER BY id').all());
 const intact=snapshot();
 const download=await late.act('image');
 assert.equal(download.status,200);assert.equal(download.headers.get('X-HN-Lab-Erase-Uid'),chip);
 assert.deepEqual(snapshot(),intact);
 db0.exec('ROLLBACK TO lab_guard; RELEASE lab_guard');
 console.log('PASS lab-only erase after failure, retained hold, archived and current production, active operations and final grant race');
 const keep=await repeat(labUid,'keep');
 assert.equal((await keep.act('image',{memory:'erase'})).status,409);
 const interrupted=await repeat(labUid);
 assert.equal((await interrupted.act('image',{uid:'ab'.repeat(12)})).status,409);
 assert.equal((await interrupted.act('image')).status,200);
 await blockedErase(labUid,'active',interrupted.body);
 await blockedErase(labUid,'active',interrupted.body,{agent:'d'.repeat(512),retryLab:'1'});
 const next=await repeat(labUid,'erase',{retryLab:'1'});
 assert.equal((await next.act('image')).status,200);
 assert.equal((await next.act('image')).status,409);
 assert.notEqual(next.body,test.body);
 const newCode=Array.from({length:10},(_,i)=>next.body+'510'+i).find(c=>rules.matchesBoard(next.body,labUid,c));
 assert.equal((await next.act('complete',{code:valid})).status,409);
 const result=await(await next.act('complete',{code:newCode})).json();
 assert.equal(result.activation,activation.activationFromValidatedDigits(newCode));
 assert.equal((await next.act('complete',{code:newCode})).status,200);
 const recent=await(await get('history',{lab:'1'})).json();
 assert.equal(recent.jobs.find(r=>r.body===test.body).code,valid);
 assert.equal(recent.jobs.find(r=>r.body===next.body).code,newCode);
 assert.equal(recent.jobs.find(r=>r.body===interrupted.body).state,'pending');
 const freshUid='0102030405060708090a0b0f';
 assert.equal((await (await repeat(freshUid)).act('image')).status,200);
 assert.equal((await (await repeat(freshUid,'keep')).act('image')).status,409);
 assert.equal(db0.prepare('SELECT count(*) n FROM serial_reservations').get().n,serialCount);
 assert.deepEqual(db0.prepare('SELECT * FROM board_station_jobs ORDER BY id').all(),prodBefore);
 assert.throws(()=>db0.prepare('INSERT INTO serial_reservations VALUES(?,?,?)').run(next.body,'r','p'),/LAB_SERIAL_CONFLICT/);
 assert.equal(db0.prepare('SELECT count(*) n FROM service_activations').get().n,0);
 assert.deepEqual(db0.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log('PASS lab-only repeated erase, interrupted trial, both histories, no reuse in keep/production');
 console.log('PASS isolated trial, real five-digit receipt function, serial-only coverage, reprint, allocation, date filters');
 }
 if(!sixBridge)delete rules.testedReleases[0].protocol;
 if(process.argv[2]){
  db0.exec("INSERT INTO serial_reservations VALUES('EXTRA','r','p'); DELETE FROM board_station_jobs; DELETE FROM sqlite_sequence WHERE name='board_station_jobs';");
  const t=sixBridge?unwrap(await (await post(sixIssue)).json()):null;
  const gateway=process.argv.includes('--gateway');
  const loseReceipt=process.argv[3]==='--drop-ack';
  const actions=[];
  const http=require('node:http').createServer(async(req,res)=>{
   try{let parts=[];for await(const chunk of req)parts.push(chunk);
    const action=JSON.parse(Buffer.concat(parts)).action;
    actions.push(action);
    if(gateway&&!req.headers.cookie&&action==='inspect'){
     res.writeHead(307,{Location:req.url,'Set-Cookie':'session=test; Path=/; HttpOnly'});res.end();return;
    }
    if(gateway)assert.equal(req.headers.cookie,'session=test');
    const r=await route.POST(new Request('https://test.local/api/board-station',{method:'POST',headers:{authorization:req.headers.authorization},body:Buffer.concat(parts)}));
    if(loseReceipt&&action==='complete'&&actions.filter(x=>x==='complete').length===1&&r.status===200){
     res.writeHead(503);res.end();return;
    }
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
   }catch{res.writeHead(500);res.end()}
  });
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  try{
   const child=require('node:child_process').spawn(sixBridge?'python':process.argv[2],[...(sixBridge?[sixBridge,process.argv[2]]:['--integration']),String(http.address().port)],{stdio:['pipe',sixBridge?'inherit':'pipe','inherit']});
   const closed=new Promise(resolve=>child.on('close',resolve));
   if(sixBridge)child.stdin.end(JSON.stringify(t));
   else{
    const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]();
    const publicKey=(await lines.next()).value;
    assert.match(publicKey,/^[a-f0-9]{512}$/);
    current='board-operator';
    const sealedTicket=await(await post({...issue,agent:publicKey})).json();
    assert.ok(sealedTicket.sealed&&!sealedTicket.secret);
    child.stdin.end(JSON.stringify({...sealedTicket,envelope:sealedTicket.sealed,run:crypto.randomUUID(),action:'start'}));
    for await(const line of lines)console.log(line);
   }
   assert.equal(await closed,0);
   assert.equal(db0.prepare('SELECT code FROM board_station_jobs WHERE body=?').get(sixBridge?'123987':body).code,sixBridge?'1239875087':code);
   if(gateway)assert.deepEqual(actions,['inspect','inspect','image','complete']);
   if(loseReceipt){
    assert.deepEqual(actions,['inspect','image','complete','complete']);
    assert.equal(db0.prepare('SELECT count(*) n FROM board_station_jobs WHERE code IS NOT NULL').get().n,1);
    console.log('PASS lost acknowledgment: retry only receipt, one job, one image');
   }
   console.log('PASS Windows client -> local route -> mock SWD -> recorded SQLite receipt');
  }finally{http.close()}
 }
}
run().catch(e=>{console.error(e);process.exitCode=1});
