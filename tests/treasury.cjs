const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),{DatabaseSync}=require('node:sqlite'),root=path.resolve(__dirname,'..');
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
let beforeBatch;
const finEnv={},calls=[];
let ipResponses=[];
let billReply={Amount:50000,BillId:'00123',PayId:'00345'};
async function mockFetch(url,opts){
 if(['https://api.ipify.org','https://checkip.amazonaws.com/','https://4.ident.me/','https://ipv4.icanhazip.com/'].includes(url)){
  assert.equal(opts.headers,undefined);
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'manual');
  const next=ipResponses.shift();if(next instanceof Error)throw next;
  return next instanceof Response?next:new Response(next);
 }
 calls.push({url,opts});
 if(url.endsWith('/oauth2/token'))return Response.json({status:'DONE',result:{value:'temporary',lifeTime:86400000}});
 return Response.json({status:'DONE',result:billReply});
}
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(ss){if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try{for(const s of ss)await s.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
let user,training=false;class AccessError extends Error{constructor(m,s){super(m);this.status=s;}}
const auth={AccessError,requireAccess:async()=>user,session:async()=>user,checkOrigin:r=>{if(r.headers.get('origin')!=='https://test.local')throw new AccessError('origin',403)},accessResponse:e=>e instanceof AccessError?Response.json({error:e.message},{status:e.status}):null};
const objects=new Map(),bucket={async put(k,v){objects.set(k,new Uint8Array(v))},async get(k){const v=objects.get(k);return v?{arrayBuffer:async()=>v.buffer.slice(v.byteOffset,v.byteOffset+v.byteLength)}:null},async delete(k){objects.delete(k)}};
let scenarioClock;
class ScenarioDate extends Date {
 constructor(...args){super(...(args.length?args:scenarioClock?[scenarioClock]:[]));}
 static now(){return scenarioClock?Date.parse(scenarioClock):Date.now();}
}
const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{if(n==='cloudflare:workers')return {env:finEnv};const p=n.startsWith('@/')?path.resolve(root,n.slice(2)+'.ts'):n.startsWith('.')?path.resolve(path.dirname(file),n+'.ts'):'';if(p.replaceAll('\\','/').endsWith('/lib/storage.ts'))return {storage:()=>db};if(p.replaceAll('\\','/').endsWith('/lib/authorization.ts'))return auth;if(p.replaceAll('\\','/').endsWith('/lib/training-context.ts'))return {trainingContext:{getStore:()=>training?{}:undefined}};if(p.replaceAll('\\','/').endsWith('/lib/firmware-storage.ts'))return {firmwareBucket:()=>bucket,boundedBody:async(r,max)=>{const v=new Uint8Array(await r.arrayBuffer());if(v.length>max)throw new AccessError('large',413);return v}};if(p.replaceAll('\\','/').endsWith('/lib/firmware.ts'))return {sha256:async v=>require('node:crypto').createHash('sha256').update(new Uint8Array(v)).digest('hex')};if(p)return load(p);return require(n)},fetch:mockFetch,btoa,atob,Response,Request,URL,URLSearchParams,AbortSignal,Date:ScenarioDate,Intl,Set,Map,Error,TextDecoder,TextEncoder,Uint8Array,crypto:globalThis.crypto,structuredClone,console},{filename:file});return exports;}
const api=load('app/api/treasury/route.ts'),files=load('app/api/treasury/files/route.ts'),domain=load('lib/treasury.ts');
const person=(id,finance='write')=>({userId:id,name:id,isAdmin:false,permissions:{finance,treasuryWorkflowRoles:({manager:['manager'],treasurer:['treasury'],accountant:['accountant'],ceo:['ceo'],reader:['accountant']})[id]||[],supplyRoles:id==='clerk'?['finance']:[]}}),clerk=person('clerk'),manager=person('manager'),treasurer=person('treasurer'),accountant=person('accountant'),ceo=person('ceo'),reader=person('reader','read');
const entity=(id,type,data)=>sql.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').run(id,type,JSON.stringify(data),'2026-10-01','2026-10-01');
const by=id=>{const r=sql.prepare('SELECT * FROM flow_entities WHERE id=?').get(id);return r?{...r,data:JSON.parse(r.data)}:null};
const body=(mode,id,extra={})=>({id:crypto.randomUUID(),mode,entityId:id||undefined,revision:id?by(id).revision:0,confirmed:true,notes:'Reviewed actual source',...extra});
async function post(b,status=200){const r=await api.POST(new Request('https://test.local/api/treasury',{method:'POST',headers:{origin:'https://test.local'},body:JSON.stringify(b)})),d=await r.json();assert.equal(r.status,status,b.mode+': '+JSON.stringify(d));return d;}
const action=(mode,id,extra,status)=>post(body(mode,id,extra),status);
async function get(){const r=await api.GET();assert.equal(r.status,200);return r.json();}
async function proof(id){const fid=crypto.randomUUID(),r=await files.POST(new Request('https://test.local/api/treasury/files?'+new URLSearchParams({id:fid,caseId:id,filename:'receipt.pdf'}),{method:'POST',headers:{origin:'https://test.local'},body:'%PDF real proof'}));assert.equal(r.status,200,await r.text());return fid;}
async function authorize(id){const original=user;user=ceo;await action('ceo_approve',id);user=original;}
const request=(extra={})=>({title:'Approved supplier expense',party:'Party',destination:'approved-bank-account',direction:'out',category:'expense',currency:'IRR',amount:'100',due:'2026-10-01',referenceDocument:'INV evidence',...extra});
function verifyRentEntry(){
 const slots=[];let index=0;
 const jsx=(type,props)=>({type,props});
 const dependencies={
  react:{useEffect(){},useState(initial){const i=index++;if(!(i in slots))slots[i]=initial;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];}},
  'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  '@/components/ui/dialog':Object.fromEntries(['Dialog','DialogContent','DialogDescription','DialogTitle'].map(name=>[name,name])),
  '@/lib/premises-contract':load('lib/premises-contract.ts'),
  '@/lib/daily-form-request':{},'@/lib/persian-date':load('lib/persian-date.ts'),
  '@/lib/treasury-obligations-contract':load('lib/treasury-obligations-contract.ts'),
  './treasury-sms-accounting':{TreasurySmsAccounting:'TreasurySmsAccounting'},'./guarantees-panel':{GuaranteesPanel:'GuaranteesPanel'},
  './number-input':{NumberInput:'NumberInput'},'./solar-calendar-date':{SolarCalendarDate:'SolarCalendarDate'},
 };
 const source=ts.transpileModule(fs.readFileSync(path.join(root,'components/trace/treasury-obligations-panel.tsx'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exports={};
 vm.runInNewContext(source,{exports,require:name=>dependencies[name],crypto:globalThis.crypto});
 const workspace={roles:{treasury:true},obligations:{records:[],items:[],guarantees:[],statuses:[]},loans:[],files:[]};
 const render=()=>{index=0;return exports.TreasuryObligationsPanel({workspace,targetId:''});};
 const walk=node=>Array.isArray(node)?node.flatMap(walk):node?.props&&(node.type!=='Dialog'||node.props.open)?[node,...walk(node.props.children)]:[];
 const button=(tree,label)=>walk(tree).find(n=>n.type==='button'&&n.props.children===label);
 button(render(),'اجاره‌ها').props.onClick();
 button(render(),'ثبت اجاره‌نامه جدید').props.onClick();
 assert.match(walk(render()).find(n=>n.type==='DialogDescription').props.children,/اموال‌دار.*اجاره‌ای/);
 const submit=()=>walk(render()).find(n=>n.type==='button'&&n.props.type==='submit');
 assert.equal(submit().props.disabled,true);
 const dateFields=()=>walk(render()).filter(n=>n.type==='SolarCalendarDate').map(n=>n.props.label);
 assert.ok(dateFields().includes('تاریخ شروع قرارداد'));
 assert.ok(dateFields().includes('تاریخ پایان قرارداد'));
 const field=key=>walk(render()).find(n=>n.type==='NumberInput'&&n.props.fieldKey===key);
 assert.equal(field('reference').props.required,false);
 assert.equal(field('title'),undefined);
 assert.equal(field('party').props.required,true);
 assert.ok(!walk(render()).some(n=>n.props.children==='قرارداد موجود'));
 assert.equal(field('deposit').props.required,false);
 assert.ok(!dateFields().includes('موعد پرداخت ودیعه'));
 field('deposit').props.onChange({target:{value:'۱۰۰۰'}});
 assert.ok(dateFields().includes('موعد پرداخت ودیعه'));
 assert.ok(dateFields().includes('موعد استرداد ودیعه'));
 workspace.obligations.records=[{id:'leased-site',type:'treasury_property',data:{registry:1,state:'active',ownership:'leased',title:'ملک اجاره‌ای نمونه'}}];
 const site=workspace.obligations.records[0];
 site.data.address='خیابان مرکزی، واحد ۴۳';
 for(const [id,extra] of [['owned',{ownership:'owned'}],['group',{kind:'group'}],['inactive',{state:'inactive'}],['second',{title:'دفتر تهران',address:'واحد ۵۲'}]])
  workspace.obligations.records.push({...site,id,data:{...site.data,...extra}});
 const choices=(inside=true)=>walk(render()).filter(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children[1]?.props?.children&&(inside?typeof n.props['aria-pressed']==='boolean':n.props.children[1].props.children==='ثبت اجاره‌نامه'));
 const search=(value,inside=true)=>walk(render()).filter(n=>n.type==='input'&&n.props.type==='search')[inside?1:0].props.onChange({target:{value}});
 assert.equal(choices().length,2);
 assert.equal(submit().props.disabled,true);
 search('43 مركزي');
 assert.equal(choices().length,1);
 choices()[0].props.onClick();
 assert.equal(choices().filter(x=>x.props['aria-pressed']).length,1);
 assert.equal(submit().props.disabled,false);
 walk(render()).find(n=>n.type==='Dialog').props.onOpenChange(false);
 assert.equal(choices(false).length,2);
 search('تهران ٥٢',false);assert.equal(choices(false).length,1);
 choices(false)[0].props.onClick();
 assert.equal(choices().find(x=>x.props['aria-pressed']).props.children[0].props.children[0].props.children,'دفتر تهران');
 assert.equal(submit().props.disabled,false);
 search('',false);
 workspace.obligations.records.push({id:'prior-lease',revision:4,type:'treasury_rent',data:{state:'active',propertyId:'leased-site',
  title:'ملک اجاره‌ای نمونه',party:'آرش نمونه',reference:'۹۲',destination:'IR-SAMPLE',destinationHolder:'آرش نمونه',amount:'120',
  from:'2026-01-01',to:'2026-12-31',due:'2026-01-08',notice:7,deposit:'300',depositDue:'2026-01-01',refundDue:'2027-01-01',rentNote:'یادداشت قبلی'}});
 button(render(),'تمدید اجاره').props.onClick();
 assert.equal(submit().props.disabled,true);
 assert.equal(choices().length,1);
 choices()[0].props.onClick();
 assert.equal(field('party').props.value,'آرش نمونه');
 assert.equal(field('destination').props.value,'IR-SAMPLE');
 assert.equal(field('reference').props.value,'۹۲');
 assert.equal(field('deposit').props.value,'300');
 assert.equal(field('amount').props.value,'');
 const renewalDates=walk(render()).filter(n=>n.type==='SolarCalendarDate');
 assert.equal(renewalDates.find(n=>n.props.label==='تاریخ شروع قرارداد').props.value,'2027-01-01');
 assert.equal(renewalDates.find(n=>n.props.label==='تاریخ پایان قرارداد').props.value,'2027-12-31');
 assert.equal(renewalDates.find(n=>n.props.label==='اولین سررسید').props.value,'2027-01-08');
 workspace.roles.treasury=false;
 assert.equal(button(render(),'ثبت اجاره‌نامه جدید'),undefined);
}
(async()=>{
verifyRentEntry();
for(const p of [clerk,manager,treasurer,accountant,ceo,reader])sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,?, 'active',?,?,?)").run(p.userId,p.userId+'@test',p.name,'finance',JSON.stringify(p.permissions),'2026-10-01','2026-10-01');
for(const [id,name,member] of [['tm','خزانه دار','treasurer'],['fm','مدیر مالی','manager'],['ac','مدیر حسابداری','accountant'],['ceo-position','مدیر عامل','ceo']])entity(id,'position',{name,active:true,members:[member]});
user=clerk;await action('account',null,{title:'Bank',number:'A1',kind:'bank',currency:'IRR',opening:'1000',day:'2026-10-01'},403);
user=treasurer;const aid=(await action('account',null,{title:'Bank',number:'A1',kind:'bank',currency:'IRR',opening:'1000',day:'2026-10-01'})).id;await action('approve_account',aid,{},403);user=manager;await action('approve_account',aid);
user=clerk;const rid=(await action('request',null,request())).id;await action('approve',rid,{},403);user=manager;await action('approve',rid);await authorize(rid);await action('execute',rid,{amount:'100',accountId:aid,reference:'X',day:'2026-10-01'},403);
user=treasurer;const fileId=await proof(rid);await action('execute',rid,{amount:'101',accountId:aid,reference:'PAY1',day:'2026-10-01',fileId},400);await action('execute',rid,{amount:'50',accountId:aid,reference:'PAY1',day:'2099-01-01',fileId},400);
const pay=body('execute',rid,{amount:'40',accountId:aid,reference:'PAY1',day:'2026-10-01',fileId});await post(pay);await post(pay);await post({...pay,amount:'39'},409);assert.equal(by(rid).data.state,'partial');await action('execute',rid,{amount:'40',accountId:aid,reference:'PAY1',day:'2026-10-01',fileId},409);
await action('execute',rid,{amount:'1',accountId:aid,reference:'EARLY',day:'2026-09-01',fileId},400);
await action('execute',rid,{amount:'60',accountId:aid,reference:'PAY2',day:'2026-10-01',fileId});assert.equal(by(rid).data.state,'paid');let view=await get();assert.equal(view.accounts[0].ledger,'900');const mid=view.movements.find(m=>m.data.reference==='PAY1').id;
// Balanced statement, stable bank identities, independent match and undo.
const statement={accountId:aid,from:'2026-10-01',to:'2026-10-01',opening:'1000',closing:'900',filename:'bank.xlsx',referenceDocument:'Bank original',rows:[{bankId:'B1',day:'2026-10-01',direction:'out',amount:'40',reference:'PAY1'},{bankId:'B2',day:'2026-10-01',direction:'out',amount:'60',reference:'PAY2'}]};
await action('statement',null,{...statement,closing:'901'},400);const sid=(await action('statement',null,statement)).id;await action('statement',null,statement,409);view=await get();assert.equal(view.bankRows[0].candidates.length,1);await action('match',sid,{rowId:sid+':0',movementId:mid},403);
user=accountant;await action('match',sid,{rowId:sid+':0',movementId:view.movements.find(m=>m.data.reference==='PAY2').id},400);await action('match',sid,{rowId:sid+':0',movementId:mid});await action('match',sid,{rowId:sid+':1',movementId:mid},400);await action('unmatch',sid,{rowId:sid+':0'});assert.equal((await get()).bankRows[0].candidates.length,1);
// Same person with every role still cannot self approve or self reconcile.
const previousTreasurerPermissions=treasurer.permissions;treasurer.permissions={...previousTreasurerPermissions,supplyRoles:['finance'],treasuryWorkflowRoles:['treasury','manager','accountant']};sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(treasurer.permissions),'treasurer');
sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.members',json('[\"manager\",\"treasurer\"]')) WHERE id IN ('fm','tm','ac')").run();user=treasurer;const own=(await action('request',null,request({title:'self review'}))).id;await action('approve',own,{},403);await action('match',sid,{rowId:sid+':0',movementId:mid},403);
treasurer.permissions=previousTreasurerPermissions;sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(treasurer.permissions),'treasurer');
// Outgoing checks reserve the request, do not change bank until settlement.
user=clerk;const crid=(await action('request',null,request({amount:'200'}))).id;user=manager;await action('approve',crid);await authorize(crid);user=treasurer;const cid=(await action('check',null,{number:'CK1',bank:'Bank',accountId:aid,direction:'out',amount:'150',requestId:crid,due:'2026-10-01',location:'safe'})).id,cf=await proof(cid);user=manager;await action('check_issue',cid,{fileId:cf});user=treasurer;const rf=await proof(crid);await action('execute',crid,{accountId:aid,amount:'51',day:'2026-10-01',reference:'TOO-MUCH',fileId:rf},400);assert.equal((await get()).accounts[0].ledger,'900');await action('check_settle',cid,{fileId:cf,reference:'CKPAY',day:'2026-10-01'});assert.equal(by(cid).data.state,'settled');assert.equal(by(crid).data.state,'partial');assert.equal((await get()).accounts[0].ledger,'750');
// Petty cash approvals, duplicate receipt, expense and return ceilings.
user=clerk;const advance=(await action('request',null,request({category:'advance',amount:'100'}))).id;user=manager;await action('approve',advance);await authorize(advance);user=treasurer;const af=await proof(advance);await action('execute',advance,{accountId:aid,amount:'100',day:'2026-10-01',reference:'ADV1',fileId:af});
user=clerk;const expense={requestId:advance,amount:'60',reference:'EXP1',day:'2026-10-01',title:'Travel receipt',referenceDocument:'Original receipt'},eid=(await action('expense',null,expense)).id;await action('expense',null,expense,409);const ef=await proof(eid);user=manager;await action('expense_review',eid,{accepted:true,fileId:ef});user=treasurer;await action('advance_return',advance,{accountId:aid,amount:'41',day:'2026-10-01',reference:'RETURN1',fileId:af},400);await action('advance_return',advance,{accountId:aid,amount:'40',day:'2026-10-01',reference:'RETURN1',fileId:af});assert.equal((await get()).accounts[0].ledger,'690');
// Purchase source: live allowance and atomic payment/allocation without double recording.
entity('supplier','supplier',{name:'Supplier'});entity('po','purchase_order',{supplierId:'supplier',route:'domestic',quantity:1000,state:'shipped'});entity('receipt','receipt',{purchaseOrderId:'po',quantity:1000,accepted:1000,rejected:0,state:'stored'});
const inv={id:'inv',reference:'INVOICE',amount:'100',evidence:'original invoice',recognition:{account:'2101'},lines:[{orderId:'po',receiptIds:['receipt'],quantity:1000,amount:'100'}],schedule:[{id:'installment',due:'2026-10-01',amount:'100',condition:'receipt'}]};const pd={supplierId:'supplier',supplier:'Supplier',route:'domestic',title:'Purchase',invoices:[inv],payments:[],allocations:[],advances:[],issues:[],history:[]};inv.release={basis:load('lib/purchase-payables.ts').releaseBasis(pd,inv,(await domain.treasuryRows()))};entity('ap','purchase_payable',pd);
user=manager;view=await get();const prid=view.requests.find(r=>r.data.source?.caseId==='ap').id;
user=clerk;await action('request',null,request({category:'purchase',sourceKey:'ap:inv:installment'}),409);user=manager;
await action('purchase_review',prid,{destination:'supplier-bank'});await authorize(prid);user=treasurer;const pf=await proof(prid);
sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','quality'),revision=revision+1 WHERE id='receipt'").run();
await action('execute',prid,{accountId:aid,amount:'100',day:'2026-10-01',reference:'APPAY',fileId:pf},409);assert.equal(by('ap').data.payments.length,0);
sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','stored'),revision=revision+1 WHERE id='receipt'").run();
await action('execute',prid,{accountId:aid,amount:'100',day:'2026-10-01',reference:'APPAY',fileId:pf});assert.equal(by('ap').data.payments.length,1);assert.equal(by('ap').data.allocations.length,1);assert.equal(by(prid).data.state,'paid');
// No leakage to external identities, no stale grants, readonly cannot mutate.
user=reader;assert.equal((await files.GET(new Request('https://test.local/api/treasury/files?id='+fileId))).status,200);await action('request',null,request(),403);
user={...treasurer,permissions:{finance:'write',salesAgentId:'rep'}};assert.equal((await api.GET()).status,403);assert.equal((await files.GET(new Request('https://test.local/api/treasury/files?id='+fileId))).status,403);
user=treasurer;training=true;assert.equal((await api.GET()).status,403);training=false;
sql.prepare("UPDATE app_members SET permissions='{}' WHERE id='treasurer'").run();assert.equal((await api.GET()).status,403);sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(treasurer.permissions),'treasurer');
const stale=body('cancel',crid);user=manager;await action('cancel',crid);await post(stale,409);
// CEO final gate: new and legacy requests, checks, independent actors and invalidated basis.
user=clerk;const gated=(await action('request',null,request())).id;user=manager;await action('approve',gated);
assert.equal(by(gated).data.state,'ceo_review');assert.equal((await get()).requests.find(r=>r.id===gated).authorizationPending,true);
assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE id=? AND state='open'").get('treasury:'+gated+':ceo:ceo'));
assert.equal(sql.prepare("SELECT COUNT(*) n FROM duty_runs WHERE id LIKE ? AND state='open'").get('treasury:'+gated+':execute:%').n,0);
await action('ceo_approve',gated,{},403);user=clerk;const gf=await proof(gated);user=treasurer;
await action('execute',gated,{accountId:aid,amount:'1',day:'2026-10-01',reference:'NO-CEO',fileId:gf},409);
await action('check',null,{number:'NO-CEO-CK',bank:'Bank',accountId:aid,direction:'out',amount:'10',requestId:gated,due:'2026-10-01',location:'safe'},403);
// Even an administrator may not combine finance and CEO approval.
user={...manager,isAdmin:true};await action('ceo_approve',gated,{},403);
user=ceo;sql.prepare("UPDATE app_members SET permissions='{}' WHERE id='ceo'").run();await action('ceo_approve',gated,{},403);
sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(ceo.permissions),'ceo');
const permit=body('ceo_approve',gated);await post(permit);await post(permit);assert.equal(by(gated).data.ceoApproval.actor,'ceo');
assert.equal(sql.prepare("SELECT COUNT(*) n FROM access_audit WHERE target=? AND action='treasury_ceo_approve'").get(gated).n,1);
user={...ceo,isAdmin:true};await action('execute',gated,{accountId:aid,amount:'1',day:'2026-10-01',reference:'SELF-CEO',fileId:gf},403);
// Changed beneficiary or amount invalidates the recorded permit without mutating actual past payments.
sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.destination','changed'),revision=revision+1 WHERE id=?").run(gated);
user=treasurer;await action('execute',gated,{accountId:aid,amount:'1',day:'2026-10-01',reference:'CHANGED',fileId:gf},403);await authorize(gated);
await action('execute',gated,{accountId:aid,amount:'10',day:'2026-10-01',reference:'GATED-PART',fileId:gf});
sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.ceoApproval'),revision=revision+1 WHERE id=?").run(gated);
await action('execute',gated,{accountId:aid,amount:'1',day:'2026-10-01',reference:'LEGACY',fileId:gf},403);
await load('lib/treasury-tasks.ts').syncTreasuryTasks();assert.equal((await get()).requests.find(r=>r.id===gated).authorizationPending,true);
await authorize(gated);assert.equal(by(gated).data.state,'partial');assert.equal(domain.tPaid(gated,await domain.treasuryRows()).toString(),'10000000');
// Refused final permission never reaches execution.
user=clerk;const refused=(await action('request',null,request())).id;user=manager;await action('approve',refused);user=ceo;await action('ceo_reject',refused);assert.equal(by(refused).data.state,'rejected');
// Incoming receipts still only need finance approval.
user=clerk;const incoming=(await action('request',null,request({direction:'in'}))).id;user=manager;await action('approve',incoming);assert.equal(by(incoming).data.state,'approved');user=treasurer;const inf=await proof(incoming);await action('execute',incoming,{accountId:aid,amount:'100',day:'2026-10-01',reference:'INCOME',fileId:inf});
// Issued legacy outgoing check cannot settle until request gets a final permit.
user=clerk;const legacy=(await action('request',null,request())).id;user=manager;await action('approve',legacy);await authorize(legacy);user=treasurer;
const lc=(await action('check',null,{number:'LEGACY-CK',bank:'Bank',accountId:aid,direction:'out',amount:'100',requestId:legacy,due:'2026-10-01',location:'safe'})).id,lf=await proof(lc);
user=manager;await action('check_issue',lc,{fileId:lf});sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.ceoApproval'),revision=revision+1 WHERE id=?").run(legacy);
user=treasurer;const before=sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='treasury_movement'").get().n;
await action('check_settle',lc,{fileId:lf,reference:'LEGACY-CKPAY',day:'2026-10-01'},403);assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='treasury_movement'").get().n,before);
await authorize(legacy);await action('check_settle',lc,{fileId:lf,reference:'LEGACY-CKPAY',day:'2026-10-01'});

