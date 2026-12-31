"use client";
import {useEffect,useRef,useState} from 'react';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {normalizeStockSearch} from '@/lib/warehouse-stock';
import type {Session} from '@/lib/permissions';
import {PriorQueue} from './prior-dispatch';
import {LoanDeskToggle} from './representative-loans';
import {WarehouseStockPanel} from './warehouse-stock-panel';
import './product-exits.css';

type Exit={id:string;revision:number;stale:boolean;data:{
 warehouseId:string;warehouseName:string;state:string;product:string;serial:string;reason:string;recipient:string;
 requestedBy:string;requestedAt:string;decisionNote?:string;decisionBy?:string;decisionAt?:string;
 issuedBy?:string;issuedAt?:string;receipt?:string;cancelledBy?:string;cancelledAt?:string;
}};
type Desk={warehouses:{id:string;name:string}[];rows:Exit[]};
const endpoint='/api/warehouse/product-exits';
const status:Record<string,string>={pending:'منتظر بررسی مدیر',approved:'مجوز صادر شد',issued:'تحویل شد',rejected:'رد شد',cancelled:'لغو شد'};
const titles={requests:'خروج خاص',stock:'موجودی انبار',transit:'در مسیر',issues:'مغایرت‌ها',history:'سوابق خروج'};
type Tab=keyof typeof titles;
async function read(path:string,signal:AbortSignal){
 const response=await fetch(path,{cache:'no-store',signal});
 const result:any=await response.json();
 if(!response.ok)throw Error(result.error||'دریافت اطلاعات انجام نشد.');
 return result;
}
const matches=(search:string,...parts:unknown[])=>normalizeStockSearch(parts.join(' ')).includes(normalizeStockSearch(search));
const open=(r:Exit)=>['pending','approved'].includes(r.data.state);

