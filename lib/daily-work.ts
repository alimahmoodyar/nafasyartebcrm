import {AccessError} from './authorization';
import {committedWorkActions,type WorkAction} from './daily-work-actions';
import {isDailyFormKey,dailyWorkFormLabels,dailyWorkFormKey,dailyWorkFormKind,dailyWorkSampleMs,dailyWorkVisitPattern,type DailyWorkFormTotals,type DailyWorkPerson,type DailyWorkReport} from './daily-work-contract';
import {isIsoDay,localDay} from './persian-date';
import type {Session} from './permissions';
import {trainingContext} from './training-context';

const kind='daily_system_work';
const prefixFor=(day:string)=>kind+':'+day+':';
const sampleSeconds=dailyWorkSampleMs/1000;
const samplesPerMask=30;
const pageSize=30;

export function tracksDailyWork(user:Session){
 return !user.rolePreview&&!user.profileReview&&!user.mustChangePassword&&!trainingContext.getStore();
}

type Signal={sample:boolean;visitId?:string;formKey?:string;seconds?:number};
type SavedVisit={id:string;draft:boolean};
type StoredVisit={seconds?:number;status?:'draft'|'completed'};
type StoredWork=Pick<DailyWorkPerson,'name'|'firstAt'|'lastAt'|'seconds'>&{
 visits:Record<string,StoredVisit>;
};

