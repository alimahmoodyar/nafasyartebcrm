import {bindAdminTicket,adminTicketCheck} from '@/lib/station-role-operation';
import {requireAccess,accessResponse,AccessError,checkOrigin} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';
import {boundedBody,firmwareBucket,firmwareFile,firmwareRecord} from '@/lib/firmware-storage';
import {sha256,validateIntelHex} from '@/lib/firmware';

const model='O2-K6T6', chip='STM32F030K6';
const headers={'Cache-Control':'private, no-store'};
const reply=(x:unknown)=>Response.json(x,{headers});
const digest=(s:string)=>sha256(new TextEncoder().encode(s));
function ensure(ok:unknown,msg='مجوز این عملیات را ندارید.',status=403):asserts ok {
 if(!ok)throw new AccessError(msg,status);
}
function fail(e:unknown){return accessResponse(e)??Response.json({error:'پاسخ قطعی دریافت نشد. وضعیت را بررسی کنید.'},{status:503,headers})}
type Release={id:string;version:string;name:string;hash:string;image:string};
type Policy={revision:number;lab:Release[];production:Release|null};
type Task={eraseUid?:string;op:'reflash'|'program'|'connect'|'capture'|'finish'|'gain'|'auto213'|'redo213'|'erase213';index:number;reference:number;gain:number;generation:number;checksum:number;token:number;estimate:number};
const hex213='17eb0fad31114648305044278ff6b60f73c2bc1cd23cfe6422e5043151e5ea4b';
const image213='c1ae11de1dd42be653f7101f89e4d510de91c3c91b3a5bf076c140bdcaf87a15';
const native213=(v:Release)=>v.version==='R2.13'&&v.hash===hex213&&v.image===image213;
type Grant={uid:string;by:string;run:string;revision:number;channel:string;release:Release;expires:number;task:Task};
const stale='مجوز یا نسخه تغییر کرده است. فهرست را تازه کنید.';
const legacy='firmware:187689a8b3e2efd4d70f137c6410b61c0b9d28756edc35a75d5580b6e4c6691e';
const legacyHash='22694124a1c5f0664da7dccce85337a80edaf6246fd07e0b6f2e27d10a0619ca';
const validUid=(s:string)=>typeof s==='string'&&/^[a-f0-9]{24}$/.test(s)&&!/^0+$|^f+$/.test(s);

