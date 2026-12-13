const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,postReply=null,calls=[];
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
function leaf(name){return leaves[name]||(leaves[name]=function TestLeaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='./material-attachments')return {MaterialAttachments:leaf('MaterialAttachments'),materialCodeId:code=>'material:'+code};if(n==='lucide-react')return new Proxy({},{get:(_,key)=>leaf(key)});if(n.includes('components/')||n.startsWith('./')&&/(warehouse-(hub|returns-panel|stock-panel)|personal-home|production-panel|material-flow)\.tsx$/.test(file))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(fs.existsSync(p+'.ts')?p+'.ts':p+'.tsx')},fetch:async (url,options={})=>{calls.push({url,...options});return options.method?postReply||reply:reply},crypto:webcrypto,Date,Intl,JSON,Map,Set,BigInt,console,window:{fetch:async (url,options={})=>{calls.push({url,...options});return options.method?postReply||reply:reply},dispatchEvent(){}},Event,localStorage:{getItem:()=>JSON.stringify(['sales','flow','inventory','batch','fulfillment','personnel']),setItem(){}}},{filename:file});return exports;}



const {MaterialFlow}=load('components/trace/material-flow.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);

const fixture={roles:['inventory','qc'],entities:[{id:'old',type:'material',data:{code:'11',name:'Wrong',unit:'عدد'}},{id:'new',type:'material',data:{code:'12',name:'Correct',unit:'عدد',fields:[{key:'right',label:'Correct criterion',type:'result'}]}},{id:'other-unit',type:'material',data:{code:'13',name:'Length',unit:'متر'}},{id:'lot',type:'receipt',data:{materialId:'old',state:'pending_qc',quantity:3000,accepted:0,rejected:0,fields:[{key:'wrong',label:'Wrong criterion',type:'result'}],day:'2026-11-06',canInspect:true,resolvedQcOwner:'qc'}}],rows:[{id:'lot',kind:'batch',data:{code:'11-14050815-001',part:'Wrong',unit:'عدد'}}],warehouses:[],warehouseIds:['raw','quarantine'],balances:[],slots:[],boms:[],lowStock:[],purchaseOrders:[]};
const receipt=fixture.entities.find(e=>e.type==='receipt');
function tree(initialTab='receipts'){cursor=0;return MaterialFlow({initialTab,embedded:true,demo:false,onSaved(){},onOpen(){}})}
const button=(t,title)=>nodes(t).find(n=>n.type==='button'&&text(n)===title);
(async()=>{
reply={ok:true,json:async()=>fixture};tree();effects.splice(0).forEach(f=>f());await new Promise(r=>setImmediate(r));fixture.roles=['inventory'];receipt.revision=1;let t=tree();
assert.ok(button(t,'ویرایش رسید'));assert.ok(!button(t,'اصلاح کالای اشتباه توسط کنترل کیفیت'));assert.ok(!button(t,'کنترل ورودی'));
button(t,'ویرایش رسید').props.onClick();t=tree();assert.ok(nodes(t).some(n=>n.props.label==='کالای رسید'));assert.ok(nodes(t).some(n=>n.props.label==='دلیل و شرح اصلاح رسید'));assert.ok(!text(t).includes('مقدار درج‌شده در فاکتور'));
postReply={ok:true,json:async()=>({saved:true,receiptId:'lot',receiptEdited:true})};await nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});t=tree();assert.ok(text(t).includes('رسید اصلاح شد'));assert.ok(!calls.some(c=>c.body&&JSON.parse(c.body).mode==='start_incoming_qc'),'Warehouse edit never begins quality work');
receipt.data.qcStartedAt='now';t=tree();assert.ok(!button(t,'ویرایش رسید'));assert.ok(button(t,'درخواست اصلاح رسید'));button(t,'درخواست اصلاح رسید').props.onClick();t=tree();assert.ok(nodes(t).some(n=>n.props.label==='شرح درخواست اصلاح'));nodes(t).find(n=>n.type===leaves.Dialog&&n.props.open).props.onOpenChange(false);
fixture.roles=['qc'];t=tree();assert.ok(!button(t,'ویرایش رسید'));assert.ok(!button(t,'درخواست اصلاح رسید'));assert.ok(button(t,'کنترل ورودی'));assert.ok(button(t,'اصلاح کالای اشتباه توسط کنترل کیفیت'));postReply={ok:true,json:async()=>({saved:true,receiptId:'lot',revision:2})};button(t,'کنترل ورودی').props.onClick();for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));t=tree();assert.ok(text(t).includes('Wrong criterion'));assert.ok(calls.some(c=>c.body&&JSON.parse(c.body).mode==='start_incoming_qc'));nodes(t).find(n=>n.type===leaves.Dialog&&n.props.open).props.onOpenChange(false);
for(const roles of [[],['engineering'],['procurement'],['production'],['sales'],['logistics']]){fixture.roles=roles;t=tree();assert.ok(!button(t,'ویرایش رسید'));assert.ok(!button(t,'درخواست اصلاح رسید'));assert.ok(!button(t,'کنترل ورودی'));assert.ok(!button(t,'اصلاح کالای اشتباه توسط کنترل کیفیت'));}
// The passport shortcut must retain the parent editor and prepared attachments.
slots=[];effects=[];calls=[];fixture.roles=['inventory'];
fixture.entities=[{id:'material:88',type:'material',revision:1,data:{code:'88',name:'Passport item',unit:'عدد',defaultLocations:{'warehouse:main':'A-1-1-1'}}}];
fixture.warehouses=[{id:'warehouse:main',canReceive:true,data:{name:'Central store',active:true,locations:['A-1-1-1','A-1-1-2']}}];
fixture.openingLabelsOpen=false;
tree('materials');effects.splice(0).forEach(run=>run());await new Promise(r=>setImmediate(r));t=tree('materials');
nodes(t).find(n=>String(n.props.label||'').startsWith('جست‌وجوی کالا')).props.onChange('88');
t=tree('materials');button(t,'ویرایش و تکمیل اطلاعات').props.onClick();t=tree('materials');
const attachments=tree=>nodes(tree).find(n=>n.type===leaves.MaterialAttachments);
assert.equal(attachments(t).props.actions,false);
fixture.openingLabelsOpen=true;fixture.warehouses[0].canReceive=false;t=tree('materials');
assert.equal(attachments(t).props.actions,false);
fixture.warehouses[0].canReceive=true;t=tree('materials');
nodes(t).find(n=>n.props.label==='نام کالا'&&n.props.value==='Passport item').props.onChange('Unsaved passport name');
t=tree('materials');
const originalAttachmentRef=attachments(t).props.ref;
const shortcut=attachments(t).props.actions;
assert.equal(text(shortcut),'لیبل‌گذاری اولیه');
shortcut.props.onClick();t=tree('materials');
assert.equal(nodes(t).find(n=>n.type===leaves.OpeningLabelSetup).props.material.id,'material:88');
assert.equal(attachments(t).props.ref,originalAttachmentRef);
const locationFields=nodes(t).find(n=>n.type.name==='MaterialLocationFields');
locationFields.props.onChange({warehouseId:'warehouse:main',location:'A-1-1-2',locationNote:'New shelf'});
t=tree('materials');
postReply={ok:true,json:async()=>({saved:true,materialId:'material:88',revision:2})};
fixture.entities[0].revision=2;
fixture.entities[0].data.defaultLocations['warehouse:main']='A-1-1-2';
await nodes(t).find(n=>n.type==='form'&&n.props.onSubmit.name==='savePassportLocation').props.onSubmit({preventDefault(){}});
assert.ok(calls.some(c=>c.body&&JSON.parse(c.body).mode==='material_location'&&JSON.parse(c.body).location==='A-1-1-2'));
t=tree('materials');
assert.equal(nodes(t).find(n=>n.type===leaves.OpeningLabelSetup).props.locationRevision,2);
assert.equal(attachments(t).props.ref,originalAttachmentRef);
assert.ok(nodes(t).some(n=>n.props.label==='نام کالا'&&n.props.value==='Unsaved passport name'));
const openDialogs=nodes(t).filter(n=>n.type===leaves.Dialog&&n.props.open);
assert.equal(openDialogs.length,2);
openDialogs[1].props.onOpenChange(false);
t=tree('materials');assert.equal(nodes(t).filter(n=>n.type===leaves.Dialog&&n.props.open).length,1);
postReply={ok:true,json:async()=>({saved:true,materialId:'material:88',revision:3})};
await nodes(t).find(n=>n.type==='form'&&n.props.onSubmit.name==='submit').props.onSubmit({preventDefault(){}});
assert.ok(calls.some(c=>c.body&&JSON.parse(c.body).mode==='material'&&JSON.parse(c.body).revision===2&&JSON.parse(c.body).name==='Unsaved passport name'));
console.log('PASS passport label shortcut: feature and warehouse gates, same material, default location, preserved attachments editor and unsaved draft.');
console.log('PASS receipt role UI: warehouse edit/request only, QC identification/inspection only, no cross-role buttons for technical, supply, production, sales, logistics or personal profiles; QC start lock and no auto-QC from warehouse edit.');
})().catch(e=>{console.error(e);process.exitCode=1});
