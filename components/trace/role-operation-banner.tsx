'use client';
import {useLayoutEffect,useState} from 'react';
import type {RoleOperation} from '@/lib/permissions';

export function RoleOperationBanner({role,name,exit}:{role:RoleOperation;name:string;exit:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 // The server compares this tab's selection with its own HttpOnly session.
 // Never forward the marker to native bridges or third-party URLs.
 useLayoutEffect(()=>{
  const previous=window.fetch;
  const scoped:typeof fetch=(input,init)=>{
   const request=input instanceof Request?input:null;
   const dest=new URL(request?.url||String(input),location.href);
   if(dest.origin!==location.origin||!dest.pathname.startsWith('/api/')||
      /^(GET|HEAD|OPTIONS)$/i.test(init?.method||request?.method||'GET'))return previous.call(window,input,init);
   const headers=new Headers(init?.headers??request?.headers);
   headers.set('x-hamnafas-role-operation',role.selection);
   return previous.call(window,input,{...init,headers});
  };
  window.fetch=scoped;
  return ()=>{if(window.fetch===scoped)window.fetch=previous};
 },[role.selection]);
 return <aside dir="rtl" aria-label="عملیات واقعی مدیر" style={{background:'#fff5df',border:'1px solid #e8bc66',borderRadius:14,marginBlock:'8px 16px',padding:'12px 16px',color:'#663e0c',display:'flex',flexWrap:'wrap',alignItems:'center',gap:12}}>
  <div style={{flex:'1 1 270px'}}><strong>عملیات واقعی مدیر · {role.title}</strong>
   <div>انجام‌دهنده {name} (مدیر سامانه) · تغییرات روی اطلاعات واقعی ثبت می‌شوند.</div></div>
  <button type="button" className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{await exit()}catch{setError('خروج تأیید نشد. دوباره تلاش کنید.');setBusy(false)}}}>خروج از نقش</button>
  {error&&<span role="alert">{error}</span>}
 </aside>;
}