// Membership changed between permission check and commit rolls back the whole approval.
user=clerk;const race=(await action('request',null,request())).id;user=manager;await action('approve',race);user=ceo;
beforeBatch=()=>sql.prepare("UPDATE app_members SET permissions='{}' WHERE id='ceo'").run();await action('ceo_approve',race,{},409);
assert.equal(by(race).data.state,'ceo_review');assert.equal(by(race).data.ceoApproval,undefined);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM access_audit WHERE target=? AND action='treasury_ceo_approve'").get(race).n,0);
sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify(ceo.permissions),'ceo');
user=ceo;sql.exec("UPDATE reset_control SET phase='maintenance'");await action('ceo_approve',race,{},409);assert.equal(by(race).data.ceoApproval,undefined);sql.exec("UPDATE reset_control SET phase='testing'");await action('ceo_approve',race);
// Live guide uses the same authenticated source and cannot approve or mutate anything.
const guideApi=load('app/api/tasks/guide/route.ts');user=treasurer;const guideId='treasury:'+gated+':execute:treasurer';
const auditBefore=sql.prepare('SELECT COUNT(*) n FROM access_audit').get().n,opsBefore=sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n;
let response=await guideApi.GET(new Request('https://test.local/api/tasks/guide?taskId='+guideId));assert.equal(response.status,200);let guide=await response.json();assert.equal(guide.kind,'treasury');assert.equal(guide.checks.find(c=>c.key==='ceo').status,'passed');assert.ok(guide.submitChecks.every(c=>c.status==='on_submit'));assert.ok(!JSON.stringify(guide).includes('approved-bank-account'));assert.equal(sql.prepare('SELECT COUNT(*) n FROM access_audit').get().n,auditBefore);assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory_operations').get().n,opsBefore);
sql.prepare("UPDATE flow_entities SET data=json_remove(data,'$.ceoApproval'),revision=revision+1 WHERE id=?").run(gated);
response=await guideApi.GET(new Request('https://test.local/api/tasks/guide?taskId='+guideId));guide=await response.json();assert.equal(guide.checks.find(c=>c.key==='ceo').status,'attention');await authorize(gated);
user=clerk;assert.equal((await guideApi.GET(new Request('https://test.local/api/tasks/guide?taskId='+guideId))).status,404);
assert.equal((await guideApi.GET(new Request('https://test.local/api/tasks/guide?taskId=x&threadId=y'))).status,400);
assert.equal((await guideApi.GET(new Request('https://test.local/api/tasks/guide'))).status,400);
user=manager;
// Both resets remove all treasury operational data, preserve roles, roll back safely.
const reset=load('lib/reset-contract.ts');for(const scope of ['operations','full']){sql.exec('BEGIN');sql.exec('UPDATE reset_control SET internal=1');for(const t of Object.keys(reset.resetTables))sql.exec('DELETE FROM '+t+' WHERE '+reset.resetWhere(t,scope));assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type LIKE 'treasury_%'").get().n,0);assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='position'").get().n,4);sql.exec('ROLLBACK');}assert.ok(by(aid));
user=clerk;sql.exec("UPDATE reset_control SET phase='maintenance'");await action('request',null,request(),409);sql.exec("UPDATE reset_control SET phase='testing'");
assert.ok(sql.prepare("SELECT COUNT(*) n FROM access_audit WHERE action LIKE 'treasury_%'").get().n>10);
assert.equal(sql.prepare('SELECT state FROM duty_runs WHERE id LIKE ?').get('treasury:'+rid+':execute:%').state,'completed');
assert.ok(sql.prepare('SELECT COUNT(*) n FROM duty_notices WHERE task_id LIKE ?').get('treasury:'+rid+':%').n>0);
const policy=load('lib/assistant-policy.ts');
assert.ok(policy.assistantReadNames.has('get_treasury')&&policy.assistantReadNames.has('get_treasury_guide'));
assert.ok(policy.assistantWriteNames.has('treasury_apply'));assert.equal(policy.actionSection('treasury_apply',{}),'treasury');assert.equal(policy.actionSection('get_treasury',{}),'treasury');assert.equal(policy.canOpenSection(reader,'treasury'),true);assert.equal(policy.canOpenSection({permissions:{finance:'write',salesAgentId:'rep'}},'treasury'),false);
// Explicit new workflow grants work without a second position assignment.
const policyRoles=load('lib/permissions.ts');
for(const [job,role] of [['treasurer','treasury'],['finance_director','manager'],['accounting_head','accountant'],['ceo_payment','ceo']]){
 const p=policyRoles.validatePermissions({roleAssignment:{roles:[job]}}),id='assigned-'+job;
 assert.equal(p.finance,'read');
 sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,?, 'active',?,?,?)").run(id,id+'@test',id,'finance',JSON.stringify(p),'2026-10-01','2026-10-01');
 const session={userId:id,isAdmin:false,permissions:p};
 const granted=await domain.treasuryRoles(session,await domain.treasuryRows());
 assert.equal(granted[role],true);assert.equal(granted.write,false);
 for(const other of ['treasury','manager','accountant','ceo'].filter(x=>x!==role))assert.equal(granted[other],false);
 if(role==='manager'){
  entity('assigned-role-review','treasury_request',{...request(),state:'review'});
  await load('lib/treasury-tasks.ts').syncTreasuryTasks();
  assert.equal(sql.prepare('SELECT assignee FROM duty_runs WHERE id=?').get('treasury:assigned-role-review:review:'+id).assignee,id);
 }
 sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify({finance:'read'}),id);
 await assert.rejects(()=>domain.treasuryRoles(session,[]),e=>e.status===403,'DB revocation beats stale session');
 if(role==='manager'){await load('lib/treasury-tasks.ts').syncTreasuryTasks();assert.equal(sql.prepare('SELECT state FROM duty_runs WHERE id=?').get('treasury:assigned-role-review:review:'+id).state,'cancelled');}
}
assert.equal(policyRoles.validatePermissions({roleAssignment:{roles:['ceo']}}).treasuryWorkflowRoles.length,0,'existing CEO assignment is not expanded');
assert.throws(()=>policyRoles.validatePermissions({roleAssignment:{roles:['production_store_assistant'],warehouses:['raw']}}));

