'use client';
import {useState} from 'react';
import {formatDate,latinDigits} from '@/lib/persian-date';
import {cutoverAction,cutoverOrderId,cutoverStart,deliveryProgress,type DeliveryStep} from '@/lib/sales-cutover-progress';
import {SolarDate} from './solar-date';

const n=(value:number)=>value.toLocaleString('fa-IR');
const tomorrow=(today:string)=>new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
function shipment(data:any,row:any,index:number){
 const id=row&&cutoverOrderId(row,index);
 const order=id&&data.orders?.find((x:any)=>x.id===id);
 const deliveries=id?data.deliveries?.filter((s:any)=>s.orderId===id)||[]:[];
 const count=(state:string)=>deliveries.reduce((sum:number,s:any)=>sum+(s.state===state?s.count:0),0);
 return {order,reserved:count('reserved'),delivered:count('delivered'),sent:order?.data.invoicedQuantity||0};
}
export function CutoverOverview({data,buyers,choose}:{data:any;buyers:any[];choose:(id:string)=>void}){
 const rows=(data.cutovers||[]).flatMap((row:any)=>{
  const d=row.data,buyer=buyers.find(b=>b.id===d.agentId);
  if(!buyer)return [];
  const lines=(d.orders||[]).flatMap((line:any,i:number)=>{
   const {sent,reserved,delivered}=shipment(data,row,i);
   if(d.state==='approved'&&delivered>=line.quantity)return [];
   const p=deliveryProgress(line,sent,reserved,data.cutoverFree?.[line.productId],tomorrow(data.today));
   const name=data.products.find((x:any)=>x.id===line.productId)?.name||'محصول تعیین نشده';
   return [{name,p,sent}];
  });
  if(!lines.length&&d.state==='approved')return [];
  const hours=Math.max(0,Math.floor((Date.now()-Date.parse(cutoverStart(row)))/3600000));
  const people=new Set<string>((data.tasks||[]).filter((t:any)=>t.agentId===buyer.id&&t.cutoverPhase===d.state).map((t:any)=>t.assigneeName));
  const assigned=[...people].join('، ')||({buyer:'خریدار',finance:'مالی فروش'} as Record<string,string>)[d.state]||'مسئول فروش';
  const urgent=lines.some((l:any)=>l.p.near>0);
  return [{buyer,d,assigned,hours,urgent,lines}];
 }).sort((a:any,b:any)=>Number(b.urgent)-Number(a.urgent)||b.hours-a.hours);
 if(!rows.length)return null;
 return <section><h3>پرونده‌های در انتظار اقدام</h3>
 {rows.map(({buyer,d,assigned,hours,lines,urgent}:any)=><article key={buyer.id} className="flow-card">
 <div className="sc-head"><strong>{buyer.data.name}</strong><button className="btn" type="button" onClick={()=>choose(buyer.id)}>ادامهٔ پرونده</button></div>
 <p>{assigned} · {cutoverAction[d.state]} {Number.isFinite(hours)&&d.state!=='approved'&&<>· {n(hours)} ساعت در این مرحله</>}</p>
 {urgent&&d.state!=='approved'&&<strong role="status">موعد نزدیک یا گذشته است و تأییدها کامل نشده‌اند.</strong>}
 {lines.map(({name,p,sent}:any,i:number)=><p key={i}>{name} · {n(p.remaining)} ماندهٔ ارسال
 {sent>0&&' · '+n(sent)+' ارسال شده'}
 {p.next?' · نوبت بعد '+formatDate(p.next):p.remaining?' · بدون موعد':' · پیگیری دریافت'}
 {p.shortage>0&&' · کسری موجودی برای موعد نزدیک '+n(p.shortage)}</p>)}
 </article>)}</section>;
}
type Props={locked:boolean;data:any;record:any;line:any;index:number;edit:boolean;change:(v:DeliveryStep[])=>void;
 run:(b:any)=>Promise<void>;onOrder?:(id:string)=>void;dirty:(flag:boolean)=>void};
