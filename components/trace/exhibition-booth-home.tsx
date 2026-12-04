'use client';

import {useEffect,useRef,useState} from 'react';
import {ClipboardPlus,FileBarChart,MapPin,QrCode} from 'lucide-react';
import {DailyWorkNotice} from './daily-work-tracker';
import {eventApi} from './event-controls';
import {ExhibitionVisits,type Visit} from './exhibition-visits';
import {ExhibitionLeadReport} from './exhibition-lead-report';
import {CameraCodeScanner} from './camera-code-scanner';
import {BoothAttendanceQr} from './booth-attendance-qr';
import {currentPosition} from './personnel-field-work';
import {SolarDate} from './solar-date';
import {formatDate,formatDateTime,localDay} from '@/lib/persian-date';
import {hospitalCenterMapLink,type HospitalPoint} from '@/lib/hospital-location';
import type {BoothAttendance,PlannedBoothAttendance} from '@/lib/exhibition-contract';

export type BoothEvent={id:string;revision:number;name:string;brief:string;place:string;start:string;end:string;mapLink?:string;mapPoint?:HospitalPoint|null;cardToken?:string;canManageBooth?:boolean};
type Attendance=BoothAttendance|PlannedBoothAttendance;
type BoothData={attendance?:Attendance;canShowAttendanceQr?:boolean;drafts:Visit[]};
type ReportData={day:string;summary:{visits:number;drafts:number;presented:number};count:number;page:number;pages:number;visits:Visit[]};
type Screen='home'|'report'|'visit'|'qr'|'team-visits'|'lead-report';
const nf=new Intl.NumberFormat('fa-IR');
const matchText={inside:'داخل محدوده',outside:'خارج از محدوده',uncertain:'دقت برای تطبیق کافی نیست',qr:'ثبت با کد مسئول رویداد',station:'ثبت با ایستگاه نمایشگاه'};
const workState={field_planned:'آمادهٔ ثبت شروع',field_running:'شروع ثبت شده',manager:'در انتظار تأیید مدیر',approved:'تأیید شده',cancelled:'لغو شده',rejected:'رد شده'} as Record<string,string>;

async function sendBoothAttendance(body:string,account:string){
 const headers={'Content-Type':'application/json',...(account?{'x-assistant-account':account}:{})};
 for(let attempt=0;attempt<2;attempt++){
  const signal=AbortSignal.timeout(8000);
  try{
   const response=await fetch('/api/personnel',{method:'POST',headers,body,signal});
   if(response.status===401)throw Error('نشست شما منقضی شده است. دوباره وارد هم‌نفس شوید.');
   if([502,503,504].includes(response.status))continue;
   const value=await response.json() as {error?:string;saved?:boolean};
   if(!response.ok)throw Error(value.error||'ثبت حضور انجام نشد.');
   if(value.saved)return true;
  }catch(error){
   if(!signal.aborted&&!(error instanceof TypeError||error instanceof SyntaxError))throw error;
  }
 }
 return false;
}

