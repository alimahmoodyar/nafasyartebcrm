import {AccessError} from './authorization';
import {dayAt} from './duties';
import {isIsoDay,latinDigits} from './persian-date';
import type {BoothAttendance,PlannedBoothAttendance} from './exhibition-contract';
import {boothAttendanceScheduled} from './exhibition-attendance';
import {hospitalPoint} from './hospital-location';

const pageSize=25;
const daySQL="coalesce(json_extract(data,'$.day'),date(created,'+03:30'))";
type ReportRow={id:string;revision:number;created:string;updated:string;data:string};

export async function ownBoothReport(db:D1Database,event:string,member:string,query:URLSearchParams){
 const day=query.get('reportDay')||dayAt(),status=query.get('status')||'',presented=query.get('presented')||'';
 const page=Number(query.get('page')||'1'),term=latinDigits((query.get('q')||'').trim()).replace(/ي/g,'ی').replace(/ك/g,'ک').slice(0,100);
 if(!isIsoDay(day)||!Number.isSafeInteger(page)||page<1||page>1000||!['','draft','complete'].includes(status)||!['','yes','no'].includes(presented))throw new AccessError('فیلتر گزارش معتبر نیست.',400);
 const scope=`type='booth_visit' AND json_extract(data,'$.event')=? AND json_extract(data,'$.creator')=? AND ${daySQL}=?`;
 const terms=['person','company','position','specialty','phone'].map(key=>`coalesce(json_extract(data,'$.${key}'),'')`).join("||' '||");
 let storedPhone="replace(replace(json_extract(data,'$.phone'),' ',''),'-','')";
 for(const alphabet of ['۰۱۲۳۴۵۶۷۸۹','٠١٢٣٤٥٦٧٨٩']){
  for(const [index,digit] of Array.from(alphabet).entries())storedPhone=`replace(${storedPhone},'${digit}','${index}')`;
 }
 const filter=` AND (?='' OR coalesce(json_extract(data,'$.draft'),0)=?)
  AND (?='' OR coalesce(json_extract(data,'$.presented'),0)=?)
  AND (?='' OR instr(replace(replace(${terms},'ي','ی'),'ك','ک'),?)>0 OR (?<>'' AND instr(${storedPhone},?)>0))`;
 const phone=/^\+?[\d ()-]+$/.test(term)?term.replace(/\D/g,''):'';
 const binds=[event,member,day,status,Number(status==='draft'),presented,Number(presented==='yes'),term,term,phone,phone];
 const [total,filtered,result]=await Promise.all([
  db.prepare(`SELECT count(*) visits,sum(CASE WHEN json_extract(data,'$.draft')=1 THEN 1 ELSE 0 END) drafts,count(DISTINCT CASE WHEN json_extract(data,'$.presented')=1 THEN nullif(json_extract(data,'$.phone'),'') END) presented FROM flow_entities WHERE ${scope}`).bind(event,member,day).first<{visits:number;drafts:number|null;presented:number}>(),
  db.prepare(`SELECT count(*) total FROM flow_entities WHERE ${scope}${filter}`).bind(...binds).first<{total:number}>(),
  db.prepare(`SELECT id,revision,created,updated,data FROM flow_entities WHERE ${scope}${filter} ORDER BY created DESC,id LIMIT ? OFFSET ?`).bind(...binds,pageSize,(page-1)*pageSize).all<ReportRow>()
 ]);
 const count=filtered?.total||0;
 return {day,summary:{visits:total?.visits||0,drafts:total?.drafts||0,presented:total?.presented||0},count,page,pages:Math.ceil(count/pageSize),visits:result.results.map(row=>({...row,data:JSON.parse(row.data)}))};
}

export async function ownBoothHome(db:D1Database,event:{id:string;revision:number;data:any},member:string){
 const day=dayAt();
 const [drafts,work]=await Promise.all([
  db.prepare("SELECT id,revision,created,updated,data FROM flow_entities WHERE type='booth_visit' AND json_extract(data,'$.event')=? AND json_extract(data,'$.creator')=? AND json_extract(data,'$.draft')=1 ORDER BY updated DESC,id LIMIT 5").bind(event.id,member).all<ReportRow>(),
  db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='hr_request' AND json_extract(data,'$.kind')='field_work' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.fieldEvent.id')=? AND json_extract(data,'$.start')=? ORDER BY CASE WHEN json_extract(data,'$.state') IN ('cancelled','rejected') THEN 1 ELSE 0 END,updated DESC LIMIT 1").bind(member,event.id,day).first<{id:string;revision:number;data:string}>()
 ]);
 let attendance:BoothAttendance|PlannedBoothAttendance|undefined;
 if(work){
  const data=JSON.parse(work.data);
  const point=(value:any)=>value&&({distance:value.distance,accuracy:value.accuracy,at:value.at,match:value.match});
  attendance={id:work.id,revision:work.revision,state:data.state,start:point(data.fieldStart),end:point(data.fieldEnd),note:data.eventAttendanceNote,needsLocation:!hospitalPoint(data.fieldPlaces?.endPoint)};
 }else if(boothAttendanceScheduled(event.data,member,day)){
  attendance={state:'field_planned',eventId:event.id,eventRevision:event.revision,needsLocation:!hospitalPoint(event.data.mapPoint)};
 }
 return {attendance,canShowAttendanceQr:member===event.data.manager&&day>=event.data.start&&day<=event.data.end,
  drafts:drafts.results.map(row=>({...row,data:JSON.parse(row.data)}))};
}
