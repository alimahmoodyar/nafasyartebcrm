import {AccessError} from './authorization';
import {dailyWorkFormKind,dailyWorkSampleMs,dailyWorkVisitPattern,type DailyWorkFormTotals,type DailyWorkPerson,type DailyWorkReport} from './daily-work-contract';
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

type Signal={sample:boolean;visitId?:string;formKey?:string};
type SavedVisit={id:string;draft:boolean};
type StoredVisit={seconds?:number;status?:'draft'|'completed'};
type StoredWork=Pick<DailyWorkPerson,'name'|'firstAt'|'lastAt'|'seconds'>&{
 visits:Record<string,StoredVisit>;
};

async function record(db:D1Database,user:Session,fields:{sql?:string;values?:(string|number)[]},patches:string[],args:(string|number)[],time:Date){
 if(!tracksDailyWork(user))return;
 const at=time.toISOString(),day=localDay(time),prefix=prefixFor(day);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+user.userId));
 const key=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 const id=prefix+key;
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
 const formKey=signal.formKey??signal.visitId??'',formKind=dailyWorkFormKind(formKey);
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

export async function dailyWorkReport(db:D1Database,query:URLSearchParams,time=new Date()):Promise<DailyWorkReport>{
 const today=localDay(time),day=query.get('day')??today,page=Number(query.get('page')??'1');
 const search=query.get('name')?.trim().slice(0,100)||'';
 if(!isIsoDay(day)||day>today||!Number.isSafeInteger(page)||page<1||page>1000)throw new AccessError('تاریخ یا شمارهٔ صفحه معتبر نیست.',400);
 const start=prefixFor(day),end=start.slice(0,-1)+';';
 const where="type=? AND id>=? AND id<? AND (?='' OR instr(lower(json_extract(data,'$.name')),lower(?))>0)";
 const params=[kind,start,end,search,search];
 const [count,records]=await Promise.all([
  db.prepare('SELECT COUNT(*) AS total FROM flow_entities WHERE '+where).bind(...params).first<{total:number}>(),
  db.prepare('SELECT id,data FROM flow_entities WHERE '+where+' ORDER BY updated DESC,id LIMIT ? OFFSET ?').bind(...params,pageSize,(page-1)*pageSize).all<{id:string;data:string}>(),
 ]);
 const people=records.results.map(({id,data}):DailyWorkPerson=>{
  const {name,firstAt,lastAt,seconds,visits}=JSON.parse(data) as StoredWork;
  const entries:{visit:StoredVisit[];buyer:StoredVisit[];service:StoredVisit[]}={visit:[],buyer:[],service:[]};
  for(const [key,entry] of Object.entries(visits??{})){
   const formKind=dailyWorkFormKind(key);
   if(formKind)entries[formKind].push(entry);
  }
  const forms={visit:formTotals(entries.visit),buyer:formTotals(entries.buyer),service:formTotals(entries.service)};
  const {visit}=forms;
  return {key:id.slice(start.length),name,firstAt,lastAt,seconds,visitSeconds:visit.seconds,completed:visit.completed,
   drafts:visit.drafts,measuredCompleted:visit.measuredCompleted,meanVisitSeconds:visit.meanSeconds,
   forms,allForms:formTotals([...entries.visit,...entries.buyer,...entries.service])};
 });
 const total=count?.total??0;
 return {day,people,total,page,pages:Math.ceil(total/pageSize)};
}