export function BoothHome({event,account,onExit,attendanceOnly=false}:{event:BoothEvent;account:string;onExit:()=>void;attendanceOnly?:boolean}){
 const [screen,setScreen]=useState<Screen>('home'),[returnTo,setReturnTo]=useState<'home'|'report'>('home'),[visit,setVisit]=useState<Visit>();
 const [data,setData]=useState<BoothData>(),[refresh,setRefresh]=useState(0),[error,setError]=useState(''),[message,setMessage]=useState('');
 const link=hospitalCenterMapLink(event.mapLink,event.mapPoint);
 const publicPath=event.cardToken?'/exhibition/'+event.id+'/'+event.cardToken:'';
 useEffect(()=>{
  const stop=new AbortController();
  setError('');
  eventApi<BoothData>('?event='+encodeURIComponent(event.id)+'&home=1',undefined,stop.signal,account)
   .then(setData).catch(e=>{if(!stop.signal.aborted)setError(e.message);});
  return ()=>stop.abort();
 },[event.id,account,refresh]);
 function openVisit(row?:Visit,from:'home'|'report'='home'){
  setVisit(row);setReturnTo(from);setMessage('');setScreen('visit');
 }
 function saved(draft:boolean){
  setScreen(returnTo);setMessage(draft?'بازدید ناقص ذخیره شد.':'بازدید ثبت شد.');
  setRefresh(n=>n+1);
 }
 return <main className={'shell exhibition-workspace'+(screen==='lead-report'?'':' exhibition-booth')} dir="rtl">
  <header className="exhibition-header">
   <div className="exhibition-brand"><img src="/brand/nafasyar-icon.svg" width="33" height="37" alt=""/><strong>نفس‌یار طب</strong></div>
   <button type="button" className="btn" onClick={onExit}>رویدادهای من</button>
  </header>
  {screen!=='lead-report'&&<section className="exhibition-booth-hero">
   <h1>{event.name}</h1>
   {event.canManageBooth&&!attendanceOnly&&<p>مسئول غرفه</p>}
   <p>{event.place} · {formatDate(event.start)} تا {formatDate(event.end)}</p>
   {link&&<a href={link} target="_blank" rel="noopener noreferrer"><MapPin size={16} aria-hidden="true"/> مسیر نمایشگاه</a>}
  </section>}
  {message&&<p className="notice" role="status">{message}</p>}
  {screen==='home'&&<>
   {data?.canShowAttendanceQr&&<BoothAttendanceQr eventId={event.id} account={account}/>}
   {!attendanceOnly&&<>
    <button type="button" className="btn primary exhibition-new-visit" onClick={()=>openVisit()}><ClipboardPlus size={20} aria-hidden="true"/> ثبت بازدید جدید</button>
    {event.canManageBooth&&<button type="button" className="btn exhibition-home-tool" onClick={()=>setScreen('team-visits')}>بازدیدها و سرنخ‌های غرفه</button>}
    {event.canManageBooth&&<button type="button" className="btn exhibition-home-tool" onClick={()=>{setScreen('lead-report');setMessage('')}}><FileBarChart size={18} aria-hidden="true"/> گزارش سرنخ‌های نمایشگاه</button>}
    <button type="button" className="btn exhibition-home-tool" onClick={()=>{setScreen('report');setMessage('')}}><FileBarChart size={18} aria-hidden="true"/> گزارش روزانهٔ من</button>
    {publicPath&&<button type="button" className="btn exhibition-home-tool" onClick={()=>setScreen('qr')}><QrCode size={18} aria-hidden="true"/> کارت ویزیت و کاتالوگ‌ها</button>}
   </>}
   {error?<p className="notice error" role="alert">{error} <button className="link" type="button" onClick={()=>setRefresh(n=>n+1)}>تلاش دوباره</button></p>:
    data?<BoothAttendanceCard work={data.attendance} account={account} onSaved={()=>setRefresh(n=>n+1)}/>:<p role="status">در حال دریافت برنامهٔ حضور…</p>}
   {!attendanceOnly&&data&&<section className="flow-card"><h3>بازدیدهای ناقص من</h3>
    {!data.drafts.length?<p className="subtle">بازدید ناقصی برای تکمیل ندارید.</p>:data.drafts.map(row=><VisitRow key={row.id} row={row} onOpen={()=>openVisit(row)}/>)}
   </section>}
  </>}
  {(screen==='report'||screen==='visit'&&returnTo==='report')&&<div hidden={screen!=='report'}>
   <PersonalReport event={event} account={account} refresh={refresh} onOpen={row=>openVisit(row,'report')} onBack={()=>{setScreen('home');setMessage('')}}/>
  </div>}
  {screen==='visit'&&<ExhibitionVisits managed={event} beginVisit editorOnly initialVisit={visit} account={account}
   onSaved={saved} onExit={()=>setScreen(returnTo)}/>}
  {screen==='team-visits'&&event.canManageBooth&&<ExhibitionVisits managed={event} account={account} onExit={()=>setScreen('home')}/>}
  {screen==='lead-report'&&event.canManageBooth&&<ExhibitionLeadReport key={event.id} event={event} account={account} onBack={()=>setScreen('home')}/>}
  {screen==='qr'&&<BoothQR path={publicPath} onBack={()=>setScreen('home')}/>}
  <DailyWorkNotice/>
 </main>;
}

function VisitRow({row,onOpen}:{row:Visit;onOpen:()=>void}){
 return <div className="exhibition-visit-row">
  <div><strong>{row.data.person||row.data.company||'بازدید بدون نام'}</strong>
   <p className="subtle">{[row.data.person&&row.data.company,row.data.position,formatDateTime(row.created||row.updated)].filter(Boolean).join(' · ')}</p>
   {row.data.presented&&<span className="badge good">پرزنت انجام شد</span>}
  </div>
  <button type="button" className="btn" onClick={onOpen}>{row.data.draft?'تکمیل پرونده':'باز کردن پرونده'}</button>
 </div>;
}

