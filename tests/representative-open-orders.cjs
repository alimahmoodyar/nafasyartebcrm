const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,posted,navigation;
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old.deps[j])){old?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn()})}}};
let pending=[],catalog;
async function sandboxFetch(url,options){
 if(url==='/api/sales/quote')return new Promise(resolve=>pending.push({resolve,body:JSON.parse(options.body)}));
 if(options?.method==='POST'){posted=JSON.parse(options.body);return {ok:true,json:async()=>({})}}
 return {ok:true,json:async()=>url.endsWith('returns')?{items:[]}:catalog}
}
function leaf(key){return leaves[key]||(leaves[key]=function Leaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react'||n.includes('components/')||n.startsWith('./')&&file.endsWith('sales-panel.tsx'))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'))},setTimeout,clearTimeout,AbortController,fetch:sandboxFetch,window:{dispatchEvent(){},fetch:sandboxFetch},Event,crypto:globalThis.crypto,Date,Intl,JSON,Map,Set,BigInt,console},{filename:file});return exports;}
const {SalesPanel}=load('components/trace/sales-panel.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
function tree(){cursor=0;return SalesPanel({demo:false,targetId:'rep-dashboard',onNavigate(...args){navigation=args}})}
const formTree=()=>nodes(nodes(tree()).find(n=>n.type===leaves.Dialog));
function nav(){return nodes(tree()).find(n=>n.type===leaves.SubprogramNavigation)}
function data(roles,agents){return{today:'2026-10-12',meName:'Sales',roles,agents,products:[{id:'p',name:'Soshia'}],accounts:[],pipeline:[],tasks:[],orders:[],deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[]}}
const {salesAccounts}=load('lib/sales-contract.ts');
const {representativeOrders}=load('lib/representative-orders.ts');
const order={id:'a',created:'2026-11-12',data:{code:'SO-1',state:'approved',termDays:30,agentId:'owned',invoiceId:'bill',amount:'1000',lines:[{productId:'p',quantity:2,unitNet:'500'}]}};
const shipment={orderId:'a',productId:'p',state:'delivered',deviceIds:['one','two'],count:2};
function account(state,amount='400'){
 const rows=[
  {id:'bill',type:'sales_invoice',data:{agentId:'owned',orderId:'a',lines:order.data.lines,amount:'1000',day:'2026-11-12',installments:[{id:'i',amount:'1000',due:'2026-12-12'}]}},
  {id:'cash',type:'sales_payment',data:{agentId:'owned',amount,state}},
  {id:'alloc',type:'sales_allocation',data:{agentId:'owned',creditId:'cash',invoiceId:'bill',installmentId:'i',amount}}
 ];
 return {agentId:'owned',...salesAccounts(rows,'owned','2026-12-05')};
}
const project=(state,amount,ship=shipment)=>representativeOrders([order],[account(state,amount)],[ship],'');
for(const state of ['pending','received','bounced','rejected']){
 const result=project(state,'1000');assert.equal(result.open.length,1);assert.equal(result.remaining,0);assert.equal(result.balance,1000n);
}
const partial=project('cleared','400'),row=partial.byId.get('a');
assert.equal(partial.balance,600n);assert.equal(row.percent,40);assert.equal(row.elapsed,23);assert.equal(row.term,30);
assert.equal(project('cleared','1000').history.length,1);
const incomplete=project('cleared','1000',{...shipment,state:'in_transit',transport:{receivedDeviceIds:['one','unrelated']}});
assert.equal(incomplete.remaining,1);assert.equal(incomplete.open.length,1);
assert.equal(representativeOrders([order],[],[shipment],'').open.length,1);
for(const state of ['cancelled','rejected'])assert.equal(representativeOrders([{...order,data:{...order.data,state}}],[],[],'').history.length,1);
const wait={...order,id:'b',data:{...order.data,invoiceId:'',state:'submitted',lines:[{productId:'q',quantity:1}]}};
assert.equal(representativeOrders([wait,order],[account('cleared')],[shipment],'').open[0].id,'a');
assert.equal(representativeOrders([wait,order],[account('cleared')],[shipment],'q').balance,0n);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function render(){let el;for(let i=0;i<3;i++){el=tree();effects.splice(0).forEach(f=>f());await sleep(0)}return el}
const click=label=>nodes(tree()).find(n=>n.type==='button'&&text(n).startsWith(label)).props.onClick();
const quote=(quantity,hash)=>({ok:true,json:async()=>({quoteHash:hash,lines:[{productId:'p',quantity,unitNet:'500',discountBps:0,net:String(quantity*500)}],discount:'0',amount:String(quantity*500),termDays:30,recipient:{address:'کرج'}})});
(async()=>{
for(const kind of ['representative','reseller']){
 slots=[];effects=[];pending=[];posted=null;
 catalog=data({agent:true},[{id:'owned',canOperate:true,data:{kind,name:'همکار فروش',active:true}}]);
 Object.assign(catalog,{orders:[order],accounts:[account('cleared')],deliveries:[shipment],pipeline:[{stage:'delivered',daysSinceRequest:10,orderId:'a',agentId:'owned'}]});
 await render();assert.ok(text(tree()).includes('SO-1'));assert.ok(text(tree()).includes('مانده پرداخت'));
 click('سوابق سفارش‌ها');assert.ok(!text(tree()).includes('SO-1'));
 click('ثبت درخواست خرید');await render();
 const submit=()=>formTree().find(n=>n.type==='button'&&n.props.type==='submit');
 const picker=()=>formTree().find(n=>n.type===leaves.RepresentativeCatalog);
 assert.ok(picker()?.props.products.some(x=>x.id==='p'),kind+' purchase catalog');
 picker().props.onItems([{productId:'p',quantity:1}]);await render();assert.ok(submit().props.disabled);
 await sleep(340);assert.equal(pending.length,1);assert.equal(pending[0].body.agentId,'owned');
 assert.deepEqual(picker().props.items,[{productId:'p',quantity:1}]);
 picker().props.onItems([{productId:'p',quantity:2}]);await render();await sleep(340);assert.equal(pending[1].body.items[0].quantity,2);
 pending[1].resolve(quote(2,'new'));await render();pending[0].resolve(quote(1,'old'));await render();
 assert.ok(!submit().props.disabled);assert.equal(text(submit()),'ارسال درخواست خرید');
 formTree().find(n=>n.props.fieldKey==='notes').props.onChange({target:{value:'یادداشت'}});await render();
 assert.ok(!submit().props.disabled);
 await formTree().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await render();
 assert.equal(posted.quoteHash,'new');assert.equal(posted.notes,'یادداشت');assert.equal(posted.mode,'order');assert.equal(posted.items[0].quantity,2);
 assert.ok(text(tree()).includes('SO-1'));
}
console.log('PASS representative and reseller purchase, quote races, fulfillment and financial settlement');
})().catch(e=>{console.error(e);process.exitCode=1});
