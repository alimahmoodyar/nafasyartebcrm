'use client';
import {useEffect,useState} from 'react';

import {ContactFields,type CompanyContact} from './shipping-sender';

export function CompanySettings({demo}:{demo:boolean}){
 const [contact,setContact]=useState<Partial<CompanyContact>>({}),[revision,setRevision]=useState<number|null>(null);
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  if(demo)return;
  let current=true;
  setRevision(null);setError('');setSaved(false);
  fetch('/api/company-shipping',{cache:'no-store'}).then(async r=>{
   const d=await r.json() as CompanyContact & {revision:number;error?:string};
   if(!r.ok)throw Error(d.error);
   if(current){const {revision,...fields}=d;setContact(fields);setRevision(revision)}
  }).catch(e=>{if(current)setError(e.message||'دریافت اطلاعات انجام نشد.')});
  return ()=>{current=false};
 },[demo,reload]);
 if(demo)return <p>برای تنظیم مشخصات فرستنده وارد اطلاعات شرکت شوید.</p>;
 async function save(e:React.FormEvent){
  e.preventDefault();
  if(saving||revision===null)return;
  setSaving(true);setError('');setSaved(false);
  try{
   const r=await fetch('/api/company-shipping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),revision,...contact,confirmed:true})});
   const d=await r.json() as {error?:string};
   if(!r.ok)throw Error(d.error);
   setSaved(true);setRevision(revision+1);
  }catch(e){setError((e as Error).message||'ثبت مشخصات انجام نشد.')}
  finally{setSaving(false)}
 }
 return <section style={{maxWidth:700,margin:'0 auto'}}>
  <h2>تنظیمات شرکت</h2>
  <form className="flow-card" onSubmit={save}>
   <h3>مشخصات فرستنده و رابط باربری</h3>
   <p>این اطلاعات برای ارسال از همهٔ انبارها استفاده می‌شود. مسئول بسته‌بندی می‌تواند آن را برای یک ارسال تغییر دهد.</p>
   <ContactFields company disabled={saving||revision===null} values={contact} change={(key,value)=>{
    setContact(previous=>({...previous,[key]:value}));setSaved(false);setError('');
   }}/>
   <p className="subtle">نام انبار مبدأ روی هر برگه به‌صورت خودکار درج می‌شود.</p>
   {error&&<p role="alert">{error} <button type="button" className="btn" onClick={()=>setReload(x=>x+1)}>بازخوانی</button></p>}
   {saved&&<p role="status">مشخصات شرکت برای ارسال‌های بعدی ذخیره شد.</p>}
   <button className="btn primary" style={{marginTop:12}} disabled={saving||revision===null||saved}>{saving?'در حال ذخیره…':'تأیید و ذخیره مشخصات شرکت'}</button>
  </form>
 </section>;
}
