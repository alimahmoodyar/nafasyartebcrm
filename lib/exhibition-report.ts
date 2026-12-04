import {AccessError} from './authorization';
import {dayAt} from './duties';
import {isIsoDay,latinDigits} from './persian-date';
import type {BoothAttendance,PlannedBoothAttendance} from './exhibition-contract';
import {boothAttendanceScheduled} from './exhibition-attendance';
import {hospitalPoint} from './hospital-location';
import {leadStages} from './sales-leads';

const pageSize=25;
const daySQL="coalesce(strftime('%Y-%m-%d',json_extract(data,'$.day')),date(created,'+03:30'))";
type ReportRow={id:string;revision:number;created:string;updated:string;data:string};

export type BoothLeadStatus='draft'|'saved'|'assigned'|'follow'|'ordered'|'invoiced'|'closed';
export type BoothLeadReport={
 staff:{id:string;name:string}[];
 leads:{id:string;creator:string;person:string;company:string;topic:string;created:string;
  status:BoothLeadStatus;referred:boolean;invoiced:boolean;stage:string;owner:string;next:string;due:string;last:string;order:string}[];
};
type LeadReportRow={
 id:string;creator:string|null;creatorName:string|null;person:string|null;company:string|null;
 topic:string|null;note:string|null;created:string;draft:number|null;leadId:string|null;
 stage:string|null;owner:string|null;next:string|null;due:string|null;last:string|null;
 orderState:string|null;orderCode:string|null;invoice:string|null;
};

export async function boothLeadReport(db:D1Database,event:string,team:string[],managerName?:string):Promise<BoothLeadReport>{
 const [members,visits]=await Promise.all([
  db.prepare('SELECT id,name FROM app_members WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(team)).all<BoothLeadReport['staff'][number]>(),
  db.prepare(`SELECT v.id,v.created,json_extract(v.data,'$.creator') AS creator,json_extract(v.data,'$.creatorName') AS creatorName,
   json_extract(v.data,'$.person') AS person,json_extract(v.data,'$.company') AS company,
   json_extract(v.data,'$.subject') AS topic,json_extract(v.data,'$.note') AS note,json_extract(v.data,'$.draft') AS draft,
   l.id AS leadId,json_extract(l.data,'$.stage') AS stage,m.name AS owner,
   coalesce(nullif(json_extract(l.data,'$.nextAction'),''),json_extract(v.data,'$.action')) AS next,
   coalesce(nullif(json_extract(l.data,'$.nextDue'),''),json_extract(v.data,'$.due')) AS due,
   json_extract(l.data,'$.lastContact.summary') AS last,json_extract(o.data,'$.state') AS orderState,
   json_extract(o.data,'$.code') AS orderCode,json_extract(o.data,'$.invoiceId') AS invoice
   FROM flow_entities v LEFT JOIN flow_entities l ON l.type='sales_lead' AND l.id=json_extract(v.data,'$.leadId')
   LEFT JOIN flow_entities o ON o.type='sales_order' AND o.id=json_extract(l.data,'$.orderId')
   LEFT JOIN app_members m ON m.id=json_extract(l.data,'$.ownerId')
   WHERE v.type='booth_visit' AND json_extract(v.data,'$.event')=? ORDER BY v.created DESC,v.id`).bind(event).all<LeadReportRow>()
 ]);
 const memberNames=new Map(members.results.map(member=>[member.id,member.name]));
 const staff=new Map(team.map((id,index)=>[id,memberNames.get(id)||(index===0?managerName:'')||'']));
 const leads=visits.results.map((row):BoothLeadReport['leads'][number]=>{
  const creator=row.creator||'';
  if(!staff.get(creator))staff.set(creator,row.creatorName||'ثبت‌کننده نامشخص');
  const status:BoothLeadStatus=row.invoice?'invoiced':row.stage==='lost'||row.orderState==='cancelled'||row.orderState==='rejected'?'closed':
   row.stage==='converted'?'ordered':row.leadId?(row.stage&&row.stage!=='new'?'follow':'assigned'):row.draft?'draft':'saved';
  return {id:row.id,creator,person:row.person||'',company:row.company||'',topic:row.topic||'',created:row.created,status,
   referred:!!row.leadId,invoiced:!!row.invoice,stage:leadStages[row.stage||'']||'',owner:row.owner||'',
   next:row.next||'',due:row.due||'',last:row.last||row.note||'',order:row.orderCode||''};
 });
 return {staff:Array.from(staff,([id,name])=>({id,name:name||'عضو تیم'})),leads};
}

export async function ownBoothReport(db:D1Database,event:string,member:string,query:URLSearchParams){
 const requestedDay=query.get('reportDay'),day=!requestedDay||requestedDay==='today'?dayAt():requestedDay;
 const status=query.get('status')||'',presented=query.get('presented')||'';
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
