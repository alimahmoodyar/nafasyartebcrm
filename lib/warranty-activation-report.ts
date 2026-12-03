import {solarParts,solarToIso} from './persian-date';

export type ActivationDay={day:string;site:number;staff:number;siteLegacyCodes:number};
export type ActivationMonth={start:string;total:number;partial:boolean};
export type ActivationReport={today:string;daily:ActivationDay[];monthly:ActivationMonth[]};

function previousDay(today:string,days:number){
 const date=new Date(today+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()-days);
 return date.toISOString().slice(0,10);
}

export async function warrantyActivationReport(db:D1Database,today:string):Promise<ActivationReport>{
 const {year,month}=solarParts(today);
 const monthStarts=Array.from({length:6},(_,index)=>{
  const offset=year*12+month-1-5+index;
  return solarToIso(Math.floor(offset/12),offset%12+1,1);
 });
 const dailyStart=previousDay(today,29);
 const start=monthStarts[0]<dailyStart?monthStarts[0]:dailyStart;
 // Each row is a device with its initial warranty date. Code reissues are recorded
 // elsewhere. Imported history and corrections do not represent new activations.
 const [{results},{results:legacyCodes}]=await Promise.all([db.prepare(`
  SELECT day,source,COUNT(*) AS count
  FROM service_activations
  WHERE day BETWEEN ? AND ?
    AND source IN ('public-warranty','phone-activation')
    AND serial NOT LIKE 'WARRANTY-TEST-%'
  GROUP BY day,source
  ORDER BY day,source
 `).bind(start,today).all<{day:string;source:string;count:number}>(),db.prepare(`
  SELECT json_extract(data,'$.day') AS day,COUNT(DISTINCT json_extract(data,'$.serial')) AS count
  FROM flow_entities
  WHERE type='phone_activation_event'
    AND json_extract(data,'$.purpose')='activate'
    AND json_extract(data,'$.actorId')='public-warranty'
    AND json_extract(data,'$.legacyCodeOnly')=1
    AND json_extract(data,'$.day') BETWEEN ? AND ?
    AND json_extract(data,'$.serial') NOT LIKE 'WARRANTY-TEST-%'
  GROUP BY json_extract(data,'$.day')
 `).bind(dailyStart,today).all<{day:string;count:number}>()]);
 const byDay=new Map<string,ActivationDay>();
 const dailyLegacyCodes=new Map(legacyCodes.map(row=>[row.day,row.count]));
 const emptyDay=(day:string):ActivationDay=>({day,site:0,staff:0,siteLegacyCodes:dailyLegacyCodes.get(day)??0});
 const monthly=monthStarts.map((start,index)=>({start,total:0,partial:index===monthStarts.length-1}));
 let monthIndex=0;
 for(const row of results){
  const day=byDay.get(row.day)||emptyDay(row.day);
  if(row.source==='public-warranty')day.site+=row.count;
  else day.staff+=row.count;
  byDay.set(row.day,day);
  while(monthIndex+1<monthly.length&&monthly[monthIndex+1].start<=row.day)monthIndex++;
  if(row.day>=monthly[monthIndex].start)monthly[monthIndex].total+=row.count;
 }
 const daily=Array.from({length:30},(_,index)=>{
  const day=previousDay(today,29-index);
  return byDay.get(day)||emptyDay(day);
 });
 return {today,daily,monthly};
}
