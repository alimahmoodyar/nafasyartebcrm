const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{webcrypto}=require('node:crypto');
const listeners=new Map();const win={addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k),dispatchEvent:e=>listeners.get(e.type)?.(e),location:{origin:'https://test.local'}};
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,postReply=null,calls=[];
let scanContext=null;
const react={...React,useContext:()=>scanContext,useId:()=>'test-region',useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
function leaf(name){return leaves[name]||(leaves[name]=function TestLeaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react')return new Proxy({},{get:(_,key)=>leaf(key)});if(n.startsWith('./')&&file.endsWith('.tsx')||n.includes('components/')||n.startsWith('./')&&/(warehouse-(hub|returns-panel|stock-panel)|personal-home|production-panel|material-flow)\.tsx$/.test(file))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(fs.existsSync(p+'.ts')?p+'.ts':p+'.tsx')},fetch:async (url,options={})=>{calls.push({url,...options});return options.method?postReply||reply:reply},crypto:webcrypto,URL,URLSearchParams,Date,Intl,JSON,Map,Set,BigInt,console,window:win,Event,CustomEvent,localStorage:{getItem:()=>JSON.stringify(['sales','flow','inventory','batch','fulfillment','personnel']),setItem(){}}},{filename:file});return exports;}





const {WorkflowScanner}=load('components/trace/workflow-scanner.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
let navigated=[],key='warehouse';function tree(){cursor=0;return WorkflowScanner({accountKey:key,user:{userId:'test',permissions:{}},onNavigate:(...args)=>{navigated.push(args);return true}})}
function flush(){const f=effects;effects=[];for(const fn of f)fn()}
function open(){win.dispatchEvent({type:'nafasyar-workflow-scan',detail:{}});return tree()}
const idle=()=>new Promise(r=>setImmediate(r));
(async()=>{
let t=tree();flush();assert.equal(nodes(t).filter(n=>n.props.autoStart).length,0);
assert.equal(nodes(t).filter(n=>n.type===leaves.WorkflowScanButton).length,0,'The shared host must not add a global scan button before/inside roles');
const trigger=load('components/trace/workflow-scan-button.tsx').WorkflowScanButton({});
assert.equal(text(trigger),'اسکن');trigger.props.onClick();
assert.ok(nodes(tree()).some(n=>n.props.autoStart),'A role-owned scan button still opens the shared scanner');
t=open();assert.ok(nodes(t).some(n=>n.props.autoStart));const nav={id:'a',title:'Receive',kind:'navigate',section:'warehouse',target:'exact'};
reply={ok:true,json:async()=>({kind:'batch',message:'ok',actions:[nav]})};nodes(t).find(n=>n.props.autoStart).props.onScan('batch');await idle();assert.equal(navigated.length,1);assert.equal(navigated[0][1],'exact');assert.equal(nodes(tree()).filter(n=>n.props.autoStart).length,0);
t=open();reply={ok:true,json:async()=>({kind:'batch',message:'choose',actions:[nav,{...nav,id:'b',title:'QC',target:'qc'}]})};nodes(t).find(n=>n.props.autoStart).props.onScan('batch');await idle();assert.equal(navigated.length,1);t=tree();nodes(t).find(n=>n.type==='button'&&text(n)==='QC').props.onClick();assert.equal(navigated[1][1],'qc');
t=open();reply={ok:true,json:async()=>({kind:'receipt',message:'ok',actions:[{id:'r',title:'Receipt',kind:'receipt',code:'receipt',intake:true,domain:'home'}]})};nodes(t).find(n=>n.props.autoStart).props.onScan('receipt');await idle();t=tree();const receipt=nodes(t).find(n=>n.type===leaves.DriverReceiptsPanel);assert.equal(receipt.props.intake,true);receipt.props.onCreateCase({id:'receipt-id',data:{domain:'home',serial:'SN'}});assert.equal(nodes(tree()).find(n=>n.type===leaves.AfterSalesPanel).props.intakeReceipt.id,'receipt-id','Case remains atomically linked to original receipt');
// A response from a previously selected role must never open a form after role change.
t=open();let resolve;reply={ok:true,json:()=>new Promise(r=>resolve=r)};nodes(t).find(n=>n.props.autoStart).props.onScan('old');await idle();key='other-role';tree();flush();resolve({kind:'batch',actions:[nav]});await idle();assert.equal(navigated.length,2);assert.equal(nodes(tree()).filter(n=>n.props.autoStart).length,0);
assert.ok(calls.every(c=>!c.method&&c.url.startsWith('/api/workflow-scan?')));
const passport={batchCode:'10245-14050907-001',materialId:'filter',name:'Intake filter',code:'10245',unit:'عدد',specs:'Air inlet',photoId:'photo-1',warehouses:[
 {id:'store',name:'Warehouse A',batchQuantity:24,materialQuantity:68,locations:[{location:'FLOOR-03',quantity:24}]},
 {id:'workshop',name:'Warehouse B',batchQuantity:6,materialQuantity:15,locations:[]}
]};
async function scanFixture(actions){
 const input=open();
 reply={ok:true,json:async()=>({kind:'batch',message:'Choose workflow',actions,passport})};
 nodes(input).find(n=>n.props.autoStart).props.onScan(passport.batchCode);
 await idle();
 return tree();
}
let result=await scanFixture([]);
assert.equal(nodes(result).find(n=>n.type===leaves.BatchScanPassportView).props.passport,passport);
const exact={...nav,warehouseId:'workshop',sourceId:'warehouse-receipt-1'};
const beforeSingle=navigated.length;
result=await scanFixture([exact]);
assert.equal(navigated.length,beforeSingle,'A separate work page must not cover the passport immediately after scanning');
const previewInScanner=nodes(result).find(n=>n.type===leaves.BatchScanProcessPassport);
assert.equal(previewInScanner.props.context.passport,passport);
assert.equal(previewInScanner.props.context.warehouseId,'workshop');
nodes(result).find(n=>n.type==='button'&&text(n).startsWith('Receive')).props.onClick();
assert.deepEqual(navigated.at(-1).slice(0,2),['warehouse','exact']);
assert.equal(navigated.at(-1)[2].warehouseId,'workshop');
assert.equal(navigated.at(-1)[2].sourceId,'warehouse-receipt-1');
assert.equal(navigated.at(-1)[2].hasChoices,false);
const lastNavigation=navigated.length;
const transfer={id:'move',kind:'transfer',title:'Transfer',target:'move-2',warehouseId:'store'};
result=await scanFixture([exact,transfer]);
assert.equal(navigated.length,lastNavigation);
assert.equal(nodes(result).find(n=>n.type===leaves.BatchScanProcessPassport).props.context.passport,passport);
nodes(result).find(n=>n.type==='button'&&text(n).startsWith('Transfer')).props.onClick();
result=tree();
assert.equal(nodes(result).find(n=>n.type===leaves.WarehouseOperations).props.initialTransferId,'move-2');
assert.equal(nodes(result).find(n=>n.type===leaves.BatchScanProcessPassport).props.context.warehouseId,'store');
nodes(result).find(n=>n.type==='button'&&text(n)==='بازگشت به فهرست فرایندها').props.onClick();
nodes(tree()).find(n=>n.type==='button'&&text(n).startsWith('Receive')).props.onClick();
assert.equal(navigated.at(-1)[2].hasChoices,true);
assert.equal(navigated.at(-1)[2].scanCode,passport.batchCode,'Camera rescans retain the actual code even without typing it');
const {BatchScanPassportView,BatchScanProcessPassport,BatchScanFormPassport}=load('components/trace/batch-scan-passport.tsx');
slots=[];cursor=0;
const detail=BatchScanPassportView({passport,warehouseId:'store'});
assert.equal(nodes(detail).find(n=>n.type==='img').props.src,'/api/material-photos?materialId=filter&id=photo-1&thumb=1');
assert.ok(text(detail).includes('Warehouse A')&&text(detail).includes('۲۴')&&text(detail).includes('۶۸')&&text(detail).includes('FLOOR-03'));
assert.ok(!text(detail).includes('Warehouse B'));
slots=[];
const pane=()=>{cursor=0;return BatchScanProcessPassport({context:navigated.at(-1)[2]});};
const toggle=nodes(pane()).find(n=>n.props['aria-controls']==='test-region');
assert.equal(toggle.props['aria-expanded'],false);
assert.equal(toggle.props.type,'button');
assert.notEqual(toggle.props.disabled,true);
toggle.props.onClick();
const opened=nodes(pane()).find(n=>n.type===BatchScanPassportView);
assert.equal(opened.props.warehouseId,'workshop');
assert.equal(opened.props.passport,passport);
scanContext=navigated.at(-1)[2];
assert.equal(BatchScanFormPassport({sourceId:'another-transaction'}),null);
const inside=BatchScanFormPassport({sourceId:'warehouse-receipt-1'});
assert.equal(inside.type,BatchScanProcessPassport);
assert.equal(inside.props.insideForm,true);
assert.equal(inside.props.context.warehouseId,'workshop');
scanContext=null;
// The generic role shell also delegates scanning to each operational panel.
const {RoleTestingPanel}=load('components/trace/role-testing-panel.tsx');slots=[false,[],'',[],{activeProfile:'custodian',profile:{id:'custodian',title:'اموال‌دار',group:'اداری و اموال',operational:true,links:[{title:'مدیریت اموال، تحویل و پیگیری',section:'assets'}],workflowRoles:[],gaps:[]},work:[],unverified:[],personalPreview:false},'',false,'',null,[],''];cursor=0;effects=[];
const role=RoleTestingPanel({user:{userId:'admin',isAdmin:true,permissions:{}},targetId:'custodian',onNavigate(){},onProfile(){}});
assert.equal(nodes(role).filter(n=>n.type===leaves.WorkflowScanButton).length,0,'No duplicate scan in the role shell');
assert.ok(nodes(role).some(n=>n.type===leaves.AssetsPanel),'Custodian opens the existing assets directly');assert.ok(!text(role).includes('مدیریت اموال، تحویل و پیگیری'));
console.log('PASS shared scan UI: camera only after gesture, one route auto-opens, multiple choices, exact receipt linkage, stale-role response ignored, read-only resolution.');
})().catch(e=>{console.error(e);process.exitCode=1});
