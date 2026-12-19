'use client';
import {useState} from 'react';
import {activationRequestId,boardDigits,boardCodeError} from '@/lib/activation-input';
import {formatActivationTime} from '@/lib/phone-activation-contract';

const labels={pending:'نتیجه نامشخص یا در حال ارسال',sent:'پذیرفته‌شده در پنل',unconfirmed:'ارسال تأیید نشد'};
type Info={token:string;last4:string;unavailable:string;needsCode:boolean;status?:keyof typeof labels;
 attempts:{at:string;last4:string;actor:string;status:keyof typeof labels}[]};

export function ActivationResend({serial,accountId}:{serial:string;accountId:string}){
 const [info,setInfo]=useState<Info>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[input,setInput]=useState('');
 async function request(send:boolean){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/phone-activation'+(send?'':'?'+new URLSearchParams({view:'resend',serial})),{
    cache:'no-store',headers:{'x-assistant-account':accountId,'Content-Type':'application/json'},
    ...(send?{method:'POST',body:JSON.stringify({mode:'resend',id:activationRequestId(),confirmed:true,serial,token:info?.token,
     ...(info?.needsCode?{deviceCode:boardDigits(input)}:{})})}:{})});
   const data=await response.json().catch(()=>null) as (Info&{accountId:string;error?:string})|null;
   if(!response.ok||data?.accountId!==accountId||!Array.isArray(data.attempts))
    throw Error(data?.error||'پاسخ معتبر دریافت نشد. سابقهٔ ارسال را بررسی کنید.');
   setInfo(data);
  }catch(e){setError((e as Error).message);setInfo(undefined);}
  finally{setBusy(false);}
 }
 return <section className="panel inside">
  <button type="button" className="btn" aria-expanded={!!info} disabled={busy}
   onClick={()=>{setInput('');if(info)setInfo(undefined);else void request(false);}}>
   {info?'بستن بخش ارسال مجدد':'ارسال مجدد پیامک کد فعال‌سازی'}</button>
  {busy&&<p role="status">{info?'در حال ارسال پیامک…':'در حال بررسی سابقه…'}</p>}
  {error&&<p role="alert" className="notice error">{error}</p>}
  {info&&(info.unavailable?<p>{info.unavailable}</p>:info.status?<p role="status">{labels[info.status]}</p>:<>
   <p>کد دستگاه <bdi>{serial}</bdi> به شمارهٔ ثبت‌شده با چهار رقم پایانی <bdi>{info.last4}</bdi> ارسال می‌شود.</p>
   {info.needsCode&&<label className="field">کد قبلی در دسترس نیست. کد ۱۰رقمی نمایشگر را وارد کنید.
    <input dir="ltr" inputMode="numeric" autoComplete="off" value={input} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}
     onChange={e=>setInput(boardDigits(e.target.value))}/>
    {input&&<small>{boardCodeError(input,serial)}</small>}</label>}
   <button type="button" className="btn primary" disabled={busy||info.needsCode&&!!boardCodeError(input,serial)}
    onClick={()=>void request(true)}>تأیید و ارسال پیامک</button>
  </>)}
  {!!info?.attempts.length&&<div><strong>آخرین ارسال‌های مجدد</strong>{info.attempts.map(row=>
   <p key={row.at}>{formatActivationTime(row.at,false)} · {row.actor} · <bdi>…{row.last4}</bdi> · {labels[row.status]}</p>)}</div>}
 </section>;
}
