import {AccessError} from './authorization';
import {digest} from './password-auth';
import {storage} from './storage';
import {storedAccessPermissions,type Session} from './permissions';
import {salesManager} from './sales-access';
import {memberId,validDay,dayAt,addDay} from './duties';
import {trainingContext} from './training-context';
import {applyLead,leadEligible,leadOpen,leadPhone,leadStages} from './sales-leads';
import {syncLeadTasks} from './sales-lead-tasks';
import {commitVisit,normalizeVisitPhoneFields,visitFields,type VisitData} from './exhibition-visits';
import {exhibitionVisitPhone} from './exhibition-phone';
import {recordDailyVisit} from './daily-work';
import {coordinatePair,googleMapLocationLink,googleMapLinkPoint} from './hospital-location';
import {eventIdPattern} from './exhibition-contract';
import {boothCards,exhibitionSettings} from './exhibition-public';
import {boothLeadReport,ownBoothHome,ownBoothReport} from './exhibition-report';
import {parseBoothAttendance} from './exhibition-attendance';
import {issueBoothAttendanceQr} from './exhibition-attendance-qr';

const boothIntakeGraceDays=7;
const fail=(message:string,status=400):never=>{throw new AccessError(message,status)};
const text=(value:unknown,max:number)=>{if(typeof value!=='string'||value.length>max)fail('مقدار واردشده معتبر نیست.');return (value as string).trim()};
const internal=(m:any)=>{if(m?.status!=='active')return false;const p=storedAccessPermissions(m.permissions);return !p.salesAgentId&&!p.serviceAgentId&&!p.hospitalCenterId};
export async function deskActor(u:Session){
 if(trainingContext.getStore()||u.rolePreview)fail('دسترسی کارکنان لازم است.',403);
 if(u.profileReview||u.actingRole?.id==='sales-manager'){
  if((u.actingRole||u.profileReview)?.id!=='sales-manager'||!salesManager(u))fail('دسترسی کارکنان لازم است.',403);
  return {id:u.userId,name:u.name,manager:true};
 }
 const id=await memberId(u),m=id?await storage().prepare('SELECT * FROM app_members WHERE id=?').bind(id).first<any>():null;
 if(!u.isAdmin&&!internal(m))fail('دسترسی کارکنان لازم است.',403);
 return {id:id||u.userId,name:m?.name||u.name,manager:salesManager(m?{...u,permissions:storedAccessPermissions(m.permissions)}:u)};
}
type Actor=Awaited<ReturnType<typeof deskActor>>;
function eventLocation(body:any){
 const link=text(body.mapLink??'',2048),coordinates=text(body.mapCoordinates??'',100);
 const mapLink=link?googleMapLocationLink(link):'';
 if(mapLink===null)fail('لینک معتبر گوگل‌مپ وارد کنید.');
 const mapPoint=coordinates?coordinatePair(coordinates):mapLink?googleMapLinkPoint(mapLink):null;
 if(coordinates&&!mapPoint)fail('مختصات را به صورت عرض جغرافیایی، طول جغرافیایی وارد کنید.');
 return {mapLink,mapPoint};
}
async function record(type:string,id:string){
 const r=await storage().prepare('SELECT id,data,revision FROM flow_entities WHERE type=? AND id=?').bind(type,id).first<any>();
 if(!r)throw new AccessError('پرونده در دسترس نیست.',404);return {...r,data:JSON.parse(r.data)};
}
function allowed(a:Actor,event:any){return a.manager||event.manager===a.id||event.team.includes(a.id)}
async function open(a:Actor,id:string){const e=await record('booth_event',id);if(!allowed(a,e.data))fail('به این رویداد دسترسی ندارید.',403);return e}
function eventView(a:Actor,id:string,revision:number,data:any){
 const {publicCards,publicSettings,eventCardToken,createdBy,attendanceExceptions,...event}=data;
 const cardToken=publicSettings?.enabled?(publicCards?.[a.id]||(a.manager?publicCards?.[event.manager]:undefined)):undefined;
 return {...event,id,revision,cardToken,canManageBooth:event.manager===a.id,...(a.manager?{publicSettings,attendanceExceptions,eventCardToken:publicSettings?.enabled?eventCardToken:undefined}: {})};
}
async function boothTeam(db:D1Database,ids:string[]){
 return (await db.prepare('SELECT id,name,unit,status,permissions FROM app_members WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all<any>()).results;
}
async function boothSuccessor(db:D1Database,oldId:string,name:string){
 const identifiers=await db.prepare(`SELECT json_extract(data,'$.nationalId') AS code FROM flow_entities
  WHERE type IN ('hr_employee','staff_test_archive') AND json_extract(data,'$.memberId')=?
  UNION SELECT json_extract(before,'$.username') FROM access_audit
  WHERE id=(SELECT id FROM access_audit WHERE target=? AND action='delete_member' ORDER BY at DESC,rowid DESC LIMIT 1)`).bind(oldId,oldId).all<{code:string|null}>();
 const codes=[...new Set(identifiers.results.map(row=>row.code).filter((code):code is string=>!!code&&/^\d{10}$/.test(code)))];
 if(codes.length!==1)return;
 const candidates=await db.prepare(`SELECT DISTINCT m.id,m.name,m.status,m.permissions FROM flow_entities p
  JOIN app_members m ON m.id=json_extract(p.data,'$.memberId')
  WHERE p.type='hr_employee' AND json_extract(p.data,'$.nationalId')=? AND m.status='active'`).bind(codes[0]).all<any>();
 const [candidate]=candidates.results;
 if(candidates.results.length===1&&internal(candidate)&&candidate.name.trim()===name.trim())return candidate;
}
async function eventAttendanceFields(db:D1Database,b:any,previous?:{manager:string;managerName?:string;team:string[]}){
 if(!validDay(b.start)||!validDay(b.end)||b.start>b.end||!Array.isArray(b.team)||typeof b.manager!=='string'||!b.manager)fail('بازه و مسئول رویداد را کامل کنید.');
 const team=[...new Set<string>(b.team.filter((id:unknown)=>id!==b.manager))];
 const ids=[b.manager,...team];
 if(ids.some(id=>typeof id!=='string'||!id||id.length>200))fail('تیم رویداد معتبر نیست.');
 const members=await boothTeam(db,ids);
 // Editing the calendar may retain existing assignments. New members and manager promotions need fresh eligibility.
 const retained=new Set(previous?.team||[]);
 if(previous)retained.add(previous.manager);
 const ineligible=ids.filter(id=>{
  if(id===b.manager?previous?.manager===id:retained.has(id))return false;
  return !members.some(member=>member.id===id&&internal(member));
 });
 if(ineligible.length){
  const names=ineligible.map(id=>members.find(member=>member.id===id)?.name||'عضو بدون پرونده');
  fail('برای ذخیره، افراد زیر را از تیم بردارید یا جایگزین کنید. فقط پرسنل فعال قابل انتخاب هستند. '+names.join('، '));
 }
 try{
  const exceptions=parseBoothAttendance(b.attendanceExceptions??[],ids,b.start,b.end);
  const replacements=new Map<string,string>();
  const unavailable:string[]=ids.filter(id=>!members.some(member=>member.id===id)).map(id=>id===previous?.manager?previous?.managerName||'مسئول قبلی':'عضو بدون پرونده');
  const occupied=new Set(ids);
  for(const member of members){
   if(!retained.has(member.id)||member.status!=='deleted')continue;
   const successor=await boothSuccessor(db,member.id,member.name);
   if(!successor||occupied.has(successor.id)){unavailable.push(member.name);continue;}
   replacements.set(member.id,successor.id);
   occupied.add(successor.id);
  }
  const resolve=(id:string)=>replacements.get(id)||id;
  return {plan:{start:b.start,end:b.end as string,manager:resolve(b.manager),managerName:members.find(m=>m.id===b.manager)?.name||(previous?.manager===b.manager?previous?.managerName:undefined),team:team.map(resolve),
   attendanceExceptions:exceptions.map(item=>({...item,memberId:resolve(item.memberId)}))},unavailable};
 }catch(error){return fail((error as Error).message);}
}
async function insert(type:string,id:string,data:unknown){
 const now=new Date().toISOString();await storage().prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(data),now,now).run();
}
export async function deskRead(a:Actor,q:URLSearchParams){
 const db=storage(),key=q.get('event')||'';
 if(q.has('search')){
  if(q.get('specialist')==='1'){const e=await open(a,key);if(!a.manager&&e.data.manager!==a.id)fail('مسئول رویداد باید ارجاع دهد.',403)}
  else if(!a.manager)fail('تعریف تیم با مدیر فروش است.',403);
  const term=(q.get('search')||'').trim();if(!term)return {people:[]};
  const rows=await db.prepare("SELECT id,name,unit,status,permissions FROM app_members WHERE status='active' AND (instr(name,?)>0 OR instr(unit,?)>0) ORDER BY name,id").bind(term,term).all<any>();
  return {people:rows.results.filter(q.get('specialist')==='1'?leadEligible:internal).slice(0,12).map(({id,name,unit})=>({id,name,unit}))};
 }
 if(!key&&q.get('booth')==='1'){
  const rows=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='booth_event' AND json_extract(data,'$.end')>=? AND (json_extract(data,'$.manager')=? OR EXISTS(SELECT 1 FROM json_each(data,'$.team') WHERE value=?)) ORDER BY json_extract(data,'$.end'),created DESC")
   .bind(addDay(dayAt(),-boothIntakeGraceDays),a.id,a.id).all<any>();
  return {manager:false,events:rows.results.map(({id,revision,data})=>eventView(a,id,revision,JSON.parse(data)))};
 }
 if(!key){const rows=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='booth_event' AND (?=1 OR json_extract(data,'$.manager')=? OR EXISTS(SELECT 1 FROM json_each(data,'$.team') WHERE value=?)) ORDER BY created DESC").bind(Number(a.manager),a.id,a.id).all<any>();return {manager:a.manager,events:rows.results.map(r=>eventView(a,r.id,r.revision,JSON.parse(r.data)))}}
 const e=await open(a,key),supervise=a.manager||e.data.manager===a.id;
 if(q.get('leadReport')==='1'){
  if(!supervise)fail('گزارش سرنخ‌های تیم برای مسئول غرفه و مدیر فروش در دسترس است.',403);
  return boothLeadReport(db,e.id,[e.data.manager,...e.data.team],e.data.managerName);
 }
 if(q.has('reportDay'))return ownBoothReport(db,e.id,a.id,q);
 if(q.get('home')==='1')return ownBoothHome(db,e,a.id);
 if(q.get('attendance')==='1'){
  if(!a.manager)fail('ویرایش برنامهٔ حضور با مدیر فروش است.',403);
  const ids=[e.data.manager,...e.data.team];
  const members=await boothTeam(db,ids);
  return {event:eventView(a,e.id,e.revision,e.data),people:ids.map(id=>{
   const member=members.find(m=>m.id===id);
   return {id,name:member?.name||'عضو تیم',unit:member?.unit||''};
  })};
 }
 const visit=q.get('visit')||'';
 if(q.has('visit')&&!/^visit-[a-f0-9-]{36}$/.test(visit))fail('شناسه بازدید معتبر نیست.');
 const rows=await db.prepare(`SELECT v.id,v.revision,v.created,v.updated,v.data,l.data AS lead,o.data AS sale,m.name AS owner
 FROM flow_entities v LEFT JOIN flow_entities follow ON follow.id='expo-follow:'||v.id AND follow.type='expo_follow'
 LEFT JOIN flow_entities main ON main.id='expo-follow:'||json_extract(follow.data,'$.merged') AND main.type='expo_follow'
 LEFT JOIN flow_entities l ON l.type='sales_lead' AND l.id=coalesce(nullif(json_extract(v.data,'$.leadId'),''),json_extract(main.data,'$.leadId'),json_extract(follow.data,'$.leadId'))
 LEFT JOIN flow_entities o ON o.type='sales_order' AND o.id=json_extract(l.data,'$.orderId')
 LEFT JOIN app_members m ON m.id=json_extract(l.data,'$.ownerId')
 WHERE v.type='booth_visit' AND json_extract(v.data,'$.event')=? AND (?=1 OR json_extract(v.data,'$.creator')=?)
  AND (?='' OR v.id=?) ORDER BY v.updated DESC`).bind(key,Number(supervise),a.id,visit,visit).all<any>();
 if(visit&&!rows.results.length)fail('بازدید در دسترس نیست.',404);
 return {me:a.id,supervise,event:eventView(a,e.id,e.revision,e.data),members:[],visits:rows.results.map(({lead,sale,owner,...r})=>{const l=lead&&JSON.parse(lead),o=sale&&JSON.parse(sale);return {...r,data:JSON.parse(r.data),progress:l?{owner,stage:leadStages[l.stage],next:l.nextAction,due:l.nextDue,order:o?.code||l.orderId,state:o?.state,invoice:o?.invoiceId,last:l.lastContact?.summary,history:supervise?(l.history||[]).filter((h:any)=>h.at>=r.created).map((h:any)=>({at:h.at,name:h.name,notes:h.notes})):[]}:null}})};
}
export async function deskWrite(u:Session,a:Actor,b:any){
 const db=storage();
 if(b.mode==='create'){
  if(!a.manager)fail('تعریف رویداد با مدیر فروش است.',403);
  const name=text(b.name,120),place=text(b.place,200),brief=text(b.brief,1500);
  if(!name)fail('نام رویداد را کامل کنید.');
  const {plan}=await eventAttendanceFields(db,b);
  const id=b.event??'event-'+crypto.randomUUID();
  if(typeof id!=='string'||!eventIdPattern.test(id))fail('شناسهٔ رویداد معتبر نیست.');
  const config=b.publicSettings===undefined?undefined:await exhibitionSettings(db,id,u.userId,b.publicSettings,undefined);
  const data={name,place,brief,...plan,
   ...eventLocation(b),createdBy:u.userId,...(config?{publicSettings:config,publicCards:boothCards(plan.manager,plan.team),eventCardToken:crypto.randomUUID()}:{})};
  const now=new Date().toISOString();
  const saved=await db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'booth_event',?,1,?,?) ON CONFLICT(id) DO NOTHING").bind(id,JSON.stringify(data),now,now).run();
  if(!saved.meta.changes&&(await record('booth_event',id)).data.createdBy!==u.userId)fail('این شناسهٔ رویداد قبلاً استفاده شده است.',409);
  return {id};
 }
 const e=await open(a,b.event),supervise=a.manager||e.data.manager===a.id;
 if(b.mode==='attendance_qr'){
  if(u.profileReview||a.id!==e.data.manager)fail('نمایش کد حضور فقط با حساب مسئول همین رویداد ممکن است.',403);
  const today=dayAt();
  if(today<e.data.start||today>e.data.end)fail('کد حضور در روزهای برگزاری رویداد در دسترس است.',409);
  return issueBoothAttendanceQr(e.id,e.revision,b.action);
 }
 if(b.mode==='location'||b.mode==='public_settings'||b.mode==='attendance_plan'){
  if(!a.manager)fail('ویرایش تنظیمات رویداد با مدیر فروش است.',403);
  if(e.revision!==b.revision)fail('رویداد تغییر کرده است. فهرست را تازه کنید.',409);
  const attendance=b.mode==='attendance_plan'?await eventAttendanceFields(db,b,e.data):null;
  const plan=attendance?.plan;
  const changes=plan?{...plan,...(e.data.publicSettings?{publicCards:boothCards(plan.manager,plan.team,e.data.publicCards)}:{})}:b.mode==='location'?eventLocation(b):{
   publicSettings:await exhibitionSettings(db,e.id,u.userId,b.publicSettings,e.data.publicSettings),
   eventCardToken:e.data.eventCardToken||crypto.randomUUID(),
   publicCards:boothCards(e.data.manager,e.data.team,e.data.publicCards),
  };
  const data={...e.data,...changes};
  const at=new Date().toISOString();
  const update="UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='booth_event' AND revision=?";
  const removed=plan?[e.data.manager,...e.data.team].filter(id=>id!==plan.manager&&!plan.team.includes(id)):[];
  const write=removed.length?db.prepare(update+` AND NOT EXISTS(SELECT 1 FROM flow_entities
   WHERE type='hr_request' AND json_extract(data,'$.fieldEvent.id')=? AND json_extract(data,'$.state')='field_running'
   AND json_extract(data,'$.memberId') IN (SELECT value FROM json_each(?)))`).bind(JSON.stringify(data),at,e.id,e.revision,e.id,JSON.stringify(removed)):
   db.prepare(update).bind(JSON.stringify(data),at,e.id,e.revision);
  const [result]=await db.batch([
   write,
   db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(typeof b.operationId==='string'&&/^[0-9a-f-]{36}$/i.test(b.operationId)?b.operationId:crypto.randomUUID(),u.userId,e.id,'booth_event_'+b.mode,'{}',at),
  ]);
  if(!result.meta.changes)fail(removed.length?'رویداد تغییر کرده یا یکی از اعضای حذف‌شده هنوز پایان حضورش را ثبت نکرده است.':'رویداد تغییر کرده است. فهرست را تازه کنید.',409);
  return {...eventView(a,e.id,e.revision+1,data),unresolvedMembers:attendance?.unavailable};
 }
 if(b.mode==='refer'){
  if(!supervise)fail('ارجاع فقط با مسئول رویداد است.',403);
  const visit=await record('booth_visit',b.id),v=visit.data;
  if(v.event!==e.id||visit.revision!==b.revision)fail('پرونده تغییر کرده است. تازه‌سازی کنید.',409);
  const id=crypto.randomUUID(),ownerId=text(b.ownerId,200),notes='ارجاع بازدید '+e.data.name+' · ثبت‌کننده '+v.creatorName;
  if(await db.prepare("SELECT 1 FROM flow_entities WHERE id=? AND type='expo_follow'").bind('expo-follow:'+visit.id).first())fail('برای تغییر مسئول این پرونده از سرنخ‌های نمایشگاه استفاده کنید.',409);
  if(!v.phone)fail('ابتدا شمارهٔ تماس را در بازدید تکمیل کنید.');
  const phone=leadPhone(exhibitionVisitPhone(v.phone,v.phoneCountry)||(!v.phoneCountry?v.phone:''));
  const existing=!v.leadId?await db.prepare("SELECT id FROM flow_entities WHERE type='sales_lead' AND json_extract(data,'$.phone')=? AND json_extract(data,'$.stage') NOT IN ('lost','converted') LIMIT 1").bind(phone).first<{id:string}>():null;
  const prior=v.leadId||existing?.id,leadId=prior||id,old=prior?await record('sales_lead',prior):null;
  if(existing&&(!b.linkExisting||old.data.ownerId!==ownerId))fail('یک سرنخ باز با همین شماره وجود دارد. برای اتصال، مسئول فعلی آن را انتخاب و اتصال به سرنخ موجود را تأیید کنید.',409);
  if(v.leadId&&old?.data.exhibition?.visitId!==visit.id&&old?.data.ownerId!==ownerId&&!a.manager)fail('تغییر مسئول سرنخ مشترک با مدیر فروش است.',403);
  if(old&&!leadOpen(old.data))fail('پروندهٔ فروش بسته است.');
  if(!old&&(!v.person||!v.city||!(v.subject||v.note)))fail('برای ساخت سرنخ، نام، شهر و موضوع گفت‌وگو یا یادداشت را در بازدید تکمیل کنید.');
  const guard=db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND type='booth_visit') AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='expo_follow') THEN guard ELSE 0 END WHERE id=?").bind(visit.id,visit.revision,'expo-follow:'+visit.id,id);
  const link=db.prepare("UPDATE flow_entities SET data=json_set(data,'$.leadId',?,'$.assignee',?),revision=revision+1,updated=? WHERE id=?").bind(leadId,ownerId,new Date().toISOString(),visit.id);
  const input={id,confirmed:true,mode:existing?'activity':old?'assign':'save',activityType:'visit',day:dayAt(),leadId,revision:old?.revision||0,title:v.company||v.person,contactName:v.person,phone,city:v.city,company:v.company,segment:b.segment,source:'exhibition',sourceDetail:e.data.name,items:[],interest:v.subject||v.note,ownerId,nextAction:b.nextAction,nextDue:b.nextDue,notes};
  await applyLead(u,input,{guard,link,eventId:e.id,visitId:visit.id,creator:v.creator});
  try{await syncLeadTasks()}catch{return {id:leadId,pending:true}}return {id:leadId};
 }
 if(!/^visit-[a-f0-9-]{36}$/.test(b.id)||!Number.isSafeInteger(b.revision)||b.revision<0)fail('شناسه بازدید معتبر نیست.');
 const old=b.revision?await record('booth_visit',b.id):null;
 if(old&&(old.data.event!==e.id||(!supervise&&old.data.creator!==a.id)))fail('دسترسی ویرایش ندارید.',403);
 const fields=Object.fromEntries(visitFields.map(k=>[k,text(b.fields?.[k]||'',k==='note'?2000:200)])) as VisitData;
 if(b.presented!==undefined&&typeof b.presented!=='boolean')fail('وضعیت پرزنت معتبر نیست.');
 const presented=b.presented??old?.data.presented??false;
 const mobile=normalizeVisitPhoneFields(fields);
 if(presented&&!mobile)fail('برای ثبت پرزنت، کشور و شمارهٔ همراه را بررسی کنید.');
 // Bind recovery after a lost response to this actor, revision and exact submitted visit.
 const {phoneCountry,...legacyFields}=fields;
 const fingerprintFields=b.fields?.phoneCountry===undefined?legacyFields:{...legacyFields,phoneCountry};
 const saveFingerprint=await digest(JSON.stringify([u.userId,a.id,e.id,b.id,b.revision,b.draft!==false,presented,fingerprintFields]));
 const data={...old?.data,...fields,saveFingerprint,event:e.id,day:old?.data.day||(old?undefined:dayAt()),presented,creator:old?.data.creator||a.id,creatorName:old?.data.creatorName||a.name,assignee:old?.data.assignee||'',draft:b.draft!==false||!fields.person||!fields.company||!fields.position||!fields.specialty};
 const now=new Date().toISOString();
 const write=old?db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='booth_visit' AND revision=?")
  .bind(JSON.stringify(data),now,b.id,b.revision):db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'booth_visit',?,1,?,?) ON CONFLICT(id) DO NOTHING")
  .bind(b.id,JSON.stringify(data),now,now);
 try{
  await commitVisit(db,write,u.userId,b.id,data.draft,now);
 }catch(error){
  if(!(error instanceof AccessError)||error.status!==409)throw error;
  const committed=await db.prepare("SELECT revision,data FROM flow_entities WHERE type='booth_visit' AND id=?").bind(b.id).first<{revision:number;data:string}>();
  if(!committed||committed.revision!==b.revision+1||JSON.parse(committed.data).saveFingerprint!==saveFingerprint)throw error;
  return {id:b.id,draft:data.draft};
 }
 const saved={id:b.id,draft:data.draft};
 await recordDailyVisit(db,u,saved).catch(()=>{});
 return saved;
}
