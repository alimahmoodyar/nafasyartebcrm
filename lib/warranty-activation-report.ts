import type {PhoneActivationHistoryRow,PhoneActivationCustomer,PhoneActivationProduct} from './phone-activation-contract';
import {solarParts,solarToIso} from './persian-date';

type ActivationCounts={site:number;staff:number};
export type ActivationDay=ActivationCounts&{day:string};
export type ActivationMonth=ActivationCounts&{start:string;end:string;total:number;partial:boolean};
export type ActivationReport={today:string;daily:ActivationDay[];monthDays:{day:string;site:number|null;staff:number|null}[];monthly:ActivationMonth[]};

function previousDay(today:string,days:number){
 const date=new Date(today+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()-days);
 return date.toISOString().slice(0,10);
}

const activationScope=`
  WITH legacy_site AS (
   SELECT json_extract(data,'$.serial') AS serial,MIN(json_extract(data,'$.day')) AS day
   FROM flow_entities
   WHERE type='phone_activation_event'
     AND json_extract(data,'$.purpose')='activate'
     AND json_extract(data,'$.actorId')='public-warranty'
     AND json_extract(data,'$.legacyCodeOnly')=1
     AND json_extract(data,'$.day')<=?
     AND json_extract(data,'$.serial') NOT LIKE 'WARRANTY-TEST-%'
   GROUP BY json_extract(data,'$.serial')
  ), activations AS (
   SELECT day,source,serial,created,months FROM service_activations
   WHERE day BETWEEN ? AND ?
     AND source IN ('public-warranty','phone-activation')
     AND serial NOT LIKE 'WARRANTY-TEST-%'
   UNION ALL
   SELECT l.day,'public-warranty',l.serial,NULL,NULL FROM legacy_site l
   WHERE l.day>=? AND NOT EXISTS (SELECT 1 FROM service_activations a WHERE a.serial=l.serial AND a.day<=?)
  )
`;

export async function warrantyActivationReport(db:D1Database,today:string):Promise<ActivationReport>{
 const {year,month}=solarParts(today);
 const boundaries=Array.from({length:7},(_,index)=>{
  const offset=year*12+month-1-5+index;
  return solarToIso(Math.floor(offset/12),offset%12+1,1);
 });
 const dailyStart=previousDay(today,29);
 const start=boundaries[0]<dailyStart?boundaries[0]:dailyStart;
 // Use the initial warranty record when present. For legacy devices with only
 // a successful public form, count the first issuance in that same site channel.
 const {results}=await db.prepare(activationScope+`
  SELECT day,source,COUNT(*) AS count FROM activations GROUP BY day,source ORDER BY day,source
 `).bind(today,start,today,start,today).all<{day:string;source:string;count:number}>();
 const byDay=new Map<string,ActivationDay>();
 const emptyDay=(day:string):ActivationDay=>({day,site:0,staff:0});
 const monthly=boundaries.slice(0,-1).map((start,index)=>{
  const end=previousDay(boundaries[index+1],1);
  return {start,end,site:0,staff:0,partial:today<end};
 });
 for(const row of results){
  const day=byDay.get(row.day)||emptyDay(row.day);
  if(row.source==='public-warranty')day.site+=row.count;
  else day.staff+=row.count;
  byDay.set(row.day,day);
 }
 for(const day of byDay.values()){
  const month=monthly.find(month=>month.start<=day.day&&day.day<=month.end);
  if(month){month.site+=day.site;month.staff+=day.staff;}
 }
 const current=monthly.at(-1)!;
 const monthDays=Array.from({length:solarParts(current.end).day},(_,index)=>{
  const day=previousDay(current.start,-index);
  return day<=today?byDay.get(day)||emptyDay(day):{day,site:null,staff:null};
 });
 const daily=Array.from({length:30},(_,index)=>{
  const day=previousDay(today,29-index);
  return byDay.get(day)||emptyDay(day);
 });
 return {today,daily,monthDays,monthly:monthly.map(month=>({...month,total:month.site+month.staff}))};
}

export type ActivationDayDetails={rows:PhoneActivationHistoryRow[];more:boolean};

export async function warrantyActivationDay(db:D1Database,today:string,day:string,source:string,page:number):Promise<ActivationDayDetails>{
 const size=25,channel=source==='site'?'public-warranty':source==='staff'?'phone-activation':'';
 const {results}=await db.prepare(activationScope+`
  SELECT a.*,p.data profile,
   CASE WHEN a.created IS NULL THEN (
    SELECT data FROM flow_entities e WHERE e.type='phone_activation_event'
     AND json_extract(e.data,'$.legacyCodeOnly')=1 AND json_extract(e.data,'$.serial')=a.serial
     AND json_extract(e.data,'$.actorId')='public-warranty' AND json_extract(e.data,'$.day')=a.day
     ORDER BY e.created,e.id LIMIT 1
   ) END legacyEvent
  FROM activations a
  LEFT JOIN flow_entities p ON p.type='phone_activation_device' AND json_extract(p.data,'$.serial')=a.serial
  WHERE a.day=? AND (?='' OR a.source=?)
  ORDER BY a.created DESC,a.serial LIMIT ? OFFSET ?
 `).bind(today,day,day,day,today,day,channel,channel,size+1,(page-1)*size)
 .all<{serial:string;day:string;source:string;created:string|null;months:number|null;profile:string|null;legacyEvent:string|null}>();
 return {more:results.length>size,rows:results.slice(0,size).map(row=>{
  const profile=row.profile?JSON.parse(row.profile) as {customer?:PhoneActivationCustomer;product?:PhoneActivationProduct;actorName?:string}:null;
  const legacy=row.legacyEvent?JSON.parse(row.legacyEvent) as {at?:string;customer?:PhoneActivationCustomer;dealer?:string}:null;
  return {id:row.serial,serial:row.serial,kind:row.created?'first':'public-legacy-code',at:row.created||legacy?.at||row.day,
   channel:row.source==='public-warranty'?'site':'staff',dealer:legacy?.dealer||'',actor:profile?.actorName,
   model:[profile?.product?.name,profile?.product?.model].filter(Boolean).join(' · '),months:row.months??undefined,
   customer:profile?.customer||legacy?.customer||{}};
 })};
}
