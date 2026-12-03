'use client';

import {useEffect,useState} from 'react';
import {QrCode} from 'lucide-react';
import {eventApi} from './event-controls';

export function BoothAttendanceQr({eventId,account}:{eventId:string;account:string}){
 const [action,setAction]=useState<'field_start'|'field_end'>();
 const [image,setImage]=useState(''),[error,setError]=useState('');
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!action)return;
  const stop=new AbortController();
  let refresh:ReturnType<typeof setTimeout>;
  function clear(){window.clearTimeout(refresh);setImage('');}
  async function load(){
   clear();setError('');
   if(document.hidden)return;
   try{
    const qr=await eventApi<{code:string;expiresAt:number}>('',{event:eventId,mode:'attendance_qr',action},stop.signal,account);
    const {exhibitionQrImage}=await import('@/lib/exhibition-qr');
    if(stop.signal.aborted||document.hidden)return;
    setImage(exhibitionQrImage(qr.code,'page'));
    refresh=setTimeout(()=>void load(),Math.max(1000,qr.expiresAt-Date.now()-6000));
   }catch(e){if(!stop.signal.aborted)setError((e as Error).message);}
  }
  void load();
  const visibility=()=>{if(document.hidden)clear();else void load();};
  document.addEventListener('visibilitychange',visibility);
  return ()=>{stop.abort();window.clearTimeout(refresh);document.removeEventListener('visibilitychange',visibility);};
 },[eventId,account,action,attempt]);
 if(!action)return <button type="button" className="btn exhibition-home-tool" onClick={()=>setAction('field_start')}><QrCode size={18} aria-hidden="true"/> کد حضور و غیاب تیم</button>;
 return <section className="flow-card exhibition-attendance-qr">
  <h3>کد حضور و غیاب تیم</h3>
  <div className="tools">
   <button type="button" className={'btn'+(action==='field_start'?' primary':'')} aria-pressed={action==='field_start'} onClick={()=>{setImage('');setAction('field_start');if(action==='field_start')setAttempt(n=>n+1)}}>کد ورود</button>
   <button type="button" className={'btn'+(action==='field_end'?' primary':'')} aria-pressed={action==='field_end'} onClick={()=>{setImage('');setAction('field_end');if(action==='field_end')setAttempt(n=>n+1)}}>کد خروج</button>
   <button type="button" className="btn" onClick={()=>{setImage('');setAction(undefined)}}>بستن</button>
  </div>
  {error?<p role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>setAttempt(n=>n+1)}>تلاش دوباره</button></p>:
   image?<img src={image} alt={action==='field_start'?'کد ثبت ورود تیم':'کد ثبت خروج تیم'} width={220} height={220}/>:
   <p role="status">در حال دریافت کد…</p>}
 </section>;
}
