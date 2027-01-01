'use client';
import {useEffect,useState} from 'react';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {shipmentTotals,shipmentLabel,elapsed,receivedUnits} from '@/lib/shipment-progress';
import type {Indicator,ReportRow} from '@/lib/sales-insights';
import './sales-insights.css';

const titles={
 ceo:'گزارش فروش و وصول', 'finance-director':'تطبیق فروش، انبار و حسابداری',
 'sales-finance':'کنترل فاکتور و اسناد فروش',treasurer:'پیش‌بینی وصول و واریزی‌های باز'
};
type View=keyof typeof titles;
type Result={metrics:Indicator[];asOf:string;rows:ReportRow[];count:number;key:string;page:number};
const fa=(v:string|number|bigint)=>BigInt(v).toLocaleString('fa-IR');
const money=(v:string|number|bigint)=>fa(v)+' ریال';
function Navigation({page,count,go}:{page:number;count:number;go:(n:number)=>void}){
 if(count<=12)return null;
 return <footer><button type="button" disabled={page===1} onClick={()=>go(page-1)}>قبلی</button>
  <span>صفحهٔ {fa(page)} از {fa(Math.ceil(count/12))}</span>
  <button type="button" disabled={page*12>=count} onClick={()=>go(page+1)}>بعدی</button></footer>;
}
function Entries({rows}:{rows:ReportRow[]}){
 return <ul>{rows.map((r,i)=><li key={i}>
  <div><strong>{r.buyer||r.note}</strong>{r.date&&<small>{formatDate(r.date)}</small>}
  {r.amount!=null&&<b>{money(r.amount)}</b>}</div>
  {(r.order||r.invoice||r.serial||r.journal)&&<div>
   {r.order&&<span>سفارش <bdi>{r.order}</bdi></span>}{r.invoice&&<span>فاکتور <bdi>{r.invoice}</bdi></span>}
   {r.serial&&<span>سریال <bdi>{r.serial}</bdi></span>}{r.journal&&<span>سند <bdi>{r.journal}</bdi></span>}</div>}
  {r.buyer&&r.note&&<small>{r.note}</small>}
 </li>)}</ul>;
}
function LocalList({rows}:{rows:ReportRow[]}){
 const [n,set]=useState(1),page=Math.min(n,Math.ceil(rows.length/12)||1);
 return <><Entries rows={rows.slice((page-1)*12,page*12)}/><Navigation page={page} count={rows.length} go={set}/></>;
}
function BankSummary({rows}:{rows:any[]}){
 const open=rows.filter(r=>r.data.direction==='in'&&!['ignored','reversed','matched'].includes(r.assessment.status));
 const unknown=(r:any)=>!r.assessment.agentId&&!r.assessment.candidates?.length;
 return <>{['واریزی بدون خریدار مشخص','در انتظار تطبیق یا بررسی'].map((label,i)=>{
  const items=open.filter(r=>unknown(r)===(i===0));
  return <details key={label}><summary>{label} · {fa(items.length)}</summary>
   <LocalList rows={items.map(r=>({buyer:r.data.reference||'بدون شماره پیگیری',date:r.data.day,amount:r.data.amount,note:r.assessment.reason}))}/>
  </details>;
 })}</>;
}
export function ManagementReport({view,bankRows}:{view:View;bankRows?:any[]}){
 const [open,setOpen]=useState(false);
 return <details className="si-report" data-report={view} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{titles[view]}</summary>
  {open&&<ReportBody key={view} view={view} bankRows={bankRows}/>}
 </details>;
}
function ReportBody({view,bankRows}:{view:View;bankRows?:any[]}){
 const [query,setQuery]=useState({metric:'',page:1,search:''}),[data,setData]=useState<Result>(),[error,setError]=useState('');
 const [search,setSearch]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError('');
  const params=new URLSearchParams({...query,insight:view,page:String(query.page)});
  fetch('/api/sales/monitor?'+params,{cache:'no-store',signal:controller.signal}).then(async res=>{
   const payload=await res.json() as Result&{view:string;error?:string};
   if(!res.ok||payload.view!==view||!Array.isArray(payload.metrics))throw Error(payload.error||'دریافت گزارش انجام نشد.');
   if(!controller.signal.aborted)setData(payload);
  }).catch(e=>{if(!controller.signal.aborted){setError(e.message);setData(undefined)}})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[view,query]);
 return <div aria-busy={loading}>
  <header><small>{loading?'در حال خواندن گزارش…':data?(view==='treasurer'?'مانده اقساط تاریخ‌دار':'کل سوابق فروش')+' · '+formatDateTime(data.asOf):'گزارش به‌روز نشد'}</small>
  <button type="button" disabled={loading} onClick={()=>setQuery({...query})}>تازه‌سازی گزارش</button></header>
  {error&&<p role="alert">{error}</p>}
  {data&&<><div className="si-grid">
   {data.metrics.map(m=><button type="button" key={m.key} data-metric={m.key} disabled={loading} aria-pressed={m.key===query.metric}
    onClick={()=>{setSearch('');setQuery({metric:m.key===query.metric?'':m.key,page:1,search:''})}}>
    {m.title}<b>{fa(m.value)} {m.unit}</b><small>{m.hint}</small>
    {!!m.missing&&<em>جمع ناقص · {fa(m.missing)} مبلغ نامشخص</em>}</button>)}
   </div>
   {!query.metric&&<small>برای دیدن ریز گزارش، یکی از عددها را انتخاب کنید.</small>}
   {query.metric&&!loading&&data.key===query.metric&&<div className="si-detail">
    <strong>{data.metrics.find(m=>m.key===data.key)?.title} · {fa(data.count)} ردیف</strong>
    <form onSubmit={e=>{e.preventDefault();setQuery({...query,search:search.trim(),page:1})}}>
     <input aria-label="جست‌وجو در ریز گزارش" placeholder="جست‌وجو در همین بخش" maxLength={90} value={search} onChange={e=>setSearch(e.target.value)}/>
     <button type="submit">جست‌وجو</button>
    </form>
    {data.count?<Entries rows={data.rows}/>:<p>موردی پیدا نشد.</p>}
    <Navigation page={data.page} count={data.count} go={page=>setQuery({...query,page})}/>
   </div>}</>}
  {bankRows&&<BankSummary rows={bankRows}/>}
 </div>;
}

