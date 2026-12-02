'use client';

import {useId} from 'react';
import {formatDate,localDay} from '@/lib/persian-date';
import {hospitalModelKey} from '@/lib/hospital-service-model';
import {NumberInput} from './number-input';
import {SolarDate} from './solar-date';

const n=(x:number|undefined)=>typeof x==='number'?x.toLocaleString('fa-IR'):'—';
export function initialRegistryEquipment(row?:any){
 const data=row?.data;
 return {name:data?.name||'',serial:data?.serial||'',serialLocked:!!(data?.deviceId||data?.productId),
  compressor:data?.registryCompressor??data?.equipment?.compressorModel??data?.components?.find((c:any)=>c.kind==='compressor')?.model??'',
  filters:(data?.lineFilters||[]).map((filter:any)=>({...filter,hours:filter.hours??''})),
  initialReading:{day:localDay(),hours:'',startsMonitoring:false}};
}
export function RegistryEquipmentFields({draft,change,centers,catalog,definitions}:{draft:any;change:(k:string,v:any)=>void;centers:any[];catalog:any;definitions:any[]}){
 const modelList=useId(),kits=(catalog?.kits||[]).filter((kit:any)=>kit.data.active);
 const models=[...new Set<string>(kits.map((kit:any)=>kit.data.componentModel))];
 const plans=kits.filter((kit:any)=>kit.data.modelKey===hospitalModelKey(draft.compressor));
 function updateFilter(index:number,patch:any){
  change('filters',draft.filters.map((row:any,i:number)=>i===index?{...row,...patch}:row));
 }
 return <>
  <div className="formgrid wide">
   {!draft.assetId&&<label className="field">مرکز درمانی<select required value={draft.centerId} onChange={e=>change('centerId',e.target.value)}>
    <option value="">انتخاب مرکز</option>{centers.filter(row=>row.data.active).map(row=><option key={row.id} value={row.id}>{row.data.name}</option>)}
   </select></label>}
   <label className="field">نام دستگاه<input required maxLength={200} value={draft.name} onChange={e=>change('name',e.target.value)}/></label>
   <label className="field">سریال یا پلاک (اختیاری)<input maxLength={160} readOnly={!!draft.serialLocked} value={draft.serial} onChange={e=>change('serial',e.target.value)}/></label>
   <label className="field">مدل کمپرسور (اختیاری)<input list={modelList} maxLength={200} value={draft.compressor} onChange={e=>change('compressor',e.target.value)}/>
    <datalist id={modelList}>{models.map(model=><option key={model} value={model}/>)}</datalist></label>
  </div>
  {plans.map((kit:any)=><p key={kit.id} className="wide subtle">سرویس {n(kit.data.intervalHours)} ساعته · {kit.data.lines.map((line:any)=>(line.technicalCode?line.technicalCode+' / ':'')+line.partCode+' × '+n(line.quantity)).join('، ')}</p>)}
  {draft.compressor&&!plans.length&&<p className="wide subtle">برای این مدل هنوز فهرست سرویس تعریف نشده است.</p>}
  {!draft.assetId&&<fieldset className="formgrid wide"><legend>قرائت اولیهٔ کنتور (اختیاری)</legend>
   <SolarDate required={false} label="تاریخ قرائت" value={draft.initialReading.day} onChange={day=>change('initialReading',{...draft.initialReading,day})}/>
   <label className="field">ساعت کارکرد کمپرسور<NumberInput type="number" min={0} step={1} fieldKey="hours" value={draft.initialReading.hours} onChange={e=>change('initialReading',{...draft.initialReading,hours:e.target.value})}/></label>
   <label className="wide"><input type="checkbox" checked={draft.initialReading.startsMonitoring} onChange={e=>change('initialReading',{...draft.initialReading,startsMonitoring:e.target.checked})}/> مبنای شروع پایش</label>
  </fieldset>}
  <fieldset className="wide"><legend>فیلترهای بین‌مسیر</legend>
   {draft.filters.map((row:any,index:number)=>{
    const def=definitions.find(item=>item.id===row.definitionId&&item.data.active)?.data||row;
    return <div key={index} className="formgrid flow-card">
     <label className="field">مدل فیلتر<select required value={row.definitionId} onChange={e=>updateFilter(index,{definitionId:e.target.value,day:'',hours:''})}>
      <option value="">انتخاب مدل</option>
      {definitions.filter(item=>item.data.active).map(item=><option key={item.id} value={item.id}>{item.data.model} · {item.data.technicalCode}</option>)}
      {row.definitionId&&!definitions.some(item=>item.id===row.definitionId&&item.data.active)&&<option value={row.definitionId}>{row.model}</option>}
     </select></label>
     <label className="field">تعداد<NumberInput required type="number" min={1} step={1} fieldKey="quantity" value={row.quantity} onChange={e=>updateFilter(index,{quantity:e.target.value})}/></label>
     {def.unit==='days'?<SolarDate required={false} label="تاریخ آخرین تعویض" value={row.day} onChange={day=>updateFilter(index,{day})}/>:
      def.unit==='hours'?<label className="field">ساعت کارکرد در آخرین تعویض<NumberInput type="number" min={0} step={1} fieldKey="hours" value={row.hours} onChange={e=>updateFilter(index,{hours:e.target.value})}/></label>:null}
     {def.interval&&<p className="wide subtle">کد کالا {def.partCode} · هر {n(def.interval)} {def.unit==='days'?'روز':'ساعت'}</p>}
     <div className="tools wide"><button className="btn" type="button" onClick={()=>change('filters',draft.filters.filter((_:any,i:number)=>i!==index))}>برداشتن ردیف فیلتر</button></div>
    </div>;
   })}
   <button type="button" className="btn" disabled={!definitions.some(item=>item.data.active)} onClick={()=>change('filters',[...draft.filters,{definitionId:'',quantity:1,day:'',hours:''}])}>افزودن فیلتر بین‌مسیر</button>
   {!definitions.some(item=>item.data.active)&&<p className="subtle">مدیر خدمات می‌تواند مدل فیلتر را در تنظیمات سرویس تعریف کند.</p>}
  </fieldset>
 </>;
}
export function RegistryMeterFields({draft,change}:{draft:any;change:(k:string,v:any)=>void}){
 function update(index:number,patch:any){change('entries',draft.entries.map((entry:any,i:number)=>i===index?{...entry,...patch}:entry));}
 return <div className="wide">
  {draft.entries.map((entry:any,index:number)=><div className="formgrid flow-card" key={index}>
   <SolarDate label="تاریخ قرائت یا سرویس" value={entry.day} onChange={day=>update(index,{day})}/>
   <label className="field">ساعت روی کنتور کمپرسور<NumberInput required type="number" min={0} step={1} fieldKey="hours" value={entry.hours} onChange={e=>update(index,{hours:e.target.value})}/></label>
   {entry.kind==='service'?<label className="wide"><input type="checkbox" checked={entry.startsServiceCycle} onChange={e=>update(index,{startsServiceCycle:e.target.checked})}/> سرویس کامل؛ شروع دورهٔ جدید</label>:
    draft.allowBaseline&&<label className="wide"><input type="checkbox" checked={entry.startsMonitoring} onChange={e=>update(index,{startsMonitoring:e.target.checked})}/> مبنای شروع پایش</label>}
   {draft.entries.length>1&&<button type="button" className="btn" onClick={()=>change('entries',draft.entries.filter((_:any,i:number)=>i!==index))}>برداشتن این ردیف</button>}
  </div>)}
  {!draft.readingId&&draft.entries[0].kind==='service'&&<button type="button" className="btn" onClick={()=>change('entries',[...draft.entries,{kind:'service',day:'',hours:'',startsServiceCycle:false}])}>یک سابقهٔ دیگر</button>}
 </div>;
}
export function RegistryServiceOverview({asset,readings,forecast,filters,canEdit,onMeter}:{asset:any;readings:any[];forecast:any;filters:any[];canEdit:boolean;onMeter:(kind:string,row?:any)=>void}){
 const points=readings.filter(row=>!row.data.voided).sort((a,b)=>b.data.day.localeCompare(a.data.day)||b.data.hours-a.data.hours);
 const model=asset.data.registryCompressor??asset.data.equipment?.compressorModel??asset.data.components?.find((r:any)=>r.kind==='compressor')?.model;
 const f=forecast;
 return <section className="flow-card">
  <h3>کارکرد و پیش‌بینی سرویس</h3>
  <div className="tools">{canEdit&&<><button type="button" className="btn primary" onClick={()=>onMeter('reading')}>ثبت قرائت کنتور</button>
   <button type="button" className="btn" onClick={()=>onMeter('service')}>ثبت سابقهٔ سرویس</button></>}</div>
  <h4>سرویس کمپرسور{model?' · '+model:''}</h4>
  {f?.enabled?<><div className="detailgrid">
   <div className="kv">موعد تخمینی<strong>{f.overdue?'موعد رسیده':f.predictedDay?formatDate(f.predictedDay):'در انتظار قرائت کافی و تازه'}</strong></div>
   <div className="kv">ساعت هدف<strong>{n(f.target)} ساعت</strong></div>
   <div className="kv">باقی‌مانده از آخرین قرائت<strong>{f.remaining==null?'—':n(Math.max(f.remaining,0))+' ساعت'}</strong></div>
   <div className="kv">میانگین روزانه<strong>{f.rate==null?'—':n(Math.round(f.rate*10)/10)+' ساعت'}</strong></div>
  </div><p className="subtle">مبنای سرویس · {n(f.baselineHours)} ساعت در {formatDate(f.baselineDay)} · {n(f.distinctDays)} تاریخ قرائت</p></>:
   <p>{!model?'مدل کمپرسور را مشخص کنید.':!asset.data.servicePlans?.length&&!asset.data.maintenance?.interval?'دورهٔ سرویس این مدل باید تعریف شود.':'برای شروع پایش، یک قرائت را مبنا قرار دهید یا سابقهٔ سرویس کامل را ثبت کنید.'}</p>}
  {!!filters.length&&<><h4>موعد تعویض فیلترهای بین‌مسیر</h4>
   {filters.map(filter=><div key={filter.definitionId} className="flow-card"><strong>{filter.model} · {filter.technicalCode} · {n(filter.quantity)} عدد</strong>
    <p>{filter.overdue?'موعد رسیده · ':''}{filter.predictedDay?formatDate(filter.predictedDay):filter.targetHours!==null?'ساعت هدف '+n(filter.targetHours):'مبنای آخرین تعویض لازم است'}</p>
   </div>)}</>}
  <h4>سابقهٔ سرویس و قرائت</h4>
  {!points.length&&<p>سابقه‌ای ثبت نشده است.</p>}
  {points.map(row=><div key={row.id} className="tools">
   <span>{formatDate(row.data.day)} · {n(row.data.hours)} ساعت · {row.data.startsServiceCycle?'سرویس کامل':row.data.entryKind==='service'?'سابقهٔ سرویس':row.data.startsMonitoring?'مبنای شروع پایش':'قرائت کنتور'}</span>
   {canEdit&&row.data.source==='registry'&&<button type="button" className="btn" onClick={()=>onMeter(row.data.entryKind,row)}>ویرایش سابقه</button>}
  </div>)}
 </section>;
}
