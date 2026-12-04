import {AccessError,requireAccess,accessResponse} from './authorization';
import {storage} from './storage';
import {boundedBody} from './firmware-storage';
import {sha256} from './firmware';
import {applyPersonnel,hrActor} from './personnel';
import {dayAt,addDay} from './duties';
import {eventIdPattern} from './exhibition-contract';
import {storedAccessPermissions} from './permissions';
import {attestStationDevice,configuredDeviceIssuer,parseDeviceFingerprint,verifyDevicePunch,verifyDeviceRequest,type DeviceBinding} from './station-device';

const kind='attendance_station';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
const fail=(message:string,status=400):never=>{throw new AccessError(message,status)};
type Row={id:string;revision:number;data:string};
type EventAssignment={eventId:string;from:string;until?:string};
type Station={name:string;location:string;mode:'in'|'out'|'both';state:'pending'|'active'|'revoked';ticketHash?:string;tokenHash?:string;expiresAt?:string;createdBy:string;linkedAt?:string;revokedAt?:string;revokedBy?:string;removedAt?:string;eventAssignments?:EventAssignment[];device?:DeviceBinding;pendingDeviceFingerprint?:string;faceEnrollment?:boolean};
const safe=(id:string,s:Station)=>({id,name:s.name,location:s.location,mode:s.mode,state:s.state,linkedAt:s.linkedAt||null,faceEnrollment:s.faceEnrollment===true,eventId:s.eventAssignments?.findLast(item=>!item.until)?.eventId||'',...(s.removedAt?{removed:true}:{}),...(s.device?{deviceBound:true}:{}),...(s.pendingDeviceFingerprint?{deviceSetup:true}:{})});
const digest=(value:string)=>sha256(new TextEncoder().encode(value));
function randomSecret(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')}
function input(value:unknown,max:number){
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail('اطلاعات ایستگاه کامل نیست.');
 return (value as string).trim();
}
export async function stationHr(){
 const user=await requireAccess(),actor=await hrActor(user);
 if(!actor.admin&&!actor.has('hr'))fail('مدیریت ایستگاه فقط برای واحد اداری است.',403);
 return user.userId;
}
export async function stationBody(req:Request,limit=4096){
 const raw=await boundedBody(req,limit);
 try{const body=JSON.parse(new TextDecoder().decode(raw));if(body&&typeof body==='object'&&!Array.isArray(body))return body}catch{}
 return fail('اطلاعات درخواست معتبر نیست.');
}
export async function stationResponse(run:()=>Promise<unknown>){
 try{return Response.json(await run(),{headers})}catch(e){return accessResponse(e)||Response.json({error:'ثبت یا دریافت اطلاعات ایستگاه کامل نشد. دوباره تلاش کنید.'},{status:503,headers})}
}
function cursor(request:Request){return (new URL(request.url).searchParams.get('after')||'').slice(0,220)}
async function stationRow(id:string){
 return await storage().prepare('SELECT id,data,revision FROM flow_entities WHERE id=? AND type=?').bind(id,kind).first<Row>();
}
export async function listStations(request:Request){
 await stationHr();
 const id=new URL(request.url).searchParams.get('stationId');
 if(id!==null){
  const row=await stationRow(input(id,100));
  if(!row)return fail('ایستگاه پیدا نشد.',404);
  return {station:safe(row.id,JSON.parse(row.data))};
 }
 const db=storage();
 const [stations,events]=await Promise.all([
  db.prepare("SELECT id,data FROM flow_entities WHERE type=? AND id>? AND json_extract(data,'$.removedAt') IS NULL ORDER BY id LIMIT 101").bind(kind,cursor(request)).all<Row>(),
  db.prepare("SELECT id,json_extract(data,'$.name') AS name,json_extract(data,'$.start') AS start,json_extract(data,'$.end') AS end FROM flow_entities WHERE type='booth_event' AND json_extract(data,'$.end')>=? ORDER BY start,id").bind(dayAt()).all<{id:string;name:string;start:string;end:string}>(),
 ]);
 const rows=stations.results;
 return {stations:rows.slice(0,100).map(r=>safe(r.id,JSON.parse(r.data))),events:events.results,next:rows.length>100?rows[99].id:null};
}
export function requireFaceEnrollment(station:Station){
 if(station.state!=='active'||station.faceEnrollment!==true)
  return fail('ثبت و ویرایش چهره برای این ایستگاه در پنل اداری فعال نشده است.',403);
}
export async function setStationFaceEnrollment(body:any){
 const actor=await stationHr(),id=input(body.id,100),enabled=body.enabled;
 if(typeof enabled!=='boolean')return fail('وضعیت ثبت چهره معتبر نیست.');
 const row=await stationRow(id);
 if(!row)return fail('ایستگاه پیدا نشد.',404);
 const data:Station=JSON.parse(row.data);
 if(data.state==='revoked'||data.removedAt)return fail('اتصال این ایستگاه قطع شده است.',409);
 if((data.faceEnrollment===true)===enabled)return {station:safe(id,data)};
 const now=new Date().toISOString();
 const [changed]=await storage().batch([
  storage().prepare("UPDATE flow_entities SET data=json_set(data,'$.faceEnrollment',json(?)),revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?").bind(JSON.stringify(enabled),now,id,kind,row.revision),
  storage().prepare("INSERT INTO access_audit(id,actor,target,action,after,at) SELECT ?,?,?,'personnel_station_face_access',?,? WHERE changes()=1").bind(crypto.randomUUID(),actor,id,JSON.stringify({enabled}),now),
 ]);
 if(!changed.meta.changes)return fail('وضعیت ایستگاه تغییر کرده است. فهرست را تازه کنید.',409);
 return {station:safe(id,{...data,faceEnrollment:enabled})};
}
export async function assignStationEvent(body:any){
 const who=await stationHr(),id=input(body.id,100),row=await stationRow(id);
 if(!row)return fail('ایستگاه پیدا نشد.',404);
 const station:Station=JSON.parse(row.data);
 if(station.state!=='active')return fail('فقط ایستگاه فعال را می‌توان به نمایشگاه اختصاص داد.',409);
 const eventId=body.eventId;
 if(typeof eventId!=='string'||eventId&&!eventIdPattern.test(eventId))return fail('شناسهٔ رویداد معتبر نیست.');
 const db=storage();
 const assignments=[...(station.eventAssignments||[])];
 const current=assignments.at(-1);
 if((current&&!current.until?current.eventId:'')===eventId)return {id,eventId};
 const now=new Date().toISOString();
 if(eventId&&!await db.prepare("SELECT 1 FROM flow_entities WHERE id=? AND type='booth_event' AND json_extract(data,'$.end')>=?").bind(eventId,dayAt()).first())
  return fail('رویداد جاری یا آینده را انتخاب کنید.',404);
 if(current&&!current.until)assignments[assignments.length-1]={...current,until:now};
 if(eventId)assignments.push({eventId,from:now});
 const [result]=await db.batch([
  db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?").bind(JSON.stringify({...station,eventAssignments:assignments}),now,id,kind,row.revision),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) SELECT ?,?,?,'personnel_station_event',?,? WHERE changes()=1").bind(crypto.randomUUID(),who,id,JSON.stringify({eventId}),now),
 ]);
 if(!result.meta.changes)return fail('ایستگاه تغییر کرده است. فهرست را تازه کنید.',409);
 return {id,eventId};
}
export async function createTicket(body:any){
 const actor=await stationHr(),name=input(body.name,100),location=input(body.location,100);
 if(!['in','out','both'].includes(body.mode))fail('نوع ایستگاه معتبر نیست.');
 const key=body.id===undefined?crypto.randomUUID():input(body.id,36);if(!uuid.test(key))fail('شناسه نصب معتبر نیست.');
 const id='station:'+key,secret=randomSecret(),now=new Date().toISOString(),expiresAt=new Date(Date.now()+600000).toISOString();
 const fingerprint=body.deviceFingerprint===undefined?undefined:parseDeviceFingerprint(body.deviceFingerprint);
 if(fingerprint)configuredDeviceIssuer();
 const data:Station={name,location,mode:body.mode,state:'pending',expiresAt,ticketHash:await digest(secret),createdBy:actor,pendingDeviceFingerprint:fingerprint};
 const result=await storage().prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)
 ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated WHERE flow_entities.type=excluded.type AND json_extract(flow_entities.data,'$.state')='pending' AND json_extract(flow_entities.data,'$.device') IS NULL AND json_extract(flow_entities.data,'$.pendingDeviceFingerprint') IS json_extract(excluded.data,'$.pendingDeviceFingerprint') AND json_extract(flow_entities.data,'$.createdBy')=json_extract(excluded.data,'$.createdBy')`).bind(id,kind,JSON.stringify(data),now,now).run();
 if(!result.meta.changes)fail('این ایستگاه قبلاً متصل شده است.',409);
 return {ticket:key+'.'+secret,station:safe(id,data),expiresAt};
}
export async function renewStationTicket(body:any){
 await stationHr();
 const id=input(body.id,100),row=await stationRow(id);
 if(!row)return fail('ایستگاه پیدا نشد.',404);
 const data:Station=JSON.parse(row.data);
 const chosen=body.deviceFingerprint===undefined?undefined:parseDeviceFingerprint(body.deviceFingerprint);
 if(data.removedAt||data.state==='revoked'&&(!data.device||!chosen||body.confirmed!==true))return fail('اتصال این ایستگاه قطع شده است.',409);
 if(data.state==='active'&&body.confirmed!==true)return fail('اتصال مجدد ایستگاه را تأیید کنید.',400);
 const secret=randomSecret(),now=new Date().toISOString(),expiresAt=new Date(Date.now()+600000).toISOString();
 const fingerprint=chosen||data.pendingDeviceFingerprint||data.device?.fingerprint;
 if(fingerprint)configuredDeviceIssuer();
 if(data.state==='revoked')data.state='pending';
 Object.assign(data,{pendingDeviceFingerprint:fingerprint,ticketHash:await digest(secret),expiresAt});
 const result=await storage().prepare(`UPDATE flow_entities SET data=?,revision=revision+1,updated=?
 WHERE id=? AND type=? AND revision=?`).bind(JSON.stringify(data),now,id,kind,row.revision).run();
 if(!result.meta.changes)return fail('وضعیت ایستگاه تغییر کرده است. فهرست را تازه کنید.',409);
 return {ticket:id.slice('station:'.length)+'.'+secret,station:safe(id,data),expiresAt};
}
function credential(raw:unknown){
 const match=typeof raw==='string'&&/^([0-9a-f-]{36})\.([0-9a-f]{64})$/i.exec(raw);
 if(!match||!uuid.test(match[1]))return fail('اعتبار اتصال ایستگاه پذیرفته نشد.',401);
 return {key:match[1],id:'station:'+match[1],secret:match[2]};
}
export async function linkStation(body:any){
 const {id,key,secret}=credential(body.ticket),row=await stationRow(id);
 const data:Station|null=row?JSON.parse(row.data):null,now=new Date().toISOString();
 if(!data||!row||data.state==='revoked'||!data.expiresAt||data.expiresAt<=now||data.ticketHash!==await digest(secret))return fail('اجازهٔ نصب منقضی یا قبلاً استفاده شده است. از فهرست ایستگاه‌ها دوباره ادامه دهید.',401);
 const fingerprint=data.pendingDeviceFingerprint||data.device?.fingerprint;
 if(fingerprint)data.device=await attestStationDevice(body.ticket,fingerprint,body.certificate,body.proof);
 const token=randomSecret();delete data.ticketHash;delete data.expiresAt;
 delete data.pendingDeviceFingerprint;delete data.revokedAt;delete data.revokedBy;
 Object.assign(data,{state:'active',linkedAt:data.linkedAt||now,tokenHash:await digest(token)});
 const changed=await storage().prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?').bind(JSON.stringify(data),now,id,kind,row.revision).run();
 if(!changed.meta.changes)fail('اجازهٔ نصب قبلاً مصرف شده است.',409);
 return {station:safe(id,data),token:key+'.'+token,...(data.device?{deviceFingerprint:data.device.fingerprint}:{})};
}
export async function revokeStation(body:any){
 const actor=await stationHr(),id=input(body.id,100),now=new Date().toISOString();
 if(body.action==='remove'){
  if(body.confirmed!==true)return fail('حذف ایستگاه را تأیید کنید.');
  const result=await storage().prepare(`UPDATE flow_entities SET data=json_set(json_remove(data,'$.tokenHash','$.ticketHash','$.expiresAt'),'$.state','revoked','$.removedAt',?,'$.removedBy',?),revision=revision+1,updated=?
   WHERE id=? AND type=? AND json_extract(data,'$.removedAt') IS NULL`).bind(now,actor,now,id,kind).run();
  if(!result.meta.changes&&!(await stationRow(id)))return fail('ایستگاه پیدا نشد.',404);
  return {removed:true,id};
 }
 const result=await storage().prepare(`UPDATE flow_entities SET data=json_set(json_remove(data,'$.tokenHash','$.ticketHash','$.expiresAt'),'$.state','revoked','$.revokedAt',?,'$.revokedBy',?),revision=revision+1,updated=? WHERE id=? AND type=? AND json_extract(data,'$.state')!='revoked'`).bind(now,actor,now,id,kind).run();
 if(!result.meta.changes)fail('ایستگاه فعالی پیدا نشد.',404);return {revoked:true,id};
}
export async function employeeRoster(request:Request){
 await stationHr();
 const id=input(new URL(request.url).searchParams.get('stationId'),100),row=await stationRow(id);
 if(!row||JSON.parse(row.data).state!=='active')fail('ایستگاه فعال پیدا نشد.',404);
 requireFaceEnrollment(JSON.parse(row!.data));
 const today=dayAt();
 const rows=(await storage().prepare(`SELECT id,json_extract(data,'$.memberId') memberId,json_extract(data,'$.name') name, (SELECT revision FROM attendance_faces WHERE member_id=json_extract(data,'$.memberId')) faceRevision FROM flow_entities WHERE type='hr_employee'
 AND json_extract(data,'$.state')='active' AND json_extract(data,'$.start')<=? AND coalesce(nullif(json_extract(data,'$.end'),''),?)>=?
 AND id>? ORDER BY id LIMIT 101`).bind(today,today,today,cursor(request)).all<{id:string;memberId:string;name:string;faceRevision:number|null}>()).results;
 return {people:rows.slice(0,100).map(r=>({id:r.memberId,name:r.name,...(r.faceRevision?{faceRevision:r.faceRevision}:{})})),next:rows.length>100?rows[99].id:null};
}

const enrollmentId=async(stationId:string,memberId:string)=>'station-member:'+await digest(stationId+'|'+memberId);
export async function enrollMember(body:any){
 const actor=await stationHr(),stationId=input(body.stationId,100),memberId=input(body.memberId,220),id=await enrollmentId(stationId,memberId),now=new Date().toISOString(),today=dayAt();
 const db=storage(),data={stationId,memberId,enrolledAt:now,enrolledBy:actor};
 const result=await db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
 SELECT ?,'attendance_station_member',?,1,?,? WHERE EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND json_extract(data,'$.state')='active' AND json_extract(data,'$.faceEnrollment')=1)
 AND EXISTS(SELECT 1 FROM flow_entities WHERE type='hr_employee' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.state')='active'
 AND json_extract(data,'$.start')<=? AND coalesce(nullif(json_extract(data,'$.end'),''),?)>=?)
 ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,revision=flow_entities.revision+1 WHERE flow_entities.type='attendance_station_member'`).bind(id,JSON.stringify(data),now,now,stationId,kind,memberId,today,today,today).run();
 if(!result.meta.changes)fail('ثبت چهره برای این فرد یا ایستگاه مجاز نیست.',409);
 return {enrolled:true};
}
const punchForMember="type='hr_punch' AND json_extract(data,'$.memberId')=?";
const nearbyPunch=`SELECT 1 FROM flow_entities WHERE ${punchForMember} AND (json_extract(data,'$.at') BETWEEN ? AND ? OR json_extract(data,'$.originalAt') BETWEEN ? AND ?)
 UNION ALL SELECT 1 FROM inventory_operations WHERE kind IN ('personnel_field_start','personnel_field_end')
 AND json_extract(payload,'$.stationEvent.memberId')=? AND json_extract(payload,'$.stationEvent.capturedAt') BETWEEN ? AND ?`;