function PersonalReport({event,account,refresh,onOpen,onBack}:{event:BoothEvent;account:string;refresh:number;onOpen:(row:Visit)=>void;onBack:()=>void}){
 const [day,setDay]=useState('');
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[presented,setPresented]=useState(''),[page,setPage]=useState(1);
 const [result,setResult]=useState<ReportData>(),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{
  const stop=new AbortController();
  setLoading(true);setError('');
  const timer=setTimeout(()=>{
   const query=new URLSearchParams({event:event.id,reportDay:day||'today',q:search,status,presented,page:String(page)});
   eventApi<ReportData>('?'+query,undefined,stop.signal,account).then(value=>{if(!stop.signal.aborted)setResult(value);})
    .catch(e=>{if(!stop.signal.aborted)setError(e.message);}).finally(()=>{if(!stop.signal.aborted)setLoading(false);});
  },search?200:0);
  return ()=>{clearTimeout(timer);stop.abort();};
 },[day,search,status,presented,page,refresh,event.id,account]);
 return <section className="flow-card exhibition-personal-report">
  <div className="exhibition-title"><h2>گزارش روزانهٔ من</h2><button type="button" className="btn" onClick={onBack}>بازگشت به رویداد</button></div>
  <SolarDate label="روز گزارش" value={day||result?.day||localDay()} onChange={value=>{setDay(value);setPage(1)}}/>
  {day&&<button className="btn" type="button" onClick={()=>{setDay('');setPage(1)}}>نمایش ثبت‌های امروز</button>}
  <label className="field">جست‌وجوی بازدیدکننده<input type="search" value={search} maxLength={100} placeholder="نام، مجموعه، سمت یا موبایل" onChange={e=>{setSearch(e.target.value);setPage(1)}}/></label>
  <details><summary>فیلترهای بیشتر</summary>
   <div className="formgrid">
    <label className="field">وضعیت پرونده<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">همه</option><option value="draft">ناقص</option><option value="complete">تکمیل‌شده</option></select></label>
    <label className="field">وضعیت پرزنت<select value={presented} onChange={e=>{setPresented(e.target.value);setPage(1)}}><option value="">همه</option><option value="yes">انجام شده</option><option value="no">ثبت نشده</option></select></label>
   </div>
  </details>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {loading&&<p role="status">در حال دریافت بازدیدها…</p>}
  {result&&(!day||result.day===day)&&!error&&!loading&&<>
   <dl className="exhibition-report-counts" aria-label="آمار کل این روز">
    <div><dt>بازدید ثبت‌شده</dt><dd>{nf.format(result.summary.visits)}</dd></div>
    <div><dt>نفر پرزنت‌شده</dt><dd>{nf.format(result.summary.presented)}</dd></div>
    <div><dt>پروندهٔ ناقص</dt><dd>{nf.format(result.summary.drafts)}</dd></div>
   </dl>
   <p className="subtle">{nf.format(result.count)} نتیجه</p>
   {result.visits.length?result.visits.map(row=><VisitRow key={row.id} row={row} onOpen={()=>onOpen(row)}/>):<p>بازدیدی با این شرایط پیدا نشد.</p>}
   {result.pages>1&&<div className="tools">
    <button type="button" className="btn" disabled={page<=1} onClick={()=>setPage(page-1)}>صفحهٔ قبل</button>
    <span>{nf.format(result.page)} از {nf.format(result.pages)}</span>
    <button type="button" className="btn" disabled={page>=result.pages} onClick={()=>setPage(page+1)}>صفحهٔ بعد</button>
   </div>}
  </>}
 </section>;
}