// New approved order -> automatic payable and obligations, no duplicated entry or source payments.
entity('auto-order','purchase_order',{supplierId:'supplier',supplier:'Supplier',route:'domestic',quantity:1000,state:'issued',paymentWorkflowRequired:true,selectedBy:'buyer',partCode:'PART',deliveryStart:'advance_payment',requiredAdvanceRial:'40',deliveryDays:3,pendingPurchaseAgreement:{agreedAt:'2026-10-01T08:00:00+03:30',actor:'buyer',reference:'AGREEMENT',respondent:'Supplier'},quoteSnapshot:{financial:'pass',paymentStages:[{percent:'100',days:0,condition:'contract advance',amountRial:'120'}]}});
user=manager;view=await get();let auto=view.requests.find(r=>r.data.source?.caseId==='order-payable:auto-order');assert.ok(auto);
assert.equal(auto.data.amount,'120');assert.equal(auto.data.state,'review');assert.ok(auto.purchaseBlockers.length);
await get();assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='treasury_request' AND json_extract(data,'$.source.caseId')='order-payable:auto-order'").get().n,1);
await action('purchase_review',auto.id,{destination:'supplier-account',due:'2026-10-01'});await authorize(auto.id);
user=treasurer;const autoProof=await proof(auto.id);const actual=body('execute',auto.id,{amount:'40',accountId:aid,reference:'AUTO-PAY',day:'2026-10-01',fileId:autoProof});
await post(actual);await post(actual);assert.equal(by('order-payable:auto-order').data.payments.length,1);assert.equal(by(auto.id).data.state,'partial');
assert.equal(by('auto-order').data.purchaseConfirmedBy,'buyer');assert.equal(by('auto-order').data.deliveryStartedOn,'2026-10-01');assert.equal(by('auto-order').data.eta,'2026-10-04');
const originalOrder=by('auto-order').data;
sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.quoteSnapshot.paymentStages[0].amountRial','130'),revision=revision+1 WHERE id='auto-order'").run();
await action('execute',auto.id,{amount:'1',accountId:aid,reference:'STALE-PURCHASE',day:'2026-10-01',fileId:autoProof},409);
sql.prepare("UPDATE flow_entities SET data=?,revision=revision+1 WHERE id='auto-order'").run(JSON.stringify(originalOrder));
// Unique bank statement matches purchase automatically and ambiguous rows do not.
const asid=(await action('statement',null,{accountId:aid,from:'2026-10-01',to:'2026-10-01',opening:'1000',closing:'960',filename:'purchase-bank.xlsx',referenceDocument:'bank',rows:[{bankId:'AUTO-BANK',day:'2026-10-01',direction:'out',amount:'40',reference:'AUTO-PAY'}]})).id;
assert.equal(by(asid).data.rows[0].match.automatic,true);assert.equal(by(asid).data.rows[0].match.actor,'system:bank');
// Concurrent source mutation rolls back BOTH the bank movement and payable write.
user=treasurer;const countBefore=by('order-payable:auto-order').data.payments.length;
beforeBatch=()=>sql.prepare("UPDATE flow_entities SET revision=revision+1 WHERE id='auto-order'").run();
await action('execute',auto.id,{amount:'1',accountId:aid,reference:'CONCURRENT-SOURCE',day:'2026-10-01',fileId:autoProof},409);
assert.equal(by('order-payable:auto-order').data.payments.length,countBefore);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='treasury_movement' AND json_extract(data,'$.reference')='CONCURRENT-SOURCE'").get().n,0);
// Invoice replaces contract obligations; same advance is allocated exactly once.
entity('auto-receipt','receipt',{purchaseOrderId:'auto-order',quantity:1000,accepted:1000,rejected:0,state:'stored'});
const acase=by('order-payable:auto-order').data;acase.invoices.push({id:'auto-invoice',reference:'AUTO-INVOICE',invoiceType:'informal',amount:'120',terms:'contract',recognition:{account:'2101'},schedule:[],lines:[{orderId:'auto-order',quantity:1000,amount:'120',receiptIds:['auto-receipt']}]});
sql.prepare("UPDATE flow_entities SET data=?,revision=revision+1 WHERE id='order-payable:auto-order'").run(JSON.stringify(acase));
user=manager;view=await get();const renewed=by('order-payable:auto-order').data;
assert.ok(renewed.advances[0].closed);assert.equal(renewed.invoices[0].schedule[0].due,'2026-10-01');assert.equal(renewed.allocations.length,1);assert.equal(renewed.allocations[0].amount,'40');
await get();assert.equal(by('order-payable:auto-order').data.allocations.length,1);
const invoiceRequest=view.requests.find(r=>r.data.source?.itemId==='auto-invoice');assert.equal(invoiceRequest.data.amount,'80');
await action('purchase_review',invoiceRequest.id,{destination:'supplier-account'});await authorize(invoiceRequest.id);user=treasurer;
await action('execute',auto.id,{amount:'1',accountId:aid,reference:'OLD-STAGE',day:'2026-10-01',fileId:autoProof},409);
const invoiceProof=await proof(invoiceRequest.id);await action('execute',invoiceRequest.id,{amount:'80',accountId:aid,reference:'INVOICE-BALANCE',day:'2026-10-01',fileId:invoiceProof});
assert.equal(load('lib/purchase-payables.ts').apView(by('order-payable:auto-order').data,await domain.treasuryRows()).liability,'0');
// Purchase handlers cannot post payments, including via the shared MCP handler.
const purchasing=load('app/api/purchase-payables/route.ts');user={...clerk,isAdmin:true};
for(const mode of ['payment','execute_payment_request']){const res=await purchasing.POST(new Request('https://test.local/api/purchase-payables',{method:'POST',headers:{origin:'https://test.local'},body:JSON.stringify({id:crypto.randomUUID(),confirmed:true,mode,caseId:'order-payable:auto-order',revision:by('order-payable:auto-order').revision,notes:'No bypass'})}));assert.equal(res.status,409);}
// Foreign currency shares treasury execution and posts the same shipment history.
entity('fx-shipment','purchase_shipment',{route:'foreign',supplierId:'supplier',supplierName:'Supplier',currency:'USD',initial:{lines:[{unitPrice:'10',quantity:'5'}]},foreign:{order:{day:'2026-10-01',reference:'ORDER'},physical:'ordered',prepayments:[]}});
user=manager;view=await get();const fx=view.requests.find(r=>r.data.source?.caseId==='fx-shipment');assert.equal(fx.data.currency,'USD');assert.equal(fx.data.amount,'50');
await action('purchase_review',fx.id,{destination:'FX-SUPPLIER',due:'2026-10-01'});await authorize(fx.id);
user=treasurer;const fxAccount=(await action('account',null,{title:'USD bank',number:'USD-1',kind:'bank',currency:'USD',opening:'100',day:'2026-10-01'})).id;user=manager;await action('approve_account',fxAccount);user=treasurer;const fxProof=await proof(fx.id);
await action('execute',fx.id,{amount:'10',accountId:aid,reference:'FX-WRONG',day:'2026-10-01',fileId:fxProof},400);
await action('execute',fx.id,{amount:'10',accountId:fxAccount,reference:'FX-PAID',day:'2026-10-01',fileId:fxProof});assert.equal(by('fx-shipment').data.foreign.prepayments.length,1);assert.equal(by('fx-shipment').data.foreign.physical,'preparing');
// Prepare the existing accounting core for the treasury and loan integration.
const accounting=load('lib/accounting.ts'),calendar=load('lib/persian-date.ts');
const admin={userId:'owner',name:'Owner',isAdmin:true,permissions:{}};
const ledger=(mode,extra)=>accounting.accountingApply(admin,{mode,id:crypto.randomUUID(),confirmed:true,...extra});
await ledger('setup',{companyName:'Company',start:'2026-09-01'});
await ledger('period',{title:'Treasury test period',start:'2026-09-01',end:'2026-12-31'});
user=treasurer;
const treasuryBank=(await action('account',null,{title:'Treasury bank',number:'TREASURY-1',kind:'bank',currency:'IRR',opening:'100000',day:'2026-10-01'})).id;
user=manager;await action('approve_account',treasuryBank);
// One approved facility funds, accrues documented costs and repays through treasury.
const loanDraft={title:'تسهیلات سرمایه در گردش',party:'بانک نمونه',number:'LOAN-01',purpose:'سرمایه در گردش',
 signedDay:'2026-10-01',drawDue:'2026-10-03',principal:'1000',withheldFee:'10',repaymentDestination:'loan-bank-account',
 capitalizationBasis:'پروژهٔ مستند ثبت‌شده بر مبنای قرارداد',
 installments:[
  {due:'2026-10-20',accrualDay:'2026-10-15',principal:'550',interest:'80',fee:'5',capitalizedInterest:'20'},
  {due:'2026-11-20',principal:'450',interest:'0',fee:'0'},
 ]};
