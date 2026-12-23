// Local fixtures only. No database or workbook is copied to disk.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite'),X=require('xlsx');
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
let fault=false,interleave;
const db={
 prepare(q){let a=[];return{
  bind(...args){a=args;return this},
  async first(){return sql.prepare(q).get(...a)||null},
  async all(){return {results:sql.prepare(q).all(...a)}},
  async run(){if(fault&&q.includes('INSERT INTO access_audit'))throw Error('audit outage');return sql.prepare(q).run(...a)}
 }},
 async batch(stmts){if(interleave){interleave();interleave=null}sql.exec('BEGIN');try{for(const s of stmts)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}
};
const cache={},admin={userId:'admin-fixture',name:'مدیر آزمون',isAdmin:true,permissions:{}};
let session=admin;
class AccessError extends Error{constructor(message,status){super(message);this.status=status}}
function load(file){
 file=path.resolve(file);
 if(cache[file])return cache[file];
 const mod=cache[file]={},code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText;
 new Function('require','exports',code)(n=>{
  if(n.endsWith('/storage'))return {storage:()=>db};
  if(n.endsWith('/authorization'))return {AccessError,requireAdmin:async()=>session,checkOrigin:req=>assert.equal(req.headers.get('origin'),'https://test.local'),accessResponse:e=>e.status?Response.json({error:e.message},{status:e.status}):null};
  if(n.endsWith('/firmware-storage'))return {boundedBody:async req=>new Uint8Array(await req.arrayBuffer())};
  if(n.endsWith('/material-report'))return {invalidateMaterialReports:()=>{}};
  if(n.startsWith('@/')||n.startsWith('.'))return load((n.startsWith('@/')?n.slice(2):path.resolve(path.dirname(file),n))+'.ts');
  return require(n);
 },mod);
 return mod;
}
const a=load('lib/purchase-review.ts'),f=load('lib/purchase-review-file.ts'),route=load('app/api/purchase-review/route.ts');
const url='https://test.local/api/purchase-review',ctx=load('lib/mcp/context.ts').mcpActor;
const make=(id,data)=>sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'material',?,1,'t','t')").run(id,JSON.stringify(data));
const get=()=>JSON.parse(sql.prepare("SELECT data FROM flow_entities WHERE id='material:11111111'").get().data);
const safe=()=>JSON.stringify(['records','flow_slots','inventory_entries','inventory_balances','inventory_operations WHERE kind=\'receive\''].map(t=>sql.prepare('SELECT * FROM '+t).all()));
const count=()=>sql.prepare('SELECT count(*) n FROM access_audit').get().n;
async function post(body,status=200){
 const res=await route.POST(new Request(url,{method:'POST',headers:{origin:'https://test.local','content-type':'application/json'},body:JSON.stringify(body)}));
 const data=await res.json();assert.equal(res.status,status,data.error);return data.decision;
}
(async()=>{
 const source={account:'88888888',title:'پاور',vendor:'',supplier:'',date:'',refs:'1405 ردیف 2',negative:false};
 const vendor={...source,vendor:'30302',supplier:'فروشنده آزمایشی',date:'1405/01/02'};
 const tree=await a.evidenceIndex([source,vendor]);
 if(process.env.BOOK){
  const book=await f.openPurchases(new File([fs.readFileSync(process.env.BOOK)],'local.xlsx'));
  assert.equal(book.goods.size,1475);
  for(const i of [0,63,64,1475,book.sources.length-1])assert.ok(await a.verifySource(book.sources[i],book.proof(book.sources[i])));
  const bad=fs.readFileSync(process.env.BOOK);bad[30]^=1;
  await assert.rejects(f.openPurchases(new File([bad],'changed.xlsx')));
 }
 a.manifest=tree.root; // synthetic evidence only, in this isolated test process
 const id='material:11111111',m={code:'11111111',name:source.title,unit:'عدد',accountingCode:'77777777',defaultLocations:{main:'A'},fields:[{model:'old'}]};
 make(id,m);
 sql.exec("INSERT INTO records VALUES('b','batch','{\"partCode\":\"11111111\",\"openingLabel\":true,\"openingLocation\":\"A\",\"code\":\"LOT1\"}','t'); INSERT INTO inventory_balances VALUES('b','b','raw',10000); INSERT INTO flow_slots(location,batch_id,quantity) VALUES('w|b','b',10000); INSERT INTO inventory_operations VALUES('b','receive','{}','test','t',1); INSERT INTO inventory_entries VALUES('b','b','b','raw',10000)");
 const before=safe(),payload={id,name:m.name,code:m.code,key:a.decisionKey(id),token:crypto.randomUUID(),revision:1,workbook:a.workbookHash,confirmed:true,previous:'',before:m.accountingCode,after:source.account,source,proof:tree.proof(source),action:'approve'};
 const read=async(page='materials')=>route.GET(new Request(url+'?page='+page));
 for(const user of [{...admin,isAdmin:false,permissions:{treasuryWorkflowRoles:['ceo']}},{...admin,isAdmin:false,permissions:{flowRoles:['inventory']}},{...admin,profileReview:{}},{...admin,rolePreview:{}},{...admin,actingRole:{}}]){
  session=user;assert.equal((await read()).status,403);await post(payload,403);
 }
 session=admin;
 await ctx.run(admin,()=>post(payload,403));
 await load('lib/training-context.ts').trainingContext.run({},()=>post(payload,403));
 assert.equal((await (await read()).json()).items.length,1);
 await post({...payload,confirmed:false},400);await post({...payload,source:{...source,account:'11112222'}},400);
 await post({...payload,after:'00000000'},400);await post({...payload,revision:0},409);
 fault=true;await post(payload,500);fault=false;
 assert.equal(count(),0);assert.deepEqual(get(),m);
 interleave=()=>make('race',{...m,code:'22222222',accountingCode:source.account});
 await post(payload,409);assert.deepEqual(get(),m);assert.equal(count(),0);
 await post(payload,409);
 sql.exec("DELETE FROM flow_entities WHERE id='race'; INSERT INTO records VALUES('pr','product','{\"accountingCode\":\"88888888\"}','t')");
 await post(payload,409);sql.exec("DELETE FROM records WHERE id='pr'");
 make('legacy',{...m,code:'33333333',accountingCode:'۸۸۸۸۸۸۸۸'});
 await post(payload,409);assert.deepEqual(get(),m);assert.equal(count(),0);
 sql.exec("DELETE FROM flow_entities WHERE id='legacy'");
 const d=await post(payload);assert.equal(d.changed,true);
 assert.deepEqual(get(),{...m,accountingCode:source.account});assert.deepEqual(await post(payload),d);assert.equal(count(),1);
 await post({...payload,token:crypto.randomUUID()},409);
 const vp={...payload,token:crypto.randomUUID(),revision:2,key:a.decisionKey(id,vendor),before:source.account,source:vendor,proof:tree.proof(vendor)};
 const v=await post(vp);assert.equal(v.kind,'supplier');assert.equal(v.changed,false);
 const undo={...payload,token:crypto.randomUUID(),action:'undo',previous:d.token,before:source.account,after:m.accountingCode,revision:2};
 await post(undo,409);
 await post({...vp,token:crypto.randomUUID(),action:'undo',previous:v.token});
 await post(undo);assert.deepEqual(get(),m);
 const reject={...payload,token:crypto.randomUUID(),action:'reject',revision:3,previous:undo.token,after:m.accountingCode};
 await post(reject);assert.deepEqual(get(),m);
 assert.equal((await (await read('decisions')).json()).items.length,2);
 assert.equal(safe(),before);assert.equal(count(),5);
 console.log('PASS admin, blocked roles, no-write preview, proof, confirmation, race, rollback, replay, supplier, undo, reject, placement, opening batch, inventory and audit');
})().catch(e=>{console.error(e);process.exit(1)});