const closedPeriod=`SELECT 1 FROM flow_entities p WHERE p.type='hr_period' AND json_extract(p.data,'$.state')!='draft'
 AND json_extract(p.data,'$.start')<=? AND json_extract(p.data,'$.end')>=?
 AND EXISTS(SELECT 1 FROM json_each(p.data,'$.memberIds') WHERE value=?)
 AND (NOT coalesce(json_extract(p.data,'$.payrollV2'),0) OR EXISTS(SELECT 1 FROM json_each(p.data,'$.work') WHERE key=?))`;
function parseEvent(b:any){
 const id=input(b.id,36),memberId=input(b.memberId,220),at=input(b.at,32);
 if(!uuid.test(id)||!['in','out','auto'].includes(b.direction))fail('شناسه یا جهت تردد معتبر نیست.');
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||new Date(at).toISOString()!==at||Date.parse(at)>Date.now())fail('زمان تردد معتبر نیست؛ ساعت ایستگاه را بررسی کنید.');
 return {id,memberId,at,direction:b.direction as 'in'|'out'|'auto'};
}
// A night shift's after-midnight exit belongs to its starting day, including delayed uploads.
async function workday(memberId:string,at:string,direction:string){
 const db=storage(),instant=Date.parse(at),calendarDay=dayAt(new Date(at)),previous=addDay(calendarDay,-1);
 if(direction==='out'){
  const earlier=await db.prepare(`SELECT data FROM flow_entities WHERE ${punchForMember} AND json_extract(data,'$.at')<? ORDER BY json_extract(data,'$.at') DESC LIMIT 1`).bind(memberId,at).first<{data:string}>();
  if(earlier){
   const p=JSON.parse(earlier.data);
   if(p.direction==='in'&&p.day===previous&&instant-Date.parse(p.at)<86400000)return previous;
  }
 }
 const assignments=(await db.prepare(`SELECT data FROM flow_entities WHERE type='hr_assignment' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.start')<=? AND json_extract(data,'$.end')>=? LIMIT 2`).bind(memberId,previous,previous).all<{data:string}>()).results;
 if(assignments.length!==1)return calendarDay;
 const change=await db.prepare(`SELECT json_extract(data,'$.shiftId') shiftId FROM flow_entities WHERE type='hr_request' AND json_extract(data,'$.kind')='shift' AND json_extract(data,'$.state')='approved' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.start')<=? AND json_extract(data,'$.end')>=? ORDER BY created DESC,id DESC LIMIT 1`).bind(memberId,previous,previous).first<{shiftId:string}>();
 const shift=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='hr_shift'").bind(change?.shiftId||JSON.parse(assignments[0].data).shiftId).first<{data:string}>();
 if(!shift)return calendarDay;
 const d=JSON.parse(shift.data),weekday=new Date(previous+'T12:00Z').getUTCDay(),rule=d.dayRules?.find((r:any)=>r.weekday===weekday)||d;
 const overnight=rule.endTime<rule.startTime&&(rule.working===true||!d.dayRules&&d.weekdays?.includes(weekday));
 return overnight&&instant<=Date.parse(calendarDay+'T'+rule.endTime+':00+03:30')?previous:calendarDay;
}
export async function authenticatedStation(request:Request,body?:unknown,punch?:{event:StationEvent;proof:unknown}){
 const auth=request.headers.get('Authorization');
 if(!auth?.startsWith('Bearer '))return fail('اتصال معتبر ایستگاه لازم است.',401);
 const cred=credential(auth.slice(7)),row=await stationRow(cred.id);
 if(!row)return fail('ایستگاه پیدا نشد.',401);
 const station:Station=JSON.parse(row.data);
 if(station.state!=='active'||station.tokenHash!==await digest(cred.secret))return fail('اتصال این ایستگاه فعال نیست.',401);
 if(station.device){
  if(punch)await verifyDevicePunch(station.device,row.id,punch.event,punch.proof);
  else await verifyDeviceRequest(station.device,row.id,request,body);
 }
 return {row,station};
}
export async function stationConnection(request:Request){
 const {row,station}=await authenticatedStation(request);
 return {station:safe(row.id,station)};
}
type StationEvent=ReturnType<typeof parseEvent>;
async function exhibitionStationReplay(db:D1Database,stationId:string,event:StationEvent){
 const prior=await db.prepare("SELECT kind,actor,payload FROM inventory_operations WHERE id=? AND actor=? AND kind IN ('personnel_field_start','personnel_field_end')").bind(event.id,stationId).first<{kind:string;actor:string;payload:string}>();
 if(!prior)return null;
 const body=JSON.parse(prior.payload),stored=body.stationEvent;
 if(stored?.memberId!==event.memberId||stored.capturedAt!==event.at||stored.direction!==event.direction)return fail('شناسه تردد با رکورد دیگری تداخل دارد.',409);
 return {saved:true,id:event.id,repeated:true,...(event.direction==='auto'?{direction:prior.kind==='personnel_field_start'?'in':'out'}:{})};
}