user=clerk;
await action('loan_save',null,loanDraft,403);
user=treasurer;
await action('loan_save',null,{...loanDraft,principal:'999'},400);
const loanId=(await action('loan_save',null,loanDraft)).id;
assert.equal(by(loanId).data.state,'draft');
const agreement=await proof(loanId);
await action('loan_submit',loanId,{fileId:agreement});
user=manager;await action('loan_approve',loanId);
const drawId=by(loanId).data.drawRequestId;
assert.equal(by(drawId).data.amount,'990');
assert.equal(by(drawId).data.referenceDocument,loanDraft.number);
user=treasurer;
await action('loan_request_payment',loanId,{installmentId:'1'},409);
sql.prepare("UPDATE accounting_accounts SET active=0 WHERE code='5301'").run();
const drawProof=await proof(drawId);
await action('execute',drawId,{amount:'989',accountId:treasuryBank,reference:'LOAN-DRAW',day:'2026-10-03',fileId:drawProof},400);
await action('execute',drawId,{amount:'990',accountId:treasuryBank,reference:'LOAN-DRAW',day:'2026-10-03',fileId:drawProof});
const drawEvent=sql.prepare("SELECT id FROM economic_events WHERE kind='loan_draw' AND source_id=?").get(loanId);
await accounting.drainAccountingQueue(12,'treasury');
function journalRows(eventId){
 const journal=sql.prepare("SELECT id,state FROM accounting_journals WHERE event_id=?").get(eventId);
 assert.equal(journal?.state,'posted',JSON.stringify(sql.prepare('SELECT * FROM economic_events WHERE id=?').get(eventId)));
 return sql.prepare("SELECT account_id,debit,credit FROM accounting_lines WHERE journal_id=? ORDER BY account_id").all(journal.id).map(Object.values);
}
assert.deepEqual(journalRows(drawEvent.id),[['account:1101','990000000','0'],['account:2301','0','1000000000'],['account:5302','10000000','0']]);
const loanCosts=load('lib/treasury-loan-accrual.ts');
await loanCosts.scanTreasuryLoanCosts('2026-10-20');
await loanCosts.scanTreasuryLoanCosts('2026-10-20');
const costEvents=sql.prepare("SELECT id,occurred_day FROM economic_events WHERE kind='loan_cost' AND source_id=?").all(loanId);
assert.equal(costEvents.length,1);
assert.equal(costEvents[0].occurred_day,'2026-10-15');
user=treasurer;
await action('loan_request_payment',loanId,{installmentId:'1'});
await action('loan_request_payment',loanId,{installmentId:'1'},409);
const readLoan=async()=>(await get()).loans.find(row=>row.id===loanId);
const firstInstallment=(await readLoan()).balance.installments[0].requestId;
assert.equal(by(firstInstallment).data.destination,loanDraft.repaymentDestination);
assert.equal(by(firstInstallment).data.amount,'635');
user=manager;await action('approve',firstInstallment);await authorize(firstInstallment);
user=treasurer;const firstPaymentProof=await proof(firstInstallment);
const firstPayment={amount:'400',accountId:treasuryBank,reference:'LOAN-PAY-A',day:'2026-10-20',fileId:firstPaymentProof,loanPrincipal:'350',loanInterest:'45',loanFee:'5'};
await action('execute',firstInstallment,firstPayment,409);
sql.prepare("UPDATE accounting_accounts SET active=1 WHERE code='5301'").run();
await accounting.processEconomicEvent(admin,costEvents[0].id);
assert.deepEqual(journalRows(costEvents[0].id),[['account:1701','20000000','0'],['account:2302','0','85000000'],['account:5301','60000000','0'],['account:5302','5000000','0']]);
await action('execute',firstInstallment,firstPayment);
const payment=sql.prepare("SELECT id FROM economic_events WHERE kind='loan_payment' AND source_id=?").get(loanId);
await accounting.drainAccountingQueue(12,'treasury');
assert.deepEqual(journalRows(payment.id),[['account:1101','0','400000000'],['account:2301','350000000','0'],['account:2302','50000000','0']]);
for(const {id} of [drawEvent,costEvents[0],payment]){
 const journal=sql.prepare('SELECT id,rule_id,source FROM accounting_journals WHERE event_id=?').get(id);
 assert.equal(journal.rule_id,null);
 assert.equal(JSON.parse(journal.source).postingTemplate,'treasury-loan-v1');
 for(const line of sql.prepare('SELECT dimensions FROM accounting_lines WHERE journal_id=?').all(journal.id))
  assert.equal(JSON.parse(line.dimensions).facility,loanId);
}

assert.equal((await readLoan()).balance.outstanding,'650');
user=manager;await action('loan_close',loanId,{},409);
user=treasurer;
await action('execute',firstInstallment,{amount:'235',accountId:treasuryBank,reference:'LOAN-PAY-B',day:'2026-10-20',fileId:firstPaymentProof});
await action('loan_request_payment',loanId,{installmentId:'2'});
const secondInstallment=(await readLoan()).balance.installments[1].requestId;
user=manager;await action('approve',secondInstallment);await authorize(secondInstallment);
user=treasurer;
const secondPaymentProof=await proof(secondInstallment);
await action('execute',secondInstallment,{amount:'450',accountId:treasuryBank,reference:'LOAN-PAY-C',day:'2026-11-20',fileId:secondPaymentProof});
assert.equal((await readLoan()).balance.outstanding,'0');
assert.equal((await readLoan()).balance.paidCosts,'85');
await accounting.drainAccountingQueue(12,'treasury');
user=manager;await action('loan_close',loanId);
assert.equal(by(loanId).data.state,'closed');
console.log('PASS company loan: documentary approval, net bank receipt, period accrual, capitalization allocation, payment from contract with partial/full settlement, separate balanced journals, and close.');
// Reuse existing parties, contracts and guarantees from annual obligations through the real routes.
scenarioClock='2026-12-10T12:00:00Z';
entity('utility-party','party',{name:'آب منطقه'});
entity('landlord','party',{name:'موجر شرکت'});
entity('lease-contract','business_contract',{number:'LEASE-40',title:'اجاره انبار',party:'موجر شرکت'});
const billFields={title:'آب انبار آبان',statementId:'BILL-10',paymentId:'PAY-ID-10',
 from:'2026-11-01',to:'2026-11-30',due:'2026-12-08',amount:'120',notice:'5'};
const rentFields={title:'اجاره انبار',partyId:'landlord',contractId:'lease-contract',center:'warehouse',
 destination:'LANDLORD-BANK',location:'انبار جنوبی',from:'2026-12-01',to:'2026-12-25',due:'2026-12-09',
 amount:'180',notice:'7',deposit:'50',depositDue:'2026-12-04',refundDue:'2026-12-26'};
const subscription={title:'آب انبار',number:'80-15',partyId:'utility-party',destination:'UTILITY-BANK',
 location:'انبار جنوبی',utilityKind:'water',center:'warehouse'};
user=clerk;
await action('obligation_subscription',null,subscription,403);
assert.equal((await api.GET(new Request('https://test.local/api/treasury?obligationOption=party'))).status,403);
user=treasurer;
const optionsResponse=await api.GET(new Request('https://test.local/api/treasury?obligationOption=contract&q=LEASE-40'));
assert.equal(optionsResponse.status,200);
assert.equal((await optionsResponse.json()).choices[0].id,'lease-contract');
const {id:subscriptionId}=await action('obligation_subscription',null,subscription);
await action('obligation_subscription',null,{...subscription,number:'۸۰ ۱۵'},409);
const chart=load('lib/accounting-contract.ts').obligationAccountTemplates;
for(const [code] of [...chart].reverse())sql.prepare('DELETE FROM accounting_accounts WHERE code=?').run(code);
const {id:bill}=await action('obligation_bill',null,{...billFields,subscriptionId});
await action('obligation_bill',null,{...billFields,subscriptionId,statementId:'ANOTHER-ID',paymentId:'OTHER-ID'},409);
await action('obligation_submit',bill,{},400);
const billFile=await proof(bill);
await action('obligation_submit',bill,{fileId:billFile});
await action('obligation_approve',bill,{},403);
user=manager;await action('obligation_approve',bill);
user=treasurer;
assert.equal(by(bill).data.partyId,'utility-party');
const reminder=sql.prepare('SELECT due,state FROM duty_runs WHERE id=?').get('treasury:'+bill+':bill:treasurer');
assert.equal(reminder?.due,'2026-12-08T09:00:00+03:30');assert.equal(reminder?.state,'open');
const obligationSchedule=load('lib/treasury-obligations-contract.ts').obligationItems;
const solar=(m,d)=>calendar.solarToIso(1405,m,d);
const recurring=obligationSchedule({id:'scheduled',type:'treasury_rent',data:{state:'active',title:'Schedule',from:solar(6,31),
 to:solar(8,30),due:solar(6,31),amount:'180',deposit:'0'}},[]);
