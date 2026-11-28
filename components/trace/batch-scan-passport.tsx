'use client';
import {useId,useState} from 'react';
import {BookOpen,Boxes,ImageOff,Warehouse} from 'lucide-react';
import type {BatchScanContext,BatchScanPassport} from '@/lib/workflow-scan-contract';
import {openWorkflowScan} from './workflow-scan-button';

const number=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});

export function BatchScanPassportView({passport,warehouseId}:{passport:BatchScanPassport;warehouseId?:string}){
 const chosen=passport.warehouses.find(w=>w.id===warehouseId);
 const [current,setCurrent]=useState(passport.warehouses[0]?.id),[photoFailed,setPhotoFailed]=useState(false);
 const warehouse=chosen||passport.warehouses.find(w=>w.id===current)||passport.warehouses[0];
 if(!warehouse)return null;
 const photo='/api/material-photos?'+new URLSearchParams({materialId:passport.materialId,id:passport.photoId});
 const amount=(value:number)=>number.format(value)+(passport.unit?' '+passport.unit:'');
 return <section className="batch-scan-passport" aria-label="شناسنامهٔ کالا">
  <div className="batch-scan-identity">
   {passport.photoId&&!photoFailed?<a href={photo} target="_blank" rel="noreferrer" className="batch-scan-photo" aria-label={'باز کردن عکس '+passport.name}>
    <img src={photo+'&thumb=1'} alt={passport.name} onError={()=>setPhotoFailed(true)}/>
   </a>:<div className="batch-scan-photo"><ImageOff size={24} aria-hidden/><span>{photoFailed?'دریافت عکس انجام نشد':'عکس ثبت نشده است'}</span></div>}
   <div>
    <span className="subtle">شناسنامهٔ کالا</span>
    <h2>{passport.name}</h2>
    {passport.specs&&<p className="subtle">{passport.specs}</p>}
    <dl className="batch-scan-facts">
     {passport.code&&<div><dt>کد کالا</dt><dd><bdi>{passport.code}</bdi></dd></div>}
     <div><dt>شمارهٔ بچ</dt><dd><bdi>{passport.batchCode}</bdi></dd></div>
     {passport.unit&&<div><dt>واحد شمارش</dt><dd>{passport.unit}</dd></div>}
    </dl>
   </div>
  </div>
  <div className="batch-scan-stock">
   <div className="tools">
    <h3><Boxes size={18} aria-hidden/> موجودی در {warehouse.name}</h3>
    {!chosen&&passport.warehouses.length>1&&<label className="tools">
     <Warehouse size={16} aria-hidden/> انبار
     <select value={warehouse.id} onChange={event=>setCurrent(event.target.value)}>
      {passport.warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
     </select>
    </label>}
   </div>
   <dl className="batch-scan-amounts">
    <div><dt>موجودی همین بچ</dt><dd>{warehouse.batchQuantity===null?'هنوز شمارش نشده':amount(warehouse.batchQuantity)}</dd></div>
    <div><dt>موجودی کل کالا در این انبار</dt><dd>{warehouse.materialQuantity===null?'نامشخص':amount(warehouse.materialQuantity)}</dd></div>
   </dl>
   {warehouse.locations.length>0?<details open>
    <summary>محل‌های نگهداری همین بچ</summary>
    <table><thead><tr><th scope="col">محل</th><th scope="col">مقدار</th></tr></thead>
     <tbody>{warehouse.locations.map(row=><tr key={row.location}>
      <td><bdi>{row.location}</bdi></td><td>{row.quantity===null?'در انتظار شمارش':amount(row.quantity)}</td>
     </tr>)}</tbody>
    </table>
   </details>:<p className="subtle">محل نگهداری این بچ در این انبار ثبت نشده است.</p>}
  </div>
 </section>;
}

export function BatchScanProcessPassport({context}:{context:BatchScanContext}){
 const [open,setOpen]=useState(false),id=useId();
 return <section className="batch-scan-process" aria-label="اطلاعات لیبل این فرایند">
  <div className="tools">
   <button className="btn" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
    <BookOpen size={18} aria-hidden/>{open?'بستن شناسنامه':'مشاهدهٔ شناسنامه و موجودی'}
   </button>
   {context.hasChoices&&<button className="btn" type="button" onClick={()=>openWorkflowScan(context.scanCode)}>فرایندهای این لیبل</button>}
  </div>
  <div id={id} hidden={!open}>{open&&<BatchScanPassportView passport={context.passport} warehouseId={context.warehouseId}/>}</div>
 </section>;
}