export function CutoverPlan({locked,data,record,line,index,edit,change,run,onOrder,dirty}:Props){
 const {order,reserved,sent,delivered}=shipment(data,record,index);
 const [draft,setDraft]=useState<DeliveryStep[]|null>(null),[busy,wait]=useState(false),[error,warn]=useState('');
 const steps:DeliveryStep[]=draft||line.schedule||[];
 const approved=record?.data.state==='approved';
 const canPlan=!locked&&approved&&data.roles.staff&&!data.roles.agent&&order?.data.state==='approved'&&sent<line.quantity;
 const editable=edit||canPlan;
 const old=deliveryProgress(line,sent,reserved,undefined,data.today);
 const offset=Math.max(line.shippedBeforePlan||0,sent-(line.schedule||[]).reduce((s:number,v:DeliveryStep)=>s+v.quantity,0));
 const p=deliveryProgress({...line,schedule:steps,shippedBeforePlan:offset},sent,reserved,data.cutoverFree?.[line.productId],tomorrow(data.today));
 const invalid=p.planned>p.remaining||steps.some((s,i)=>!s.quantity||!s.day||i>0&&steps[i-1].day>=s.day);
 function update(next:DeliveryStep[]){warn('');if(edit)change(next);else {dirty(true);setDraft(next)}}
 async function save(){
  if(!canPlan||busy||invalid)return;
  wait(true);warn('');
  try{
   await run({mode:'cutover',id:crypto.randomUUID(),decision:'plan',confirmed:true,agentId:record.data.agentId,
    revision:record.revision,orderRevision:order.revision,lineIndex:index,schedule:steps});
   dirty(false);setDraft(null);
  }catch(e:any){warn(e.message)}finally{wait(false)}
 }
 return <div style={{gridColumn:'1 / -1',minWidth:0}}>
 <div className="sc-head"><strong>برنامهٔ تحویل</strong>
 {editable&&<button type="button" className="btn" disabled={busy||steps.length>=100} onClick={()=>update([...steps,{day:'',quantity:p.unplanned}])}>افزودن نوبت</button>}</div>
 <p>ماندهٔ ارسال {n(p.remaining)} · برنامه‌ریزی‌شده {n(p.planned)} · بدون موعد {n(p.unplanned)}</p>
 {approved&&<p>رزرو {n(reserved)} · ارسال {n(sent)} · تحویل {n(delivered)}</p>}
 {steps.map((s,i)=>{
  const patch=(v:Partial<DeliveryStep>)=>update(steps.map((x,j)=>i===j?{...x,...v}:x));
  return editable&&!old.steps[i]?.done?<div className="formgrid" key={i}>
  <SolarDate label={'موعد تحویل '+n(i+1)} value={s.day} onChange={day=>patch({day})}/>
  <label className="field">تعداد نوبت {n(i+1)}<input disabled={busy} inputMode="numeric" value={s.quantity||''} onChange={e=>{
   const value=latinDigits(e.target.value);if(/^\d{0,7}$/.test(value))patch({quantity:Number(value)});
  }}/></label>
  <button type="button" className="btn" disabled={busy} onClick={()=>update(steps.filter((_,j)=>i!==j))}>حذف نوبت {n(i+1)}</button>
  </div>:<p key={i}>{formatDate(s.day)} · {n(s.quantity)} دستگاه · {n(p.steps[i].done)} ارسال شده</p>
 })}
 {invalid&&<p role="alert">تاریخ‌ها را به ترتیب و تعداد هر نوبت را در محدودهٔ مانده وارد کنید.</p>}
 {p.near>0&&<p className="notice">تا فردا یا معوق · {n(p.near)} دستگاه{!approved&&' · تأییدها کامل نشده‌اند'}{p.shortage?' · کسری موجودی '+n(p.shortage):''}</p>}
 {editable&&<small>برنامهٔ تحویل، موجودی را رزرو نمی‌کند و فاکتور صادر نمی‌شود.</small>}
 {canPlan&&draft&&<div className="tools"><button type="button" className="btn primary" disabled={busy||invalid} onClick={save}>ذخیرهٔ برنامهٔ تحویل</button>
 <button type="button" className="btn" disabled={busy} onClick={()=>{setDraft(null);warn('');dirty(false)}}>انصراف</button></div>}
 {error&&<p role="alert">{error}</p>}
 {order&&onOrder&&!data.roles.agent&&data.roles.staff&&<button className="btn" type="button" disabled={locked||!!draft} onClick={()=>onOrder(order.id)}>مشاهدهٔ سفارش و رزرو</button>}
 </div>
}
