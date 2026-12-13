const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch=null;
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,structuredClone,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}


const api=load('app/api/product-photos/route.ts'),ctx=load('lib/mcp/context.ts').mcpActor,permissions=load('lib/permissions.ts'),catalog=load('lib/mcp/tools.ts'),protocol=load('lib/mcp/protocol.ts'),reset=load('lib/reset-contract.ts'),resetFiles=load('lib/system-reset.ts').resetFiles;
let user={userId:'owner',name:'Owner',isAdmin:true,permissions:permissions.allPermissions};const admin=user;
const bytes=fs.readFileSync(path.join(__dirname,'fixtures/material-reference.jpg'));
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-10-17','2026-10-17');
const rawRow=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
async function upload(productId='p1',id=crypto.randomUUID(),extra={},status=201){const f=new FormData();f.append('file',new Blob([extra.bytes||bytes],{type:'image/jpeg'}),'part.jpg');f.append('thumb',new Blob([extra.thumb||bytes],{type:'image/jpeg'}),'thumb.jpg');f.append('confirmed',extra.confirmed===false?'false':'true');f.append('caption',extra.caption||'front');const r=await ctx.run(user,()=>api.POST(new Request('https://test.local/api/product-photos?productId='+productId+'&requestId='+id,{method:'POST',headers:{origin:'https://test.local'},body:f})));const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return {id,data:v};}
async function read(query,status=200){const r=await ctx.run(user,()=>api.GET(new Request('https://test.local/api/product-photos?'+query)));assert.equal(r.status,status,await r.clone().text());return r;}
async function change(photo,method='PATCH',status=200,productId='p1'){
 const r=await ctx.run(user,()=>api[method](new Request('https://test.local/api/product-photos?productId='+productId,{method,headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify({confirmed:true,photoId:photo.id,revision:photo.revision})})));
 assert.equal(r.status,status,await r.clone().text());
}
const list=async()=> (await (await read('productId=p1')).json()).files;
(async()=>{
 for(const id of ['p1','p2'])sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'product','{}','2026-12-13')").run(id);
 await upload('absent',crypto.randomUUID(),{},404);
 const a=await upload(),b=await upload(),first=a.data.file,second=b.data.file;
 assert.equal((await upload('p1',a.id,{},200)).data.repeated,true);
 assert.equal(objects.size,4);
 assert.equal((await list())[0].id,first.id);
 assert.equal((await list()).filter(p=>p.primary).length,1);
 await change(second,'PATCH',409,'p2');
 await read('productId=p2&id='+second.id,404);
 await change(second);
 const selected=(await list())[0];assert.equal(selected.id,second.id);assert.equal(selected.primary,true);
 assert.equal(selected.objectKey,undefined);
 await change(second,'DELETE',409);
 for(const key of ['primary=1','id='+second.id+'&thumb=1']){
  assert.deepEqual(Buffer.from(await (await read('productId=p1&'+key)).arrayBuffer()),bytes)
 }
 user={userId:'reader',isAdmin:false,permissions:{read:['product'],write:[],eventStages:[]}};
 await list();await change(selected,'DELETE',403);await change(first,'PATCH',403);await upload('p1',crypto.randomUUID(),{},403);
 user.permissions.read=[];await read('productId=p1',403);
 const catalogQuery='catalog=1&productId=p1';
 const index=catalogQuery+'&view=thumbnail-index&productId=p2';
 for(const kind of ['representative','reseller']){
  const id='partner-'+kind;
  user={userId:'local:'+id,isAdmin:false,permissions:permissions.validatePermissions({read:[],write:[],eventStages:[],salesRoles:['agent'],salesAgentId:id})};
  sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'Sales','active',?,?,1,'now','now')").run(id,id+'@test.local',id,user.userId,JSON.stringify(user.permissions));
  sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'sales_agent',?,1,'now','now')").run(id,JSON.stringify({kind,active:true}));
  await read('productId=p1',403);
  await read(catalogQuery+'&id='+first.id,400);
  assert.deepEqual((await (await read(index)).json()).photos,[{productId:'p1',photoId:second.id}]);
  for(const size of ['','&thumb=1'])assert.deepEqual(Buffer.from(await (await read(catalogQuery+size)).arrayBuffer()),bytes);
  sql.prepare("UPDATE records SET payload=? WHERE id='p1'").run(JSON.stringify({status:'غیرفعال'}));
  await read(catalogQuery,404);
  assert.deepEqual((await (await read(index)).json()).photos,[]);
  sql.exec("UPDATE records SET payload='{}' WHERE id='p1'");
 }
 user=admin;await change(selected,'DELETE');
 assert.equal((await (await read(index)).json()).photos[0].photoId,first.id);
 assert.equal((await list())[0].id,first.id);assert.ok((await list())[0].primary);
 await read('productId=p1&id='+selected.id,404);
 assert.equal(resetFiles({flow_entities:sql.prepare('SELECT * FROM flow_entities').all()}).length,4);
 for(const scope of ['operations','full']){
  sql.exec('BEGIN');sql.exec('DELETE FROM flow_entities WHERE '+reset.resetWhere('flow_entities',scope));
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='product_photo'").get().n,scope==='operations'?2:0);sql.exec('ROLLBACK')
 }
 console.log('PASS product gallery upload, replay, primary, cross-product, permissions, stale revision, delete, backup and reset');
})().catch(e=>{console.error(e);process.exitCode=1});