function BoothAttendanceCard({work,account,onSaved}:{work?:Attendance;account:string;onSaved:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[scanning,setScanning]=useState(false);
 const pending=useRef(false);
 const needsLocation=work?.needsLocation;
 const recorded=work&&'id' in work?work:undefined;
 const canMark=work?.state==='field_planned'||work?.state==='field_running';
 async function mark(qr?:string){
  if(!work||!canMark||qr===undefined&&needsLocation||pending.current)return;
  setScanning(false);
  pending.current=true;setBusy(true);setError('');
  try{
   const evidence=qr===undefined?{position:await currentPosition()}:{qr};
   const target='eventId' in work?{eventId:work.eventId,eventRevision:work.eventRevision,revision:0}:{recordId:work.id,revision:work.revision};
   const body=JSON.stringify({id:crypto.randomUUID(),mode:work.state==='field_running'?'field_end':'field_start',...target,notes:'',confirmed:true,...evidence});
   if(await sendBoothAttendance(body,account)){
    window.dispatchEvent(new Event('nafasyar-tasks-changed'));onSaved();
   }else{
    setError('تأیید ثبت حضور از سرور نرسید. وضعیت حضور را تازه کنید.');
   }
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);pending.current=false;}
 }
 return <section className="flow-card exhibition-attendance">
  <h3>حضور امروز</h3>
  {!work?<p className="subtle">برای امروز برنامهٔ حضور در این رویداد ثبت نشده است.</p>:<>
   <p>{workState[work.state]||work.state}</p>
   {([['شروع',recorded?.start],['پایان',recorded?.end]] as const).map(([label,point])=>point&&<p className="subtle" key={label}>{label} · {formatDateTime(point.at)} · {matchText[point.match]}{'distance' in point&&' · '+nf.format(point.distance)+' متر'}</p>)}
   {recorded?.note&&<p>{recorded.note}</p>}
   {canMark&&needsLocation&&<p className="subtle">برای ثبت با موقعیت گوشی، پین دقیق رویداد باید ثبت شده باشد. اسکن کد مسئول رویداد در دسترس است.</p>}
   {canMark&&<div className="tools"><button type="button" className="btn" disabled={busy||needsLocation} onClick={()=>void mark()}>
    {busy?'در حال ثبت موقعیت…':work.state==='field_running'?'ثبت پایان و موقعیت':'ثبت شروع و موقعیت'}
   </button>
   {!scanning&&<button type="button" className="btn" disabled={busy} onClick={()=>setScanning(true)}>{work.state==='field_running'?'اسکن کد خروج':'اسکن کد ورود'}</button>}</div>}
   {scanning&&canMark&&<CameraCodeScanner autoStart disabled={busy} onScan={code=>void mark(code)}/>}
  </>}
  {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>{setError('');onSaved()}}>تازه‌سازی وضعیت حضور</button></p>}
 </section>;
}

function BoothQR({path,onBack}:{path:string;onBack:()=>void}){
 const [mode,setMode]=useState<'page'|'contact'>('page'),[image,setImage]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  if(!path)return;
  const stop=new AbortController();
  setImage('');setError('');
  async function generate(){
   const {exhibitionQrImage}=await import('@/lib/exhibition-qr');
   let text=new URL(path,window.location.href).href;
   if(mode==='contact'){
    const res=await fetch(path+'/asset?contact=1',{cache:'no-store',signal:stop.signal});
    if(!res.ok)throw Error();
    text=await res.text();
   }
   const result=await exhibitionQrImage(text,mode);
   if(!stop.signal.aborted)setImage(result);
  }
  generate().catch(()=>{if(!stop.signal.aborted)setError('ساخت QR ممکن نشد. تنظیمات عمومی رویداد را بررسی کنید.');});
  return ()=>stop.abort();
 },[mode,path]);
 return <section className="flow-card exhibition-card-view">
  <div className="exhibition-title"><h2>کارت ویزیت غرفه</h2><button type="button" className="btn" onClick={onBack}>بازگشت به رویداد</button></div>
  <div className="tools" role="group" aria-label="نوع QR">
   <button type="button" className={'btn '+(mode==='page'?'primary':'')} aria-pressed={mode==='page'} onClick={()=>setMode('page')}>صفحهٔ کاتالوگ‌ها</button>
   <button type="button" className={'btn '+(mode==='contact'?'primary':'')} aria-pressed={mode==='contact'} onClick={()=>setMode('contact')}>ذخیرهٔ مخاطب</button>
  </div>
  {image?<img className="exhibition-qr" src={image} alt={mode==='contact'?'QR ذخیره اطلاعات تماس':'QR صفحهٔ بازدیدکننده'}/>:<p role={error?'alert':'status'}>{error||'در حال ساخت QR…'}</p>}
  <a className="btn" href={path} target="_blank" rel="noopener noreferrer">دیدن صفحهٔ بازدیدکننده</a>
 </section>;
}
