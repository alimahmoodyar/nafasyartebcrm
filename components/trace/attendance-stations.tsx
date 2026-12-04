'use client';

import {useEffect,useRef,useState} from 'react';
import {StationSounds} from './station-sounds';

type Mode='in'|'out'|'both';
type Station={id:string;name:string;location:string;state:'active'|'pending'|'revoked';mode:Mode;removed?:boolean;eventId?:string;deviceBound?:boolean;deviceSetup?:boolean;faceEnrollment?:boolean};
type StationEvent={id:string;name:string};
type LocalStation={id:string;name:string;pending:number;removing:boolean};
const labels={in:'فقط ورود',out:'فقط خروج',both:'ورود و خروج'};
const endpoint='/api/personnel/stations';
const stationBuild=156;
const stationPage='/attendance-station/index.html?v='+stationBuild;
const stationWorker='/attendance-station/sw.js?v='+stationBuild;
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
    const retiring=tx.objectStore('station').get('retiring');
    const pending=tx.objectStore('events').index('pending').count(IDBKeyRange.bound(['pending',''],['pending','\uffff']));
    tx.oncomplete=()=>{
     const station=(connection.result||retiring.result)?.station;
     db.close();resolve(station?{id:station.id,name:station.name,pending:pending.result,removing:!!retiring.result}:null);
    };
    tx.onabort=()=>{db.close();reject(Error(storageError))};
   }catch{db.close();reject(Error(storageError))}
  };
 });
}

// Detach the credential before the server call so an open kiosk cannot queue a new punch.
// Keep the local marker until a confirmed server response, including across a reload.
async function removeLocalStation(id:string,finish=false){
 return new Promise<void>((resolve,reject)=>{
  const open=indexedDB.open('hamnafas-attendance-station');
  open.onupgradeneeded=()=>open.transaction?.abort();
  open.onerror=()=>reject(Error(storageError));
  open.onsuccess=()=>{
   const db=open.result;
   try{
    const tx=db.transaction(['station','events','people'],'readwrite');
    const settings=tx.objectStore('station'),events=tx.objectStore('events');
    const connection=settings.get('connection'),retiring=settings.get('retiring');
    const pending=events.index('pending').count(IDBKeyRange.bound(['pending',''],['pending','\uffff']));
    let problem=storageError;
    pending.onsuccess=()=>{
     const local=connection.result||retiring.result;
     if(local?.station?.id!==id){problem='ایستگاه مرورگر تغییر کرده است. فهرست را تازه کنید.';tx.abort();return;}
     if(pending.result){problem='ابتدا ترددهای ارسال‌نشده را از ایستگاه همگام‌سازی کنید.';tx.abort();return;}
     if(finish){
      if(!retiring.result||connection.result){tx.abort();return;}
      tx.objectStore('people').clear();events.clear();settings.clear();
     }else{settings.put(local,'retiring');settings.delete('connection');}
    };
    tx.oncomplete=()=>{db.close();resolve()};
    tx.onabort=()=>{db.close();reject(Error(problem))};
   }catch{db.close();reject(Error(storageError))}
  };
 });
}

async function updateStationShell(progress:(message:string)=>void){
 const existing=await navigator.serviceWorker?.getRegistration(stationPage);
 if(!existing||existing.scope!==new URL('/attendance-station/',location.origin).href)return;
 const registration=await navigator.serviceWorker.register(stationWorker,{updateViaCache:'none'});
 if(!registration.installing&&!registration.waiting)await registration.update();
 const worker=registration.installing||registration.waiting;
 if(!worker||worker.state==='activated')return;
 await new Promise<void>((resolve,reject)=>{
  let detail='',updatedAt=Date.now();
  const receive=(event:MessageEvent)=>{
   if(event.source!==worker)return;
   if(event.data?.type==='station-file'){
    updatedAt=Date.now();detail=String(event.data.file);progress('فایل '+event.data.index+' از '+event.data.total+' · '+detail);
   }else if(event.data?.type==='station-shell-error'){detail=String(event.data.detail);}
  };
  const finish=()=>{
   clearInterval(timer);worker.removeEventListener('statechange',changed);navigator.serviceWorker.removeEventListener('message',receive);
   if(worker.state==='activated')resolve();
   else reject(Error('به‌روزرسانی آفلاین ایستگاه کامل نشد · '+(detail||'/attendance-station/sw.js')));
  };
  const changed=()=>{if(worker.state==='activated'||worker.state==='redundant')finish()};
  const timer=setInterval(()=>{if(Date.now()-updatedAt>120000)finish()},1000);
  navigator.serviceWorker.addEventListener('message',receive);
  if(worker.state!=='redundant')worker.postMessage({type:'observe-station-install'});
  worker.addEventListener('statechange',changed);changed();
 });
}

