const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const React=require('react');

const slots=[],effects=[],timers=new Set(),posts=[];
let cursor=0,resolveSlow,slowSignal;
const hooks={
 ...React,
 useState(initial){
  const index=cursor++;
  if(!(index in slots))slots[index]=initial;
  return [slots[index],next=>{slots[index]=typeof next==='function'?next(slots[index]):next;}];
 },
 useCallback(callback,deps){
  const index=cursor++,previous=slots[index];
  if(previous&&deps.every((value,i)=>Object.is(value,previous.deps[i])))return previous.callback;
  slots[index]={deps,callback};
  return callback;
 },
 useRef(initial){const index=cursor++;return slots[index]??={current:initial};},
 useEffect(effect,deps){
  const index=cursor++,previous=slots[index];
  if(previous&&deps.every((value,i)=>Object.is(value,previous.deps[i])))return;
  effects.push(()=>{previous?.cleanup?.();slots[index]={deps,cleanup:effect()};});
 },
};
const accountId='test';
const reportPanel=()=>null;
function lookup(serial,purpose){
 const known=serial==='55060108';
 return {accountId,snapshot:serial+purpose,today:'2026-11-24',linkedProductId:'',
  device:{serial,state:known?'activated':'new',months:24,devicesKnown:known,activatedDay:known?'2026-11-03':'',
   canCorrectLegacy:!known,customer:purpose==='board'?{}:{name:known?'مشتری نمونه':''},history:[],model:'مدل نمونه',dealer:''}};
}
async function fetchFixture(url,options){
 if(options.method==='POST'){
  const body=JSON.parse(options.body);
  posts.push(body);
  if(body.mode==='resend')return Response.json({accountId,status:'sent',attempts:[]});
  return Response.json({accountId,activationCode:'04726',actorName:'کارشناس نمونه',at:'2026-11-24T08:00:00Z',first:body.serial!=='55060108',activatedDay:body.warrantyStartDay||'2026-11-24',corrected:body.purpose==='legacy-correction'&&!!body.warrantyStartDay});
 }
 const query=new URL(url,'https://test.local').searchParams;
 const serial=query.get('serial'),purpose=query.get('purpose');
 if(query.get('view')==='resend')return Response.json({accountId,last4:'1234',token:'test-token',needsCode:false,attempts:[]});
 if(serial==='55060000'){
  slowSignal=options.signal;
  return new Promise(resolve=>{resolveSlow=()=>resolve(Response.json(lookup(serial,purpose)));});
 }
 return Response.json(lookup(serial,purpose));
}
const root=path.join(__dirname,'..');
function load(file){
 const exports={};
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const compilerOptions={jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions}).outputText,{
  exports,AbortController,URLSearchParams,Intl,crypto:{getRandomValues:array=>globalThis.crypto.getRandomValues(array)},fetch:fetchFixture,requestAnimationFrame:fn=>fn(),
  setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn),
  require(name){
   if(name==='react')return hooks;
   if(name==='./material-select')return {ProductSelect:function ProductSelect(){return null;}};
   if(name==='./solar-date')return {SolarDate:function SolarDate(){return null;}};
   if(name==='./activation-resend')return load('components/trace/activation-resend.tsx');
   if(name==='./activation-dossier')return {ActivationDossier:()=>null};
   if(name==='./activation-report-panel')return {ActivationReportPanel:reportPanel};
   if(name==='./group-activation-form')return load('components/trace/group-activation-form.tsx');
   if(name.startsWith('@/'))return load(name.slice(2)+'.ts');
   if(name.startsWith('.'))return load(path.join(path.dirname(file),name)+'.ts');
   return require(name);
  },
 },{filename:file});
 return exports;
}
const {PhoneActivationPanel}=load('components/trace/phone-activation-panel.tsx');
function nodes(){
 cursor=0;
 const panel=PhoneActivationPanel({accountId});
 const normal=panel.props.children[0].props.children;
 const tree=normal.type(normal.props);
 for(const effect of effects.splice(0))effect();
 function walk(node){
  if(Array.isArray(node))return node.flatMap(walk);
  return node?.props?[node,...walk(node.props.children)]:[];
 }
 return walk(tree);
}
const input=label=>inputFrom(nodes(),label);
const update=(node,value)=>node.props.onChange({target:{value}});
async function settleLookup(){
 nodes();
 for(const timer of [...timers]){
  timers.delete(timer);
  void timer();
 }
 await new Promise(resolve=>setImmediate(resolve));
}
const send=()=>nodes().find(node=>node.type==='form').props.onSubmit({preventDefault(){}});

