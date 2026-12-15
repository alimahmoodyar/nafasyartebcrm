'use client';
import {useEffect,useState} from 'react';
import {roleProfiles} from '@/lib/role-profiles';
import {partnerKinds} from '@/lib/sales-network-contract';

type Buyer={id:string;title:string;kind:string;active:number;stage:string|null;province:string|null;city:string|null;
 linked:number;logins:number;status:string|null;needsChange:number;initialLogin:number};
type Page={rows:Buyer[];more:boolean};

function accountLabel(b:Buyer){
 if(!b.linked)return 'بدون حساب';
 if(b.linked>1)return 'چند حساب متصل';
 if(!b.logins)return 'بدون ورود با رمز';
 return b.status==='active'?'حساب فعال':'حساب غیرفعال';
}
export function SalesProfilePreview({ownerId}:{ownerId:string}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[page,setPage]=useState(1);
 const [data,setData]=useState<Page>(),[error,setError]=useState(false),[refresh,setRefresh]=useState(0);
 const [selected,select]=useState<Buyer>();
 useEffect(()=>{
  setData(undefined);setError(false);select(undefined);
  if(!open)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({view:'sales-profiles',q:search.trim(),page:String(page)});
    const response=await fetch('/api/users?'+params,{headers:{'x-assistant-account':ownerId},cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error();
    const result=await response.json() as Page;
    if(!Array.isArray(result.rows))throw Error();
    if(!controller.signal.aborted)setData(result);
   }catch{if(!controller.signal.aborted)setError(true)}
  },250);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[open,ownerId,search,page,refresh]);
 return <details className="sales-profile-check" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>وضعیت حساب و پیش‌نمایش نمایندگان فروش</summary>
  {open&&<section className="flow-card">
   {selected?<div>
    <button type="button" className="btn" onClick={()=>select(undefined)}>بازگشت به فهرست</button>
    <h3>{selected.title}</h3>
    <p>{partnerKinds[selected.kind]} · {[selected.province,selected.city].filter(Boolean).join('، ')||'شهر ثبت نشده'}</p>
    <p>{selected.active?'پرونده فعال':'پرونده غیرفعال'} · {accountLabel(selected)}</p>
    {selected.stage==='pending'&&<p>در انتظار تأیید مدیر فروش</p>}
    {selected.stage==='returned'&&<p>برگشت برای اصلاح</p>}
    {selected.linked===1&&selected.logins===1&&<p>{selected.initialLogin?'رمز اولیه هنوز تغییر نکرده است.':selected.needsChange?'تغییر رمز در ورود بعدی الزامی است.':'تغییر رمز الزامی نیست.'}</p>}
    <h4>پیش‌نمایش ابزارهای نقش نماینده فروش</h4>
    <p className="subtle">فقط نمایش چیدمان نقش است. وارد حساب نماینده نشده‌اید و عملیات اینجا اجرا نمی‌شود.</p>
    <ul className="sp-tools">{roleProfiles.find(p=>p.id==='sales-representative')?.links.filter(l=>!l.taskOnly).map(l=><li key={l.title}>{l.title}</li>)}</ul>
   </div>:<>
    <div className="tools"><label className="field">جست‌وجوی نام نمایندگی<input type="search" maxLength={80} value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}}/></label>
     <button type="button" className="btn" onClick={()=>setRefresh(r=>r+1)}>تازه‌سازی</button></div>
    {error?<p role="alert">دریافت وضعیت حساب‌ها ممکن نشد. دوباره تازه‌سازی کنید.</p>:!data?<p role="status">در حال بررسی حساب‌ها…</p>:<>
     {!data.rows.length&&<p>پرونده‌ای پیدا نشد.</p>}
     {data.rows.map(b=><div key={b.id} className="sp-row"><div><strong>{b.title}</strong><div>{partnerKinds[b.kind]} · {accountLabel(b)}{!b.active?' · پرونده غیرفعال':''}</div></div>
       <button type="button" className="btn" onClick={()=>select(b)}>پیش‌نمایش</button></div>)}
     {(page>1||data.more)&&<div className="tools"><button type="button" className="btn" disabled={page===1} onClick={()=>setPage(page-1)}>قبلی</button>صفحه {page.toLocaleString('fa-IR')}<button type="button" className="btn" disabled={!data.more} onClick={()=>setPage(page+1)}>بعدی</button></div>}
    </>}
   </>}
  </section>}
  <style>{`
   .sales-profile-check{margin:16px 0;overflow-wrap:anywhere}
   .sales-profile-check .sp-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 0;border-bottom:1px solid #dde6ec}
   .sales-profile-check .sp-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;padding:0;list-style:none}
   .sales-profile-check .sp-tools li{border:1px solid #d6e5e3;border-radius:12px;padding:14px;color:#115e59;background:#f4faf9}
   .sales-profile-check .tools{flex-wrap:wrap}.sales-profile-check .field{min-width:0;max-width:100%}
  `}</style>
 </details>
}
