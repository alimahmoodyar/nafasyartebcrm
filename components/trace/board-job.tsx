'use client';
import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import {Cpu,History,Settings,ChevronLeft,FlaskConical,Printer,Minus,Plus} from 'lucide-react';
import {serviceDeviceQr,boardLinkKey,boardActivationOrigin} from '@/lib/service-device-contract';
import {latinDigits,formatDate} from '@/lib/persian-date';
import {CameraCodeScanner} from './camera-code-scanner';
import {normalizeTransportScan} from '@/lib/transport-scan-contract';
import './board-station.css';
import {InstallerSource,StationVersion,stationVersion,SwdStatus,type SwdInfo} from './station-version';
import {boardLabel} from './board-label';
import {OxygenDesk,OxygenHistory,OxygenPolicy} from './oxygen83';
import {BoardManagement,LabResult,type LabRecord} from './board-management';
import {Activity} from 'lucide-react';

type TrialChoice={notes?:string;id:string;name:string;requiresUpdate?:boolean;managed?:boolean};
type Selection={revision:number;items:(TrialChoice&{selected:boolean;available:boolean;hash:string})[]};
type Product={activeVersion?:string;trials?:TrialChoice[];productId:string;name:string;model:string;active:string|null;revision:number;trial?:string};
type Version={id:string;model:string;board:string;version:string;name?:string;hash?:string};
type Preview={labelName?:string|null;labelModel?:string|null;claim?:string;unused?:boolean;protocol?:string;swap?:Exchange;ownSwap?:boolean;completedSwap?:string;requiresErase?:boolean;product:string;body:string;revision:number;model:string;version:string;board:string;printedOnly?:boolean;qr?:string};
const states={retired:'برد قبلی · جدا شده',returned:'آمادهٔ تکرار',done:'موفق',failed:'ناموفق',expired:'مهلت تمام شده',pending:'در انتظار نتیجه'};
type Job={report?:LabRecord|null;labelModel?:string|null;operatorName?:string;issuerName?:string;id:number;serial:string;body:string;code:string|null;activation?:string;issued_at:number;recorded_at:number|null;version:string;model:string;state:keyof typeof states};
type Report={jobs:Job[];before:number|null};
const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
const titles:Record<string,string>={technical:'شناسنامه محصولات · نرم‌افزار برد',quality:'کنترل سریالی محصول · نتیجهٔ پروگرام','line-manager':'گزارش‌های تولید · پروگرام برد',admin:'مدیریت پروگرام بردها'};
const modes=[{key:'issue',name:'پروگرام برد',Icon:Cpu},{key:'lab',name:'آزمایشی',Icon:FlaskConical},{key:'oxygen',name:'سنسور اکسیژن',Icon:Activity},{key:'history',name:'سوابق پروگرام',Icon:History},{key:'settings',name:'تنظیمات ایستگاه',Icon:Settings}];
async function api<T>(query:Record<string,string>,data?:Record<string,string>):Promise<T>{
 const res=await fetch('/api/board-station?'+new URLSearchParams(query),{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await res.json().catch(()=>null) as (T & {error?:string})|null;
 if(!res.ok||!value)throw Error(value?.error||'پاسخ ایستگاه دریافت نشد. دوباره بررسی کنید.');
 return value;
}
type LocalState=SwdInfo&{stationVersion?:string;autoQueue?:boolean;managedModels?:boolean;beforeSerial?:boolean;retryCapable?:boolean;interruptedRef?:string;returned?:boolean;labErase?:boolean;retryLab?:boolean;busyReason?:string|null;agent:string;chip?:string;usb:boolean;tool:boolean;probe:boolean;advice?:string;phase:string;step:number;message?:string};
type Sealed={body:string;serial:string;sealed:string;lab?:boolean;protocol:string;fingerprint:string};
const endpoint='http://127.0.0.1:18746/hn/';
async function local(action:'confirm-return'|'status'|'probe'|'start',run='',ticket?:Sealed):Promise<LocalState>{
 const signal=AbortSignal.timeout(action==='confirm-return'?30000:6000);
 const res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal,
  headers:{'Content-Type':'application/json','X-HamNafas':'1'},
  body:JSON.stringify({action,run,...(ticket?{envelope:ticket.sealed,body:ticket.body,protocol:ticket.protocol,lab:!!ticket.lab}:{})})});
 if(!res.ok)throw Error('پاسخ ایستگاه نامعتبر است.');
 const s=await res.json() as LocalState;
 if(!/^[a-f0-9]{512}$/.test(s.agent)||!s.phase)throw Error('ایستگاه را به‌روزرسانی کنید.');
 return s;
}
async function keyFor(agent:string){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(agent))),v=>v.toString(16).padStart(2,'0')).join('');
}
function useStation(enabled:boolean){
 const [state,set]=useState<LocalState>(),[key,identify]=useState('');
 const [message,tell]=useState(''),[refresh,request]=useState(0),[waiting,wait]=useState(false);
 const statusOnly=useRef(false);
 const [online,connect]=useState(true);
 useEffect(()=>{
  if(!enabled)return;
  const changed=()=>connect(navigator.onLine);
  changed();window.addEventListener('online',changed);window.addEventListener('offline',changed);
  return ()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed)};
 },[enabled]);
 useEffect(()=>{
  if(!enabled)return;
  let live=true,timer:ReturnType<typeof setTimeout>,wasBusy=false;
  wait(true);tell('');identify('');set(undefined);
  async function poll(first:boolean){
   try{
    const found=await local(first?'probe':'status');
    if(!live)return;
    if(found.probe){wait(true);set(found);timer=setTimeout(()=>void poll(false),900);return}
    const fingerprint=await keyFor(found.agent);
    if(!live)return;
    set(found);identify(fingerprint);wait(false);tell('');
    wasBusy=found.phase==='busy';
    // Refresh only the local queue. Never repeat probe, issue or start on a timer.
    if(wasBusy)timer=setTimeout(()=>void poll(false),5000);
   }catch{
    if(!live)return;
    set(undefined);identify('');wait(false);
    if(wasBusy){
     tell('پاسخ واسط قطع شد. هر ۵ ثانیه فقط وضعیت ایستگاه را بررسی می‌کنیم. برنامهٔ ویندوز و دسترسی مرورگر به شبکهٔ محلی را بررسی کنید.');
     timer=setTimeout(()=>void poll(false),5000);
    }else tell('برنامهٔ ویندوز روی این رایانه پاسخ نداد. نصب و دسترسی مرورگر به شبکهٔ محلی را بررسی کنید.');
   }
  }
  void poll(!statusOnly.current);statusOnly.current=false;
  return ()=>{live=false;clearTimeout(timer)};
 },[enabled,refresh]);
 return {state,key,online,waiting,message,check:()=>request(r=>r+1),readStatus:()=>{statusOnly.current=true;request(r=>r+1)}};
}
function stationBlock(s:LocalState,lab:boolean){
 if(s.retryLab&&lab)return 'آزمون قبلی این برد ناتمام است. برای دریافت سریال آزمایشی جدید، «پاک‌کردن کامل» را انتخاب کنید.';
 switch(s.retryLab?'lab-unverified':s.busyReason){
  case 'oxygen':return 'بررسی اتصال سنسور اکسیژن در جریان است. پس از پایان، اتصال برد را دوباره بررسی کنید.';
  case 'fetch-failed':return 'دریافت فایل قبلی کامل نشد و نوشتن شروع نشد. اتصال به هم‌نفس را بررسی کنید. واسط هر ۱۵ ثانیه ارسال گزارش خطا را تکرار می‌کند.';
  case 'programming':return 'برنامهٔ ویندوز در حال اجرای سفارش دیگری است. تا پایان کار، برد را جدا نکنید.';
  case 'finishing':return 'واسط هنوز درگیر عملیات قبلی است. اگر پنل سنسور باز است، بعد از پایان کار آن را ببندید. در غیر این صورت تا پایان عملیات صبر کنید.';
  case 'syncing':return 'نتیجهٔ برد قبلی در حال ارسال به هم‌نفس است. پروگرام را تکرار نکنید.';
  case 'receipt':return 'برد قبلی تأیید شده و رسیدش در صف ثبت است. اتصال به هم‌نفس را بررسی کنید. واسط هر ۱۵ ثانیه فقط ارسال رسید را تکرار می‌کند.';
  case 'lab-unverified':return 'نتیجهٔ آزمون قبلی در این ایستگاه نامشخص است. «سوابق آزمایشی» و برد قبلی را بررسی کنید. پاک‌کردن در بخش تولید این وضعیت را رفع نمی‌کند.';
  case 'production-unverified':return 'نتیجهٔ نوشتن یا تطبیق برد تولیدی قبلی نامشخص است. «سوابق تولید» و برد قبلی را بررسی کنید. پروگرام را تکرار نکنید.';
  default:return 'واسط ویندوز وضعیت مشغول گزارش کرده و جزئیات نداده است. در «سوابق پروگرام» آخرین سفارش تولید و آزمایش را بررسی کنید.';
 }
}
function exchangeStationHint(link:ReturnType<typeof useStation>,recovery?:string){
 const s=link.state;
 if(link.waiting)return 'در حال بررسی اتصال برد جایگزین هستیم. تا پایان بررسی صبر کنید.';
 if(!s)return link.message||'وضعیت ایستگاه مشخص نیست. «بررسی دوبارهٔ اتصال» را بزنید.';
 if(s.phase==='busy'){
  if(s.busyReason==='production-unverified'&&recovery){
   return s.beforeSerial
    ?'سفارش قبلی پیش از ثبت سریال متوقف شد. ابتدا سوابق آن را بررسی کنید و برای بازگرداندن همان سفارش، بالای فرم «آزاد کردن ایستگاه» را بزنید.'
    :'ثبت سریال برد قبلی قطعی نیست. برد قبلی را جدا نگه دارید و سوابق تولید را بررسی کنید. سپس طبق راهنمای بالای فرم وضعیت سفارش قبلی را مشخص کنید.';
  }
  return stationBlock(s,false);
 }
 if(!s.autoQueue)return 'برای تعویض، واسط جدید ایستگاه لازم است. از «تنظیمات ایستگاه» آن را به‌روزرسانی کنید.';
 if(!s.chip&&!s.advice&&!s.tool&&!s.usb)return 'اتصال برد هنوز بررسی نشده است. بالای صفحه «بررسی دوبارهٔ اتصال» را بزنید.';
 if(!s.tool)return 'ابزار پروگرام در دسترس نیست. نصب STM32CubeProgrammer و درایور ST-LINK را بررسی کنید و «بررسی دوبارهٔ اتصال» را بزنید.';
 if(!s.usb||!s.chip){
  const reason=s.advice||(!s.usb?'ارتباط با ST-LINK برقرار نیست. کابل USB و درایور را بررسی کنید.':'شناسهٔ تراشه خوانده نشد. تغذیه و سیم‌های برد جایگزین را بررسی کنید.');
  return reason+' سپس «بررسی دوبارهٔ اتصال» را بزنید.';
 }
 if(!link.key)return 'شناسهٔ ایستگاه آماده نیست. «بررسی دوبارهٔ اتصال» را بزنید.';
 if(s.phase!=='idle')return 'ایستگاه هنوز آزاد نیست. وضعیت عملیات قبلی را در «سوابق پروگرام» بررسی کنید.';
 return '';
}
function stationWorking(state?:LocalState){
 return !!state&&(state.probe||['busy','running','syncing','pending','uncertain'].includes(state.phase));
}
function StationStatus({link,busy}:{link:ReturnType<typeof useStation>;busy:boolean}){
 const {state:s,message,waiting,online}=link;
 return <div className="hn-link" aria-live="polite">
 <div className="hn-devices">{[
 ['برنامهٔ ویندوز',s?'در پس‌زمینه':'در دسترس نیست',!!s],
 ['ST-LINK',s?.usb?'شناسایی شد':'در انتظار اتصال',s?.usb],
 ['برد',s?.chip?'…'+s.chip.slice(-6):'در انتظار اتصال',!!s?.chip],
 ['هم‌نفس',online?'آنلاین':'آفلاین',online]
 ].map(([label,txt,ok])=><div key={String(label)}><strong>{label}</strong><span data-ok={!!ok}>{waiting&&!s?'در حال بررسی…':<>{ok?'✓ ':'! '}<bdi>{txt}</bdi></>}</span></div>)}</div>
 <StationVersion kind="board" installed={s?.stationVersion} checking={waiting&&!s} connected={!!s} managed={s?.managedModels} locked={busy||stationWorking(s)}/>
 {message&&<p className="notice">{message}</p>}
 {!waiting&&s?.chip&&<SwdStatus info={s}/>}
 {!waiting&&s?.advice&&<p>{s.advice}</p>}
 <div className="tools">
 <button type="button" className="btn" disabled={waiting} onClick={link.check}>بررسی دوبارهٔ اتصال</button>
 </div>
 </div>;
}
const tasks=['تطبیق تراشه','دریافت و بررسی فایل برد','پروگرام و تطبیق حافظه','ثبت سریال دستگاه','خواندن و تأیید کد ده‌رقمی','ثبت رسید در هم‌نفس'];
function Progress({state}:{state?:LocalState}){
 const step=state?.step??0;
 return <div className="hn-steps"><h3>مراحل پروگرام</h3><progress max={6} value={step}/>{tasks.map((v,i)=><div key={v} data-current={i===step&&state?.phase!=='failed'}><b>{step>i?'✓':(i+1).toLocaleString('fa-IR')}</b>{v}</div>)}</div>;
}
const swapLabels={pending:'نیاز به بررسی برد جایگزین',approved:'مجوز یک‌بارمصرف آماده است',rejected:'رد شده',issued:'مجوز صادر شده',sent:'در انتظار نتیجهٔ برد جدید',failed:'تعویض ناموفق',done:'تعویض انجام شد'};
const reviewLabels={
 registered:'این برد قبلاً با موفقیت پروگرام شده است.',
 retired:'برد قبلاً تعویض شده و از سریال قبلی جداست.',
 unresolved:'نتیجهٔ سفارش قبلی قطعی نیست. ابتدا رسید همان سفارش را در ایستگاه قبلی بررسی کنید.',
 failed:'پروگرام قبلی ناموفق بوده است. با آزادسازی، سابقهٔ قبلی حفظ می‌شود و برد در مرحلهٔ پروگرام کامل پاک می‌شود.',
 locked:'ارسال برنامه برای سفارش دیگری شروع شده است. ابتدا نتیجهٔ همان تعویض را بررسی کنید.',
 lab:'آزمایش این برد هنوز بسته نشده است. ابتدا نتیجه را در بخش آزمایشی بررسی کنید.',
 reserved:'این برد مجوز تعویض دیگری دارد. ابتدا تکلیف آن مجوز را مشخص کنید.'
};
type ChipReview={guidance?:string;state:keyof typeof reviewLabels;operatorName?:string;body?:string;at?:number;releaseKey?:string};
function ExchangeReview({item}:{item:Exchange}){
 const r=item.review||item.released;
 if(!r)return null;
 return <div className="hn-exchange-hint">
  <strong>{item.review?(r.guidance||(
   r.releaseKey&&r.state==='registered'?'برد روی سریال زیر ثبت موفق دارد. فقط اگر از دستگاه قبلی جدا شده ادامه دهید. سریال قبلی به صف پروگرام برمی‌گردد و سابقه‌اش حفظ می‌شود.':
   r.releaseKey&&r.state==='unresolved'?'رسید قطعی نرسیده است. با ادامه، عملیات قبلی بسته می‌شود و سریال قبلی به صف پروگرام برمی‌گردد.':
   reviewLabels[r.state])):r.state==='failed'?'برد از سفارش ناموفق آزاد شد. سابقهٔ آن حفظ شد.':'برد برای تعویض آزاد شد. سابقهٔ قبلی حفظ شد.'}</strong>
  <div>{r.body&&<>سریال قبلی <bdi>{r.body}</bdi></>}{r.operatorName&&<> · {r.operatorName}</>}{r.at&&<> · {date.format(r.at)}</>}</div>
 </div>;
}
type Exchange={cancelledBy?:string;previousProduction?:{version:string};blocked?:string;production?:{version:string;revision:number;board:string};direct?:boolean;review?:ChipReview;released?:ChipReview;id:string;body:string;model:string;oldUid:string;uid:string;reason:string;name:string;requested:number;state:keyof typeof swapLabels;version:string;revision:number;decisionBy?:string;finished?:number;expires?:number;oldCode:string;code?:string};
function ExchangeDesk(){
 const [items,set]=useState<Exchange[]>([]),[busy,lock]=useState(false),[error,fail]=useState(''),[after,next]=useState(''),[all,scope]=useState(false);
 async function load(history:boolean,cursor=''){
  lock(true);fail('');
  try{
   const data=await api<{items:Exchange[];after:string|null}>({view:'exchanges',role:'admin',all:history?'1':'0',after:cursor});
   set(prev=>cursor?[...prev,...data.items]:data.items);next(data.after||'');scope(history);
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 async function decide(s:Exchange,decision:string){
  lock(true);fail('');
  try{
   await api({role:'admin'},{action:'decide-exchange',id:s.id,body:s.body,chip:s.uid,decision,...(decision==='approved'&&s.review?.releaseKey?{releaseKey:s.review.releaseKey}:{})});
   await load(all);
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{void load(false)},[]);
 return <section className="hn-exchanges"><h3>تعویض برد دستگاه‌های پروگرام‌شده</h3>
  <div className="tools">{[false,true].map(n=><button type="button" className={'btn '+(n===all?'primary':'')} disabled={busy} key={String(n)} onClick={()=>void load(n)}>{n?'همهٔ درخواست‌ها':'منتظر تأیید'}</button>)}
   <button type="button" className="btn" disabled={busy} onClick={()=>void load(all)}>تازه‌سازی درخواست‌ها</button></div>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {!busy&&!error&&!items.length&&<p>درخواستی در این فهرست نیست.</p>}
  {items.map(s=><article className="hn-exchange" key={s.id}>
   <strong>{s.model} · سریال <bdi>{s.body}</bdi> · {s.cancelledBy?'لغو توسط مسئول پروگرام':s.state==='issued'&&Number(s.expires)<=Date.now()?'مجوز منقضی شده':swapLabels[s.state]}</strong>
   <span>{s.name} · {date.format(s.requested)} · نسخهٔ <bdi>{s.version}</bdi></span>
   <span>شمارهٔ پیگیری <bdi className="hn-swap-id">{s.id}</bdi></span>
   <p>{s.reason}</p><ExchangeReview item={s}/>
   <div>برد فعلی هنگام درخواست · <bdi>{s.oldUid}</bdi> · کد <bdi>{s.oldCode}</bdi></div>
   <div>برد جایگزین · <bdi>{s.uid}</bdi>{s.code&&<> · کد <bdi>{s.code}</bdi></>}</div>
   {s.previousProduction&&<span>نسخهٔ هنگام درخواست · <bdi>{s.previousProduction.version}</bdi></span>}
   {s.direct&&<span>تعویض مستقیم توسط مسئول پروگرام</span>}
   {s.decisionBy&&(!s.direct||s.state==='rejected')&&<span>تصمیم مدیر · <bdi>{s.decisionBy}</bdi></span>}
   {s.finished&&<span>پایان · {date.format(s.finished)}</span>}
   {s.state==='approved'&&<button type="button" disabled={busy} className="btn" onClick={()=>void decide(s,'rejected')}>لغو مجوز استفاده‌نشده</button>}
   {s.state==='pending'&&<div className="tools"><button type="button" disabled={busy||!!s.review&&!(s.review.state==='failed'&&s.review.releaseKey)} className="btn primary" onClick={()=>void decide(s,'approved')}>{s.review?.state==='failed'?'آزادسازی از سفارش ناموفق و تأیید یک‌بارمصرف تعویض':'تأیید یک‌بارمصرف تعویض'}</button>
    <button type="button" disabled={busy} className="btn" onClick={()=>void decide(s,'rejected')}>رد درخواست</button></div>}
  </article>)}
  {after&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(all,after)}>نمایش بیشتر</button>}
 </section>;
}
export function BoardTools({role,preview=false,users,bank}:{role:string;preview?:boolean;users?:()=>void;bank?:()=>void}){
 const operator=role==='board-operator';
 const [page,setPage]=useState(operator?'issue':role==='technical'?'approve':'history');
 const [expanded,setExpanded]=useState(false);
 if(!operator&&!titles[role])return null;
 return <section className="hn-board" dir="rtl">
 {operator?<><h2><Cpu size={23}/> ایستگاه پروگرام برد</h2>
  <div className="hn-board-tabs">{modes.map(({key,name,Icon})=><button type="button" className={'btn '+(page===key?'primary':'')} key={key} aria-pressed={page===key} onClick={()=>setPage(key)}><Icon size={18}/>{name}</button>)}</div></>:
  <button type="button" className="btn hn-board-open" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><Cpu size={20}/>{titles[role]}<ChevronLeft size={18}/></button>}
 {(operator||expanded)&&<div className="hn-board-card">
 {role==='admin'&&!preview?<BoardManagement api={api} bank={bank} history={<HistoryView role={role} preview={false}/>} station={<>
 <div className="tools"><button type="button" className="btn" onClick={users}>افراد و نقش‌ها · تخصیص مسئول پروگرام</button><Installer manual/></div>
 <p>با تخصیص نقش «مسئول پروگرام برد»، کاربر می‌تواند از هر رایانه‌ای که برنامهٔ ایستگاه روی آن نصب است اقدام کند. برای قطع دسترسی، نقش را بردارید.</p>
 <h3>درخواست‌های تعویض برد</h3><ExchangeDesk/></>}/>:<>
 {preview&&<p className="notice">پیش‌نمایش نقش است. اطلاعات واقعی و صدور مجوز فقط در حساب مسئول مربوطه در دسترس است.</p>}
 {!preview&&role==='technical'&&<OxygenPolicy role="technical" channel="production"/>}
 {!preview&&role==='technical'&&<OxygenHistory role="technical"/>}
 {!preview&&operator&&page==='history'&&<OxygenHistory role="board-operator"/>}
 {page==='settings'?<><div className="hn-board-receipt"><strong>نصب برنامهٔ ایستگاه برد</strong><Installer enabled={!preview}/></div><p>برنامهٔ قبلی را ببندید و ST-LINK را از USB جدا کنید. فایل نصب را اجرا کنید و اگر ویندوز اجازهٔ مدیر خواست، تأیید کنید.</p>
 <p>نصب درایور ST-LINK خودکار است. وقتی پیام آماده بودن درایور را دیدید، پروگرامر را وصل کنید و تأیید را بزنید. ایستگاه ارتباط را بررسی می‌کند.</p>
 <p>سرویس پس‌زمینه با ویندوز اجرا می‌شود. با حساب خودتان و نقش «مسئول پروگرام برد» وارد شوید. پس از شناسایی پروگرامر و برد می‌توانید کار را شروع کنید. رسید آفلاین بعد از اتصال خودکار ارسال می‌شود.</p><h3>چاپ لیبل</h3><p>افقی، عرض ۴۵ و ارتفاع ۳۰ میلی‌متر. تعداد لیبل را در ایستگاه انتخاب کنید. در پنجرهٔ چاپ مرورگر تعداد کپی را روی ۱ بگذارید.</p>{!preview&&<><PrinterChoice settings/><p>گودکس G500 و دلتا 2120T با درایور ویندوز، زبرا GX430t با USB و لیبل حرارتی بدون ریبون</p></>}</>:
 page==='history'?<HistoryView role={role} preview={preview}/>:operator&&page==='oxygen'?<OxygenDesk preview={preview}/>:<OrderForm key={page} lab={operator&&page==='lab'} technical={page==='approve'} role={role} preview={preview}/>}
 </>}
 </div>}
 </section>;
}
function Installer({enabled=true,manual=false}:{enabled?:boolean;manual?:boolean}){
 const [state,set]=useState<LocalState>(),[checking,wait]=useState(enabled&&!manual),[attempt,retry]=useState(0);
 useEffect(()=>{
  if(!enabled||(manual&&!attempt))return;
  let live=true;
  wait(true);
  local('status').then(s=>{if(live)set(s)},()=>{if(live)set(undefined)}).finally(()=>{if(live)wait(false)});
  return ()=>{live=false};
 },[enabled,attempt,manual]);
 return <div style={{width:'100%'}}>
  <StationVersion kind="board" installed={state?.stationVersion} connected={!!state} checking={checking} managed={state?.managedModels} locked={stationWorking(state)} hint={!enabled?'پیش‌نمایش':manual&&!attempt?'برای این رایانه بررسی کنید':undefined}/>
  {manual&&enabled&&<InstallerSource/>}
  {enabled&&<button type="button" className="btn" disabled={checking} onClick={()=>retry(i=>i+1)}>بررسی نسخهٔ واسط</button>}
 </div>;
}
function OrderForm({role,technical,preview,lab}:{role:string;technical:boolean;preview:boolean;lab:boolean}){
 const [reason,setReason]=useState(''),swapRun=useRef('');
 const [fresh,setFresh]=useState(false),[waiting,watch]=useState(''),[trial,setTrial]=useState<Job|null>(null);
 const requestId=useRef('');
 const [models,setModels]=useState<Product[]>([]),[product,pick]=useState(''),[body,enter]=useState(''),[versions,list]=useState<Version[]>([]),[version,choose]=useState('');
 const [order,show]=useState<Preview|null>(null),[busy,lock]=useState(false),[error,fail]=useState(''),[note,notify]=useState(''),[generation,reload]=useState(0);
 const epoch=useRef(0),selected=models.find(p=>p.productId===product);
 const [managed,restrict]=useState(false);
 const trialId=version||selected?.trial||'',trialChoice=selected?.trials?.find(v=>v.id===trialId);
 function clear(){setSendError('');setExisting('');setReason('');ask('');wipe(false);epoch.current++;show(null);notify('');fail('');lock(false)}
 useEffect(()=>{
  if(preview)return;
  const id=++epoch.current;
  lock(true);
  void (async()=>{
   let after='';const rows:Product[]=[];
   do{
    const part:{models:Product[];after:string|null}=await api({view:'models',role,after,...(lab?{lab:'1'}:{})});
    if(id!==epoch.current)return;
    rows.push(...part.models);after=part.after||'';
   }while(after);
   setModels(rows);
  })().catch(e=>{if(id===epoch.current)fail(e.message)}).finally(()=>{if(id===epoch.current)lock(false)});
  return ()=>{epoch.current++};
 },[role,preview,generation,lab]);
 const link=useStation(!technical&&!preview&&!waiting);
 const [erase,wipe]=useState(false),[confirm,ask]=useState(''),[progress,advance]=useState<LocalState>();
 const needsUpdate=trialChoice?.managed?!link.state?.managedModels:!!trialChoice?.requiresUpdate&&!link.state?.autoQueue;
 const recovery=!lab&&!technical&&!preview&&link.state?.phase==='busy'&&link.state.busyReason==='production-unverified'&&link.state.retryCapable?link.state.interruptedRef:undefined;
 async function returnStopped(){
  const current=await local('status');
  if(!recovery||current.phase!=='busy'||current.busyReason!=='production-unverified'||current.interruptedRef!==recovery||current.agent!==link.state?.agent)throw Error('وضعیت ایستگاه تغییر کرد. اتصال را بررسی کنید.');
  const result=await api<{returned:boolean;body:string}>({role},{action:'return-interrupted',ref:recovery,agent:current.agent,confirm:'return'});
  if(!result.returned)throw Error('بازگشت سفارش تأیید نشد.');
  const state=await local('confirm-return',recovery);
  if(state.returned!==true||state.agent!==current.agent)throw Error('پاسخ ایستگاه نرسید. وضعیت را دوباره بررسی کنید.');
  link.check();
 }
 async function recover(){
  if(!recovery||busy)return;
  clear();lock(true);
  try{
   await returnStopped();
   enter('');requestId.current='';setFresh(true);
   notify('ایستگاه آزاد شد. سریال‌های ناموفق همین مدل در اولویت‌اند. هیچ بردی پاک نشد.');
  }catch(e){fail((e as Error).message);link.readStatus()}finally{lock(false)}
 }
 const [sending,setSending]=useState(false),[sendError,setSendError]=useState(''),[existing,setExisting]=useState('');
 async function changeReplacement(){
  const s=order?.swap;
  if(busy||!order?.ownSwap||!s||!link.state?.agent)return;
  if(!window.confirm('درخواست تعویض سریال '+s.body+' برای برد '+s.uid+' بسته شود؟ سابقه حفظ می‌شود و هیچ بردی پاک نمی‌شود.'))return;
  lock(true);setSendError('');
  try{
   const result=await api<{cancelled:boolean}>({role},{action:'cancel-exchange',id:s.id,body:s.body,chip:s.uid,agent:link.state.agent});
   if(!result.cancelled)throw Error('لغو درخواست تأیید نشد.');
   show({...order,swap:undefined,ownSwap:false});setReason(s.reason);setExisting('');
   notify('درخواست قبلی بسته شد. برد جدید را وصل کنید، شناسه را بررسی کنید و «بررسی و ادامه» را بزنید.');
  }catch(e){setSendError((e as Error).message)}finally{lock(false)}
 }
 async function requestExchange(){
  const pending=order?.swap;
  if(busy||!order?.printedOnly||!link.state?.chip||(!pending&&!reason.trim()))return;
  if(pending&&(!order.ownSwap||pending.state!=='pending'||pending.uid!==link.state.chip))return;
  lock(true);fail('');notify('');setSendError('');setSending(true);
  try{
   const current=await local('status');
   if(current.phase!=='idle'||!current.autoQueue||current.probe||current.chip!==link.state.chip||current.agent!==link.state.agent)throw Error('اتصال برد جایگزین را بررسی کنید.');
   const result=await api<{swap:Exchange;existing?:boolean}>({role},pending
    ?{action:'continue-exchange',body:order.body,id:pending.id,chip:current.chip,agent:current.agent,releaseKey:pending.review?.releaseKey||'',previous:pending.review?.body||'',confirm:'separated'}
    :{action:'request-exchange',body:order.body,reason,chip:current.chip,agent:current.agent});
   setExisting(result.existing?result.swap.id:'');
   show({...order,swap:result.swap,ownSwap:true});setReason('');
  }catch(e){setSendError((e as Error).message)}finally{setSending(false);lock(false)}
 }
 const available=(s:LocalState)=>lab&&erase
  ?s.labErase===true&&(s.phase==='idle'||(s.phase==='busy'&&s.retryLab===true))
  :s.phase==='idle'&&(!order?.requiresErase||erase);
 const run=useRef(''),ready=!!link.state?.chip&&link.state.usb&&link.state.tool&&available(link.state)&&!!link.key&&link.online&&!link.waiting;
 const hintId=useId();
 const exchangeDisabled=busy||!ready||!reason.trim();
 const exchangeHint=order?.printedOnly&&!order.swap&&exchangeDisabled
  ?busy?'در حال بررسی درخواست هستیم. صبر کنید.':[
    exchangeStationHint(link,recovery),
    !link.online&&'هم‌نفس آفلاین است. اتصال اینترنت را برقرار کنید.',
    link.state?.autoQueue&&!reason.trim()&&'دلیل تعویض را در کادر بالا بنویسید.'
   ].filter(Boolean).join(' ')
  :'';
 const cacheKey='hn-station-'+(lab?'lab':'production');
 useEffect(()=>{
  if(technical||preview)return;
  try{
   const prev=JSON.parse(sessionStorage.getItem(cacheKey)||'null');
   if(prev?.run&&prev.body){run.current=prev.run;swapRun.current=prev.swap||'';watch(prev.body)}
  }catch{}
 },[cacheKey,preview,technical]);
 function exit(){
  try{sessionStorage.removeItem(cacheKey)}catch{}
  run.current='';swapRun.current='';watch('');advance(undefined);wipe(false);ask('');notify('');
 }
 useEffect(()=>{
  if(!waiting||preview)return;
  let live=true,timer:ReturnType<typeof setTimeout>;
  async function check(){
   let delay=1100;
   try{
    const localState=await local('status',run.current).catch(()=>undefined);
    if(!live)return;
    if(localState){
     advance(localState);
     if(localState.phase==='running'){notify(localState.message||'در حال پروگرام…');return}
     if(['pending','syncing'].includes(localState.phase)){
      notify(localState.phase==='pending'?`پروگرام برد تمام شد. رسید در صف رمزگذاری‌شده است. با اتصال مجدد فقط رسید ارسال می‌شود. ${localState.message||''}`:'پروگرام برد تمام شد. منتظر تأیید هم‌نفس…');delay=3000;return;
     }
     if(localState.phase==='failed'||localState.phase==='uncertain'){
      if(!lab&&(localState.phase==='failed'||localState.interruptedRef)){
       delay=0;exit();show(null);enter('');setFresh(true);link.check();
       notify('سریال '+waiting+' · '+(localState.message||'پروگرام کامل نشد.')+
        (localState.phase==='uncertain'&&!localState.beforeSerial?' وضعیت برد قبلی را بررسی کنید.':' برای ادامه درخواست سریال بزنید.'));return;
      }
      const detail=localState.message==='پاسخ ایستگاه معتبر نیست.'?'واسط قدیمی علت پاسخ نامعتبر را مشخص نمی‌کند. از تنظیمات ایستگاه نسخهٔ ۱٫۰٫۱۳ را نصب کنید.':localState.message;
      notify(localState.phase==='failed'&&localState.step<2&&detail?'نوشتن روی برد شروع نشد. '+detail:detail||'نتیجه نامشخص است. بدون پروگرام مجدد بررسی کنید.');delay=0;return;
     }
    }
    const {jobs}=await api<Report>({view:'history',role,body:waiting,...(lab?{lab:'1'}:{})});
    if(!live)return;
    const result=jobs.find(j=>j.body===waiting);
    if(result?.state==='done'&&result.code){
     if(lab)setTrial(result);
     else{
      const completed=await api<Preview>({role,view:'resolve',body:waiting});
      if(!live)return;
      if(!completed.printedOnly||completed.body!==waiting)throw Error();
      if(swapRun.current&&completed.completedSwap!==swapRun.current){
       if(!completed.swap){delay=0;exit();show(completed);enter(waiting);notify('تعویض ثبت نشد. برد قبلی همچنان فعال است.');return}
       notify('ثبت برد جایگزین هنوز تأیید نشده است.');delay=4000;return;
      }
      show(completed);enter(waiting);
     }
     delay=0;exit();return;
    }
    if(result&&result.state!=='pending'){delay=0;notify('وضعیت سفارش · '+states[result.state]);return}
    notify('در انتظار نتیجهٔ ایستگاه ویندوز. پروگرام را تکرار نکنید.');delay=5000;
   }catch{if(live){notify('ارتباط با هم‌نفس برقرار نیست. وضعیت سفارش خودکار بررسی می‌شود.');delay=5000}}
   finally{if(live&&delay)timer=setTimeout(check,delay)}
  }
  timer=setTimeout(check,600);
  return ()=>{live=false;clearTimeout(timer)};
 },[waiting,lab,role,preview]);
 async function select(value:string){
  clear();pick(value);list([]);choose('');restrict(false);
  if(!technical||!value)return;
  const id=epoch.current;lock(true);
  try{
   const data=await api<{versions:Version[];candidates?:Version[];trials?:Selection;adminManaged?:boolean}>({role,view:'versions',product:value});
   if(id!==epoch.current)return;
   restrict(!!data.adminManaged);
   const options=[...data.versions,...(data.candidates||[])];
   list(options);choose(models.find(m=>m.productId===value)?.active||'');
   if(!options.length)notify(data.trials?.items.length?'برای این مدل نسخهٔ تولید تعریف نشده است. انتخاب آزمایشی فقط در بخش آزمایشی کارشناس اعمال می‌شود.':'برای این مدل هنوز فایل سازگارِ آزموده‌شده وجود ندارد.');
  }catch(e){if(epoch.current===id)fail((e as Error).message)}finally{if(epoch.current===id)lock(false)}
 }
 async function resolve(raw:string){
  if(busy||preview)return;
  clear();let qr='';
  try{const u=new URL(raw);if(u.origin===location.origin&&u.pathname==='/warranty/activate')qr=u.searchParams.get('q')||''}catch{}
  const serial=qr?raw:normalizeTransportScan(raw);enter(serial);
  if(!serial){fail('سریال بدنه قابل خواندن نیست.');return}
  const id=epoch.current;lock(true);
  try{
   const info=await api<Preview>({role,view:'resolve',...(qr?{qr}:{body:serial}),product});
   if(epoch.current===id){enter(info.body);show(info)}
  }catch(e){if(epoch.current===id)fail((e as Error).message)}finally{if(epoch.current===id)lock(false)}
 }
 async function reserve(){
  if(busy||preview||!product||technical||lab)return;
  lock(true);fail('');const id=epoch.current;
  try{
   if(recovery){
    if(!link.state?.beforeSerial)throw Error('ابتدا وضعیت برد قبلی را مشخص کنید.');
    await returnStopped();
   }
   requestId.current||=crypto.randomUUID();
   const info=await api<Preview>({role},{action:'reserve',resume:'1',product,requestId:requestId.current,...(link.state?.managedModels?{catalog:'models'}:{}),...(link.state?.agent?{agent:link.state.agent}:{})});
   if(id!==epoch.current)return;
   enter(info.body);show(info);requestId.current='';setFresh(false);wipe(!!info.requiresErase);
   notify(info.unused?'سریال رزروشدهٔ بدون سفارش انتخاب شد. برای شروع، پاک‌کردن کامل را تأیید کنید.':info.claim?'سریال ناموفق قبلی انتخاب شد. برای شروع، پاک‌کردن کامل را تأیید کنید.':'');
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 async function submit(){
  if(preview||busy)return;
  fail('');notify('');lock(true);
  const id=epoch.current;
  try{
   if(technical&&selected&&version){
    const changed=await api<{revision:number}>({role},{action:'approve',product,firmware:version,revision:String(selected.revision)});
    setModels(rows=>rows.map(m=>m.productId!==product?m:{...m,active:version,revision:changed.revision}));
    notify('نسخهٔ مصوب برای سفارش‌های جدید ثبت شد.');
   }else if(!technical&&ready&&link.state?.chip){
    const chip=link.state.chip;
    if(erase&&confirm!==chip){ask(chip);return}
    const freshState=await local('status');
    if(id!==epoch.current)return;
    if(freshState.chip!==chip||freshState.agent!==link.state.agent||freshState.probe||!available(freshState)){
     ask('');wipe(false);link.readStatus();
     if(freshState.phase!=='busy')throw Error('وضعیت ایستگاه تغییر کرد. اتصال را بررسی کنید.');
     return;
    }
    const device={agent:link.state.agent,chip,memory:erase?'erase':'keep'};
    const ticket=lab&&trialId&&!needsUpdate
      ?await api<Sealed>({role,lab:'1'},{action:'issue',product,trial:trialId,
        ...(trialChoice?.managed&&freshState.managedModels?{catalog:'models'}:freshState.autoQueue?{catalog:'1'}:{}),
        ...(freshState.retryLab&&erase?{retryLab:'1'}:{}),...device})
      :order&&!order.printedOnly&&!lab?await api<Sealed>({role},{action:order.swap?'issue-exchange':'issue',...(order.swap?{swap:order.swap.id}:{}),...(order.claim?{claim:order.claim}:{}),product:order.product,body:order.body,revision:String(order.revision),...device,...(freshState.managedModels?{catalog:'models'}:{}),...(freshState.retryCapable?{retryCapable:'1'}:{})}):null;
    if(id!==epoch.current)return;
    if(!ticket||!ticket.sealed||ticket.fingerprint!==link.key||!!ticket.lab!==lab||
      (lab?!/^99\d{4}$/.test(ticket.body):ticket.body!==order?.body)||
      !(ticket.protocol==='HN-SWD-2'?/^\d{6}$/.test(ticket.serial)&&ticket.serial===ticket.body:!lab&&ticket.protocol==='HN-SWD-1'&&/^\d{5}$/.test(ticket.serial)))throw Error('مجوز ایستگاه ناقص است.');
    run.current=crypto.randomUUID();swapRun.current=order?.swap?.id||'';
    try{sessionStorage.setItem(cacheKey,JSON.stringify({run:run.current,body:ticket.body,swap:swapRun.current}))}catch{}
    ask('');wipe(false);
    notify('در انتظار شروع پروگرام…');
    try{advance(await local('start',run.current,ticket))}
    catch{notify('پاسخ اولیه نرسید. نتیجه از ایستگاه و سوابق بررسی می‌شود.')}
    watch(ticket.body);
   }
  }catch(e){fail((e as Error).message);ask('');wipe(false)}finally{lock(false)}
 }
 if(trial)return <><h3>نتیجهٔ پروگرام آزمایشی</h3><BoardResult row={trial} lab/><button type="button" className="btn" onClick={()=>{setTrial(null);pick('');choose('')}}>آزمون برد بعدی</button></>;
 if(waiting)return <><div className="hn-board-receipt"><strong>{lab?'سریال آزمایشی':'سریال دستگاه'}</strong><bdi>{waiting}</bdi></div><p role="status" className={progress?.phase==='failed'?'notice error':'notice'}>{note}</p><Progress state={progress}/><button className="btn" type="button" onClick={()=>{exit();pick('');show(null)}}>پیگیری از سوابق و بازگشت</button></>;
 if(confirm&&confirm===link.state?.chip)return <div className="hn-erase" role="alert">
 <h3>پاک‌کردن کامل حافظهٔ برد؟</h3>
 <p>{lab?'آزمایشی · '+selected?.name+' · '+(trialChoice?.name||''):'سریال '+order?.body} · تراشه <bdi>{confirm}</bdi></p>
 <p>سریال قبلی، فعال‌سازی، ساعت کارکرد، سرویس و کالیبراسیون پاک می‌شوند. {lab?'هم‌نفس یک سریال آزمایشی جدید روی همین برد می‌نویسد. سوابق قبلی در هم‌نفس می‌مانند.':'فقط سریال سفارش روی برد نوشته می‌شود.'}</p>
 {order?.swap&&<p>نسخهٔ تولید · <bdi>{order.version}</bdi></p>}
 {error&&<p>{error}</p>}
 <div className="tools"><button type="button" className="btn" disabled={busy} onClick={()=>{ask('');wipe(false)}}>انصراف</button>
 <button type="button" className="btn" disabled={busy||!ready} onClick={()=>void submit()}>تأیید پاک‌کردن و پروگرام</button></div></div>;
 return <>{!technical&&!preview&&<StationStatus link={link} busy={busy}/>}<div className={!technical&&!order?.printedOnly?'hn-board-split':''}><div className="hn-order"><h3>{technical?'تعیین نسخهٔ مصوب تولید':lab?'پروگرام آزمایشی':'انتخاب دستگاه'}</h3>
 {recovery&&!order?.printedOnly&&<div className="hn-station-busy hn-recover">
 <strong>{link.state?.beforeSerial?'سفارش قبلی پیش از ثبت سریال متوقف شد':'ثبت سریال روی برد قبلی قطعی نیست'}</strong>
 <p>{link.state?.beforeSerial?'با درخواست سریال، سفارش قبلی خودکار به صف برمی‌گردد.':'برد قبلی را تا پاک‌کردن و بررسی کامل جدا نگه دارید. اگر تعویض ناتمام مانده باشد، برد اصلی در سامانه فعال می‌ماند.'}</p>
 <button className="btn" type="button" disabled={busy||!link.online||link.waiting} onClick={()=>void recover()}>{link.state?.beforeSerial?'آزاد کردن ایستگاه':'برد قبلی را جدا نگه داشتم، ادامه'}</button>
 </div>}
 {fresh&&<p className="subtle">اول رزرو باز همین ایستگاه و بعد قدیمی‌ترین سریال آزاد همین مدل از رزروهای بدون سفارش و پروگرام‌های ناموفق انتخاب می‌شود.</p>}
 {lab?<p>محصول را از فهرست هم‌نفس انتخاب کنید. سریال و لیبل آزمایشی وارد سوابق تولید نمی‌شوند. بعد از تأیید برد، کد پنج‌رقمی همین‌جا نمایش داده می‌شود.</p>:!technical&&<div className="tools">{[false,true].map(n=><button type="button" key={String(n)} className={'btn '+(fresh===n?'primary':'')} aria-pressed={fresh===n} disabled={busy||preview} onClick={()=>{if(n!==fresh){clear();enter('');pick('');setFresh(n);requestId.current=''}}}>{n?'تولید سریال جدید':'دستگاه دارای سریال'}</button>)}</div>}
 <div className="hn-board-grid">
 <label className="field"><span>مدل دستگاه</span><select value={product||order?.product||''} disabled={busy||preview} onChange={e=>{requestId.current='';void select(e.target.value)}}>
 <option value="">{technical||fresh||lab?'انتخاب مدل از محصولات هم‌نفس':'تشخیص خودکار از سریال'}</option>
 {models.map(m=><option key={m.productId} value={m.productId}>{[m.name,m.model].filter(Boolean).join(' · ')}</option>)}</select></label>
 {technical?<label className="field"><span>نسخه و برد برای تولید</span><select disabled={busy||preview||!versions.length||managed&&role!=='admin'} value={version} onChange={e=>{choose(e.target.value);notify('')}}>
 <option value="">انتخاب نسخه</option>{versions.map(v=><option key={v.id} value={v.id}>{v.name?v.name+' · ':''}{v.version} · {v.board} · {v.model}{v.id===selected?.active?' · فعال':''}</option>)}</select></label>:
 !lab&&!fresh&&<label className="field"><span>سریال بدنه</span><input dir="ltr" disabled={busy||preview} placeholder="اسکن یا ورود سریال" value={body} onChange={e=>{clear();enter(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void resolve(body)}}}/></label>}
 </div>
 {!technical&&!lab&&!order&&selected?.activeVersion&&<div className="bm-notes">برنامهٔ تولید این مدل · <bdi>{selected.activeVersion}</bdi></div>}
 {technical&&<button type="button" className="btn primary" disabled={preview||busy||!version||version===selected?.active||managed&&role!=='admin'} onClick={()=>void submit()}>{busy?'در حال بررسی…':'تأیید نسخه برای تولید'}</button>}
 {technical&&managed&&role!=='admin'&&<p className="notice">انتخاب نسخهٔ تولید این مدل با مدیر سیستم است.</p>}
 {lab&&!!selected?.trials?.length&&<label className="field"><span>برنامهٔ آزمایشی</span><select aria-label="برنامهٔ آزمایشی" value={trialId} disabled={busy||preview} onChange={e=>{clear();choose(e.target.value)}}>
 {!selected.trial&&<option value="">انتخاب برنامهٔ آزمایشی</option>}
 {selected.trials.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
 {lab&&trialChoice&&<div className="bm-notes"><strong>{trialChoice.name}</strong><p>{trialChoice.notes||'توضیحی برای این نسخه ثبت نشده است.'}</p></div>}
 {lab&&needsUpdate&&<p className="notice" role="alert">{trialChoice?.managed?'برای این نسخه، واسط ویندوز با پشتیبانی از همهٔ مدل‌های سازگار لازم است.':'برای این برنامه یک بار واسط مجهز به انتخاب نسخه را نصب کنید.'}</p>}
 {lab&&selected&&!selected.trial&&!selected.trials?.length&&<p className="notice">برای این محصول هنوز فایل آزمایشی تعیین نشده است.</p>}
 {!technical&&!fresh&&!lab&&<div className="tools"><CameraCodeScanner disabled={busy||preview} onScan={s=>void resolve(s)}/><button type="button" className="btn" disabled={busy||preview||!body.trim()} onClick={()=>void resolve(body)}>بررسی سریال</button></div>}
 {order&&<div className="hn-board-receipt" role="status"><strong>{order.model}</strong><span>برد <bdi>{order.board}</bdi></span><span>{order.printedOnly?'نسخهٔ ثبت‌شده':'نسخهٔ مصوب'} <bdi>{order.version}</bdi></span><bdi>{order.body}</bdi></div>}
 {error&&<p className="notice error" role="alert">{error} <button type="button" className="btn" style={lab?{flexShrink:0}:undefined} onClick={()=>{clear();pick('');list([]);choose('');reload(v=>v+1)}}>تازه‌سازی</button></p>}
 {note&&<p role="status" className="notice">{note}</p>}
 {order?.swap&&!order.printedOnly&&<p className="notice">تعویض برد با مجوز یک‌بارمصرف · برد جایگزین <bdi>{order.swap.uid}</bdi></p>}
 {order?.claim&&!link.state?.autoQueue&&<p role="alert" className="notice">برای این سریال باید واسط جدید ایستگاه نصب باشد.</p>}
 {order?.requiresErase&&!order.swap&&!note&&<p className="notice">سفارش برگشتی است. برای شروع، «پاک‌کردن کامل» را انتخاب کنید.</p>}
 {order?.printedOnly?<><p>پروگرام این سریال ثبت شده است. چاپ مجدد لیبل آزاد است.</p><Warranty key={order.body} body={order.body}/><Label key={'label-'+order.body} body={order.body} model={order.labelModel||order.model} productName={order.labelName||selected?.name} qr={order.qr}/>
 {order.protocol==='HN-SWD-2'&&<div className="hn-exchange">
 <strong>تعویض برد</strong>
 {recovery?<><p>نتیجهٔ پروگرام قبلی این ایستگاه نامشخص است. اگر برد قبلی را جدا کرده‌اید، با ادامه همان عملیات ناتمام بسته می‌شود. هیچ بردی در این مرحله پاک نمی‌شود.</p>
 <button type="button" className="btn primary" disabled={busy||!link.online||link.waiting} onClick={async()=>{
  lock(true);setSendError('');
  try{await returnStopped();notify('عملیات قبلی بسته شد. برد جایگزین را بررسی کنید.')}
  catch(e){setSendError((e as Error).message);link.readStatus()}finally{lock(false)}
 }}>بررسی و ادامه</button>{sendError&&<div role="alert">{sendError}</div>}</>:order.swap?<><div className="hn-exchange-result" role="status">
 <strong>{order.swap.id===existing?'این درخواست قبلاً ثبت شده است':'درخواست تعویض ثبت شده است'} · {order.swap.blocked?'نیاز به بررسی':order.swap.state==='approved'?'برد برای این تعویض رزرو شده است':swapLabels[order.swap.state]}</strong>
 <div>شمارهٔ پیگیری <bdi className="hn-swap-id">{order.swap.id}</bdi></div>
 </div><p>برد جایگزین <bdi>{order.swap.uid}</bdi></p><ExchangeReview item={order.swap}/>
 {sendError&&<div className="hn-exchange-hint" role="alert">{sendError} وضعیت تعویض را دوباره بررسی کنید.</div>}
 {order.swap.blocked&&<div role="alert" className="hn-exchange-hint">{order.swap.blocked}</div>}
 {order.swap.production&&<p>نسخهٔ تولید برای برد جایگزین · <bdi>{order.swap.production.version}</bdi>
 {order.swap.production.revision!==order.swap.revision&&<> · نسخهٔ مصوب از زمان درخواست تغییر کرده است.</>}</p>}
 {order.swap.state==='pending'&&order.ownSwap&&order.swap.review?.releaseKey&&<p>با «بررسی و ادامه» جداسازی برد را تأیید می‌کنید. پاک‌کردن کامل فقط پس از تأیید نهایی پروگرام انجام می‌شود.</p>}
 {!order.swap.blocked&&order.ownSwap&&['pending','approved'].includes(order.swap.state)&&(!ready||link.state?.chip!==order.swap.uid)&&
  <div role="status" className="hn-exchange-hint">{!link.online?'اتصال اینترنت را بررسی کنید.':exchangeStationHint(link,recovery)||'برد جایگزین با شناسهٔ بالا را به همین ایستگاه وصل کنید.'}</div>}
 {order.swap.state==='pending'&&order.ownSwap&&(!order.swap.review||order.swap.review.releaseKey)&&
  <button type="button" className="btn primary" disabled={busy||!link.state?.autoQueue||link.state.chip!==order.swap.uid||!ready}
   onClick={()=>void requestExchange()}>{sending?'در حال بررسی…':'بررسی و ادامه'}</button>}
 {order.swap.state==='approved'&&order.ownSwap&&order.swap.production&&!order.swap.blocked&&<button type="button" className="btn primary" disabled={busy||!link.state?.autoQueue||link.state.chip!==order.swap.uid||!ready}
 onClick={()=>{show({...order,...order.swap!.production!,printedOnly:false,requiresErase:true});wipe(true);ask('')}}>ادامهٔ تعویض برد</button>}
 {order.ownSwap&&['pending','approved'].includes(order.swap.state)&&<button type="button" className="btn" disabled={busy||!link.online||!link.state?.agent} onClick={()=>void changeReplacement()}>تغییر برد جایگزین</button>}
 <button type="button" className="btn" disabled={busy} onClick={()=>void resolve(order.body)}>بررسی وضعیت تعویض</button></>:<>
 <p>برد قبلی را جدا نگه دارید. اگر برد جایگزین آزاد باشد، پس از ثبت دلیل می‌توانید مستقیم ادامه دهید.</p>
 {link.state?.autoQueue&&<><div>برد جایگزین · <bdi>{link.state.chip||(link.state.phase==='busy'?'در انتظار آزاد شدن ایستگاه':'اتصال را بررسی کنید')}</bdi></div>
 <label className="field"><span>دلیل تعویض</span><input maxLength={300} value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setSendError('')}}/></label>
 </>}
 <div id={hintId} role="status" aria-live="polite" aria-atomic="true" className="hn-exchange-hint">{exchangeHint}</div>
 {sendError&&<div className="hn-exchange-hint" role="alert"><strong>ثبت درخواست تأیید نشد.</strong> {sendError}
 <div><button type="button" className="btn" disabled={busy} onClick={()=>{setSendError('');void resolve(order.body)}}>بررسی وضعیت تعویض</button></div></div>}
 {link.state?.autoQueue&&<button type="button" disabled={exchangeDisabled} aria-describedby={exchangeHint?hintId:undefined} className="btn" onClick={()=>void requestExchange()}>{sending?'در حال ارسال درخواست…':'بررسی و ادامه'}</button>}
 </>}</div>}</>:
 <>
 {!technical&&!fresh&&<div><h3>حافظهٔ برد</h3><div className="tools">{[false,true].map(n=><button type="button" className="btn" key={String(n)} aria-pressed={erase===n} disabled={preview||busy||(!n&&!!order?.requiresErase)} onClick={()=>{wipe(n);ask('')}}>{n?'پاک‌کردن کامل':'حفظ اطلاعات'}</button>)}</div></div>}
 {lab&&erase&&link.state&&!link.state.labErase&&<p role="alert" className="notice error">برای جایگزینی سریال، واسط ویندوز ۱٫۰٫۱۳ را از تنظیمات ایستگاه نصب کنید.</p>}
  {!recovery&&!technical&&link.state?.phase==='busy'&&!(lab&&link.state.retryLab&&error)&&<div className="hn-station-busy" role="status">
   <strong>{available(link.state)?'آزمون قبلی ناتمام است':'ایستگاه مشغول است'}</strong>
   <p>{stationBlock(link.state,lab)}</p>
   {!lab&&link.state.busyReason==='production-unverified'&&!link.state.retryCapable&&<p>بازیابی این سفارش به واسط ویندوز دارای قابلیت بازگردانی نیاز دارد.</p>}
   <small>وضعیت هر ۵ ثانیه از همین رایانه خوانده می‌شود.</small>
  </div>}
  {!technical&&!fresh&&!link.waiting&&link.state?.phase==='idle'&&!link.state.chip&&<p role="status">ایستگاه آزاد است. برای شناسایی برد، «بررسی دوبارهٔ اتصال» را بزنید.</p>}
 {!technical&&<button type="button" className="btn primary" disabled={preview||busy||(fresh?!selected||!!recovery&&!link.state?.beforeSerial||link.state?.phase==='busy'&&!recovery:!ready||!!order?.swap&&order.swap.uid!==link.state?.chip||(lab?!trialId||!selected||needsUpdate:!order))} onClick={()=>void (fresh?reserve():submit())}>{busy?'در حال بررسی…':lab?'دریافت سریال و پروگرام آزمایشی':fresh?'دریافت سریال تولید':'شروع پروگرام'}</button>}
 </>}
 </div>{!technical&&!order?.printedOnly&&!recovery&&<Progress/>}</div></>;
}
type Coverage={body:string;warranty:{day:string;months:number}|null;dates:string[];total:number};
function Warranty({body}:{body:string}){
 const [data,set]=useState<Coverage|null>(null),[error,fail]=useState(''),[busy,lock]=useState(false);
 async function lookup(){
  if(busy)return;
  lock(true);fail('');
  try{
   const next=await api<Coverage>({view:'warranty',role:'board-operator',body,offset:String(data?.dates.length||0)});
   if(next.body!==body)throw Error('سریال سابقه مطابقت ندارد.');
   set({...next,dates:[...(data?.dates||[]),...next.dates]});
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 return <div className="hn-board-coverage">
 {data&&<><strong>{data.warranty?'شروع گارانتی '+formatDate(data.warranty.day)+' · '+data.warranty.months.toLocaleString('fa-IR')+' ماه':'فعال‌سازی در هم‌نفس ثبت نشده'}</strong>
 <p>تعویض برد ثبت‌شده در خدمات · {data.total.toLocaleString('fa-IR')} مورد</p>
 {data.dates.length>0&&<ol>{data.dates.map((at,i)=><li key={i}><time dateTime={at}>{date.format(new Date(at))}</time></li>)}</ol>}</>}
 {error&&<p role="alert">{error}</p>}
 {(!data||data.dates.length<data.total)&&<button type="button" className="btn" disabled={busy} onClick={()=>void lookup()}>{busy?'در حال بررسی…':data?'سوابق بیشتر':'گارانتی و تعویض برد'}</button>}</div>;
}
const preferred='hamnafas.board.printer';
type Printer={name:string;port:number;model:string};
type Directory={version?:string;checked?:boolean;choices:Printer[];name:string;busy:boolean;status:string};
const emptyDirectory:Directory={choices:[],name:'',busy:false,status:''};
// Production, trial and history share one local lookup, even for long lists.
let directory=emptyDirectory,checkedAt=0,retries=0;
let retryTimer:ReturnType<typeof setTimeout>|undefined;
const listeners=new Set<()=>void>();
function publishDirectory(change:Partial<Directory>){
 directory={...directory,...change};
 listeners.forEach(notify=>notify());
}
function storedPrinter(){
 try{return localStorage.getItem(preferred)||''}catch{return directory.name}
}
function selectPrinter(name:string){
 try{localStorage.setItem(preferred,name)}catch{/* Keep the selection for this session. */}
 clearTimeout(retryTimer);retries=0;
 publishDirectory({name,status:''});
}
async function lookupPrinters(){
 if(directory.busy)return;
 clearTimeout(retryTimer);
 publishDirectory({busy:true});
 let available:Printer[]=[],version="";
 try{
  for(const port of [18743,18742]){
   try{
    const res=await fetch('http://127.0.0.1:'+port+'/printers',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(2500)});
    const data=await res.json() as {version:string;printers:unknown;labels?:Printer[]};
    if(res.ok&&!version)version=stationVersion(data.version);
    if(!res.ok||!['1.0.0','1.1.0','1.2.2','1.2.3','1.2.4'].includes(data.version)||!Array.isArray(data.printers))continue;
    const list:Printer[]=['1.2.2','1.2.3','1.2.4'].includes(data.version)?(data.labels||[]).filter(p=>p.name&&['g500','gx430t','2120t'].includes(p.model)).map(p=>({...p,port})):data.printers.filter((v:unknown)=>typeof v==='string'&&v).map((name:string)=>({name,port,model:'g500'}));
    if(!list.length)continue;
    if(!available.length){available=list;version=data.version;}
    if(!directory.name||list.some(p=>p.name===directory.name)){available=list;version=data.version;break}
   }catch{/* Try the other supported local bridge. */}
  }
 }finally{
  const missing=directory.name&&!available.some(p=>p.name===directory.name);
  checkedAt=available.length&&!missing?Date.now():0;
  if(!missing)retries=0;
  const status=missing?(retries?'چاپگر انتخاب‌شده در دسترس نیست. اتصال خودکار دوباره بررسی می‌شود.':'در حال اتصال دوباره به چاپگر…'):
   available.length?'':'رابط چاپ در دسترس نیست. چاپ از پنجرهٔ مرورگر امکان دارد.';
  publishDirectory({choices:available,busy:false,status,version,checked:true});
  // Only retry discovery. A missing acknowledgment may mean a job already printed.
  if(missing&&listeners.size)retryTimer=setTimeout(lookupPrinters,[1000,3000,15000][Math.min(retries++,2)]);
 }
}
function syncPrinter(){
 const name=storedPrinter();
 if(name!==directory.name){
  clearTimeout(retryTimer);retries=0;
  publishDirectory({name,status:''});
 }
 if(name&&(!directory.choices.some(p=>p.name===name)||Date.now()-checkedAt>60000))void lookupPrinters();
}
function subscribePrinter(notify:()=>void){
 listeners.add(notify);
 if(listeners.size===1){
  window.addEventListener('storage',syncPrinter);
  syncPrinter();
 }
 return ()=>{
  listeners.delete(notify);
  if(!listeners.size){clearTimeout(retryTimer);window.removeEventListener('storage',syncPrinter)}
 };
}
const usePrinters=()=>useSyncExternalStore(subscribePrinter,()=>directory,()=>emptyDirectory);
function PrinterChoice({settings=false,disabled=false}:{settings?:boolean;disabled?:boolean}){
 const {choices,busy,name,status,version,checked}=usePrinters();
 useEffect(()=>{if(settings)void lookupPrinters()},[settings]);
 const missing=name&&!choices.some(p=>p.name===name);
 return <div className="tools hn-print-choice">
 {(settings||checked||busy)&&<StationVersion kind="print" installed={version} checking={busy} locked={disabled}/>}
 {(choices.length>0||name)&&<label className="field"><span>چاپگر لیبل</span>
 <select disabled={disabled} value={name} onChange={e=>selectPrinter(e.target.value)}>
 {missing&&<option disabled value={name}>{name}</option>}
 <option value="">پنجرهٔ چاپ مرورگر</option>{choices.map(p=><option key={p.name} value={p.name}>{p.model==='2120t'?'Delta 2120T · '+p.name:p.name}</option>)}</select></label>}
 <button type="button" className="btn" disabled={busy||disabled} onClick={()=>void lookupPrinters()}>{busy?'در حال بررسی…':'شناسایی چاپگر'}</button>
 {status&&<small role="status">{status}</small>}</div>;
}
// The Windows bridge accepts 500 pages and 12 MiB per job. A GX430t page
// uses 48,960 hex characters. 256 fit in one request including JSON overhead.
const maxLabelCopies=(printer:Printer|null)=>printer?.model==='gx430t'?256:500;
async function sendLabel(label:SVGElement,printer:Printer,copies:number){
 const svg=new XMLSerializer().serializeToString(label);
 const img=new Image();
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 await img.decode();await document.fonts.ready;
 const scale=printer.model==='gx430t'?1.5:1;
 const canvas=document.createElement('canvas'),width=canvas.width=360*scale,height=canvas.height=240*scale;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.imageSmoothingEnabled=false;
 ctx.drawImage(img,0,0,width,height);
 const pixels=ctx.getImageData(0,0,width,height).data,stride=Math.ceil(width/8),packed=new Uint8Array(stride*height);
 for(let i=0;i<width*height;i++)if(pixels[i*4]<155)packed[Math.floor(i/width)*stride+((i%width)>>3)]|=128>>((i%width)%8);
 const page=Array.from(packed,v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
 try{
  const res=await fetch('http://127.0.0.1:'+printer.port+'/jobs',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({id:crypto.randomUUID(),printer:printer.name,model:printer.model,width,height,pages:Array(copies).fill(page)}),signal:AbortSignal.timeout(60000)});
  if(res.status===412)throw Error('وضعیت چاپگر دلتا را بررسی کنید. چاپ انجام نشد. اتصال USB، صف چاپ و دسترسی تغییر پورت را بررسی کنید.');
  if(res.status===409)throw Error('وضعیت زبرا، درِ چاپگر، رول و صف را بررسی کنید.');
  if(!res.ok||(await res.json() as {queued?:unknown}).queued!==true)throw Error();
 }catch(e){if(e instanceof Error&&(e.message.startsWith('وضعیت زبرا')||e.message.startsWith('وضعیت چاپگر دلتا')))throw e;
  checkedAt=0;void lookupPrinters();
  throw Error('ارسال تأیید نشد. قبل از چاپ مجدد، صف چاپگر را بررسی کنید.')}
}
function Label({body,model,productName,qr,lab=false}:{body:string;model:string;productName?:string;qr?:string;lab?:boolean}){
 const [error,fail]=useState(''),[busy,lock]=useState(false);
 const [sent,tell]=useState('');
 const {name,choices,busy:checking}=usePrinters();
 const direct=choices.find(p=>p.name===name)||null;
 const waiting=!!name&&(!direct||checking);
 useEffect(()=>{tell('');fail('')},[name]);
 const [quantity,setQuantity]=useState('1');
 const limit=maxLabelCopies(direct);
 const copies=/^\d+$/.test(quantity)?Number(quantity):0;
 const valid=copies>=1&&copies<=limit;
 const count=valid&&copies>1?copies.toLocaleString('fa-IR')+' ':'';
 function changeQuantity(value:string){
  setQuantity(latinDigits(value).trim());tell('');fail('');
 }
 async function print(){
  if(busy||waiting||!valid)return;
  tell('');lock(true);fail('');
  try{
   let text=qr,labelName=productName||'',labelModel=model;
   if(!text){
    const checked=await api<Preview>({role:'board-operator',view:'resolve',body});
    if(!lab&&checked.body===body&&checked.printedOnly){
     text=checked.qr;labelName=checked.labelName||'';labelModel=checked.labelModel||checked.model||model;
    }
   }
   if(!text||(lab?!(/^99\d{4}$/.test(body)&&text.startsWith('HN:TEST:'+body+':')&&/^\d{10}$/.test(text.split(':')[3])):
     !boardLinkKey(text,boardActivationOrigin)&&text!==serviceDeviceQr(body)))throw Error('لیبل این برد آماده نیست.');
   const {qrcode,drawingSVG}=await import('@bwip-js/generic');
   const svg=qrcode({bcid:'qrcode',text,scale:2,padding:8,backgroundcolor:'FFFFFF'},drawingSVG());
   const artwork=boardLabel(svg,body,labelName,labelModel,lab?'trial':boardLinkKey(text,boardActivationOrigin)?'activation':'legacy');
   if(direct){await sendLabel(artwork,direct,copies);tell((count||'یک ')+'لیبل به صف '+direct.name+' ارسال شد.');return}
   const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');
   frame.style.cssText='position:fixed;left:-1000px;width:45mm;height:30mm;border:0';
   document.body.appendChild(frame);
   const doc=frame.contentDocument!,w=frame.contentWindow!;
   const clear=()=>frame.remove();
   setTimeout(clear,120000);
   const style=doc.createElement('style');style.textContent='@page{size:45mm 30mm;margin:0}body{margin:0}section{width:45mm;height:30mm;break-inside:avoid}section+section{break-before:page}section>svg{display:block;width:100%;height:100%}';
   doc.head.appendChild(style);
   const label=doc.createElement('section');
   label.appendChild(artwork);
   doc.body.appendChild(label);
   for(let i=1;i<copies;i++)doc.body.appendChild(label.cloneNode(true));
   w.addEventListener('afterprint',clear,{once:true});w.focus();w.print();
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 return <div className="hn-label-print">
  <PrinterChoice disabled={busy}/>
  <div className="hn-label-actions">
   <div className="hn-label-quantity">
    <span>تعداد لیبل</span>
    <div dir="ltr">
     <button type="button" className="btn" aria-label="کاهش تعداد لیبل" disabled={busy||!valid||copies===1} onClick={()=>changeQuantity(String(copies-1))}><Minus size={17}/></button>
     <input aria-label="تعداد لیبل" inputMode="numeric" autoComplete="off" disabled={busy} aria-invalid={!valid}
      value={quantity} onFocus={e=>e.currentTarget.select()} onChange={e=>changeQuantity(e.target.value)}/>
     <button type="button" className="btn" aria-label="افزایش تعداد لیبل" disabled={busy||!valid||copies===limit} onClick={()=>changeQuantity(String(copies+1))}><Plus size={17}/></button>
    </div>
   </div>
   <button type="button" className="btn" disabled={busy||waiting||!valid} onClick={()=>void print()}><Printer size={17}/>{lab?'چاپ '+count+'لیبل آزمایشی':'چاپ مجدد '+count+'لیبل'} · ۴۵ × ۳۰</button>
  </div>
  {!valid?<span role="alert">تعداد لیبل را به‌صورت عدد صحیح از ۱ تا {limit.toLocaleString('fa-IR')} وارد کنید.</span>:
   !name&&copies>1&&<small>در پنجرهٔ چاپ مرورگر، تعداد کپی را روی ۱ بگذارید. هر لیبل یک صفحه است.</small>}
  {sent&&<span role="status">{sent}</span>}
  {error&&<span role="alert">{error}</span>}
 </div>;
}
function BoardResult({row,lab,operator=true}:{row:Job;lab:boolean;operator?:boolean}){
 const at=row.recorded_at||row.issued_at;
 return <div className="hn-board-receipt">
 <strong>{row.model} · {row.version}</strong><span>سریال <bdi>{row.body}</bdi></span>{row.serial!==row.body&&<span>سریال برد <bdi>{row.serial}</bdi></span>}
 {row.issuerName&&<span>صادرکنندهٔ سریال · <bdi>{row.issuerName}</bdi></span>}
 {row.operatorName&&<span>مسئول پروگرام · <bdi>{row.operatorName}</bdi></span>}
 <span>{states[row.state]}</span><span>کد برد <bdi>{row.code||'—'}</bdi></span><time dateTime={new Date(at).toISOString()}>{date.format(at)}</time>
 {lab&&row.state==='done'&&<LabResult api={api} job={row.id} body={row.body} report={row.report} operator={operator}/>}
 {operator&&row.state==='done'&&(lab?row.activation&&/^\d{5}$/.test(row.activation)?<>
 <div className="hn-board-otp" role="status">کد پنج‌رقمی برای ورود روی برد آزمایشی <bdi dir="ltr">{row.activation}</bdi></div>
 <Label key={row.body} body={row.body} model={row.labelModel||row.model} productName={row.model} lab qr={'HN:TEST:'+row.body+':'+row.code}/></>:<span role="alert">کد برد تأیید نشد.</span>:
 <><Warranty body={row.body}/><Label key={row.body} body={row.body} model={row.model}/></>)}
 </div>;
}
function HistoryView({role,preview}:{role:string;preview:boolean}){
 const [lab,scope]=useState(false),[day,setDay]=useState(''),[model,setModel]=useState('');
 const [key,setKey]=useState('body'),[value,setValue]=useState(''),[data,setData]=useState<Report|null>(null),[error,fail]=useState(''),[busy,lock]=useState(false);
 const serialRequired=role==='quality',operator=role==='board-operator';
 async function load(before?:number){
  if(preview||busy)return;
  lock(true);fail('');
  try{
   const result=await api<Report>({role,view:'history',[key]:normalizeTransportScan(value),day:latinDigits(day),model,...(lab?{lab:'1'}:{}),...(before?{before:String(before)}:{})});
   setData(before?{...result,jobs:[...(data?.jobs||[]),...result.jobs]}:result);
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{if(!serialRequired&&!preview)void load()},[role,preview,lab]);
 return <><h3>{serialRequired?'استعلام نتیجهٔ برد':'سوابق پروگرام'}</h3>
 {(operator||role==='admin')&&<div className="tools">{[false,true].map(n=><button type="button" className={'btn '+(lab===n?'primary':'')} key={String(n)} disabled={busy||preview} aria-pressed={lab===n} onClick={()=>{if(lab!==n){scope(n);setValue('');setDay('');setModel('');setData(null);fail('')}}}>{n?'سوابق آزمایشی':'سوابق تولید'}</button>)}</div>}
 <div className="hn-board-grid" onKeyDown={e=>{if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();if(!serialRequired||value.trim())void load()}}}>
 {!operator&&<select aria-label="نوع جست‌وجو" disabled={busy} value={key} onChange={e=>{setKey(e.target.value);setData(null);setValue('')}}><option value="body">سریال بدنه</option><option value="code">کد ده‌رقمی برد</option></select>}
 <label className="field"><span>{key==='body'?'سریال دستگاه':'کد ده‌رقمی برد'}</span><input aria-label="جست‌وجوی برد" dir="ltr" disabled={busy||preview} value={value} onChange={e=>{setValue(e.target.value);setData(null)}}/></label>
 <label className="field"><span>مدل دستگاه</span><input disabled={busy||preview} value={model} onChange={e=>{setModel(e.target.value);setData(null)}}/></label>
 <label className="field"><span>تاریخ شمسی</span><input disabled={busy||preview} dir="ltr" placeholder="۱۴۰۵/۰۹/۲۸" value={day} onChange={e=>{setDay(e.target.value);setData(null)}}/></label>
 <button type="button" className="btn" disabled={busy||preview||serialRequired&&!value.trim()} onClick={()=>void load()}>{busy?'در حال بررسی…':'جست‌وجو و تازه‌سازی'}</button></div>
 {error&&<p className="notice error" role="alert">{error}</p>}
 {data&&<><p className="subtle">{data.jobs.length?Object.entries(states).filter(([k])=>!['returned','retired'].includes(k)||data.jobs.some(r=>r.state==='returned')).map(([k,label])=>label+' '+data.jobs.filter(r=>r.state===k).length.toLocaleString('fa-IR')).join(' · ')+(data.before?' (موارد بارگذاری‌شده)':''):'سابقه‌ای پیدا نشد.'}</p>
 {data.jobs.map(row=><BoardResult key={String(lab)+row.id} row={row} lab={lab} operator={operator}/>)}
 {!!data.before&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(data.before!)}>نمایش بیشتر</button>}</>}
 </>;
}
