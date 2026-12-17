'use client';
import {createContext,useContext,useEffect,useId,useRef,useState} from 'react';
import {BookOpen,Boxes,ImageOff,Warehouse} from 'lucide-react';
import type {BatchScanContext,BatchScanPassport} from '@/lib/workflow-scan-contract';
import {openWorkflowScan} from './workflow-scan-button';
import {WarehouseFloorMap} from './warehouse-floor-map';
import {isFloorLocation,type FloorStock} from '@/lib/warehouse-floor';

const number=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});
const ScanProcessContext=createContext<BatchScanContext|null>(null);
export const BatchScanProvider=ScanProcessContext.Provider;

export function BatchScanFormPassport({sourceId}:{sourceId?:string}){
 const context=useContext(ScanProcessContext);
 return sourceId&&context?.sourceId===sourceId
  ?<BatchScanProcessPassport key={context.passport.batchCode+':'+sourceId} context={context} insideForm/>
  :null;
}

export function BatchScanPassportView({passport,warehouseId}:{passport:BatchScanPassport;warehouseId?:string}){
 const chosen=passport.warehouses.find(w=>w.id===warehouseId);
 const [current,setCurrent]=useState(passport.warehouses[0]?.id),[photoFailed,setPhotoFailed]=useState(false);
 const [floorChoice,setFloorChoice]=useState('');
 const warehouse=chosen||passport.warehouses.find(w=>w.id===current)||passport.warehouses[0];
 if(!warehouse)return null;
 const photo=passport.labelPhoto?'/b/'+encodeURIComponent(passport.batchCode)+'?photo='+encodeURIComponent(passport.photoId):'/api/material-photos?'+new URLSearchParams({materialId:passport.materialId,id:passport.photoId});
 const amount=(value:number)=>number.format(value)+(passport.unit?' '+passport.unit:'');
 const floorPlaces=warehouse.locations.filter(row=>isFloorLocation(row.location));
 const floorStock:FloorStock[]=floorPlaces.flatMap(row=>row.quantity===null?[]:[{
  location:row.location,batch:passport.batchCode,name:passport.name,materialCode:passport.code,unit:passport.unit,quantity:row.quantity,note:row.note||''
 }]);
 return <section className="batch-scan-passport" aria-label="شناسنامهٔ کالا">
  <div className="batch-scan-identity">
   {passport.photoId&&!photoFailed?<a href={passport.labelPhoto?photo+'&full=1':photo} target="_blank" rel="noreferrer" className="batch-scan-photo" aria-label={'باز کردن عکس '+passport.name}>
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
      <td><bdi>{row.location}</bdi>{row.note&&<p className="subtle">{row.note}</p>}</td><td>{row.quantity===null?'در انتظار شمارش':amount(row.quantity)}</td>
     </tr>)}</tbody>
    </table>
   </details>:<p className="subtle">محل نگهداری این بچ در این انبار ثبت نشده است.</p>}
   {floorPlaces.length>0&&<details><summary>نمایش محل روی نقشهٔ کف</summary>
    <WarehouseFloorMap stock={floorStock} value={floorPlaces.some(row=>row.location===floorChoice)?floorChoice:floorPlaces[0].location}
     onChange={setFloorChoice} noteOf={location=>floorPlaces.find(row=>row.location===location&&row.quantity===null)?'در انتظار شمارش':undefined}/>
   </details>}
  </div>
 </section>;
}

export function BatchScanProcessPassport({context,insideForm=false}:{context:BatchScanContext;insideForm?:boolean}){
 const [open,setOpen]=useState(false),id=useId(),panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(open)panel.current?.scrollIntoView({block:'nearest'});
 },[open]);
 return <section className="batch-scan-process" aria-label="اطلاعات لیبل این فرایند">
  <div className="tools">
   <button className="btn" type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
    <BookOpen size={18} aria-hidden/>{open?'بستن شناسنامه':'مشاهدهٔ شناسنامه و موجودی'}
   </button>
   {context.hasChoices&&!insideForm&&<button className="btn" type="button" onClick={()=>openWorkflowScan(context.scanCode)}>فرایندهای این لیبل</button>}
  </div>
  <div id={id} ref={panel} hidden={!open}>{open&&<BatchScanPassportView passport={context.passport} warehouseId={context.warehouseId}/>}</div>
 </section>;
}
