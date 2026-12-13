'use client';
import {useEffect,useState} from 'react';
import type {RegistrationReport} from '@/lib/finnotech-registration';

export function Registration(){
 const [site,setSite]=useState(''),[busy,setBusy]=useState(false),[copied,setCopied]=useState('');
 const [report,setReport]=useState<RegistrationReport|null>(null);
 const [seen,setSeen]=useState<string[]>([]),[error,setError]=useState('');
 useEffect(()=>{
  if(location.protocol==='https:'&&location.hostname.includes('.')&&!/^[\d.]+$/.test(location.hostname))setSite(location.origin);
 },[]);
 async function check(){
  setBusy(true);setCopied('');setError('');setReport(null);
  try{
   const res=await fetch('/api/admin/finnotech?registration=1',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!res.ok){
    setError(res.status===401||res.status===403?'برای بررسی IP با حساب مدیر وارد شوید و از پیش‌نمایش نقش خارج شوید.':'خطا در ارتباط با هم‌نفس (HTTP '+res.status+')');
    return;
   }
   const data=await res.json() as RegistrationReport;
   if(!Array.isArray(data.results)||!Array.isArray(data.ips)||!Number.isFinite(Date.parse(data.checkedAt))){
    setError('گزارش معتبر دریافت نشد. نسخهٔ هم‌نفس را بررسی و صفحه را تازه کنید.');return;
   }
   setSeen(old=>[...new Set([...old,...data.ips])]);setReport(data);
  }catch(e){
   setError(e instanceof SyntaxError?'پاسخ هم‌نفس قابل خواندن نبود.':e instanceof Error&&e.name==='TimeoutError'?'هم‌نفس تا ۱۵ ثانیه پاسخ نداد.':'ارتباط مرورگر با هم‌نفس برقرار نشد.');
  }finally{setBusy(false);}
 }
 async function copy(label:string,value:string){
  try{await navigator.clipboard.writeText(value);setCopied(label+' کپی شد.');}
  catch{setCopied('متن را انتخاب و دستی کپی کنید.');}
 }
 function row(label:string,value:string){
  return <div key={label} style={{display:'flex',gap:8,alignItems:'end',marginBlock:10}}>
   <label className="field" style={{flex:1,minWidth:0}}>{label}<input dir="ltr" readOnly value={value} onFocus={ev=>ev.target.select()}/></label>
   <button type="button" className="btn" aria-label={'کپی '+label} onClick={()=>void copy(label,value)}>کپی</button>
  </div>;
 }
 const notice=!report?'':!report.checks?'در این بررسی هیچ IPv4 عمومی دریافت نشد. علت هر مسیر را در گزارش ببینید.':
  seen.length>1?'در بررسی‌های این صفحه چند IP متفاوت دیده شد. قبل از ثبت در فینوتک، مسیر خروجی ثابت را با مسئول سرور بررسی کنید.':
  (report.checks===1?'فقط یک سرویس پاسخ معتبر داد.':'سرویس‌های پاسخ‌دهنده یک IP مشترک دیدند.')+' ثابت بودن IP و یکسان بودن مسیر خروجی به فینوتک هنوز نیاز به تأیید دارد.';
 const time=report?new Date(report.checkedAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'';
 const lines=report?.results.map(r=>[r.provider,r.ip||r.message,r.status?'HTTP '+r.status:'',r.ms+' ms'].filter(Boolean).join(' — '))||[];
 const summary=['بررسی IP خروجی هم‌نفس',site,'زمان تهران '+time,notice,...lines].join('\n');
 return <section className="card">
  <h2>اطلاعات ثبت‌نام فینوتک</h2>
  {site?<>{row('آدرس وب‌سایت برنامه',site)}{row('آدرس برگشت داده',site)}</>:<p>این بخش را روی دامنه اصلی هم‌نفس با HTTPS باز کنید.</p>}
  <p>سرور IP خروجی را از ipify، Amazon، ident.me و icanhazip می‌پرسد. کلید و اطلاعات فینوتک ارسال نمی‌شوند.</p>
  <button type="button" className="btn" disabled={busy} onClick={()=>void check()}>{busy?'در حال بررسی چهار مسیر…':report?'بررسی دوباره IP خروجی سرور':'بررسی IP خروجی سرور'}</button>
  {error&&<p role="alert">{error}</p>}
  {report&&<>
   <p><strong>{report.checks.toLocaleString('fa-IR')} از {report.results.length.toLocaleString('fa-IR')} مسیر پاسخ معتبر دادند</strong><br/><small>زمان تهران {time}</small></p>
   <p role="status" style={{color:seen.length>1||report.checks<2?'#92400e':'#116145'}}>{notice}</p>
   {report.ips.map((ip,index)=>row('IP خروجی مشاهده‌شده '+(index+1),ip))}
   <ul style={{listStyle:'none',padding:0}}>
    {report.results.map(r=><li key={r.provider} style={{borderBlockStart:'1px solid #dfe6ee',paddingBlock:10,display:'flex',flexWrap:'wrap',gap:8,justifyContent:'space-between'}}>
     <strong dir="ltr">{r.provider}</strong>
     <span style={{color:r.ip?'#116145':'#9a3412'}}>{r.ip?<bdi dir="ltr">{r.ip}</bdi>:r.message}</span>
     <small dir="ltr">{r.status?'HTTP '+r.status+' · ':''}{r.ms} ms</small>
    </li>)}
   </ul>
   <button type="button" className="btn" onClick={()=>void copy('گزارش',summary)}>کپی گزارش بررسی</button>
   <details><summary>متن گزارش برای پشتیبانی</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{summary}</pre></details>
  </>}
  <small role="status">{copied}</small>
 </section>;
}