export function AttendanceStations({back}:{back:()=>void}){
 const [stations,setStations]=useState<Station[]>([]),[name,setName]=useState(''),[location,setLocation]=useState(''),[mode,setMode]=useState<Mode>('both');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[next,setNext]=useState(''),[preparing,setPreparing]=useState('');
 const [localRemoved,setLocalRemoved]=useState(false),[notice,setNotice]=useState('');
 const [local,setLocal]=useState<LocalStation|null>(),[localState,setLocalState]=useState<Station['state']>();
 const [events,setEvents]=useState<StationEvent[]>([]),[eventStation,setEventStation]=useState(''),[eventId,setEventId]=useState('');
 const working=useRef(false),draft=useRef('');
 async function list(after=''){
  const result=await request<{stations:Station[];next:string|null;events?:StationEvent[]}>(endpoint+(after?'?after='+encodeURIComponent(after):''));
  setStations(old=>after?[...old,...result.stations]:result.stations);setNext(result.next||'');
  setEvents(result.events||[]);
 }
 async function checkBrowser(){
  if(!window.isSecureContext||!window.indexedDB)throw Error('برای نصب ایستگاه، هم‌نفس را در یک مرورگر با نشانی امن باز کنید.');
  const connected=await browserStation();
  setLocal(connected);setLocalState(undefined);
  const record=connected&&(await request<{station:Station}>(endpoint+'?stationId='+encodeURIComponent(connected.id))).station;
  const state=record?.state;setLocalRemoved(!!record?.removed);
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
  working.current=true;setBusy(true);setError('');setNotice('');
  try{await action()}catch(e){setError((e as Error).message)}
  finally{working.current=false;setBusy(false);setPreparing('')}
 }
 function openStation(){
  return run(async()=>{
   if(navigator.onLine){
    setPreparing('به‌روزرسانی فایل‌های ایستگاه');
    await updateStationShell(setPreparing);
   }
   window.location.assign(stationPage);
  });
 }
 function install(station?:Station,deviceFingerprint?:string){
  return run(async()=>{
   const {connected,state}=await checkBrowser();
   if(connected?.removing)throw Error('ابتدا حذف ایستگاه قبلی را کامل کنید.');
   if(connected?.id===station?.id&&connected?.pending&&deviceFingerprint)
    throw Error('پیش از تغییر قفل سخت‌افزاری، ترددهای این ایستگاه را همگام‌سازی کنید.');
   if(connected&&connected.id!==station?.id){
    if(state!=='revoked')throw Error('این مرورگر به «'+connected.name+'» متصل است. برای ایستگاه دیگر از یک نمایهٔ مرورگر دیگر استفاده کنید.');
    if(connected.pending)throw Error('ترددهای ارسال‌نشدهٔ «'+connected.name+'» باید پیش از نصب ایستگاه دیگر با واحد اداری بررسی شوند.');
    if(!window.confirm('ایستگاه دیگری روی این مرورگر نصب شود؟ الگوهای چهرهٔ «'+connected.name+'» از این مرورگر پاک می‌شوند و الگوهای مشترک از سامانه دریافت می‌شوند.'))return;
   }
   if(station?.state==='active'){
    const replacing=connected?.id!==station.id;
    const prompt='اتصال مجدد «'+station.name+'» روی این مرورگر تأیید شود؟';
    if(!window.confirm(replacing?'ابتدا ترددهای ایستگاه را از مرورگر قبلی همگام‌سازی کنید. با تکمیل نصب، اتصال قبلی پایان می‌یابد. '+prompt:prompt))return;
   }
   setPreparing('بررسی صفحه و فایل راه‌اندازی ایستگاه');
   if(!navigator.serviceWorker)throw Error('سرویس آفلاین در این مرورگر در دسترس نیست. هم‌نفس را با HTTPS در Chrome یا Edge باز کنید.');
   for(const [file,marker] of [['index.html','id="setup-files"'],['sw.js','attendance-station-shell-r'+stationBuild],['station.js','const stationBuild='+stationBuild+';']]){
    const path='/attendance-station/'+file+'?v='+stationBuild;
    try{
     const response=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(20000)});
     if(!response.ok)throw Error('HTTP '+response.status);
     if(file==='sw.js'&&(response.redirected||!/(java|ecma)script/i.test(response.headers.get('Content-Type')||'')))throw Error('سرور باید فایل جاوااسکریپت را مستقیم برگرداند.');
     if(!(await response.text()).includes(marker))throw Error('فایل نسخهٔ '+stationBuild.toLocaleString('fa-IR')+' دریافت نشد. مسئول فنی فایل‌های نصب و حافظهٔ موقت سرور را بررسی کند.');
    }catch(e){throw Error('بررسی فایل نصب ناموفق بود · '+path+' · '+(e as Error).message)}
   }
   setPreparing('به‌روزرسانی نسخهٔ قبلی ایستگاه');await updateStationShell(setPreparing);
   setPreparing('دریافت مجوز اتصال از واحد اداری');
   let payload:{ticket:string;station:Station};
   if(station){
    payload=await request(endpoint,'PATCH',{id:station.id,confirmed:station.state!=='pending',...(deviceFingerprint?{deviceFingerprint}:{})});
   }else{
    const id=draft.current||=crypto.randomUUID();
    payload=await request(endpoint,'POST',{id,name:name.trim(),location:location.trim(),mode,...(deviceFingerprint?{deviceFingerprint}:{})});
    draft.current='';
   }
   window.location.assign(stationPage+'#'+new URLSearchParams({ticket:payload.ticket,...(payload.station.deviceSetup?{device:'1'}:{})}));
  });
 }
 function installWithDevice(station?:Station){
  const fingerprint=window.prompt('اثر انگشت SHA-256 گواهی TPM دستگاه را از خروجی برنامهٔ نصب وارد کنید.');
  if(fingerprint?.trim())void install(station,fingerprint.trim());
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
 function remove(station:Pick<Station,'id'|'name'>){
  return run(async()=>{
   const connected=await browserStation(),same=connected?.id===station.id;
   if(same&&connected.pending)throw Error('ابتدا ترددهای ارسال‌نشده را از ایستگاه همگام‌سازی کنید.');
   const explanation=same?'اطلاعات نصب و الگوهای چهرهٔ این ایستگاه از همین مرورگر پاک می‌شوند.':'اگر این ایستگاه روی دستگاه دیگری است، ابتدا ترددهای آن را همگام‌سازی کنید.';
   if(!window.confirm('ایستگاه «'+station.name+'» از فهرست شرکت حذف شود؟ '+explanation+' سوابق تردد ثبت‌شده در شرکت حفظ می‌شوند.'))return;
   try{
    if(same)await removeLocalStation(station.id);
    await request(endpoint,'DELETE',{id:station.id,action:'remove',confirmed:true});
    if(same)await removeLocalStation(station.id,true);
    setNotice('ایستگاه «'+station.name+'» حذف شد.');
   }finally{await list();await checkBrowser()}
  });
 }
 const canInstall=local===null||!!local&&!local.removing&&localState==='revoked'&&!local.pending;
 return <section className="panel inside" dir="rtl">
  <header className="tools"><h2>ایستگاه‌های حضور و غیاب</h2><button className="btn" onClick={back}>بازگشت</button></header>
  {local&&<div className="notice">
   {localState==='revoked'?'اتصال قبلی این مرورگر قطع شده است.':'ایستگاه ثبت‌شده روی این مرورگر'} <strong>{local.name}</strong>
   {!!local.pending&&<p>{local.pending.toLocaleString('fa-IR')} تردد در انتظار ارسال</p>}
   {(local.removing||localRemoved)&&<button className="btn" disabled={busy} onClick={()=>void remove(local)}>تکمیل حذف از این مرورگر</button>}
   {!local.removing&&localState!=='revoked'&&<button type="button" className="btn" disabled={busy} onClick={()=>void openStation()}>باز کردن ایستگاه این مرورگر</button>}
   {localState==='active'&&<p>برای نصب ایستگاهی دیگر، از نمایهٔ مرورگر دیگری استفاده کنید.</p>}
   {localState==='revoked'&&!!local.pending&&<p>ترددهای این ایستگاه را با واحد اداری بررسی کنید تا پروندهٔ ترددها حفظ شود.</p>}
  </div>}
  <form onSubmit={e=>{e.preventDefault();void install()}}>
   <label className="field">نام ایستگاه<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="field">محل نصب<input required maxLength={100} value={location} onChange={e=>setLocation(e.target.value)}/></label>
   <label className="field">نوع تردد<select value={mode} onChange={e=>setMode(e.target.value as Mode)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <button className="btn primary" disabled={busy||!canInstall||!name.trim()||!location.trim()}>نصب و اتصال روی این سیستم</button>
   <button type="button" className="btn" disabled={busy||!canInstall||!name.trim()||!location.trim()} onClick={()=>installWithDevice()}>نصب با قفل سخت‌افزاری</button>
   <p className="subtle">پس از اتصال، گزینهٔ «نصب برنامه روی این سیستم» در صفحهٔ ایستگاه در دسترس است.</p>
  </form>
  {preparing&&<p role="status">{preparing}…</p>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{await list();await checkBrowser()})}>تازه‌سازی</button></p>}
  <h3>ایستگاه‌های شرکت</h3>
  {stations.map(station=><article className="flow-card" key={station.id}>
   <strong>{station.name}</strong>
   {station.state!=='revoked'&&<label style={{display:'inline-flex',gap:6,marginInlineStart:12,alignItems:'center'}}>
    <input type="checkbox" checked={station.faceEnrollment===true} disabled={busy} onChange={e=>{
     const enabled=e.target.checked;
     void run(async()=>{await request(endpoint,'PATCH',{action:'face_enrollment',id:station.id,enabled});await list()});
    }}/> ثبت و ویرایش چهره
   </label>}
   <p>{station.location} · {labels[station.mode]} · {station.state==='active'?'متصل':station.state==='pending'?'در انتظار اتصال':'قطع‌شده'}</p>
   {(station.deviceBound||station.deviceSetup)&&<p>{station.deviceSetup?'در انتظار تأیید سخت‌افزار':'دارای قفل سخت‌افزاری'}</p>}
   {station.eventId&&<p>نمایشگاه · {events.find(event=>event.id===station.eventId)?.name||'رویداد قبلی'}</p>}
   {station.state==='active'&&eventStation===station.id&&<form className="tools" onSubmit={e=>{e.preventDefault();void run(async()=>{
    await request(endpoint,'PATCH',{action:'event_assignment',id:station.id,eventId});
    setEventStation('');await list();setNotice('محل ثبت تردد ایستگاه به‌روزرسانی شد.');
   })}}>
    <label className="field">رویداد ایستگاه<select value={eventId} onChange={e=>setEventId(e.target.value)} disabled={busy}>
     <option value="">تردد عادی شرکت</option>
     {station.eventId&&!events.some(event=>event.id===station.eventId)&&<option value={station.eventId} disabled>رویداد قبلی</option>}
     {events.map(event=><option key={event.id} value={event.id}>{event.name}</option>)}
    </select></label>
    <button className="btn primary" disabled={busy||eventId===(station.eventId||'')}>ذخیرهٔ اختصاص ایستگاه</button>
    <button type="button" className="btn" disabled={busy} onClick={()=>setEventStation('')}>انصراف</button>
   </form>}
   <div className="tools">
    {station.state==='active'&&eventStation!==station.id&&(events.length>0||!!station.eventId)&&<button type="button" className="btn" disabled={busy} onClick={()=>{setEventStation(station.id);setEventId(station.eventId||'')}}>اختصاص به نمایشگاه</button>}
    <button className="btn" disabled={busy} onClick={()=>void remove(station)}>حذف ایستگاه</button>
    {station.state==='active'&&local?.id===station.id&&<button type="button" className="btn" disabled={busy} onClick={()=>void openStation()}>باز کردن ایستگاه</button>}
    {(!station.removed&&(station.state!=='revoked'||station.deviceBound))&&<button type="button" className="btn" disabled={busy||!(canInstall||local?.id===station.id)} onClick={()=>installWithDevice(station)}>{station.deviceBound?'جایگزینی دستگاه ایستگاه':'اتصال با قفل سخت‌افزاری'}</button>}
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