assert.deepEqual(Array.from(recurring,row=>row.due),[solar(6,31),solar(7,30),solar(8,30)]);
assert.equal((await get()).obligations.items.find(row=>row.caseId===bill).remaining,'120');
assert.equal((await get()).loans.find(row=>row.id===loanId).balance.installments.length,2);
const register=async(mode,fields)=>{
 user=treasurer;const {id}=await action(mode,null,fields);
 const fileId=await proof(id);await action('obligation_submit',id,{fileId});
 user=manager;await action('obligation_approve',id);user=treasurer;return id;
};
const property=(await action('obligation_property',null,{title:'انبار جنوبی',location:'انبار جنوبی',center:'warehouse'})).id;
const rent=await register('obligation_rent',{...rentFields,propertyId:property});
assert.equal(by(rent).data.propertyId,property);
assert.equal(by(rent).data.center,'warehouse');
assert.equal(by(rent).data.reference,'LEASE-40');
const rentItem=(await get()).obligations.items.find(row=>row.caseId===rent&&row.kind==='rent');
assert.equal(rentItem.accrualDay,'2026-12-25');
const newObligation=async(caseId,itemKey,extra={})=>{
 user=treasurer;
 const {id}=await action('obligation_request',null,{caseId,itemKey,...extra});
 await action('obligation_request',null,{caseId,itemKey,...extra},409);
 user=manager;await action('approve',id);
 if(by(id).data.direction==='out')await authorize(id);
 user=treasurer;return id;
};
const movement=async(id,payment,day,reference)=>{
 const fileId=await proof(id);
 const execute=body('execute',id,{amount:payment,accountId:treasuryBank,day,reference,fileId});
 await post(execute);assert.equal((await post(execute)).repeated,true);return execute.id+':movement';
};
const billRequest=await newObligation(bill,'bill');
assert.equal(by(billRequest).data.destination,'UTILITY-BANK');
assert.equal(by(billRequest).data.referenceDocument,'PAY-ID-10');
const billMovement=await movement(billRequest,'120','2026-12-08','UTIL-120');
const event=(source,kind,expenseKind)=>sql.prepare(`SELECT id FROM economic_events WHERE source_id=? AND kind=? AND json_extract(payload,'$.expenseKind')=? ORDER BY occurred_day,id`)
 .all(source,kind,expenseKind).map(r=>r.id);
const postedAccrual=event(bill,'obligation_accrual','bill')[0];
const postedPayment=event(bill,'obligation_payment','bill')[0];
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM accounting_rules WHERE kind LIKE 'obligation_%'").get().n,0);
for(const eventId of [postedAccrual,postedPayment]){
 const journal=sql.prepare('SELECT rule_id,source FROM accounting_journals WHERE event_id=?').get(eventId);
 assert.equal(journal?.rule_id,null);
 assert.equal(JSON.parse(journal.source).postingTemplate,'treasury-bill-rent-v1');
}
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM accounting_accounts WHERE code='2403'").get().n,0);
await accounting.drainAccountingQueue(12,'treasury');
assert.deepEqual(journalRows(postedAccrual),[['account:2401','0','120000000'],['account:5401','120000000','0']]);
assert.deepEqual(journalRows(postedPayment),[['account:1101','0','120000000'],['account:2401','120000000','0']]);
const bankStatement=(await action('statement',null,{accountId:treasuryBank,from:'2026-12-08',to:'2026-12-08',
 opening:'1000',closing:'880',filename:'utility-reconciliation.xlsx',referenceDocument:'Statement',
 rows:[{bankId:'BANK-UTIL-120',day:'2026-12-08',direction:'out',amount:'120',reference:'UTIL-120'}]})).id;
user=accountant;
const bankLine=(await get()).bankRows.find(row=>row.statementId===bankStatement);
assert.equal(bankLine.candidates[0].id,billMovement);
await action('match',bankStatement,{rowId:bankLine.id,movementId:billMovement});
assert.equal((await get()).bankRows.find(row=>row.statementId===bankStatement).match.movementId,billMovement);
const rentRequest=await newObligation(rent,rentItem.key);
const rentBankStatement=async(amount,day,reference,bankId)=>action('statement',null,{accountId:treasuryBank,
 from:day,to:day,opening:'1000',closing:String(1000-Number(amount)),filename:'rent-reconciliation.xlsx',referenceDocument:'Statement',
 rows:[{bankId,day,direction:'out',amount,reference}]});
const rentTask=()=>sql.prepare('SELECT state,data FROM duty_runs WHERE id=?').get('treasury:'+rentRequest+':execute:treasurer');
await movement(rentRequest,'60','2026-12-09','RENT-EARLY-60');
assert.equal(by(rentRequest).data.state,'bank_pending');
assert.equal((await get()).obligations.items.find(row=>row.caseId===rent&&row.key===rentItem.key).requestState,'bank_pending');
assert.equal(rentTask().state,'open');
assert.match(JSON.parse(rentTask().data).title,/منتظر تأیید بانک/);
assert.equal(event(rent,'obligation_payment','rent').length,0);
await action('rent_confirm_bank',rentRequest,{},409);
await rentBankStatement('60','2026-12-09','OTHER-TRANSFER','BANK-OTHER');
assert.equal(by(rentRequest).data.state,'bank_pending');
const advanceStatement=(await rentBankStatement('60','2026-12-09','RENT-EARLY-60','BANK-RENT-EARLY')).id;
assert.equal(by(rentRequest).data.state,'partial');
assert.equal(by(advanceStatement).data.rows[0].match.rent,true);
assert.deepEqual(journalRows(event(rent,'obligation_payment','rent')[0]),[['account:1101','0','60000000'],['account:1204','60000000','0']]);
assert.equal(event(rent,'obligation_accrual','rent').length,0);
const rentDepositRequest=await newObligation(rent,'deposit');
await movement(rentDepositRequest,'50','2026-12-04','RENT-DEPOSIT-50');
assert.deepEqual(journalRows(event(rent,'obligation_payment','rent_deposit')[0]),[['account:1101','0','50000000'],['account:1801','50000000','0']]);
scenarioClock='2026-12-29T12:00:00Z';
const scanner=load('lib/treasury-obligations.ts');
await scanner.scanObligationAccruals(domain.treasuryRows);
await scanner.scanObligationAccruals(domain.treasuryRows);
await accounting.drainAccountingQueue(12,'treasury');
const rentAccrual=event(rent,'obligation_accrual','rent');
assert.equal(rentAccrual.length,1);
assert.deepEqual(journalRows(rentAccrual[0]),[['account:1204','0','60000000'],['account:2402','0','120000000'],['account:5402','180000000','0']]);
const oldProof=await proof(rentRequest);
await action('execute',rentRequest,{amount:'120',accountId:treasuryBank,day:'2026-12-12',reference:'INVALID-BACKDATE',fileId:oldProof},409);
entity('standard-bank-rent-final','sales_bank_row',{accountId:treasuryBank,statementId:'standard-bank-rent',bankId:'BANK-RENT-FINAL',
 day:'2026-12-28',direction:'out',amount:'120',reference:'RENT-LATE-120',status:'ignored'});
const finalStatement=(await rentBankStatement('120','2026-12-28','RENT-LATE-120','BANK-RENT-FINAL')).id;
await movement(rentRequest,'120','2026-12-28','RENT-LATE-120');
assert.equal(by(rentRequest).data.state,'paid');
assert.equal(rentTask().state,'completed');
assert.equal(by(finalStatement).data.rows[0].match.rent,true);
assert.equal(by('standard-bank-rent-final').data.rentMatch.requestId,rentRequest);
assert.equal((await get()).obligations.items.find(row=>row.caseId===rent&&row.key===rentItem.key).reconciled,2);
await action('rent_confirm_bank',rentRequest,{},409);
assert.deepEqual(journalRows(event(rent,'obligation_payment','rent')[1]),[['account:1101','0','120000000'],['account:2402','120000000','0']]);
const refund=(amount,reference)=>({accountId:treasuryBank,amount,reference,day:'2026-12-28'});
const refundBank=(amount,reference)=>action('statement',null,{accountId:treasuryBank,from:'2026-12-28',to:'2026-12-28',
 opening:'1000',closing:String(1000+Number(amount)),filename:'refund.xlsx',referenceDocument:'Statement',
 rows:[{bankId:'BANK-'+reference,day:'2026-12-28',direction:'in',amount,reference}]});
const refundJob=(key,who)=>sql.prepare('SELECT state FROM duty_runs WHERE id=?').get('treasury:'+rent+':'+key+':'+who)?.state;
await action('obligation_request',null,{caseId:rent,itemKey:'return'},409);
await action('rent_receipt',rent,refund('20','RETURN-20'));
await action('rent_receipt',rent,refund('20','RETURN-20'),409);
await action('rent_receipt',rent,refund('31','OVER'),409);
await action('rent_receipt',rent,refund('25','RETURN-25'));
await action('rent_deduction',rent,{amount:'5'},409);
await refundBank('20','OTHER-REF');
assert.equal(event(rent,'obligation_payment','rent_refund').length,0);
await refundBank('20','RETURN-20');
assert.equal(refundJob('return','treasurer'),'open');
await refundBank('25','RETURN-25');
assert.equal(event(rent,'obligation_payment','rent_refund').length,2);
assert.deepEqual(event(rent,'obligation_payment','rent_refund').flatMap(journalRows).filter(line=>line.includes('20000000')),[['account:1101','20000000','0'],['account:1801','0','20000000']]);
await action('rent_deduction',rent,{amount:'4'},409);
await action('rent_deduction',rent,{amount:'5'});
assert.equal(refundJob('refund-review','manager'),'open');
await action('rent_accept',rent,{},403);
user=manager;await action('rent_return',rent,{notes:'اصلاح شرح'});
user=treasurer;await action('rent_deduction',rent,{amount:'5',notes:'خسارت تأیید شده'});
assert.equal(event(rent,'obligation_payment','rent_deduction').length,0);
user=manager;await action('rent_accept',rent);
assert.deepEqual(journalRows(event(rent,'obligation_payment','rent_deduction')[0]),[['account:1801','0','5000000'],['account:5403','5000000','0']]);
assert.equal(refundJob('refund-review','manager'),'completed');
await action('rent_accept',rent,{},409);
user=treasurer;
const guarantees=load('lib/guarantees.ts');
const guaranteeAction=(mode,id,extra={})=>guarantees.applyGuarantee(user,{id:crypto.randomUUID(),mode,guaranteeId:id,
 revision:id?by(id).revision:0,confirmed:true,notes:'Documented guarantee action',...extra});
const createGuarantee=async(direction,number,extra={})=>{
 user=treasurer;
 const {id}=await guaranteeAction('save',null,{direction,number,kind:'performance',bank:'Bank G',beneficiary:'Beneficiary',
  issueDate:'2026-12-01',expiry:'2026-12-29',contract:'LEASE-40',amount:'5000',currency:'IRR',...extra});
 const fileId=crypto.randomUUID();entity(fileId,'guarantee_file',{caseId:id});
 await guaranteeAction('submit',id);
 user=manager;await guaranteeAction('approve',id);
 user=treasurer;await guaranteeAction('issue',id,{fileId});
 return {id,fileId};
};
const output=load('app/api/accounting/route.ts');
const readReport=(view,fields={})=>output.GET(new Request('https://test.local/api/accounting?'+new URLSearchParams({
 view,from:'2026-11-01',to:'2026-12-29',...fields})));
