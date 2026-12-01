'use client';

import {useEffect,useRef,useState} from 'react';
import {StationSounds} from './station-sounds';

type Mode='in'|'out'|'both';
type Station={id:string;name:string;location:string;state:'active'|'pending'|'revoked';mode:Mode};
type LocalStation={id:string;name:string;pending:number};
const labels={in:'فقط ورود',out:'فقط خروج',both:'ورود و خروج'};
const endpoint='/api/personnel/stations';
const stationPage='/attendance-station/index.html';
const storageError='این مرورگر به فضای ذخیرهٔ ایستگاه دسترسی ندارد. تنظیمات مرورگر را بررسی کنید.';

async function request<T>(url:string,method='GET',payload?:unknown):Promise<T>{
 const response=await fetch(url,{method,cache:'no-store',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined});
 const result=await response.json().catch(()=>null) as (T&{error?:string})|null;
 if(!response.ok||!result)throw Error(result?.error||'پاسخ معتبر از هم‌نفس دریافت نشد.');
 return result;
}

// Inspect the same local installation as the station page without reading face templates.
function browserStation(){
 return new Promise<LocalStation|null>((resolve,reject)=>{
  const open=indexedDB.open('hamnafas-attendance-station');
  let empty=false;
  open.onupgradeneeded=()=>{empty=true;open.transaction?.abort()};
  open.onerror=()=>empty?resolve(null):reject(Error(storageError));
  open.onblocked=()=>reject(Error(storageError));
  open.onsuccess=()=>{
   const db=open.result;
   try{
    const tx=db.transaction(['station','events'],'readonly');
    const connection=tx.objectStore('station').get('connection');
    const pending=tx.objectStore('events').index('pending').count(IDBKeyRange.bound(['pending',''],['pending','\uffff']));
    tx.oncomplete=()=>{
     const station=connection.result?.station;
     db.close();resolve(station?{id:station.id,name:station.name,pending:pending.result}:null);
    };
    tx.onabort=()=>{db.close();reject(Error(storageError))};
   }catch{db.close();reject(Error(storageError))}
  };
 });
}

async function updateStationShell(){
 const registration=await navigator.serviceWorker?.getRegistration(stationPage);
 if(!registration)return;
 await registration.update();
 const worker=registration.installing||registration.waiting;
 if(!worker||worker.state==='activated')return;
 await new Promise<void>((resolve,reject)=>{
  const finish=()=>{
   clearTimeout(timer);worker.removeEventListener('statechange',changed);
   if(worker.state==='activated')resolve();
   else reject(Error('به‌روزرسانی صفحهٔ ایستگاه هنوز کامل نشده است. پس از اتصال اینترنت دوباره تلاش کنید.'));
  };
  const changed=()=>{if(worker.state==='activated'||worker.state==='redundant')finish()};
  const timer=setTimeout(finish,45000);
  worker.addEventListener('statechange',changed);changed();
 });
}

