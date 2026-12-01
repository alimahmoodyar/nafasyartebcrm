'use client';

import {useEffect,useRef,useState} from 'react';
import type {previewTestSalesOrders} from '@/lib/test-sales-orders';
import {formatDateTime} from '@/lib/persian-date';

type Preview=Awaited<ReturnType<typeof previewTestSalesOrders>>;
type Order=Preview['orders'][number];
type Agent={id:string;name:string;city?:string|null};
const endpoint='/api/admin/test-sales-orders';
const stateLabels:Record<string,string>={submitted:'در انتظار بررسی فروش',credit_review:'در بررسی مالی',sales_approved:'تأیید فروش',approved:'تأیید شده'};
const number=(value:number)=>value.toLocaleString('fa-IR');

export function TestSalesOrdersPanel({accountId}:{accountId:string}){
 const [query,setQuery]=useState(''),[searched,setSearched]=useState(false),[agents,setAgents]=useState<Agent[]>([]);
 const [agent,setAgent]=useState<Agent>(),[orders,setOrders]=useState<Order[]>([]),[selected,setSelected]=useState<string[]>([]);
 const [preview,setPreview]=useState<Preview>(),[confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const inFlight=useRef(false),operation=useRef('');
 const confirmation=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(preview&&!confirmation.current?.open)confirmation.current?.showModal();
 },[preview]);

 async function request<T>(query:string,body?:object):Promise<T>{
  const response=await fetch(endpoint+query,body?{
   method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},body:JSON.stringify(body),
  }:{cache:'no-store'});
  const result=await response.json() as T&{error?:string};
  if(!response.ok)throw Error(result.error||'عملیات انجام نشد.');
  return result;
 }
 async function run(action:()=>Promise<void>){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');setMessage('');
  try{await action();}
  catch(e){setError((e as Error).message);}
  finally{inFlight.current=false;setBusy(false);}
 }
 function resetSelection(){
  setSelected([]);setPreview(undefined);setConfirmed(false);operation.current='';
 }
 function search(){
  void run(async()=>{
   setAgent(undefined);setOrders([]);resetSelection();
   const result=await request<{agents:Agent[]}>('?q='+encodeURIComponent(query.trim()));
   setAgents(result.agents);setSearched(true);
  });
 }
 function open(id:string){
  void run(async()=>{
   resetSelection();
   const result=await request<{agent:Agent;orders:Order[]}>('?agent='+encodeURIComponent(id));
   setAgent(result.agent);setOrders(result.orders);
  });
 }
 function toggle(id:string,checked:boolean){
  setSelected(previous=>checked?[...previous,id]:previous.filter(order=>order!==id));
  setPreview(undefined);setConfirmed(false);setError('');
 }
 function showPreview(){
  if(!agent||!selected.length)return;
  void run(async()=>{
   setPreview(undefined);setConfirmed(false);
   const result=await request<Preview>('',{mode:'preview',agentId:agent.id,orderIds:selected});
   operation.current=crypto.randomUUID();setPreview(result);
  });
 }
 function remove(){
  if(!agent||!preview||!confirmed||!operation.current)return;
  void run(async()=>{
   const orderIds=preview.orders.map(order=>order.id);
   const result=await request<{removed:number}>('',{mode:'delete',agentId:agent.id,orderIds,token:preview.token,id:operation.current,confirmed:true});
   setOrders(previous=>previous.filter(order=>!orderIds.includes(order.id)));
   resetSelection();
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   setMessage(number(result.removed)+' سفارش آزمایشی و کارهای وابستهٔ آن پاک شد.');
  });
 }
 return <>
  <form className="flow-card" onSubmit={event=>{event.preventDefault();search();}}>
   <label className="field">نام نمایندهٔ فروش<input type="search" value={query} onChange={event=>setQuery(event.target.value)} maxLength={120} required disabled={busy}/></label>
   <button className="btn primary" type="submit" disabled={busy||!query.trim()}>جست‌وجو</button>
  </form>
  {searched&&<div className="tools" aria-label="نتیجهٔ جست‌وجوی نماینده">
   {agents.length?agents.map(item=><button type="button" className={'btn'+(item.id===agent?.id?' primary':'')} key={item.id} disabled={busy} onClick={()=>open(item.id)}>
    {item.name}{item.city?' · '+item.city:''} · <bdi>{item.id.slice(-8)}</bdi>
   </button>):
    <p>نمایندهٔ فروش با این نام پیدا نشد.</p>}
  </div>}
  {error&&!preview&&<p className="notice error" role="alert">{error}</p>}
  {message&&<p className="notice" role="status">{message}</p>}
  {agent&&<section className="flow-card" aria-label="سفارش‌های باز نماینده">
   <h2>{agent.name}</h2>
   {orders.length?orders.map(order=><article key={order.id} style={{paddingBlock:10,borderBottom:'1px solid var(--border)'}}>
    <label className="tools"><input type="checkbox" checked={selected.includes(order.id)} disabled={busy||order.invoiced} onChange={event=>toggle(order.id,event.target.checked)}/>
     <bdi>{order.code}</bdi> · {stateLabels[order.state]||order.state}
    </label>
    <p className="subtle">{formatDateTime(order.created)} · {order.channel==='portal'?'ثبت از پنل نماینده · ':''}{BigInt(order.amount).toLocaleString('fa-IR')} ریال</p>
    {order.lines.length>0&&<p>{order.lines.map(line=>line.name+' × '+number(line.quantity)).join('، ')}</p>}
    {order.reference&&<p>{order.reference}</p>}
    {order.invoiced&&<p className="subtle">این سفارش فاکتور دارد و باید از فرایند اصلاح مالی تعیین تکلیف شود.</p>}
   </article>):<p>سفارش بازی برای این نماینده وجود ندارد.</p>}
   <div className="tools" style={{marginTop:10}}>
    <button className="btn primary" type="button" disabled={busy||!selected.length} onClick={showPreview}>پیش‌نمایش پاک‌سازی</button>
    <button className="btn" type="button" disabled={busy} onClick={()=>open(agent.id)}>تازه‌سازی سفارش‌ها</button>
   </div>
  </section>}
  {preview&&<dialog ref={confirmation} className="flow-card" dir="rtl"
   aria-label="تأیید پاک‌سازی" style={{width:'min(92vw, 36rem)',maxHeight:'90vh',overflow:'auto',margin:'auto'}}
   onCancel={event=>{event.preventDefault();if(!busy){setPreview(undefined);setConfirmed(false);}}}>
   <h2>تأیید پاک‌سازی</h2>
   <p>{preview.agent.name} · {preview.orders.map(order=>order.code).join('، ')}</p>
   <ul>
    <li>{number(preview.orders.length)} سفارش</li>
    <li>{number(preview.tasks)} کار کارتابل و {number(preview.notices)} اعلان وابسته</li>
    <li>آزادسازی {number(preview.reservations)} دستگاه رزروشده و {BigInt(preview.releasedCredit).toLocaleString('fa-IR')} ریال تعهد اعتبار</li>
    {preview.alerts>0&&<li>حذف {number(preview.alerts)} هشدار تأخیر مرتبط با سفارش‌ها</li>}
    {preview.reports>0&&<li>اصلاح آمار {number(preview.reports)} گزارش فروش</li>}
   </ul>
   {error&&<p className="notice error" role="alert">{error}</p>}
   <label className="tools"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event=>setConfirmed(event.target.checked)}/>تأیید می‌کنم که سفارش‌های انتخابی آزمایشی‌اند.</label>
   <div className="tools">
    <button className="btn account-delete-btn" type="button" disabled={busy||!confirmed} onClick={remove}>حذف سفارش‌های انتخابی</button>
    <button className="btn" type="button" disabled={busy} onClick={()=>{setPreview(undefined);setConfirmed(false);}}>انصراف</button>
   </div>
  </dialog>}
 </>;
}
