const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.env.CARTABLE_QA_DIR||path.join(root,'../cartable-runtime-preview'));fs.mkdirSync(out,{recursive:true});
const {build:stationBuild}=JSON.parse(fs.readFileSync(path.join(root,'public/attendance-station/version.json'),'utf8'));
const qrDecoderDir=path.dirname(require.resolve('@zxing/library/package.json',{paths:[require.resolve('@zxing/browser')]}));
const pdfObjects=[
 '<< /Type /Catalog /Pages 2 0 R >>',
 '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
 ...['0 0 1 rg','1 0 0 rg'].map((color,index)=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 180] /Resources << >> /Contents '+(5+index)+' 0 R >>'),
 ...['0 0 1 rg','1 0 0 rg'].map(color=>{const stream=color+' 0 0 120 180 re f';return '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream';})
];
let samplePdf='%PDF-1.7\n';
const pdfOffsets=pdfObjects.map((object,index)=>{const offset=samplePdf.length;samplePdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';return offset;});
samplePdf+='xref\n0 7\n0000000000 65535 f \n'+pdfOffsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Root 1 0 R /Size 7 >>\nstartxref\n'+samplePdf.length+'\n%%EOF\n';
(async()=>{
 const entry=path.join(out,'fixture.tsx');fs.writeFileSync(entry,String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {TasksPanel} from '${root.replaceAll('\\','/')}/components/trace/tasks-panel.tsx';import {RoleTaskTools} from '${root.replaceAll('\\','/')}/components/trace/role-task-tools.tsx';import {PersonnelPanel} from '${root.replaceAll('\\','/')}/components/trace/personnel-panel.tsx';import {BoothIntakeLink} from '${root.replaceAll('\\','/')}/components/trace/booth-intake-link.tsx';import {EventDirectory} from '${root.replaceAll('\\','/')}/components/trace/event-directory.tsx';import '${root.replaceAll('\\','/')}/app/events/events.css';
import {ProjectDailyWork} from '${root.replaceAll('\\','/')}/components/trace/project-daily-work.tsx';
import {ServiceContractsPanel} from '${root.replaceAll('\\','/')}/components/trace/service-contracts-panel.tsx';
import {DailyWorkPanel} from '${root.replaceAll('\\','/')}/app/admin/daily-work/daily-work-panel.tsx';
import {BrowserQRCodeReader} from '${root.replaceAll('\\','/')}/node_modules/@zxing/browser/esm/index.js';
import {DecodeHintType} from '${qrDecoderDir.replaceAll('\\','/')}/esm/index.js';
import {exhibitionVCard} from '${root.replaceAll('\\','/')}/lib/exhibition-contract.ts';
import {roleProfiles} from '${root.replaceAll('\\','/')}/lib/role-profiles.ts';
import {RoleTestingPanel} from '${root.replaceAll('\\','/')}/components/trace/role-testing-panel.tsx';
import {EmployeeHome} from '${root.replaceAll('\\','/')}/components/trace/employee-home.tsx';
import {employeeWorkspaces} from '${root.replaceAll('\\','/')}/lib/employee-workspaces.ts';
import {LayoutAccountProvider,WorkspaceBackButton} from '${root.replaceAll('\\','/')}/components/trace/program-workspace.tsx';
import {salesEventEntry} from '${root.replaceAll('\\','/')}/lib/sales-manager-navigation.ts';
import {directSalesView} from '${root.replaceAll('\\','/')}/lib/sales-navigation.ts';
import {TestSalesOrdersPanel} from '${root.replaceAll('\\','/')}/app/admin/test-sales-orders/test-sales-orders-panel.tsx';
import {AttendanceStations} from '${root.replaceAll('\\','/')}/components/trace/attendance-stations.tsx';
import {MaterialSelect} from '${root.replaceAll('\\','/')}/components/trace/material-select.tsx';
import {MaterialPassport} from '${root.replaceAll('\\','/')}/components/trace/material-passport.tsx';
const nativeFetch=window.fetch.bind(window),roles=[['custodian','اموال‌دار'],['personnel-hr','مسئول اداری'],['central-store','مسئول انبار'],['quality','کنترل کیفیت'],['production','مسئول تولید'],['hospital-sales','کارشناس فروش بیمارستانی']],navigation:any[]=[],calls:any[]=[];let active=roles[0],personal=false,leaveMode=false,boothShortcut=true,fieldFlow=false,eventManager=false;
import {ExhibitionCatalogs} from '${root.replaceAll('\\','/')}/app/exhibition/[event]/[card]/exhibition-catalogs.tsx';import '${root.replaceAll('\\','/')}/app/exhibition/[event]/[card]/exhibition-public.css';
const leave:any={id:'leave-1',type:'hr_request',revision:4,reviewers:['me'],data:{kind:'leave',state:'manager',memberId:'worker',createdBy:'local:worker',leaveType:'annual',hourly:true,start:'2026-11-30',end:'2026-11-30',startTime:'09:30',endTime:'11:00',minutes:90,description:'همراهی یکی از اعضای خانواده'}};
const boothEvent={id:'event-test',revision:1,name:'نمایشگاه نمونه',brief:'غرفه تست',place:'تهران',managerName:'مسئول',team:['me'],start:'2026-11-29',end:'2026-11-30'};
const secondBooth={...boothEvent,id:'event-test-second',name:'نمایشگاه دوم'};
let boothSupervisor=false,checkingLeadReport=false,failReportDetail=false;
const reportLead={id:'lead-one',creator:'a',person:'نیلوفر صادقی',company:'مرکز سپید',topic:'اکسیژن‌ساز',status:'follow',referred:true,invoiced:false};
const reportCreated='2026-12-04T09:00:00Z';
const eventPeople=[{id:'event-owner',name:'سارا کریمی',unit:'فروش'},{id:'booth-worker',name:'علی رستمی',unit:'بازاریابی'}];
let eventSaved:any,visitSaved:any,projectReport:any;
const work={id:'work-1',unitId:'unit-1',unitTitle:'تجهیز اول',description:'مونتاژ همین قطعه',memberId:'me',memberName:'کارگر آزمون',day:'2026-11-30',state:'open',target:null,reports:[]};
const exhibitPoint={latitude:35.7461,longitude:51.3744};
const fieldRecord:any={id:'field-1',type:'hr_request',revision:1,reviewers:['me'],data:{kind:'field_work',state:'field_planned',memberId:'me',start:'2026-11-30',description:'حضور در غرفه',fieldPlaces:{start:'نمایشگاه نمونه',end:'نمایشگاه نمونه',startPoint:exhibitPoint,endPoint:exhibitPoint}}};
const leaveTask={id:'duty-leave',assignee:'me',supervisor:'boss',state:'open',revision:1,due:'2026-12-02',data:{title:'بررسی مرخصی',sourceSection:'personnel',sourceId:'leave-1',recordId:'leave-1',personnelWorkflow:true,personnelLeaveReview:true}};
const works=[{id:'first',title:'بررسی انتقال قالب بدنه دستگاه',sourceId:'AM-000123',section:'assets',target:'asset-1'},{id:'second',title:'پیگیری رسید دستگاه تست',sourceId:'AM-000124',section:'assets',target:'asset-2'},{id:'long',title:'تسویه اموال و بررسی کالای دارای توضیحات طولانی برای کنترل نمایش متن و حفظ دکمه در صفحه موبایل',sourceId:'ABC'.repeat(28),section:'assets',target:'asset-3'}];
const base=()=>({accountId:'fixture',memberId:'me',isAdmin:false,profileReview:personal?null:{id:active[0],title:active[1]},positionWork:personal?[]:works,positionWorkHasMore:false,notifications:[],managementNotifications:[],definitions:[],ownPositions:[],starterInstalled:true,members:[],tasks:leaveMode?(leave.data.state==='manager'?[leaveTask]:[]):personal?[{id:'duty-1',assignee:'me',supervisor:'boss',state:'open',revision:1,due:'2026-01-01',data:{title:'بررسی مدارک مال',sourceSection:'assets',sourceId:'asset-1',instructions:'مدارک پرونده را بررسی کنید.',history:[]}}]:[],receiptNotesAvailable:true,canPurchaseServices:false});
window.fetch=async(input:any,options:any={})=>{const url=new URL(String(input),location.origin);if(!url.pathname.startsWith('/api/'))return nativeFetch(input,options);calls.push({url:url.pathname+url.search,method:options.method||'GET',body:options.body?JSON.parse(options.body):undefined});let data:any={};if(url.pathname==='/api/tasks'&&url.searchParams.get('view')==='process-history')data={rows:[{id:'history1',process:'task:duty',date:'2026-01-01T12:00:00Z',status:'در انتظار بررسی',waiting:true,title:'درخواست ارسالی نمونه',section:'assets',target:'asset-1',reference:'AM-000123'}]};else if(url.pathname==='/api/tasks')data=base();else if(url.pathname==='/api/personnel'){
 if(fieldFlow){
  if(options.method==='POST'){
   const {mode}=JSON.parse(options.body);
   fieldRecord.data.state=mode==='field_start'?'field_running':'manager';fieldRecord.revision++;
   data={saved:true,id:fieldRecord.id};
  }else data={accountId:'local:me',me:'me',admin:false,today:'2026-11-30',roles:[],records:[fieldRecord],members:[]};
 }else if(options.method==='POST'){leave.data.state='hr';leave.revision++;leave.reviewers=['hr'];data={saved:true,id:leave.id};}
 else data={accountId:'local:me',me:'me',admin:false,roles:[],records:[leave],members:[{id:'worker',name:'کارمند نمونه'}]};
}else if(url.pathname==='/api/project-work'){
 if(options.method==='POST'){projectReport=JSON.parse(options.body);data={saved:true};}
 else{
  check(url.searchParams.get('projectId')==='build:project-1','Cartable selects the exact project');
  data={me:'me',projects:[{id:'build:project-1',revision:projectReport?3:2,data:{title:'پروژهٔ ساخت آزمون',customer:'مشتری آزمون',units:[{id:'unit-1'}],due:'2026-12-01',dailyWorks:[projectReport?{...work,state:'done'}:work,{...work,id:'work-2',description:'کار مجاور'}]}}]};
 }
}else if(url.pathname==='/api/material-photos'&&url.searchParams.get('view')==='thumbnail-index'){
 data={photos:url.searchParams.getAll('materialId').includes('material:photo')?[{materialId:'material:photo',photoId:'material-photo:fixture'}]:[]};
}else if(url.pathname==='/api/material-files'||url.pathname==='/api/material-photos')data={files:[]};
else if(url.pathname==='/api/events'){
 const search=url.searchParams.get('search');
 if(search)data={people:eventPeople.filter(person=>person.name.includes(search))};
 else if(options.method==='POST'){
  const command=JSON.parse(options.body);
  if(command.mode==='visit'){
   visitSaved=command;
   return Response.json({id:command.id,draft:true});
  }
  eventSaved={...boothEvent,...command,id:command.event,managerName:eventPeople[0].name,cardToken:'11111111-1234-4234-8234-123456789abc',eventCardToken:command.publicSettings.enabled?'12345678-1234-4234-8234-123456789abc':undefined,publicSettings:{...command.publicSettings,catalogs:[]}};
  data={id:eventSaved.id};
 }else if(url.searchParams.get('leadReport')==='1')data={staff:[{id:'a',name:'سارا احمدی'},{id:'b',name:'علی رضایی'}],leads:
  url.searchParams.get('event')===secondBooth.id?[]:[reportLead,{...reportLead,id:'lead-two',person:'آرش تهرانی',company:'بیمارستان آفتاب',status:'draft',referred:false}]};
 else if(url.searchParams.get('visit')===reportLead.id){
  if(failReportDetail)return Response.json({error:'دریافت آزمایشی جزئیات انجام نشد.'},{status:503});
  data={supervise:true,members:[],me:'me',visits:[{id:reportLead.id,revision:1,created:reportCreated,updated:reportCreated,
   data:{person:reportLead.person,company:reportLead.company,subject:reportLead.topic,draft:false,presented:true,
    phone:'09120000000',phoneCountry:'IR',city:'تهران',position:'مدیر خرید',specialty:'تجهیزات پزشکی',roles:'تصمیم‌گیر خرید',note:'یادداشت بازدید غرفه'},
   progress:{stage:'نیازسنجی',owner:'کارشناس فروش',next:'ارسال پیش‌فاکتور',due:'2026-12-06',last:'نیاز مشتری ثبت شد',
    history:[{at:reportCreated,name:'کارشناس فروش',notes:'تماس اول انجام شد'}]}
  }]};
 }
 else if(url.searchParams.has('reportDay'))data={day:'2026-12-04',summary:{visits:1,drafts:0,presented:0},count:1,page:1,pages:1,
  visits:[{id:'today-visit',created:'2026-12-04T09:00:00Z',data:{person:'بازدید ثبت‌شده امروز'}}]};
 else if(url.searchParams.has('event'))data={supervise:eventManager,members:[],me:'me',visits:[],drafts:[],workAccount:'local:me'};
 else data={manager:eventManager,events:checkingLeadReport?[boothEvent,secondBooth]:eventSaved?[eventSaved]:boothShortcut?[{...boothEvent,canManageBooth:boothSupervisor}]:[],workAccount:'local:me'};
}else if(url.pathname==='/api/tasks/files')data={files:[]};else if(url.pathname==='/api/tasks/guide')data={accountId:'fixture',at:new Date().toISOString(),steps:['مدارک را بررسی کنید.'],checks:[],humanChecks:[],submitChecks:[],completion:'ثبت در فرم مربوط',evidence:'مدرک',nextQuestion:''};else if(url.pathname==='/api/inbox')data=url.searchParams.get('view')==='directory'?{me:'me',people:[{id:'co-worker',name:'حسن رهنما',positions:['اموال‌دار','مسئول فنی'],avatarUrl:'/brand/nafasyar-icon.svg'},{id:'someone-else',name:'کاربر دیگر',positions:[]}],positions:[]}:{me:'me',threads:[],summary:{unread:0,overdue:0,review:0}};return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});};
const app=createRoot(document.getElementById('root')!),render=(key:string)=>app.render(<TasksPanel key={key} demo={false} onNavigate={(...args)=>{
 navigation.push(args);
 if(leaveMode&&args[0]==='personnel')app.render(<PersonnelPanel targetId={args[1]} onBack={()=>render('leave-return')}/>);
 }}/>),sleep=(ms=25)=>new Promise(r=>setTimeout(r,ms)),wait=async(test:()=>any)=>{for(let i=0;i<200;i++){const value=test();if(value)return value;await sleep()}throw Error('UI timeout')},check=(v:any,msg:string)=>{if(!v)throw Error(msg)},button=(text:string)=>Array.from(document.querySelectorAll('button')).find((b:any)=>b.textContent?.trim()===text&&b.getBoundingClientRect().width>0) as HTMLButtonElement;
window.addEventListener('error',(e:any)=>{(window as any).fixtureError=e.message;});
(async()=>{const layouts:any[]=[];
const photoChoices=[
 {id:'material:photo',code:'11',name:'فیلتر نمونه'},
 {id:'material:no-photo',code:'22',name:'اورینگ نمونه'},
];
let selectedMaterial='';
app.render(<><MaterialSelect choices={photoChoices} onChange={id=>{selectedMaterial=id}} value=""/>
 <MaterialPassport material={{...photoChoices[0],unit:'عدد'}}/></>);
const materialSearch=await wait(()=>document.querySelector<HTMLInputElement>('input[role=combobox]'));
materialSearch.focus();
const thumb=await wait(()=>document.querySelector<HTMLButtonElement>('.material-select-row .material-thumbnail'));
check(document.querySelectorAll('.material-select-row .material-thumbnail').length===1,'Only registered material images appear');
check(calls.some(c=>c.url.includes('materialId=material%3Aphoto')&&c.url.includes('materialId=material%3Ano-photo')),'Product photo lookup is batched');
thumb.click();
const photoDialog=await wait(()=>document.querySelector<HTMLDialogElement>('.material-photo-dialog[open]'));
const original=photoDialog.querySelector('img')!;
await wait(()=>original.naturalWidth>0);
check(!original.src.includes('thumb=1')&&selectedMaterial===''&&photoDialog.textContent?.includes('فیلتر نمونه'),'Thumbnail opens the original without selecting the material');
photoDialog.querySelector('button')!.click();
await wait(()=>!document.querySelector('.material-photo-dialog[open]')&&document.querySelector('[role=listbox]'));
button('مشاهده شناسنامه کالا').click();
const passportThumb=await wait(()=>document.querySelector<HTMLButtonElement>('[aria-label="شناسنامه کالا"] .material-thumbnail'));
passportThumb.click();
const passportPhoto=await wait(()=>document.querySelector<HTMLDialogElement>('.material-photo-dialog[open]'));
passportPhoto.querySelector('button')!.click();
await wait(()=>!document.querySelector('.material-photo-dialog[open]'));
for(const role of roles){active=role;render(role[0]);await wait(()=>document.querySelectorAll('.cartable-row').length===3&&document.querySelector('.cartable-role')?.textContent?.includes(role[1]));await sleep(60);check(document.querySelectorAll('.cartable-tabs button').length===3,'Exactly three work status tabs: '+document.querySelectorAll('.cartable-tabs button').length+'; runtime='+(window as any).fixtureError+'; html='+document.getElementById('root')!.innerHTML.slice(0,1500));check(document.documentElement.scrollWidth<=innerWidth+1,'Horizontal overflow in '+role[0]);for(const b of Array.from(document.querySelectorAll('.cartable-open')) as HTMLElement[]){const r=b.getBoundingClientRect();check(r.left>=0&&r.right<=innerWidth+1,'Open action clipped');}const main=document.querySelector('.cartable-main')!.getBoundingClientRect();layouts.push({role:role[0],width:innerWidth,main:main.toJSON()});(document.querySelector('.cartable-open') as HTMLButtonElement).click();check(JSON.stringify(navigation.at(-1))===JSON.stringify(['assets','asset-1']),'Exact authorized work target');
const input=document.querySelector('[aria-label="جست‌وجو در کارها"]') as HTMLInputElement,setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;setter.call(input,'۰۰۰۱۲۴');input.dispatchEvent(new Event('input',{bubbles:true}));await wait(()=>document.querySelectorAll('.cartable-row').length===1);setter.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));await wait(()=>document.querySelectorAll('.cartable-row').length===3);
button('در انتظار دیگران').click();await wait(()=>document.querySelector('.process-history .cartable-row'));check(!document.querySelector('.cartable-row-due.late'),'An old history event must not become an overdue task');button('سوابق').click();await wait(()=>document.querySelector('.cartable-list-tools strong')?.textContent==='سوابق کارها');button('پیام‌ها').click();await wait(()=>document.querySelectorAll('.direct-chat .inbox-thread').length===2);
const contactSearch=document.querySelector('.direct-chat input[type=search]') as HTMLInputElement;
setter.call(contactSearch,'مسئول فني');contactSearch.dispatchEvent(new Event('input',{bubbles:true}));
await wait(()=>document.querySelectorAll('.direct-chat .inbox-thread').length===1);
const match=document.querySelector('.direct-chat .inbox-thread')!;
check(match.textContent?.includes('حسن رهنما')&&match.textContent.includes('اموال‌دار'),'Match displays the account name and both roles');
check(match.querySelector('img')?.getAttribute('src')==='/brand/nafasyar-icon.svg','Profile photo appears in contacts');
check(calls.some(c=>c.url==='/api/inbox?view=directory&channel=direct'),'Direct messages use the account directory');
button('بازگشت به کارها').click();await wait(()=>document.querySelectorAll('.cartable-row').length===3);
}
personal=true;render('personal');await wait(()=>document.querySelector('.cartable-row h3')?.textContent==='بررسی مدارک مال');(document.querySelector('.cartable-open') as HTMLButtonElement).click();await wait(()=>document.querySelector('[role="dialog"]'));check(!!button('باز کردن بخش مرتبط'),'Existing domain form remains accessible from task details');button('باز کردن بخش مرتبط').click();await wait(()=>!document.querySelector('[role="dialog"]'));check(JSON.stringify(navigation.at(-1))===JSON.stringify(['assets','asset-1']),'Personal task opens the existing source form');check(!calls.some(c=>c.method==='POST'),'Browsing, searching and opening work must not save data');check(!(window as any).fixtureError,(window as any).fixtureError||'');personal=false;active=roles[0];const reads=calls.filter(c=>c.url==='/api/tasks').length;app.render(<RoleTaskTools key="tools" accountId="fixture" profileId="custodian" onNavigate={(...args)=>navigation.push(args)}/>);await wait(()=>document.querySelector('.role-task-tools summary'));await sleep(100);check(calls.filter(c=>c.url==='/api/tasks').length===reads,'Collapsed profile tools fetched full task data');(document.querySelector('.role-task-tools summary') as HTMLElement).click();await wait(()=>button('یادداشت‌های دریافت کالا'));check(!button('نظارت مدیریتی')&&!button('تحویل خرید و خدمات'),'Profile tools leaked capabilities');button('یادداشت‌های دریافت کالا').click();check(JSON.stringify(navigation.at(-1))===JSON.stringify(['tasks','role-tools:receipt-notes']),'Profile tool route lost');const oldTools=document.querySelector('.role-task-tools');app.render(<RoleTaskTools key="mismatch" accountId="fixture" profileId="other-role" onNavigate={()=>{}}/>);await wait(()=>document.querySelector('.role-task-tools')!==oldTools&&document.querySelector('.role-task-tools summary'));(document.querySelector('.role-task-tools summary') as HTMLElement).click();await wait(()=>document.querySelector('.role-task-tools [role="alert"]'));check(!button('یادداشت‌های دریافت کالا'),'Stale role response exposed tools');render('final');await wait(()=>document.querySelectorAll('.cartable-row').length===3);await sleep(80);
personal=true;leaveMode=true;
const rootNode=document.getElementById('root')!;
if(innerWidth<=560)rootNode.style.maxWidth='360px';
render('leave-task');
await wait(()=>document.querySelector('.cartable-row h3')?.textContent==='بررسی مرخصی');
const beforeLeave=calls.length;
(document.querySelector('.cartable-open') as HTMLButtonElement).click();
await wait(()=>button('تأیید مرخصی'));
check(JSON.stringify(navigation.at(-1))===JSON.stringify(['personnel','leave-1']),'Leave task opens the exact request');
check(!document.querySelector('[role="dialog"]')&&!calls.slice(beforeLeave).some(c=>c.url.startsWith('/api/tasks/files')),'Leave task must bypass the generic task modal');
check(document.querySelectorAll('form').length===1&&!!button('رد درخواست'),'Single decision form includes both actions');
const review=document.querySelector('.leave-review')!;
const frame=rootNode.getBoundingClientRect();
check(review.textContent?.includes('کارمند نمونه')&&review.textContent?.includes('09:30'),'Employee and hourly time shown in review');
check(document.documentElement.scrollWidth<=innerWidth+1,'Leave review must fit a phone viewport');
for(const label of ['تأیید مرخصی','رد درخواست']){
 const rect=button(label).getBoundingClientRect();
 check(rect.left>=frame.left-1&&rect.right<=frame.right+1&&rect.height>=44,'Decision button is clipped or too small: '+label);
}
const note=document.querySelector('.leave-review textarea') as HTMLTextAreaElement;
Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(note,'تأیید مدیر مستقیم');
note.dispatchEvent(new Event('input',{bubbles:true}));
button('تأیید مرخصی').click();
await wait(()=>review.querySelector('[role="status"]')?.textContent?.includes('برای بررسی اداری'));
const written=calls.filter(c=>c.method==='POST');
check(written.length===1&&written[0].url==='/api/personnel'&&written[0].body.mode==='approve'&&written[0].body.recordId==='leave-1'&&written[0].body.revision===4,'Approval must submit one domain decision for the visible revision');
check(!button('تأیید مرخصی'),'A completed decision must not stay actionable');
button('بازگشت به کارتابل').click();
await wait(()=>document.querySelector('.cartable-container')&&!document.querySelector('.cartable-row'));
check(document.querySelectorAll('.cartable-row').length===0,'Returning to cartable removes completed request');
fieldFlow=true;
Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(success:any)=>success({
 coords:{latitude:35.7461,longitude:51.3744,accuracy:9},timestamp:Date.now(),
})}});
app.render(<PersonnelPanel key="field" targetId="field-1"/>);
await wait(()=>button('ثبت شروع و موقعیت'));
button('ثبت شروع و موقعیت').click();
await wait(()=>button('ثبت پایان و موقعیت'));
button('ثبت پایان و موقعیت').click();
await wait(()=>document.querySelector('.hr-field-work [role="status"]')?.textContent?.includes('تأیید مدیر'));
const fieldWrites=calls.filter(c=>c.body?.mode==='field_start'||c.body?.mode==='field_end');
check(fieldWrites.length===2&&fieldWrites[0].body.revision===1&&fieldWrites[1].body.revision===2&&fieldWrites.every(c=>c.body.position.latitude===35.7461),'Start and finish send a fresh GPS point for the exact record revision');
const realAttendanceFetch=window.fetch;
const punch:any={id:'ui-entry',revision:4,type:'hr_punch',reviewers:[],data:{memberId:'attendance-worker',day:'2026-11-30',direction:'in',at:'2026-11-30T04:30:00Z',state:'published',history:[]}};
let attendanceRole='hr',attendanceWrite:any;
window.fetch=async(input,options={})=>{
 const attendancePath=new URL(String(input),location.origin).pathname;
 if(attendancePath==='/api/personnel/onboarding')return Response.json({people:[]});
 if(attendancePath!=='/api/personnel')return realAttendanceFetch(input,options);
 if(options.method==='POST'){
  attendanceWrite=JSON.parse(String(options.body));
  const previousAt=punch.data.at,newAt=new Date(attendanceWrite.at).toISOString();
  punch.revision++;punch.data.at=newAt;punch.data.originalAt=previousAt;
  punch.data.history.push({mode:'punch_edit',at:'2026-11-30T10:00:00Z',name:'مسئول اداری نمونه',notes:attendanceWrite.notes,previousAt,newAt});
  return Response.json({saved:true,id:punch.id});
 }
 return Response.json({accountId:'local:attendance-admin',me:'attendance-admin',roles:[attendanceRole],start:'2026-11-01',end:'2026-11-30',today:'2026-11-30',records:[punch,{id:'employee-report',type:'hr_employee',data:{memberId:'attendance-worker',name:'کارمند نمونه',state:'active'},reviewers:[]}],members:[{id:'attendance-worker',name:'کارمند نمونه'}],summaries:[],balances:[],contractAlerts:[],device:{message:'تردد ثبت‌شده'}});
};
const attendanceErrors:string[]=[];
const attendanceError=(event:ErrorEvent)=>attendanceErrors.push(event.message);
window.addEventListener('error',attendanceError);
app.render(<PersonnelPanel key="admin-attendance" targetId="hr-admin:"/>);
const openAttendance=await wait(()=>button('گزارش تردد و کارکرد')).catch(()=>{throw Error('Missing HR attendance button: '+attendanceErrors.join(', ')+' '+document.body.textContent?.slice(0,800))});
openAttendance.click();
await wait(()=>button('اصلاح ساعت')).catch(()=>{throw Error('Missing attendance report: '+attendanceErrors.join(', ')+' '+document.body.textContent?.slice(0,800))});
(await wait(()=>button('اصلاح ساعت'))).click();
const timeInput=await wait(()=>document.querySelector<HTMLInputElement>('[role="dialog"] input[type="time"]'));
check(timeInput.value==='08:00:00'||timeInput.value==='08:00','Existing punch prefills Tehran time');
Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(timeInput,'08:30');
timeInput.dispatchEvent(new Event('input',{bubbles:true}));
const reasonInput=await wait(()=>document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea'));
Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(reasonInput,'طبق دفتر ورود شرکت');
reasonInput.dispatchEvent(new Event('input',{bubbles:true}));
button('تأیید و ثبت').click();
await wait(()=>attendanceWrite&&document.body.textContent?.includes('ساعت قبلی')&&document.body.textContent?.includes('طبق دفتر ورود شرکت'));
check(attendanceWrite.mode==='punch_edit'&&attendanceWrite.recordId==='ui-entry'&&attendanceWrite.revision===4&&attendanceWrite.at==='2026-11-30T08:30:00+03:30','Report edits only the chosen revision with the reason and Tehran time');
(await wait(()=>button('بازگشت به مسئول اداری'))).click();
await wait(()=>button('گزارش تردد و کارکرد'));
attendanceRole='payroll';
app.render(<PersonnelPanel key="readonly-attendance" targetId="management:attendance"/>);
await wait(()=>document.querySelector('tbody')?.textContent?.includes('کارمند نمونه'));
check(!button('اصلاح ساعت'),'Payroll attendance stays read-only');
window.removeEventListener('error',attendanceError);
window.fetch=realAttendanceFetch;
app.render(<ProjectDailyWork workersOnly targetId="project-daily:build:project-1:work-1"/>);
await wait(()=>button('ثبت نتیجه کار روزانه'));
check(!document.body.textContent?.includes('کار مجاور'),'Only the chosen daily-work record opens');
button('ثبت نتیجه کار روزانه').click();
const minutes=await wait(()=>document.querySelector('.review-card form input[type=number],form.review-card input[type=number]')) as HTMLInputElement;
Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(minutes,'45');
minutes.dispatchEvent(new Event('input',{bubbles:true}));
button('ثبت گزارش و تکمیل کار').click();
await wait(()=>[...document.querySelectorAll('[role=status]')].some(el=>el.textContent?.includes('کار روزانه تکمیل شد')));
check(projectReport?.workId==='work-1'&&projectReport?.projectId==='build:project-1'&&projectReport?.result==='done'&&projectReport?.minutes===45,'The form submits its selected work and actual minutes');
app.render(<BoothIntakeLink accountId="local:me"/>);
await wait(()=>document.querySelector('a[href="/events?booth=1"]'));
boothShortcut=false;window.dispatchEvent(new Event('focus'));
await wait(()=>!document.querySelector('a[href="/events?booth=1"]'));
boothShortcut=true;history.replaceState(null,'','/events?booth=1');
app.render(<EventDirectory/>);
await wait(()=>button('ثبت بازدید جدید'));
check(!!document.querySelector('.exhibition-new-visit'),'Single eligible booth opens its personal home');
button('ثبت بازدید جدید').click();
await wait(()=>document.querySelector('.exhibition-editor .exhibition-phone-country'));
check(!!document.querySelector('.exhibition-booth [aria-label="ثبت بازدید"]'),'Personal booth home opens the lead intake form');
check(document.documentElement.scrollWidth<=innerWidth+1,'Booth intake must fit on mobile');
const countryButton=document.querySelector<HTMLButtonElement>('.exhibition-phone-country')!;
const phoneInput=document.querySelector<HTMLInputElement>('.exhibition-phone-number input')!;
const setVisitInput=(field:HTMLInputElement,value:string)=>{
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);
 field.dispatchEvent(new Event('input',{bubbles:true}));
};
check(countryButton.textContent?.includes('ایران')&&countryButton.textContent.includes('+98'),'Iran is the default dialing country');
countryButton.click();
const countrySearch=await wait(()=>document.querySelector<HTMLInputElement>('.exhibition-phone-search input'));
setVisitInput(countrySearch,'عراق');
const iraq=await wait(()=>document.querySelector<HTMLButtonElement>('.exhibition-phone-options button')?.textContent?.includes('+964')&&document.querySelector<HTMLButtonElement>('.exhibition-phone-options button'));
check(document.querySelectorAll('.exhibition-phone-options button').length===1,'Country search filters the dialing list');
iraq.click();
await wait(()=>countryButton.textContent?.includes('+964')&&document.activeElement===phoneInput);
setVisitInput(phoneInput,'07701234567');
document.querySelector<HTMLDetailsElement>('.exhibition-editor details')!.open=true;
const presentedLabel=Array.from(document.querySelectorAll('label')).find(label=>label.textContent?.includes('پرزنت انجام شد'))!;
presentedLabel.querySelector<HTMLInputElement>('input')!.click();
(button('ذخیرهٔ بازدید')||button('ذخیرهٔ ناقص')).click();
await wait(()=>visitSaved);
check(visitSaved.fields.phoneCountry==='IQ'&&visitSaved.fields.phone==='07701234567'&&visitSaved.presented,'Booth form submits the selected country and local mobile');
await wait(()=>button('گزارش روزانهٔ من'));
check(!button('گزارش سرنخ‌های نمایشگاه'),'A booth member has only their personal report');
button('گزارش روزانهٔ من').click();
await wait(()=>document.querySelector('.exhibition-personal-report')?.textContent?.includes('بازدید ثبت‌شده امروز'));
check(calls.some(call=>call.url.includes('reportDay=today')),'Today comes from the server even after the event end date');
boothSupervisor=true;
app.render(<EventDirectory key="booth-supervisor-report"/>);
(await wait(()=>button('گزارش سرنخ‌های نمایشگاه'))).click();
await wait(()=>document.querySelector('.exhibition-lead-table'));
const teamReport=document.querySelector<HTMLElement>('.exhibition-lead-report')!;
check(!Array.from(teamReport.querySelectorAll('label')).some(label=>label.textContent?.startsWith('رویداد')),'A booth supervisor sees only their event');
const reportSearches=teamReport.querySelectorAll<HTMLInputElement>('input[type=search]');
setVisitInput(reportSearches[1],'احمدي');
await wait(()=>teamReport.querySelector('.exhibition-lead-roster-list')?.textContent?.includes('۲'));
teamReport.querySelector<HTMLButtonElement>('.exhibition-lead-roster-list button')!.click();
setVisitInput(reportSearches[0],'سپيد');
await wait(()=>teamReport.querySelectorAll('tbody tr').length===1&&teamReport.textContent?.includes('نیلوفر صادقی'));
const salesStatus=teamReport.querySelector('select')!;
salesStatus.value='follow';salesStatus.dispatchEvent(new Event('change',{bubbles:true}));
check(!calls.some(call=>call.url.includes('&visit=')),'Summary does not request full visits');
failReportDetail=true;
(await wait(()=>button('مشاهده'))).click();
const detailError=await wait(()=>teamReport.querySelector<HTMLButtonElement>('[role=alert] button'));
failReportDetail=false;
detailError.click();
const fullLead=await wait(()=>teamReport.querySelector('.exhibition-lead-detail-panel'));
for(const value of ['09120000000','تهران','مدیر خرید','تصمیم‌گیر خرید','اکسیژن‌ساز','یادداشت بازدید غرفه','ارسال پیش‌فاکتور','تماس اول انجام شد']){
 check(fullLead.textContent?.includes(value),'Expanded report includes '+value);
}
check(document.documentElement.scrollWidth<=innerWidth+1,'Team lead report fits the booth screen');
checkingLeadReport=true;eventManager=true;history.replaceState(null,'','/events');
app.render(<EventDirectory key="sales-lead-report" entry="visits"/>);
(await wait(()=>button('گزارش سرنخ‌های نمایشگاه'))).click();
const reportEvent=await wait(()=>document.querySelector<HTMLSelectElement>('.exhibition-lead-report select'));
reportEvent.value=secondBooth.id;reportEvent.dispatchEvent(new Event('change',{bubbles:true}));
await wait(()=>document.querySelector('.exhibition-lead-report')?.textContent?.includes('سرنخی با این جست‌وجو پیدا نشد.'));
check(calls.some(call=>call.url.includes('event='+secondBooth.id+'&leadReport=1')),'Sales manager can switch report events');
button('بازگشت به رویداد').click();
(await wait(()=>button('باز کردن بازدیدها'))).click();
await wait(()=>document.querySelector('.exhibition-event-summary')&&document.querySelector('.exhibition-lead-table'));
check(!document.querySelector('[aria-label="غرفهٔ نمایشگاه"]'),'Opening a sales event shows the report in place of the visit list');
const inlineFilter=document.querySelector<HTMLInputElement>('.exhibition-lead-report input[type=search]')!;
setVisitInput(inlineFilter,'سپید');
await wait(()=>document.querySelectorAll('.exhibition-lead-table tbody tr').length===1);
button('مشاهده').click();
(await wait(()=>button('باز کردن پروندهٔ بازدید'))).click();
await wait(()=>button('ارجاع به کارشناس تخصصی'));
check(calls.some(call=>call.url.includes('event='+boothEvent.id+'&visit='+reportLead.id)),'Only the selected visit is loaded for edit or referral');
button('بازگشت به گزارش').click();
await wait(()=>button('باز کردن پروندهٔ بازدید')&&inlineFilter.value==='سپید');
checkingLeadReport=false;
eventManager=true;history.replaceState(null,'','/events');
app.render(<EventDirectory key="event-manager"/>);
await wait(()=>button('تعریف رویداد جدید'));
button('تعریف رویداد جدید').click();
await wait(()=>document.querySelector('input[name="name"]'));
const setEventInput=(field:HTMLInputElement,value:string)=>{
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);
 field.dispatchEvent(new Event('input',{bubbles:true}));
};
setEventInput(document.querySelector('input[name="name"]')!,'نمایشگاه مدیر فروش');
for(const [label,term,choice] of [['مسئول رویداد','کریمی','سارا کریمی · فروش'],['اعضای غرفه','رستمی','علی رستمی · بازاریابی']]){
 const field=document.querySelector('[aria-label="جست‌وجوی '+label+'"]') as HTMLInputElement;
 setEventInput(field,term);
 await wait(()=>button(choice));
 button(choice).click();
}
const settings=document.querySelector('.exhibition-settings')!;
const phones=Array.from(settings.querySelectorAll<HTMLInputElement>('input[type="tel"]'));
check(phones[1].value==='02145715000','Company landline is prefilled');
check(settings.querySelector<HTMLInputElement>('input[type="url"]')?.value==='https://www.nafasyar.com/','Company website is prefilled');
setEventInput(phones[0],'09123456789');
const qrReader=new BrowserQRCodeReader(new Map([[DecodeHintType.PURE_BARCODE,true]]));
async function decodedPrintQr(){
 const symbol=await wait(()=>document.querySelector<SVGSVGElement>('[role=dialog] .expo-print-code svg'));
 const extent=symbol.viewBox.baseVal.width;
 const vector=symbol.cloneNode(true) as SVGSVGElement;
 vector.setAttribute('width',String(extent));vector.setAttribute('height',String(extent));
 const img=new Image(),src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(vector)],{type:'image/svg+xml'}));
 const raster=document.createElement('canvas');
 raster.width=raster.height=extent*3;
 try{img.src=src;await img.decode();raster.getContext('2d')!.drawImage(img,0,0,raster.width,raster.height);}
 finally{URL.revokeObjectURL(src);}
 return qrReader.decodeFromCanvas(raster).getText();
}
(await wait(()=>button('پیش‌نمایش کارت کاتالوگ و تماس'))).click();
await wait(()=>document.querySelector('[role=dialog] .expo-print-code-placeholder'));
check(!document.querySelector('[role=dialog] .expo-print-code svg'),'An unpublished draft has no scannable QR');
check(button('چاپ / ذخیره PDF').disabled,'An unpublished draft cannot be printed');
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .expo-print-card'));
const picked=new DataTransfer();
const samplePdfBlob=await (await nativeFetch('/pdf-fixture')).blob();
const fileInput=settings.querySelector<HTMLInputElement>('input[type="file"]')!;
const largeSelection=new DataTransfer();
largeSelection.items.add(new File([samplePdfBlob,new Uint8Array(11*1024*1024)],'بزرگ.pdf',{type:'application/pdf'}));
fileInput.files=largeSelection.files;
fileInput.dispatchEvent(new Event('change',{bubbles:true}));
(await wait(()=>settings.querySelector<HTMLButtonElement>('button[aria-label="برداشتن بزرگ"]'))).click();
await wait(()=>!settings.querySelector('.exhibition-file-row'));
picked.items.add(new File([samplePdfBlob],'پیش‌نویس.pdf',{type:'application/pdf'}));
fileInput.files=picked.files;
fileInput.dispatchEvent(new Event('change',{bubbles:true}));
const pixel=()=>Array.from(document.querySelector('canvas')!.getContext('2d')!.getImageData(20,20,1,1).data).join(',');
async function checkCatalogPages(){
 const state=await wait(()=>document.querySelector('.exhibition-reader [role="alert"]')?.textContent||((button('بعدی')&&!button('بعدی').disabled)?'ready':''));
 check(state==='ready','Pinned PDF reader loads the actual file: '+state);
 check(pixel()==='0,0,255,255','Real page one rendered');
 button('بعدی').click();
 await wait(()=>button('قبلی')&&!button('قبلی').disabled);
 check(pixel()==='255,0,0,255','Real second page rendered');
}
(await wait(()=>document.querySelector<HTMLButtonElement>('button[aria-label="پیش‌نمایش پیش‌نویس"]'))).click();
await checkCatalogPages();
check(document.querySelector('a[download]')?.getAttribute('href')?.startsWith('blob:'),'A picked PDF can be read locally before saving');
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .exhibition-reader'));
button('برداشتن').click();
await wait(()=>!settings.querySelector('.exhibition-file-row'));
(settings.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
check(document.documentElement.scrollWidth<=innerWidth+1,'Event creation must fit on mobile');
button('ذخیره و نمایش QR عمومی').click();
await wait(()=>document.querySelector('h1')?.textContent==='نمایشگاه مدیر فروش');
check(eventSaved.manager==='event-owner'&&eventSaved.team[0]==='booth-worker'&&eventSaved.publicSettings.enabled&&eventSaved.publicSettings.contact.mobile==='09123456789','Manager creates event with exact searched team and contact settings');
check(!!document.querySelector('a[href^="/events?booth=1&event="]'),'Saved event exposes its booth link');
await wait(()=>document.querySelector('[role=dialog] .expo-print-code svg'));
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .expo-print-card'));
const priorFetch=window.fetch;
const publicCard='/exhibition/'+eventSaved.id+'/'+eventSaved.eventCardToken;
let verifyContact=()=>Promise.resolve(new Response(exhibitionVCard(eventSaved.publicSettings.contact).replace(/\r\n/g,'\n')));
window.fetch=async (input,options)=>{
 const url=new URL(String(input),location.origin);
 if(url.pathname==='/api/events/catalogs'&&url.searchParams.get('event')===eventSaved.id&&url.searchParams.get('catalog')==='sample-catalog')
  return nativeFetch('/pdf-fixture');
 return url.pathname===publicCard+'/asset'&&url.searchParams.get('contact')==='1'
  ?verifyContact()
  :priorFetch(input,options);
};
const validContact=verifyContact;
let failContact:(response:Response)=>void=()=>{};
verifyContact=()=>new Promise<Response>(resolve=>{failContact=resolve;});
(await wait(()=>button('پیش‌نمایش کارت کاتالوگ و تماس'))).click();
check((await decodedPrintQr())===new URL(publicCard,location.origin).href,'The real QR renders while the public contact response is pending');
check(button('چاپ / ذخیره PDF').disabled,'The public link must verify before printing');
failContact(new Response(null,{status:404}));
await wait(()=>document.querySelector('[role=dialog] [role=alert]')?.textContent?.includes('۴۰۴'));
check((await decodedPrintQr())===new URL(publicCard,location.origin).href,'An unavailable contact response keeps the saved QR visible');
check(button('چاپ / ذخیره PDF').disabled,'An unavailable public link cannot be printed');
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .expo-print-card'));
verifyContact=validContact;
(await wait(()=>button('ویرایش کاتالوگ‌ها و اطلاعات تماس'))).click();
await wait(()=>document.querySelector('.exhibition-editor'));
(await wait(()=>button('پیش‌نمایش کارت کاتالوگ و تماس'))).click();
check((await decodedPrintQr())===new URL(publicCard,location.origin).href,'Editor preview scans to the published event');
check(button('چاپ / ذخیره PDF').disabled,'Pending edits must be saved before printing');
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .expo-print-card'));
button('انصراف').click();
await wait(()=>!document.querySelector('.exhibition-editor'));
const appendToBody=document.body.appendChild.bind(document.body);
let printedItems:DOMRect[]=[];
document.body.appendChild=<T extends Node>(child:T):T=>{
 if(child instanceof HTMLIFrameElement&&child.title==='برگهٔ چاپ رویداد'){
  const prepare=child.onload;
  child.onload=event=>{
   child.contentWindow!.print=()=>{
    printedItems=Array.from(child.contentDocument!.querySelectorAll('main .expo-print-card'),card=>card.getBoundingClientRect());
   };
   prepare?.call(child,event);
  };
 }
 return appendToBody(child);
};
(await wait(()=>button('پیش‌نمایش کارت کاتالوگ و تماس'))).click();
check(eventSaved.publicSettings.catalogs.length===0,'The saved event has contact information and zero PDF files');
const printCard=()=>document.querySelector('[role=dialog] .expo-print-card');
for(const [size,count,width,height] of [['روی محصول',4,70,100],['روی میز',2,100,150]] as const){
 printedItems=[];
 (await wait(()=>button(size))).click();
 check((await decodedPrintQr())===new URL(publicCard,location.origin).href,'Both sizes link to the public event card even without a PDF');
 check(printCard()?.textContent?.includes('02145715000')&&printCard()?.textContent?.includes('09123456789'),'The print card shows configured contacts');
 (await wait(()=>{const print=button('چاپ / ذخیره PDF');return print&&!print.disabled&&print;})).click();
 await wait(()=>printedItems.length===count);
 check(printedItems.every(card=>Math.abs(card.width*25.4/96-width)<0.1&&Math.abs(card.height*25.4/96-height)<0.1),'Every print card uses the exact millimeter dimensions');
}
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .expo-print-card'));
eventSaved={...eventSaved,cardToken:undefined,eventCardToken:undefined,publicSettings:{...eventSaved.publicSettings,enabled:false,catalogs:[{id:'sample-catalog',title:'کاتالوگ محصول',filename:'catalog.pdf',size:10}]}};
const oldEventSummary=document.querySelector('.exhibition-event-summary');
history.replaceState(null,'','/events?event='+eventSaved.id);
app.render(<EventDirectory key="saved-catalog"/>);
await wait(()=>!printCard()&&!document.querySelector('iframe[title="برگهٔ چاپ رویداد"]'));
document.body.appendChild=appendToBody;
const beforeCatalogPreview=calls.filter(c=>c.method==='POST').length;
(await wait(()=>document.querySelector('.exhibition-event-summary')!==oldEventSummary&&button('کاتالوگ‌های عمومی'))).click();
await checkCatalogPages();
check(!document.querySelector('.exhibition-editor'),'Opening public catalogs does not open the editor');
check(calls.filter(c=>c.method==='POST').length===beforeCatalogPreview,'Opening a catalog makes no changes');
check(document.querySelector('a[download]')?.getAttribute('href')==='/api/events/catalogs?event='+eventSaved.id+'&catalog=sample-catalog','Manager preview downloads the exact saved catalog');
button('بستن').click();
await wait(()=>!document.querySelector('[role=dialog] .exhibition-reader'));
button('ویرایش کاتالوگ‌ها و اطلاعات تماس').click();
await wait(()=>document.querySelector('.exhibition-editor .exhibition-file-row'));
button('انصراف').click();
await wait(()=>button('کاتالوگ‌های عمومی'));
window.fetch=priorFetch;
let failCatalogDownload=true;
window.fetch=(input,options)=>String(input)==='/pdf-fixture?catalog=test'&&failCatalogDownload
 ?Promise.resolve(new Response(null,{status:503}))
 :priorFetch(input,options);
app.render(<ExhibitionCatalogs catalogs={[{id:'test',title:'کاتالوگ نمونه',filename:'test.pdf',size:0},{id:'second',title:'کاتالوگ دوم',filename:'second.pdf',size:0}]} asset="/pdf-fixture"/>);
const firstTitle=await wait(()=>button('کاتالوگ نمونه'));
check(!!button('کاتالوگ دوم')&&!document.querySelector('.exhibition-reader'),'Visitor sees all titles before a reader opens');
firstTitle.click();
const retryCatalog=await wait(()=>document.querySelector<HTMLButtonElement>('.exhibition-reader .notice button'));
check(document.querySelector('.exhibition-reader [role="alert"]')?.textContent?.includes('دریافت فایل'),'A download error is explained in the reader');
failCatalogDownload=false;
retryCatalog.click();
await wait(()=>!document.querySelector('.exhibition-reader [role="alert"]'));
await checkCatalogPages();
window.fetch=priorFetch;
check(document.querySelector('a[download]')?.getAttribute('href')==='/pdf-fixture?catalog=test','Save points to the complete same PDF');
button('بازگشت به کاتالوگ‌ها').click();
const secondRow=await wait(()=>Array.from(document.querySelectorAll('.exhibition-catalog-row')).find(row=>row.textContent?.includes('کاتالوگ دوم')));
secondRow.querySelector('button').click();
await checkCatalogPages();
check(document.querySelector('a[download]')?.getAttribute('href')==='/pdf-fixture?catalog=second','Second catalog on the same visitor link opens its own file');
const sheet=document.querySelector('.exhibition-pdf-sheet')!;
document.querySelector<HTMLButtonElement>('[aria-label="بزرگ‌تر"]')!.click();
await wait(()=>sheet.scrollWidth>sheet.clientWidth*1.4);
document.querySelector<HTMLButtonElement>('[aria-label="کوچک‌تر"]')!.click();
await wait(()=>sheet.scrollWidth<=sheet.clientWidth+1);
const salesManagerProfile=roleProfiles.find(profile=>profile.id==='sales-manager')!;
const managerIdentity={userId:'local:sales-manager',name:'مدیر فروش',isAdmin:false,permissions:{read:[],write:[],eventStages:[],salesRoles:['manager']}};
const managerWorkspaces=employeeWorkspaces(managerIdentity,['sales-manager']);
const managerRoutes:string[][]=[];
function SalesManagerFixture(){
 const [target,setTarget]=React.useState('');
 const entry=salesEventEntry(target);
 return <LayoutAccountProvider accountId={managerIdentity.userId} onBack={()=>setTarget('')}>
  <WorkspaceBackButton visible={!!target}/>
  {entry?<EventDirectory key={entry} entry={entry}/>:target?<p data-sales-target={target}>{target}</p>:
   <EmployeeHome user={{...managerIdentity,assignedWorkspaces:managerWorkspaces}} apps={[]} onNavigate={(section,destination='')=>{managerRoutes.push([section,destination]);setTarget(destination||section);}}/>}
 </LayoutAccountProvider>;
}
sessionStorage.setItem('hamnafas-sales-manager-search:'+managerIdentity.userId+':role','رویداد');
app.render(<SalesManagerFixture/>);
const salesToolSearch=()=>document.querySelector<HTMLInputElement>('.sales-manager-search input')!;
const salesTiles=()=>Array.from(document.querySelectorAll<HTMLButtonElement>('.sales-manager-tile'));
await wait(()=>salesTiles().length===28);
check(document.querySelector('.sales-manager-tools')?.nextElementSibling?.textContent?.includes('کارتابل مدیر فروش'),'Cartable is below the direct tool grid');
check(salesTiles().every(tile=>!!tile.querySelector('svg')),'All 28 tools have their own icon');
const titles=salesTiles().map(tile=>tile.querySelector('strong')!.textContent);
for(const title of titles){
 salesTiles().find(tile=>tile.querySelector('strong')?.textContent===title)!.click();
 const [section,route]=managerRoutes.at(-1)!;
 if(section==='sales'&&!salesEventEntry(route)&&route!=='sales-view:calls'){
  check(!!directSalesView(route,{roles:{staff:true,manager:true,leads:true,reportRead:true}}),'Direct sales view exists for '+route);
 }
 await wait(()=>button('بازگشت'));
 button('بازگشت').click();
 await wait(()=>salesTiles().length===28);
}
check(new Set(managerRoutes.map(route=>route.join('|'))).size===28,'All 28 tools have distinct destinations');
setEventInput(salesToolSearch(),'قيمت فروش');
await wait(()=>salesTiles().length===1&&salesTiles()[0].textContent?.includes('قیمت‌گذاری و شرایط فروش'));
salesTiles()[0].click();
await wait(()=>document.querySelector('[data-sales-target="sales-view:terms"]'));
button('بازگشت').click();
await wait(()=>salesToolSearch()?.value==='قيمت فروش'&&salesTiles().length===1);
setEventInput(salesToolSearch(),'کاتالوگ');
await wait(()=>salesTiles().length===1);
salesTiles()[0].click();
await wait(()=>button('باز کردن کاتالوگ و کارت'));
button('باز کردن کاتالوگ و کارت').click();
await wait(()=>button('پیش‌نمایش کارت کاتالوگ و تماس'));
check(!document.querySelector('[aria-label="غرفهٔ نمایشگاه"]'),'Catalog shortcut opens the event materials instead of the visit editor');
button('بازگشت').click();
await wait(()=>button('باز کردن کاتالوگ و کارت'));
button('بازگشت').click();
await wait(()=>salesToolSearch()?.value==='کاتالوگ');
setEventInput(salesToolSearch(),'ابزار ناموجود');
await wait(()=>salesTiles().length===0&&document.querySelector('.sales-manager-search [role=status]')?.textContent==='ابزاری پیدا نشد.');
button('پاک‌کردن جست‌وجو').click();
await wait(()=>salesTiles().length===28);
check(document.documentElement.scrollWidth<=innerWidth+1,'The searchable manager home fits on mobile');

const previewManager={...managerIdentity,userId:'local:admin',permissions:{...managerIdentity.permissions,supplyRoles:['sales'],manualPrograms:[...new Set(salesManagerProfile.links.map(link=>link.section))]},profileReview:{id:'sales-manager',title:'مدیر فروش'}};
sessionStorage.setItem('hamnafas-sales-manager-search:'+previewManager.userId+':review','رویداد');
window.fetch=async(input,options={})=>{
 const url=new URL(String(input),location.origin);
 if(url.pathname==='/api/role-profiles')return Response.json({activeProfile:'sales-manager',profile:salesManagerProfile,work:[],unverified:[],personalPreview:false});
 return priorFetch(input,options);
};
app.render(<RoleTestingPanel user={previewManager} targetId="sales-manager" onNavigate={()=>{}} onProfile={()=>{}}/>);
await wait(()=>salesTiles().length===28);
window.fetch=priorFetch;
const cleanupRows=['one','two','untouched'].map(id=>({id,code:'SO-'+id,created:'2026-11-30T10:00:00Z',state:'submitted',amount:'1000',reference:'',lines:[],invoiced:false,channel:'portal'}));
const cleanupAgent={id:'baran-fixture',name:'باران سلامت',city:'تهران'};
const cleanupRequests:any[]=[];
window.fetch=async (input,options={})=>{
 const url=new URL(String(input),location.origin);
 if(url.pathname!=='/api/admin/test-sales-orders')return priorFetch(input,options);
 const make=(data:any)=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
 if(!options.body)return url.searchParams.has('agent')?make({agent:cleanupAgent,orders:cleanupRows}):make({agents:[cleanupAgent]});
 const body=JSON.parse(String(options.body));cleanupRequests.push(body);
 return body.mode==='preview'?make({agent:cleanupAgent,orders:cleanupRows.filter(row=>body.orderIds.includes(row.id)),tasks:2,notices:1,alerts:1,reservations:0,releasedCredit:'0',token:'preview'}):make({removed:2});
};
app.render(<TestSalesOrdersPanel accountId="local:admin"/>);
const orderSearch=await wait(()=>document.querySelector<HTMLInputElement>('form input[type=search]'));
setEventInput(orderSearch,'باران سلامت');
(await wait(()=>!button('جست‌وجو')?.disabled&&button('جست‌وجو'))).click();
const repButton=await wait(()=>document.querySelector<HTMLButtonElement>('[aria-label="نتیجهٔ جست‌وجوی نماینده"] button'));
repButton.click();
const orderChecks=await wait(()=>{const items=document.querySelectorAll<HTMLInputElement>('[aria-label="سفارش‌های باز نماینده"] input[type=checkbox]');return items.length===3&&items;});
orderChecks[0].click();orderChecks[1].click();
(await wait(()=>!button('پیش‌نمایش پاک‌سازی')?.disabled&&button('پیش‌نمایش پاک‌سازی'))).click();
const deleteOrders=await wait(()=>button('حذف سفارش‌های انتخابی'));
check(deleteOrders.disabled&&cleanupRequests.length===1&&cleanupRequests[0].mode==='preview','No order is deleted during preview');
const cleanupDialog=await wait(()=>document.querySelector('dialog[open][aria-label="تأیید پاک‌سازی"]'));
check(cleanupDialog.textContent?.includes('هشدار تأخیر'),'Cleanup previews order-related alerts before deletion');
document.querySelector<HTMLInputElement>('[aria-label="تأیید پاک‌سازی"] input')!.click();
(await wait(()=>!button('حذف سفارش‌های انتخابی')?.disabled&&button('حذف سفارش‌های انتخابی'))).click();
await wait(()=>document.querySelector('[role=status]')?.textContent?.includes('سفارش آزمایشی'));
check(cleanupRequests.length===2&&JSON.stringify(cleanupRequests[1].orderIds)==='["one","two"]','Only the confirmed orders are submitted for cleanup');
check(document.querySelector('[aria-label="سفارش‌های باز نماینده"]')?.textContent?.includes('SO-untouched'),'Other orders stay visible');
check(document.documentElement.scrollWidth<=innerWidth+1,'Admin order cleanup fits on mobile');
const emptyForm={seconds:0,completed:0,drafts:0,measuredCompleted:0,meanSeconds:null};
const buyerForm={seconds:60,completed:1,drafts:0,measuredCompleted:1,meanSeconds:60};
window.fetch=async (input,options={})=>{
 const url=new URL(String(input),location.origin);
 if(url.pathname!=='/api/admin/daily-work')return priorFetch(input,options);
 const savedAt='2026-11-30T10:00:00Z';
 return Response.json({day:url.searchParams.get('day')||savedAt.slice(0,10),total:1,page:1,pages:1,people:[{
 key:'person-summary',name:'کارشناس نمونه',seconds:90,firstAt:savedAt,lastAt:savedAt,
 forms:{visit:emptyForm,buyer:buyerForm,service:emptyForm},allForms:buyerForm,formRows:[{source:'tracked',kind:'buyer',label:'پروندهٔ خریدار',totals:buyerForm}],activities:[{label:'ویرایش شناسنامه',count:2,forms:0,lastAt:new Date().toISOString()}]
 }]});
};
app.render(<DailyWorkPanel accountId="local:admin"/>);
const dailySummary=await wait(()=>document.querySelector<HTMLElement>('.daily-work-person summary'));
check(dailySummary.textContent?.includes('۱ فرم ثبت‌شده')&&dailySummary.textContent?.includes('میانگین ۱ فرم زمان‌دار · ۱ دقیقه'),'Daily form metrics are visible before expanding');
dailySummary.click();
check(dailySummary.textContent?.includes('ویرایش شناسنامه (۲)')&&document.querySelector('.daily-work-detail')?.textContent?.includes('کارهای ثبت‌شده'),'Show the work done on the summary and in the expanded report');
await wait(()=>document.querySelector('.daily-work-person[open]'));
check(Array.from(document.querySelectorAll('.daily-work-form h2'),heading=>heading.textContent).join(',')==='پروندهٔ خریدار','Expanded report shows only the form this person used');
check(document.documentElement.scrollWidth<=innerWidth+1,'Daily report fits on mobile');
window.fetch=priorFetch;
const pendingStation={id:'station:pending-fixture',name:'ایستگاه ناتمام',state:'pending',location:'شرکت',mode:'both'};
const activeStation={...pendingStation,id:'station:active-fixture',name:'ایستگاه قبلی',state:'active'};
const stationWrites:any[]=[];
let removedStation=false,blockRemoval=true,staleKiosk=true;
window.fetch=async(input,options={})=>{
 const url=new URL(String(input),location.origin);
 if(url.pathname==='/attendance-station/index.html')return new Response('<main id="setup-files"></main>');
 if(url.pathname==='/attendance-station/sw.js')return new Response('attendance-station-shell-r${stationBuild}',{headers:{'Content-Type':'text/javascript'}});
 if(url.pathname==='/attendance-station/station.js')return new Response(staleKiosk?'old station':'const stationBuild=${stationBuild};');
 if(url.pathname==='/api/personnel/stations/audio')return Response.json({in:null,out:null});
 if(url.pathname!=='/api/personnel/stations')return priorFetch(input,options);
 if(options.method==='PATCH'||options.method==='POST'){
  stationWrites.push({method:options.method,...JSON.parse(String(options.body))});
  return Response.json({error:'خطای موقت آزمایشی'},{status:503});
 }
 if(options.method==='DELETE'){
  if(blockRemoval){blockRemoval=false;return Response.json({error:'حذف موقتاً در دسترس نیست'},{status:503});}
  const body=JSON.parse(String(options.body));
  check(body.id===activeStation.id&&body.action==='remove'&&body.confirmed,'Confirmed removal targets the chosen station');
  removedStation=true;
 }
 return Response.json(url.searchParams.has('stationId')?{station:activeStation}:{stations:removedStation?[pendingStation]:[pendingStation,activeStation]});
};
app.render(<AttendanceStations key="fresh-station" back={()=>{}}/>);
const continueInstall=await wait(()=>!button('ادامهٔ نصب روی این سیستم')?.disabled&&button('ادامهٔ نصب روی این سیستم'));
continueInstall.click();
await wait(()=>document.querySelector('[role=alert]')?.textContent?.includes('station.js'));
check(stationWrites.length===0,'Stale kiosk bundle is identified before any ticket is issued');
staleKiosk=false;continueInstall.click();
await wait(()=>document.querySelector('[role=alert]')?.textContent?.includes('خطای موقت آزمایشی'));
check(stationWrites.length===1&&stationWrites[0].method==='PATCH'&&stationWrites[0].id===pendingStation.id,'HR continues the selected station instead of creating another one');
await new Promise<void>((resolve,reject)=>{
 const open=indexedDB.open('hamnafas-attendance-station',1);
 open.onerror=()=>reject(open.error);
 open.onupgradeneeded=()=>{
  open.result.createObjectStore('station').add({station:activeStation,token:'local-fixture'},'connection');
  const events=open.result.createObjectStore('events',{keyPath:'id'});
  events.createIndex('pending',['state','at','id']);events.add({id:'waiting',at:'2026-12-01',state:'pending'});
  open.result.createObjectStore('people').put('sample','p');
 };
 open.onsuccess=()=>{open.result.close();resolve()};
});
app.render(<AttendanceStations key="connected-station" back={()=>{}}/>);
await wait(()=>button('باز کردن ایستگاه این مرورگر'));
const stationForm=await wait(()=>document.querySelector<HTMLFormElement>('form'));
for(const field of stationForm.querySelectorAll('input'))setEventInput(field,'آزمایشی');
check(button('نصب و اتصال روی این سیستم').disabled&&button('ادامهٔ نصب روی این سیستم').disabled,'Connected browser blocks a second station before making a request');
check(!button('اتصال مجدد روی این سیستم').disabled&&stationWrites.length===1,'The existing station remains recoverable');
const removeCurrent=()=>Array.from(document.querySelectorAll('article')).find(card=>card.textContent?.includes(activeStation.name))!.querySelector<HTMLButtonElement>('button')!;
window.confirm=()=>true;
removeCurrent().click();await wait(()=>document.querySelector('[role=alert]')?.textContent?.includes('ارسال‌نشده'));
check(!removedStation&&blockRemoval,'Local unsent punches block deletion before the request');
await new Promise<void>(resolve=>{const open=indexedDB.open('hamnafas-attendance-station');open.onsuccess=()=>{const db=open.result,tx=db.transaction('events','readwrite');tx.objectStore('events').put({id:'waiting',at:'2026-12-01',state:'sent'});tx.oncomplete=()=>{db.close();resolve()};};});
removeCurrent().click();await wait(()=>document.querySelector('[role=alert]')?.textContent?.includes('حذف موقتاً'));
const finishRemoval=await wait(()=>button('تکمیل حذف از این مرورگر'));
finishRemoval.click();await wait(()=>document.querySelector('[role=status]')?.textContent?.includes('حذف شد'));
check(removedStation&&!Array.from(document.querySelectorAll('article')).some(card=>card.textContent?.includes(activeStation.name)),'Selected station disappears after retry');
check(await new Promise<boolean>(resolve=>{const open=indexedDB.open('hamnafas-attendance-station');open.onsuccess=()=>{const db=open.result,tx=db.transaction(['station','people']);const conn=tx.objectStore('station').count(),people=tx.objectStore('people').count();tx.oncomplete=()=>{db.close();resolve(!conn.result&&!people.result)};};}),'Removal frees this browser and clears its face templates');
window.fetch=priorFetch;
const signedCopy={number:'HS-000132',agentId:'paper-agent',agentName:'نماینده نمونه',startsOn:'2026-01-01',endsOn:'2027-01-01',terms:'متن مصوب برای امضا',paperState:'issued',state:'active'};
window.fetch=async (input,options)=>String(input).startsWith('/api/after-sales/contracts')?Response.json({rights:{ownAgent:'paper-agent',manage:false},agents:[{id:'paper-agent',name:signedCopy.agentName,currentContractId:'paper-id',active:true}],contracts:[{id:'paper-id',data:signedCopy,status:{state:'awaiting_signature'}}]}):priorFetch(input,options);
app.render(<ServiceContractsPanel/>);
(await wait(()=>button('نسخهٔ چاپی قرارداد'))).click();
const printDialog=await wait(()=>document.querySelector<HTMLDialogElement>('dialog.service-contract-print[open]'));
check(printDialog.textContent?.includes(signedCopy.number)&&printDialog.textContent?.includes(signedCopy.terms)&&printDialog.textContent?.includes(signedCopy.agentName),'Representative print copy keeps contract number, terms and identity');
let printInvoked=false;window.print=()=>{printInvoked=true};
printDialog.querySelector<HTMLButtonElement>('button')!.click();check(printInvoked,'Print action opens browser printing');
Array.from(printDialog.querySelectorAll('button')).find(b=>b.textContent==='بازگشت')!.click();
await wait(()=>!document.querySelector('dialog.service-contract-print')&&button('امضا کردم و پست کردم'));
window.fetch=priorFetch;
document.getElementById('result')!.textContent=JSON.stringify({passed:true,width:innerWidth,layouts,reviewWidth:frame.width,readCalls:calls.filter(c=>c.method==='GET').length,postCount:written.length});await nativeFetch('/done',{method:'POST'});
})().catch(async e=>{document.getElementById('result')!.textContent=JSON.stringify({error:e.stack||e.message});await nativeFetch('/done',{method:'POST'});});
`);
 const {build}=await import('vite');await build({configFile:false,root,publicDir:false,resolve:{alias:{'react-dom/client':require.resolve('react-dom/client'),'react/jsx-runtime':require.resolve('react/jsx-runtime'),'react':require.resolve('react'),'@':root}},define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'silent',build:{outDir:out,emptyOutDir:false,minify:false,lib:{entry,formats:['iife'],name:'CartableFixture',fileName:()=> 'fixture.js'}}});
 const cssDir=path.join(root,'dist/client/_next/static/css'),css=fs.readdirSync(cssDir).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(cssDir,f),'utf8')).join('\n')+'\n'+fs.readdirSync(out).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(out,f),'utf8')).join('\n'),font=fs.readFileSync(path.join(root,'public/fonts/Vazirmatn.woff2')).toString('base64');
 fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><style>@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+font+');font-weight:100 900}body,button,input,select,textarea{font-family:Vazirmatn,sans-serif}body{padding:14px;margin:0;background:#f5f7fa}#root{max-width:1500px;margin:auto}#result{display:none}</style><body><img src="/hold" style="display:none" alt=""><div id="root"></div><pre id="result"></pre><script src="/fixture.js"></script></body></html>');
 const held=[],server=http.createServer((request,response)=>{const url=new URL(request.url,'http://localhost');if(url.pathname==='/api/material-photos'&&url.searchParams.has('id')){response.setHeader('Content-Type','image/jpeg');response.end(fs.readFileSync(path.join(root,'tests/fixtures/material-reference.jpg')));return;}if(url.pathname==='/pdf-fixture'){response.setHeader('Content-Type','application/pdf');response.end(samplePdf);return;}if(url.pathname==='/hold'){held.push(response);return;}if(url.pathname==='/done'){for(const h of held.splice(0)){h.setHeader('Content-Type','image/png');h.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=','base64'));}response.end('ok');return;}const file=/^\/(brand|label-pdf)\//.test(url.pathname)?path.join(root,'public',url.pathname):path.join(out,url.pathname==='/'?'index.html':path.basename(url.pathname));if(!fs.existsSync(file)){response.writeHead(404);response.end();return;}response.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'text/html');response.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,results=[];
 try{for(const width of [1440,820,500]){const output=await new Promise((resolve,reject)=>{let stdout='',stderr='';const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--force-device-scale-factor=1','--window-size='+width+',1050','--user-data-dir='+path.join(out,'chrome-'+width),'--timeout=30000','--dump-dom','--screenshot='+path.join(out,'cartable-'+width+'.png'),'http://127.0.0.1:'+port],{windowsHide:true});const timer=setTimeout(()=>{p.kill();reject(Error('Browser timeout'))},60000);p.stdout.on('data',b=>stdout+=b);p.stderr.on('data',b=>stderr+=b);p.on('exit',()=>{clearTimeout(timer);resolve({stdout,stderr})});});fs.writeFileSync(path.join(out,'dom-'+width+'.html'),output.stdout);const raw=/<pre id="result"[^>]*>([\s\S]*?)<\/pre>/.exec(output.stdout)?.[1];assert.ok(raw,output.stderr);const data=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'));assert.ok(!data.error,data.error);assert.equal(data.passed,true);results.push(data);console.log('PASS actual React cartable '+data.width+'px: six roles, three tabs, exact form navigation, normalized search, shared history, messages, direct leave review, completed decision, event creation, QR decoding and print sheets, PDF page rendering, and no overflow');}fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}finally{server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
