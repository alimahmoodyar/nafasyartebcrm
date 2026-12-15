const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,posted,navigation,representativeAccounts=[];
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect:fn=>effects.push(fn)};
async function sandboxFetch(url,options){
 if(url==='/api/sales/accounts')return {ok:true,json:async()=>({accounts:representativeAccounts})};
 if(options?.method==='POST')posted=JSON.parse(options.body);
 return reply;
}
function leaf(key){return leaves[key]||(leaves[key]=function Leaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react'||n.includes('components/')||n.startsWith('./')&&file.endsWith('sales-panel.tsx'))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'))},fetch:sandboxFetch,window:{dispatchEvent(){},fetch:sandboxFetch},Event,crypto:globalThis.crypto,Date,Intl,JSON,Map,Set,BigInt,console},{filename:file});return exports;}
const {SalesPanel}=load('components/trace/sales-panel.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
function tree(){cursor=0;return SalesPanel({demo:false,onNavigate(...args){navigation=args}})}
const formTree=()=>nodes(nodes(tree()).find(n=>n.type===leaves.Dialog));
function nav(){return nodes(tree()).find(n=>n.type===leaves.SubprogramNavigation)}
function data(roles,agents){return{today:'2026-10-12',meName:'Sales',roles,agents,products:[{id:'p',name:'Soshia'}],accounts:[],pipeline:[],tasks:[],orders:[],deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[]}}
async function mount(d){slots=[];effects=[];reply={ok:true,json:async()=>d};tree();effects.splice(0).forEach(f=>f());await new Promise(r=>setImmediate(r));tree();effects=[]}
(async()=>{
 const assigned={id:'owned',canOperate:true,data:{name:'نماینده آزمایش',kind:'representative',province:'',city:''}},consumer={id:'consumer',canOperate:true,data:{name:'خریدار نهایی',kind:'end_customer',province:'',city:''}},branch={id:'branch',canOperate:true,data:{name:'شعبه آزمایش',kind:'branch',province:'',city:''}};
 const d=data({staff:true,manager:false,finance:false,agent:false},[assigned,consumer,branch]);d.products=[{id:'p',name:'کالای اول'},{id:'p2',name:'کالای دوم'},{id:'missing',name:'کالای بدون الگو'}];d.templates=[{id:'rule-p',type:'sales_template',created:'now',data:{kind:'representative',version:1,productPrices:[{productId:'p',unitPrice:'1000'}],cashBps:5000,minCashBps:3000,days:30,maxDays:90}},{id:'rule-p2',type:'sales_template',created:'now',data:{kind:'representative',version:2,productPrices:[{productId:'p2',unitPrice:'2000'}],cashBps:8000,minCashBps:6000,days:7,maxDays:14}},{id:'consumer-p',type:'sales_template',created:'now',data:{kind:'end_customer',version:1,productPrices:[{productId:'p',unitPrice:'1000'}],cashBps:10000,minCashBps:10000,days:0,maxDays:0}}];
 await mount(d);nav().props.onChange('new_order');let rendered=nodes(tree()),form=formTree().find(n=>n.type==='form');assert.ok(text(form).includes('ابتدا خریدار'));assert.ok(!rendered.some(n=>n.props.fieldKey==='contactName'),'Main order form has no caller-name input');assert.ok(!text(form).includes('نام شخص تماس‌گیرنده'));assert.ok(!rendered.some(n=>n.props.fieldKey==='cashBps'),'No buyer-only defaults before product');
 const productSelect=index=>nodes(tree()).filter(n=>n.props.products?.some(p=>p.id==='p'))[index],input=key=>nodes(tree()).find(n=>n.props.fieldKey===key),click=label=>nodes(tree()).find(n=>n.type==='button'&&text(n)===label).props.onClick();
 productSelect(0).props.onChange('p');rendered=nodes(tree());assert.equal(input('cashBps').props.value,50);assert.equal(input('cashBps').props.min,0);assert.equal(input('days').props.max,366);assert.ok(text(rendered).includes('نماینده آزمایش'));assert.ok(text(rendered).includes('کالای اول'));assert.ok(rendered.indexOf(productSelect(0))<rendered.findIndex(n=>n.props['aria-label']==='شرایط پرداخت سفارش'),'Products appear before conditions');
 input('cashBps').props.onChange({target:{value:'40'}});input('quantity').props.onChange({target:{value:'3'}});assert.equal(input('cashBps').props.value,40,'Quantity-only edits retain negotiated terms');productSelect(0).props.onChange('p2');assert.equal(input('cashBps').props.value,80);assert.equal(input('days').props.value,7);assert.equal(input('days').props.max,366);
 input('cashBps').props.onChange({target:{value:'70'}});click('افزودن کالا');assert.ok(!input('cashBps'));productSelect(1).props.onChange('p');rendered=nodes(tree());assert.ok(text(rendered).includes('پیش‌فاکتورهای جدا'));assert.ok(!input('cashBps'));assert.equal(rendered.find(n=>n.type==='button'&&text(n)==='محاسبه و نمایش پیش‌فاکتور').props.disabled,true);
 click('حذف ردیف');assert.equal(input('cashBps').props.value,50,'Removing a product resets common negotiated terms');productSelect(0).props.onChange('missing');assert.ok(text(nodes(tree())).includes('کالای بدون الگو'));assert.ok(!input('cashBps'),'Unconfigured product borrows no other product policy');assert.equal(nodes(tree()).find(n=>n.type==='button'&&text(n)==='محاسبه و نمایش پیش‌فاکتور').props.disabled,false,'A wholly uncovered basket may use an existing approved legacy price');click('افزودن کالا');productSelect(1).props.onChange('p');assert.equal(nodes(tree()).find(n=>n.type==='button'&&text(n)==='محاسبه و نمایش پیش‌فاکتور').props.disabled,true,'Partial policy coverage blocks quote');click('حذف ردیف');
 productSelect(0).props.onChange('p');const buyer=nodes(formTree().find(n=>n.type==='form')).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value==='owned'));buyer.props.onChange({target:{value:'consumer'}});assert.equal(input('cashBps').props.value,100,'Buyer change picks its exact category policy');assert.equal(input('days').props.max,366);buyer.props.onChange({target:{value:''}});assert.ok(!input('cashBps'),'No representative assumption without buyer');buyer.props.onChange({target:{value:'branch'}});assert.ok(!input('cashBps'),'Branch consignment offers no sales payment negotiation');assert.ok(text(nodes(tree())).includes('امانی'));
 // Branches retain legacy consignment but get visible partial/mixed policy errors.
 assert.equal(nodes(tree()).find(n=>n.type==='button'&&text(n)==='محاسبه و نمایش پیش‌فاکتور').props.disabled,false,'Legacy branch price is permitted without a payment template');d.templates.push({...d.templates[0],id:'branch-p',data:{...d.templates[0].data,kind:'branch'}});click('افزودن کالا');productSelect(1).props.onChange('missing');assert.ok(text(nodes(tree())).includes('کالای بدون الگو'));assert.equal(nodes(tree()).find(n=>n.type==='button'&&text(n)==='محاسبه و نمایش پیش‌فاکتور').props.disabled,true,'Branch partial coverage explains the disabled quote');d.templates.push({...d.templates[1],id:'branch-p2',data:{...d.templates[1].data,kind:'branch'}});productSelect(1).props.onChange('p2');assert.ok(text(nodes(tree())).includes('پیش‌فاکتورهای جدا'),'Branch incompatible policy is explained');assert.ok(!input('cashBps'));click('حذف ردیف');
 // A compatible basket with distinct line discounts must not advertise the max as its total rate.
 buyer.props.onChange({target:{value:'owned'}});d.templates[1].data.cashBps=5000;d.templates[1].data.minCashBps=3000;d.templates[1].data.days=30;d.templates[1].data.maxDays=90;await mount(d);nav().props.onChange('new_order');productSelect(0).props.onChange('p');click('افزودن کالا');productSelect(1).props.onChange('p2');
 const quote={day:'2026-10-12',lines:[{productId:'p',name:'کالای اول',quantity:1,unitNet:'850',net:'850',discountBps:1500},{productId:'p2',name:'کالای دوم',quantity:1,unitNet:'1800',net:'1800',discountBps:1000}],amount:'2650',discount:'350',discountBps:1500,termDays:30,recipient:{address:'Actual address'}};reply={ok:true,json:async()=>quote};await formTree().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});rendered=nodes(tree());const summary=rendered.find(n=>n.type==='div'&&n.props.className==='sales-order-terms wide');assert.ok(summary);assert.ok(text(summary).includes('۱۵٪'));assert.ok(text(summary).includes('۱۰٪'));assert.ok(!text(summary).includes('(۱۵٪)'),'Different line rates are not presented as a common basket rate');quote.lines[1].discountBps=1500;assert.ok(text(nodes(tree()).find(n=>n.type==='div'&&n.props.className==='sales-order-terms wide')).includes('(۱۵٪)'),'A genuinely common rate can be displayed once');
 d.roles.homeSales=true;
 await mount(d);
 nav().props.onChange('finance');
 const financeMenu=nodes(tree()).filter(n=>n.type===leaves.SubprogramNavigation).find(n=>n.props.items.some(([id])=>id==='new_payment'));
 financeMenu.props.onChange('new_payment');
 const pendingPhoto=formTree().find(n=>n.type===leaves.ReceiptAttachment);
 assert.ok(pendingPhoto,'Bank payment includes the receipt editor');
 pendingPhoto.props.onEditingChange(true);
 assert.equal(formTree().find(n=>n.type==='button'&&n.props.type==='submit').props.disabled,true);
 nav().props.onChange('profiles');
 const directory=nodes(tree()).find(n=>n.type===leaves.SalesBuyerDirectory);
 const register=nodes(directory.props.createAction).find(n=>n.type==='button'&&text(n)==='ثبت خریدار جدید');
 register.props.onClick();
 const buyerForm=formTree().find(n=>n.type==='form');
 for(const key of ['name','contact','nationalId','mobile','address'])assert.ok(nodes(buyerForm).some(n=>n.props.fieldKey===key),key);
 const kindSelector=nodes(buyerForm).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value==='referrer'));
 assert.deepEqual(nodes(kindSelector).filter(n=>n.type==='option'&&n.props.value).map(n=>n.props.value).sort(),['branch','end_customer','referrer','representative','reseller']);
 assert.ok(nodes(buyerForm).some(n=>n.props.formNoValidate&&n.props.value==='draft'));
 const submit=nodes(buyerForm).find(n=>n.type==='button'&&text(n)==='ارسال به مدیر فروش');
 assert.equal(submit.props.type,'submit');
 assert.equal(submit.props.disabled,false,'An open receipt edit never disables buyer submission');
 const missing={labels:[{childNodes:[{nodeType:3,textContent:'نوع شخصیت نمایندگی'},{nodeType:1,nodeName:'SELECT',textContent:'لیست گزینه‌ها'}]}]};
 buyerForm.props.onInvalid({target:missing,currentTarget:{querySelector:()=>missing}});
 assert.equal(text(formTree().find(n=>n.props.role==='alert')),'برای ارسال، «نوع شخصیت نمایندگی» را کامل کنید.');
 kindSelector.props.onChange({target:{value:'representative'}});
 nodes(buyerForm).find(n=>n.type===leaves.RepresentativePartyFields).props.onChange('person','0018834568');
 for(const [key,value] of Object.entries({name:'Synthetic representative',contact:'Synthetic person',nationalId:'0018834568',mobile:'09121110048'}))input(key).props.onChange({target:{value}});
 await formTree().find(n=>n.type==='form').props.onSubmit({preventDefault(){},nativeEvent:{submitter:{}}});
 assert.equal(posted.mode,'rep_application_create');
 assert.equal(posted.submitForReview,true);
 assert.ok(text(tree()).includes('پرونده برای بررسی به مدیر فروش ارسال شد.'));
 register.props.onClick();
 const draftForm=formTree().find(n=>n.type==='form');
 nodes(draftForm).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value==='referrer')).props.onChange({target:{value:'representative'}});
 input('name').props.onChange({target:{value:'Synthetic draft'}});
 await formTree().find(n=>n.type==='form').props.onSubmit({preventDefault(){},nativeEvent:{submitter:{value:'draft'}}});
 assert.equal(posted.submitForReview,false);
 assert.ok(posted.id);
 assert.deepEqual(navigation,['sales','sales-view:profiles:'+posted.id],'Saving an incomplete draft opens that exact dossier');
 const desk=data({manager:true,staff:true},[]);
 desk.applications=[{id:'review-id',data:{name:'New buyer',profileEnrollment:{state:'pending'}}}];
 await mount(desk);
 cursor=0;
 const opened=SalesPanel({demo:false,targetId:'sales-view:profiles:review-id',onNavigate:(...args)=>{navigation=args}});
 assert.equal(opened.type,leaves.SalesEnrollmentReview);
 assert.equal(opened.props.initialId,'review-id');
 opened.props.onBack();
 assert.deepEqual(navigation,['tasks']);
 const agency={...assigned,data:{...assigned.data,active:true,mobile:'09000000001'}};
 representativeAccounts=[{id:'rep-account',agentId:agency.id,name:'مسئول آزمایشی',status:'active',username:'0000000001',automaticAccount:true,mustChangePassword:true}];
 const managerData=data({manager:true,staff:true,homeSales:true},[agency]);
 await mount(managerData);
 const directTree=()=>{cursor=0;return SalesPanel({demo:false,targetId:'sales-view:profiles:'+agency.id,onNavigate(){}})};
 directTree();
 effects.splice(0).forEach(effect=>effect());
 const directDirectory=nodes(directTree()).find(n=>n.type===leaves.SalesBuyerDirectory);
 assert.equal(directDirectory.props.showIdentity,true,'Home sales can open the shared buyer identity card');
 const agencyProfile=directDirectory.props.renderDossier(agency);
 assert.equal(agencyProfile.type,leaves.HomeSalesPartner);
 const initialLoginButton=nodes(agencyProfile.props.sections.identity).find(n=>n.type==='button'&&text(n)==='اطلاعات ورود اولیه');
 assert.ok(initialLoginButton);
 initialLoginButton.props.onClick();
 const openedCredentials=nodes(directTree()).find(n=>n.type===leaves.RepresentativeCredentials);
 assert.ok(openedCredentials,'The direct agency profile must render credentials after clicking');
 assert.equal(openedCredentials.props.credentials.username,'0000000001');
 openedCredentials.props.onClose();
 assert.ok(!nodes(directTree()).some(n=>n.type===leaves.RepresentativeCredentials));
 console.log('PASS: expert registration opens the complete buyer form directly with five types and both submission options.');
 console.log('PASS main sales product terms: products before conditions, buyer/category and exact product policy, missing/incompatible states, clear negotiation on basket/buyer edits, quantity preservation, branch consignment, per-line discount summary.');
})().catch(e=>{console.error(e);process.exit(1)});
