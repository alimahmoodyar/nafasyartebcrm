'use client';
import {useEffect,useState} from 'react';
import {elapsed,shipmentSteps,shipmentLabel,shipmentTotals,type Shipment} from '@/lib/shipment-progress';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import './shipment-progress.css';

const n=(value:number)=>value.toLocaleString('fa-IR');
export function OrderCounts({rows,quantity}:{rows:Shipment[];quantity:number}){
 const {sent,received}=shipmentTotals(rows);
 return <div className="order-totals" aria-label="تعداد دستگاه‌ها">
  {([['کل سفارش',quantity],['ارسال‌شده',sent],['دریافت‌شده',received],['مانده ارسال',Math.max(0,quantity-sent)]] as const)
   .map(([label,value])=><span key={label}>{label}<strong>{n(value)}</strong></span>)}
 </div>;
}

function WaybillPhoto({url,mime}:{url:string;mime:string}){
 const [open,setOpen]=useState(false),[photo,setPhoto]=useState('');
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();let objectUrl='';
  void fetch(url,{cache:'no-store',signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const bytes=await r.arrayBuffer();
   if(controller.signal.aborted)return;
   objectUrl=URL.createObjectURL(new Blob([bytes],{type:mime}));setPhoto(objectUrl);
  }).catch(()=>{if(!controller.signal.aborted)setPhoto('error')});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[open,url,mime]);
 return <details onToggle={e=>{setPhoto('');setOpen(e.currentTarget.open)}}><summary>مشاهده عکس بارنامه</summary>
  {open&&(photo==='error'?<p role="alert">عکس باز نشد. از لینک بارنامه برای دانلود استفاده کنید.</p>:photo?
   <img src={photo} alt="تصویر بارنامه محموله" onError={()=>setPhoto('error')}/>:<p role="status">در حال دریافت عکس…</p>)}
 </details>;
}

export function ShipmentProgress({group,productName,internal,asOf}:{group:Shipment[];productName:(id:string)=>string;internal:boolean;asOf:string}){
 const t=group[0].transport!,steps=shipmentSteps(group),current=steps.findIndex(step=>!step.done);
 const {sent,received}=shipmentTotals(group);
 const ids=new Set(t.receivedDeviceIds||[]);
 const serials=group.flatMap(s=>s.devices||[]);
 const url='/api/transport/files?mission='+encodeURIComponent(t.id)+'&id='+encodeURIComponent(t.waybillFileId||'');
 const carrier=t.route==='carrier'||t.state==='carrier'||!!t.carrierAt||!!t.carrier;
 return <section className="shipment-trace" aria-label={'پیگیری محموله '+(t.code||'')}>
  <div className="shipment-title"><strong>{group.map(s=>productName(s.productId)+' × '+n(s.count)).join('، ')}</strong><bdi>{t.code}</bdi></div>
  <div className="shipment-stage" data-warning={!!(t.pickupMissing||t.awaitingWaybill||t.state==='disputed')}>
   <strong>{shipmentLabel(group[0])}</strong>
   {t.packages&&<span>{n(t.packages)} بسته</span>}
   {internal&&t.driverName&&<span>راننده · {t.driverName}</span>}
  </div>
  <ol>{steps.map((step,i)=>{
   const active=i===current;
   const end=i+1===current?asOf:steps[i+1]?.at;
   const duration=internal&&step.done&&i<steps.length-1?elapsed(step.at,end):'';
   return <li key={step.label} data-done={step.done} aria-current={active?'step':undefined}>
    <span className="shipment-dot" aria-hidden="true">{step.done?'✓':n(i+1)}</span>
    <div><strong>{step.label}</strong>
     {step.done?<small>{step.at?formatDateTime(step.at):step.day?formatDate(step.day):'زمان ثبت نشده'}</small>:<small>{active?'در انتظار':'—'}</small>}
     {step.done&&step.day&&step.at&&formatDate(step.day)!==formatDate(step.at)&&<small>تاریخ اعلامی {formatDate(step.day)}</small>}
     {duration&&<small>{i+1===current?'توقف تا آخرین بررسی':'تا مرحله بعد'} · {duration}</small>}
    </div>
   </li>;
  })}</ol>
  {t.state==='assigned'&&!!t.pickedCount&&<p>دریافت راننده · {n(t.pickedCount)} از {n(sent)} دستگاه</p>}
  {(received>0||t.state==='disputed')&&<p>دریافت خریدار · {n(received)} از {n(sent)} دستگاه{t.receiptAt&&t.state!=='delivered'?' · آخرین ثبت '+formatDateTime(t.receiptAt):''}</p>}
  {carrier&&<div className="shipment-info">
   <span>باربری · {t.carrier||'هنوز ثبت نشده'}</span>
   {t.waybill&&<span>شماره بارنامه · <bdi>{t.waybill}</bdi></span>}
   {t.tracking&&<span>کد رهگیری · <bdi>{t.tracking}</bdi></span>}
   {t.awaitingWaybill&&<span>پس از ثبت فایل بارنامه، تأیید دریافت باز می‌شود.</span>}
  </div>}
  {t.due&&<small>موعد حمل · {formatDate(t.due)}</small>}
  {!!serials.length&&<details><summary>سریال‌های محموله ({n(serials.length)})</summary>
   <div className="shipment-info">{serials.map(s=><span key={s.id}><bdi>{s.serial}</bdi>{ids.has(s.id)||t.state==='delivered'?' ✓ دریافت شد':''}</span>)}</div></details>}
  {t.waybillFileId&&t.imageMime&&['image/jpeg','image/png','image/webp'].includes(t.imageMime)&&<WaybillPhoto key={url} url={url} mime={t.imageMime}/>}
 </section>;
}