user=treasurer;assert.equal((await readReport('obligation-expenses')).status,403);
user=admin;
const expenses=await (await readReport('obligation-expenses',{group:'category',second:'center'})).json();
assert.equal(expenses.total,'300');assert.equal(expenses.posted,'300');assert.equal(expenses.unposted,'0');
assert.deepEqual(expenses.groups.map(row=>[row.labels.join(' · '),row.amount]),[['آب · انبار','120'],['اجاره · انبار','180']]);
assert.equal(expenses.lines.find(row=>row.amount==='180').location,'انبار جنوبی');
assert.equal((await (await readReport('obligation-expenses',{kind:'rent',group:'party'})).json()).count,1);
const sameRange=await (await readReport('obligation-expenses',{from:'2026-12-01'})).json();
assert.equal(sameRange.total,'180','قبض پرداخت‌شده در آذر از گزارش هزینه دوره قبلی منتقل نمی‌شود');
const entries=await (await readReport('obligation-journal')).json();
assert.equal(entries.debit,'700');assert.equal(entries.credit,'700');
assert.ok(entries.rows.some(row=>row.accountCode==='5403'&&row.debit==='5'));
assert.equal(entries.rows.filter(row=>['5401','5402'].includes(row.accountCode)).reduce((sum,row)=>sum+Number(row.debit),0),Number(expenses.posted));
const csvRes=await readReport('obligation-journal',{format:'csv'});
assert.equal(csvRes.status,200);assert.match(csvRes.headers.get('content-type'),/text\/csv/);
const journalCsv=Buffer.from(await csvRes.arrayBuffer());
assert.match(journalCsv.toString('utf8'),/کد حساب کل.*مبلغ بستانکار/);
assert.match(journalCsv.toString('utf8'),/هزینه قبوض/);
assert.deepEqual([...journalCsv.subarray(0,3)],[239,187,191]);
if(process.env.HAMNAFAS_OBLIGATION_SAMPLE_DIR){
 const destination=path.resolve(process.env.HAMNAFAS_OBLIGATION_SAMPLE_DIR);
 fs.mkdirSync(destination,{recursive:true});
 fs.writeFileSync(path.join(destination,'obligation-journal-sample.csv'),journalCsv);
 const outputLines=['نوع هزینه,مرکز هزینه,هزینه دوره (ریال),دارای سند قطعی (ریال)',
  ...expenses.groups.map(row=>[...row.labels,row.amount,row.posted].join(',')),
  ['جمع','',expenses.total,expenses.posted].join(',')];
 fs.writeFileSync(path.join(destination,'obligation-expense-sample.csv'),'\uFEFF'+outputLines.join('\r\n')+'\r\n','utf8');
}
user=treasurer;
await ledger('obligation_chart',{});
await ledger('obligation_chart',{});
for(const [code] of chart)assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM accounting_accounts WHERE code=?').get(code).n,1);
sql.prepare("DELETE FROM accounting_accounts WHERE code IN ('1802','2403','5303')").run();
const outgoing=await createGuarantee('outgoing','BG-OUT',{fees:'20',deposit:'80'});
assert.ok((await get()).obligations.guarantees.some(g=>g.id===outgoing.id));
await action('obligation_request',null,{caseId:outgoing.id,itemKey:'fee'},400);
const fee=await newObligation(outgoing.id,'fee',{outstandingConfirmed:true});
await movement(fee,'20','2026-12-01','GUARANTEE-FEE-20');
const guaranteeFee=event(outgoing.id,'obligation_payment','guarantee_fee')[0];
const feeJournal=sql.prepare('SELECT id,rule_id,source,state FROM accounting_journals WHERE event_id=?').get(guaranteeFee);
assert.equal(feeJournal.state,'posted');
assert.equal(feeJournal.rule_id,null);
assert.equal(JSON.parse(feeJournal.source).postingTemplate,'treasury-guarantee-v1');
for(const line of sql.prepare('SELECT dimensions FROM accounting_lines WHERE journal_id=?').all(feeJournal.id)){
 const dimensions=JSON.parse(line.dimensions);
 assert.equal(dimensions.guarantee,outgoing.id);
 assert.equal(dimensions.bankAccount,treasuryBank);
}

const ruleSample={effective:'2026-09-01',postingMode:'automatic'};
await assert.rejects(ledger('preview_rule',{...ruleSample,kind:'obligation_accrual',sampleEventId:event(bill,'obligation_accrual','bill')[0]}),/تعریف قاعده/);
await assert.rejects(ledger('preview_rule',{...ruleSample,kind:'obligation_payment',sampleEventId:guaranteeFee}),/تعریف قاعده/);
await assert.rejects(ledger('preview_rule',{...ruleSample,kind:'guarantee_payment',sampleEventId:event(bill,'obligation_payment','bill')[0]}),/رویداد واقعی/);
const guaranteeRule={...ruleSample,kind:'guarantee_payment',sampleEventId:guaranteeFee};
const guaranteePreview=await ledger('preview_rule',guaranteeRule);
await ledger('rule',{...guaranteeRule,previewToken:guaranteePreview.previewToken});
await accounting.drainAccountingQueue(12,'treasury');
const security=await newObligation(outgoing.id,'deposit',{outstandingConfirmed:true});
await movement(security,'80','2026-12-01','GUARANTEE-DEPOSIT-80');
await guaranteeAction('terminate',outgoing.id,{fileId:outgoing.fileId});
const release=await newObligation(outgoing.id,'return');
await assert.rejects(guaranteeAction('release_collateral',outgoing.id,{amount:'80',fileId:outgoing.fileId}),{status:409});
await movement(release,'80','2026-12-29','GUARANTEE-RETURN-80');
assert.equal(by(outgoing.id).data.releasedDeposit,'80');
assert.ok(by(outgoing.id).data.collateralReleases[0].movementId);
assert.deepEqual(journalRows(event(outgoing.id,'obligation_payment','guarantee_fee')[0]),[['account:1101','0','20000000'],['account:5303','20000000','0']]);
assert.deepEqual(journalRows(event(outgoing.id,'obligation_payment','guarantee_deposit')[0]),[['account:1101','0','80000000'],['account:1802','80000000','0']]);
assert.deepEqual(journalRows(event(outgoing.id,'obligation_payment','guarantee_refund')[0]),[['account:1101','80000000','0'],['account:1802','0','80000000']]);
const incomingGuarantee=await createGuarantee('incoming','BG-IN');
await guaranteeAction('demand',incomingGuarantee.id,{amount:'100',reference:'DEMAND-100',day:'2026-12-06',fileId:incomingGuarantee.fileId});
const demand=by(incomingGuarantee.id).data.demands[0];
await guaranteeAction('collection',incomingGuarantee.id,{amount:'25',reference:'HISTORICAL-25',day:'2026-12-07',fileId:incomingGuarantee.fileId,demandId:demand.id});
const collection=await newObligation(incomingGuarantee.id,'claim:'+demand.id);
assert.equal(by(collection).data.amount,'75');
await movement(collection,'75','2026-12-29','GUARANTEE-COLLECTION-75');
assert.equal(by(incomingGuarantee.id).data.demands[0].collected,'100');
assert.equal((await get()).obligations.guarantees.find(g=>g.id===incomingGuarantee.id).data.hasLegacyActivity,true);
assert.deepEqual(journalRows(event(incomingGuarantee.id,'obligation_payment','guarantee_claim')[0]),[['account:1101','75000000','0'],['account:2403','0','75000000']]);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM economic_events WHERE source_id IN (?,?)").get(outgoing.id,incomingGuarantee.id).n,4);
const legacyDeposit=await createGuarantee('outgoing','BG-OLD-DEPOSIT',{deposit:'35'});
await guaranteeAction('terminate',legacyDeposit.id,{fileId:legacyDeposit.fileId});
const legacyRefund=(await action('obligation_request',null,{caseId:legacyDeposit.id,itemKey:'return'})).id;
assert.equal(by(legacyRefund).data.obligation.openingDeposit,true);
user=manager;await action('approve',legacyRefund,{},400);
await action('approve',legacyRefund,{openingConfirmed:true});
user=treasurer;await movement(legacyRefund,'35','2026-12-29','GUARANTEE-LEGACY-RETURN-35');
assert.equal(by(legacyDeposit.id).data.releasedDeposit,'35');
assert.equal(by(legacyRefund).data.obligation.openingConfirmedBy,manager.userId);
assert.deepEqual(journalRows(event(legacyDeposit.id,'obligation_payment','guarantee_refund')[0]),[['account:1101','35000000','0'],['account:1802','0','35000000']]);
user=ceo;const restricted=await get();
assert.equal(restricted.obligations.records.length,0);assert.equal(restricted.obligations.guarantees.length,0);
user=treasurer;
const manual=(await action('obligation_bill',null,{subscriptionId,amount:'33',from:'2026-10-04',to:'2026-10-06',due:'2026-10-10'})).id;
assert.equal(by(manual).data.statementId,'');
assert.equal(by(manual).data.paymentId,'');
await action('obligation_bill',null,{subscriptionId,amount:'33',from:'2026-10-04',to:'2026-10-07',due:'2026-10-10'},409);
const manualProof=await proof(manual);
await action('obligation_submit',manual,{fileId:manualProof});
user=manager;await action('obligation_approve',manual);
user=treasurer;
const manualStatement=(await action('statement',null,{accountId:treasuryBank,from:'2026-10-08',to:'2026-10-08',
 opening:'1000',closing:'967',filename:'manual-paid.xlsx',referenceDocument:'Statement',
 rows:[{bankId:'BANK-MANUAL-BILL',day:'2026-10-08',direction:'out',amount:'33',reference:'MANUAL-BILL-33'}]})).id;
const manualRow=by(manualStatement).data.rows[0].id;
await action('bill_record_payment',manualStatement,{caseId:manual,rowId:manualRow});
assert.ok(by(manualStatement).data.rows[0].match.movementId);
assert.equal((await get()).obligations.items.find(row=>row.caseId===manual).remaining,'0');
await action('bill_record_payment',manualStatement,{caseId:manual,rowId:manualRow},409);
const manualEvent=event(manual,'obligation_payment','bill')[0];
assert.deepEqual(journalRows(manualEvent),[['account:1101','0','33000000'],['account:2401','33000000','0']]);
const premises=load('lib/premises.ts'),premisesDocuments=load('app/api/premises/documents/route.ts');
const custodian={...person('custodian'),permissions:{assetRoles:['custodian']}},officeManager=person('office');
for (const staff of [custodian,officeManager]) sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES(?,?,?,'admin','active',?,?,?)")
 .run(staff.userId,staff.userId+'@test',staff.name,JSON.stringify(staff.permissions),'2026-10-01','2026-10-01');
entity('member-role-assignment:office','member_role_assignment',{bindings:[{profileId:'office-manager'}]});
await assert.rejects(premises.readPremises(officeManager),/اموال‌دار/);
assert.equal((await premises.readPremises(custodian)).length,0);
const baseProperty={title:'پرند',address:'نشانی محل آزمون',usages:['production','warehouse','sales'],state:'active',ownership:'owned'};
await assert.rejects(premises.savePremises(custodian,{...baseProperty,buildingArea:'-1'}),/زیربنا/);
const par=(await premises.savePremises(custodian,{...baseProperty,deed:'پلاک ۱۲۳',constructionYear:'۱۳۹۸',
 acquisitionDay:'2020-03-21',landArea:'۱۲۰٫۵',buildingArea:'80'})).id;
const uploadDocument=async()=>premisesDocuments.POST(new Request('https://test.local/api/premises/documents?'+
 new URLSearchParams({place:par,name:'ownership.pdf'}),{method:'POST',headers:{origin:'https://test.local'},body:'%PDF ownership proof'}));
