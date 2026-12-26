'use client';
import {useState,type ReactNode} from 'react';
import {ChevronLeft,ClipboardList,PackageOpen,ShoppingCart,Truck,RefreshCw} from 'lucide-react';
import {centralGroups,centralTaskGroup,type CentralQueue,type CentralGroup} from '@/lib/central-keeper-view';
import {cartableSearch,type CartableRow} from '@/lib/cartable-view';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {warehouseTarget} from '@/lib/warehouse-workspace';
import {ProcessHistory} from './process-history';
import {formatDate} from '@/lib/persian-date';

export const deskAreas={locations:'پرونده جامع کالا',operations:'دریافت و تحویل',supply:'تأمین مواد',dispatch:'سفارش و ارسال'};
const pictures=[ClipboardList,PackageOpen,ShoppingCart,Truck];
const fa=(value:number)=>value.toLocaleString('fa-IR');
export function workLink(row:CartableRow):[string,string]{
 const linked=row.source.centralWork;
 if(linked?.section&&linked.target)return [linked.section,linked.target];
 return row.kind==='position'?[row.source.section||'tasks',row.source.target||row.id]:['tasks',row.id];
}
export type DeskJob={id:string;label:string;waiting?:boolean;render:()=>ReactNode};
type Props={
 workspace?:string;
 queue?:CentralQueue;error?:string;opening:ReactNode;preview:boolean;
 pending:DeskJob[];ready:DeskJob[];show:(id:string)=>void;
 onNavigate:(section:string,target?:string)=>void;reload:()=>void;
};
type Entry={id:string;group:CentralGroup;label:string;due?:string;urgent?:boolean;content:()=>ReactNode};
export function CentralWorkQueue({workspace,queue,error,opening,preview,pending,ready,show,onNavigate,reload}:Props){
 const [category,setCategory]=useState<CentralGroup>(),[tab,setTab]=useState(0),[filter,setFilter]=useState(0),[page,setPage]=useState(0),[text,setText]=useState('');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tehran'}).format(new Date());
 const [past,setPast]=useState<{title:string;status:string;note?:string;answer?:string}>();
 const [revision,setRevision]=useState(0);
 const rows=(tab===0?queue?.rows:tab===1?queue?.waiting:[])||[];
 const jobs:Entry[]=rows.map(r=>{
  const due=r.due?.slice(0,10),urgent=['urgent','critical','high'].includes(r.source.priority||r.source.data?.priority);
  const fields=[r.context,r.subtitle,r.instructions,r.source.byName,r.source.requesterName].filter(s=>typeof s==='string'&&s);
  return {id:r.id,group:centralTaskGroup(r),label:[r.title,...fields,due].join(' '),due,urgent,
   content:()=><div className="ck-job"><div><strong>{r.title}</strong><small>{fields.join(' · ')}</small></div>
    {due&&<small className={due<today&&tab===0?'ck-overdue':''}>{tab===0&&due<today?'عقب‌افتاده · ':''}{formatDate(due)}</small>}
    {urgent&&<strong className="ck-overdue">فوری</strong>}
    <button className="btn" type="button" onClick={()=>onNavigate(...workLink(r))}>{tab?'جزئیات':'باز کردن کار'}<ChevronLeft/></button>
   </div>};
 });
 for(const job of pending)if(tab===(job.waiting?1:0))jobs.push({id:'proposal:'+job.id,content:job.render,group:'locations',label:job.label});
 if(!tab)for(const job of ready)jobs.push({id:'opening:'+job.id,content:job.render,group:'locations',label:job.label});
 const filtered=jobs.filter(j=>(!category||category===j.group)&&cartableSearch(j.label).includes(cartableSearch(text))&&
   (tab!==0||[true,j.due&&j.due<today,j.urgent,j.due===today][filter]));
 const index=Math.max(0,Math.min(page,Math.ceil(filtered.length/8)-1));
 const tabs=['اقدام با من','در انتظار دیگران','سوابق'];
 return <>
  {!tab&&<div className="ck-areas" aria-label="فیلتر کارهای انبار">{centralGroups.map((id,i)=>{
   const Icon=pictures[i];
   return <button type="button" key={id} aria-pressed={category===id} onClick={()=>{setCategory(category===id?undefined:id);setPage(0)}}>
    <span><Icon/><b>{queue?fa(jobs.filter(j=>j.group===id).length)+(queue.limited?'+':''):'—'}</b></span>
    <span>{deskAreas[id]}<ChevronLeft/></span>
   </button>})}</div>}
  {opening}
  <section className="ck-board" aria-label="کارتابل انبار">
   <div className="ck-bar"><h3>کارتابل انبار</h3>
    {category&&<button type="button" className="btn" onClick={()=>show(category)}>ورود به {deskAreas[category]}</button>}
    {!preview&&<button type="button" onClick={()=>{reload();setRevision(n=>n+1)}}><RefreshCw/>تازه‌سازی</button>}
    <button type="button" onClick={()=>onNavigate('tasks')}>همه کارها</button>
   </div>
   <div className="ck-case-tabs">{tabs.map((name,i)=><button type="button" key={name} aria-pressed={tab===i}
    onClick={()=>{setCategory(undefined);setTab(i);setPage(0);setFilter(0);setText('')}}>{name}</button>)}</div>
   {!tab&&<div className="ck-bar">
    {['همه','عقب‌افتاده','فوری','امروز'].map((name,i)=><button key={i} type="button" aria-pressed={filter===i} onClick={()=>{setPage(0);setFilter(i)}}>{name}</button>)}
    <input type="search" aria-label="جست‌وجو در کارتابل" placeholder="جست‌وجو در کارتابل…" value={text} onChange={e=>{setText(e.target.value);setPage(0)}}/>
   </div>}
   {preview?<p className="notice">پیش‌نمایش · اطلاعات کارتابل فقط برای حساب مسئول نمایش داده می‌شود.</p>:
    error?<p className="notice error" role="alert">{error}</p>:!queue?<p role="status">در حال دریافت کارتابل…</p>:
    queue.limited?<p className="notice">شمارش مربوط به موارد دریافت‌شده است. ادامه در همه کارها.</p>:null}
   {!!tab&&workspace&&!preview&&<ProcessHistory key={workspace+tab} workspace={workspace} waiting={tab===1}
    revision={revision} onOpen={row=>{
     if(row.task){
      const task=row.task as {data?:{instructions?:string;answer?:string}};
      setPast({title:row.title,status:row.status,note:task.data?.instructions,answer:task.data?.answer});
     }else if(row.section==='flow')onNavigate('warehouse',warehouseTarget('flow',row.target,['issue','lineReceipt'].includes(row.process)?'requests':'receipts'));
     else if(row.section)onNavigate(row.section,row.target);
    }}/>}
   {past&&<Dialog open onOpenChange={open=>{if(!open)setPast(undefined)}}>
    <DialogContent dir="rtl" style={{maxHeight:'85vh',overflowY:'auto',overflowWrap:'anywhere'}}>
     <DialogTitle style={{marginInline:'2.25rem'}}>{past.title}</DialogTitle><DialogDescription>{past.status}</DialogDescription>
     {past.note&&<p>{past.note}</p>}{past.answer&&<p>{past.answer}</p>}
     <button type="button" className="btn" onClick={()=>setPast(undefined)}>بستن سابقه</button>
    </DialogContent></Dialog>}
   {filtered.slice(index*8,index*8+8).map(j=><div key={j.id}>{j.content()}</div>)}
   {!tab&&!filtered.length&&queue&&!error&&<p className="ck-empty">موردی در این فهرست نیست.</p>}
   {filtered.length>8&&<div className="ck-bar"><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>قبلی</button>
    {fa(index+1)} از {fa(Math.ceil(filtered.length/8))}
    <button type="button" disabled={(index+1)*8>=filtered.length} onClick={()=>setPage(index+1)}>بعدی</button></div>}
  </section>
 </>;
}
