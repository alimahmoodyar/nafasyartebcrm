const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
let slots=[],cursor=0,effects=[],calls=[],component,props={},slip,confirmDelete=false;
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;return slots[i]??(slots[i]={current:init})},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()}})}};
const leaf=()=>null;
const fetch=async(url,options={})=>{calls.push({url,options});if(options.method==='POST'){const b=JSON.parse(options.body);return {ok:true,json:async()=>b.preview?{preview:{gross:'500',insurance:'50',tax:'70',net:'380'}}:{saved:true}}}const q=new URL(url,'https://test.local').searchParams,view=q.get('view');return {ok:true,json:async()=>view==='slip'?{item:slip,editable:['review','approved'].includes(slip.data.state)}:view==='payments'?{items:[{id:'one',name:'پرسنل',amount:'380',iban:'IR220000000000000000000001'}],total:'380',count:1,invalid:0,hasMore:false,bankFormatPending:'قالب بانک هنوز دریافت نشده است.'}:{items:[],hasMore:false}}};
function load(file,extra={}){const exports={},imports={react,'react/jsx-runtime':require('react/jsx-runtime'),'./receipt-attachment':{ReceiptAttachment:leaf},'./solar-date':{SolarDate:leaf},'@/lib/persian-date':{formatDateTime:String,formatDate:String,localDay:()=> '2026-11-19'},'./payroll-slip-review':{PayrollSlipReview:leaf},'./payroll-payment-list':{PayrollPaymentList:leaf},'./personnel-payroll-fields':{ContractPayFields:leaf},'./personnel-holidays':{PersonnelHolidays:leaf},'@/lib/personnel-payroll-contract':{payrollComponentKinds:{}},'@/lib/personnel-contract-salary':{normalizeContractSalary:String},...extra};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{assert.ok(n in imports,n);return imports[n]},fetch,crypto:globalThis.crypto,URLSearchParams,BigInt,Date,console,Event:globalThis.Event,window:{confirm:()=>confirmDelete,dispatchEvent(){}}});return exports;}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
function tree(){cursor=0;return component(props)}
async function settle(){for(let i=0;i<3;i++){tree();const f=effects;effects=[];f.forEach(fn=>fn());await new Promise(r=>setImmediate(r))}return tree()}
function button(t,label){const b=nodes(t).find(n=>n.type==='button'&&text(n).includes(label));assert.ok(b,label);return b}
function reset(c,p){slots=[];effects=[];cursor=0;calls=[];component=c;props=p}
const dates=load('lib/persian-date.ts');
const holidayData=load('lib/personnel-holiday-calendar.ts',{'./persian-date':dates});
const personnelContract=load('lib/personnel-contract.ts',{'./persian-date':dates});
const {PersonnelHolidays}=load('components/trace/personnel-holidays.tsx',{'@/lib/persian-date':dates,'@/lib/personnel-holiday-calendar':holidayData});
const {PayrollSlipReview}=load('components/trace/payroll-slip-review.tsx'),{PayrollPaymentList}=load('components/trace/payroll-payment-list.tsx'),{PayrollWorkspace}=load('components/trace/payroll-workspace.tsx',{'@/lib/persian-date':dates,'@/lib/personnel-contract':personnelContract,'@/lib/personnel-holiday-calendar':holidayData});
(async()=>{
 slip={id:'slip',revision:4,type:'hr_payroll',data:{memberId:'employee',name:'پرسنل',title:'آبان',engine:'contract-v2',state:'review',createdBy:'other',missionAmountStatus:'pending_policy',gross:'400',insurance:'40',tax:'50',net:'310',work:{credited:1920,overtime:60,days:[]},components:[{key:'base',title:'حقوق پایه',amount:'400',insured:true,taxable:true,sources:[{day:'2026-10-25'}]},{key:'mission',title:'حق مأموریت',amount:'0',insured:false,taxable:false,sources:[]}],loanDeductions:[],missions:[]}};
 reset(PayrollSlipReview,{id:'slip',data:{accountId:'local:approver',me:'approver',roles:['approver']},onBack(){},onChanged(){}});let t=await settle();assert.equal(button(t,'تأیید حقوق').props.disabled,true);assert.match(text(t),/زمان واقعی یا مبنای محاسبه مأموریت/);button(t,'اصلاح فیش').props.onClick();t=tree();assert.equal(nodes(t).filter(n=>n.type==='form').length,1);assert.ok(nodes(t).find(n=>n.type==='textarea'&&n.props.required),'overall reason mandatory');assert.ok(nodes(t).some(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.required),'unknown mission requires explicit review');
 nodes(t).find(n=>n.type==='textarea').props.onChange({target:{value:'مبلغ واقعی با مستند تعیین شد'}});t=tree();nodes(t).find(n=>n.type==='input'&&n.props.type==='checkbox'&&n.props.required).props.onChange({target:{checked:true}});t=tree();await nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});t=await settle();const previewCall=calls.find(c=>c.options.method==='POST'),body=JSON.parse(previewCall.options.body);assert.equal(body.preview,true);assert.equal(body.notes,'مبلغ واقعی با مستند تعیین شد');assert.equal(body.lines.length,2);assert.equal(body.lines[0].sources,undefined,'client does not resend source history');assert.match(text(t),/۳۸۰/,'server preview total is shown');await button(t,'ذخیره اصلاح').props.onClick();await settle();assert.equal(JSON.parse(calls.filter(c=>c.options.method==='POST').at(-1).options.body).preview,false);
 slip.data.state='payable';reset(PayrollSlipReview,{id:'slip',data:{accountId:'local:finance',me:'finance',roles:['finance']},onBack(){},onChanged(){}});t=await settle();assert.ok(!nodes(t).some(n=>n.type==='button'&&text(n)==='اصلاح فیش'));assert.match(text(t),/تعدیل مستند در دوره باز/);
 reset(PayrollPaymentList,{periodId:'period',accountId:'local:treasury',version:1});t=await settle();assert.equal(nodes(t).filter(n=>n.type==='th').length,3);assert.match(text(t),/قالب بانک هنوز دریافت/);assert.equal(nodes(t).filter(n=>n.type==='a').length,2);assert.ok(!text(t).includes('اصلاح فیش'));
 reset(PayrollWorkspace,{data:{accountId:'local:treasury',me:'treasury',roles:['treasury'],records:[]},onSaved:async()=>{},onBack(){}});t=await settle();assert.ok(!nodes(t).some(n=>n.type==='button'&&text(n).includes('کنترل و فیش')));assert.ok(nodes(t).some(n=>n.type==='button'&&text(n)==='فهرست پرداخت'));assert.equal(calls.filter(c=>c.options.method==='POST').length,0,'navigation never writes');
 reset(PayrollWorkspace,{data:{accountId:'local:hr',me:'hr',roles:['hr'],today:'2026-12-01',records:[]},onSaved:async()=>{},onBack(){}});t=await settle();assert.ok(nodes(t).some(n=>n.type==='button'&&text(n)==='کارکرد و تقویم'));assert.ok(!text(t).includes('فهرست پرداخت'));assert.ok(!text(t).includes('کنترل و فیش‌ها'));
 button(t,'تعریف برنامه کاری').props.onClick();t=tree();
 assert.equal(personnelContract.weeklyScheduleMinutes([{working:true,startTime:'22:00',endTime:'06:00',breakMinutes:30,paidBreak:false}]),450,'An overnight shift is counted on its starting weekday');
 const weekdays=nodes(t).filter(n=>n.type==='input'&&n.props['aria-label']?.endsWith(' working'));
 assert.deepEqual(weekdays.map(n=>n.props['aria-label'].split(' ')[0]),['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه']);
 assert.deepEqual(weekdays.map(n=>n.props.checked),[true,true,true,true,true,true,false]);
 assert.match(text(t),/۲۰۸ ساعت/,'The schedule shows its live monthly total');
 const paidBreak=nodes(t).find(n=>n.type==='input'&&n.props['aria-label']==='شنبه paidBreak');
 const breakMinutes=nodes(t).find(n=>n.type==='input'&&n.props['aria-label']==='شنبه breakMinutes');
 breakMinutes.props.onChange({target:{value:'30'}});t=tree();
 assert.match(text(t),/۲۰۸ ساعت/,'A paid break counts in the monthly total');
 nodes(t).find(n=>n.type==='input'&&n.props['aria-label']===paidBreak.props['aria-label']).props.onChange({target:{checked:false}});
 t=tree();assert.match(text(t),/۲۰۶ ساعت/,'An unpaid break is subtracted');
 button(t,'ماه بعد').props.onClick();t=tree();assert.match(text(t),/دی ۱۴۰۵/);
 button(t,'ماه قبل').props.onClick();t=tree();assert.match(text(t),/۲۰۶ ساعت/);
 props.data.records.push({type:'hr_holiday_calendar',data:{kind:'closure',state:'published',day:'2026-12-01'}});
 assert.match(text(tree()),/۱۹۸ ساعت/,'A published closure removes the scheduled hours of that date');
 props.data.records.pop();
 nodes(t).find(n=>n.type==='label'&&text(n).includes('نام برنامه')).props.children.find(n=>n?.type==='input').props.onChange({target:{value:'شیفت واحد اداری'}});t=tree();
 nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await settle();
 const shift=JSON.parse(calls.find(c=>c.options.method==='POST').options.body);
 assert.deepEqual(shift.weekdays,[6,0,1,2,3,4]);
 assert.deepEqual(shift.dayRules.map(({weekday,working})=>[weekday,working]),[[6,true],[0,true],[1,true],[2,true],[3,true],[4,true],[5,false]]);
 let refreshed=0;
 reset(PayrollWorkspace,{data:{accountId:'local:hr',me:'hr',roles:['hr'],records:[
  {id:'employee-profile',type:'hr_employee',data:{memberId:'employee',name:'پرسنل نمونه',state:'active'}},
  {id:'shift-a',type:'hr_shift',revision:1,data:{title:'برنامهٔ اول',startTime:'08:00',endTime:'15:00',weekdays:[6]}},
  {id:'assignment-a',type:'hr_assignment',data:{memberId:'employee',shiftId:'shift-a'}},
  {id:'shift-b',type:'hr_shift',revision:3,data:{title:'برنامهٔ دوم',startTime:'09:30',endTime:'17:30',breakMinutes:45,weekdays:[6,0],holidays:['2026-12-10']}},
 ]},onSaved:async()=>{refreshed++},onBack(){}});
 t=await settle();
 assert.equal(nodes(t).filter(n=>n.type==='button'&&text(n)==='ویرایش برنامه').length,1);
 button(t,'ویرایش برنامه').props.onClick();t=tree();
 const scheduleForm=()=>nodes(tree()).find(node=>node.type==='form');
 assert.equal(nodes(scheduleForm()).find(n=>n.type==='input'&&n.props.value==='برنامهٔ دوم')?.props.required,true);
 const saturdayStart=()=>nodes(scheduleForm()).find(n=>n.props['aria-label']==='شنبه startTime');
 assert.equal(saturdayStart().props.value,'09:30');
 saturdayStart().props.onChange({target:{value:'10:00'}});
 scheduleForm().props.onSubmit({preventDefault(){}});
 t=await settle();
 const edit=JSON.parse(calls.find(c=>c.options.method==='POST').options.body);
 assert.equal(edit.recordId,'shift-b');
 assert.equal(edit.revision,3);
 assert.equal(edit.startTime,'10:00');
 assert.deepEqual(edit.weekdays,[6,0]);
 assert.deepEqual(edit.holidays,['2026-12-10']);
 assert.equal(edit.dayRules.find(rule=>rule.weekday===6).breakMinutes,45);
 assert.equal(refreshed,1);
 button(t,'تخصیص برنامه').props.onClick();
 const assignmentForm=()=>nodes(tree()).find(node=>node.type==='form');
 const selects=()=>nodes(assignmentForm()).filter(node=>node.type==='select');
 selects()[0].props.onChange({target:{value:'employee'}});
 selects()[1].props.onChange({target:{value:'shift-b'}});
 for(const [label,date] of [['از تاریخ *','2026-11-30'],['تا تاریخ *','2026-12-20']]){
  nodes(assignmentForm()).find(node=>node.props.label===label).props.onChange(date);
 }
 assignmentForm().props.onSubmit({preventDefault(){}});
 await settle();
 const assignment=JSON.parse(calls.filter(c=>c.options.method==='POST').at(-1).options.body);
 assert.equal(assignment.mode,'assignment');
 assert.deepEqual([assignment.memberId,assignment.shiftId,assignment.start,assignment.end],['employee','shift-b','2026-11-30','2026-12-20']);
 assert.ok(assignment.notes.trim(),'Hidden blank form fields never override the audit note');
 assert.equal(refreshed,2);
 t=tree();button(t,'حذف برنامه').props.onClick();
 assert.equal(calls.filter(c=>c.options.method==='POST').length,2);
 confirmDelete=true;
 button(t,'حذف برنامه').props.onClick();
 t=await settle();
 const deletion=JSON.parse(calls.filter(c=>c.options.method==='POST').at(-1).options.body);
 assert.deepEqual([deletion.mode,deletion.recordId,deletion.revision],['shift_delete','shift-b',3]);
 assert.equal(refreshed,3);
 t=tree();button(t,'تقویم تعطیلی‌ها').props.onClick();t=tree();
 assert.ok(nodes(t).some(n=>n.type.name==='leaf'&&n.props.onSave&&n.props.today),'HR reaches the holiday calendar from attendance');
 let holiday;
 reset(PersonnelHolidays,{records:[],today:'2026-11-23',busy:false,onSave:async fields=>{holiday=fields;return true;}});
 t=tree();assert.match(text(t),/۲۶ روز تعطیل رسمی/);
 nodes(t).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 assert.equal(holiday.holidayYear,1405);assert.equal(holiday.holidayEffective,'2026-11-23');
 assert.equal(holiday.holidaySource,holidayData.officialCalendar1405.source);
 console.log('payroll-approved-ui: PASS — approvals, role menus and Saturday-first shift with stable weekday IDs and Friday off');
})().catch(e=>{console.error(e);process.exitCode=1});