async function assigned(id:string,role:string,key?:string){
 if(key){const q=adminTicketCheck(id,key);if(await storage().prepare(q.sql).bind(...q.args).first())return true}
 const local=id.startsWith('local:');
 return !!await storage().prepare(`SELECT 1 FROM app_members m JOIN flow_entities a
 ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
 WHERE m.status='active' AND ${local?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
 AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId')=?)`)
 .bind(local?id.slice(6):id,role).first();
}
async function actorFor(role:string){
 const a=await requireAccess();
 ensure(!trainingContext.getStore()&&!a.profileReview&&!a.rolePreview);
 ensure(['admin','technical','board-operator'].includes(role));
 ensure(a.actingRole?role!=='admin'&&a.actingRole.id===role:role==='admin'?a.isAdmin:await assigned(a.userId,role));
 return a;
}
async function policy():Promise<Policy>{
 const r=await storage().prepare("SELECT after FROM access_audit WHERE action='oxygen83_policy' ORDER BY rowid DESC LIMIT 1").first<{after:string}>();
 return r?JSON.parse(r.after).policy:{revision:0,lab:[],production:null};
}
function allowed(p:Policy,channel:string){
 return channel==='lab'?p.lab:channel==='production'&&p.production?[p.production]:[];
}
function compatible(id:string,v:string,hash:string){
 if(v==='R2.13'||hash===hex213)return v==='R2.13'&&hash===hex213&&id!==legacy;
 return id===legacy?v==='R2.1'&&hash===legacyHash:/^R2\.(?:[89]|[1-9]\d+)(?:\.\d+)?$/.test(v)&&hash!==legacyHash;
}
// HN-O2-83 contract: 24 KiB application, K6 mailbox v3, settings above the image.
async function imageHash(bytes:Uint8Array,native:boolean){
 const a=new Uint8Array(0x6000).fill(255),used=new Set<number>();
 let upper=0;
 const err='آدرس یا ساختار HEX با بخش برنامهٔ سنسور سازگار نیست.';
 for(const l of new TextDecoder().decode(bytes).trim().split(/\r?\n/)){
  const kind=parseInt(l.slice(7,9),16),n=parseInt(l.slice(1,3),16),offset=parseInt(l.slice(3,7),16);
  if(kind===4)upper=parseInt(l.slice(9,13),16)*65536;
  else if(kind===0){
   const start=upper+offset-0x08000000;
   ensure(n>0&&start>=0&&start+n<=a.length,err,400);
   for(let j=0;j<n;j++){
    ensure(!used.has(start+j),err,400);used.add(start+j);a[start+j]=parseInt(l.slice(9+j*2,11+j*2),16);
   }
  }else if(kind===5){const x=parseInt(l.slice(9,17),16);ensure(x>=0x08000000&&x<0x08006000,err,400)}
  else ensure(kind===1,err,400);
 }
 const v=new DataView(a.buffer),sp=v.getUint32(0,true),pc=v.getUint32(4,true)-0x08000001;
 ensure(sp>0x20000000&&sp<=0x20000f00&&sp%8===0&&pc>=8&&pc%2===0&&used.has(pc)&&Array.from({length:8},(_,i)=>used.has(i)).every(Boolean),err,400);
 if(native){
  const hash=await sha256(a);
  ensure(hash===image213,'تصویر برنامه با R2.13 تطابق ندارد.',400);
  return hash;
 }
 const tags=new Set([0x52323854,0x33334f32,0x20000f00]);
 for(let i=0;i<=a.length-4;i+=4)tags.delete(v.getUint32(i,true));
 ensure(!tags.size,'شناسه‌های پروتکل کالیبراسیون ۸٫۳ در فایل پیدا نشد.',400);
 return sha256(a);
}
async function load(id:string,hash:string){
 const {data:d}=await firmwareRecord(id),file=await firmwareFile(id);
 ensure(file&&file.sha256===hash&&file.byte_size<=1048576&&d.board===chip&&d.deviceModel===model&&compatible(id,d.version,hash),stale,409);
 const obj=await firmwareBucket().get(file.object_key);
 ensure(obj,'فایل برنامه در دسترس نیست.',409);
 const bytes=await obj.arrayBuffer();
 ensure(bytes.byteLength===file.byte_size&&await sha256(bytes)===hash,stale,409);
 try{validateIntelHex(new Uint8Array(bytes),file.filename)}catch{throw new AccessError('ساختار فایل HEX معتبر نیست.',400)}
 const release:Release={id,version:d.version,name:d.name,hash,image:id===legacy?'':await imageHash(new Uint8Array(bytes),hash===hex213)};
 return {bytes,release};
}
const exists=(p:Policy,g:Grant)=>p.revision===g.revision&&allowed(p,g.channel).some(v=>v.id===g.release.id&&v.hash===g.release.hash&&v.image===g.release.image);
async function audit(id:string,actor:string,target:string,action:string,info:unknown,revision?:number){
 const sql=`INSERT INTO access_audit(id,actor,target,action,after,at)
 SELECT ?,?,?,?,?,? WHERE 1 ${revision===undefined?'':"AND NOT EXISTS(SELECT 1 FROM access_audit WHERE id=?)"}
 ON CONFLICT(id) DO NOTHING RETURNING id`;
 const args=[id,actor,target,action,JSON.stringify(info),new Date().toISOString()];
 if(revision!==undefined)args.push('o83-policy:'+(revision+1));
 ensure(await storage().prepare(sql).bind(...args).first(),'درخواست قبلاً مصرف شده یا مجوز تغییر کرده است.',409);
}
// Count distinct sensors, never downloads or grants. An old auto213 event
// proves calibration only. Use station timestamps for delayed receipts.
async function productionSummary(q:URLSearchParams,skip:number){
 const from=q.get('from')||'',to=q.get('to')||'',operator=(q.get('operator')||'').trim();
 const date=(s:string)=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 ensure(date(from)&&date(to)&&from<=to&&Date.parse(to)-Date.parse(from)<366*86400000&&operator.length<=120,'بازهٔ تاریخ را تا ۳۶۶ روز انتخاب کنید.',400);
 const rows=await storage().prepare(`WITH events AS (
  SELECT a.rowid AS seq,a.actor,a.target AS uid,coalesce(json_extract(a.after,'$.by'),a.actor) AS name,
   coalesce(json_extract(a.after,'$.performedAt'),a.at) AS stamp,
   json_extract(a.after,'$.op') AS op,coalesce(json_extract(a.after,'$.status'),'unknown') AS status
  FROM access_audit a
  WHERE a.action IN ('oxygen83_result','oxygen83_start') AND json_extract(a.after,'$.channel')='production'
  AND (a.action='oxygen83_result' OR NOT EXISTS(SELECT 1 FROM access_audit r WHERE r.id='o83-result:'||substr(a.id,11)))
 ), scoped AS (
  SELECT *,date(stamp,'+210 minutes') AS day,
   op IN ('program','reflash','erase213','install213') AS writing,
   op IN ('auto213','redo213','finish') AS calibrating
  FROM events WHERE date(stamp,'+210 minutes') BETWEEN ? AND ?
   AND op IN ('program','reflash','erase213','install213','auto213','redo213','finish')
   AND instr(name,?)>0
 ), ranked AS (
  SELECT *,row_number() OVER(PARTITION BY uid ORDER BY julianday(stamp) DESC,seq DESC) AS last
  FROM scoped
 ), buckets AS (
  SELECT *,0 AS total FROM ranked UNION ALL SELECT *,1 FROM ranked
 )
 SELECT total,CASE WHEN total=0 THEN day END AS day,CASE WHEN total=0 THEN max(name) END AS name,
  count(distinct uid) AS sensors,
  count(distinct CASE WHEN writing AND status='ok' THEN uid END) AS programmed,
  count(distinct CASE WHEN writing AND status='failed' THEN uid END) AS failed,
  count(distinct CASE WHEN calibrating AND status='ok' THEN uid END) AS calibrated,
  count(distinct CASE WHEN last=1 AND NOT (calibrating AND status='ok') AND NOT (writing AND status='failed') THEN uid END) AS unfinished
 FROM buckets GROUP BY total,CASE WHEN total=0 THEN actor END,CASE WHEN total=0 THEN day END
 ORDER BY total DESC,day DESC,name,CASE WHEN total=0 THEN actor END LIMIT 21 OFFSET ?`)
 .bind(from,to,operator,skip===0?0:skip+1).all<{total:number}>();
 const list=rows.results.slice();
 const totals=skip===0?list.shift():undefined;
 return reply({from,to,totals,items:list.slice(0,19),more:list.length>19});
}
export async function GET(req:Request){
 try{
  const q=new URL(req.url).searchParams,role=q.get('role')||'';
  const user=await actorFor(role);
  const p=await policy();
  const skip=Number(q.get('offset')||0);
  ensure(Number.isSafeInteger(skip)&&skip>=0&&skip<=100000,'صفحه نامعتبر است.',400);
  if(q.has('summary')){
   ensure(role==='admin');
   return await productionSummary(q,skip);
  }
  if(q.has('history')){
   const uid=q.get('uid')||'';
   ensure(!uid||validUid(uid),'شناسهٔ کامل سنسور را وارد کنید.',400);
   const actions=role==='board-operator'||uid?"'oxygen83_result','oxygen83_start'":"'oxygen83_policy','oxygen83_result','oxygen83_start'";
   const rows=await storage().prepare(`SELECT a.rowid,a.action,a.at,a.after,a.target,a.actor,
     (SELECT after FROM access_audit WHERE id='o83-report:'||a.id) AS report FROM access_audit a
     WHERE action IN (${actions}) ${uid?'AND target=?':''}
     AND (action!='oxygen83_start' OR NOT EXISTS(SELECT 1 FROM access_audit r WHERE r.id='o83-result:'||substr(a.id,11)))
     ORDER BY rowid DESC LIMIT 21 OFFSET ?`).bind(...(uid?[uid,skip]:[skip])).all<{rowid:number;action:string;at:string;after:string;target:string;actor:string;report:string|null}>();
   return reply({more:rows.results.length>20,items:rows.results.slice(0,20).map(r=>{
    const {by,version,hash,channel,op,gain,points,status,detail,performedAt}=JSON.parse(r.after);
    return {id:r.rowid,uid:r.target,at:performedAt||r.at,by,version,hash,channel,op,gain,points,status:status||'نامشخص',detail,
     canReport:role==='board-operator'&&user.userId===r.actor&&status==='ok'&&channel==='lab'&&isProgramming(op)&&!r.report,
     report:r.report?JSON.parse(r.report):undefined};
   })});
  }
  if(role==='board-operator')return reply({policy:p});
  const rows=await storage().prepare(`SELECT r.id,json_extract(r.payload,'$.name') AS name,json_extract(r.payload,'$.version') AS version,f.sha256 AS hash,
   (SELECT after FROM access_audit t WHERE t.action='oxygen83_test' AND t.target=r.id AND json_extract(t.after,'$.hash')=f.sha256 ORDER BY t.rowid DESC LIMIT 1) AS test
   FROM records r LEFT JOIN firmware_files f ON r.id=f.version_id WHERE r.kind='firmware'
   AND json_extract(r.payload,'$.board')=? AND json_extract(r.payload,'$.deviceModel')=?
   ORDER BY r.created DESC,r.id LIMIT 21 OFFSET ?`).bind(chip,model,skip).all<Release & {test:string|null}>();
  return reply({policy:p,more:rows.results.length>20,items:rows.results.slice(0,20).map(r=>({...r,test:r.test?JSON.parse(r.test):undefined,eligible:!!r.hash&&compatible(r.id,r.version,r.hash)}))});
 }catch(e){return fail(e)}
}

