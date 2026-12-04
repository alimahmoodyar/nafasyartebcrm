'use client';
import {useEffect,useState} from 'react';
import {floorBays,floorLocation,floorRows,type FloorStock} from '@/lib/warehouse-floor';
import {materialIdForCode} from './material-thumbnail';
import {MaterialSelect} from './material-select';

const fa=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3});
const columns=[2,4,5,7];
type FloorWarehouse={id:string;name:string};
type FloorData={warehouses:FloorWarehouse[];stock:FloorStock[]};

function useFloorData(warehouseId:string,enabled=true,workspace=''){
 const [result,setResult]=useState<{warehouseId:string;data?:FloorData;error?:string}|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController(),params=new URLSearchParams();if(warehouseId)params.set('warehouseId',warehouseId);if(workspace)params.set('workspace',workspace);const query=params.size?'?'+params:'';
  void (async()=>{
   try{
    const response=await fetch('/api/warehouse/floor'+query,{cache:'no-store',signal:controller.signal});
    const data=await response.json() as FloorData&{error?:string};
    if(!response.ok)throw Error(data.error||'دریافت موجودی این انبار انجام نشد.');
    if(!controller.signal.aborted)setResult({warehouseId,data});
   }catch(error){
    if(!controller.signal.aborted)setResult({warehouseId,error:(error as Error).message});
   }
  })();
  return ()=>controller.abort();
 },[warehouseId,enabled,workspace]);
 return result?.warehouseId===warehouseId?result:null;
}

function quantityLabel(items:FloorStock[]){
 const units=new Map<string,number>();
 for(const item of items)units.set(item.unit,(units.get(item.unit)||0)+item.quantity);
 return [...units].map(([unit,quantity])=>[fa.format(quantity),unit].filter(Boolean).join(' ')).join(' + ');
}

export function WarehouseFloorMap({stock,value,onChange,match,noteOf,caption='نقشهٔ کف سالن ۱'}:{
 stock:FloorStock[];value:string;onChange:(location:string)=>void;match?:(entry:FloorStock)=>boolean;noteOf?:(location:string)=>string|undefined;caption?:string
}){
 const cells=new Map<string,FloorStock[]>();
 for(const entry of stock){
  const rows=cells.get(entry.location)||[];
  rows.push(entry);
  cells.set(entry.location,rows);
 }
 const selected=cells.get(value)||[];
 const cellsOnMap=Array.from({length:floorRows},(_,row)=>Array.from({length:floorBays},(_,bay)=>{
  const key=floorLocation(row+1,bay+1),label=key.slice(-2),at=cells.get(key)||[],active=match?at.filter(match):at,note=noteOf?.(key);
  return <button type="button" key={key} className="warehouse-floor-slot" style={{gridColumn:columns[row],gridRow:bay+2}}
   aria-pressed={key===value} data-stock={active.length>0||!!note} data-occupied={at.length>0}
   aria-label={`خانهٔ ${key}، ردیف ${fa.format(row+1)}، دهنهٔ ${fa.format(bay+1)}${active.length?'، '+quantityLabel(active):''}`}
   onClick={()=>onChange(key)}>
   <bdi>{label}</bdi>{(active.length>0||note)&&<small>{active.length?quantityLabel(active):note}</small>}
  </button>;
 })).flat();
 return <section className="warehouse-floor-map" aria-label={caption}>
  <h3>{caption}</h3>
  <div className="warehouse-floor-grid">
   <span className="subtle" style={{gridColumn:1,gridRow:1}}>دهنه</span>
   {columns.map((column,row)=><span key={column} className="subtle" style={{gridColumn:column,gridRow:1}}>ردیف {fa.format(row+1)}</span>)}
   {Array.from({length:floorBays},(_,bay)=><span key={bay} className="subtle" style={{gridColumn:1,gridRow:bay+2}}>{fa.format(bay+1)}</span>)}
   <div className="warehouse-floor-aisle" style={{gridColumn:3}}>راهروی راست</div>
   <div className="warehouse-floor-aisle" style={{gridColumn:6}}>راهروی چپ</div>
   {cellsOnMap}
  </div>
  <p className="subtle warehouse-floor-entry">ورودی سالن</p>
  {value&&<div className="warehouse-floor-detail">
   <strong>خانهٔ <bdi>{value}</bdi></strong>
   {selected.length>0&&<><p className="subtle">در این خانه موجودی ثبت شده است. ظرفیت آزاد را در محل بررسی کنید.</p>
    <ul>{selected.map(entry=><li key={entry.batch}><span>{entry.name} · <bdi>{entry.batch}</bdi></span> · <strong>{quantityLabel([entry])}</strong>{entry.note&&<p className="subtle">{entry.note}</p>}</li>)}</ul></>}
  </div>}
 </section>;
}

export function WarehouseFloorAddress({warehouseId,value,onChange}:{warehouseId:string;value:string;onChange:(location:string)=>void}){
 const result=useFloorData(warehouseId,!!warehouseId);
 return <div className="wide">
  {!result&&warehouseId&&<p className="subtle" role="status">در حال خواندن موجودی خانه‌ها…</p>}
  {result?.error&&<p className="subtle" role="status">{result.error}</p>}
  <WarehouseFloorMap stock={result?.data?.stock||[]} value={value} onChange={onChange}/>
 </div>;
}

export function WarehouseFloorPanel({workspace=''}:{workspace?:string}={}){
 const available=useFloorData('',true,workspace);
 const [warehouse,setWarehouse]=useState(''),[selection,setSelection]=useState(''),[item,setItem]=useState(''),[batch,setBatch]=useState('');
 const warehouses=available?.data?.warehouses||[],warehouseId=warehouse||warehouses[0]?.id||'';
 const result=useFloorData(warehouseId,!!warehouseId,workspace),stock=result?.data?.stock||[];
 const itemKey=(r:FloorStock)=>r.materialCode||r.name;
 const itemChoices=[...new Map(stock.map(r=>[itemKey(r),{id:itemKey(r),materialId:materialIdForCode(r.materialCode),code:r.materialCode,name:r.name}])).values()];
 const batchChoices=[...new Map(stock.filter(r=>!item||itemKey(r)===item).map(r=>[r.batch,{id:r.batch,materialId:materialIdForCode(r.materialCode),code:r.batch,name:r.name}])).values()];
 if(available?.error)return <p className="notice error" role="alert">{available.error}</p>;
 return <div className="inside">
  {warehouses.length>1&&<label className="field">انبار<select value={warehouseId} onChange={event=>{setWarehouse(event.target.value);setItem('');setBatch('');setSelection('')}}>
   {warehouses.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
  </select></label>}
  {result?.error?<p role="alert" className="notice error">{result.error}</p>:!available||warehouseId&&!result?<p role="status">در حال دریافت نقشه…</p>:!warehouseId?
   <p className="notice">انبار فعالی در مسئولیت این نقش نیست.</p>:<>
    <div className="formgrid">
     <MaterialSelect title="کالا" required={false} choices={itemChoices} value={item} onChange={value=>{setItem(value);setBatch('');setSelection('')}}/>
     <MaterialSelect title="شماره بچ" required={false} choices={batchChoices} value={batch} onChange={value=>{setBatch(value);setSelection('')}}/>
    </div>
    <WarehouseFloorMap stock={stock} value={selection} onChange={setSelection} match={entry=>(!item||itemKey(entry)===item)&&(!batch||entry.batch===batch)}/>
   </>}
 </div>;
}
