'use client';
import {useEffect,useRef,useState} from 'react';
import {Cpu,History,Settings,ChevronLeft,Download,FlaskConical,Printer} from 'lucide-react';
import {serviceDeviceQr,boardLinkKey} from '@/lib/service-device-contract';
import {latinDigits,formatDate} from '@/lib/persian-date';
import {CameraCodeScanner} from './camera-code-scanner';
import {normalizeTransportScan} from '@/lib/transport-scan-contract';
import './board-station.css';

type Product={productId:string;name:string;model:string;active:string|null;revision:number;trial?:string};
type Version={id:string;model:string;board:string;version:string};
type Preview={product:string;body:string;revision:number;model:string;version:string;board:string;printedOnly?:boolean;qr?:string};
const states={done:'موفق',failed:'ناموفق',expired:'مهلت تمام شده',pending:'در انتظار نتیجه'};
type Job={id:number;serial:string;body:string;code:string|null;activation?:string;issued_at:number;recorded_at:number|null;version:string;model:string;state:keyof typeof states};
type Report={jobs:Job[];before:number|null};
const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
const titles:Record<string,string>={technical:'شناسنامه محصولات · نرم‌افزار برد',quality:'کنترل سریالی محصول · نتیجهٔ پروگرام','line-manager':'گزارش‌های تولید · پروگرام برد',admin:'تنظیمات تولید · ایستگاه‌های پروگرام'};
const modes=[{key:'issue',name:'پروگرام برد',Icon:Cpu},{key:'lab',name:'آزمایشی',Icon:FlaskConical},{key:'history',name:'سوابق پروگرام',Icon:History},{key:'settings',name:'تنظیمات ایستگاه',Icon:Settings}];
async function api<T>(query:Record<string,string>,data?:Record<string,string>):Promise<T>{
 const res=await fetch('/api/board-station?'+new URLSearchParams(query),{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await res.json().catch(()=>null) as (T & {error?:string})|null;
 if(!res.ok||!value)throw Error(value?.error||'پاسخ ایستگاه دریافت نشد. دوباره بررسی کنید.');
 return value;
}
type LocalState={agent:string;chip?:string;usb:boolean;tool:boolean;probe:boolean;advice?:string;phase:string;step:number;message?:string};
type Sealed={body:string;serial:string;sealed:string;lab?:boolean;protocol:string;fingerprint:string};
const endpoint='http://127.0.0.1:18746/hn/';
async function local(action:'status'|'probe'|'start',run='',ticket?:Sealed):Promise<LocalState>{
 const signal=AbortSignal.timeout(6000);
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
function useStation(enabled:boolean,admin=false){
 const [state,set]=useState<LocalState>(),[key,identify]=useState(''),[approved,allow]=useState(false);
 const [message,tell]=useState(''),[refresh,request]=useState(0),[waiting,wait]=useState(false);
 const [online,connect]=useState(true);
 const [pending,queue]=useState(false),[known,verified]=useState(false);
 useEffect(()=>{
  if(!enabled)return;
  const changed=()=>connect(navigator.onLine);
  changed();window.addEventListener('online',changed);window.addEventListener('offline',changed);
  return ()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed)};
 },[enabled]);
 useEffect(()=>{
  if(!enabled)return;
  let live=true,timer:ReturnType<typeof setTimeout>;
  wait(true);tell('');allow(false);queue(false);verified(false);identify('');set(undefined);
  async function poll(first:boolean){
   let reached=false;
   try{
    const found=await local(first&&!admin?'probe':'status');
    if(!live)return;set(found);
    if(found.probe){timer=setTimeout(()=>void poll(false),900);return}
    const fingerprint=await keyFor(found.agent);
    if(!live)return;identify(fingerprint);reached=true;
    const result=await api<{approved:boolean;pending?:boolean}>({role:admin?'admin':'board-operator',view:'agent',key:fingerprint});
    if(live){allow(result.approved);queue(!!result.pending);verified(true);wait(false)}
    }catch(e){if(live){wait(false);tell(reached?(e as Error).message:'برنامهٔ ویندوز روی این رایانه پاسخ نداد. نصب و دسترسی مرورگر به شبکهٔ محلی را بررسی کنید.')}}
  }
  void poll(true);
  return ()=>{live=false;clearTimeout(timer)};
 },[enabled,refresh,admin]);
 useEffect(()=>{
  if(!enabled||admin||!key||!pending||!online||waiting)return;
  let live=true;
  const timer=setInterval(async()=>{
   if(!live||document.hidden)return;
   try{
    const r=await api<{approved:boolean;pending:boolean}>({role:'board-operator',view:'agent',key});
    if(!live)return;
    if(r.approved){queue(false);request(v=>v+1)}
    else if(!r.pending){queue(false);tell('درخواست رد، جایگزین یا منقضی شد. وضعیت را با مدیر بررسی کنید.')}
   }catch(e){if(live){queue(false);verified(false);tell((e as Error).message)}}
  },10000);
  return ()=>{live=false;clearInterval(timer)};
 },[enabled,admin,key,pending,online,waiting]);
 async function sendRequest(){
  if(!state||admin||waiting||pending||approved||!known)return;
  wait(true);tell('');
  try{
   const r=await api<{approved:boolean;pending:boolean}>({role:'board-operator'},{action:'requestStation',agent:state.agent});
   if(r.approved)request(v=>v+1);else queue(r.pending);
  }catch(e){tell((e as Error).message)}finally{wait(false)}
 }
 async function pair(){
  if(!admin||!key||waiting)return;
  wait(true);tell('');
  try{const result=await api<{approved:boolean}>({role:'admin'},{action:approved?'revoke':'enroll',fingerprint:key});allow(result.approved)}
  catch(e){tell((e as Error).message)}finally{wait(false)}
 }
 return {state,approved,key,online,waiting,message,pair,known,pending,sendRequest,check:()=>request(r=>r+1)};
}
function StationStatus({link,admin=false}:{link:ReturnType<typeof useStation>;admin?:boolean}){
 const {state:s,key,approved,message,waiting,online}=link;
 return <div className="hn-link" aria-live="polite">
 {!admin&&<div className="hn-devices">{[
 ['برنامهٔ ویندوز',s?'در پس‌زمینه':'در دسترس نیست',!!s],
 ['ST-LINK / V2',s?.usb?'شناسایی شد':'در انتظار اتصال',s?.usb],
 ['برد',s?.chip?'…'+s.chip.slice(-6):'در انتظار اتصال',!!s?.chip],
 ['هم‌نفس',online?'آنلاین':'آفلاین',online]
 ].map(([label,txt,ok])=><div key={String(label)}><strong>{label}</strong><span data-ok={!!ok}>{waiting&&!s?'در حال بررسی…':<>{ok?'✓ ':'! '}<bdi>{txt}</bdi></>}</span></div>)}</div>}
 {message&&<p className="notice">{message}</p>}
 {!admin&&s?.advice&&<p>{s.advice}</p>}
 {s?.phase==='busy'&&<p className="notice">ایستگاه سفارش دیگری در دست اجرا یا در انتظار ثبت دارد. سوابق را بررسی کنید.</p>}
 <div className="tools">
 {key&&!waiting&&link.known&&<span>{link.pending?'در انتظار تأیید مدیر':approved?'ایستگاه تأییدشده':'نیازمند تأیید مدیر سامانه'} · <bdi dir="ltr">{key.slice(0,16)}</bdi></span>}
 {!admin&&key&&link.known&&!approved&&!link.pending&&<button type="button" className="btn primary" disabled={waiting||!online} onClick={()=>void link.sendRequest()}>درخواست تأیید از مدیر</button>}
 {admin&&key&&link.known&&<button type="button" className="btn" disabled={waiting} onClick={()=>void link.pair()}>{approved?'لغو مجوز این رایانه':'تأیید این رایانه'}</button>}
 <button type="button" className="btn" disabled={waiting} onClick={link.check}>بررسی دوبارهٔ اتصال</button>
 </div>
 {link.pending&&<p>شناسه را به مدیر اعلام کنید. اعتبار درخواست ۱۰ دقیقه است و نتیجه در همین صفحه خودکار بررسی می‌شود.</p>}
 </div>;
}
function Enrollment(){
 const link=useStation(true,true);
 return <><h3>مجوز ایستگاه این رایانه</h3><p>پیش از تأیید، شناسه را با شناسهٔ برنامهٔ نصب‌شده تطبیق دهید.</p><StationStatus link={link} admin/></>;
}
type PendingStation={fingerprint:string;nonce:string;name:string;expires:number};
type StationDirectory={pending:PendingStation[];active:{fingerprint:string;approved_at:number}[]};
function StationRequests(){
 const [localOpen,openLocal]=useState(false),[busy,lock]=useState(false);
 const [list,setList]=useState<StationDirectory>(),[error,fail]=useState(''),[note,notify]=useState('');
 const [selection,select]=useState<{action:string;fingerprint:string;nonce?:string}>();
 async function refresh(){
  lock(true);fail('');select(undefined);
  try{setList(await api<StationDirectory>({role:'admin',view:'stations'}))}
  catch(e){setList(undefined);fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{void refresh()},[]);
 async function confirmAction(){
  if(!selection||busy)return;
  lock(true);fail('');notify('');
  try{
   await api({role:'admin'},selection);
   notify(selection.action==='revoke'?'مجوز رایانه لغو شد.':selection.action==='approveStation'?'رایانه تأیید شد.':'درخواست رد شد.');
   await refresh();
  }catch(e){fail((e as Error).message);select(undefined)}finally{lock(false)}
 }
 return <div className="hn-station-requests">
 <div className="tools"><h3>درخواست‌های تأیید ایستگاه</h3>
 <button type="button" className="btn" disabled={busy} onClick={()=>{notify('');void refresh()}}>تازه‌سازی درخواست‌ها</button></div>
 <p>شناسه را با مسئول پروگرام تطبیق دهید. ورود مدیر به رایانهٔ ایستگاه لازم نیست.</p>
 {error&&<p role="alert" className="notice error">{error}</p>}
 {note&&<p role="status" className="notice">{note}</p>}
 {list&&!list.pending.length&&<p>درخواست فعالی وجود ندارد.</p>}
 {list?.pending.map(({name,fingerprint,nonce,expires})=><div key={nonce} className="hn-board-receipt">
 <strong>{name}</strong><bdi dir="ltr">{fingerprint.slice(0,16)}</bdi><span>تا {date.format(expires)}</span>
 <div className="tools">{['approveStation','rejectStation'].map(action=><button type="button" key={action} className={action==='approveStation'?'btn primary':'btn'} disabled={busy} onClick={()=>{notify('');select({action,fingerprint,nonce})}}>{action==='approveStation'?'بررسی و تأیید':'رد درخواست'}</button>)}</div>
 </div>)}
 {!!list?.active.length&&<details><summary>رایانه‌های مجاز ({list.active.length.toLocaleString('fa-IR')})</summary>
 {list.active.map(({fingerprint,approved_at})=><div key={fingerprint} className="tools"><bdi dir="ltr">{fingerprint.slice(0,16)}</bdi><span>{date.format(approved_at)}</span>
 <button type="button" className="btn" disabled={busy} onClick={()=>{notify('');select({action:'revoke',fingerprint})}}>لغو مجوز</button></div>)}</details>}
 {selection&&<div className="hn-erase" role="group">
 <strong>{selection.action==='approveStation'?'این رایانه برای پروگرام برد مجاز شود؟':selection.action==='revoke'?'مجوز این رایانه لغو شود؟':'این درخواست رد شود؟'}</strong>
 <bdi dir="ltr">{selection.fingerprint.slice(0,16)}</bdi>
 <div className="tools"><button type="button" className="btn primary" disabled={busy} onClick={()=>void confirmAction()}>{selection.action==='approveStation'?'شناسه مطابقت دارد، تأیید کن':'تأیید نهایی'}</button>
 <button type="button" className="btn" disabled={busy} onClick={()=>select(undefined)}>انصراف</button></div></div>}
 <details onToggle={e=>openLocal(e.currentTarget.open)}><summary>مدیریت مجوز همین رایانه</summary>{localOpen&&<Enrollment/>}</details>
 </div>;
}
const tasks=['تطبیق تراشه','دریافت و بررسی فایل برد','پروگرام و تطبیق حافظه','ثبت سریال دستگاه','خواندن و تأیید کد ده‌رقمی','ثبت رسید در هم‌نفس'];
function Progress({state}:{state?:LocalState}){
 const step=state?.step??0;
 return <div className="hn-steps"><h3>مراحل پروگرام</h3><progress max={6} value={step}/>{tasks.map((v,i)=><div key={v} data-current={i===step}><b>{step>i?'✓':(i+1).toLocaleString('fa-IR')}</b>{v}</div>)}</div>;
}
export function BoardTools({role,preview=false,users}:{role:string;preview?:boolean;users?:()=>void}){
 const operator=role==='board-operator';
 const [page,setPage]=useState(operator?'issue':role==='technical'?'approve':'history');
 const [expanded,setExpanded]=useState(false);
 if(!operator&&!titles[role])return null;
 return <section className="hn-board" dir="rtl">
 {operator?<><h2><Cpu size={23}/> ایستگاه پروگرام برد</h2>
  <div className="hn-board-tabs">{modes.map(({key,name,Icon})=><button type="button" className={'btn '+(page===key?'primary':'')} key={key} aria-pressed={page===key} onClick={()=>setPage(key)}><Icon size={18}/>{name}</button>)}</div></>:
  <button type="button" className="btn hn-board-open" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><Cpu size={20}/>{titles[role]}<ChevronLeft size={18}/></button>}
 {(operator||expanded)&&<div className="hn-board-card">
 {role==='admin'&&<div className="tools"><button type="button" className="btn" onClick={users}>افراد و نقش‌ها · تخصیص مسئول پروگرام</button><Installer/></div>}
 {role==='admin'&&!preview&&<StationRequests/>}
 {preview&&<p className="notice">پیش‌نمایش نقش است. اطلاعات واقعی و صدور مجوز فقط در حساب مسئول مربوطه در دسترس است.</p>}
 {page==='settings'?<><div className="hn-board-receipt"><strong>نصب برنامهٔ ایستگاه برد</strong><Installer/></div><p>برنامهٔ قبلی را ببندید و ST-LINK را از USB جدا کنید. فایل نصب را اجرا کنید و اگر ویندوز اجازهٔ مدیر خواست، تأیید کنید.</p>
 <p>نصب درایور ST-LINK خودکار است. وقتی پیام آماده بودن درایور را دیدید، پروگرامر را وصل کنید و تأیید را بزنید. ایستگاه ارتباط را بررسی می‌کند.</p>
 <p>سرویس پس‌زمینه با ویندوز اجرا می‌شود. در صفحهٔ پروگرام، درخواست تأیید را برای مدیر بفرستید. مدیر از رایانهٔ خودش در تنظیمات تولید شناسه را تأیید می‌کند. رسید آفلاین بعد از اتصال خودکار ارسال می‌شود.</p><h3>چاپ لیبل</h3><p>افقی، عرض ۴۵ و ارتفاع ۳۰ میلی‌متر، یک نسخه. چاپگر مستقیم یا پنجرهٔ چاپ مرورگر را انتخاب کنید.</p>{!preview&&<><PrinterChoice/><a className="btn" href="/label-printer/HamnafasPrintSetup-1.2.3.exe" download>دریافت واسط چاپ ویندوز · ۱٫۲٫۳</a><p>گودکس G500 و دلتا 2120T با درایور ویندوز، زبرا GX430t با USB و لیبل حرارتی بدون ریبون</p></>}</>:
 page==='history'?<HistoryView role={role} preview={preview}/>:<OrderForm key={page} lab={operator&&page==='lab'} technical={page==='approve'} role={role} preview={preview}/>}
 </div>}
 </section>;
}
function Installer(){return <a className="btn primary" href="/board-station/HamNafasStationSetup.exe?v=1.0-cf5ed857" download="HamNafas-Station-1.0-Full-x64.exe"><Download size={18}/>دانلود و نصب برنامهٔ ویندوز · ۱٫۰ · ۶۴ بیتی</a>}
function OrderForm({role,technical,preview,lab}:{role:string;technical:boolean;preview:boolean;lab:boolean}){
 const [fresh,setFresh]=useState(false),[waiting,watch]=useState(''),[trial,setTrial]=useState<Job|null>(null);
 const requestId=useRef('');
 const [models,setModels]=useState<Product[]>([]),[product,pick]=useState(''),[body,enter]=useState(''),[versions,list]=useState<Version[]>([]),[version,choose]=useState('');
 const [order,show]=useState<Preview|null>(null),[busy,lock]=useState(false),[error,fail]=useState(''),[note,notify]=useState(''),[generation,reload]=useState(0);
 const epoch=useRef(0),selected=models.find(p=>p.productId===product);
 function clear(){ask('');wipe(false);epoch.current++;show(null);notify('');fail('');lock(false)}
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
 const run=useRef(''),ready=!!link.state?.chip&&link.state.usb&&link.state.tool&&link.state.phase==='idle'&&link.approved&&link.online&&!link.waiting;
 const cacheKey='hn-station-'+(lab?'lab':'production');
 useEffect(()=>{
  if(technical||preview)return;
  try{
   const prev=JSON.parse(sessionStorage.getItem(cacheKey)||'null');
   if(prev?.run&&prev.body){run.current=prev.run;watch(prev.body)}
  }catch{}
 },[cacheKey,preview,technical]);
 function exit(){
  try{sessionStorage.removeItem(cacheKey)}catch{}
  run.current='';watch('');advance(undefined);wipe(false);ask('');notify('');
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
      notify(localState.phase==='pending'?'پروگرام برد تمام شد. رسید در صف رمزگذاری‌شده است. با اتصال مجدد فقط رسید ارسال می‌شود.':'پروگرام برد تمام شد. منتظر تأیید هم‌نفس…');delay=3000;return;
     }
     if(localState.phase==='failed'||localState.phase==='uncertain'){
      notify(localState.message||'نتیجه نامشخص است. بدون پروگرام مجدد بررسی کنید.');delay=0;return;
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
  clear();pick(value);list([]);choose('');
  if(!technical||!value)return;
  const id=epoch.current;lock(true);
  try{
   const data=await api<{versions:Version[]}>({role,view:'versions',product:value});
   if(id!==epoch.current)return;
   list(data.versions);choose(models.find(m=>m.productId===value)?.active||'');
   if(!data.versions.length)notify('برای این مدل هنوز فایل سازگارِ آزموده‌شده وجود ندارد.');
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
   requestId.current||=crypto.randomUUID();
   const info=await api<Preview>({role},{action:'reserve',product,requestId:requestId.current});
   if(id!==epoch.current)return;
   enter(info.body);show(info);requestId.current='';setFresh(false);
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
    if(freshState.chip!==chip||freshState.agent!==link.state.agent||freshState.phase!=='idle')throw Error('وضعیت ایستگاه تغییر کرد. اتصال را بررسی کنید.');
    if(id!==epoch.current)return;
    const device={agent:link.state.agent,chip,memory:erase?'erase':'keep'};
    const ticket=lab&&selected?.trial
      ?await api<Sealed>({role,lab:'1'},{action:'issue',product,trial:selected.trial,...device})
      :order&&!order.printedOnly&&!lab?await api<Sealed>({role},{action:'issue',product:order.product,body:order.body,revision:String(order.revision),...device}):null;
    if(id!==epoch.current)return;
    if(!ticket||!ticket.sealed||ticket.fingerprint!==link.key||!!ticket.lab!==lab||
      (lab?!/^99\d{4}$/.test(ticket.body):ticket.body!==order?.body)||
      !(ticket.protocol==='HN-SWD-2'?/^\d{6}$/.test(ticket.serial)&&ticket.serial===ticket.body:!lab&&ticket.protocol==='HN-SWD-1'&&/^\d{5}$/.test(ticket.serial)))throw Error('مجوز ایستگاه ناقص است.');
    run.current=crypto.randomUUID();
    try{sessionStorage.setItem(cacheKey,JSON.stringify({run:run.current,body:ticket.body}))}catch{}
    ask('');wipe(false);
    notify('در انتظار شروع پروگرام…');
    try{advance(await local('start',run.current,ticket))}
    catch{notify('پاسخ اولیه نرسید. نتیجه از ایستگاه و سوابق بررسی می‌شود.')}
    watch(ticket.body);
   }
  }catch(e){fail((e as Error).message);ask('');wipe(false)}finally{lock(false)}
 }
 if(trial)return <><h3>نتیجهٔ پروگرام آزمایشی</h3><BoardResult row={trial} lab/><button type="button" className="btn" onClick={()=>{setTrial(null);pick('')}}>آزمون برد بعدی</button></>;
 if(waiting)return <><div className="hn-board-receipt"><strong>{lab?'سریال آزمایشی':'سریال دستگاه'}</strong><bdi>{waiting}</bdi></div><p role="status" className="notice">{note}</p><Progress state={progress}/><button className="btn" type="button" onClick={()=>{exit();pick('');show(null)}}>پیگیری از سوابق و بازگشت</button></>;
 if(confirm&&confirm===link.state?.chip)return <div className="hn-erase" role="alert">
 <h3>پاک‌کردن کامل حافظهٔ برد؟</h3>
 <p>{lab?'آزمایشی · '+selected?.name:'سریال '+order?.body} · تراشه <bdi>{confirm}</bdi></p>
 <p>سریال قبلی، فعال‌سازی، ساعت کارکرد، سرویس و کالیبراسیون پاک می‌شوند. فقط سریال سفارش روی برد نوشته می‌شود.</p>
 {error&&<p>{error}</p>}
 <div className="tools"><button type="button" className="btn" disabled={busy} onClick={()=>{ask('');wipe(false)}}>انصراف</button>
 <button type="button" className="btn" disabled={busy||!ready} onClick={()=>void submit()}>تأیید پاک‌کردن و پروگرام</button></div></div>;
 return <>{!technical&&!preview&&<StationStatus link={link}/>}<div className={!technical&&!order?.printedOnly?'hn-board-split':''}><div className="hn-order"><h3>{technical?'تعیین نسخهٔ مصوب تولید':lab?'پروگرام آزمایشی':'انتخاب دستگاه'}</h3>
 {lab?<p>محصول را از فهرست هم‌نفس انتخاب کنید. سریال و لیبل آزمایشی وارد سوابق تولید نمی‌شوند. بعد از تأیید برد، کد پنج‌رقمی همین‌جا نمایش داده می‌شود.</p>:!technical&&<div className="tools">{[false,true].map(n=><button type="button" key={String(n)} className={'btn '+(fresh===n?'primary':'')} aria-pressed={fresh===n} disabled={busy||preview} onClick={()=>{if(n!==fresh){clear();enter('');pick('');setFresh(n);requestId.current=''}}}>{n?'تولید سریال جدید':'دستگاه دارای سریال'}</button>)}</div>}
 <div className="hn-board-grid">
 <label className="field"><span>مدل دستگاه</span><select value={product||order?.product||''} disabled={busy||preview} onChange={e=>{requestId.current='';void select(e.target.value)}}>
 <option value="">{technical||fresh||lab?'انتخاب مدل از محصولات هم‌نفس':'تشخیص خودکار از سریال'}</option>
 {models.map(m=><option key={m.productId} value={m.productId}>{[m.name,m.model].filter(Boolean).join(' · ')}</option>)}</select></label>
 {technical?<label className="field"><span>نسخهٔ آزموده‌شده و برد</span><select disabled={busy||preview||!versions.length} value={version} onChange={e=>{choose(e.target.value);notify('')}}>
 <option value="">انتخاب نسخه</option>{versions.map(v=><option key={v.id} value={v.id}>{v.version} · {v.board} · {v.model}</option>)}</select></label>:
 !lab&&!fresh&&<label className="field"><span>سریال بدنه</span><input dir="ltr" disabled={busy||preview} placeholder="اسکن یا ورود سریال" value={body} onChange={e=>{clear();enter(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void resolve(body)}}}/></label>}
 </div>
 {lab&&selected&&!selected.trial&&<p className="notice">برای این محصول هنوز فایل آزمایشی تعیین نشده است.</p>}
 {!technical&&!fresh&&!lab&&<div className="tools"><CameraCodeScanner disabled={busy||preview} onScan={s=>void resolve(s)}/><button type="button" className="btn" disabled={busy||preview||!body.trim()} onClick={()=>void resolve(body)}>بررسی سریال</button></div>}
 {order&&<div className="hn-board-receipt" role="status"><strong>{order.model}</strong><span>برد <bdi>{order.board}</bdi></span><span>نسخهٔ مصوب <bdi>{order.version}</bdi></span><bdi>{order.body}</bdi></div>}
 {error&&<p className="notice error" role="alert">{error} <button type="button" className="btn" onClick={()=>{clear();pick('');list([]);choose('');reload(v=>v+1)}}>تازه‌سازی</button></p>}
 {note&&<p role="status" className="notice">{note}</p>}
 {order?.printedOnly?<><p>این برد قبلاً پروگرام شده است. فقط چاپ مجدد لیبل امکان دارد.</p><Warranty body={order.body}/><Label body={order.body} model={order.model} qr={order.qr}/></>:
 <>
 {!technical&&!fresh&&<div><h3>حافظهٔ برد</h3><div className="tools">{[false,true].map(n=><button type="button" className="btn" key={String(n)} aria-pressed={erase===n} disabled={preview||busy} onClick={()=>{wipe(n);ask('')}}>{n?'پاک‌کردن کامل':'حفظ اطلاعات'}</button>)}</div></div>}
 <button type="button" className="btn primary" disabled={preview||busy||(technical?!version||version===selected?.active:fresh?!selected:!ready||(lab?!selected?.trial:!order))} onClick={()=>void (fresh?reserve():submit())}>{busy?'در حال بررسی…':technical?'تأیید نسخه برای تولید':lab?'دریافت سریال و پروگرام آزمایشی':fresh?'ثبت یک سریال جدید در تولید':'شروع پروگرام'}</button>
 </>}
 </div>{!technical&&!order?.printedOnly&&<Progress/>}</div></>;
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
function PrinterChoice({onPick}:{onPick?:(v:Printer|null)=>void}){
 const [choices,set]=useState<Printer[]>([]),[busy,lock]=useState(false),[selected,pick]=useState('');
 const [status,tell]=useState('');
 async function find(){
  lock(true);tell('');pick('');set([]);onPick?.(null);
  try{
   for(const port of [18743,18742]){
    try{
     const res=await fetch('http://127.0.0.1:'+port+'/printers',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(2500)});
     const directory=await res.json() as {version:string;printers:unknown;labels?:Printer[]};
     if(!res.ok||!['1.0.0','1.1.0','1.2.2','1.2.3'].includes(directory.version)||!Array.isArray(directory.printers))continue;
     const list:Printer[]=['1.2.2','1.2.3'].includes(directory.version)?(directory.labels||[]).filter(p=>p.name&&['g500','gx430t','2120t'].includes(p.model)).map(p=>({...p,port})):directory.printers.filter((v:unknown)=>typeof v==='string'&&v).map((name:string)=>({name,port,model:'g500'}));
     const current=list.find(v=>v.name===localStorage.getItem(preferred));
     if(!list.length)continue;
     set(list);pick(current?.name||'');onPick?.(current||null);return;
    }catch{}
   }
   tell('رابط چاپ در دسترس نیست. چاپ از پنجرهٔ مرورگر امکان دارد.');
  }finally{lock(false)}
 }
 useEffect(()=>{if(!onPick||localStorage.getItem(preferred))void find()},[]);
 return <div className="tools hn-print-choice">
 {choices.length>0&&<label className="field"><span>چاپگر لیبل</span>
 <select value={selected} onChange={e=>{pick(e.target.value);localStorage.setItem(preferred,e.target.value);onPick?.(choices.find(v=>v.name===e.target.value)||null)}}>
 <option value="">پنجرهٔ چاپ مرورگر</option>{choices.map(p=><option key={p.name} value={p.name}>{p.model==='2120t'?'Delta 2120T · '+p.name:p.name}</option>)}</select></label>}
 <button type="button" className="btn" disabled={busy} onClick={()=>void find()}>{busy?'در حال بررسی…':'شناسایی چاپگر'}</button>
 {status&&<span>{status}</span>}</div>;
}
async function sendLabel(svg:string,printer:Printer,body:string,model:string,lab:boolean){
 const img=new Image();
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 await img.decode();await document.fonts.ready;
 const scale=printer.model==='gx430t'?1.5:1;
 const canvas=document.createElement('canvas'),width=canvas.width=360*scale,height=canvas.height=240*scale;
 const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.imageSmoothingEnabled=false;
 const size=Math.min(192,Number(svg.match(/viewBox="0 0 (\d+) /)?.[1])||0);
 if(size<50)throw Error('تصویر QR آماده نیست.');
 ctx.scale(scale,scale);
 ctx.drawImage(img,8+(192-size)/2,(240-size)/2,size,size);
 ctx.textAlign='center';ctx.fillStyle='#000';ctx.font='bold 22px Tahoma';
 ctx.fillText(lab?'آزمایشی':'هم‌نفس',276,70,146);
 ctx.font='18px Tahoma';ctx.fillText(model.slice(0,30),276,121,150);
 ctx.font='bold 26px monospace';ctx.fillText(body,276,175,148);
 const pixels=ctx.getImageData(0,0,width,height).data,stride=Math.ceil(width/8),packed=new Uint8Array(stride*height);
 for(let i=0;i<width*height;i++)if(pixels[i*4]<155)packed[Math.floor(i/width)*stride+((i%width)>>3)]|=128>>((i%width)%8);
 const page=Array.from(packed,v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
 try{
  const res=await fetch('http://127.0.0.1:'+printer.port+'/jobs',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({id:crypto.randomUUID(),printer:printer.name,model:printer.model,width,height,pages:[page]}),signal:AbortSignal.timeout(60000)});
  if(res.status===412)throw Error('وضعیت چاپگر دلتا را بررسی کنید. چاپ انجام نشد. اتصال USB، صف چاپ و دسترسی تغییر پورت را بررسی کنید.');
  if(res.status===409)throw Error('وضعیت زبرا، درِ چاپگر، رول و صف را بررسی کنید.');
  if(!res.ok||(await res.json() as {queued?:unknown}).queued!==true)throw Error();
 }catch(e){if(e instanceof Error&&(e.message.startsWith('وضعیت زبرا')||e.message.startsWith('وضعیت چاپگر دلتا')))throw e;throw Error('ارسال تأیید نشد. قبل از چاپ مجدد، صف چاپگر را بررسی کنید.')}
}
function Label({body,model,qr,lab=false}:{body:string;model:string;qr?:string;lab?:boolean}){
 const [error,fail]=useState(''),[busy,lock]=useState(false);
 const [direct,setPrinter]=useState<Printer|null>(null),[sent,tell]=useState('');
 async function print(){
  tell('');
  if(busy)return;
  lock(true);fail('');
  try{
   let text=qr;
   if(!text){
    const checked=await api<Preview>({role:'board-operator',view:'resolve',body});
    if(!lab&&checked.body===body&&checked.printedOnly)text=checked.qr;
   }
   if(!text||(lab?!(/^99\d{4}$/.test(body)&&text.startsWith('HN:TEST:'+body+':')&&/^\d{10}$/.test(text.split(':')[3])):
     !boardLinkKey(text,location.origin)&&text!==serviceDeviceQr(body)))throw Error('لیبل این برد آماده نیست.');
   const {qrcode,drawingSVG}=await import('@bwip-js/generic');
   const svg=qrcode({bcid:'qrcode',text,scale:2,padding:8,backgroundcolor:'FFFFFF'},drawingSVG());
   if(direct){await sendLabel(svg,direct,body,model,lab);tell('یک لیبل به صف '+direct.name+' ارسال شد.');return}
   const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');
   frame.style.cssText='position:fixed;left:-1000px;width:45mm;height:30mm;border:0';
   document.body.appendChild(frame);
   const doc=frame.contentDocument!,w=frame.contentWindow!;
   const clear=()=>frame.remove();
   setTimeout(clear,120000);
   const style=doc.createElement('style');style.textContent='@page{size:45mm 30mm;margin:0}body{margin:0;width:45mm;height:30mm;box-sizing:border-box;display:flex;align-items:center;padding:1.5mm;gap:1mm;font: bold 8pt/1.6 Tahoma;text-align:center}svg{width:20mm;height:20mm;flex:none}div{width:21mm;overflow-wrap:anywhere}b{font: bold 10pt monospace;display:block}';
   doc.head.appendChild(style);
   const content=doc.createElement('div');content.dir='rtl';
   const title=doc.createElement('span');title.textContent=lab?'آزمایشی':'هم‌نفس';
   const description=doc.createElement('div');description.textContent=model.slice(0,30);
   const serial=doc.createElement('b');serial.dir='ltr';serial.textContent=body;
   for(const part of [title,description,serial])content.appendChild(part);
   doc.body.appendChild(content);doc.body.appendChild(doc.importNode(new DOMParser().parseFromString(svg,'image/svg+xml').documentElement,true));
   w.addEventListener('afterprint',clear,{once:true});w.focus();w.print();
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 return <><PrinterChoice onPick={setPrinter}/>{sent&&<span role="status">{sent}</span>}<button type="button" className="btn" disabled={busy} onClick={()=>void print()}><Printer size={17}/>{lab?'چاپ لیبل آزمایشی':'چاپ مجدد لیبل'} · ۴۵ × ۳۰</button>{error&&<span role="alert">{error}</span>}</>;
}
function BoardResult({row,lab,operator=true}:{row:Job;lab:boolean;operator?:boolean}){
 const at=row.recorded_at||row.issued_at;
 return <div className="hn-board-receipt">
 <strong>{row.model} · {row.version}</strong><span>سریال <bdi>{row.body}</bdi></span>{row.serial!==row.body&&<span>سریال برد <bdi>{row.serial}</bdi></span>}
 <span>{states[row.state]}</span><span>کد برد <bdi>{row.code||'—'}</bdi></span><time dateTime={new Date(at).toISOString()}>{date.format(at)}</time>
 {operator&&row.state==='done'&&(lab?row.activation&&/^\d{5}$/.test(row.activation)?<>
 <div className="hn-board-otp" role="status">کد پنج‌رقمی برای ورود روی برد آزمایشی <bdi dir="ltr">{row.activation}</bdi></div>
 <Label body={row.body} model={row.model} lab qr={'HN:TEST:'+row.body+':'+row.code}/></>:<span role="alert">کد برد تأیید نشد.</span>:
 <><Warranty body={row.body}/><Label body={row.body} model={row.model}/></>)}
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
 {operator&&<div className="tools">{[false,true].map(n=><button type="button" className={'btn '+(lab===n?'primary':'')} key={String(n)} disabled={busy||preview} aria-pressed={lab===n} onClick={()=>{if(lab!==n){scope(n);setValue('');setDay('');setModel('');setData(null);fail('')}}}>{n?'سوابق آزمایشی':'سوابق تولید'}</button>)}</div>}
 <div className="hn-board-grid" onKeyDown={e=>{if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();if(!serialRequired||value.trim())void load()}}}>
 {!operator&&<select aria-label="نوع جست‌وجو" disabled={busy} value={key} onChange={e=>{setKey(e.target.value);setData(null);setValue('')}}><option value="body">سریال بدنه</option><option value="code">کد ده‌رقمی برد</option></select>}
 <label className="field"><span>{key==='body'?'سریال دستگاه':'کد ده‌رقمی برد'}</span><input aria-label="جست‌وجوی برد" dir="ltr" disabled={busy||preview} value={value} onChange={e=>{setValue(e.target.value);setData(null)}}/></label>
 <label className="field"><span>مدل دستگاه</span><input disabled={busy||preview} value={model} onChange={e=>{setModel(e.target.value);setData(null)}}/></label>
 <label className="field"><span>تاریخ شمسی</span><input disabled={busy||preview} dir="ltr" placeholder="۱۴۰۵/۰۹/۲۸" value={day} onChange={e=>{setDay(e.target.value);setData(null)}}/></label>
 <button type="button" className="btn" disabled={busy||preview||serialRequired&&!value.trim()} onClick={()=>void load()}>{busy?'در حال بررسی…':'جست‌وجو و تازه‌سازی'}</button></div>
 {error&&<p className="notice error" role="alert">{error}</p>}
 {data&&<><p className="subtle">{data.jobs.length?Object.entries(states).map(([k,label])=>label+' '+data.jobs.filter(r=>r.state===k).length.toLocaleString('fa-IR')).join(' · ')+(data.before?' (موارد بارگذاری‌شده)':''):'سابقه‌ای پیدا نشد.'}</p>
 {data.jobs.map(row=><BoardResult key={row.id} row={row} lab={lab} operator={operator}/>)}
 {!!data.before&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(data.before!)}>نمایش بیشتر</button>}</>}
 </>;
}
