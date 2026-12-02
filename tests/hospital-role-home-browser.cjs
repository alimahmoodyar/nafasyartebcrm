const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-role-qa-'));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function run(){
 const entry=path.join(out,'fixture.tsx');
 fs.writeFileSync(entry,String.raw`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HospitalSpecialistHome} from '@/components/trace/hospital-specialist-home';
import {HospitalPanel} from '@/components/trace/hospital-panel';
import {LayoutAccountProvider,WorkspaceBackButton} from '@/components/trace/program-workspace';
import {roleProfiles} from '@/lib/role-profiles';
import Home from '@/app/page';
let profile=roleProfiles.find(p=>p.id==='hospital-service')!;
const isManager=()=>profile.id==='hospital-service-manager';
const timestamp='2026-10-03T09:00:00Z';
const centers=[
 {id:'center-1',revision:1,type:'hospital_center',data:{name:'بیمارستان مهرگان',phone:'02122222222',address:'نشانی نمونه',city:'تهران',active:true,contacts:[{id:'engineer',name:'مهندس آزمون',role:'مسئول مهندسی پزشکی',landline:'02133333333',active:true}]}},
 {id:'other-center',revision:1,type:'hospital_center',data:{name:'مرکز نمونهٔ دیگر',city:'کرج',active:true,contacts:[]}},
] as any[];
const first={id:'asset-1',type:'hospital_asset',revision:1,data:{centerId:'center-1',name:'اکسیژن‌ساز',serial:'HOSP-301',department:'تأسیسات',model:'O-1',installedOn:'2025-10-20',deliveredOn:'2025-10-18',warrantyMonths:24,warrantyStartBasis:'delivery',componentWarranties:[{name:'برد کنترل',months:36}],servicePlans:[{id:'plan-1',intervalHours:2000,lines:[]}]}};
const job={id:'job-1',type:'hospital_job',revision:4,created:timestamp,data:{centerId:'center-1',assetId:first.id,serial:'HOSP-301',kind:'service',description:'درخواست مشترک سرویس دستگاه',state:'confirmed',report:{at:timestamp,name:'تکنسین آزمون',work:'نتیجهٔ مشترک گزارش',test:'تأیید شد',fileIds:['report-file']}}};
const rows:any[]=[first,job,
 {id:'asset-2',type:'hospital_asset',revision:1,data:{centerId:'center-1',name:'کمپرسور',serial:'AIR-777',model:'C-1'}},
 {id:'other-job',type:'hospital_job',revision:1,created:timestamp,data:{centerId:'other-center',assetId:'other-asset',serial:'OTHER-01',kind:'fault',description:'نباید در پروندهٔ مهرگان دیده شود',state:'requested'}},
 {id:'note-1',type:'hospital_message',revision:1,created:timestamp,data:{centerId:'center-1',assetId:first.id,jobId:job.id,subject:'پیام هماهنگی بازدید',body:'توضیح هماهنگی',senderName:'مسئول مرکز'}},
];
const submissions:any[]=[];
const dispatch={id:'dispatch-job',type:'hospital_job',revision:2,created:timestamp,data:{...job.data,state:'accepted',description:'اعزام تأییدشدهٔ مهرگان',quote:{version:1,total:'150000',lines:[],validUntil:'2099-12-01'},quoteVersion:1,consent:{version:1,approved:true}}};
const partJob={id:'parts-job',type:'hospital_job',revision:1,created:timestamp,data:{...job.data,state:'scheduled',description:'سرویس با درخواست قطعه'}};
const parts={id:'parts-request-87',type:'hospital_part_request',revision:1,data:{jobId:partJob.id,centerId:first.data.centerId,assetId:first.id,state:'requested',quantity:2,partCode:'F1',partName:'فیلتر ورودی کمپرسور'}};
const neighbor={...parts,id:'parts-request-88',data:{...parts.data,partName:'قطعهٔ دیگر همین مأموریت'}};
const duties=[['dispatch-duty',dispatch.id,'برنامه‌ریزی اعزام مهرگان'],['parts-duty',parts.id,'بررسی درخواست قطعهٔ تکنسین']].map(([id,sourceId,title])=>({id,assignee:'manager',state:'open',revision:1,created:timestamp,updated:timestamp,due:'2099-01-01',data:{title,hospitalWorkflow:true,workflowRole:'manager',sourceSection:'hospital',sourceId,positionName:'خدمات بیمارستانی'}}));
let actualApp=false,removedPart=false,failPart=true,reviewState='';
const snapshot=()=>({roles:{registry:true,manager:isManager(),request:true,tech:true},memberId:'expert',
 centers,rows,balances:[{centerId:'center-1',balance:'1500000',debit:'2000000',credit:'500000',invoices:[]}],devices:[],products:[{id:'oxygen',name:'اکسیژن‌ساز',model:'O-1'}],projects:[],
 maintenance:[{assetId:first.id,enabled:true,due:true,remaining:32,daysRemaining:3,predictedDay:'2026-12-03'}],
 serviceCatalog:{parts:[{code:'F1',name:'فیلتر',unit:'عدد'}],templates:[],kits:[]},states:{confirmed:'تأییدشده',requested:'درخواست جدید'}});
window.fetch=async(input:any,init?:RequestInit)=>{
 if(actualApp){
  const url=new URL(String(input),location.origin);
  if(url.pathname==='/api/session')return Response.json({userId:'local:manager',name:'مدیر آزمون',email:'manager@example.test',isAdmin:false,permissions:{read:[],write:[],eventStages:[],serviceRoles:['manager'],serviceDomains:['hospital'],manualPrograms:['hospital','after-sales','personnel']},assignedProfileIds:[profile.id],assignedWorkspaces:[{id:profile.id,title:profile.title,group:profile.group,programs:['hospital','after-sales','personnel'],links:profile.links}]});
  if(url.pathname==='/api/tasks/files')return Response.json({files:[]});
  if(url.pathname==='/api/tasks'&&init?.method==='POST'){
   const body=JSON.parse(String(init.body));
   check(reviewState==='submitted'&&body.mode==='approve'&&body.taskId==='review-duty','Supervisor records the approval for the selected task');
   reviewState='completed';
   return Response.json({saved:true});
  }
  if(url.pathname==='/api/tasks')return Response.json({accountId:'local:manager',memberId:'manager',workspaceTitle:profile.title,positionWork:[],tasks:reviewState?[{...duties[0],id:'review-duty',assignee:'other-member',supervisor:'manager',state:reviewState,data:{title:'پاسخ آماده بررسی',answer:'گزارش تکمیل شد'}}]:duties.filter(row=>!removedPart||row.id!=='parts-duty'),ownPositions:[],starterInstalled:true});
  if(url.pathname==='/api/records')return Response.json({accountId:'local:manager',records:[]});
  if(url.pathname==='/api/inbox')return Response.json({accountId:'local:manager',me:'manager',threads:[],summary:{unread:0}});
  if(url.pathname==='/api/events')return Response.json({events:[]});
  if(url.pathname==='/api/hospital'&&init?.method==='POST'){
   const body=JSON.parse(String(init.body));
   check(body.mode==='part_review'&&body.requestId===parts.id,'Review targets the exact parts request');
   if(failPart)return Response.json({error:'ثبت آزمایشی رد شد.'},{status:409});
   removedPart=true;
   return Response.json({saved:true,id:parts.id});
  }
  if(url.pathname==='/api/hospital'&&!url.search&&init?.method!=='POST')return Response.json({...snapshot(),staff:[{id:'tech',name:'علی رستمی'}],technicians:[{id:'tech',name:'علی رستمی'}],memberId:'manager',rows:[...rows,dispatch,partJob,removedPart?{...parts,revision:2,data:{...parts.data,state:'approved'}}:parts,neighbor],materials:[{id:'f1',code:'F1',name:'فیلتر',unit:'عدد'}],states:{...snapshot().states,accepted:'تأییدشده',scheduled:'برنامه‌ریزی‌شده'}});
  if(!['/api/hospital','/api/hospital/accounts'].includes(url.pathname))return Response.json({});
 }
 if(input==='/api/hospital?overview=1')return Response.json({services:[{id:first.id,center:'بیمارستان مهرگان',serial:'HOSP-301',remaining:32}],messages:[{id:'note-1',center:'بیمارستان مهرگان',subject:'پیام هماهنگی بازدید',created:timestamp}]});
 if(input==='/api/hospital/accounts')return Response.json({accounts:[]});
 if(input!=='/api/hospital')throw Error('Unexpected request '+input);
 if(init?.method!=='POST')return Response.json(snapshot());
 const b=JSON.parse(String(init.body));
 submissions.push(b);
 if(b.mode==='center'){
  centers.push({id:b.id,revision:1,type:'hospital_center',data:{name:b.name,phone:b.phone,address:b.address,province:b.province,city:b.city,active:b.active,contacts:[],mapLink:b.mapLink,locationNote:b.locationNote}});
  return Response.json({saved:true,centerId:b.id});
 }
 if(b.mode==='registry_equipment'){
  const prev=rows.find(row=>row.id===b.assetId),device={id:b.assetId||b.id,revision:(prev?.revision||0)+1,type:'hospital_asset',
   data:{...prev?.data,centerId:b.centerId,name:b.name,serial:b.serial,model:'',registryCompressor:b.compressor,registryOnly:true}};
  if(prev)Object.assign(prev,device);else rows.push(device);
  return Response.json({saved:true,centerId:b.centerId,assetId:device.id});
 }
 if(b.mode==='registry_meter'){
  b.entries.forEach((entry:any,index:number)=>rows.push({id:b.id+':'+index,revision:1,type:'hospital_reading',
   data:{...entry,entryKind:entry.kind,source:'registry',assetId:b.assetId,centerId:rows.find(row=>row.id===b.assetId)?.data.centerId}}));
  return Response.json({saved:true});
 }
 const centerId=b.centerId;
 const a=b.installations[0];
 rows.push({id:b.id,revision:1,type:'hospital_asset',data:{...a,centerId,name:'اکسیژن‌ساز',model:'O-1',servicePlans:a.services}});
 return Response.json({saved:true,centerId,assetId:b.id});
};
function Fixture(){
 const [route,setRoute]=useState({section:'home',target:''});
 const back=()=>setRoute({section:'home',target:''});
 return <LayoutAccountProvider accountId="local:expert" activeSection={route.section} onBack={back}>
  <WorkspaceBackButton visible={route.section!=='home'}/>
  {route.section==='home'?<HospitalSpecialistHome profile={profile} work={isManager()?[{id:'dispatch',title:'پیگیری گزارش همین دستگاه',section:'hospital',target:job.id}]:[]} loading={false}
   onNavigate={(section,target='')=>setRoute({section,target})}/>:
   route.section==='hospital'?<HospitalPanel key={route.target} targetId={route.target}/>:
   <div data-other-route={route.target}>{route.section}</div>}
 </LayoutAccountProvider>;
}
const root=createRoot(document.getElementById('root')!);root.render(<Fixture/>);
const check=(value:unknown,message:string)=>{if(!value)throw Error(message)};
const poll=async<T,>(read:()=>T)=>{for(let i=0;i<160;i++){const found=read();if(found)return found;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+read.toString());};
const text=(label:string)=>[...document.querySelectorAll('button')].find(b=>!b.closest('[hidden]')&&b.textContent?.replace(/\s+/g,' ').trim()===label);
const tile=(label:string)=>[...document.querySelectorAll('.line-manager-tile')].find(b=>b.querySelector('strong')?.textContent===label) as HTMLButtonElement;
const field=(label:string)=>{
 const scope=document.querySelector('[role=dialog]')||document;
 const el=[...scope.querySelectorAll('label')].find(el=>el.textContent?.trim().startsWith(label));
 return el?.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input,select,textarea')||
  (el?.htmlFor?document.getElementById(el.htmlFor) as HTMLInputElement:undefined);
};
const fill=async(el:HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement|undefined,value:string)=>{
 check(el,'Field was not visible for '+value);
 const select=el instanceof HTMLSelectElement;
 const proto=select?HTMLSelectElement.prototype:el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);
 el!.dispatchEvent(new Event(select?'change':'input',{bubbles:true}));
 await new Promise(r=>setTimeout(r,30));
};
const set=async(label:string,value:string)=>fill(field(label),value);
const click=async(label:string)=>(await poll(()=>text(label))).click();
const back=async()=>(await poll(()=>[...document.querySelectorAll<HTMLButtonElement>('[data-workspace-header-back]')].find(b=>!b.disabled))).click();
async function verify(){
 await poll(()=>tile('مراکز و شناسنامه دستگاه'));
 check(document.querySelectorAll('.line-manager-tile').length===15 && tile('تطبیق مراکز و دستگاه‌های اکسل'),'Existing tools and the temporary import review should be present');
 await poll(()=>document.body.textContent?.includes('پیام هماهنگی بازدید'));
 tile('مراکز و شناسنامه دستگاه').click();
 await click('افزودن مرکز');
 await poll(()=>document.querySelector('[role=dialog]'));
 await set('نام بیمارستان / مرکز','بیمارستان آزمایشی');
 await set('تلفن مرکز','02112345678');
 await set('نشانی مرکز','تهران');
 const choose=async(label:string,query:string,name:string)=>{
  field(label)!.focus();
  await set(label,query);
  (await poll(()=>[...document.querySelectorAll<HTMLButtonElement>('[role=option]')].find(button=>button.textContent?.trim()===name))).click();
 };
 check(field('شهر')?.disabled,'City waits for province');
 await choose('استان','تهر','تهران');
 await choose('شهر','تهر','تهران');
 await choose('استان','البر','البرز');
 check(field('شهر')?.value==='','Changing province clears the previous city');
 await choose('شهر','كر','کرج');
 const mapLink='https://maps.app.goo.gl/Example';
 await set('لینک گوگل‌مپ (اختیاری)',mapLink);
 check(!document.querySelector('.leaflet-container'),'Embedded map is removed');
 await set('راهنمای ورود (اختیاری)','نگهبانی سمت حیاط');
 await click('تأیید و ثبت');
 await poll(()=>submissions[0]?.mode==='center'&&text('افزودن دستگاه مرکز')&&!document.querySelector('[role=dialog]'));
 check(submissions[0].province==='البرز'&&submissions[0].city==='کرج'&&submissions[0].mapLink===mapLink&&submissions[0].locationNote==='نگهبانی سمت حیاط','Province, city, Google Maps link and entrance note are submitted with the center');
 check(document.querySelector('a[href="'+mapLink+'"]'),'Saved link is available from the center dossier');
 await click('ویرایش موقعیت');
 await poll(()=>field('راهنمای ورود (اختیاری)'));
 check(field('راهنمای ورود (اختیاری)')?.value==='نگهبانی سمت حیاط','Reopening restores the saved entrance note');
 check(field('استان')?.value==='البرز'&&field('شهر')?.value==='کرج'&&field('لینک گوگل‌مپ (اختیاری)')?.value===mapLink,'Reopening restores province, city and link');
 await back();
 await poll(()=>!document.querySelector('[role=dialog]'));
 await click('ثبت نصب رسمی دستگاه');
 await poll(()=>document.querySelector('[role=dialog]'));
 await set('مدل / محصول دستگاه','oxygen');
 await set('سریال دستگاه','HOSP-101');
 await set('گارانتی دارد؟','no');
 await set('قرارداد خدمات دارد؟','no');
 await fill(document.querySelector('input[aria-label="بازه سرویس 1"]') as HTMLInputElement,'2000');
 await fill(document.querySelector('select[aria-label="کالا سرویس 1 ردیف 1"]') as HTMLSelectElement,'F1');
 await fill(document.querySelector('input[aria-label="کد فنی سرویس 1 ردیف 1"]') as HTMLInputElement,'TECH1');
 const form=document.querySelector<HTMLFormElement>('[role=dialog] form')!;
 check(form.checkValidity(),[...form.querySelectorAll<HTMLInputElement>(':invalid')].map(el=>[el.getAttribute('aria-label'),el.closest('label')?.textContent,el.value,el.validationMessage].join(' / ')).join('; '));
 await click('تأیید و ثبت');
 await poll(()=>submissions.length&&document.body.textContent?.includes('HOSP-101')&&!document.querySelector('[role=dialog]')).catch(error=>{
  throw Error(error.message+' / posted '+submissions.length+' / '+document.body.innerText.slice(-1300));
 });
 check(submissions[0].mode==='center'&&submissions[0].name==='بیمارستان آزمایشی'&&submissions[1].mode==='register_installation'&&submissions[1].centerId===submissions[0].id,'Registry submits a center only, then a device under the same center');
 check(!text('حساب مسئول مرکز'),'Registry does not display the manager account tool');
 await click('قطعات و ساعت کارکرد');
 await poll(()=>document.body.textContent?.includes('برنامه سرویس دستگاه'));
 await back();
 await poll(()=>text('ویرایش شناسنامه')&&document.body.textContent?.includes('HOSP-101'));
 await click('ویرایش شناسنامه');
 await poll(()=>document.querySelector('[role=dialog]'));
 await back();
 await poll(()=>!document.querySelector('[role=dialog]')&&text('ویرایش شناسنامه'));
 await back();
 await poll(()=>text('افزودن دستگاه مرکز'));
 await click('افزودن دستگاه مرکز');
 await set('نام دستگاه','تجهیز آزمایشی');
 check(!field('محل نصب'),'Registry does not prompt for location');
 await click('تأیید و ثبت');
 await poll(()=>text('ویرایش شناسنامه')&&document.body.textContent?.includes('تجهیز آزمایشی'));
 await click('ویرایش شناسنامه');
 await set('مدل کمپرسور (اختیاری)','CP-55');
 await click('تأیید و ثبت');
 await poll(()=>submissions.some(b=>b.mode==='registry_equipment'&&b.compressor==='CP-55'));
 await click('سرویس و گزارش کار');
 await click('ثبت سابقهٔ سرویس');
 await click('یک سابقهٔ دیگر');
 await poll(()=>[...document.querySelectorAll('[role=dialog] label')].filter(el=>el.textContent?.includes('ساعت روی کنتور کمپرسور')).length===2);
 await back();
 await poll(()=>!document.querySelector('[role=dialog]'));
 await back();
 await poll(()=>text('افزودن دستگاه مرکز'));
 await back();
 await poll(()=>text('افزودن مرکز'));
 await click('افزودن دستگاه');
 await poll(()=>field('مرکز درمانی'));
 await back();
 await poll(()=>!document.querySelector('[role=dialog]'));
 const labels=()=>[...document.querySelectorAll('.hospital-desk h2,.hospital-desk h3')].map(el=>el.textContent||'').join(' ');
 await set('نام مرکز یا مشخصات دستگاه','مهرگان');
 await click('پروندهٔ مرکز');
 await click('پیام‌ها و درخواست‌ها');
 check(!document.body.textContent?.includes('نباید در پروندهٔ مهرگان دیده شود'),'Center excludes requests for other centers');
 await click('خواندن پیام');
 check(document.body.textContent?.includes('توضیح هماهنگی'),'Center correspondence body is available');
 await click('باز کردن درخواست');
 await poll(()=>document.querySelector('[data-hospital-job-id="job-1"]'));
 await click('باز کردن گزارش کار');
 await poll(()=>document.querySelector('[data-hospital-report-job-id="job-1"]'));
 check(document.body.textContent?.includes('نتیجهٔ مشترک گزارش'),'Canonical report from center correspondence and request');
 check(document.querySelector('a[href="/api/hospital/files?id=report-file"]'),'Report preserves the attachment');
 await back();
 await poll(()=>document.querySelector('[data-hospital-job-id="job-1"]'));
 await back();
 await poll(()=>labels().includes('پیام هماهنگی بازدید'));
 await back();
 await poll(()=>labels().includes('درخواست‌های خدمات مرکز'));
 await click('سرویس و گزارش کار');
 await click('باز کردن گزارش کار');
 await poll(()=>document.querySelector('[data-hospital-report-job-id="job-1"]'));
 history.back();
 await poll(()=>labels().includes('گزارش‌های کار و سوابق')&&labels().includes('بیمارستان مهرگان'));
 await click('افراد و تماس‌ها');
 check(document.body.textContent?.includes('مسئول مهندسی پزشکی'),'Contact role is preserved');
 await click('دستگاه‌ها');
 await set('جست‌وجو در این مرکز','301');
 await click('شناسنامه');
 await click('گارانتی');
 check(document.body.textContent?.includes('برد کنترل')&&document.body.textContent?.includes('تاریخ تحویل'),'Device warranty and selected milestone');
 await click('ویرایش تاریخ‌ها و گارانتی');
 await poll(()=>field('مبنای شروع گارانتی')?.value==='delivery');
 await set('مبنای شروع گارانتی','installation');
 check(document.querySelector<HTMLFormElement>('[role=dialog] form')?.checkValidity(),'Selecting installation uses the stored installation date');
 await back();
 await poll(()=>!document.querySelector('[role=dialog]')&&labels().includes('گارانتی قطعات'));
 await click('سرویس و گزارش کار');
 await click('باز کردن درخواست');
 await poll(()=>document.querySelector('[data-hospital-job-id="job-1"]'));
 await back();
 await click('باز کردن گزارش کار');
 await poll(()=>document.querySelector('[data-hospital-report-job-id="job-1"]'));
 await back();
 await poll(()=>labels().includes('برنامهٔ سرویس دستگاه'));
 await back();
 await poll(()=>field('جست‌وجو در این مرکز')?.value==='301');
 await back();
 await poll(()=>field('نام مرکز یا مشخصات دستگاه')?.value==='مهرگان');
 await back();
 await poll(()=>tile('مراکز و شناسنامه دستگاه'));
 await click('خواندن پیام');
 await poll(()=>labels().includes('پیام هماهنگی بازدید'));
 await back();
 await poll(()=>tile('مراکز و شناسنامه دستگاه'));
 for(const link of profile.links.filter(link=>link.target!=='hospital-view:devices')){
  const support=document.querySelector('details.line-manager-queue') as HTMLDetailsElement;
  support.open=true;
  tile(link.title).click();
  await poll(()=>!document.querySelector('.line-manager-tile'));
  await back();
  await poll(()=>tile(link.title));
 }
 check(document.documentElement.scrollWidth<=innerWidth+1,'Horizontal overflow');
 profile=roleProfiles.find(p=>p.id==='hospital-service-manager')!;
 root.render(<Fixture key="manager"/>);
 await poll(()=>tile('درخواست‌ها و اعزام'));
 check(document.querySelector('h1')?.textContent===profile.title,'Manager gets a separately named role home');
 check(!!tile('قرارداد نگهداشت و گارانتی')&&!!tile('بررسی و رهگیری درخواست قطعه'),'Manager gets contract and parts tools');
 await click('باز کردن کار');
 await poll(()=>document.querySelector('[data-hospital-job-id="job-1"]'));
 await back();
 await poll(()=>tile('درخواست‌ها و اعزام'));
 (document.querySelector('details.line-manager-queue') as HTMLDetailsElement).open=true;
 tile('تنظیمات سرویس و قطعات دستگاه').click();
 await poll(()=>Array.from(document.querySelectorAll('summary')).some(el=>el.textContent==='تعاریف فرم دستگاه و فیلترهای سرویس'));
 await back();
 await poll(()=>tile('مراکز، دستگاه‌ها و حساب مرکز'));
 tile('مراکز، دستگاه‌ها و حساب مرکز').click();
 await poll(()=>field('نام مرکز یا مشخصات دستگاه'));
 await set('نام مرکز یا مشخصات دستگاه','مهرگان');
 await click('پروندهٔ مرکز');
 await click('افراد و تماس‌ها');
 await poll(()=>text('حساب مسئول مرکز'));
 check(document.documentElement.scrollWidth<=innerWidth+1,'Manager layout overflows');
 actualApp=true;
 root.render(<Home key="assigned-manager"/>);
 const homeRow=(id:string)=>document.querySelector<HTMLButtonElement>('.line-manager-home [data-hospital-return-row="task:'+id+'"]');
 (await poll(()=>homeRow('dispatch-duty'))).click();
 await poll(()=>document.querySelector('[data-hospital-job-id="dispatch-job"]'));
 check(!!text('برنامه‌ریزی اعزام'),'Real accepted job exposes scheduling');
 check(!!text('بازگشت به خانهٔ نقش'),'Home-origin job labels the return');
 await back();
 await poll(()=>document.activeElement===homeRow('dispatch-duty'));
 (await poll(()=>homeRow('parts-duty'))).click();
 await poll(()=>document.querySelector('[data-hospital-part-request-id="parts-request-87"]'));
 check(!!text('بررسی درخواست')&&!document.body.textContent?.includes('قطعهٔ دیگر همین مأموریت'),'Only the chosen request opens');
 await click('بررسی درخواست');
 await poll(()=>Array.from(document.querySelectorAll('[role=dialog]')).some(el=>el.textContent?.includes('فیلتر ورودی کمپرسور')));
 await back();
 await poll(()=>!document.querySelector('[role=dialog]')&&!!document.querySelector('[data-hospital-part-request-id="parts-request-87"]'));
 await back();
 await poll(()=>document.activeElement===homeRow('parts-duty'));
 const nudge=()=>document.querySelector<HTMLButtonElement>('.task-nudge button[aria-label^="باز کردن کار فرایندی"]');
 await poll(()=>nudge()?.textContent?.includes('۲ کار فرایندی باز'));
 (await poll(nudge)).click();
 await poll(()=>document.activeElement?.getAttribute('data-hospital-return-row')==='task:dispatch-duty');
 await back();
 await poll(()=>homeRow('dispatch-duty'));
 await click('مشاهده همهٔ کارها');
 const search=()=>document.querySelector<HTMLInputElement>('[aria-label="جست‌وجو در کارها"]');
 const fullRow=()=>document.querySelector<HTMLButtonElement>('.cartable-list .cartable-open');
 await fill(await poll(search),'parts-request-87');
 await poll(()=>document.querySelectorAll('.cartable-list .cartable-row').length===1);
 fullRow()!.click();
 await poll(()=>document.querySelector('[data-hospital-part-request-id="parts-request-87"]'));
 check(!!text('بازگشت به کارتابل'),'Full-cartable origin labels the return');
 history.back();
 await poll(()=>search()?.value==='parts-request-87'&&document.activeElement===fullRow());
 await fill(await poll(search),'dispatch-job');
 await poll(()=>document.querySelectorAll('.cartable-list .cartable-row').length===1&&fullRow()?.closest('article')?.textContent?.includes('dispatch-job'));
 fullRow()!.click();
 await poll(()=>document.querySelector('[data-hospital-job-id="dispatch-job"]'));
 await back();
 await poll(()=>search()?.value==='dispatch-job'&&document.activeElement===fullRow());
 await fill(await poll(search),'parts-request-87');
 await poll(()=>document.querySelectorAll('.cartable-list .cartable-row').length===1&&fullRow()?.closest('article')?.textContent?.includes('parts-request-87'));
 fullRow()!.click();
 await poll(()=>document.querySelector('[data-hospital-part-request-id="parts-request-87"]'));
 await click('بررسی درخواست');
 await set('توضیح این مرحله','بررسی قطعهٔ همین پرونده');
 await click('تأیید و ثبت مرحله');
 await poll(()=>[...document.querySelectorAll('[role=alert]')].some(el=>el.textContent==='ثبت آزمایشی رد شد.'));
 check(nudge()?.textContent?.includes('۲ کار فرایندی باز'),'A rejected save keeps the work in the floating count');
 failPart=false;
 await click('تأیید و ثبت مرحله');
 await poll(()=>!document.querySelector('[role=dialog]')&&[...document.querySelectorAll('[role=status]')].some(el=>el.textContent==='مرحله ثبت شد.'));
 await poll(()=>nudge()?.textContent?.includes('۱ کار فرایندی باز'));
 await back();
 await poll(()=>search()?.value==='parts-request-87'&&document.activeElement===search());
 check(!fullRow(),'A completed/removed item returns to the preserved search with no misleading row');
 await back();
 await poll(()=>homeRow('dispatch-duty'));
 check(document.documentElement.scrollWidth<=innerWidth+1,'Assigned role layout overflows');
 reviewState='submitted';
 window.dispatchEvent(new Event('nafasyar-tasks-changed'));
 await poll(()=>nudge()?.textContent?.includes('پاسخ آماده بررسی'));
 nudge()!.click();
 const reviewAction=await poll(()=>text('بررسی نتیجه'));
 reviewAction.click();
 await fill(await poll(()=>field('توضیح تصمیم شما')),'مدرک بررسی و تأیید شد');
 const approve=await poll(()=>document.querySelector<HTMLButtonElement>('[role=dialog] button[type=submit]'));
 check(approve.textContent==='تأیید و تکمیل','The primary supervisor button describes the final decision');
 approve.click();
 await poll(()=>!nudge()&&!document.querySelector('.cartable-row')&&[...document.querySelectorAll('[role=status]')].some(el=>el.textContent==='پاسخ تأیید شد. این کار انجام شد.'));
 check(!document.querySelector('.cartable-row'),'Supervisor approval closes the final task on both surfaces');
}
verify().then(()=>document.getElementById('result')!.textContent='PASS').catch(error=>document.getElementById('result')!.textContent=String(error.stack||error));
`);
 const {build}=await import('vite');
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:{'lucide-react':require.resolve('lucide-react'),'react-dom/client':require.resolve('react-dom/client'),'react/jsx-runtime':require.resolve('react/jsx-runtime'),'react':require.resolve('react'),'@':root}},
  define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'silent',
  build:{outDir:out,emptyOutDir:false,lib:{entry,formats:['iife'],name:'HospitalFixture',fileName:()=> 'fixture.js'}}});
 const fixtureCss=fs.readdirSync(out).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(out,f),'utf8')).join('\n');
 const appCss=path.join(root,'dist/client/_next/static/css');
 const commonCss=fs.existsSync(appCss)?fs.readdirSync(appCss).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(appCss,f),'utf8')).join('\n'):'';
 const server=http.createServer((req,res)=>{
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(out,'fixture.js')));return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+commonCss+fixtureCss+'</style><body><div id="root"></div><pre id="result" hidden></pre><script src="/fixture.js"></script></body></html>');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=spawn(chrome,['--headless','--disable-gpu','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+out,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let socket;
 try{
  const portFile=path.join(out,'DevToolsActivePort');
  for(let i=0;i<100&&!fs.existsSync(portFile);i++)await wait(70);
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map();let next=0;
  socket.onmessage=event=>{const reply=JSON.parse(event.data),promise=pending.get(reply.id);if(promise){pending.delete(reply.id);reply.error?promise.reject(reply.error):promise.resolve(reply.result);}};
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  for(const width of [320,1280]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
   await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?width='+width});
   let result;
   for(let i=0;i<200&&!result;i++){
    await wait(100);
    const observed=await call('Runtime.evaluate',{expression:"document.getElementById('result')?.textContent"});
    result=observed.result.value;
   }
   assert.equal(result,'PASS',width+'px '+result);
   console.log('PASS hospital roles '+width+'px: manager home, exact dispatch/part, header and browser return, row focus, preserved search, rejected save keeps work, successful part stage updates the floating count and removes the row, supervisor approval clears the last notification.');
  }
 }finally{socket?.close();browser.kill();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
