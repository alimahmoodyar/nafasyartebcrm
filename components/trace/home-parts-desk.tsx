'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ImageOff,Minus,Plus,Search,Trash2} from 'lucide-react';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {partQuantity,partLineTotal,stepPartQuantity} from '@/lib/service-parts-cart';
import type {OfficeRepairPart} from '@/lib/office-repair-parts';
import './home-parts-desk.css';

type Agent={id:string;name:string;city:string};
type Item={code:string;accountingCode?:string|null;photoId?:string;name:string;unit:string;revision:number;available:number;central:number|null;pending:number;priceRial?:string;tariffId?:string;tariffRevision?:number};
type Transfer={id:string;revision:number;at:string;lines:OfficeRepairPart[];deliveries:{awaitingLogistics?:boolean;id:string;partCode:string;code:string;quantity:number}[]};
type Page={items?:Item[];agents?:Agent[];requests?:Transfer[];more:boolean};
type Line={item:Item;quantity:string};
const count=(n:number|null)=>n===null?'نامشخص':(n/1000).toLocaleString('fa-IR');
const money=(n:string|bigint)=>BigInt(n).toLocaleString('fa-IR')+' ریال';
const digits=(s:string)=>s.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632))).replace('٫','.');
const endpoint='/api/after-sales/parts';

function PartPhoto({item,agent}:{item:Item;agent:Agent|null}){
 const [failed,setFailed]=useState(false);
 if(!item.photoId||failed)return <span className="desk-thumb" aria-label="تصویر موجود نیست"><ImageOff size={20}/></span>;
 const params=new URLSearchParams({desk:agent?'agency':'office',part:item.code,photo:item.photoId,...(agent?{agent:agent.id}:{})});
 return <img className="desk-thumb" src={endpoint+'?'+params} alt={item.name} loading="lazy" onError={()=>setFailed(true)}/>;
}

