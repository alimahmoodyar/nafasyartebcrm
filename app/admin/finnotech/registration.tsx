'use client';
import {useEffect,useState} from 'react';

export function Registration(){
 const [site,setSite]=useState(''),[busy,setBusy]=useState(false),[ips,setIps]=useState<string[]>([]);
 const [notice,setNotice]=useState(''),[copied,setCopied]=useState('');
 useEffect(()=>{
  if(location.protocol==='https:'&&location.hostname.includes('.')&&!/^[\d.]+$/.test(location.hostname))setSite(location.origin);
 },[]);
 async function check(){
  setBusy(true);setCopied('');setNotice('');
  try{
   const res=await fetch('/api/admin/finnotech?registration=1',{method:'POST',cache:'no-store'});
   if(!res.ok)throw Error();
   const data=await res.json() as {ips:string[];checks:number};
   if(!data.ips.length)throw Error();
   const values=[...new Set([...ips,...data.ips])];
   setIps(values);
   setNotice(values.length>1?'چند IP متفاوت دیده شد. قبل از ثبت، مسیر خروجی ثابت سرور به فینوتک را بررسی کنید.':
    (data.checks===2?'هر دو سرویس همین IP را دیدند.':'فقط یک سرویس پاسخ معتبر داد.')+' ثابت بودن IP و یکسان بودن مسیر فینوتک نیاز به تأیید دارد.');
  }catch{setNotice('IP خروجی دریافت نشد. دسترسی سرور به سرویس‌های بررسی IP را بررسی کنید.');}
  finally{setBusy(false);}
 }
 function row(label:string,value:string){
  return <div key={label} style={{display:'flex',gap:8,alignItems:'end',marginBlock:10}}>
   <label className="field" style={{flex:1,minWidth:0}}>{label}<input dir="ltr" readOnly value={value} onFocus={ev=>ev.target.select()}/></label>
   <button type="button" className="btn" aria-label={'کپی '+label} onClick={async()=>{
    try{await navigator.clipboard.writeText(value);setCopied(label+' کپی شد.');}
    catch{setCopied('متن را انتخاب و دستی کپی کنید.');}
   }}>کپی</button>
  </div>;
 }
 return <section className="card">
  <h2>اطلاعات ثبت‌نام فینوتک</h2>
  {site?<>{row('آدرس وب‌سایت برنامه',site)}{row('آدرس برگشت داده',site)}</>:<p>این بخش را روی دامنه اصلی هم‌نفس با HTTPS باز کنید.</p>}
  <p>برای بررسی IP عمومی، سرور به ipify و Amazon Check IP درخواست می‌فرستد. کلید و اطلاعات فینوتک ارسال نمی‌شوند.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void check()}>{busy?'در حال بررسی…':'بررسی IP خروجی سرور'}</button>
  {ips.map((ip,index)=>row('IP خروجی مشاهده‌شده '+(index+1),ip))}
  <p role="status">{notice}</p><small role="status">{copied}</small>
 </section>;
}