'use client';

import {useEffect,useRef,useState} from 'react';
import {ChartColumn,Copy,Factory,History,KeyRound,ShieldCheck} from 'lucide-react';

export const activationTools=[
 {id:'activation-code',title:'تولید کد پنج‌رقمی',hint:'با کد ده‌رقمی نمایشگر',icon:KeyRound},
 {id:'phone-activation',title:'صدور کد فعال‌سازی',hint:'فعال‌سازی اولیه، تعویض برد و اصلاح سابقه',icon:ShieldCheck},
 {id:'activation-history',title:'سوابق فعال‌سازی',hint:'جست‌وجو با سریال، نام، کد ملی یا تلفن مشتری',icon:History},
] as const;
export const activationReports=[
 {id:'activation-report',title:'گزارش فعال‌سازی',hint:'فعال‌سازی از سایت و پروفایل کارشناسان',icon:ChartColumn},
 {id:'analytics',title:'گزارش تولید و فعال‌سازی',hint:'آمار تولید و فعال‌سازی دستگاه‌ها',icon:Factory},
] as const;
export const activationEntries=[...activationTools,...activationReports];

export function ActivationCenter({onOpen}:{onOpen:(id:string)=>void}){
 const [url,setUrl]=useState(''),[feedback,setFeedback]=useState('');
 const address=useRef<HTMLInputElement>(null);
 useEffect(()=>{setUrl(new URL('/warranty/activate',window.location.origin).href);},[]);
 async function copy(){
  try{await navigator.clipboard.writeText(url);setFeedback('لینک فرم مشتری کپی شد.');}
  catch{address.current?.focus();address.current?.select();setFeedback('آدرس انتخاب شد. از گزینهٔ کپی مرورگر استفاده کنید.');}
 }
 return <section className="panel inside" aria-label="فعال‌سازی دستگاه">
  <h2>فعال‌سازی دستگاه</h2>
  {([['ابزارها',activationTools],['گزارش‌ها',activationReports]] as const).map(([group,entries])=>
   <section key={group} aria-label={group}>
    <h3>{group}</h3>
    <div className="employee-workspace-grid">{entries.map(({id,title,hint,icon:Icon})=>
     <button type="button" className="employee-workspace-tile" key={id} onClick={()=>onOpen(id)}>
      <span className="employee-service-icon"><Icon size={20} aria-hidden="true"/></span>
      <span><strong>{title}</strong><small>{hint}</small></span>
     </button>)}</div>
   </section>)}
  <details style={{marginBlockStart:20}} onToggle={e=>{if(!e.currentTarget.open)setFeedback('');}}>
   <summary className="subtle" style={{cursor:'pointer',textDecoration:'underline'}}>لینک فرم فعال‌سازی مشتری</summary>
   <div className="tools" style={{marginBlockStart:8,flexWrap:'wrap'}}>
    <input ref={address} value={url} readOnly aria-label="آدرس فرم فعال‌سازی مشتری" dir="ltr" style={{flex:'1 1 270px',minWidth:0,maxWidth:'100%'}}/>
    <button className="btn" type="button" disabled={!url} onClick={copy}><Copy size={16}/>کپی لینک</button>
    <a className="link" href="/warranty/activate" target="_blank" rel="noopener noreferrer">باز کردن فرم</a>
    <a className="link" href="/admin/sms-test">تنظیمات پیامک گارانتی</a>
   </div>
   <span role="status">{feedback}</span>
  </details>
 </section>;
}
