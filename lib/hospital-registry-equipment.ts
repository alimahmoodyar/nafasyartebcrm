import {latinDigits} from './persian-date';
import {AccessError} from './authorization';
import {hreq,htext} from './hospital';
import {hospitalModelKey} from './hospital-service-model';
import {integer,sday} from './sales';

const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
type Row={id:string;revision:number;data:any};
type Guard=(sql:string,...args:any[])=>unknown;
export const hospitalFilterType='hospital_line_filter';
const dayMs=86400000;
export function registryInteger(input:unknown,min:number,max:number){
 const normalized=typeof input==='string'?latinDigits(input).trim():input;
 return integer(typeof normalized==='string'&&/^\d+$/.test(normalized)?Number(normalized):normalized,min,max);
}
export const meterDayDiff=(a:string,b:string)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/dayMs;
export function hospitalMeterTrend(readings:Row[]){
 const points=readings.filter(r=>!r.data.voided).sort((a,b)=>a.data.day.localeCompare(b.data.day)||a.data.hours-b.data.hours);
 const daily=new Map<string,Row>();
 for(const point of points)daily.set(point.data.day,point);
 const recent=[...daily.values()].slice(-5),first=recent[0],last=recent.at(-1);
 const span=last&&first?meterDayDiff(last.data.day,first.data.day):0;
 const rate=recent.length>=3&&last&&span>0?Math.min(24,(last.data.hours-first.data.hours)/span):null;
 return {points,last,distinctDays:daily.size,rate};
}
export function lineFilterForecast(filters:any[]=[],readings:Row[],today:string,staleDays=30){
 const {last,rate}=hospitalMeterTrend(readings);
 return filters.map(filter=>{
  let predictedDay:string|null=null,targetHours:number|null=null,remaining:number|null=null,overdue=false;
  if(filter.unit==='days'&&filter.day){
   const date=new Date(Date.parse(filter.day+'T00:00:00Z')+filter.interval*dayMs);
   predictedDay=date.toISOString().slice(0,10);
   overdue=predictedDay<=today;
  }else if(filter.unit==='hours'&&filter.hours!=null){
   const target=Number(filter.hours)+Number(filter.interval);
   targetHours=target;
   if(last&&last.data.hours>=filter.hours){
    remaining=target-last.data.hours;
    overdue=remaining<=0;
    if(rate&&rate>0&&meterDayDiff(today,last.data.day)<=staleDays&&remaining/rate<=36500)
     predictedDay=new Date(Date.parse(last.data.day+'T00:00:00Z')+Math.ceil(Math.max(0,remaining)/rate)*dayMs).toISOString().slice(0,10);
   }
  }
  return {...filter,predictedDay,targetHours,remaining,overdue};
 });
}
export function registryEquipmentDetails(input:any,old:Row|null,kits:Row[],definitions:Row[],today:string,guard:Guard){
 const name=hreq(input.name),compressor=htext(input.compressor??'',200);
 if(!Array.isArray(input.filters)||input.filters.length>30)fail('حداکثر ۳۰ فیلتر بین‌مسیر ثبت کنید.');
 const seen=new Set<string>();
 const filters=input.filters.map((entry:any)=>{
  if(!entry||typeof entry!=='object')return fail('فیلتر معتبر انتخاب کنید.');
  const id=hreq(entry.definitionId),def=definitions.find(row=>row.id===id);
  const oldFilter=old?.data.lineFilters?.find((row:any)=>row.definitionId===id);
  if(seen.has(id))return fail('مدل فیلتر را یک بار وارد کنید و تعداد آن را مشخص کنید.');
  seen.add(id);
  if(!def?.data.active&&!oldFilter)return fail('فهرست فیلترها تغییر کرده است. دوباره انتخاب کنید.',409);
  const spec=def?.data.active?def.data:oldFilter;
  if(def?.data.active)guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',def.id,def.revision);
  const day=spec.unit==='days'&&entry.day?sday(entry.day):'';
  if(day>today)fail('تاریخ تعویض فیلتر در آینده نیست.');
  const hours=spec.unit==='hours'&&entry.hours!==''&&entry.hours!=null?registryInteger(entry.hours,0,10000000):null;
  return {definitionId:id,model:spec.model,partCode:spec.partCode,technicalCode:spec.technicalCode,
   unit:spec.unit,interval:spec.interval,quantity:registryInteger(entry.quantity,1,1000),day,hours};
 });
 const candidates=compressor?kits.filter(row=>row.data.active&&row.data.modelKey===hospitalModelKey(compressor)):[];
 const oldModel=old?.data.registryCompressor??old?.data.equipment?.compressorModel??old?.data.components?.find((r:any)=>r.kind==='compressor')?.model??'';
 const same=hospitalModelKey(compressor)===hospitalModelKey(oldModel);
 const catalogManaged=!old||old.data.registryOnly||old.data.registryCompressor!==undefined||!same;
 const installed=old?.data.components||[];
 const compressors=installed.filter((row:any)=>row.kind==='compressor');
 if(!same&&compressors.length>1)fail('این دستگاه چند کمپرسور دارد. مدل‌ها را از فهرست قطعات نصب‌شده ویرایش کنید.');
 const quantity=compressors[0]?.quantity||1;
 const servicePlans=catalogManaged?candidates.map(row=>{
  guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',row.id,row.revision);
  return {id:row.id,intervalHours:row.data.intervalHours,lines:row.data.lines.map((line:any)=>({
   partCode:line.partCode,technicalCode:line.technicalCode||'',quantity:integer(line.quantity*quantity,1,10000)
  }))};
 }).sort((a,b)=>a.intervalHours-b.intervalHours):old?.data.servicePlans;
 const components=same&&installed.length?installed:[
  ...installed.filter((row:any)=>row.kind!=='compressor'),
  ...(compressor?[{...compressors[0],kind:'compressor',name:'کمپرسور',model:compressor,quantity}]:[])
 ];
 const maintenance=old?.data.maintenance;
 const interval=servicePlans?.[0]?.intervalHours;
 return {...old?.data,name,...(!old?{registryOnly:true,model:'',serial:'',deviceId:''}:{}),
  ...(catalogManaged?{registryCompressor:compressor,servicePlans}:{}),
  ...(interval&&maintenance?{maintenance:{...maintenance,interval,leadHours:Math.min(maintenance.leadHours,interval-1)}}:
    catalogManaged&&maintenance?{maintenance:{...maintenance,enabled:false}}:{}),
  ...(old?.data.equipment&&compressor?{equipment:{...old.data.equipment,compressorModel:compressor}}:{}),
  components,lineFilters:filters};
}
export function parseRegistryReadings(entries:unknown,today:string,installedOn?:string){
 if(!Array.isArray(entries)||!entries.length||entries.length>30)return fail('بین ۱ تا ۳۰ سابقهٔ کارکرد وارد کنید.');
 return entries.map((row:any)=>{
  if(!row||!['reading','service'].includes(row.kind))return fail('نوع سابقه معتبر نیست.');
  const day=sday(row.day);
  if(day>today||installedOn&&day<installedOn)return fail('تاریخ قرائت باید از تاریخ نصب تا امروز باشد.');
  return {day,hours:registryInteger(row.hours,0,10000000),entryKind:row.kind,
   startsServiceCycle:row.kind==='service'&&row.startsServiceCycle===true,
   startsMonitoring:row.kind==='reading'&&row.startsMonitoring===true};
 });
}
export function validateRegistryReadings(points:{day:string;hours:number;entryKind?:string}[]){
 const sorted=points.slice().sort((a,b)=>a.day.localeCompare(b.day)||a.hours-b.hours);
 const dates=new Map<string,{day:string;hours:number}>();
 const seen=new Set<string>();
 for(const point of sorted){
  const key=point.day+'|'+point.hours+'|'+(point.entryKind||'reading');
  if(seen.has(key))fail('تاریخ و ساعت این قرائت قبلاً ثبت شده است.',409);
  seen.add(key);
  const earliest=dates.get(point.day);
  if(earliest&&point.hours-earliest.hours>24)fail('اختلاف قرائت‌های یک روز بیش از ۲۴ ساعت است.');
  if(!earliest)dates.set(point.day,point);
 }
 let previous:typeof sorted[number]|undefined;
 for(const point of sorted){
  if(previous&&point.day!==previous.day&&(point.hours<previous.hours||point.hours-previous.hours>meterDayDiff(point.day,previous.day)*24+24))
   fail('ساعت کنتور با ترتیب تاریخ یا حداکثر کارکرد روزانه سازگار نیست.');
  previous=point;
 }
}