async function workKey(prefix:string,actor:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+actor));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function record(db:D1Database,user:Session,fields:{sql?:string;values?:(string|number)[]},patches:string[],args:(string|number)[],time:Date){
 if(!tracksDailyWork(user))return;
 const at=time.toISOString(),day=localDay(time),prefix=prefixFor(day);
 const id=prefix+await workKey(prefix,user.userId);
 const initial=JSON.stringify({name:user.name,firstAt:at,lastAt:at,seconds:0,visitSeconds:0,slots:{},visitSlots:{},visits:{}});
 const changed=patches.length?','+patches.join(','):'';
 await db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
   VALUES (?,?,json_set(json(?),${fields.sql||"'$.name',?"}),1,?,?)
   ON CONFLICT(id) DO UPDATE SET
    data=json_set(flow_entities.data,'$.name',excluded.data->>'$.name',
      '$.firstAt',min(flow_entities.created,excluded.created),'$.lastAt',max(flow_entities.updated,excluded.updated)${changed}),
    created=min(flow_entities.created,excluded.created),updated=max(flow_entities.updated,excluded.updated),
    revision=flow_entities.revision+1 WHERE flow_entities.type=excluded.type`)
  .bind(id,kind,initial,...(fields.values??[user.name]),at,at,...args).run();
}

export async function recordDailySignal(db:D1Database,user:Session,signal:Signal,time=new Date()){
 const formKey=signal.formKey??signal.visitId??'',formKind=isDailyFormKey(formKey);
 if(signal.seconds&&formKind){
  const path='$.visits."'+formKey+'".seconds';
  await record(db,user,{sql:'?,?',values:[path,signal.seconds]},['?,max(coalesce(json_extract(data,?),0),?)'],[path,path,signal.seconds],time);
  return;
 }
 if(!signal.sample){
  await record(db,user,{},[],[],time);
  return;
 }
 // Each mask covers 30 time buckets. A second tab or device sets the same bit.
 const sample=Math.floor(time.getTime()/dailyWorkSampleMs);
 const group=Math.floor(sample/samplesPerMask),bit=2**(sample%samplesPerMask);
 const slotPath='$.slots."'+group+'"';
 const visitSlotPath='$.visitSlots."'+group+'"';
 const path='$.visits."'+formKey+'".seconds';
 const insert=formKind
  ?{sql:"'$.seconds',?, ?,?, ?,?, ?,?",values:[sampleSeconds,slotPath,bit,visitSlotPath,bit,path,sampleSeconds]}
  :{sql:"'$.seconds',?, ?,?",values:[sampleSeconds,slotPath,bit]};
 const uncounted='(coalesce(json_extract(data,?),0) & ?)=0';
 const mark='?,coalesce(json_extract(data,?),0) | ?';
 const patches=[`'$.seconds', json_extract(data,'$.seconds')+CASE WHEN ${uncounted} THEN ? ELSE 0 END`,mark];
 const args:(string|number)[]=[slotPath,bit,sampleSeconds,slotPath,slotPath,bit];
 if(formKind){
  patches.push(mark,
   `CASE WHEN ${uncounted} THEN ? END,coalesce(json_extract(data,?),0)+?`);
  args.push(visitSlotPath,visitSlotPath,bit,visitSlotPath,bit,path,path,sampleSeconds);
 }
 await record(db,user,insert,patches,args,time);
}

// Operational writes succeed independently of the statistics. The report records each
// distinct successful save by the real actor and keeps completion if it happened that day.
export async function recordDailyVisit(db:D1Database,user:Session,visit:SavedVisit,time=new Date()){
 if(!dailyWorkVisitPattern.test(visit.id))return;
 await recordDailyForm(db,user,visit.id,visit.draft,time);
}

export async function recordDailyForm(db:D1Database,user:Session,key:string|undefined,draft:boolean,time=new Date()){
 if(!key||!dailyWorkFormKind(key))return;
 const path='$.visits."'+key+'".status',status=draft?'draft':'completed';
 await record(db,user,{sql:'?,?',values:[path,status]},
  ["?,CASE WHEN json_extract(data,?)='completed' THEN 'completed' ELSE ? END"],[path,path,status],time);
}
function formTotals(entries:StoredVisit[]):DailyWorkFormTotals{
 const completed=entries.filter(entry=>entry.status==='completed'),measured=completed.filter(entry=>entry.seconds);
 const sum=(records:StoredVisit[])=>records.reduce((seconds,entry)=>seconds+(entry.seconds??0),0);
 return {seconds:sum(entries),completed:completed.length,drafts:entries.filter(entry=>entry.status==='draft').length,
  measuredCompleted:measured.length,meanSeconds:measured.length?Math.round(sum(measured)/measured.length):null};
}

type SavedForm={actor:string;id:string;kind:'visit'|'buyer'|'service';at:string;status:'draft'|'completed';original:0|1};
type ReportRow={id:string;name:string;firstAt:string;lastAt:string};

// The work log is supplementary. For historical counts use committed actions,
// and use the original visit author only where the initial state is still provable.
async function verifiedSaves(db:D1Database,from:string,until:string){
 const result=await db.prepare(`
  WITH day_bounds AS (SELECT ? AS start, ? AS finish), recorded AS (
   SELECT a.actor,a.target,a.action,a.at,a."after"
   FROM access_audit a, day_bounds d
   WHERE a.at>=d.start AND a.at<d.finish AND a.action IN (
    'sales_agent','sales_rep_application_create','sales_rep_enrollment_save','sales_rep_enrollment_submit',
    'hospital_complete','after_sales_report_submit','exhibition_visit_save'
   )
  )
  SELECT a.actor,
   CASE a.action WHEN 'hospital_complete' THEN CASE WHEN json_valid(a."after") THEN json_extract(a."after",'$.jobId') END
    WHEN 'after_sales_report_submit' THEN CASE WHEN json_valid(a."after") THEN json_extract(a."after",'$.caseId') END
    ELSE a.target END id,
   CASE WHEN a.action LIKE 'sales_%' THEN 'buyer' WHEN a.action='exhibition_visit_save' THEN 'visit' ELSE 'service' END kind,
   a.at,
   CASE WHEN a.action='sales_rep_enrollment_save'
      OR a.action='sales_rep_application_create' AND json_extract(f.data,'$.profileEnrollment.submittedAt') IS NULL
      OR a.action='exhibition_visit_save' AND json_extract(a."after",'$.draft')=1
    THEN 'draft' ELSE 'completed' END status,0 AS original
  FROM recorded a LEFT JOIN flow_entities f ON a.action='sales_rep_application_create' AND f.id=a.target
  WHERE a.action<>'sales_rep_application_create' OR (
   f.type IN ('sales_rep_application','sales_agent') AND (
    json_extract(f.data,'$.profileEnrollment.submittedAt')=a.at
    OR f.type='sales_rep_application' AND json_extract(f.data,'$.profileEnrollment.submittedAt') IS NULL
   )
  )
  UNION ALL
  SELECT json_extract(v.data,'$.creator'),v.id,'visit',v.created,
   CASE json_extract(v.data,'$.draft') WHEN 1 THEN 'draft' ELSE 'completed' END,1
  FROM flow_entities v, day_bounds d
  WHERE v.type IN ('exhibition_visit','booth_visit') AND v.revision=1 AND v.created>=d.start AND v.created<d.finish
   AND json_type(v.data,'$.draft') IN ('true','false')
   AND NOT EXISTS (SELECT 1 FROM recorded a WHERE a.action='exhibition_visit_save' AND a.target=v.id)
 `).bind(from,until).all<SavedForm>();
 return result.results.filter(row=>row.actor&&row.id);
}

export async function dailyWorkReport(db:D1Database,query:URLSearchParams,time=new Date()):Promise<DailyWorkReport>{
 const today=localDay(time),day=query.get('day')??today,page=Number(query.get('page')??'1');
 const search=query.get('name')?.trim().slice(0,100)||'';
 if(!isIsoDay(day)||day>today||!Number.isSafeInteger(page)||page<1||page>1000)throw new AccessError('تاریخ یا شمارهٔ صفحه معتبر نیست.',400);
 const start=prefixFor(day),end=start.slice(0,-1)+';';
 const from=new Date(day+'T00:00:00+03:30'),until=new Date(from.getTime()+86400000);
 const [records,saved,actions]=await Promise.all([
  db.prepare("SELECT id,json_extract(data,'$.name') name,created firstAt,updated lastAt FROM flow_entities WHERE type=? AND id>=? AND id<?")
   .bind(kind,start,end).all<ReportRow>(),
  verifiedSaves(db,from.toISOString(),until.toISOString()),
  committedWorkActions(db,from.toISOString(),until.toISOString()),
 ]);
 const rows=new Map(records.results.map(row=>[row.id,row]));
 const statuses=new Map<string,Map<string,SavedForm['status']>>();
 const activities=new Map<string,(WorkAction & {opGroups:string})[]>();
 if(saved.length||actions.length){
  const [members,admins]=await Promise.all([
   db.prepare('SELECT id,name,subject FROM app_members').all<{id:string;name:string;subject:string|null}>(),
   db.prepare("SELECT id,subject FROM app_identity WHERE id IN ('owner','local_admin')").all<{id:string;subject:string}>(),
  ]);
  const names=new Map<string,string>(),aliases=new Map<string,string[]>();
  for(const member of members.results){
   const local='local:'+member.id;
   names.set(local,member.name);
   if(member.subject)names.set(member.subject,member.name);
   aliases.set(member.id,member.subject?[member.subject,local]:[local]);
  }
  for(const admin of admins.results)names.set(admin.id==='local_admin'?'local:'+admin.subject:admin.subject,'مدیر سامانه');
  const actors=new Map<string,{id:string;name?:string}>();
  for(const {actor,original} of [...saved,...actions]){
   const actorKey=original+':'+actor;
   if(actors.has(actorKey))continue;
   const candidates=[...new Set([actor,...(original?(aliases.get(actor)||[]):[])])];
   const keys=await Promise.all(candidates.map(async name=>start+await workKey(start,name)));
   const known=keys.filter(id=>rows.has(id));
   const index=known.length===1?keys.indexOf(known[0]):candidates.length===2?1:0;
   actors.set(actorKey,{id:keys[index],name:names.get(candidates[index])});
  }
  for(const action of actions){
   const actor=actors.get('0:'+action.actor)!;
   const row=rows.get(actor.id);
   if(!row&&!actor.name)continue;
   if(!row)rows.set(actor.id,{id:actor.id,name:actor.name!,firstAt:action.firstAt,lastAt:action.lastAt});
   else{
    if(action.firstAt<row.firstAt)row.firstAt=action.firstAt;
    if(action.lastAt>row.lastAt)row.lastAt=action.lastAt;
   }
   const list=activities.get(actor.id)??[];
   const {label,count,forms,lastAt,opGroups}=action;
   list.push({action:action.action,label,count,forms,lastAt,opGroups,seconds:0,measured:0});
   activities.set(actor.id,list);
  }
  for(const entry of saved){
   const key=entry.kind==='visit'?dailyWorkVisitPattern.test(entry.id)&&entry.id:dailyWorkFormKey(entry.kind,entry.id);
   if(!key)continue;
   const actor=actors.get(entry.original+':'+entry.actor)!;
   let row=rows.get(actor.id);
   if(!row){
    if(!actor.name)continue;
    row={id:actor.id,name:actor.name,firstAt:entry.at,lastAt:entry.at};
    rows.set(actor.id,row);
   }
   if(entry.at<row.firstAt)row.firstAt=entry.at;
   if(entry.at>row.lastAt)row.lastAt=entry.at;
   const forms=statuses.get(actor.id)??new Map();
   if(forms.get(key)!=='completed')forms.set(key,entry.status);
   statuses.set(actor.id,forms);
  }
 }
 const filtered=[...rows.values()].filter(row=>!search||row.name.toLowerCase().includes(search.toLowerCase()))
  .sort((a,b)=>b.lastAt.localeCompare(a.lastAt)||a.id.localeCompare(b.id));
 const total=filtered.length,pageRows=filtered.slice((page-1)*pageSize,page*pageSize);
 const stored=pageRows.length?(await db.prepare("SELECT id,data FROM flow_entities WHERE type=? AND id IN (SELECT value FROM json_each(?))")
  .bind(kind,JSON.stringify(pageRows.map(row=>row.id))).all<{id:string;data:string}>()).results:[];
 const work=new Map(stored.map(row=>[row.id,JSON.parse(row.data) as StoredWork]));
 const people=pageRows.map(({id,name,firstAt,lastAt}):DailyWorkPerson=>{
  const data=work.get(id),visits=data?.visits??{},seconds=data?.seconds??0;
  for(const [key,status] of statuses.get(id)??[]){
   if(visits[key]?.status!=='completed')visits[key]={...visits[key],status};
  }
  const entries:{visit:StoredVisit[];buyer:StoredVisit[];service:StoredVisit[]}={visit:[],buyer:[],service:[]};
  for(const [key,entry] of Object.entries(visits??{})){
   const formKind=dailyWorkFormKind(key);
   if(formKind)entries[formKind].push(entry);
  }
  const forms={visit:formTotals(entries.visit),buyer:formTotals(entries.buyer),service:formTotals(entries.service)};
  const {visit}=forms;
  const used=new Set<string>();
  const actions=(activities.get(id)??[]).map(({opGroups,...action})=>{
   if(!action.forms)return action;
   for(const keys of JSON.parse(opGroups) as string[][]){
    let seconds=0;
    for(const key of keys){
     if(!key||used.has(key))continue;
     used.add(key);
     seconds+=visits['op-'+key]?.seconds??0;
    }
    if(seconds){action.seconds+=seconds;action.measured++}
   }
   return action;
  });
  const formRows:DailyWorkPerson['formRows']=[];
  for(const kind of Object.keys(entries) as (keyof typeof entries)[]){
   if(entries[kind].length)formRows.push({source:'tracked',kind,label:dailyWorkFormLabels[kind],totals:forms[kind]});
  }
  for(const action of actions){
   if(action.forms>0)formRows.push({source:'audit',action:action.action,seconds:action.seconds,measured:action.measured,label:action.label,completed:action.forms,saves:action.count,lastAt:action.lastAt});
  }
  const tracked=[...entries.visit,...entries.buyer,...entries.service];
  const allForms=formTotals(tracked);
  const timed=actions.filter(action=>action.forms&&action.measured);
  const savedSeconds=timed.reduce((sum,action)=>sum+action.seconds,0);
  const trackedSeconds=tracked.reduce((sum,entry)=>sum+(entry.status==='completed'?(entry.seconds||0):0),0);
  allForms.seconds+=savedSeconds;
  allForms.measuredCompleted+=timed.reduce((sum,action)=>sum+action.measured,0);
  allForms.meanSeconds=allForms.measuredCompleted?Math.round((trackedSeconds+savedSeconds)/allForms.measuredCompleted):null;
  allForms.completed+=actions.reduce((sum,action)=>sum+action.forms,0);
  return {key:id.slice(start.length),name,firstAt,lastAt,seconds,visitSeconds:visit.seconds,completed:visit.completed,
   drafts:visit.drafts,measuredCompleted:visit.measuredCompleted,meanVisitSeconds:visit.meanSeconds,
   forms,formRows,allForms,activities:actions};
 });
 return {day,people,total,page,pages:Math.ceil(total/pageSize)};
}
