// Offline only. HN_BOARD_SETUP is a local private file, never a repository asset.
const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
const db=new (require('node:sqlite').DatabaseSync)(':memory:');
const hash=b=>require('node:crypto').createHash('sha256').update(b instanceof ArrayBuffer?new Uint8Array(b):b).digest('hex');
const setup=process.env.HN_BOARD_SETUP?fs.readFileSync(process.env.HN_BOARD_SETUP):Buffer.alloc(37121024,42);
const path='app/api/board-station/installer/route.ts',chunk=8388608;
let code=fs.readFileSync(path,'utf8');
assert.equal(setup.length,37121024);
const chunks=Array.from({length:5},(_,i)=>setup.subarray(i*chunk,(i+1)*chunk));
const expected=[hash(setup),...chunks.map(hash)];
if(!process.env.HN_BOARD_SETUP){
 let n=0;code=code.replace(/[a-f0-9]{64}/g,h=>n<6?expected[n++]:h);assert.equal(n,6);
}else assert.deepEqual(code.match(/[a-f0-9]{64}/g).slice(0,6),expected);
function load(body,imports){
 const x={},js=ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 new Function('exports','require',js)(x,id=>{assert.ok(id in imports,id);return imports[id]});return x;
}
const admin={userId:'owner',isAdmin:true};
let user=admin,training=false,writes=0;
class AccessError extends Error{constructor(m,status){super(m);this.status=status}}
const origin='https://station.invalid';
const auth={AccessError,requireAccess(){if(!user)throw new AccessError('anonymous',401);return user},
 checkOrigin(r){if(r.headers.get('origin')!==origin)throw new AccessError('origin',403)},
 accessResponse:e=>e instanceof AccessError?Response.json({error:e.message},{status:e.status}):null};
db.exec("CREATE TABLE app_members(id TEXT,subject TEXT,status TEXT); CREATE TABLE flow_entities(id TEXT,type TEXT,data TEXT)");
for(const [id,role] of [['a','board-operator'],['b','technical'],['c','sales'],['d','technical']]){
 db.prepare('INSERT INTO app_members VALUES(?,?,?)').run(id,'subject-'+id,id==='d'?'inactive':'active');
 db.prepare('INSERT INTO flow_entities VALUES(?,?,?)').run('member-role-assignment:'+id,'member_role_assignment',JSON.stringify({memberId:id,bindings:[{profileId:role}]}));
}
const objects=new Map();
const bucket={get(k){const b=objects.get(k);return b?{size:b.length,arrayBuffer:()=>b.slice().buffer}:null},
 put(k,b){assert.ok(k.startsWith('private-installers/board/1.0.19/'+expected[0]+'/part-'));objects.set(k,b.slice());writes++}};
const imports={'@/lib/authorization':auth,'@/lib/storage':{storage:()=>({prepare:q=>({bind:id=>({first:()=>db.prepare(q).get(id)})})})},
 '@/lib/firmware':{sha256:hash},'cloudflare:workers':{env:{BUCKET:bucket}},'./training-context':{trainingContext:{getStore:()=>training}}};
imports['@/lib/training-context']=imports['./training-context'];
imports['@/lib/firmware-storage']=load(fs.readFileSync('lib/firmware-storage.ts','utf8'),imports);
const route=load(code,imports),base=origin+'/api/board-station/installer';
const get=(suffix='')=>route.GET(new Request(base+suffix));
const post=(i,body=chunks[i],from=origin)=>route.POST(new Request(base+'?part='+i,{method:'POST',headers:{origin:from},body}));
(async()=>{
 for(const a of [null,{userId:'local:c'},{userId:'local:d'},{...admin,rolePreview:true},{...admin,profileReview:true},{...admin,actingRole:{id:'sales'}}]){
  user=a;assert.equal((await get()).status,user?403:401);assert.equal((await post(4)).status,user?403:401);
 }
 user=admin;training=true;assert.equal((await get()).status,403);assert.equal((await post(4)).status,403);training=false;
 assert.equal((await post(4,chunks[4],'https://invalid.invalid')).status,403);
 assert.equal((await post(-1,'x')).status,400);
 assert.equal((await post(4,'')).status,400);
 assert.equal((await post(4,Buffer.alloc(chunks[4].length+1))).status,413);
 assert.equal((await post(4,Buffer.alloc(chunks[4].length))).status,400);
 assert.equal((await post(4)).status,409);assert.equal(writes,0);
 assert.equal((await get()).status,409);
 for(let i=0;i<5;i++){
  assert.equal((await (await get('?status=1')).json()).ready,false);
  assert.deepEqual(await (await post(i)).json(),{ready:i===4});
 }
 assert.equal((await (await get('?status=1')).json()).ready,true);
 assert.equal((await post(4)).status,200);assert.equal(writes,5);
 for(const a of [admin,{userId:'local:a'},{userId:'subject-b'},{actingRole:{id:'board-operator'}},{actingRole:{id:'technical'}}]){
  user=a;
  if(user!==admin){assert.equal((await post(4)).status,403);assert.equal((await get('?status=1')).status,403)}
  const r=await get();assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');
  assert.match(r.headers.get('Content-Disposition'),/HamNafas-Station-1.0.19-Full-x64.exe/);
  assert.equal(hash(new Uint8Array(await r.arrayBuffer())),expected[0]);
 }
 for(const [fixture,version,tag] of [
  [process.env.HN_PREVIOUS_SETUP,'1.0.18','5c957ef3'],
  [process.env.HN_LEGACY_SETUP,'1.0.17','1bc90f01']
 ]){
  if(!fixture)continue;
  user=admin;
  const legacy=fs.readFileSync(fixture);
  for(let i=0;i<5;i++)objects.set('private-installers/board/'+version+'/'+hash(legacy)+'/part-'+i,Uint8Array.from(legacy.subarray(i*chunk,(i+1)*chunk)));
  const url='?v='+version+'-'+tag;
  assert.equal((await (await get(url+'&status=1')).json()).ready,true);
  const old=await get(url);
  assert.equal(old.status,200);assert.equal(hash(new Uint8Array(await old.arrayBuffer())),hash(legacy));
  assert.ok(old.headers.get('Content-Disposition').includes(version+'-'));
  console.log('PASS pinned legacy download',version);
 }
 objects.values().next().value[0]^=1;assert.equal((await get()).status,409);
 assert.equal(writes,5);console.log('PASS installer',process.env.HN_BOARD_SETUP?'actual':'synthetic','RBAC, origin, interrupted, replay, full hash, corruption');
})().catch(err=>{console.error(err);process.exitCode=1});