(async()=>{
 const initial=nodes();
 const requestType=inputFrom(initial,'نوع درخواست');
 assert.equal(requestType.props.children.find(option=>option.props.value==='group').props.children,'فعال‌سازی گروهی');
 const roles=load('lib/role-profiles.ts').roleProfiles;
 for(const id of ['home-service-customer-support','home-service']){
  assert.ok(roles.find(role=>role.id===id).links.some(link=>link.section==='phone-activation'));
 }
 update(requestType,'group');
 cursor=0;
 const opened=PhoneActivationPanel({accountId});
 assert.equal(opened.props.children[0].props.hidden,true);
 assert.equal(typeof opened.props.children[1].props.issue,'function');
 opened.props.children[1].props.onBack();
 assert.equal(input('نوع درخواست').props.value,'activate');
 const reportTrigger=initial.find(node=>node.type==='button'&&node.props.className?.includes('phone-activation-report-button'));
 assert.ok(reportTrigger);
 update(input('کد ۱۰رقمی'),'۰۰۱۰۱۲۳۴۵۶');
 reportTrigger.props.onClick();
 const report=nodes().find(node=>node.type===reportPanel);
 assert.equal(report.props.active,true);
 assert.ok(nodes().some(node=>node.type==='section'&&node.props.hidden===true));
 report.props.onBack();
 assert.equal(nodes().find(node=>node.type===reportPanel).props.active,false);
 assert.equal(input('کد ۱۰رقمی').props.value,'0010123456');

 assert.equal(initial.find(node=>node.type==='input'),inputFrom(initial,'کد ۱۰رقمی نمایشگر'));
 assert.equal(initial.some(node=>node.type==='label'&&/علت صدور|پیگیری/.test(String(node.props.children))),false);
 update(input('کد ۱۰رقمی'),'۰۰۱۰۱۲۳۴۵۶');
 update(input('سریال روی بدنه'),'55060000');
 await settleLookup();
 update(input('سریال روی بدنه'),'55060108');
 assert.equal(slowSignal.aborted,true);
 await settleLookup();
 resolveSlow();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(input('کد ۱۰رقمی').props.value,'0010123456');
 assert.ok(nodes().some(node=>node.type==='details'));
 await send();
 assert.equal(posts[0].snapshot,'55060108activate');
 assert.equal(posts[0].deviceCode,'0010123456');
 assert.equal('reference' in posts[0],false);

 update(input('نوع درخواست'),'board');
 await settleLookup();
 assert.equal(input('کد ۱۰رقمی').props.value,'0010123456');
 update(input('کد ۱۰رقمی'),'۰۰۱۹۱۲۳۴۵۶');
 assert.ok(nodes().find(n=>n.props.id==='board-code-help').props.children.includes('رقم چهارم'));
 await send();assert.equal(posts.length,1);
 update(input('کد ۱۰رقمی'),'‏۰۰۱۰۱ - ٢٣٤٥٦');
 assert.equal(input('کد ۱۰رقمی').props.value,'0010123456');
 await send();
 assert.equal(posts[1].purpose,'board');
 assert.match(posts[1].id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.ok(nodes().some(n=>n.type==='strong'&&n.props.children==='04726'));
 assert.equal('customer' in posts[1],false);

 update(input('نوع درخواست'),'activate');
 update(input('سریال روی بدنه'),'55061234');
 await settleLookup();
 assert.equal(input('کد پستی').props.required,false);
 assert.equal(input('محصول و مدل').props.readOnly,true);
 update(input('نام و نام خانوادگی'),'مشتری نمونه');
 await send();
 assert.equal(posts[2].customer.postalCode,'');
 assert.equal(posts[2].serial,'55061234');
 update(input('نوع درخواست'),'legacy-correction');
 await settleLookup();
 const chosen='2026-10-22';
 const dateField=()=>nodes().find(node=>node.props.label==='تاریخ شروع گارانتی');
 assert.equal(dateField().props.value,'');
 await send();
 assert.equal(posts.length,3,'requires an explicitly chosen day');
 dateField().props.onChange('2026-11-25');
 await send();
 assert.equal(posts.length,3,'blocks a future day');
 dateField().props.onChange(chosen);
 await send();
 assert.equal(posts[3].purpose,'legacy-correction');
 assert.equal(posts[3].warrantyStartDay,chosen);
 assert.equal(nodes().find(node=>node.props.record?.warrantyStartDay).props.record.warrantyStartDay,chosen);
 update(input('سریال روی بدنه'),'55060108');
 await settleLookup();
 assert.equal(dateField(),undefined);
 await send();
 assert.equal(posts.length,5,'issues a code for an existing activation');
 assert.equal(posts[4].purpose,'legacy-correction');
 assert.equal('warrantyStartDay' in posts[4],false,'never submit an editable date for a stored activation');
 assert.equal('customer' in posts[4],false);
 assert.equal(nodes().find(node=>node.type==='details').props.open,true);
 assert.equal(nodes().find(node=>node.props.showStoredStart).props.showStoredStart,'2026-11-03');
 slots.length=0;
 const {GroupActivationForm}=load('components/trace/group-activation-form.tsx');
 const groupPosts=[],smsRequests=[];
 const groupProps={
  onBack(){},
  lookup:async serial=>({device:{serial,devicesKnown:true,state:serial==='UNIT-A'?'activated':'new'},snapshot:'snapshot-'+serial,grouped:false,siteProfile:serial==='UNIT-A',saleStatus:serial==='UNIT-A'?'invoiced':'missing'}),
  issue:async body=>{groupPosts.push(body);return {activationCode:'08314',activatedDay:'2026-11-03'};},
  sendSms:async devices=>{
   smsRequests.push(devices);
   return {sentIds:devices.map(device=>device.receiptId),unconfirmedIds:[],remaining:0,sentParts:1};
  },
 };
 const groupNodes=()=>{
  cursor=0;
  const walk=node=>Array.isArray(node)?node.flatMap(walk):node?.props?[node,...walk(node.props.children)]:[];
  const tree=GroupActivationForm(groupProps);
  for(const effect of effects.splice(0))effect();
  return walk(tree);
 };
 for(const [label,value]of [['نام خریدار','خیریه نمونه'],['شناسه ملی یا کد ملی','12345678901'],
  ['شماره تماس','09125550123']]){
  update(inputFrom(groupNodes(),label),value);
 }
 const groupInput=label=>groupNodes().find(node=>node.type==='input'&&node.props['aria-label']===label);
 const addDevice=()=>groupNodes().find(node=>node.props.children==='افزودن دستگاه').props.onClick();
 assert.equal(groupInput('سریال دستگاه ۲'),undefined);
 assert.ok(groupNodes().some(node=>node.props.children==='کد پنج‌رقمی'));
 assert.equal(groupNodes().find(node=>node.type==='button'&&node.props.children==='ارسال پیامک کدها').props.disabled,true);
 update(groupInput('سریال دستگاه ۱'),'UNIT-A');
 update(groupInput('کد ۱۰ رقمی دستگاه ۱'),'۱۲۳۰۱۲۳۴۵');
 addDevice();
 update(groupInput('سریال دستگاه ۲'),'UNIT-B');
 update(groupInput('کد ۱۰ رقمی دستگاه ۲'),'123012345');
 addDevice();
 groupNodes().find(node=>node.props['aria-label']==='حذف دستگاه ۳').props.onClick();
 assert.equal(groupInput('سریال دستگاه ۳'),undefined);
 assert.equal(groupInput('سریال دستگاه ۲').props.value,'UNIT-B');
 assert.equal(groupPosts.length,0);
 update(groupInput('کد ۱۰ رقمی دستگاه ۱'),'۱۲۳۰۱۲۳۴۵۶');
 groupNodes();
 for(const timer of [...timers]){timers.delete(timer);void timer();}
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(groupPosts.length,1);
 assert.equal(groupPosts[0].serial,'UNIT-A');
 assert.equal(groupPosts[0].group,true);
 assert.equal(groupNodes().some(node=>node.props.children==='فروش و فاکتور متصل'),true);
 assert.equal(groupPosts[0].customer.nationalId,'12345678901');
 assert.ok(groupNodes().some(node=>node.type==='code'&&node.props.children==='08314'));
 assert.equal(groupInput('سریال دستگاه ۱').props.readOnly,true);
 update(groupInput('کد ۱۰ رقمی دستگاه ۲'),'1230123456');
 groupNodes();
 for(const timer of [...timers]){timers.delete(timer);void timer();}
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(groupPosts.length,2);
 assert.equal(groupPosts[1].serial,'UNIT-B');
 assert.equal(groupNodes().some(node=>node.props.children==='سابقهٔ فروش پیدا نشد'),true);
 assert.equal(groupNodes().filter(node=>node.type==='code').length,2);
 assert.ok(groupNodes().every(node=>node.type!=='button'||node.props.children!=='بررسی سریال‌ها'));
 const sendButton=()=>groupNodes().find(node=>node.type==='button'&&node.props.children==='ارسال پیامک کدها');
 assert.equal(sendButton().props.disabled,false);
 assert.equal(smsRequests.length,0);
 sendButton().props.onClick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(smsRequests.length,1);
 assert.equal(smsRequests[0].length,2);
 assert.equal(sendButton().props.disabled,true);
 console.log('PASS group form: add/remove, automatic inline issuance, and one send action for issued codes.');

 slots.length=0;
 const {ActivationResend}=load('components/trace/activation-resend.tsx');
 const resendNodes=()=>{
  cursor=0;
  function walk(n){return Array.isArray(n)?n.flatMap(walk):n?.props?[n,...walk(n.props.children)]:[];}
  return walk(ActivationResend({accountId,serial:'55060108'}));
 };
 const before=posts.length;
 resendNodes().find(n=>n.type==='button').props.onClick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(posts.length,before);
 assert.ok(resendNodes().some(n=>n.type==='bdi'&&n.props.children==='1234'));
 resendNodes().find(n=>n.type==='button'&&n.props.children==='تأیید و ارسال پیامک').props.onClick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(posts.at(-1).token,'test-token');
 assert.equal(posts.at(-1).mobile,undefined);
 assert.ok(resendNodes().some(n=>n.props.children==='پذیرفته‌شده در پنل'));
 console.log('PASS resend form: masked recipient, explicit confirmation and provider acceptance.');
 console.log('PASS correction form: Persian date component, missing/future date, exact submitted day and immediate dossier.');
 console.log('PASS phone form: code-first order, stale lookup ignored, retained code, no reference field, board and first activation with optional postcode.');
})().catch(error=>{console.error(error);process.exitCode=1;});

function inputFrom(elements,label){
 return elements.find(node=>node.type==='label'&&String(node.props.children[0]).includes(label)).props.children.find(child=>child?.type==='input'||child?.type==='select');
}