export function HomePartsDesk({onBack,agency}:{onBack:()=>void;agency?:Agent}){
 const [destination,setDestination]=useState<'office'|'agency'>(agency?'agency':'office'),[agent,setAgent]=useState<Agent|null>(agency||null);
 const [requests,setRequests]=useState(false),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[offset,setOffset]=useState(0);
 const [data,setData]=useState<Page|null>(null),[reload,setReload]=useState(0),[cart,setCart]=useState<Line[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const pending=useRef(false),retry=useRef<{signature:string;id:string}|null>(null);
 const office=destination==='office',view=requests?'requests':office?'office':agent?'agency':'agents';
 const size=requests?10:view==='agents'?20:12;
 useEffect(()=>{
  const controller=new AbortController();
  const params=new URLSearchParams({desk:view,offset:String(offset),q:query,...(agent?{agent:agent.id}:{})});
  setData(null);setError('');
  void fetch(endpoint+'?'+params,{signal:controller.signal,cache:'no-store'}).then(async response=>{
   const page=await response.json() as Page&{error?:string};
   if(!response.ok)throw Error(page.error||'دریافت اطلاعات انجام نشد.');
   if(!controller.signal.aborted)setData(page);
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[offset,query,view,agent,reload]);
 function reset(){
  setQuery('');setSearch('');setOffset(0);setError('');setMessage('');setData(null);setReload(n=>n+1);
 }
 function leave(){
  if(busy||cart.length&&!window.confirm('با خروج، اقلام انتخابی حذف می‌شوند. ادامه می‌دهید؟'))return false;
  setCart([]);retry.current=null;reset();return true;
 }
 function change(item:Item,quantity:string){
  setMessage('');setError('');
  setCart(old=>{
   const rest=old.filter(l=>l.item.code!==item.code);
   if(!quantity||quantity==='0')return rest;
   return [...rest,{item,quantity}];
  });
 }
 async function submit(action:Record<string,unknown>,success:string){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setMessage('');
  const signature=JSON.stringify(action);
  if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};
  try{
   const r=await dailyFormFetch(action.mode==='order'?'/api/after-sales':endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:retry.current.id,domain:'home',confirmed:true,...action})});
   const result=await r.json() as {error?:string};
   if(!r.ok)throw Error(result.error||'ثبت انجام نشد.');
   retry.current=null;if(action.mode!=='office_receive')setCart([]);reset();setMessage(success);
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
  }catch(e){setError((e as Error).message);}
  finally{pending.current=false;setBusy(false);}
 }
 function order(){
  if(office)void submit({mode:'office_supply',lines:cart.map(({item,quantity})=>({partCode:item.code,revision:item.revision,quantity}))},'درخواست در سفارش‌های باز انبار مرکزی ثبت شد.');
  else if(agent)void submit({mode:'order',agentId:agent.id,lines:cart.map(({item,quantity})=>({tariffId:item.tariffId,expectedTariffRevision:item.tariffRevision,quantity})),notes:'سفارش از فهرست قطعات مجاز'},'سفارش و فاکتور برای '+agent.name+' ثبت شد.');
 }
 const valid=cart.length<=30&&cart.every(({quantity})=>partQuantity(quantity));
 const total=cart.reduce((sum,l)=>sum+BigInt(partLineTotal(l.item.priceRial,l.quantity)||0),BigInt(0));
 return <section className="panel home-parts-desk" dir="rtl" aria-label="درخواست و سفارش قطعه">
  <header className="tools"><button className="btn" disabled={busy} onClick={()=>{if(leave())onBack()}}><ArrowRight size={17}/>بازگشت</button><h2>درخواست و سفارش قطعه</h2></header>
  {!agency&&<div className="tools" aria-label="مقصد قطعات">{(['office','agency'] as const).map(d=><button key={d} disabled={busy} className={'btn'+(destination===d?' primary':'')} aria-pressed={destination===d}
   onClick={()=>{if(d!==destination&&leave()){setDestination(d);setAgent(null);setRequests(false)}}}>{d==='office'?'انبار خدمات خودم':'نمایندگی خدمات'}</button>)}</div>}
  {office?<div className="desk-line"><span className="subtle">تأمین داخلی از انبار مرکزی، بدون صدور فاکتور</span>
   <button className="btn" disabled={busy} onClick={()=>{reset();setRequests(v=>!v)}}>{requests?'بازگشت به درخواست قطعه':'پیگیری و تأیید دریافت'}</button></div>:
   agent&&<div className="desk-line"><strong>{[agent.name,agent.city].filter(Boolean).join(' · ')}</strong>{!agency&&<button className="btn" disabled={busy} onClick={()=>{if(leave())setAgent(null)}}>تغییر نمایندگی</button>}</div>}
  {message&&<p role="status" className="notice">{message}</p>}
  {error&&<p className="notice error" role="alert">{error} <button className="btn" disabled={busy} onClick={()=>setReload(n=>n+1)}>تازه‌سازی</button></p>}
  {!requests&&<form role="search" className="tools" onSubmit={e=>{e.preventDefault();setOffset(0);setQuery(search.trim());setReload(n=>n+1)}}>
   <label className="field">{view==='agents'?'نام نمایندگی':'نام قطعه یا کد حسابداری'}<input type="search" value={search} maxLength={100} onChange={e=>{setSearch(e.target.value);if(!e.target.value){setQuery('');setOffset(0)}}}/></label>
   <button className="btn" disabled={busy}><Search size={16}/>جست‌وجو</button></form>}
  {!data&&!error&&<p role="status">در حال دریافت…</p>}
  {data?.agents&&<div className="employee-workspace-grid">{data.agents.map(a=><button className="employee-workspace-tile" key={a.id} onClick={()=>{reset();setAgent(a)}}><strong>{a.name}</strong><small>{a.city}</small></button>)}
   {!data.agents.length&&<p>نمایندگی فعالی با این مشخصات پیدا نشد.</p>}</div>}
  {data?.requests&&<>
   {!data.requests.length&&<p className="empty">درخواست باز یا تحویل تأییدنشده ندارید.</p>}
   {data.requests.map(p=><article className="flow-card" key={p.id}>
    <h3>درخواست {new Date(p.at).toLocaleDateString('fa-IR')} · <bdi>{p.id.split(':').pop()?.slice(0,8)}</bdi></h3>
    {p.lines.map(l=><p key={l.partCode}>{l.name} · دریافت {count(l.received||0)} از {count(l.quantity)} {l.unit} · در انتظار ارسال {count(l.quantity-l.delivered)}</p>)}
    {p.deliveries.map(d=>{
     const part=p.lines.find(l=>l.partCode===d.partCode);
     const label=part?.name+' · '+count(d.quantity)+' '+part?.unit+' · بچ '+d.code;
     if(d.awaitingLogistics)return <div key={d.id} className="desk-line"><strong>{label}</strong><span>منتظر تحویل‌گیری تدارکات</span></div>
     return <div key={d.id} className="desk-line"><strong>{label}</strong>
      <button className="btn primary" disabled={busy} onClick={()=>{if(window.confirm('دریافت فیزیکی این محموله را تأیید می‌کنید؟\n'+label))
       void submit({mode:'office_receive',requestId:p.id,revision:p.revision,deliveryId:d.id},'دریافت ثبت و موجودی انبار خدمات به‌روز شد.')}}>تأیید دریافت</button></div>;
    })}
   </article>)}
  </>}
  {data?.items&&<>
   {!data.items.length&&<p className="empty">{query?'قطعه‌ای با این مشخصات پیدا نشد.':'قطعه‌ای در فهرست مصوب این مقصد پیدا نشد.'}</p>}
   {data.items.map(item=>{
    const value=cart.find(l=>l.item.code===item.code)?.quantity||'';
    const blocked=busy||(office?item.central===null:!item.tariffId);
    return <article className="desk-item" key={item.code}>
     <button type="button" className="desk-pick" disabled={blocked} aria-label={'انتخاب '+item.name} onClick={e=>{
      const input=e.currentTarget.closest('article')?.querySelector('input');
      input?.focus();input?.select();
     }}>
      <PartPhoto item={item} agent={agent}/>
      <span><strong>{item.name}</strong>
      {item.accountingCode&&<small>کد حسابداری <bdi>{item.accountingCode}</bdi></small>}
      <small>کد قطعه <bdi>{item.code}</bdi> · {item.unit}</small>
      {!office&&<small>{item.priceRial?money(item.priceRial):'بدون قیمت مصوب'}</small>}
      {office&&item.central===null&&<small>انبار مرکزی فعال پیدا نشد.</small>}</span>
     </button>
     <dl>{([['موجودی آزاد مقصد',item.available],['آزاد انبار مرکزی',item.central],['در انتظار دریافت',item.pending]] as const).map(([label,n])=><div key={label}><dt>{label}</dt><dd>{count(n)}</dd></div>)}</dl>
     <div className="desk-step" dir="ltr">
      <button type="button" className="btn" aria-label={'کاهش '+item.name} disabled={blocked||!value} onClick={()=>change(item,stepPartQuantity(value,-1))}><Minus size={16}/></button>
      <input inputMode="decimal" aria-label={'تعداد '+item.name} placeholder="۰" value={value} disabled={blocked} onChange={e=>change(item,digits(e.target.value))}/>
      <button type="button" className="btn" aria-label={'افزایش '+item.name} disabled={blocked} onClick={()=>change(item,stepPartQuantity(value,1))}><Plus size={16}/></button>
     </div>
    </article>;
   })}
  </>}
  {data&&(offset>0||data.more)&&<div className="tools">
   <button className="btn" disabled={!offset||busy} onClick={()=>setOffset(offset-size)}>قبلی</button>
   <span>صفحه {(offset/size+1).toLocaleString('fa-IR')}</span>
   <button className="btn" disabled={!data.more||busy} onClick={()=>setOffset(offset+size)}>بعدی</button>
  </div>}
  {!requests&&!!cart.length&&<section className="flow-card">
   <h3>{office?'درخواست انبار خدمات':'سفارش '+agent?.name}</h3>
   {cart.map(({item,quantity})=><div className="desk-line" key={item.code}><span>{item.name} · <bdi>{quantity}</bdi> {item.unit}</span>
    <button className="btn" disabled={busy} aria-label={'حذف '+item.name} onClick={()=>change(item,'')}><Trash2 size={16}/></button></div>)}
   {!valid&&<p role="alert">حداکثر ۳۰ قلم با مقدار مثبت و تا سه رقم اعشار مجاز است.</p>}
   {!office&&<p>مبلغ {money(total)} پس از کنترل اعتبار به حساب نمایندگی منظور می‌شود.</p>}
   <button className="btn primary" disabled={!valid||busy||!data} onClick={order}>{busy?'در حال ثبت…':office?'ارسال درخواست به انبار مرکزی':'ثبت سفارش و صدور فاکتور'}</button>
  </section>}
 </section>;
}