export function ProductExits({user,workspace='',onSaved}:{user:Session;workspace?:string;onSaved:()=>void}){
 const admin=user.isAdmin;
 const [shown,show]=useState(false),[tab,select]=useState<Tab>('requests');
 if(user.profileReview||user.rolePreview||!admin&&!user.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'))return null;
 return <section className="product-exits">
  <button type="button" className="btn" aria-expanded={shown} onClick={()=>show(!shown)}>{admin?'کنترل خروج محصولات':'خروج خاص'} <span aria-hidden="true">{shown?'−':'+'}</span></button>
  {shown&&<div className="px-body">
   {admin&&<nav aria-label="کنترل خروج محصولات">{(Object.keys(titles) as Tab[]).map(t=>
    <button type="button" key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{titles[t]}</button>)}</nav>}
   {admin&&tab==='requests'&&<><PriorQueue onSaved={onSaved}/><LoanDeskToggle desk="audit" onSaved={onSaved}/></>}
   {tab==='stock'?<WarehouseStockPanel user={user} demo={false} onOpen={()=>{}} finishedOnly physicalOnly openingMode="hidden"/>:
    <ExitList key={tab+workspace} admin={admin} tab={tab} workspace={workspace} onSaved={onSaved}/>}
  </div>}
 </section>;
}

function ExitList({admin,workspace,tab,onSaved}:{admin:boolean;workspace:string;tab:Tab;onSaved:()=>void}){
 const [desk,setDesk]=useState<Desk>(),[shipping,setShipping]=useState<any[]>([]),[moves,setMoves]=useState<any[]>([]);
 const [nonce,refresh]=useState(0),[search,find]=useState(''),[page,setPage]=useState(0);
 const [busy,lock]=useState(false),[error,warn]=useState(''),[notice,notify]=useState('');
 const pending=useRef(false);
 const url=endpoint+(workspace?'?'+new URLSearchParams({workspace}):'');
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal;
  setDesk(undefined);warn('');setPage(0);
  const reports=tab!=='requests';
  Promise.all([
   tab==='transit'?Promise.resolve({rows:[],warehouses:[]}):read(url,signal),
   reports?read('/api/fulfillment/report?status='+(tab==='issues'?'partial':tab==='transit'?'open':'all'),signal):null,
   reports&&tab!=='issues'?read(endpoint+'?view=transfers',signal):null,
  ]).then(([requests,sales,transfers])=>{
   if(signal.aborted)return;
   setDesk(requests);setShipping(sales?.rows||[]);setMoves(transfers?.rows||[]);
  }).catch(e=>{if(!signal.aborted)warn(e.message)});
  return ()=>controller.abort();
 },[nonce,tab,url]);

 async function submit(mode:string,fields:Record<string,string>,row?:Exit){
  if(pending.current)return;
  pending.current=true;lock(true);warn('');notify('');
  try{
   const body={...fields,id:crypto.randomUUID(),mode,confirmed:true,...(row?{warehouseId:row.data.warehouseId,requestId:row.id,revision:row.revision}:{})};
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const result:any=await r.json();
   if(!r.ok||!result.saved){warn(result.error||'ثبت تأیید نشد. ابتدا فهرست را تازه کنید.');return;}
   notify(mode==='issue'?'تحویل سریال '+row?.data.serial+' ثبت شد و یک دستگاه از موجودی کم شد.':status[result.state]+' · موجودی تغییر نکرد.');
   find('');refresh(n=>n+1);onSaved();
  }catch{warn('پاسخ قطعی دریافت نشد. وضعیت درخواست را پیش از تکرار تازه کنید.');}
  finally{lock(false);pending.current=false;}
 }
 const input=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
 };
 const requests=(desk?.rows||[]).filter(r=>{
  const d=r.data;
  return (tab==='requests'?(admin?open(r):true):tab==='history'?d.state==='issued':tab==='issues'&&r.stale)
   &&matches(search,d.product,d.serial,d.recipient,d.warehouseName,d.receipt,d.reason,d.requestedBy);
 }).sort((a,b)=>Number(open(b))-Number(open(a)));
 const items=requests.map(r=>{
  const d=r.data;
  return <article key={r.id}>
   <header><strong>{d.product} · <bdi>{d.serial}</bdi></strong><span>{status[d.state]}</span></header>
   <p>{d.warehouseName} ← {d.recipient} · {d.reason}</p>
   <small>درخواست {d.requestedBy} · {formatDateTime(d.requestedAt)}</small>
   {d.decisionBy&&<small>بررسی {d.decisionBy} · {formatDateTime(d.decisionAt)} {d.decisionNote}</small>}
   {d.issuedBy&&<small>تحویل توسط {d.issuedBy} · {formatDateTime(d.issuedAt)} · رسید {d.receipt}</small>}
   {d.cancelledBy&&<small>لغو توسط {d.cancelledBy} · {formatDateTime(d.cancelledAt)}</small>}
   {r.stale&&<p role="alert">وضعیت سریال تغییر کرده است. خروج با این درخواست مجاز نیست.</p>}
   {tab==='requests'&&admin&&d.state==='pending'&&<div className="px-actions">
    {!r.stale&&<button type="button" className="btn primary" disabled={busy} onClick={()=>submit('approve',{},r)}>تأیید مجوز</button>}
    <form onSubmit={e=>submit('reject',input(e),r)}>
     <input aria-label="دلیل رد" name="note" maxLength={400} required placeholder="دلیل رد"/>
     <button className="btn" disabled={busy}>رد درخواست</button>
    </form>
   </div>}
   {!admin&&open(r)&&<div className="px-actions">
    {d.state==='approved'&&!r.stale&&<form onSubmit={e=>submit('issue',input(e),r)}>
     <label>سریال روی بدنه<input name="serial" dir="ltr" maxLength={100} required/></label>
     <label>شماره رسید تحویل<input name="receipt" maxLength={120} required/></label>
     <label><input required type="checkbox"/> تحویل به {d.recipient} انجام شد</label>
     <button className="btn primary" disabled={busy}>ثبت خروج یک دستگاه</button>
    </form>}
    <button type="button" className="btn" disabled={busy} onClick={()=>submit('cancel',{},r)}>لغو درخواست</button>
   </div>}
  </article>;
 });
 for(const s of shipping){
  if(!['in_transit','partial','closed'].includes(s.status)||tab==='transit'&&s.status==='closed'||tab==='issues'&&s.status!=='partial')continue;
  const from=s.sources.map((v:any)=>v.name).join('، ')||'مبدأ ثبت نشده';
  if(!matches(search,...s.serials,s.orderCode,s.shipmentCode,s.productName,from,s.destinationName,s.carrier,s.waybill))continue;
  const recipient=s.timeline.find((e:any)=>['اعلام دریافت مقصد','دریافت کامل مقصد'].includes(e.title))?.by;
  items.push(<article key={'sale'+s.id}>
   <header><strong>{s.productName} · {s.orderCode||s.shipmentCode}</strong><span>{s.status==='partial'?'مغایرت دریافت':s.status==='closed'?'تحویل مقصد':'منتظر دریافت مقصد'}</span></header>
   <p>{from} ← {s.destinationName} · {formatDate(s.dispatchDay)}</p>
   <p>سریال‌ها <bdi>{s.serials.join('، ')}</bdi></p>
   <small>تحویل‌گیرنده حمل {s.carrier||'ثبت نشده'} {s.waybill&&' · بارنامه '+s.waybill}</small>
   {s.receiptDay&&<small>گزارش مقصد {formatDate(s.receiptDay)} · {recipient||'نام ثبت نشده'}</small>}
   {s.status==='partial'&&<p role="alert">دریافت کامل تأیید نشده است. رسید و محموله را تطبیق دهید.</p>}
  </article>);
 }
 for(const m of moves){
  if(tab==='transit'&&m.state!=='pending'||!matches(search,m.product,m.serial,m.from,m.to,m.by,m.recipient))continue;
  items.push(<article key={'move'+m.id}>
   <header><strong>انتقال داخلی · {m.product} · <bdi>{m.serial}</bdi></strong><span>{m.state==='pending'?'در مسیر':m.state==='received'?'دریافت شد':'لغو شد'}</span></header>
   <p>{m.from} ← {m.to} · {m.by} · {formatDateTime(m.at)}</p>
   {m.received&&<small>{m.recipient} · {formatDateTime(m.received)}</small>}
  </article>);
 }
 return <>
  {tab==='issues'&&<p>دریافت ناقص مقصد و درخواست‌های خروج خاص با وضعیت تغییرکردهٔ سریال</p>}
  {tab==='requests'&&<p>{admin?'درخواست‌های باز انبار مرکزی را بررسی کنید. مجوز به‌تنهایی موجودی را تغییر نمی‌دهد.':'فقط تحویل مستقیم خارج از فروش. تا زمان تحویل، دستگاه برای فروش آزاد می‌ماند.'}</p>}
  {notice&&<p role="status" className="px-success">{notice}</p>}
  {tab==='requests'&&!admin&&desk&&<form className="px-new" onSubmit={e=>submit('request',input(e))}>
    <label>انبار<select name="warehouseId" required>{desk.warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <label>سریال دستگاه<input dir="ltr" name="serial" maxLength={100} required/></label>
    <label>تحویل‌گیرنده<input name="recipient" maxLength={120} required/></label>
    <label>علت خروج<input name="reason" maxLength={400} required/></label>
    <button disabled={busy} className="btn primary">درخواست مجوز خروج</button>
  </form>}
  <div className="px-tools">
   <input type="search" aria-label="جست‌وجوی خروج" placeholder="سریال، مقصد یا نام محصول" value={search} onChange={e=>{find(e.target.value);setPage(0)}}/>
   <button type="button" className="btn" disabled={busy} onClick={()=>refresh(n=>n+1)}>تازه‌سازی</button>
  </div>
  {error&&<p role="alert">{error}</p>}
  {!desk?!error&&<p role="status">در حال دریافت…</p>:items.length===0?<p>موردی در این فهرست پیدا نشد.</p>:<>
   {items.slice(page*12,page*12+12)}
   {items.length>12&&<div className="px-tools"><button className="btn" disabled={!page} onClick={()=>setPage(page-1)}>قبلی</button>
    {page+1} از {Math.ceil(items.length/12)}<button className="btn" disabled={(page+1)*12>=items.length} onClick={()=>setPage(page+1)}>بعدی</button></div>}
  </>}
 </>;
}
