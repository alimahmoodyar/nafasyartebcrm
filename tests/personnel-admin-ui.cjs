const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{webcrypto}=require('node:crypto');
const listeners=new Map();let confirmDecision=true;const win={confirm:()=>confirmDecision,addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k),dispatchEvent:e=>listeners.get(e.type)?.(e),location:{origin:'https://test.local'}};
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,postReply=null,calls=[];
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
win.fetch=async (url,options={})=>{calls.push({url,...options});return options.method?postReply||reply:reply};
function leaf(name){return leaves[name]||(leaves[name]=function TestLeaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react')return new Proxy({},{get:(_,key)=>leaf(key)});if(n==='./personnel-family-state')return load('lib/personnel-family-state.ts');if(n.startsWith('./')||n.includes('components/')||n.startsWith('./')&&/(warehouse-(hub|returns-panel|stock-panel)|personal-home|production-panel|material-flow)\.tsx$/.test(file))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(fs.existsSync(p+'.ts')?p+'.ts':p+'.tsx')},fetch:win.fetch,crypto:webcrypto,URL,URLSearchParams,Date,Intl,JSON,Map,Set,BigInt,console,window:win,Event,CustomEvent,AbortController,localStorage:{getItem:()=>JSON.stringify(['sales','flow','inventory','batch','fulfillment','personnel']),setItem(){}}},{filename:file});return exports;}







const {PersonnelAdminPanel}=load('components/trace/personnel-admin-panel.tsx');
const {PersonnelBankFields}=load('components/trace/personnel-bank-fields.tsx');
const {PersonnelManagerPanel}=load('components/trace/personnel-manager-panel.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const fixture={roles:['hr'],members:[{id:'alice',name:'علی'},{id:'manager',name:'مدیر'}],records:[{id:'employee',type:'hr_employee',revision:1,created:'2026-11-16T07:00:00Z',data:{memberId:'alice',name:'علی',code:'P1',state:'active',unit:'اداری',title:'کارشناس',employment:'ساعتی',managerId:'manager',start:'2026-01-01'}},{id:'contract',type:'hr_contract',revision:1,data:{memberId:'alice',title:'قرارداد',contractKind:'fixed',start:'2026-01-01',end:'2026-12-01',state:'draft'}}],contractAlerts:[{id:'contract',memberId:'alice',name:'علی',end:'2026-12-01',days:15}],contacts:[]};
const navigation=[];function tree(props={onNavigate:section=>navigation.push(section)}){cursor=0;return PersonnelAdminPanel(props)}function flush(){const f=effects;effects=[];for(const fn of f)fn()}const idle=()=>new Promise(r=>setImmediate(r));
function button(t,name){const b=nodes(t).find(n=>n.type==='button'&&text(n).includes(name));assert.ok(b,'Button '+name);return b}
(async()=>{
 const rosterLayout=tree=>{
  const sidebar=nodes(tree).find(node=>node.type==='aside');
  const order=nodes(sidebar);
  const create=order.filter(node=>node.type==='button'&&text(node).includes('تشکیل پروندهٔ پرسنلی جدید'));
  assert.equal(create.length,1);
  assert.match(create[0].props.className,/\bprimary\b/);
  assert.ok(order.indexOf(create[0])<order.findIndex(node=>node.type==='input'));
  assert.ok(order.indexOf(create[0])<order.findIndex(node=>node.props.className==='hr-people'));
 };
 reply={ok:true,json:async()=>fixture};tree();flush();await idle();let home=tree();assert.equal(nodes(home).filter(n=>n.type==='button'&&text(n)==='کارتابل').length,1);button(home,'کارتابل').props.onClick();assert.deepEqual(navigation,['tasks']);assert.equal(calls.filter(c=>c.method==='POST').length,0,'Opening the existing cartable does not create or change personnel data');assert.ok(!text(tree({})).includes('کارتابل'),'No dead navigation button outside the application router');
 reply={ok:true,json:async()=>fixture};let t=tree();flush();await idle();t=tree();assert.match(text(t),/مسئول اداری/);button(t,'علی').props.onClick();t=tree();assert.match(text(t),/تکمیل حقوق پایه و ثبت نهایی/);assert.ok(!text(t).includes('بارگذاری قرارداد امضاشده'));assert.ok(!text(t).includes('تغییر دسترسی'));
 const upload=nodes(t).find(n=>n.props.multiple&&n.props.subject==='کارت ملی'&&!n.props.required);assert.ok(upload,'shared camera/crop and multiple upload without blocking base approval');assert.ok(!text(t).includes('P1'));assert.ok(!nodes(t).some(n=>n.type==='option'&&['identity','employment'].includes(n.props.value)));assert.ok(nodes(t).some(n=>n.props.reviewOnly===true));assert.match(text(t),/پرونده ناقص/);
 button(t,'تکمیل / ویرایش').props.onClick();t=tree();const bankForm=()=>PersonnelBankFields(nodes(tree()).find(n=>n.type===leaves.PersonnelBankFields).props);
 assert.ok(nodes(bankForm()).some(n=>n.type===leaves.IranIbanInput&&n.props.required));
 const bankInput=(label)=>nodes(nodes(bankForm()).find(n=>n.type==='label'&&text(n)===label)).find(n=>n.type==='input');
 bankInput('شماره حساب').props.onChange({target:{value:'00123'}});
 assert.ok(nodes(bankForm()).some(n=>n.type===leaves.IranIbanInput&&!n.props.required));
 assert.equal(bankInput('نام بانک').props.required,true);
 assert.equal(bankInput('شماره حساب').props.value,'00123');const inputs=nodes(t).filter(n=>n.type==='label'&&text(n).includes('کد ملی'));assert.equal(inputs.length,1);assert.equal(nodes(inputs[0]).find(n=>n.type==='input').props.required,true);
 for(const title of ['واحد','سمت']){const field=nodes(t).find(n=>n.type==='label'&&text(n).startsWith(title+' (خودکار پس از تخصیص نقش)')),input=nodes(field).find(n=>n.type==='input');assert.ok(input.props.readOnly);assert.ok(!input.props.required);}
 const employmentField=tree=>nodes(tree).find(n=>n.type==='label'&&text(n).startsWith('نوع همکاری *')),employmentSelect=nodes(employmentField(t)).find(n=>n.type==='select');assert.equal(employmentSelect.props.required,true);assert.equal(employmentSelect.props.value,'ساعتی','opening an old personnel profile preserves its actual value');assert.ok(nodes(employmentSelect).some(n=>n.type==='option'&&n.props.value==='ساعتی'&&text(n).includes('ثبت قبلی')));employmentSelect.props.onChange({target:{value:'پاره‌وقت'}});t=tree();assert.equal(nodes(employmentField(t)).find(n=>n.type==='select').props.value,'پاره‌وقت');
 button(t,'بستن فرم').props.onClick();t=tree();rosterLayout(t);button(t,'تشکیل پروندهٔ پرسنلی جدید').props.onClick();t=tree();const freshSelect=nodes(employmentField(t)).find(n=>n.type==='select');assert.equal(freshSelect.props.value,'','new records have no inferred work arrangement');assert.deepEqual(nodes(freshSelect).filter(n=>n.type==='option').map(n=>n.props.value),['','تمام‌وقت','پاره‌وقت','کارآموز']);assert.equal(calls.filter(c=>c.method==='POST').length,0,'choosing an arrangement never changes payroll or saves implicitly');
 button(t,'بستن فرم').props.onClick();t=tree();button(t,'علی').props.onClick();t=tree();button(t,'قرارداد جدید').props.onClick();t=tree();assert.match(text(t),/پایان قرارداد/);assert.ok(nodes(t).some(n=>n.props.label==='تاریخ پایان قرارداد *'));assert.ok(!nodes(t).some(n=>n.type==='select'&&n.props.value==='fixed'));
 const salaryField=t=>nodes(t).find(n=>n.type==='label'&&text(n).startsWith('مبلغ حقوق پایه *'));
 const salaryInput=nodes(salaryField(t)).find(n=>n.type===leaves.MoneyInput);assert.ok(salaryInput.props.required);assert.equal(salaryInput.props.maxDigits,18);assert.equal(salaryInput.props.value,'');salaryInput.props.onChange('120000000');t=tree();assert.equal(nodes(salaryField(t)).find(n=>n.type===leaves.MoneyInput).props.value,'120000000');
 const bases=nodes(t).filter(n=>n.type==='input'&&n.props.type==='radio'&&n.props.name==='contractSalaryBasis');assert.deepEqual(bases.map(n=>n.props.value),['monthly','daily','hourly']);assert.ok(bases.every(n=>n.props.required));bases.find(n=>n.props.value==='daily').props.onChange();t=tree();assert.equal(nodes(t).find(n=>n.type==='input'&&n.props.value==='daily').props.checked,true);
 assert.ok(!text(t).includes('ذخیره پیش‌نویس'));assert.ok(!text(t).includes('سپس قرارداد را نهایی'));
 postReply={ok:true,json:async()=>({id:'new-contract'})};const form=nodes(t).find(n=>n.type==='form'&&text(n).includes('تأیید و ثبت قرارداد امضاشده'));form.props.onSubmit({preventDefault(){}});await idle();t=tree();const sent=JSON.parse(calls.find(c=>c.method==='POST').body);assert.equal(sent.mode,'contract_save');assert.equal(sent.memberId,'alice');assert.equal(sent.contractKind,'fixed');assert.equal(sent.baseSalary,'120000000');assert.equal(sent.salaryBasis,'daily');assert.equal(sent.confirmed,true);assert.equal(sent.permissions,undefined);assert.equal(calls.some(c=>c.url.startsWith('/api/personnel/files')),false);
 button(t,'تکمیل حقوق پایه و ثبت نهایی').props.onClick();t=tree();assert.equal(nodes(salaryField(t)).find(n=>n.type===leaves.MoneyInput).props.value,'','old draft requires its actual base salary');nodes(salaryField(t)).find(n=>n.type===leaves.MoneyInput).props.onChange('90000000');t=tree();const draftForm=nodes(t).find(n=>n.type==='form'&&text(n).includes('تأیید و ثبت قرارداد امضاشده'));draftForm.props.onSubmit({preventDefault(){}});await idle();const draftSent=JSON.parse(calls.filter(c=>c.method==='POST').at(-1).body);assert.equal(draftSent.mode,'contract_finalize');assert.equal(draftSent.recordId,'contract');assert.equal(draftSent.revision,1);assert.equal(draftSent.start,'2026-01-01');assert.equal(draftSent.end,'2026-12-01');assert.equal(draftSent.baseSalary,'90000000');assert.equal(draftSent.salaryBasis,'monthly');assert.equal(draftSent.confirmed,true);

 slots=[];cursor=0;effects=[];reply={ok:true,json:async()=>({...fixture,roles:[]})};tree();flush();await idle();assert.match(text(tree()),/دسترسی مسئول اداری لازم است/);assert.ok(!text(tree()).includes('کارتابل'),'Role denial still hides the administration home and its navigation');
 // Reusing the mounted HR page must follow a new task target, without dropping edits or racing a save.
 const two=JSON.parse(JSON.stringify(fixture));two.members.push({id:'bob',name:'بابک'});two.records.push({id:'employee-b',type:'hr_employee',revision:1,created:'2026-11-16T07:00:00Z',data:{memberId:'bob',name:'بابک',state:'active',start:'2026-01-01'}},{id:'contract-b',type:'hr_contract',revision:1,data:{memberId:'bob',title:'قرارداد دوم',state:'draft',start:'2026-01-01',end:'2026-12-01'}});
 slots=[];cursor=0;effects=[];postReply=null;reply={ok:true,json:async()=>two};async function targetView(id){const props={initialTargetId:id};tree(props);flush();await idle();tree(props);flush();await idle();return tree(props)}
 t=await targetView('contract');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'alice');t=await targetView('contract-b');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'bob','same-mount task change selects the new employee');button(t,'تکمیل / ویرایش').props.onClick();t=tree({initialTargetId:'contract-b'});confirmDecision=false;t=await targetView('contract');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'bob');assert.ok(nodes(t).some(n=>n.type==='form'&&text(n).includes('ذخیره اطلاعات پرونده')),'declining target switch retains the edit');assert.ok(text(t).includes('ویرایش فعلی حفظ شده'));confirmDecision=true;t=await targetView('employee');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'alice');assert.ok(!nodes(t).some(n=>n.type==='form'&&text(n).includes('ذخیره اطلاعات پرونده')));
 let release;postReply=new Promise(r=>{release=r});button(t,'تأیید اطلاعات و ساخت حساب شخصی').props.onClick();await idle();t=await targetView('contract-b');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'alice','busy save defers target switching');release({ok:true,json:async()=>({id:'employee'})});await idle();t=await targetView('contract-b');assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'bob','requested task opens once the save finishes');postReply=null;
 button(t,'تکمیل / ویرایش').props.onClick();t=tree();confirmDecision=false;button(t,'علی').props.onClick();t=tree();assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'bob','list selection preserves unsaved personnel draft when declined');assert.ok(nodes(t).some(n=>n.type==='form'&&text(n).includes('ذخیره اطلاعات پرونده')));button(t,'تشکیل پروندهٔ پرسنلی جدید').props.onClick();t=tree();assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'bob','new personnel action cannot silently discard current draft');confirmDecision=true;button(t,'علی').props.onClick();t=tree();assert.equal(nodes(t).find(n=>n.props.reviewOnly).props.memberId,'alice');
 // Existing active contracts open the same editor with an explicit correction reason and current revision.
 const activeFixture=JSON.parse(JSON.stringify(fixture));activeFixture.records[1].data={...activeFixture.records[1].data,state:'active',baseSalary:'350000000',salaryBasis:'monthly',text:'Signed contract'};activeFixture.records[1].revision=7;
 slots=[];cursor=0;effects=[];postReply=null;reply={ok:true,json:async()=>activeFixture};tree();flush();await idle();t=tree();button(t,'علی').props.onClick();t=tree();button(t,'ویرایش قرارداد').props.onClick();t=tree();assert.match(text(t),/ویرایش قرارداد پرسنلی/);assert.equal(nodes(salaryField(t)).find(n=>n.type===leaves.MoneyInput).props.value,'350000000');
 const reasonField=nodes(t).find(n=>n.type==='label'&&text(n).startsWith('دلیل و مستند ویرایش قرارداد')),reasonInput=nodes(reasonField).find(n=>n.type==='textarea');assert.equal(reasonInput.props.required,true);reasonInput.props.onChange({target:{value:'تطبیق با قرارداد امضاشده'}});t=tree();postReply={ok:true,json:async()=>({id:'contract'})};nodes(t).find(n=>n.type==='form'&&text(n).includes('تأیید و ذخیره ویرایش قرارداد')).props.onSubmit({preventDefault(){}});await idle();const editSent=JSON.parse(calls.filter(c=>c.method==='POST').at(-1).body);assert.equal(editSent.mode,'contract_edit');assert.equal(editSent.recordId,'contract');assert.equal(editSent.revision,7);assert.equal(editSent.baseSalary,'350000000');assert.equal(editSent.notes,'تطبیق با قرارداد امضاشده');assert.equal(editSent.confirmed,true);
 // Approval feedback stays beside its action and never equates pending documents or account collisions with account creation.
 for(const outcome of ['created','linked','needs_link','needs_restore','failure','refresh-failure']){
  slots=[];cursor=0;effects=[];postReply=null;reply={ok:true,json:async()=>fixture};tree();flush();await idle();t=tree();button(t,'علی').props.onClick();t=tree();
  let finish;postReply=new Promise(resolve=>finish=resolve);button(t,'تأیید اطلاعات و ساخت حساب شخصی').props.onClick();t=tree();
  const feedback=t=>nodes(t).find(n=>n.props.className==='hr-personnel-confirmation');assert.match(text(feedback(t)),/در حال تأیید/);assert.equal(button(feedback(t),'در حال تأیید').props.disabled,true);
  const fresh=JSON.parse(JSON.stringify(fixture));fresh.records[0].data.profileApprovedAt='2026-11-21T08:00:00Z';fresh.records[0].data.accountProvisioning={state:outcome};fresh.records[0].revision=2;
  reply=outcome==='refresh-failure'?{ok:false,json:async()=>({error:'refresh failed'})}:{ok:true,json:async()=>fresh};
  finish(outcome==='failure'?{ok:false,json:async()=>({error:'اطلاعات ناقص است'})}:{ok:true,json:async()=>({saved:true,id:'employee',memberId:'alice',accountProvisioning:{state:outcome==='refresh-failure'?'created':outcome}})});await idle();t=tree();const content=text(feedback(t));
  if(outcome==='failure'){assert.match(content,/تأیید انجام نشد: اطلاعات ناقص است/);assert.ok(nodes(feedback(t)).some(n=>n.props.role==='alert'));assert.equal(button(feedback(t),'تأیید اطلاعات و ساخت حساب شخصی').props.disabled,false);}
  else{assert.match(content,/اطلاعات پایه پرونده تأیید/);if(outcome==='created')assert.match(content,/حساب شخصی ساخته شد/);if(outcome==='linked')assert.match(content,/حساب شخصی قبلی متصل است/);if(outcome.startsWith('needs_')){assert.match(content,/حساب جدید ساخته نشد/);assert.ok(!content.includes('حساب شخصی ساخته شد'));}if(outcome==='refresh-failure')assert.match(content,/دریافت فهرست تازه انجام نشد/);else assert.equal(button(feedback(t),'اطلاعات تأیید شده است').props.disabled,true);}
  assert.match(text(t),/پرونده ناقص است/,'base approval does not declare documents complete');
 }
 slots=[];cursor=0;effects=[];calls=[];
 reply={ok:true,json:async()=>({revision:9,managerId:'manual',source:'manual',roleId:'',people:[{id:'manual',name:'مدیر فعلی'}],
  suggestions:[{id:'hospital-sales',title:'کارشناس بیمارستانی',superiorTitle:'مدیر فروش',candidates:[{id:'m1',name:'مدیر اول'},{id:'m2',name:'مدیر دوم'}]},
   {id:'home-service',title:'کارشناس خدمات خانگی',superiorTitle:'مدیر خدمات',candidates:[]}],
  pending:[{id:'leave',revision:6,title:'مرخصی استحقاقی',start:'2026-11-30'}]})};
 let decision;const managerView=()=>{cursor=0;return PersonnelManagerPanel({employee:{id:'employee',revision:9},accountId:'hr',currentName:'مدیر فعلی',busy:false,onSave:async (body)=>{decision=body}})};
 const selectField=(tree,title)=>nodes(nodes(tree).find(n=>n.type==='label'&&text(n).startsWith(title))).find(n=>n.type==='select');
 t=managerView();flush();await idle();t=managerView();
 assert.match(text(t),/مدیر فعلی.*دستی/);
 assert.equal(button(t,'استفاده از مدیر سیستمی').props.disabled,true);
 selectField(t,'نقش مبنای تعیین مدیر').props.onChange({target:{value:'hospital-sales'}});
 t=managerView();button(t,'استفاده از مدیر سیستمی').props.onClick();t=managerView();
 selectField(t,'مدیر سیستمی').props.onChange({target:{value:'m2'}});
 t=managerView();nodes(t).find(n=>n.type==='textarea').props.onChange({target:{value:'تأیید ساختار فروش'}});
 t=managerView();assert.match(text(t),/مرخصی استحقاقی/);
 assert.equal(button(t,'ثبت مدیر مستقیم').props.disabled,true);
 nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 assert.equal(decision,undefined);
 nodes(t).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
 t=managerView();nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 assert.deepEqual(JSON.parse(JSON.stringify(decision)),{mode:'personnel_manager',recordId:'employee',revision:9,managerSource:'role',
  managerBasisRole:'hospital-sales',managerId:'m2',notes:'تأیید ساختار فروش',managerTransfers:[{id:'leave',revision:6}]});
 console.log('PASS HR administration UI: contract payload, role denial, pending/saved/error approval feedback, account outcomes and refresh failure');
})().catch(e=>{console.error(e);process.exitCode=1});
