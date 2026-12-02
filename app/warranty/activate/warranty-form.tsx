'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {formatDate} from '@/lib/persian-date';

const deviceFields=[
 ['serial','سریال بدنه',160,'text',true,'روی برچسب بدنهٔ دستگاه'],
 ['deviceCode','کد ۱۰رقمی نمایشگر',10,'numeric',true,'کدی که نمایشگر دستگاه نشان می‌دهد'],
 ] as const;
const buyerFields=[
 ['name','نام و نام خانوادگی',100,'text',true,''],
 ['mobile','شمارهٔ همراه',20,'tel',true,'کد به همین شماره فرستاده می‌شود.'],
 ['nationalId','کد ملی',10,'numeric',true,''],
 ['referrer','نام پزشک',120,'text',false,''],
 ['postalCode','کد پستی',10,'numeric',false,''],
] as const;
type SmsStatus='pending'|'sent'|'unconfirmed';
type Result={activatedDay:string;legacyCodeOnly?:boolean;mobileLast4:string;codeStatus:SmsStatus;welcomeStatus:SmsStatus};

export function PublicWarrantyForm(){
 const submittedDetails=useRef<Record<string,FormDataEntryValue>|null>(null);
 const [result,setResult]=useState<Result|null>(null);
 const [available,setAvailable]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [check,setCheck]=useState(0);
 const pending=useRef(false);
 useEffect(()=>{
  const request=new AbortController();
  const timer=window.setTimeout(()=>{request.abort();setAvailable(false);},15000);
  void fetch('/api/public-warranty?view=readiness',{cache:'no-store',signal:request.signal})
   .then(async r=>{
    const state=r.ok?await r.json() as {ready:boolean}:null;
    if(!request.signal.aborted)setAvailable(state?.ready===true);
   })
   .catch(()=>{if(!request.signal.aborted)setAvailable(false);})
   .finally(()=>window.clearTimeout(timer));
  return ()=>{window.clearTimeout(timer);request.abort();};
 },[check]);
 async function submit(event?:FormEvent<HTMLFormElement>){
  event?.preventDefault();
  if(pending.current||!available)return;
  const details=event?Object.fromEntries(new FormData(event.currentTarget)):submittedDetails.current;
  if(!details)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const response=await fetch('/api/public-warranty',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({mode:'request',details})});
   const data=await response.json() as Result & {error?:string};
   if(!response.ok)throw Error(data.error||'درخواست انجام نشد.');
   submittedDetails.current=details;
   setResult(data);
  }catch(e){setError((e as Error).message||'ارتباط برقرار نشد. دوباره تلاش کنید.');}
  finally{pending.current=false;setBusy(false);}
 }
 function renderFields(fields:typeof deviceFields|typeof buyerFields){
  return fields.map(([key,title,length,mode,required,hint])=><label key={key} className={['name','referrer','postalCode'].includes(key)?'public-warranty-wide':undefined}>
   {title} {!required&&<small>اختیاری</small>}
   <input name={key} type={mode==='tel'?'tel':'text'} dir={mode==='text'&&key!=='serial'?'rtl':'ltr'} inputMode={mode}
    maxLength={length} required={required}/>
   {hint&&<small>{hint}</small>}
  </label>);
 }
 if(result)return <div className="public-warranty-result">
  <div role="status">
   <h2>{result.legacyCodeOnly?'درخواست فعال‌سازی ثبت شد':'گارانتی ثبت شد'}</h2>
   {!result.legacyCodeOnly&&<p>تاریخ شروع گارانتی {formatDate(result.activatedDay)}</p>}
   {result.codeStatus==='sent'?<p>ارسال کد فعال‌سازی به شمارهٔ منتهی به <bdi>{result.mobileLast4}</bdi> در پنل پیامک تأیید شد. کد پیامک‌شده را روی دستگاه وارد کنید.</p>:
    <p>{result.codeStatus==='pending'?'ارسال کد فعال‌سازی در حال پیگیری است.':'ارسال کد فعال‌سازی تأیید نشد.'} برای پیگیری ارسال به همان شماره دوباره تلاش کنید.</p>}
   {result.codeStatus==='sent'&&result.welcomeStatus==='unconfirmed'&&<p>ارسال پیامک خوش‌آمدگویی تأیید نشد.</p>}
  </div>
  {error&&<p role="alert" className="public-warranty-error">{error}</p>}
  {(result.codeStatus!=='sent'||result.welcomeStatus!=='sent')&&<div className="public-warranty-actions">
   <button type="button" disabled={busy} onClick={()=>void submit()}>{busy?'در حال بررسی…':'تلاش دوباره برای پیامک'}</button>
  </div>}
 </div>;
 return <form onSubmit={submit} autoComplete="off">
  <p className="public-warranty-intro">اطلاعات را وارد کنید. کد فعال‌سازی برای ورود روی دستگاه به شمارهٔ همراه شما پیامک می‌شود.</p>
  {available!==true&&<div className="public-warranty-actions">
   <p role="status">{available===null?'در حال بررسی امکان ارسال کد…':'ارسال کد فعلاً در دسترس نیست. اطلاعات واردشده در همین صفحه می‌ماند.'}</p>
   {available===false&&<button type="button" onClick={()=>{setAvailable(null);setCheck(value=>value+1);}}>بررسی دوبارهٔ امکان ارسال</button>}
  </div>}
  <fieldset disabled={busy}>
   <legend>اطلاعات دستگاه</legend>
   <div className="public-warranty-fields">{renderFields(deviceFields)}</div>
  </fieldset>
  <fieldset disabled={busy}>
   <legend>اطلاعات بیمار یا خریدار</legend>
   <div className="public-warranty-fields">
    {renderFields(buyerFields)}
    <label className="public-warranty-wide">آدرس <small>اختیاری</small>
     <textarea name="address" rows={2} maxLength={400}/>
    </label>
   </div>
  </fieldset>
  {error&&<p role="alert" className="public-warranty-error">{error}</p>}
  <div className="public-warranty-actions">
   <button type="submit" disabled={busy||available!==true}>{busy?'در حال انجام…':'ثبت درخواست و ارسال کد پنج‌رقمی'}</button>
  </div>
 </form>;
}