async function syncExhibitionStation(db:D1Database,row:Row,station:Station,event:StationEvent,eventId:string,eligibleFace:string,faceArgs:string[],nearbyArgs:string[]){
 const day=dayAt();
 if(dayAt(new Date(event.at))!==day)return fail('تردد ایستگاه نمایشگاه باید در همان روز به سرور برسد.',409);
 const [booth,work,member]=await Promise.all([
  db.prepare("SELECT revision,data FROM flow_entities WHERE id=? AND type='booth_event'").bind(eventId).first<{revision:number;data:string}>(),
  db.prepare(`SELECT id,revision,data FROM flow_entities WHERE type='hr_request' AND json_extract(data,'$.kind')='field_work'
   AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.fieldEvent.id')=? AND json_extract(data,'$.start')=?
   ORDER BY CASE WHEN json_extract(data,'$.state') IN ('cancelled','rejected') THEN 1 ELSE 0 END,updated DESC LIMIT 1`).bind(event.memberId,eventId,day).first<Row>(),
  db.prepare("SELECT id,name,email,permissions FROM app_members WHERE id=? AND status='active'").bind(event.memberId).first<{id:string;name:string;email:string;permissions:string}>(),
 ]);
 if(!booth||!member)return fail('رویداد یا حساب فعال غرفه‌دار پیدا نشد.',404);
 const plan=JSON.parse(booth.data);
 if(day<plan.start||day>plan.end||!(plan.manager===member.id||plan.team.includes(member.id)))return fail('برای این فرد و این روز، دسترسی حضور در رویداد وجود ندارد.',403);
 const state=work?JSON.parse(work.data).state:'field_planned';
 const direction=event.direction==='auto'?(state==='field_running'?'out':'in'):event.direction;
 if(direction==='in'&&state!=='field_planned'||direction==='out'&&state!=='field_running')return fail('این مرحله از حضور قبلاً ثبت شده یا آمادهٔ ثبت نیست.',409);
 const guard=db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN
   EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?)
   AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='booth_event' AND revision=?)
   AND EXISTS(${eligibleFace}) AND NOT EXISTS(${nearbyPunch} AND id<>?) THEN guard ELSE 0 END WHERE id=?`)
  .bind(row.id,kind,row.revision,eventId,booth.revision,...faceArgs,...nearbyArgs,event.id,event.id);
 const body={id:event.id,confirmed:true,mode:direction==='in'?'field_start':'field_end',revision:work?.revision||0,
  ...(work?{recordId:work.id}:{eventId,eventRevision:booth.revision})};
 try{
  await applyPersonnel({userId:'local:'+member.id,name:member.name,email:member.email,isAdmin:false,permissions:storedAccessPermissions(member.permissions)},body,
   {id:row.id,name:station.name,capturedAt:event.at,direction:event.direction,eventId,guard});
 }catch(error){
  const replay=await exhibitionStationReplay(db,row.id,event);
  if(replay)return replay;
  if(/CHECK constraint failed|UNIQUE constraint failed/i.test(String(error)))return fail('هم‌زمان اطلاعات حضور تغییر کرد. وضعیت را تازه کنید.',409);
  throw error;
 }
 let followupPending=false;
 if(direction==='out')try{const {syncPersonnelTasks}=await import('./personnel-tasks');await syncPersonnelTasks();}catch{followupPending=true;}
 return {saved:true,id:event.id,repeated:false,followupPending,...(event.direction==='auto'?{direction}:{})};
}
export async function syncPunch(request:Request,b:any){
 const event=parseEvent(b),{id,at,memberId}=event;
 const {row,station}=await authenticatedStation(request,undefined,{event,proof:b.proof}),db=storage();
 const automatic=event.direction==='auto';
 if(station.mode!=='both'&&station.mode!==event.direction)fail('جهت تردد برای این ایستگاه مجاز نیست.',403);
 if(!station.linkedAt||at<station.linkedAt)fail('زمان تردد پیش از اتصال ایستگاه است.',409);
 const boothReplay=station.eventAssignments?.length?await exhibitionStationReplay(db,row.id,event):null;
 if(boothReplay)return boothReplay;
 const checkExisting=async()=>{
  const existing=await db.prepare('SELECT type,data FROM flow_entities WHERE id=?').bind(id).first<{type:string;data:string}>();
  if(!existing)return false;
  const d=JSON.parse(existing.data);
  if(existing.type!=='hr_punch'||d.stationId!==row.id||d.memberId!==memberId||(d.originalAt||d.at)!==at||(automatic?!d.automatic:d.direction!==event.direction||d.automatic))fail('شناسه تردد با رکورد دیگری تداخل دارد.',409);
  return {saved:true,id,repeated:true,...(automatic?{direction:d.direction}:{})};
 };
 const replay=await checkExisting();if(replay)return replay;
 const membershipId=await enrollmentId(row.id,memberId);
 const eligibleFace="SELECT id FROM flow_entities WHERE id=? AND type='attendance_station_member' AND created<=? UNION ALL SELECT member_id FROM attendance_faces WHERE member_id=? AND created<=?";
 const faceArgs=[membershipId,at,memberId,at];
 const membership=await db.prepare(eligibleFace).bind(...faceArgs).first();
 if(!membership)fail('ثبت چهرهٔ این فرد در زمان تردد برای این ایستگاه تأیید نشده است.',403);
 const cooldown=5*60000-1;
 const before=new Date(Date.parse(at)-cooldown).toISOString(),after=new Date(Date.parse(at)+cooldown).toISOString();
 const nearbyArgs=[memberId,before,after,before,after,memberId,before,after];
 if(await db.prepare(nearbyPunch+' LIMIT 1').bind(...nearbyArgs).first())fail('تردد دیگری برای این فرد در فاصله کمتر از پنج دقیقه ثبت شده است.',409);
 const assignment=station.eventAssignments?.findLast(item=>at>=item.from&&(!item.until||at<item.until));
 if(assignment)return syncExhibitionStation(db,row,station,event,assignment.eventId,eligibleFace,faceArgs,nearbyArgs);
 // Match against the last punch before the original instant, including manual
 // registrations and other stations. Late uploads keep their original timestamp.
 const previousPunch=`SELECT id FROM flow_entities WHERE ${punchForMember} AND json_extract(data,'$.at')<? ORDER BY json_extract(data,'$.at') DESC,id DESC LIMIT 1`;
 const last=automatic?await db.prepare(`SELECT id,data FROM flow_entities WHERE id=(${previousPunch})`).bind(memberId,at).first<{id:string;data:string}>():null;
 const prior=last&&JSON.parse(last.data);
 const day=await workday(memberId,at,automatic?'in':event.direction);
 const direction=automatic?(prior?.direction==='in'&&prior.day===day?'out':'in'):event.direction;
 const employee=await db.prepare(`SELECT id,revision FROM flow_entities WHERE type='hr_employee' AND json_extract(data,'$.memberId')=? AND json_extract(data,'$.state')='active' AND json_extract(data,'$.start')<=? AND coalesce(nullif(json_extract(data,'$.end'),''),?)>=? LIMIT 2`).bind(memberId,day,day,day).all<{id:string;revision:number}>();
 if(employee.results.length!==1)fail('پروندهٔ فعال و یکتای پرسنلی برای این روز پیدا نشد.',409);
 const lockArgs=[day,day,memberId,memberId];
 if(await db.prepare(closedPeriod+' LIMIT 1').bind(...lockArgs).first())fail('کارکرد این دوره بسته شده است؛ واحد اداری باید تردد را بررسی کند.',409);
 const now=new Date().toISOString(),actor=row.id,signature=JSON.stringify(event);
 const data={memberId,day,at,direction,...(automatic?{automatic:true}:{}),source:'station',stationId:row.id,stationName:station.name,location:station.location,reference:station.name+' · '+station.location,receivedAt:now,createdBy:actor,createdAt:now,state:'published',history:[{at:now,actor,name:station.name,mode:'station_punch',state:'published'}]};
 // A single batch also serializes with existing payroll close and manual punch commits.
 try{await db.batch([
  db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(id,'personnel_station_punch',signature,actor,now),
  db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?)
   AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='hr_employee' AND revision=?)
   AND EXISTS(${eligibleFace})
   AND NOT EXISTS(${closedPeriod}) AND NOT EXISTS(${nearbyPunch}) ${automatic?"AND coalesce(("+previousPunch+"),'')=?":''} THEN 1 ELSE 0 END WHERE id=?`).bind(row.id,kind,row.revision,employee.results[0].id,employee.results[0].revision,...faceArgs,...lockArgs,...nearbyArgs,...(automatic?[memberId,at,last?.id||'']:[]),id),
  db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'hr_punch',?,1,?,?)").bind(id,JSON.stringify(data),now,now),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(id,actor,id,'personnel_station_punch',JSON.stringify({memberId,day,at,direction}),now)
 ])}catch(e){
  const replay=await checkExisting();if(replay)return replay;
  if(/CHECK constraint failed|UNIQUE constraint failed/i.test(String(e)))fail('هم‌زمان اطلاعات کارکرد تغییر کرد. تردد را دوباره ارسال کنید.',409);
  throw e;
 }
 return {saved:true,id,repeated:false,...(automatic?{direction}:{})};
}