export function AttendanceStations({back}:{back:()=>void}){
 const [stations,setStations]=useState<Station[]>([]),[name,setName]=useState(''),[location,setLocation]=useState(''),[mode,setMode]=useState<Mode>('both');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[next,setNext]=useState(''),[preparing,setPreparing]=useState(false);
 const [local,setLocal]=useState<LocalStation|null>(),[localState,setLocalState]=useState<Station['state']>();
 const working=useRef(false),draft=useRef('');
 async function list(after=''){
  const result=await request<{stations:Station[];next:string|null}>(endpoint+(after?'?after='+encodeURIComponent(after):''));
  setStations(old=>after?[...old,...result.stations]:result.stations);setNext(result.next||'');
 }
 async function checkBrowser(){
  if(!window.isSecureContext||!window.indexedDB)throw Error('برای نصب ایستگاه، هم‌نفس را در یک مرورگر با نشانی امن باز کنید.');
  const connected=await browserStation();
  setLocal(connected);setLocalState(undefined);
  const state=connected&&(await request<{station:Station}>(endpoint+'?stationId='+encodeURIComponent(connected.id))).station.state;
  if(state)setLocalState(state);
  return {connected,state};
 }
 useEffect(()=>{
  const refresh=()=>{
   void list().catch(e=>setError(e.message));
   void checkBrowser().catch(e=>setError(e.message));
  };
  const returned=(event:PageTransitionEvent)=>{if(event.persisted)refresh()};
  refresh();window.addEventListener('pageshow',returned);
  return ()=>window.removeEventListener('pageshow',returned);
 },[]);
 async function run(action:()=>Promise<void>){
  if(working.current)return;
  working.current=true;setBusy(true);setError('');
  try{await action()}catch(e){setError((e as Error).message)}
  finally{working.current=false;setBusy(false);setPreparing(false)}
 }
 function install(station?:Station){
  return run(async()=>{
   const {connected,state}=await checkBrowser();
   if(connected&&connected.id!==station?.id){
    if(state!=='revoked')throw Error('این مرورگر به «'+connected.name+'» متصل است. برای ایستگاه دیگر از یک نمایهٔ مرورگر دیگر استفاده کنید.');
    if(connected.pending)throw Error('ترددهای ارسال‌نشدهٔ «'+connected.name+'» باید پیش از نصب ایستگاه دیگر با واحد اداری بررسی شوند.');
    if(!window.confirm('ایستگاه دیگری روی این مرورگر نصب شود؟ الگوهای چهرهٔ «'+connected.name+'» از این مرورگر پاک می‌شوند و برای ایستگاه جدید باید دوباره ثبت شوند.'))return;
   }
   if(station?.state==='active'){
    const replacing=connected?.id!==station.id;
    const prompt='اتصال مجدد «'+station.name+'» روی این مرورگر تأیید شود؟';
    if(!window.confirm(replacing?'ابتدا ترددهای ایستگاه را از مرورگر قبلی همگام‌سازی کنید. با تکمیل نصب، اتصال قبلی پایان می‌یابد. '+prompt:prompt))return;
   }
   setPreparing(true);await updateStationShell();
   let payload:{ticket:string};
   if(station){
    payload=await request(endpoint,'PATCH',{id:station.id,confirmed:station.state==='active'});
   }else{
    const id=draft.current||=crypto.randomUUID();
    payload=await request(endpoint,'POST',{id,name:name.trim(),location:location.trim(),mode});
    draft.current='';
   }
   window.location.assign(stationPage+'#ticket='+encodeURIComponent(payload.ticket));
  });
 }
 function revoke(station:Station){
  const question=station.state==='pending'?'نصب نیمه‌تمام ایستگاه «'+station.name+'» لغو شود؟':'اتصال ایستگاه «'+station.name+'» قطع شود؟ پیش از قطع، ترددهای ذخیره‌شده را ارسال کنید.';
  return run(async()=>{
   const connected=await browserStation().catch(()=>null);
   if(connected?.id===station.id&&connected.pending)throw Error('پیش از قطع اتصال، ترددهای این مرورگر را همگام‌سازی کنید.');
   if(!window.confirm(question))return;
   await request(endpoint,'DELETE',{id:station.id});await list();await checkBrowser();
  });
 }
 const canInstall=local===null||!!local&&localState==='revoked'&&!local.pending;
 return <section className="panel inside" dir="rtl">
  <header className="tools"><h2>ایستگاه‌های حضور و غیاب</h2><button className="btn" onClick={back}>بازگشت</button></header>
  {local&&<div className="notice">
   {localState==='revoked'?'اتصال قبلی این مرورگر قطع شده است.':'ایستگاه ثبت‌شده روی این مرورگر'} <strong>{local.name}</strong>
   {!!local.pending&&<p>{local.pending.toLocaleString('fa-IR')} تردد در انتظار ارسال</p>}
   {localState!=='revoked'&&<a className="btn" href={stationPage}>باز کردن ایستگاه این مرورگر</a>}
   {localState==='active'&&<p>برای نصب ایستگاهی دیگر، از نمایهٔ مرورگر دیگری استفاده کنید.</p>}
   {localState==='revoked'&&!!local.pending&&<p>ترددهای این ایستگاه را با واحد اداری بررسی کنید تا پروندهٔ ترددها حفظ شود.</p>}
  </div>}
  <form onSubmit={e=>{e.preventDefault();void install()}}>
   <label className="field">نام ایستگاه<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="field">محل نصب<input required maxLength={100} value={location} onChange={e=>setLocation(e.target.value)}/></label>
   <label className="field">نوع تردد<select value={mode} onChange={e=>setMode(e.target.value as Mode)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <button className="btn primary" disabled={busy||!canInstall||!name.trim()||!location.trim()}>نصب و اتصال روی این سیستم</button>
   <p className="subtle">پس از اتصال، گزینهٔ «نصب برنامه روی این سیستم» در صفحهٔ ایستگاه در دسترس است.</p>
  </form>
  {preparing&&<p role="status">در حال آماده‌سازی صفحهٔ ایستگاه…</p>}
  {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{await list();await checkBrowser()})}>تازه‌سازی</button></p>}
  <h3>ایستگاه‌های شرکت</h3>
  {stations.map(station=><article className="flow-card" key={station.id}>
   <strong>{station.name}</strong>
   <p>{station.location} · {labels[station.mode]} · {station.state==='active'?'متصل':station.state==='pending'?'در انتظار اتصال':'قطع‌شده'}</p>
   <div className="tools">
    {station.state==='active'&&local?.id===station.id&&<a className="btn" href={stationPage}>باز کردن ایستگاه</a>}
    {station.state!=='revoked'&&<>
     <button className="btn primary" disabled={busy||!(canInstall||local?.id===station.id)} onClick={()=>void install(station)}>{station.state==='pending'?'ادامهٔ نصب روی این سیستم':'اتصال مجدد روی این سیستم'}</button>
     <button className="btn" disabled={busy} onClick={()=>void revoke(station)}>{station.state==='pending'?'لغو نصب':'قطع اتصال'}</button>
    </>}
   </div>
  </article>)}
  {next&&<button className="btn" disabled={busy} onClick={()=>void run(()=>list(next))}>بیشتر</button>}
  <StationSounds/>
 </section>;
}
