'use client';
import {useEffect,useRef,useState} from 'react';

type Pickup={requestId:string;deliveryId:string;revision:number;code:string;quantity:number;unit:string;partCode:string;name:string;sentAt:string};
const endpoint='/api/after-sales/parts';
export function OfficePickup({target,onBack}:{target:string;onBack:()=>void}){
 const [row,setRow]=useState<Pickup>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [confirmed,setConfirmed]=useState(false),[done,setDone]=useState(false),[reload,setReload]=useState(0);
 const pending=useRef(false),retry=useRef<{revision:number;id:string}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  const requestId=target.slice(0,target.lastIndexOf(':')),deliveryId=target.slice(target.lastIndexOf(':')+1);
  setError('');setConfirmed(false);setRow(undefined);
  void (async()=>{
   try{
    const r=await fetch(endpoint+'?'+new URLSearchParams({desk:'pickup',requestId,deliveryId}),{cache:'no-store',signal:controller.signal});
    const result=await r.json() as {items?:Pickup[];error?:string};
    if(controller.signal.aborted)return;
    if(!r.ok)throw Error(result.error||'خواندن درخواست ممکن نشد.');
    const item=result.items?.find((x:Pickup)=>x.requestId===requestId&&x.deliveryId===deliveryId);
    if(!item)throw Error('این محموله دیگر در انتظار تحویل‌گیری نیست.');
    setRow(item);
   }catch(e){if(!controller.signal.aborted)setError((e as Error).message)}
  })();
  return ()=>controller.abort();
 },[target,reload]);
 async function collect(){
  if(!row||!confirmed||pending.current||done)return;
  pending.current=true;setBusy(true);setError('');
  if(retry.current?.revision!==row.revision)retry.current={revision:row.revision,id:crypto.randomUUID()};
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    mode:'office_collect',confirmed:true,id:retry.current.id,domain:'home',requestId:row.requestId,deliveryId:row.deliveryId,revision:row.revision
   })});
   const result=await r.json() as {saved?:boolean;error?:string};
   if(!r.ok||!result.saved)throw Error(result.error||'تحویل‌گیری ثبت نشد.');
   setDone(true);
  }catch(e){setError((e as Error).message)}
  finally{pending.current=false;setBusy(false)}
 }
 return <section className="panel" dir="rtl" aria-label="تحویل‌گیری قطعات خدمات خانگی">
  <h2>تحویل‌گیری قطعات خدمات خانگی</h2>
  {done?<p role="status">تحویل‌گیری ثبت شد. تأیید دریافت با انبار خدمات خانگی است.</p>:<>
   {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>setReload(n=>n+1)}>تازه‌سازی</button></p>}
   {row?<article className="flow-card">
    <p>از انبار مرکزی به انبار خدمات خانگی</p>
    <h3>{row.name} · <bdi>{row.partCode}</bdi></h3>
    <p>بچ <bdi>{row.code}</bdi> · {(row.quantity/1000).toLocaleString('fa-IR')} {row.unit}</p>
    <p>زمان خروج از انبار {new Date(row.sentAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</p>
    <label style={{display:'flex',gap:8}}><input type="checkbox" style={{width:'auto'}} checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>این بچ و مقدار را از انباردار تحویل گرفتم</label>
    <button className="btn primary" type="button" onClick={()=>void collect()} disabled={!confirmed||busy}>{busy?'در حال ثبت…':'ثبت تحویل‌گیری'}</button>
   </article>:!error&&<p role="status">در حال دریافت اطلاعات محموله…</p>}
  </>}
  <button className="btn" type="button" disabled={busy} onClick={onBack}>بازگشت به کارتابل</button>
 </section>;
}