function isProgramming(op:string){return op==='program'||op==='reflash'}
function validTask(t:Task,uid:string,v:Release,channel:string){
 if(v.version==='R2.13'||v.hash===hex213){
  return native213(v)&&channel==='production'&&!!t&&(
   t.op==='erase213'?t.eraseUid===uid&&Object.keys(t).length===2:
   (t.op==='auto213'||t.op==='redo213')&&Object.keys(t).length===1);
 }
 if(t?.op==='reflash')return t.eraseUid===uid;
 if(t?.eraseUid!==undefined)return false;
 if(!t||!['program','connect','capture','finish','gain'].includes(t.op))return false;
 if(t.op==='program'||t.op==='connect')return true;
 if(![t.generation,t.token,t.checksum].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffffff))return false;
 if(t.op==='capture')return [0,1,2].includes(t.index)&&Number.isInteger(t.reference)&&(t.index===0?t.reference>=1800&&t.reference<=2300:t.reference>=8000&&t.reference<=9800);
 return Number.isInteger(t.gain)&&t.gain>=900&&t.gain<=1100&&Number.isFinite(t.estimate)&&t.estimate>=20.8&&t.estimate<=98;
}
// The browser hands a short-lived sealed challenge to the local service.
// Only the service can redeem it. The shift is held in the live pipe only.
const shiftSeconds=8*3600;
const uuid213=(s:string)=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
type Shift={shift:true;run:string;release:Release;by:string;revision:number;expires:number;roleEnd?:number};
async function shiftStation(key:string,actor:string,g:Shift,uid:string,action:string,code:string){
 ensure(native213(g.release));
 const db=storage(),sid='o213-session:'+key;
 const current=async()=>{
  const p=await policy(),v=p.production;
  return !!v&&v.id===g.release.id&&native213(v)&&p.revision===g.revision&&await assigned(actor,'board-operator',key);
 };
 if(action==='prepare213'){
  const req=JSON.parse(code);
  ensure(req.run===g.run&&g.expires>Date.now()&&await current());
  // A verified, protected local copy needs only the matching approved digest.
  let file:string|null=null;
  if(req.cached!==hex213){
   const {bytes,release}=await load(g.release.id,hex213);
   ensure(native213(release));
   const data=new Uint8Array(bytes);
   let raw='';
   for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
   file=btoa(raw);
  }
  ensure(g.expires>Date.now()&&await current());
  const now=Date.now();
  const seconds=Math.min(shiftSeconds,Math.floor(((g.roleEnd??now+shiftSeconds*1000)-now)/1000));
  ensure(seconds>0,stale,409);
  const until=now+seconds*1000;
  await audit(sid,actor,model,'oxygen213_session',{run:g.run,seconds,until,download:!!file},g.revision);
  return reply({run:g.run,channel:'production',by:g.by,seconds,hash:hex213,image:image213,file});
 }
 const session=await db.prepare("SELECT after FROM access_audit WHERE id=? AND actor=? AND action='oxygen213_session'").bind(sid,actor).first<{after:string}>();
 ensure(session);
 if(action==='status213'){
  ensure(code===g.run);
  return reply({active:JSON.parse(session.after).until>Date.now()&&await current()});
 }
 // Offline results remain deliverable after expiry. This path can never
 // return an image, authorize a device or replace a stored outcome.
 ensure(action==='receipt'&&validUid(uid));
 const r=JSON.parse(code);
 ensure(uuid213(r.job)&&['install213','erase213','auto213','redo213'].includes(r.op));
 ensure(['ok','unknown','failed'].includes(r.status)&&typeof r.detail==='string'&&r.detail.length<=500);
 ensure(Number.isSafeInteger(r.elapsed)&&r.elapsed>=0&&r.elapsed<JSON.parse(session.after).seconds*1000);
 ensure(typeof r.performedAt==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.performedAt)
  &&Number.isFinite(Date.parse(r.performedAt))&&new Date(r.performedAt).toISOString()===r.performedAt);
 const cal=r.op==='auto213'||r.op==='redo213';
 ensure(cal&&r.status==='ok'?JSON.stringify(r.points)==='[2100,9600]':r.points==null);
 const rid='o213-result:'+key+':'+r.job+(cal?':cal':':install');
 const record={firmware:g.release.id,by:g.by,version:g.release.version,hash:hex213,channel:'production',op:r.op,run:r.job,
  shift:g.run,performedAt:r.performedAt,elapsed:r.elapsed,status:r.status,detail:r.detail,points:r.points??null};
 const prior=await db.prepare("SELECT target,after FROM access_audit WHERE id=?").bind(rid).first<{target:string;after:string}>();
 if(prior)ensure(prior.target===uid&&prior.after===JSON.stringify(record),stale,409);
 else await audit(rid,actor,uid,'oxygen83_result',record);
 return reply({ok:true});
}
async function station(key:string,uid:string,action:string,code:string){
 const db=storage();
 const row=await db.prepare("SELECT actor,after FROM access_audit WHERE id=? AND action='oxygen83_issue'").bind('o83-grant:'+key).first<{actor:string;after:string}>();
 ensure(row);
 const g:Grant|Shift=JSON.parse(row.after);
 if('shift' in g)return shiftStation(key,row.actor,g,uid,action,code);
 ensure(g.uid===uid&&validUid(uid)&&validTask(g.task,uid,g.release,g.channel));
 const native=native213(g.release);
 const base={firmware:g.release.id,by:g.by,version:g.release.version,hash:g.release.hash,channel:g.channel,op:g.task.op,run:g.run};
 if(action==='receipt'){
  // A station may report an already consumed operation even after revocation.
  ensure((native||g.expires+180000>=Date.now())&&await db.prepare("SELECT 1 FROM access_audit WHERE id=? AND target=?").bind('o83-start:'+key,uid).first());
  const r=JSON.parse(code);
  ensure(['ok','failed','partial','unknown'].includes(r.status)&&typeof r.detail==='string'&&r.detail.length<=500);
  if(native){
   ensure(r.stage===undefined);
   const success=r.status==='ok', calibrated=success&&g.task.op!=='erase213';
   ensure(r.status!=='partial'&&r.gain==null&&(calibrated?
    Array.isArray(r.points)&&r.points.length===2&&r.points[0]===2100&&r.points[1]===9600:r.points==null));
   if(success)ensure(await db.prepare("SELECT 1 FROM access_audit WHERE id=? AND target=?").bind('o83-image:'+key,uid).first());
   const record={...base,status:r.status,detail:r.detail,points:r.points};
   const receiptId='o83-result:'+key;
   const prior=await db.prepare("SELECT after FROM access_audit WHERE id=?").bind(receiptId).first<{after:string}>();
   if(prior)ensure(prior.after===JSON.stringify(record),stale,409);
   else await audit(receiptId,row.actor,uid,'oxygen83_result',record);
   return reply({ok:true});
  }
  if(r.status==='ok'&&['finish','gain'].includes(g.task.op)){
   ensure(r.gain===g.task.gain&&Array.isArray(r.points)&&r.points.length===3&&r.points.every((x:number,i:number)=>Number.isInteger(x)&&x>=1800&&x<=9800&&(!i||x>r.points[i-1])));
  }
  ensure((r.points==null||Array.isArray(r.points)&&r.points.length===3&&r.points.every(Number.isSafeInteger))&&(r.gain==null||Number.isSafeInteger(r.gain)));
  await audit('o83-result:'+key,row.actor,uid,'oxygen83_result',{...base,status:r.status,detail:r.detail,gain:r.gain,points:r.points});
  return reply({ok:true});
 }
 ensure(g.expires>Date.now()&&exists(await policy(),g)&&await assigned(row.actor,'board-operator',key));
 if(action==='image'){
  ensure((native||isProgramming(g.task.op))&&await db.prepare('SELECT 1 FROM access_audit WHERE id=?').bind('o83-start:'+key).first());
  const {bytes,release}=await load(g.release.id,g.release.hash);
  ensure(release.image===g.release.image&&release.version===g.release.version&&g.expires>Date.now()&&await assigned(row.actor,'board-operator',key));
  await audit('o83-image:'+key,row.actor,uid,'oxygen83_download',base,g.revision);
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream'}});
 }
 ensure(action==='authorize'&&code===g.run);
 const file=await firmwareFile(g.release.id);
 ensure(file?.sha256===g.release.hash,stale,409);
 await audit('o83-start:'+key,row.actor,uid,'oxygen83_start',base,g.revision);
 return reply({...g.task,hash:g.release.hash,image:g.release.image,uid,run:g.run,channel:g.channel});
}
export async function POST(req:Request){
 try{
  ensure(!trainingContext.getStore());
  const data=JSON.parse(new TextDecoder().decode(await boundedBody(req,8192)));
  const bearer=req.headers.get('authorization');
  if(bearer){
   ensure(!req.headers.has('origin')&&/^Bearer [a-f0-9]{64}$/.test(bearer));
   return await station(await digest(bearer.slice(7)),data.uid,data.action,data.code);
  }
  checkOrigin(req);
  const {role,channel,id,hash,revision,action}=data;
  const a=await actorFor(role),p=await policy();
  if(action==='report'){
   const {job,uid,verdict}=data;
   const note=typeof data.note==='string'?data.note.trim():'';
   ensure(role==='board-operator'&&Number.isSafeInteger(job)&&job>0&&validUid(uid));
   ensure(['pass','fail','review'].includes(verdict)&&note.length<=400&&(note||verdict==='pass'),'برای رد یا بررسی مجدد توضیح وارد کنید.',400);
   const row=await storage().prepare("SELECT id,after FROM access_audit WHERE rowid=? AND actor=? AND target=? AND action='oxygen83_result'").bind(job,a.userId,uid).first<{id:string;after:string}>();
   ensure(row);
   const r=JSON.parse(row.after);
   ensure(r.channel==='lab'&&r.status==='ok'&&isProgramming(r.op)&&r.hash===hash&&r.firmware);
   const report={uid,hash,verdict,note,by:a.name,at:new Date().toISOString()};
   await audit('o83-report:'+row.id,a.userId,r.firmware,'oxygen83_test',report);
   return reply({ok:true});
  }
  ensure(['lab','production'].includes(channel)&&typeof id==='string'&&/^firmware:[a-f0-9]{64}$/.test(id)&&typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash));
  ensure(p.revision===revision,stale,409);
  const selected=allowed(p,channel).find(v=>v.id===id&&v.hash===hash);
  if(action==='approve'||action==='revoke'){
   ensure(role==='admin'||role==='technical'&&channel==='production');
   ensure(data.confirm===true&&(channel==='lab'||id!==legacy));
   ensure(action==='approve'?!selected:!!selected,stale,409);
   const v=selected||(await load(id,hash)).release;
   if(channel==='lab'){
    p.lab=p.lab.filter(x=>x.id!==id);
    if(!selected)p.lab.push(v);
    ensure(p.lab.length<=20,'ابتدا مجوزهای آزمایشی قدیمی را لغو کنید.',409);
   }else p.production=selected?null:v;
   p.revision++;
   await audit('o83-policy:'+p.revision,a.userId,model,'oxygen83_policy',{policy:p,by:a.name,channel,op:action,version:v.version,hash:v.hash,status:'ok'},revision);
   return reply({policy:p});
  }
  const {agent,uid,run,task}=data;
  const shift=action==='shift213';
  ensure((shift||action==='issue')&&role==='board-operator'&&selected&&id!==legacy&&data.confirm===true);
  ensure(typeof agent==='string'&&/^[89a-f][a-f0-9]{510}[13579bdf]$/.test(agent));
  if(shift)ensure(channel==='production'&&native213(selected)&&uuid213(run)&&!task&&!uid);
  else{
   ensure(task&&Object.keys(task).every(k=>['op','index','reference','gain','estimate','generation','checksum','token','eraseUid'].includes(k)));
   ensure(validUid(uid)&&typeof run==='string'&&/^[a-f0-9-]{36}$/.test(run)&&validTask(task,uid,selected,channel));
  }
  const target=shift?run.replaceAll('-','').slice(0,24):uid;
  const secret=await digest(crypto.randomUUID()+crypto.randomUUID()),key=await digest(secret);
  const pub=await crypto.subtle.importKey('jwk',{kty:'RSA',n:btoa(String.fromCharCode(...Uint8Array.from(agent.match(/../g)!,x=>parseInt(x,16)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),e:'AQAB'},{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  const envelope=await crypto.subtle.encrypt({name:'RSA-OAEP'},pub,new TextEncoder().encode([secret,target,native213(selected)?'oxygen213':'oxygen83'].join('|')));
  await bindAdminTicket(a,key);
  let roleEnd:number|undefined;
  if(shift&&a.actingRole){
   // Temporary administrator operation cannot outlive its existing four-hour selection.
   const selection=await storage().prepare("SELECT at FROM access_audit WHERE id=? AND actor=? AND action='select_profile'").bind(a.actingRole.selection,a.userId).first<{at:string}>();
   ensure(selection);
   roleEnd=Date.parse(selection.at)+14400000;
   ensure(roleEnd>Date.now());
  }
  const g:Grant|Shift=shift?{shift:true,run,by:a.name,revision,release:selected,expires:Date.now()+90000,roleEnd}:{by:a.name,uid,run,channel,revision,release:selected,expires:Date.now()+90000,task};
  await audit('o83-grant:'+key,a.userId,shift?model:uid,'oxygen83_issue',g,revision);
  return reply({envelope:btoa(String.fromCharCode(...new Uint8Array(envelope)))});
 }catch(e){return fail(e)}
}
