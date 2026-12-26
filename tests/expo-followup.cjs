const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{size:b.byteLength,body:new Blob([b]).stream(),arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}

const ctx=load('lib/mcp/context.ts').mcpActor,api=load('app/api/sales/expo-followup/route.ts'),duties=load('lib/duties.ts');
let tail=Promise.resolve();const batch=db.batch.bind(db);db.batch=stmts=>{const next=tail.then(()=>batch(stmts));tail=next.catch(()=>{});return next};
const base='https://test.local',today=duties.dayAt(),future=duties.addDay(today,2),now=new Date().toISOString();
const req=(path,body,origin=base)=>new Request(base+path,{method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
function actor(id,roles,extra={}){const u={userId:'local:'+id,email:id+'@test.local',name:id,isAdmin:false,permissions:{read:[],write:[],eventStages:[],salesRoles:roles,...extra}};sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,created,updated) VALUES(?,?,?,'sales','active',?,?,?,?)").run(id,u.email,id,u.userId,JSON.stringify(u.permissions),now,now);return u}
function seed(id,type,data){sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),now,now)}
const row=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};

const mgr=actor('manager',['manager']),mgr2=actor('director',['manager']),helper=actor('helper',[]),users=[0,1,2,3].map(i=>actor('staff'+i,['staff']));
const before=duties.addDay(today,-2),event='event-'+crypto.randomUUID(),later='event-'+crypto.randomUUID();
seed(event,'booth_event',{name:'هاسپیتکس',end:before});seed(later,'booth_event',{name:'فعال',end:today});
function visit(person,who,extra={}){
 const id='visit-'+crypto.randomUUID();
 seed(id,'booth_visit',{event,person,creator:who,creatorName:who,day:before,draft:true,...extra});return id;
}
const call=async(u,b,suffix='')=>ctx.run(u,async()=>{
 const res=b?await api.POST(req('/api/sales/expo-followup',{id:crypto.randomUUID(),confirmed:true,...b})):await api.GET(req('/api/sales/expo-followup'+suffix));
 const data=await res.json();return Array.isArray(data)?data:{status:res.status,...data};
});
const get=async(u)=>{let r=await call(u);assert.equal(r.status,200,r.error);return r};
const current=async(u,id)=>(await get(u)).rows.find(x=>x.id===id);
const apply=async(u,r,mode,extra={})=>call(u,{visitId:r.id,version:r.version,mode,...extra});
const pass=r=>assert.equal(r.status,200,r.error);
const original=()=>JSON.stringify(sql.prepare("SELECT * FROM flow_entities WHERE type IN ('booth_event','booth_visit') ORDER BY id").all());
const leadCount=()=>sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='sales_lead'").get().n;
function realCopy(){
 const text=fs.readFileSync(process.env.EXPO_PREVIEW,'utf8');
 const projection=JSON.parse(text.split('const base=')[1].split(';\nconst root=')[0]);
 const set=new Map(),eventDay='2026-12-06';
 sql.prepare("UPDATE flow_entities SET data=? WHERE id=?").run(JSON.stringify({name:'هاسپیتکس ۱۴۰۵',end:eventDay}),event);
 projection.staff.forEach((name,i)=>{users[i].name=name;sql.prepare('UPDATE app_members SET name=? WHERE id=?').run(name,'staff'+i)});
 projection.items.forEach(([p,day,presented,shared,person,company,city,subject,note,action,position,specialty,roles,mask,country],i)=>{
  const k=shared?'common':i;
  if(!set.has(k))set.set(k,(country==='AF'?'+937':'0912')+String(i).padStart(7,'0')+(country==='AF'?'1':''));
  visit(person,'staff'+p,{creatorName:users[p].name,day:'2026-12-'+String(day-9).padStart(2,'0'),presented:!!presented,company,city,subject,note,action,position,specialty,roles,phone:mask?set.get(k):'',phoneCountry:country});
 });
}
if(process.env.EXPO_PREVIEW)realCopy();

