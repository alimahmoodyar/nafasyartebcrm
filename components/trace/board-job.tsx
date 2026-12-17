'use client';
import {useEffect,useRef,useState} from 'react';
import {Cpu,History,Settings,ChevronLeft,Download} from 'lucide-react';
import {CameraCodeScanner} from './camera-code-scanner';
import {normalizeTransportScan} from '@/lib/transport-scan-contract';
import './board-station.css';

type Product={productId:string;name:string;model:string;active:string|null;revision:number};
type Version={id:string;model:string;board:string;version:string};
type Preview={product:string;body:string;revision:number;model:string;version:string;board:string};
const states={done:'موفق',failed:'ناموفق',expired:'مهلت تمام شده',pending:'در انتظار نتیجه'};
type Job={id:number;serial:string;body:string;code:string|null;issued_at:number;recorded_at:number|null;version:string;model:string;state:keyof typeof states};
type Report={jobs:Job[];before:number|null};
const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
const titles:Record<string,string>={technical:'شناسنامه محصولات · نرم‌افزار برد',quality:'کنترل سریالی محصول · نتیجهٔ پروگرام','line-manager':'گزارش‌های تولید · پروگرام برد',admin:'تنظیمات تولید · ایستگاه‌های پروگرام'};
const modes=[{key:'issue',name:'پروگرام برد',Icon:Cpu},{key:'history',name:'سوابق پروگرام',Icon:History},{key:'settings',name:'تنظیمات ایستگاه',Icon:Settings}];
async function api<T>(query:Record<string,string>,data?:Record<string,string>):Promise<T>{
 const res=await fetch('/api/board-station?'+new URLSearchParams(query),{cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const value=await res.json().catch(()=>null) as (T & {error?:string})|null;
 if(!res.ok||!value)throw Error(value?.error||'پاسخ ایستگاه دریافت نشد. دوباره بررسی کنید.');
 return value;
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
 {preview&&<p className="notice">پیش‌نمایش نقش است. اطلاعات واقعی و صدور مجوز فقط در حساب مسئول مربوطه در دسترس است.</p>}
 {page==='settings'?<><Installer/><p>برنامهٔ قبلی را ببندید و ST-LINK را از USB جدا کنید. نصب‌کننده را اجرا کنید. ابزار ارتباطی ST همراه برنامه نصب می‌شود.</p>
 <p>اگر درایور نصب نیست، «نصب درایور ST-LINK» را بزنید و درخواست ویندوز را تأیید کنید. سپس پروگرامر و برد را وصل کنید و «بررسی دوبارهٔ اتصال» را بزنید.</p>
 <p>این نسخه اتصال را بررسی می‌کند. تا تأیید فایل تولیدی، پروگرام برد غیرفعال است.</p></>:
 page==='history'?<HistoryView role={role} preview={preview}/>:<OrderForm technical={page==='approve'} role={role} preview={preview}/>}
 </div>}
 </section>;
}
function Installer(){return <a className="btn" href="/board-station/HamNafasStationSetup.exe?v=0.4-25cc6328" download="HamNafas-Station-0.4-Full-x64.exe"><Download size={18}/>نصب کامل ایستگاه ۰٫۴ برای ویندوز ۶۴ بیتی</a>}
function OrderForm({role,technical,preview}:{role:string;technical:boolean;preview:boolean}){
 const [models,setModels]=useState<Product[]>([]),[product,pick]=useState(''),[body,enter]=useState(''),[versions,list]=useState<Version[]>([]),[version,choose]=useState('');
 const [order,show]=useState<Preview|null>(null),[busy,lock]=useState(false),[error,fail]=useState(''),[note,notify]=useState(''),[generation,reload]=useState(0);
 const epoch=useRef(0),selected=models.find(p=>p.productId===product);
 function clear(){epoch.current++;show(null);notify('');fail('');lock(false)}
 useEffect(()=>{
  if(preview)return;
  const id=++epoch.current;
  lock(true);
  void (async()=>{
   let after='';const rows:Product[]=[];
   do{
    const part:{models:Product[];after:string|null}=await api({view:'models',role,after});
    if(id!==epoch.current)return;
    rows.push(...part.models);after=part.after||'';
   }while(after);
   setModels(rows);
  })().catch(e=>{if(id===epoch.current)fail(e.message)}).finally(()=>{if(id===epoch.current)lock(false)});
  return ()=>{epoch.current++};
 },[role,preview,generation]);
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
  clear();const serial=normalizeTransportScan(raw);enter(serial);
  if(!serial){fail('سریال بدنه قابل خواندن نیست.');return}
  const id=epoch.current;lock(true);
  try{
   const info=await api<Preview>({role,view:'resolve',body:serial,product});
   if(epoch.current===id)show(info);
  }catch(e){if(epoch.current===id)fail((e as Error).message)}finally{if(epoch.current===id)lock(false)}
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
   }else if(!technical&&order){
    const ticket=await api<{secret:string;body:string;protocol:string;serial:string}>({role},{action:'issue',product:order.product,body:order.body,revision:String(order.revision)});
    if(id!==epoch.current)return;
    if(!ticket.secret||ticket.body!==order.body||!/^[0-9]{5}$/.test(ticket.serial))throw Error('مجوز ناقص است. سوابق را بررسی کنید.');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(ticket)],{type:'application/octet-stream'}));
    a.download='HamNafas.hnjob';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    notify('سریال برد \u2066'+ticket.serial+'\u2069 رزرو شد. مجوز را تا ۳۰ دقیقه در ایستگاه ویندوز باز کنید. پس از تأیید شما، کد ده‌رقمی خودکار در «سوابق پروگرام» ثبت می‌شود.');
    enter('');show(null);
   }
  }catch(e){fail((e as Error).message);show(null)}finally{lock(false)}
 }
 return <><h3>{technical?'تعیین نسخهٔ مصوب تولید':'انتخاب دستگاه'}</h3>
 <div className="hn-board-grid">
 <label className="field"><span>مدل دستگاه</span><select value={product||order?.product||''} disabled={busy||preview} onChange={e=>void select(e.target.value)}>
 <option value="">{technical?'انتخاب مدل':'تشخیص خودکار از سریال'}</option>
 {models.map(m=><option key={m.productId} value={m.productId}>{[m.name,m.model].filter(Boolean).join(' · ')}</option>)}</select></label>
 {technical?<label className="field"><span>نسخهٔ آزموده‌شده و برد</span><select disabled={busy||preview||!versions.length} value={version} onChange={e=>{choose(e.target.value);notify('')}}>
 <option value="">انتخاب نسخه</option>{versions.map(v=><option key={v.id} value={v.id}>{v.version} · {v.board} · {v.model}</option>)}</select></label>:
 <label className="field"><span>سریال بدنه</span><input dir="ltr" disabled={busy||preview} placeholder="اسکن یا ورود سریال" value={body} onChange={e=>{clear();enter(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void resolve(body)}}}/></label>}
 </div>
 {!technical&&<div className="tools"><CameraCodeScanner disabled={busy||preview} onScan={s=>void resolve(s)}/><button type="button" className="btn" disabled={busy||preview||!body.trim()} onClick={()=>void resolve(body)}>بررسی سریال</button></div>}
 {order&&<div className="hn-board-receipt" role="status"><strong>{order.model}</strong><span>برد <bdi>{order.board}</bdi></span><span>نسخهٔ مصوب <bdi>{order.version}</bdi></span><bdi>{order.body}</bdi></div>}
 {error&&<p className="notice error" role="alert">{error} <button type="button" className="btn" onClick={()=>{clear();pick('');list([]);choose('');reload(v=>v+1)}}>تازه‌سازی</button></p>}
 {note&&<p role="status" className="notice">{note}</p>}
 <button type="button" className="btn primary" disabled={preview||busy||(technical?!version||version===selected?.active:!order)} onClick={()=>void submit()}>{busy?'در حال بررسی…':technical?'تأیید نسخه برای تولید':'دریافت مجوز پروگرام'}</button>
 </>;
}
function HistoryView({role,preview}:{role:string;preview:boolean}){
 const [key,setKey]=useState('body'),[value,setValue]=useState(''),[data,setData]=useState<Report|null>(null),[error,fail]=useState(''),[busy,lock]=useState(false);
 const serialRequired=role==='quality';
 async function load(before?:number){
  if(preview||busy)return;
  lock(true);fail('');
  try{
   const result=await api<Report>({role,view:'history',[key]:normalizeTransportScan(value),before:String(before||100000)});
   setData(before?{...result,jobs:[...(data?.jobs||[]),...result.jobs]}:result);
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{if(!serialRequired&&!preview)void load()},[role,preview]);
 return <><h3>{serialRequired?'استعلام نتیجهٔ برد':'سوابق پروگرام'}</h3>
 <div className="hn-board-grid">
 <select aria-label="نوع جست‌وجو" disabled={busy} value={key} onChange={e=>{setKey(e.target.value);setData(null);setValue('')}}><option value="body">سریال بدنه</option><option value="code">کد ده‌رقمی برد</option></select>
 <input placeholder={key==='body'?'سریال بدنه':'کد ده‌رقمی برد'} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!serialRequired||value.trim())void load()}}} aria-label="جست‌وجوی برد" dir="ltr" disabled={busy||preview} value={value} onChange={e=>{setValue(e.target.value);setData(null)}}/>
 <button type="button" className="btn" disabled={busy||preview||serialRequired&&!value.trim()} onClick={()=>void load()}>{busy?'در حال بررسی…':'جست‌وجو و تازه‌سازی'}</button></div>
 {error&&<p className="notice error" role="alert">{error}</p>}
 {data&&<><p className="subtle">{data.jobs.length?Object.entries(states).map(([k,label])=>label+' '+data.jobs.filter(r=>r.state===k).length.toLocaleString('fa-IR')).join(' · ')+(data.before?' (موارد بارگذاری‌شده)':''):'سابقه‌ای پیدا نشد.'}</p>
 {data.jobs.map(row=><div key={row.id} className="hn-board-receipt"><strong>{row.model} · {row.version}</strong><span>بدنه <bdi>{row.body}</bdi></span><span>سریال برد <bdi>{row.serial}</bdi></span><span>{states[row.state]}</span><span>کد برد <bdi>{row.code||'—'}</bdi></span><time>{date.format(row.recorded_at||row.issued_at)}</time></div>)}
 {!!data.before&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(data.before!)}>نمایش بیشتر</button>}</>}
 </>;
}
