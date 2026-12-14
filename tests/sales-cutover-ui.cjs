const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,requests=[];
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect:fn=>effects.push(fn)};
function leaf(key){return leaves[key]||(leaves[key]=function Leaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react'||n.includes('components/')||n.startsWith('./')&&file.endsWith('sales-cutover.tsx'))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'))},fetch:async(url,options={})=>{requests.push({url,method:options.method||'GET'});return reply},crypto:globalThis.crypto,Date,Intl,JSON,Map,Set,BigInt,console},{filename:file});return exports;}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const {SalesCutover}=load('components/trace/sales-cutover.tsx');
const data={today:'2026-12-12',products:[{id:'p',model:'SA5',name:'Soshya'}],agents:[{id:'a',data:{name:'A',kind:'representative'}}],roles:{staff:true}};
let submitted;
const render=()=>{
 cursor=0;
 const wrapper=SalesCutover({data,focus:'a',run:async b=>{submitted=b}});
 const inner=nodes(wrapper).find(n=>n.type.name==='Entry');
 return nodes(inner.type(inner.props));
};
data.agents[0].data.kind='branch';
assert.ok(text(render()).includes('تضامین نزد شرکت'));
data.agents[0].data.kind='representative';slots=[];
const click=label=>render().find(n=>n.type==='button'&&text(n)===label).props.onClick();
const change=(key,value)=>{if(key==='محصول و مدل'){const select=render().find(n=>n.props.title===key&&n.props.products?.some(p=>p.id===value));assert.ok(select,key);return select.props.onChange(value)}const label=render().find(n=>n.type==='label'&&text(n).startsWith(key));assert.ok(label,key);nodes(label).find(n=>['input','select','textarea'].includes(n.type)).props.onChange({target:{value}})};
const fields=render().filter(n=>n.type==='label').map(text).join(' ');
assert.doesNotMatch(fields,/شماره سفارش|شماره فاکتور|تخفیف|ماه خرید|برگشتی|بانک صادرکننده/);
change('محصول و مدل','p');change('تعداد تحویل‌نشده','۴');change('قیمت نهایی','۵۰۰');change('مهلت از ارسال','۶۰');
change('مانده (ریال)','۵٬۰۰۰');
click('افزودن چک');change('شماره چک','۰۰۱۲');change('مبلغ چک','۱۲۰۰');
assert.ok(text(render()).includes('۳٬۸۰۰'));
click('افزودن چک');assert.equal(render().filter(x=>x.type==='button'&&text(x)==='حذف چک').length,2);
render().find(x=>x.props['aria-label']==='حذف چک 2').props.onClick();
change('مدل، تعداد خالص','SA5\t85\t25000');
click('افزودن ردیف‌ها');click('ذخیره پیش‌نویس');
assert.equal(submitted.balances[0].checks[0].reference,"0012");assert.equal(submitted.orders[0].quantity,4);assert.equal(submitted.balances[0].amount,'5000');assert.equal(submitted.purchases[0].quantity,85);
data.cutovers=[{revision:2,data:{...submitted,state:'buyer'}}];data.roles={agent:true};slots=[];
click('تأیید و ارسال به مالی');assert.equal(submitted.decision,'agree');
data.cutovers[0].data.state='finance';data.roles={finance:true};slots=[];
assert.ok(render().find(n=>n.type==='button'&&text(n)==='تأیید مانده و انتقال سوابق').props.disabled);
assert.ok(!render().some(n=>n.props?.type==='checkbox'));
change('مانده در سیستم قبلی','۵۰۰۰');
click('تأیید مانده و انتقال سوابق');assert.equal(submitted.decision,'approve');
console.log('PASS simplified sales entry, Excel, review and finance gate');

const {BuyerFinancialProfile}=load('components/trace/sales-cutover.tsx');
const profile=text(BuyerFinancialProfile({today:data.today,productName:()=>'SA5',record:{state:'approved',start:'2026-03-21',asOf:data.today,verifiedNet:'4800',purchases:[{amount:'25000'}]},account:{balance:'5800',invoices:[{data:{day:data.today,openingId:'old',amount:'5000'}},{data:{day:data.today,amount:'1000'}}],returns:[],payments:[]},orders:[{data:{state:'approved',invoiceOnDispatch:true,invoicedQuantity:2,lines:[{quantity:4,unitPrice:'500'}]}}]}));
assert.ok(profile.includes('۲۶٬۰۰۰ ریال')&&profile.includes('۵٬۸۰۰ ریال')&&profile.includes('۲ دستگاه')&&profile.includes('۱٬۰۰۰ ریال'),profile);