async function test(){
 const [a,b]=users;
 if(process.env.EXPO_PREVIEW){
  let raw=original(),all=await get(mgr);
  assert.equal(all.rows.length,74);assert.equal(all.rows.filter(r=>r.conflict).length,2);
  assert.equal(all.rows.filter(r=>r.original.presented).length,36);
  for(let i=0;i<4;i++){
   const mine=(await get(users[i])).rows;
   assert.equal(mine.length,[26,25,13,10][i]);assert(mine.every(x=>x.owner==='staff'+i));
   let x=mine.find(r=>!r.conflict);
   pass(await apply(users[i],x,'edit',{fields:{...x.fields,province:'تهران'}}));
   x=await current(users[i],x.id);pass(await apply(users[i],x,'follow',{kind:'call',result:'test',next:'تماس تلفنی',due:today,out:'continue'}));
  }
  assert.equal(original(),raw);assert.equal(leadCount(),0);
  console.log('74 masked visits; 26/25/13/10; 4 local edits and followups; originals unchanged');
 }
 const id=visit('One','staff0',{city:'تهران',phone:'09129000001',note:'old'}),other=visit('Two','helper',{city:'مشهد'});
 const live=visit('Live','staff0',{event:later});
 const raw=original();
 assert.equal((await call(helper)).status,403);
 assert.equal(await current(a,live),undefined);
 assert.equal(await current(a,other),undefined);
 const pending=await current(mgr,other);assert(pending.pending);
 pass(await apply(mgr,pending,'transfer',{owner:'staff1'}));assert((await current(b,other)).owner==='staff1');
 assert.equal((await call(a,{mode:'areas',revision:0,areas:{}})).status,403);
 pass(await call(mgr,{mode:'areas',revision:0,areas:{'تهران':'staff1'}}));
 let x=await current(a,id);
 assert.equal(x.suggestion,'staff1');assert.equal(x.owner,'staff0');
 assert.equal((await apply(b,x,'transfer',{owner:'staff1'})).status,404);
 pass(await apply(a,x,'edit',{fields:{...x.fields,note:'new'}}));assert.equal(row(id).data.note,'old');
 assert.equal((await apply(a,x,'transfer',{owner:'staff1'})).status,409);
 x=await current(a,id);const follow={kind:'call',out:'continue',result:'Follow',next:'تماس تلفنی',due:today,segment:'hospital'};
 pass(await apply(a,x,'follow',follow));x=await current(a,id);assert(x.lead);assert.equal(leadCount(),1);
 pass(await apply(a,x,'transfer',{owner:'staff1'}));assert(!await current(a,id));x=await current(b,id);assert.equal(row(x.lead).data.ownerId,'staff1');
 pass(await apply(b,x,'return',{reason:'return'}));assert(!await current(b,id));
 x=await current(mgr,id);assert(x.pending);pass(await apply(mgr,x,'transfer',{owner:'staff2'}));assert(await current(users[2],id));
 assert.equal(leadCount(),1);assert.equal(original(),raw);
 const d1=visit('Duplicate','staff0',{phone:'۰۹۱۲۹۰۰۰۰۰۲'}),d2=visit('Duplicate','staff1',{phone:'+989129000002'});
 let dup=await current(a,d1);assert(dup.conflict);assert.equal((await apply(a,dup,'follow',follow)).status,400);
 let one=await current(mgr,d1),two=await current(mgr,d2);
 pass(await apply(mgr,one,'resolve',{owner:'staff0',matches:[[d2,two.version]],existing:''}));
 assert.equal((await current(a,d1)).other.length,1);assert(!await current(b,d2));
 assert.equal(leadCount(),1);
 const memo={mode:'memo',visitId:id,party:'Private Person',notes:'private-X',next:'Call',due:today};
 assert.equal((await call(users[2],memo)).status,403);pass(await call(mgr,memo));
 assert(!JSON.stringify(await get(mgr2)).includes('private-X'));assert(!JSON.stringify(await get(users[2])).includes('private-X'));
 const m=(await get(mgr)).memos[0];assert.equal(m.notes,'private-X');
 const finish={mode:'finishMemo',memoId:m.id,visitId:id,revision:1};
 assert.equal((await call(mgr2,finish)).status,404);pass(await call(mgr,finish));
 assert((await get(mgr)).memos[0].done);assert.equal((await call(mgr,finish)).status,409);
 assert.equal((await get(a)).paths.length,0);
 const timeline=(u,k)=>call(u,undefined,'?journey='+encodeURIComponent(k));
 assert.equal((await timeline(a,id)).status,403);
 assert.equal((await timeline(mgr,'missing')).status,404);
 const profile=(await get(mgr)).paths.find(p=>p.id===id);assert.equal(profile.lead,x.lead);
 seed('agent','sales_agent',{name:'مرکز مهر',contact:'دکتر امینی',ownerId:'staff2'});
 seed('order','sales_order',{agentId:'agent',leadId:x.lead,code:'OR-01',createdBy:a.userId,state:'confirmed'});
 seed('order2','sales_order',{agentId:'agent',code:'OR-02',state:'draft'});
 seed('contact','sales_contact',{leadId:x.lead,name:'موسوی',actorName:'حسینی',notes:'جلسه اول'});
 seed('offer','sales_proforma_document',{orderId:'order'});
 seed('plan','build_project',{salesOrderId:'order',title:'تجهیز بیمارستان'});
 seed('device','hospital_asset',{projectId:'plan',installedOn:today});
 seed('ship','sale',{salesOrderId:'order',dispatchedAt:now,deliveredAt:now});
 seed('invoice','sales_invoice',{agentId:'agent',orderId:'order',reference:'A',amount:'5000',day:today,installments:[{id:'one',amount:'5000',due:today}]});
 for(const state of ['pending','cleared']){
  seed('payment-'+state,'sales_payment',{agentId:'agent',state,amount:'2000',day:today});
  seed('allocated-'+state,'sales_allocation',{agentId:'agent',creditId:'payment-'+state,invoiceId:'invoice',installmentId:'one',amount:'2000'});
 }
 const composite=(await get(mgr)).paths.filter(p=>p.lead===x.lead||p.order==='order');
 assert.equal(composite.length,1);const [path]=composite;
 assert(path.company.includes('مهر')&&path.people.includes('موسوی')&&path.people.includes('امینی')&&path.staff.includes('حسینی'));
 const points=await timeline(mgr,id);
 for(const title of ['ثبت سرنخ','تماس','ثبت سفارش','صدور پیش‌فاکتور','پروژهٔ ساخت','ارسال','تحویل','نصب دستگاه'])assert(points.some(p=>p.title===title),title);
 assert.equal(points.filter(p=>p.title==='تخصیص دریافت تأییدشده').length,1);
 assert(points.find(p=>p.title==='صدور فاکتور').text.includes((3000).toLocaleString('fa-IR')));
 assert(!JSON.stringify(points).includes('private-X'));
 const privateOrder={...memo,id:crypto.randomUUID(),visitId:'order/order2',personId:'staff1',notes:'order-note'};
 pass(await call(mgr,privateOrder));assert((await call(mgr,privateOrder)).repeated);
 assert.equal((await get(mgr)).memos.filter(m=>m.visitId==='order/order2').length,1);
 assert(!JSON.stringify(await get(mgr2)).includes('order-note'));
 const serial=visit('Race','staff0',{city:'تهران',phone:'09129000004',note:'old'});
 const currentRow=await current(a,serial),prior=original();
 const results=await Promise.all([apply(a,currentRow,'follow',follow),apply(a,currentRow,'follow',follow)]);
 assert.equal(results.filter(r=>r.status===200).length,1);assert.equal(leadCount(),2);
 assert.equal(original(),prior);
 console.log('PASS linked search, order timeline, author-only memo, retries and simultaneous lead creation');
 console.log('PASS access, handoff, completion, deduplication, historic data, manager privacy');
}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1});
module.exports={mgr,users,call,visit,sql,original,load,seed};
