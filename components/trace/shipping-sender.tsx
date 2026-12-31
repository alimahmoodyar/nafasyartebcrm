'use client';
import {useState} from 'react';

const fields=[
 ['name','senderName','نام شرکت','نام فرستنده',200],
 ['phone','senderPhone','تلفن ثابت شرکت','تلفن فرستنده (ثابت)',50],
 ['province','senderProvince','استان','استان فرستنده',200],
 ['city','senderCity','شهر','شهر فرستنده',200],
 ['address','senderAddress','نشانی کامل شرکت','نشانی فرستنده',2000],
 ['contactName','senderContactName','نام و نام خانوادگی رابط باربری','نام رابط باربری',100],
 ['mobile','senderMobile','موبایل رابط باربری','موبایل رابط باربری',50],
] as const;
export type CompanyContact=Record<typeof fields[number][0],string>;
export function senderDefaults(contact?:Partial<CompanyContact>){
 return Object.fromEntries(fields.map(([field,key])=>[key,contact?.[field]||'']));
}

export function ContactFields({values,change,company=false,disabled=false}:{
 values:Record<string,string>;change:(key:string,value:string)=>void;company?:boolean;disabled?:boolean
}){
 return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,245px),1fr))',gap:12}}>
  {fields.map(([field,key,title,label,maxLength])=>{
   const tel=field==='phone'||field==='mobile',k=company?field:key;
   const props={maxLength,disabled,autoComplete:'off',required:company||!['contactName','mobile'].includes(field),value:values[k]||''};
   return <label className="field" key={key} style={{minWidth:0,gridColumn:field==='address'?'1/-1':undefined}}>
    {company?title:label}
    {field==='address'?<textarea {...props} rows={2} onChange={e=>change(k,e.target.value)}/>:
     <input {...props} type={tel?'tel':'text'} dir={tel?'ltr':'rtl'} onChange={e=>change(k,e.target.value)}/>}
   </label>;
  })}
 </div>;
}

export function PackingSender({draft,change,warehouse,multiple}:{draft:Record<string,string>;change:(key:string,value:string)=>void;warehouse?:string;multiple:boolean}){
 const [editing,setEditing]=useState(()=>fields.some(([,key])=>!draft[key]?.trim()));
 return <section className="flow-card" style={{gridColumn:'1/-1',minWidth:0,overflowWrap:'anywhere'}}>
  <h4>فرستنده{warehouse?' · '+warehouse:''}</h4>
  {multiple&&<p>نام انبار مبدأ هر کارتن از روی سریال‌های همان کارتن چاپ می‌شود.</p>}
  {editing?<><p>تغییر مشخصات فرستنده فقط برای همین ارسال است.</p>
   <ContactFields values={draft} change={change}/></>:
   <><p><strong>{draft.senderName}</strong> · {draft.senderProvince}، {draft.senderCity}، {draft.senderAddress}</p>
   <p>تلفن ثابت <bdi dir="ltr">{draft.senderPhone}</bdi></p>
   <p>رابط باربری · {draft.senderContactName} · <bdi dir="ltr">{draft.senderMobile}</bdi></p>
   <button type="button" className="btn" onClick={()=>setEditing(true)}>ویرایش برای همین ارسال</button></>}
 </section>;
}