assert.equal((await uploadDocument()).status,403);
user=custodian;
const uploaded=await uploadDocument();
assert.equal(uploaded.status,200);
const {id:documentId}=await uploaded.json();
assert.equal((await (await uploadDocument()).json()).repeated,true);
assert.equal((await premises.readPremises(custodian))[0].documents[0].filename,'ownership.pdf');
await premises.savePremises(custodian,{...baseProperty,id:par,revision:by(par).revision,buildingArea:'۹۰'});
const propertyRow=(await premises.readPremises(custodian))[0];
assert.equal(propertyRow.data.deed,'پلاک ۱۲۳');
assert.equal(propertyRow.data.constructionYear,'1398');
assert.equal(propertyRow.data.landArea,'120.5');
assert.equal(propertyRow.data.buildingArea,'90');
assert.equal(propertyRow.data.acquisitionDay,'2020-03-21');
assert.deepEqual(Array.from(propertyRow.data.usages),['production','warehouse','sales']);
const {matchesPremises}=load('lib/premises-contract.ts');
const propertyFilters={query:'پلاك 123 ۱۳۹۸',usage:'production',ownership:'owned',state:'active',documents:'with'};
assert.equal(matchesPremises(propertyRow,propertyFilters),true);
assert.equal(matchesPremises(propertyRow,{...propertyFilters,documents:'without'}),false);
assert.equal(matchesPremises(propertyRow,{...propertyFilters,ownership:'leased'}),false);
assert.equal(matchesPremises(propertyRow,{...propertyFilters,usage:'warehouse'}),true);
assert.equal(matchesPremises(propertyRow,{...propertyFilters,usage:'sales'}),true);
const download=()=>premisesDocuments.GET(new Request('https://test.local/api/premises/documents?id='+documentId));
assert.equal(await (await download()).text(),'%PDF ownership proof');
user=manager;
assert.equal((await premises.premisesWorkspace(manager)).canEdit,false);
assert.equal((await premises.premisesWorkspace(custodian)).canEdit,true);
assert.equal(await (await download()).text(),'%PDF ownership proof');
assert.equal((await uploadDocument()).status,403);
await assert.rejects(premises.savePremises(manager,baseProperty),/اموال‌دار/);
await assert.rejects(premises.readPremises(accountant),/اموال‌دار/);
await assert.rejects(premises.readPremises({...treasurer,permissions:manager.permissions}),/اموال‌دار/);
user=treasurer;
assert.equal((await download()).status,403);
const fin=load('lib/finnotech.ts');
const autoSub={utilityKind:'gas',locationId:par,autoDays:7,number:'00123'};
await action('obligation_subscription',null,autoSub,400);
const gasId=(await action('obligation_subscription',null,{...autoSub,inquiryKey:'۰۰۱۲۳'})).id;
assert.equal(by(gasId).data.inquiryKey,'00123');
await fin.runBillSchedule(await domain.treasuryRows());assert.equal(calls.length,0);
Object.assign(finEnv,{FINNOTECH_CLIENT_ID:'example',FINNOTECH_CLIENT_SECRET:'hidden',FINNOTECH_NID:'0123456789',FINNOTECH_UNIT:'IRR',FINNOTECH_ENV:'production'});
user=accountant;await action('bill_test',null,{},403);user=treasurer;
assert.equal((await action('bill_test')).verified,true);
assert.equal(calls[0].opts.headers.Authorization,'Basic '+btoa('example:hidden'));
assert.equal(JSON.parse(calls[0].opts.body).scopes,'billing:cc-inquiry:get');
await fin.runBillSchedule(await domain.treasuryRows());
await fin.runBillSchedule(await domain.treasuryRows());
assert.equal(calls.length,2);
await action('bill_inquiry',gasId,{subscriptionId:gasId},409);
assert.match(calls[1].url,/type=Gas&parameter=00123/);
const pollView=(await get()).obligations;
assert.ok(!JSON.stringify(pollView).includes('hidden'));
assert.equal(pollView.pending[gasId].paymentId,'00345');
const gasBill={subscriptionId:gasId,amount:'50000',statementId:'00123',paymentId:'00345',from:'2026-03-01',to:'2026-03-31'};
await action('obligation_bill',null,gasBill);
assert.equal((await get()).obligations.pending[gasId],undefined);
const nextGas={...gasBill,from:'2026-04-01',to:'2026-04-30'};
await action('obligation_bill',null,nextGas,409);
await action('obligation_bill',null,{...nextGas,paymentId:'00346'});
assert.throws(()=>fin.normalizeBill({Amount:null}));
assert.equal(fin.normalizeBill({Amount:'0'}).amount,'0');
const runGas=async()=>{
 sql.prepare("UPDATE flow_entities SET created='2000-01-01' WHERE type='finnotech_poll'").run();
 await action('bill_inquiry',gasId,{subscriptionId:gasId,detail:true});
 return (await get()).obligations.polls[gasId][0];
};
billReply={Amount:'0'};assert.equal((await runGas()).amount,'0');
billReply={};assert.ok((await runGas()).error);
assert.ok(calls.at(-1).url.includes('/detailBillingInquiry'));
finEnv.FINNOTECH_ENV='sandbox';
billReply={Amount:98000,BillId:'00123',PayId:'00678'};
assert.equal((await runGas()).amount,'98000');
assert.equal((await get()).obligations.pending[gasId],undefined);
finEnv.FINNOTECH_ENV='production';
auth.requireAdmin=async()=>{if(!user.isAdmin)throw new AccessError('admin',403);return user;};
const settings=load('app/api/admin/finnotech/route.ts');
const adminRequest=(method,values)=>settings[method](new Request('https://test.local/api/admin/finnotech',{method,headers:{origin:'https://test.local'},body:values&&JSON.stringify(values)}));
assert.equal((await adminRequest('GET')).status,403);
user={isAdmin:true,rolePreview:true};
assert.equal((await adminRequest('PUT',{})).status,403);
user={isAdmin:true};
const checkIp=async(...values)=>{
 ipResponses=values;
 const response=await settings.POST(new Request('https://test.local/api/admin/finnotech?registration=1',{method:'POST',headers:{origin:'https://test.local'}}));
 return response.json();
};
const beforeIpCalls=calls.length;
const ipAgreement=await checkIp('8.8.8.8','8.8.8.8','8.8.8.8','8.8.8.8');
assert.deepEqual(ipAgreement.ips,['8.8.8.8']);assert.equal(ipAgreement.checks,4);
assert.equal(ipAgreement.results.length,4);assert.ok(ipAgreement.results.every(row=>row.status===200));
assert.ok(Date.parse(ipAgreement.checkedAt));
assert.equal((await checkIp('8.8.8.8','1.1.1.1')).ips.length,2);
assert.equal((await checkIp('10.0.0.2','<html>')).checks,0);
const mixed=await checkIp(new TypeError('secret',{cause:{code:'ENOTFOUND'}}),new Response('secret',{status:403}),new Response('redirect',{status:302}),'8.8.8.8');
assert.equal(mixed.checks,1);
assert.deepEqual(mixed.ips,['8.8.8.8']);
assert.match(mixed.results[0].message,/DNS/);
assert.equal(mixed.results[1].status,403);
assert.match(mixed.results[2].message,/تغییر مسیر/);
assert.ok(!JSON.stringify(mixed).includes('secret'));
const offline=await checkIp(Object.assign(new Error('secret'),{name:'TimeoutError'}),new TypeError('secret',{cause:{code:'CERT_HAS_EXPIRED'}}),new TypeError('secret',{cause:{code:'ECONNREFUSED'}}),new Error('secret'));
assert.equal(offline.checks,0);
assert.match(offline.results[0].message,/مهلت/);
assert.match(offline.results[1].message,/TLS/);
assert.match(offline.results[2].message,/رد کرد/);
assert.ok(!JSON.stringify(offline).includes('secret'));
const invalid=await checkIp('2001:db8::1','X'.repeat(200),'127.0.0.1','169.254.169.254');
assert.equal(invalid.checks,0);assert.match(invalid.results[0].message,/IPv6/);
assert.match(invalid.results[1].message,/طولانی/);assert.match(invalid.results[2].message,/رزروشده/);
assert.equal(calls.length,beforeIpCalls);
Object.assign(finEnv,{BUCKET:bucket,LLM_CONFIG_ENCRYPTION_KEY:btoa('x'.repeat(32))});
const adminFields={version:'host',mode:'sandbox',unit:'TOMAN',clientId:'testing',secret:'private-key',nid:'۰۱۲۳۴۵۶۷۸۹'};
const savedSettings=await (await adminRequest('PUT',adminFields)).json();
assert.equal(savedSettings.hasSecret,true);
assert.ok(!new TextDecoder().decode(objects.get('private-settings/finnotech.v1')).includes('private-key'));
assert.doesNotMatch(JSON.stringify(await (await adminRequest('GET')).json()),/private-key|0123456789/);
assert.equal((await adminRequest('PUT',{...savedSettings,mode:'production'})).status,400);
assert.equal((await adminRequest('PUT',savedSettings)).status,200);
assert.equal((await (await adminRequest('POST')).json()).verified,true);
assert.equal(calls.at(-1).opts.headers.Authorization,'Basic '+btoa('testing:private-key'));
assert.ok(calls.at(-1).url.startsWith('https://sandboxapi.finnotech.ir/'));
assert.equal((await runAdminRead()).FINNOTECH_NID,'0123456789');
async function runAdminRead(){return load('lib/finnotech-config.ts').readFin();}
objects.delete('private-settings/finnotech.v1');
user=treasurer;
console.log('PASS Finnotech access, scheduler, token, IDs, periods, zero and failure.');
const chargePlan={utilityKind:'buildingCharge',locationId:par,intervalMonths:1,notice:'5',firstDue:'2026-09-10',defaultAmount:'125'};
await action('obligation_subscription',null,{...chargePlan,intervalMonths:5},400);
const chargeSub=(await action('obligation_subscription',null,chargePlan)).id;
await action('obligation_subscription',null,chargePlan,409);
const chargeNext=async()=>load('lib/treasury-obligations-contract.ts').nextBuildingCharge(by(chargeSub),await domain.treasuryRows());
const chargePeriod=await chargeNext();
assert.equal(chargePeriod.amount,'125');
assert.equal(chargePeriod.due,chargePlan.firstDue);
assert.ok(sql.prepare("SELECT id FROM duty_runs WHERE id LIKE ? AND state='open'").get('treasury:'+chargeSub+':building-%'));
const chargeId=await register('obligation_bill',{...chargePeriod,amount:'130'});
await action('obligation_bill',null,chargePeriod,409);
assert.ok((await chargeNext()).from>chargePeriod.to);
const chargeEntry={amount:'80',accountId:treasuryBank,reference:'CHARGE-80',day:'2026-10-09'};
const chargeStatus=async()=> (await get()).obligations.items.find(row=>row.caseId===chargeId);
user=accountant;await action('charge_payment',chargeId,chargeEntry,403);user=treasurer;
await action('charge_payment',chargeId,{...chargeEntry,amount:'131'},409);
await action('charge_payment',chargeId,{...chargeEntry,reference:'WRONG'});
const wrong=(await chargeStatus()).requestId;
await action('charge_cancel',chargeId,{requestId:wrong});
assert.equal(by(wrong).data.state,'cancelled');
await action('charge_payment',chargeId,chargeEntry);
assert.equal((await chargeStatus()).requestState,'bank_pending');
assert.equal((await chargeStatus()).remaining,'130');
assert.equal(event(chargeId,'obligation_payment','bill').length,0);
await action('charge_payment',chargeId,chargeEntry,409);
const chargeTask=()=>sql.prepare("SELECT state FROM duty_runs WHERE id LIKE ? AND state='open'").get('treasury:'+chargeId+':charge-bank-%');
assert.ok(chargeTask());
const standardCharge={accountId:treasuryBank,statementId:'daily-charge',day:'2026-10-09',direction:'out',amount:'80',status:'ignored'};
entity('daily-charge-different','sales_bank_row',{...standardCharge,reference:'OTHER-80',bankId:'OTHER-80'});
assert.equal(await domain.confirmImportedRentPayments(treasurer),0);
entity('daily-charge-match','sales_bank_row',{...standardCharge,reference:'CHARGE-80',bankId:'BANK-CHARGE-80'});
const chargeBank=(await action('statement',null,{accountId:treasuryBank,from:'2026-10-09',to:'2026-10-09',
 opening:'1000',closing:'870',filename:'charge.xlsx',referenceDocument:'Statement',
 rows:[{bankId:'BANK-CHARGE-80',day:'2026-10-09',direction:'out',amount:'80',reference:'CHARGE-80'},
 {bankId:'BANK-CHARGE-50',day:'2026-10-09',direction:'out',amount:'50',reference:'CHARGE-50'}]})).id;