function Numbers({items}:{items:string[][]}){
 return <div className="si-grid">{items.map(([name,value])=><div key={name}>{name}<b>{value}</b></div>)}</div>;
}
export function OperationalReport({data,accounts,agents,view}:{data:any;accounts:any[];agents:any[];view:'buyer'|'sales'|'manager'}){
 const buyers=new Map(agents.map(a=>[a.id,a.data]));
 const orders=new Map<string,any>((data.orders||[]).filter((o:any)=>buyers.has(o.data.agentId)&&!['cancelled','rejected'].includes(o.data.state)).map((o:any)=>[o.id,o.data]));
 const shipments=(data.deliveries||[]).filter((s:any)=>orders.has(s.orderId)&&s.state!=='cancelled');
 const invoices=accounts.flatMap(a=>a.invoices.filter((i:any)=>!i.data.openingId));
 const payments=accounts.flatMap(a=>a.payments.filter((p:any)=>p.data.state==='cleared'&&!p.data.openingId&&p.data.method!=='opening'));
 const total=(items:any[])=>items.reduce((n,r)=>n+BigInt(r.data.amount),BigInt(0));
 const {sent,received}=shipmentTotals(shipments);
 const due=accounts.flatMap(a=>a.invoices.flatMap((i:any)=>i.installments.filter((p:any)=>p.due&&BigInt(p.remaining)>0).map((p:any)=>({
  buyer:buyers.get(a.agentId)?.name,date:p.due,invoice:i.data.reference,amount:p.remaining,days:p.days
 })))).sort((a,b)=>a.days-b.days);
 const count=(n:number)=>fa(n)+' دستگاه';
 if(view==='buyer'){
  const next=due.find(p=>p.days>=0);
  return <section className="si-report" data-report="buyer">
   <h4>خلاصه خرید و دریافت من</h4>
   <Numbers items={[['خرید فاکتورشده',money(total(invoices))],['پرداخت تأییدشده',money(total(payments))],['در مسیر',count(sent-received)],['تحویل گرفتم',count(received)]]}/>
   <small>خرید و پرداخت بدون مانده آغازین و قبل از مرجوعی</small>
   <p>سررسید گذشته {money(accounts.reduce((n,a)=>n+BigInt(a.overdue),BigInt(0)))}
    {next&&<> · سررسید بعدی {formatDate(next.date)}، {money(due.filter(p=>p.date===next.date).reduce((n,p)=>n+BigInt(p.amount),BigInt(0)))}</>}</p>
  </section>;
 }
 if(view==='manager'){
  const groups=new Map<string,{sales:bigint;paid:bigint;received:number}>();
  function group(id:string){
   const owner=buyers.get(id)?.ownerId||'';
   if(!groups.has(owner))groups.set(owner,{sales:BigInt(0),paid:BigInt(0),received:0});
   return groups.get(owner)!;
  }
  for(const i of invoices)group(i.data.agentId).sales+=BigInt(i.data.amount);
  for(const p of payments)group(p.data.agentId).paid+=BigInt(p.data.amount);
  for(const s of shipments)group(orders.get(s.orderId).agentId).received+=receivedUnits(s);
  return <section className="si-report" data-report="manager"><h4>مقایسه کارشناسان فروش</h4>
   <small>بر اساس مسئول فعلی خریدار، بدون مانده آغازین و پیش از مرجوعی</small>
   {!groups.size?<p>عملکردی برای این انتخاب ثبت نشده است.</p>:<LocalList rows={Array.from(groups,([id,g])=>({
    buyer:data.members?.find((m:any)=>m.id===id)?.name||'بدون مسئول مشخص',
    note:'فاکتور '+money(g.sales)+' · تحویل '+count(g.received)+' · وصول '+money(g.paid)
   }))}/>}
  </section>;
 }
 const pending:ReportRow[]=[],tasks:ReportRow[]=[];
 for(const [id,o] of orders){
  const lines=shipments.filter((s:any)=>s.orderId===id);
  const left=(o.lines||[]).reduce((n:number,l:any)=>n+l.quantity,0)-shipmentTotals(lines).sent;
  const row={buyer:buyers.get(o.agentId)?.name,order:o.code};
  if(left>0)pending.push({...row,note:count(left)+' مانده تا خروج'});
  const seen=new Set<string>();
  for(const s of lines){
   const t=s.transport;
   if(s.state!=='in_transit'||seen.has(t?.id||s.id)||t?.state==='delivered')continue;
   seen.add(t?.id||s.id);
   const since=elapsed(t?.carrierAt||t?.offeredAt||t?.pickedAt||s.dispatchedAt,data.progressAsOf);
   pending.push({...row,note:(shipmentLabel(s)||'در مسیر')+(since?' · '+since:'')});
  }
 }
 for(const t of data.tasks||[]){
  if(!buyers.has(t.agentId)||!t.due||(!t.late&&formatDate(t.due)!==formatDate(data.today)))continue;
  tasks.push({buyer:buyers.get(t.agentId)?.name,note:(t.late?'عقب‌افتاده · ':'امروز · ')+t.title,date:t.due});
 }
 const forecast=due.filter(p=>p.days>=0&&p.days<=7);
 return <section className="si-report" data-report="sales"><h4>پیگیری امروز</h4>
  <details><summary>کارهای امروز و عقب‌افتاده · {fa(tasks.length)}</summary><LocalList rows={tasks}/></details>
  <details><summary>مانده ارسال و محموله‌های باز · {fa(pending.length)}</summary><LocalList rows={pending}/></details>
  <details><summary>سررسید امروز تا ۷ روز آینده · {money(forecast.reduce((n,p)=>n+BigInt(p.amount),BigInt(0)))}</summary><LocalList rows={forecast}/></details>
 </section>;
}
