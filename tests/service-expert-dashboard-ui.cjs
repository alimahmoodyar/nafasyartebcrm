const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
let scans=0,cursor=0;
const slots=[],effects=[],requests=[],navigation=[];
function Workspace(){}
const react={...React,useState(init){const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect(fn,deps){const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i][j]))effects.push(fn);slots[i]=deps}};
const contract={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/service-return-parcel-contract.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:contract});
const parcel=crypto.randomUUID(),carton=crypto.randomUUID(),agency='agency-A',qr=contract.returnCartonQr(parcel,carton),out={};
const readAgency=async params=>{requests.push({params});return {warnings:[{id:'contract-A',agentId:agency,title:'تمدید قرارداد'}]};};
const fetch=async (url,options)=>{requests.push({url,options});return {ok:true,json:async()=>({rows:[{parcelId:parcel,cartonId:carton,agentId:agency,number:1,code:'RET-1',sender:'Representative'}]})};};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/trace/service-expert-dashboard.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:out,
 require:n=>n==='./workflow-scan-button'?{openWorkflowScan:()=>scans++}:n==='react'?react:n==='react/jsx-runtime'?require(n):n==='@/lib/service-return-parcel-contract'?contract:n==='./home-service-agency-workspace'?{HomeServiceAgencyWorkspace:Workspace,readAgency}:new Proxy({},{get:()=>()=>null}),
 AbortController,Error,console,fetch,setTimeout,clearTimeout});
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
function render(){cursor=0;return out.ServiceExpertDashboard({user:{userId:'expert'},phoneActivation:true,onNavigate:(...a)=>navigation.push(a)});}
async function flush(){for(let i=0;i<4;i++){render();for(const f of effects.splice(0))f();await new Promise(r=>setImmediate(r));}return render();}
const buttons=()=>nodes(render()).filter(n=>n.type==='button');
const click=label=>buttons().find(n=>text(n).includes(label)).props.onClick();
(async()=>{
 await flush();
 assert.equal(buttons().filter(n=>text(n).includes('نمایندگی‌های خدمات خانگی')).length,1);
 assert.ok(buttons().every(n=>!text(n).includes('مأموریت‌های کاری')));
 assert.equal(nodes(render()).find(n=>n.type==='img').props.src,'/brand/nafasyar-logo.png');
 assert.equal(buttons().filter(n=>text(n).includes('درخواست و سفارش قطعه')).length,1);
 click('درخواست و سفارش قطعه');render().props.onBack();await flush();
 click('اسکن');assert.equal(scans,1);
 click('نمایندگی‌های خدمات خانگی');assert.equal(render().type,Workspace);assert.equal(render().props.target,'');
 render().props.onBack();await flush();
 click('بررسی قرارداد');assert.equal(render().props.target,'id/'+agency+'/contract');
 render().props.onBack();await flush();
 click('بررسی کارتن داغی');assert.equal(render().props.target,'carton/'+agency+'/'+encodeURIComponent(qr));
 render().props.onBack();await flush();
 click('فعال‌سازی دستگاه');click('سوابق فعال‌سازی');assert.deepEqual(navigation.at(-1),['activation-history']);
 for(const [title,mode] of [['فعال‌سازی اولیه','activate'],['فعال‌سازی گروهی','group'],['تعویض برد','board'],['اصلاح سامانه','legacy-correction']]){
  click(title);assert.ok(nodes(render()).some(n=>n.props.initialMode===mode));click('بازگشت');
 }
 click('بازگشت');click('کارتابل نقش');assert.deepEqual(navigation.at(-1),['tasks']);
 click('موجودی خدمات');assert.deepEqual(navigation.at(-1),['after-sales','service-stock:']);
 assert.ok(requests.every(r=>!r.options?.method),'The home reads the real tasks without writing');
 console.log('PASS service expert home: one agency entry, original logo, shared scanner, grouped activation, exact contract/carton paths and cartable.');
})().catch(e=>{console.error(e);process.exitCode=1});
