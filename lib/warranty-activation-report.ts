import {solarParts,solarToIso} from './persian-date';

type ActivationCounts={site:number;staff:number};
export type ActivationDay=ActivationCounts&{day:string};
export type ActivationMonth=ActivationCounts&{start:string;end:string;total:number;partial:boolean};
export type ActivationReport={today:string;daily:ActivationDay[];monthly:ActivationMonth[]};

function previousDay(today:string,days:number){
 const date=new Date(today+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()-days);
 return date.toISOString().slice(0,10);
}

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
 const {results}=await db.prepare(`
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
   SELECT day,source FROM service_activations
   WHERE day BETWEEN ? AND ?
     AND source IN ('public-warranty','phone-activation')
     AND serial NOT LIKE 'WARRANTY-TEST-%'
   UNION ALL
   SELECT l.day,'public-warranty' FROM legacy_site l
   WHERE l.day>=? AND NOT EXISTS (SELECT 1 FROM service_activations a WHERE a.serial=l.serial AND a.day<=?)
  )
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
 const daily=Array.from({length:30},(_,index)=>{
  const day=previousDay(today,29-index);
  return byDay.get(day)||emptyDay(day);
 });
 return {today,daily,monthly:monthly.map(month=>({...month,total:month.site+month.staff}))};
}
