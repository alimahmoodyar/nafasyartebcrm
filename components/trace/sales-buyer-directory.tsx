'use client';
import {useState,type ReactNode} from 'react';
import {Search} from 'lucide-react';
import {searchBuyers} from '@/lib/buyer-search';
import {partnerKinds} from '@/lib/sales-network-contract';
import {SalesIdentityCard} from './sales-identity-card';
import {NumberInput} from './number-input';
import {useWorkspaceBack} from './program-workspace';

const emptyFilters={query:'',kind:'',status:''};
export function SalesBuyerDirectory({agents,members,onBuyerChange,initialBuyerId='',deferredRegistration=false,showIdentity=false,createAction,renderDossier}:{agents:any[];members:any[];onBuyerChange?:(id:string)=>void;initialBuyerId?:string;deferredRegistration?:boolean;showIdentity?:boolean;createAction?:ReactNode;renderDossier:(buyer:any)=>ReactNode}){
 const [opened,setOpened]=useState(initialBuyerId),[query,setQuery]=useState(''),[kind,setKind]=useState(''),[status,setStatus]=useState('');
 const [filters,setFilters]=useState(emptyFilters);
 const buyer=agents.find(a=>a.id===opened),openBuyer=(id:string)=>{setOpened(id);onBuyerChange?.(id)},back=()=>openBuyer(''),backRef=useWorkspaceBack(back,!!opened,200);
 const owner=(a:any)=>members.find(m=>m.id===a.data.ownerId)?.name||'بدون کارشناس مشخص';
 const choices=agents.filter(a=>(!filters.kind||(a.data.kind||'representative')===filters.kind)&&(!filters.status||(filters.status==='active')===!!a.data.active)).map(a=>({id:a.id,name:a.data.name,detail:[a.data.contact,a.data.mobile,a.data.phone,a.data.province,a.data.city,a.directoryOnly?'':owner(a),partnerKinds[a.data.kind||'representative']].filter(Boolean).join(' ')}));
 const visible=new Set(searchBuyers(choices,filters.query).map(a=>a.id));
 const rows=agents.filter(a=>visible.has(a.id)).sort((a,b)=>a.data.name.localeCompare(b.data.name,'fa'));
 return <section className="sales-buyer-directory" ref={backRef} aria-label="خریداران و نمایندگان">
  {opened?<>
   <div className="tools"><button data-pair-open="sales-buyer-directory:aeea6f3c90d9" type="button" className="btn" onClick={back}>فهرست خریداران و نمایندگان</button>{buyer&&<span className="subtle">پروندهٔ {buyer.data.name}</span>}
    {showIdentity&&buyer&&!buyer.directoryOnly&&buyer.type!=='sales_rep_application'&&buyer.canOperate!==false&&
     <SalesIdentityCard key={buyer.id} agentId={buyer.id}/>}
   </div>
   {buyer&&!buyer.directoryOnly?renderDossier(buyer):<p role="alert">این پرونده در فهرست فعلی شما نیست؛ فهرست را تازه‌سازی کنید یا به فهرست خریداران برگردید.</p>}
  </>:<>
   <div className="sales-buyer-directory-heading"><div><h3>خریداران و نمایندگان</h3><p className="subtle">{deferredRegistration?'پیش از ثبت، نام خریدار را جست‌وجو کنید. شما به‌صورت خودکار کارشناس مسئول خریدار جدید می‌شوید. مدیر فروش می‌تواند هنگام تأیید، مسئول را تغییر دهد.':'هر شخص یک پرونده دارد؛ برای دیدن اطلاعات، تماس‌ها، پیگیری‌ها و حساب، پرونده‌اش را باز کنید.'}</p></div>{createAction}</div>
   <form data-pair-open="sales-buyer-directory:8fb62cb25315" className="sales-buyer-directory-filters" role="search" onSubmit={e=>{e.preventDefault();setFilters({query,kind,status})}}>
    <label className="field">جست‌وجوی نام، استان، شهر، تماس یا کارشناس<NumberInput fieldKey="buyerSearch" type="search" placeholder="مثلاً تهران یا نام نماینده" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <label className="field">نوع خریدار<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">همه انواع</option>{Object.entries(partnerKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label className="field">وضعیت پرونده<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">فعال و غیرفعال</option><option value="active">فعال</option><option value="inactive">غیرفعال</option></select></label>
    <div className="tools" style={{alignSelf:'end'}}><button type="submit" className="btn primary"><Search size={16} aria-hidden="true"/> جست‌وجو</button><button data-pair-open="sales-buyer-directory:e90e20c00a8d" type="button" className="btn" onClick={()=>{setQuery('');setKind('');setStatus('');setFilters(emptyFilters)}}>پاک کردن</button></div>
   </form>
   <p role="status">{rows.length.toLocaleString('fa-IR')} پرونده از {agents.length.toLocaleString('fa-IR')}</p>
   <div className="sales-buyer-directory-list">{rows.map(a=><article data-pair-row={JSON.stringify(a.id)} className="sales-buyer-directory-card" key={a.id}>
    <div className="sales-partner-heading"><h4>{a.data.name}</h4><span className="badge">{a.directoryOnly&&a.data.pending?'در حال تکمیل یا بررسی':a.type==='sales_rep_application'?({pending:'در انتظار مدیر',returned:'برگشت برای اصلاح'}[a.data.profileEnrollment?.state as 'pending'|'returned']||'پیش‌نویس'):a.data.active?'فعال':'غیرفعال'}</span></div>
    <p>{partnerKinds[a.data.kind||'representative']||'خریدار'}{a.data.province&&' · '+a.data.province}{a.data.city&&' / '+a.data.city}</p>
    {(a.data.contact||a.data.mobile||a.data.phone)&&<p>{a.data.contact} · <bdi>{a.data.mobile||a.data.phone}</bdi></p>}
    <p className="subtle">{a.directoryOnly?(a.data.assigned?'تخصیص داده شده':'بدون تخصیص'):'کارشناس: '+owner(a)}</p>
    {a.directoryOnly?<p className="subtle">{a.data.pending?'این پرونده برای حساب شما فقط در جست‌وجو دیده می‌شود.':a.data.assigned?'باز کردن پرونده برای کارشناس مسئول در دسترس است.':'برای باز کردن این پرونده، مدیر فروش باید آن را تخصیص دهد.'}</p>:<button data-pair-open="sales-buyer-directory:f735b20d0b0d" data-pair-item={JSON.stringify([a.id])} type="button" className="btn" aria-label={'باز کردن پروندهٔ '+a.data.name} onClick={()=>openBuyer(a.id)}>باز کردن پرونده</button>}
   </article>)}</div>
   {!rows.length&&<p className="empty">{agents.length?'با این جست‌وجو یا فیلتر، پرونده‌ای پیدا نشد.':'پرونده‌ای در دسترسی شما نیست.'}</p>}
  </>}
 </section>;
}
