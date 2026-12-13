const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n.startsWith('@/')?load(n.slice(2)+'.ts'):require(n)},{filename:file});return exports;}
const {WarehouseReceiptPolicyFields,ReceiptWarehouseFields}=load('components/trace/warehouse-receipt-fields.tsx');
const policy=load('lib/warehouse-receipt-policy.ts');
for(const key of Object.keys(policy.stockCategories)){
 assert.ok(policy.acceptsStock({},key));
 assert.ok(policy.acceptsStock({stockCategories:[key]},key));
 assert.equal(policy.acceptsStock({stockCategories:[]},key),false);
}
assert.equal(policy.materialCategory({kind:'semi_finished',stockCategory:'part'}),'semi_finished');
for(const key of policy.materialCategories)assert.equal(policy.materialCategory({kind:'raw',stockCategory:key}),key);
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const select=(tree,label)=>nodes(tree).find(n=>n.type==='label'&&text(n).startsWith(label))?.props.children;
let patch;
const mixed=WarehouseReceiptPolicyFields({draft:{warehouseType:'storage',stockCategories:['part']},warehouses:[],onChange:v=>patch=v});
const choices=nodes(nodes(mixed).find(n=>n.type==='fieldset')).filter(n=>n.type==='input');
assert.equal(choices.length,6);
assert.equal(choices[1].props.checked,true);
choices[3].props.onChange({target:{checked:true}});
assert.deepEqual([...patch.stockCategories],['part','finished']);
assert.match(text(WarehouseReceiptPolicyFields({draft:{warehouseId:'old'},warehouses:[],onChange(){}})),/هنوز تنظیم نشده/);
let t=WarehouseReceiptPolicyFields({draft:{warehouseType:'production_line',directReceiptEnabled:true},warehouses:[],onChange:v=>patch=v});
assert.equal(nodes(t).find(n=>n.type==='input').props.disabled,true);assert.equal(nodes(t).find(n=>n.type==='input').props.checked,false);assert.ok(text(t).includes('ورود مستقیم خرید مجاز نیست'));
nodes(t).find(n=>n.type==='select').props.onChange({target:{value:'other'}});assert.equal(patch.directReceiptEnabled,false);
const parent={id:'main',canReceive:true,data:{name:'مواد اولیه',active:true},receiptQuarantine:{id:'q',name:'قرنطینه مواد'},receiptQcMembers:[{id:'qc-a',name:'کارشناس کیفیت'}]},line={id:'line',canReceive:false,data:{name:'خط تولید',active:true}},inactive={...parent,id:'inactive',data:{name:'غیرفعال',active:false}};
t=WarehouseReceiptPolicyFields({draft:{warehouseId:'main',warehouseType:'storage',directReceiptEnabled:true},warehouses:[{id:'q',data:{name:'قرنطینه مواد',active:true,parentId:'main',warehouseType:'quarantine'}},{id:'foreign-q',data:{name:'قرنطینه دیگر',active:true,parentId:'other',warehouseType:'quarantine'}}],onChange:v=>patch=v});
const qs=nodes(t).filter(n=>n.type==='select')[1];assert.deepEqual(nodes(qs).filter(n=>n.type==='option').map(n=>n.props.value),['','q']);assert.ok(text(qs).includes('ساخت خودکار'));
let chosen='';t=ReceiptWarehouseFields({warehouses:[parent,line,inactive],value:'main',onChange:v=>chosen=v,onQcChange(){}});
assert.deepEqual(nodes(t).filter(n=>n.type==='option').map(n=>n.props.value),['','main']);assert.ok(text(t).includes('محل ورود خودکار: قرنطینه مواد'));assert.ok(text(t).includes('ارجاع خودکار کنترل کیفیت به کارشناس کیفیت'));
nodes(t).find(n=>n.type==='select').props.onChange({target:{value:'main'}});assert.equal(chosen,'main');
t=ReceiptWarehouseFields({warehouses:[{...parent,receiptQcMembers:[]}],value:'main',onChange(){},onQcChange(){}});assert.ok(text(t).includes('تا تعیین مسئول و انجام کنترل کیفیت در قرنطینه می‌ماند'));
t=ReceiptWarehouseFields({warehouses:[{...parent,receiptQcMembers:[{id:'a',name:'الف'},{id:'b',name:'ب'}]}],value:'main',onChange(){},onQcChange:v=>chosen=v});const qcChoices=nodes(t).filter(n=>n.type==='input'&&n.props.type==='checkbox');assert.equal(qcChoices.length,2);assert.ok(qcChoices.every(n=>!n.props.checked),'Empty selection sends to all eligible reviewers');qcChoices[1].props.onChange({target:{checked:true}});assert.deepEqual(Array.from(chosen),['b']);
t=ReceiptWarehouseFields({warehouses:[line],value:'',onChange(){},onQcChange(){}});assert.ok(nodes(t).some(n=>n.props.role==='alert'));assert.ok(text(t).includes('مدیر باید قانون دریافت'));
console.log('PASS receiving UI: explicit warehouse type and opt-in, line disabled, own-child/automatic quarantine, authorized destinations only, automatic/explicit/pending QC and missing-configuration guidance.');
{
 const {OfficeWarehouseFields}=load('components/trace/warehouse-receipt-fields.tsx');
 const draft={warehouseId:'office'},warehouses=[{id:'office',data:{active:true,name:'Office'}},{id:'main',data:{active:true,name:'Parand'}},{id:'parts',data:{active:true,name:'Parts',stockCategories:['part']}},{id:'off',data:{active:false,name:'Off'}}];
 const draw=()=>nodes(OfficeWarehouseFields({draft,warehouses,onChange:p=>Object.assign(draft,p)}));
 const check=()=>draw().find(n=>n.type==='input'),source=()=>draw().find(n=>n.type==='select');
 assert.equal(source(),undefined);
 check().props.onChange({target:{checked:true}});
 assert.ok(!source().props.required);assert.equal(draft.directOffice,true);assert.ok(draft.stockCategories.includes("finished"));
 assert.deepEqual(nodes(source()).filter(n=>n.type==='option').map(n=>n.props.value),['','main']);
 source().props.onChange({target:{value:'main'}});assert.equal(draft.officeSourceId,'main');
 check().props.onChange({target:{checked:false}});assert.equal(source(),undefined);assert.equal(draft.officeSourceId,'');
 draft.directReceiptEnabled=true;draft.stockCategories=['raw'];
 check().props.onChange({target:{checked:true}});
 assert.equal(draft.postalSales,true);assert.equal(draft.directReceiptEnabled,true);
 assert.ok(draft.stockCategories.includes('finished'));assert.equal(source(),undefined);
 check().props.onChange({target:{checked:false}});draft.directReceiptEnabled=false;
 warehouses[0].data.officeSourceId='main';draft.officeSourceId='main';
 assert.equal(check().props.checked,true);assert.equal(check().props.disabled,true);assert.equal(source().props.value,'main');assert.equal(source().props.disabled,true);
 console.log('PASS direct sales warehouse visibility, supplier filtering, cancellation and existing bindings');
}