assert.equal((await chargeStatus()).remaining,'50');
assert.equal(chargeTask(),undefined);
assert.ok(by('daily-charge-match').data.rentMatch.movementId);
assert.equal(by('daily-charge-different').data.rentMatch,undefined);
assert.equal(event(chargeId,'obligation_payment','bill').length,1);
await action('bill_record_payment',chargeBank,{caseId:chargeId,rowId:by(chargeBank).data.rows[1].id},409);
await action('charge_payment',chargeId,{...chargeEntry,amount:'50'},409);
await action('charge_payment',chargeId,{...chargeEntry,amount:'50',reference:'CHARGE-50'});
assert.equal((await chargeStatus()).remaining,'0');
assert.equal(await domain.confirmImportedRentPayments(treasurer),0);
assert.equal(event(chargeId,'obligation_payment','bill').length,2);
assert.equal(chargeTask(),undefined);
for(const eventId of event(chargeId,'obligation_payment','bill'))assert.equal(journalRows(eventId).length,2);
assert.ok(by(chargeBank).data.rows.every(row=>row.match?.movementId));
const chargeEvents=event(chargeId,'obligation_accrual','bill');
assert.equal(chargeEvents.length,1);
const chargeDims=JSON.parse(sql.prepare('SELECT dimensions FROM accounting_lines WHERE journal_id=(SELECT id FROM accounting_journals WHERE event_id=?)').get(chargeEvents[0]).dimensions);
assert.equal(chargeDims.utility,'buildingCharge');
assert.equal(chargeDims.location,par);
assert.equal(chargeDims.subscription,chargeSub);
console.log('PASS recurring building charge, reminder, bank, dimensions and no duplicate.');
const sharedSubscription={utilityKind:'electricity',locationId:par};
await action('obligation_subscription',null,{...sharedSubscription,locationId:'unknown'},400);
const sharedId=(await action('obligation_subscription',null,sharedSubscription)).id;
await action('obligation_subscription',null,sharedSubscription,409);
assert.equal(by(sharedId).data.title,'برق پرند');
assert.equal(by(sharedId).data.location,'پرند');
assert.equal(by(sharedId).data.number,'');
assert.equal(by(sharedId).data.partyId,undefined);
assert.equal(by(sharedId).data.center,undefined);
const sharedBill={subscriptionId:sharedId,amount:'12000000',from:'2026-12-01',to:'2026-12-25',reference:'قرائت و قبض آذر'};
const shared=await register('obligation_bill',sharedBill);
assert.equal(by(shared).data.due,sharedBill.to);
await action('obligation_bill',null,sharedBill,409);
await scanner.scanObligationAccruals(domain.treasuryRows);
await accounting.drainAccountingQueue(12,'treasury');
const sharedEvents=event(shared,'obligation_accrual','bill');
assert.equal(sharedEvents.length,1);
assert.deepEqual(journalRows(sharedEvents[0]),[['account:2401','0','12000000000000'],['account:5401','12000000000000','0']]);
const sharedLines=sql.prepare('SELECT dimensions,description FROM accounting_lines WHERE journal_id=(SELECT id FROM accounting_journals WHERE event_id=?)').all(sharedEvents[0]);
assert.equal(sharedLines.length,2);
for(const row of sharedLines){
 const dimensions=JSON.parse(row.dimensions);
 assert.equal(dimensions.location,par);
 assert.equal(dimensions.subscription,sharedId);
 assert.equal(dimensions.billUsage,undefined);
 assert.equal(dimensions.costCenter,undefined);
 assert.match(row.description,/برق پرند/);
}
user=admin;
const sharedReport=await (await readReport('obligation-expenses',{kind:'bill',group:'location',from:'2026-12-01'})).json();
assert.equal(sharedReport.count,1);
assert.equal(sharedReport.posted,'12000000');
assert.equal(sharedReport.lines[0].reference,sharedBill.reference);
assert.equal(sharedReport.groups[0].labels[0],'پرند');
await assert.rejects(premises.readPremises(treasurer),/اموال‌دار/);
const unit=(await premises.savePremises(custodian,{title:'دفتر جدید',address:'نشانی دفتر آزمون',
 state:'active',ownership:'leased',usage:'office',deed:'should not be stored',constructionYear:'9999',acquisitionDay:'invalid',landArea:'120'})).id;
assert.equal(by(unit).data.deed,'');
assert.equal(by(unit).data.constructionYear,'');
assert.equal(by(unit).data.acquisitionDay,'');
assert.equal(by(unit).data.landArea,'120');
user=treasurer;
const unitSub=(await action('obligation_subscription',null,{utilityKind:'water',locationId:unit})).id;
assert.equal(by(unitSub).data.title,'آب دفتر جدید');
const unitRental={...rentFields,propertyId:unit,contractId:''};
const unitRent=(await action('obligation_rent',null,unitRental)).id;
assert.equal(by(unitRent).data.location,'دفتر جدید');
assert.equal(by(unitRent).data.reference,'');
const financePlaces=(await premises.premisesWorkspace(manager)).rows;
assert.deepEqual(Array.from(financePlaces.find(r=>r.id===unit).links,l=>l.type).sort(),['treasury_rent','treasury_subscription']);
assert.equal(financePlaces.find(r=>r.id===par).links.length,3);
await action('obligation_rent',null,{...unitRental,reference:'ANOTHER-NUMBER'},409);
await action('obligation_rent',unitRent,unitRental);
const nextRent=(await action('obligation_rent',null,{...unitRental,from:'2026-12-26',to:'2027-01-25',due:'2026-12-28',deposit:'0'})).id;
assert.equal(by(nextRent).data.reference,'');
const {rentMatchesFilters}=load('lib/treasury-obligations-contract.ts');
const rentFilters={propertyId:unit,state:'draft',from:'2026-12-24',to:'2026-12-25'};
assert.equal(rentMatchesFilters(by(unitRent).data,rentFilters),true);
assert.equal(rentMatchesFilters(by(nextRent).data,rentFilters),false);
const disableUnit={id:unit,revision:by(unit).revision,title:'دفتر جدید',address:'نشانی دفتر آزمون',state:'inactive',ownership:'leased',usage:'office'};
await assert.rejects(premises.savePremises(custodian,disableUnit),/اشتراک/);
await action('obligation_subscription',unitSub,{locationId:unit,utilityKind:'water',state:'inactive'});
assert.equal(by(unitSub).data.state,'inactive');
await premises.savePremises(custodian,{id:unit,revision:by(unit).revision,title:'دفتر جدید',address:'نشانی دفتر آزمون',
 state:'inactive',ownership:'leased',usage:'office'});
await action('obligation_bill',null,{...sharedBill,subscriptionId:unitSub},409);
assert.equal(by(unitRent).data.propertyId,unit);
const renewalSite=(await premises.savePremises(custodian,{title:'دفتر قرارداد و تمدید',address:'نشانی نمونه',
 state:'active',ownership:'leased',usage:'office'})).id;
const leaseData={...rentFields,title:'عنوان دستی نباید استفاده شود',party:'آرش نمونه',reference:'A-1',propertyId:renewalSite};
const priorLease=await register('obligation_rent',leaseData);
const priorData=by(priorLease).data;
await assert.rejects(premises.savePremises(custodian,{...disableUnit,id:renewalSite,revision:by(renewalSite).revision}),/قرارداد/);
entity('asset:test-property','asset_item',{name:'نمونه',code:'PROP-123',custodyId:'first'});
const placement={place:par,mode:'attach',code:'PROP-123'};
await assert.rejects(premises.placeAsset(manager,placement),/اموال‌دار/);
await premises.placeAsset(custodian,placement);
assert.equal((await premises.premisesDetails(manager,par)).assets[0].code,'PROP-123');
await premises.placeAsset(custodian,{...placement,mode:'detach'});
assert.equal((await premises.premisesDetails(manager,par)).assets.length,0);
assert.ok((await premises.premisesDetails(manager,par)).history.length>=4);
assert.equal(priorData.title,'دفتر قرارداد و تمدید');
assert.equal(priorData.contractId,'');
assert.equal(priorData.party,'آرش نمونه');
assert.equal(by(priorData.partyId).type,'party');
assert.equal(by(priorData.partyId).data.name,'آرش نمونه');
const priorExpense=event(priorLease,'obligation_accrual','rent')[0];
assert.ok(priorExpense);
const journalParty=sql.prepare("SELECT COUNT(*) AS n FROM accounting_lines WHERE journal_id=(SELECT id FROM accounting_journals WHERE event_id=?) AND json_extract(dimensions,'$.party')=?").get(priorExpense,priorData.partyId);
assert.ok(journalParty.n>0);
const {rentRenewalDates}=load('lib/treasury-obligations-contract.ts');
const renewal={...leaseData,...rentRenewalDates(priorData),renewedFrom:priorLease,renewalRevision:by(priorLease).revision,amount:'210'};
assert.equal(renewal.from,'2026-12-26');
await action('obligation_rent',null,{...renewal,renewalRevision:0},409);
await action('obligation_rent',null,{...renewal,from:priorData.to},409);
const renewedLease=(await action('obligation_rent',null,renewal)).id;
assert.equal(by(renewedLease).data.renewedFrom,priorLease);
assert.equal(by(renewedLease).data.partyId,priorData.partyId);
assert.equal(by(renewedLease).data.reference,'A-1');
assert.equal(by(priorLease).data.amount,'180');
await action('obligation_rent',null,{...renewal,from:'2028-01-01',to:'2028-10-01',due:'2028-01-02',deposit:'0'},409);
console.log('PASS new lease and renewal: property title, free-text landlord posting, editable defaults, previous history and repeat guard.');
const dailyUsd=load('app/api/daily-usd/route.ts');
scenarioClock='2026-12-11T21:00:00Z';
user=accountant;
assert.equal((await dailyUsd.GET()).status,403);
user=treasurer;
const dailyState=await (await dailyUsd.GET()).json();
assert.equal(dailyState.today,'2026-12-12');
const postUsd=payload=>dailyUsd.POST(new Request('https://test.local/api/daily-usd',{
 method:'POST',headers:{origin:'https://test.local','content-type':'application/json'},
 body:JSON.stringify({id:crypto.randomUUID(),mode:'today',confirmed:true,rate:'۱٬۳۵۰٬۰۰۰',revision:0,...payload}),
}));
assert.equal((await postUsd({day:'2026-12-11'})).status,409);
assert.equal(by('usd:2026-12-12'),null);
assert.equal((await postUsd({day:dailyState.today})).status,200);
assert.equal((await postUsd({day:dailyState.today,rate:'1500000'})).status,409);
assert.equal((await postUsd({day:dailyState.today,rate:'1500000',revision:1})).status,200);
assert.equal(by('usd:2026-12-12').data.history[0].rate,'1350000');
assert.equal((await (await dailyUsd.GET()).json()).rates[0].data.rate,'1500000');
console.log('PASS daily USD: treasury scope, Tehran day, stale date and revision protection, and preserved rate history.');
console.log('PASS premises and treasury: empty registry, private ownership file, user-entered site for bills and rentals, and preserved history after deactivation.');
console.log('PASS treasury obligations: reuse of parties, subscription, contract, loan and guarantee; duplicate prevention, full bank reconciliation, accrual, partial advance, deposit return and balanced journals.');
console.log('PASS treasury: position+grant access, independent approval and reconciliation, partial payments, duplicate/reference/retry, balanced statement and suggestions, check reservation/settlement, petty cash ceilings, live purchase allowance and atomic integration, private evidence, stale permission, maintenance freeze and FK-safe reset rollback.');
scenarioClock='2026-12-29T12:00:00Z';
user=treasurer;
const fullRefund='rent-without-deductions';
const {refundCut:unusedCut,...lease}=by(rent).data;
entity(fullRefund,'treasury_rent',{...lease,deposit:'30'});
const fullDeposit=await newObligation(fullRefund,'deposit');
await movement(fullDeposit,'30','2026-12-04','SECOND-DEPOSIT-30');
await action('rent_receipt',fullRefund,refund('10','SECOND-RETURN-10'));
entity('daily-control-refund-10','sales_bank_row',{accountId:treasuryBank,statementId:'daily-control-statement',bankId:'BANK-SECOND-RETURN-10',
 day:'2026-12-28',direction:'in',amount:'10',reference:'SECOND-RETURN-10',status:'pending'});
assert.equal(await domain.confirmImportedRentPayments(treasurer),1);
assert.equal(by('daily-control-refund-10').data.status,'ignored');
await action('rent_receipt',fullRefund,refund('20','SECOND-RETURN-20'));
await refundBank('20','SECOND-RETURN-20');
assert.equal((await get()).obligations.items.find(row=>row.caseId===fullRefund&&row.kind==='rent_refund').remaining,'0');
assert.equal(event(fullRefund,'obligation_payment','rent_refund').length,2);
assert.equal(event(fullRefund,'obligation_payment','rent_deduction').length,0);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM duty_runs WHERE id LIKE ?").get('treasury:'+fullRefund+':refund-review:%').n,0);
console.log('PASS staged deposit returns through daily bank control, with and without deduction review.');
})().catch(e=>{console.error(e);process.exit(1)});
