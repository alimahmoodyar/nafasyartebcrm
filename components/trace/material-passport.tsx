'use client';
import {useEffect,useState} from 'react';
import {MaterialAttachments} from './material-attachments';
import {MaterialName} from './material-thumbnail';
import {WarehouseStockBreakdown} from './warehouse-stock-breakdown';
import {warehouseStockBreakdown,type WarehouseStockSummary} from '@/lib/warehouse-stock';

function PassportStock({materialId,unit}:{materialId:string;unit:string}){
 const [stock,setStock]=useState<{warehouses:any[];breakdown:WarehouseStockSummary[]}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  const query=new URLSearchParams({materialId});
  void fetch('/api/warehouse/stock?'+query,{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(!response.ok)return;
   const data=await response.json() as {warehouses:any[];entries:{unit:string}[]};
   if(!controller.signal.aborted)setStock({warehouses:data.warehouses,breakdown:warehouseStockBreakdown(data.entries.filter(entry=>entry.unit===unit))});
  }).catch(()=>{});
  return ()=>controller.abort();
 },[materialId,unit]);
 if(!stock?.breakdown.length)return null;
 return <section aria-label="موجودی و محل نگهداری"><h4>موجودی و محل نگهداری</h4>
  <WarehouseStockBreakdown stocks={stock.breakdown} warehouses={stock.warehouses} unit={unit}/>
 </section>;
}

export function MaterialPassport({material}:{material:any}){
 const [open,setOpen]=useState(false);
 if(!material)return null;
 const d=material.data||material;
 return <>
  <button type="button" className="btn" onClick={()=>setOpen(true)}>مشاهده شناسنامه کالا</button>
  {open&&<div className="modal" role="dialog" aria-modal="true" aria-label="شناسنامه کالا"><section className="review-card">
   <div className="tools">
    <h3><MaterialName materialId={material.id} name={d.name}>{d.name} · <bdi>{d.code}</bdi></MaterialName></h3>
    <button type="button" className="btn" onClick={()=>setOpen(false)}>بستن شناسنامه</button>
   </div>
   <p>واحد: {d.unit}</p>
   <p>{d.specifications||d.specs||'مشخصات تکمیلی ثبت نشده است.'}</p>
   {material.id&&<PassportStock key={material.id} materialId={material.id} unit={d.unit}/>}
   <MaterialAttachments materialId={material.id} write={false}/>
  </section></div>}
 </>;
}
