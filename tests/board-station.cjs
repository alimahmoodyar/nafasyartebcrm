// Isolated station fixture. No remote connections, production data or USB access.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict');
const db0=new (require('node:sqlite').DatabaseSync)(':memory:');
db0.exec('PRAGMA foreign_keys=ON');
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db0.exec(fs.readFileSync('drizzle/'+f,'utf8'));
const db={prepare(s){let q=db0.prepare(s);return{bind(...p){return{async first(){return q.get(...p)??null},async all(){return {results:q.all(...p)}}}}}}};
function load(file,imports={}){
 const x={};const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 new Function('exports','require',js)(x,key=>{assert.ok(key in imports,key);return imports[key]});return x;
}
let role=true,training=false,damaged=false;
class AccessError extends Error{constructor(m,status){super(m);this.status=status}}
const auth={AccessError,can:()=>role,requireAccess:async()=>({userId:'local:'+current,isAdmin:current==='admin'}),checkOrigin:r=>{if(r.headers.get('origin')!=='https://test.local')throw new AccessError('origin',403)},accessResponse:e=>{if(!(e instanceof AccessError))throw e;return Response.json({error:e.message},{status:e.status})}};
const image=new TextEncoder().encode(':020000040800F2\n:0A000000C01F0020090000080000E6\n:00000001FF\n');
const sha=require('node:crypto').createHash('sha256').update(image).digest('hex');
const fw=load('lib/firmware.ts',{'./batch-number':{}});
const common={'@/lib/storage':{storage:()=>db},'@/lib/authorization':auth};
const ctx={trainingContext:{getStore:()=>training}};
const bucket={get:async()=>({arrayBuffer:async()=>damaged?new ArrayBuffer(1):image.buffer})};
const files=load('lib/firmware-storage.ts',{...common,'./training-context':ctx,'cloudflare:workers':{env:{BUCKET:bucket}}});
const rules=load('lib/board-station.ts',{'./board-station-approved.json':{default:[]}});
const route=load('app/api/board-station/route.ts',{...common,'@/lib/firmware-storage':files,'@/lib/firmware':fw,'@/lib/board-station':rules,'@/lib/training-context':ctx});
const body='DEMO-14050925-0001',firmware='firmware:test',uid='0102030405060708090a0b0c';
db0.exec("INSERT INTO records(id,kind,payload,created) VALUES('p','product','{}','now'),('firmware:test','firmware','{\"version\":\"DEMO\",\"board\":\"STM32F030C8\",\"deviceModel\":\"PERSIA\"}','now'); INSERT INTO serial_runs VALUES('r','p','tester','today','{}','now');");
for(const serial of [body,'OTHER'])db0.prepare("INSERT INTO serial_reservations VALUES(?,'r','p')").run(serial);
db0.prepare("INSERT INTO firmware_files VALUES('firmware:test','key','fixture.hex',?,?,'now','test')").run(image.length,sha);
const post=(payload,key)=>route.POST(new Request('https://test.local/api/board-station',{method:'POST',headers:key?{authorization:'Bearer '+key}:{origin:'https://test.local'},body:JSON.stringify(payload)}));
let current='board-operator';
for(const id of ['technical','board-operator','line-manager','quality','firmware-engineer']){
 db0.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'unit','active','{}','now','now')").run(id,id+'@test.local',id);
 db0.prepare("INSERT INTO flow_entities(id,type,data,created,updated,revision) VALUES(?,'member_role_assignment',?,'now','now',1)").run('member-role-assignment:'+id,JSON.stringify({memberId:id,bindings:[{profileId:id}]}));
}
const issue={action:'issue',body,product:'p',revision:'1'};
const approve={action:'approve',product:'p',firmware,revision:'0'};
const get=(view,fields={})=>route.GET(new Request('https://test.local/api/board-station?'+new URLSearchParams({view,role:current,...fields})));
async function run(){
 assert.equal((await post(approve)).status,403);
 current='technical';
 assert.equal((await post(approve)).status,403);
 rules.testedReleases.push({versionId:firmware,productId:'p',board:'STM32F030C8',deviceModel:'PERSIA',sha256:sha});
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
 const ticket=await (await post(issue)).json();assert.ok(ticket.secret);assert.equal(ticket.serial,'00001');
 assert.equal((await post({...issue,body:'OTHER',serial:'11111'})).status,400);
 assert.equal((await post({body,action:'inspect',serial:'11111'},ticket.secret)).status,400);
 assert.equal((await post(issue)).status,409);
 const submit=(action,extra={})=>post({action,uid,body,sha256:sha,...extra},ticket.secret);
 db0.exec("UPDATE app_members SET status='inactive' WHERE id='board-operator'");
 assert.equal((await submit('inspect')).status,403);
 db0.exec("UPDATE app_members SET status='active' WHERE id='board-operator'");
 assert.equal((await submit('failed')).status,200);
 assert.equal((await(await get('history')).json()).jobs[0].state,'failed');
 assert.equal((await( await submit('inspect')).json()).serial,'00001');
 assert.equal((await post({body,action:'inspect'},'b'.repeat(64))).status,403);
 const code='0000105088';
 assert.equal((await submit('complete',{code})).status,409);
 damaged=true;assert.equal((await submit('image')).status,409);damaged=false;
 const img=await submit('image');assert.equal(img.status,200);assert.deepEqual(new Uint8Array(await img.arrayBuffer()),image);
 assert.equal((await submit('image',{uid:'a'.repeat(24)})).status,409);
 const ticket2=await (await post({...issue,body:'OTHER'})).json();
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
  assert.equal((await(await get('history',{code})).json()).jobs[0].body,body);
 }
 current='technical';
 assert.equal((await post({...approve,revision:'2'})).status,200);
 current='board-operator';issue.revision='3';
 db0.exec("UPDATE board_station_jobs SET expires=0 WHERE body='OTHER'");
 assert.equal((await post({body:'OTHER',action:'inspect'},ticket2.secret)).status,403);
 const renewed=await(await post({...issue,body:'OTHER'})).json();assert.equal(renewed.serial,ticket2.serial);
 assert.equal((await(await post({body:'OTHER',action:'inspect'},renewed.secret)).json()).serial,'00002');
 console.log('PASS role, training, digest, body, ticket scope, expiry, uniqueness, leading zeros, code, idempotency, lookup');
 if(process.argv[2]){
  db0.exec("INSERT INTO serial_reservations VALUES('EXTRA','r','p'); DELETE FROM board_station_jobs; DELETE FROM sqlite_sequence WHERE name='board_station_jobs';");
  const t=await(await post(issue)).json();
  const loseReceipt=process.argv[3]==='--drop-ack';
  const actions=[];
  const http=require('node:http').createServer(async(req,res)=>{
   try{let parts=[];for await(const chunk of req)parts.push(chunk);
    const r=await route.POST(new Request('https://test.local/api/board-station',{method:'POST',headers:{authorization:req.headers.authorization},body:Buffer.concat(parts)}));
    const action=JSON.parse(Buffer.concat(parts)).action;
    actions.push(action);
    if(loseReceipt&&action==='complete'&&actions.filter(x=>x==='complete').length===1&&r.status===200){
     res.writeHead(503);res.end();return;
    }
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
   }catch{res.writeHead(500);res.end()}
  });
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  try{
   const child=require('node:child_process').spawn(process.argv[2],['--integration',String(http.address().port)],{stdio:['pipe','inherit','inherit']});
   child.stdin.end(JSON.stringify(t));assert.equal(await new Promise(resolve=>child.on('close',resolve)),0);
   assert.equal(db0.prepare('SELECT code FROM board_station_jobs WHERE body=?').get(body).code,code);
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
