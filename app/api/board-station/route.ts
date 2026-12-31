import {type ChipReview,reviews,swapRange,swapLock,heldBySwap,releasable} from '@/lib/board-chip-review';
import {parseCalendarDay} from '@/lib/persian-date';
import {reserveSerials} from '@/lib/reserve-serials';
import {deviceLabels,resolveBoardLink} from '@/lib/registered-board';
import {boardActivationOrigin} from '@/lib/service-device-contract';
import {bindAdminTicket,adminTicketCheck} from '@/lib/station-role-operation';
import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {firmwareBucket,firmwareFile,firmwareRecord,boundedBody} from '@/lib/firmware-storage';
import {trainingContext} from '@/lib/training-context';
import {sha256,validateIntelHex} from '@/lib/firmware';
import {matchesBoard,testedReleases,labReleases,stationProtocol} from '@/lib/board-station';
import {activationFromValidatedDigits} from '@/lib/activation-code';

type Job={ticket_hash:string;protocol:string,operator:string;id:number,body:string,firmware_id:string,file_hash:string,uid:string|null,code:string|null,expires:number};
function boardSerial(id:number,body:string,protocol:string){
 if(protocol===stationProtocol){
  requireThat(/^[0-9]{6}$/.test(body)&&body!=='000000','سریال شش‌رقمی دستگاه معتبر نیست.');
  return body;
 }
 if(!Number.isSafeInteger(id)||id<1||id>99999)throw new AccessError('شمارهٔ سریال معتبر در دسترس نیست.',409);
 return String(id).padStart(5,'0');
}
const headers={'Cache-Control':'private, no-store'};
const reply=(data:unknown)=>Response.json(data,{headers});
const digest=(token:string)=>sha256(new TextEncoder().encode(token));
function requireThat(ok:unknown,msg:string,status=409):asserts ok {if(!ok)throw new AccessError(msg,status)}
// A real operator authorizes each order. The service key binds its sealed ticket.

async function seal(data:Record<string,string>,secret:string,prior?:string){
 const {agent,chip,memory}=data;
 requireThat(/^[89a-f][a-f0-9]{510}[13579bdf]$/.test(agent)&&/^[a-f0-9]{24}$/.test(chip)&&!/^0+$|^f+$/.test(chip)&&['keep','erase'].includes(memory),'اتصال برد و نسخهٔ ایستگاه ویندوز را بررسی کنید.',400);
 const fingerprint=await digest(agent);
 const bytes=Uint8Array.from(agent.match(/../g)!,x=>parseInt(x,16));
 const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),e:'AQAB'}, {name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const mode=prior?'retry:'+prior:memory;
 const sealed=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},key,new TextEncoder().encode([secret,chip,mode].join('|'))))));
 return {sealed,fingerprint};
}
function roleCheck(userId:string,role:string,ticket?:string){
 const member=userId.startsWith('local:');
 const sql=`SELECT 1 FROM app_members m
 JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
 WHERE m.status='active' AND ${member?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
 AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId')=?)`;
 const args=[member?userId.slice(6):userId,role];
 if(ticket&&role==='board-operator'){
  const grant=adminTicketCheck(userId,ticket);
  return {sql:sql+' UNION ALL '+grant.sql,args:args.concat(grant.args)};
 }
 return {sql,args};
}
async function hasRole(userId:string,role:string,ticket?:string){
 const check=roleCheck(userId,role,ticket);
 const found=await storage().prepare(check.sql).bind(...check.args).first();
 return !!found;
}
async function actorFor(role:string){
 const actor=await requireAccess();
 requireThat(!actor.profileReview&&!actor.rolePreview&&!trainingContext.getStore(),'این عملیات فقط در حساب واقعی نقش مجاز است.',403);
 requireThat(role==='admin'?actor.isAdmin:actor.actingRole?actor.actingRole.id===role:await hasRole(actor.userId,role),'نقش لازم برای این عملیات به حساب شما واگذار نشده است.',403);
 return actor;
}
// 0046 already has a unique ticket_hash on each order. Without the 0047
// columns, mark sealed tickets explicitly and consume them in the UID update.
// Never accept an unmarked legacy hash without a station binding. Keep tagged
// tickets readable across a later schema upgrade (including offline receipts).
async function hasColumns(table:'board_station_jobs'|'board_station_lab'|'board_station_policy'){
 const columns=table==='board_station_policy'?'protocol':'station_key,delivered_at';
 try{
  await storage().prepare(`SELECT ${columns} FROM ${table} LIMIT 0`).first();
  return true;
 }catch(error){
  if(/no such column: (station_key|delivered_at|protocol)\b/i.test(String(error)))return false;
  throw error;
 }
}
async function deliveryFor(table:'board_station_jobs'|'board_station_lab'){
 const full=await hasColumns(table);
 const sent=(prefix='')=>`(${full?prefix+'delivered_at IS NOT NULL OR ':''}${prefix}ticket_hash GLOB 'sent:*')`;
 return {
  sent,
  columns:full?',station_key':'',
  value:full?',?':'',
  renewal:full?'station_key=?,delivered_at=NULL,':'',
  issue:(hash:string,fingerprint:string)=>full?[hash,fingerprint]:['sealed:'+hash],
  lookup:full?(table==='board_station_jobs'?'(ticket_hash IN (?,?) OR (ticket_hash IN (?,?) AND station_key IS NOT NULL))':'(ticket_hash IN (?,?) OR (ticket_hash=? AND station_key IS NOT NULL))'):'ticket_hash IN (?,?)',
  keys:(hash:string)=>full?['sealed:'+hash,'sent:'+hash,hash,...(table==='board_station_jobs'?['retry:'+hash]:[])]:['sealed:'+hash,'sent:'+hash],
  mark:full?'delivered_at=?':'ticket_hash=?',
  delivered:(hash:string,time:number)=>full?time:'sent:'+hash
 };
}

// One immutable receipt per interrupted run. Only the local service holding the
// previous ticket may consume the acknowledgement. No ticket leaves the service.
const reference=(hash:string)=>digest('hn-interrupted-v1:'+hash);
const retryId=(key:string)=>'board-recovery:'+key;
const chipHold=(uid:string)=>'board-erase:'+uid;
const serialHold=(body:string)=>'board-retry:'+body;
type Interrupted={body:string;uid:string;station:string;operator:string;firmware:string;sha256:string;issued:number;delivered:number};
async function recovered(ref:string){
 const entry=await storage().prepare("SELECT payload FROM inventory_operations WHERE id=? AND kind='board_interrupted'").bind(retryId(ref)).first<{payload:string}>();
 return entry?JSON.parse(entry.payload) as Interrupted:null;
}
async function returnToQueue(data:Record<string,string>,user:string,now:number){
 const {ref,agent}=data;
 let body=data.body;
 requireThat(data.confirm==='return'&&(!body||/^[0-9]{6}$/.test(body))&&/^[a-f0-9]{64}$/.test(ref)&&/^[a-f0-9]{512}$/.test(agent),'سریال سفارش ناتمام و واسط را بررسی کنید.',400);
 const db=storage(),station=await digest(agent),saved=await recovered(ref);
 const mismatch='این سریال با سفارش ناتمام همین ایستگاه مطابقت ندارد. سوابق تولید را بررسی کنید.';
 if(saved){
  body||=saved.body;
  requireThat(saved.body===body&&saved.station===station,mismatch);
  return reply({body,returned:true});
 }
 requireThat(await hasColumns('board_station_jobs'),'برای بازیابی، ثبت شناسهٔ ایستگاه روی سرور لازم است.');
 if(!body){
  // The trusted station returns only a one-way reference. A previous client
  // may have no reference index, so also check its recent delivered tickets.
  const refRow=await db.prepare("SELECT json_extract(payload,'$.body') body FROM inventory_operations WHERE id=? AND kind='board_reference'").bind('board-ref:'+ref).first<{body:string}>();
  if(refRow)body=refRow.body;
  else{
   const recent=await db.prepare(`SELECT body,ticket_hash FROM board_station_jobs WHERE station_key=? AND protocol=?
    AND code IS NULL AND failure IS NULL AND delivered_at IS NOT NULL ORDER BY issued_at DESC LIMIT 10`).bind(station,stationProtocol).all<{body:string;ticket_hash:string}>();
   for(const candidate of recent.results)if(await reference(candidate.ticket_hash.replace(/^retry:/,''))===ref){body=candidate.body;break}
  }
 }
 requireThat(body,mismatch);
 const swap=await activeSwap(body,now);
 if(swap?.state==='sent'&&swap.ticket&&swap.station===station&&await reference(swap.ticket)===ref){
  const event:Interrupted={body,station,uid:swap.uid,operator:swap.requester,firmware:swap.firmware,sha256:swap.sha256,issued:swap.issued!,delivered:swap.sent!};
  await transition(swap,{...swap,state:'failed',finished:now},user,now,[
   db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_interrupted',?,?,?,1)")
    .bind(retryId(ref),JSON.stringify(event),user,new Date(now).toISOString()),
   holdAfterSwap(swap.uid,swap,now),unlockSwap(swap)
  ]);
  return reply({body,returned:true});
 }
 const job=await db.prepare(`SELECT id,body,uid,operator,firmware_id,file_hash,issued_at,delivered_at,ticket_hash
  FROM board_station_jobs WHERE body=? AND protocol=? AND station_key=? AND uid IS NOT NULL
  AND delivered_at IS NOT NULL AND code IS NULL AND recorded_at IS NULL AND failure IS NULL`)
  .bind(body,stationProtocol,station).first<Pick<Job,'id'|'uid'|'operator'|'ticket_hash'|'file_hash'|'firmware_id'>&{issued_at:number;delivered_at:number}>();
 requireThat(job&&job.uid&&await reference(job.ticket_hash.replace(/^retry:/,''))===ref,mismatch);
 const event:Interrupted={body,station,uid:job.uid,operator:job.operator,firmware:job.firmware_id,sha256:job.file_hash,issued:job.issued_at,delivered:job.delivered_at};
 const at=new Date(now).toISOString();
 // guard=0 aborts the whole batch if a valid receipt won the race.
 const hold=(id:string)=>db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_erase_hold',?,?,?,1)
  ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`).bind(id,JSON.stringify({ref,body}),user,at);
 try{
  await db.batch([
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    VALUES(?,'board_interrupted',?,?,?,EXISTS(SELECT 1 FROM board_station_jobs WHERE id=? AND ticket_hash=? AND uid=?
    AND code IS NULL AND recorded_at IS NULL AND failure IS NULL AND station_key=? AND delivered_at IS NOT NULL))`)
    .bind(retryId(ref),JSON.stringify(event),user,at,job.id,job.ticket_hash,job.uid,station),
   db.prepare(`UPDATE board_station_jobs SET uid=NULL,ticket_hash=?,expires=0,failure='returned',delivered_at=NULL
    WHERE id=? AND ticket_hash=? AND code IS NULL AND recorded_at IS NULL`).bind('returned:'+ref,job.id,job.ticket_hash),
   hold(chipHold(job.uid)),hold(serialHold(body))
  ]);
 }catch(e){
  if(/constraint|inventory_operation_guard/i.test(String(e)))throw new AccessError('وضعیت سفارش تغییر کرد. دوباره سوابق را بخوانید.',409);
  throw e;
 }
 return reply({body,returned:true});
}

// Serial assignment is a short lease. Its opaque id is checked again at issue.
// A sent job never ages into this queue. Only a verified failure/return does.
async function pickRetry(product:string,requestId:string,user:string,agent:string,now:number,active:Awaited<ReturnType<typeof policy>>,resume:boolean){
 const db=storage();
 requireThat(/^[a-f0-9-]{36}$/.test(requestId),'شناسهٔ درخواست معتبر نیست.',400);
 if(!await hasColumns('board_station_jobs'))return null;
 const station=agent?await digest(agent):'',lease='queue:'+await digest(requestId),id='board-pick:'+requestId;
 const eligible=`j.protocol='HN-SWD-2' AND j.code IS NULL AND j.recorded_at IS NULL
  AND (j.failure IN ('returned','verification') OR (j.expires<=? AND j.delivered_at IS NULL AND j.uid IS NULL
   AND j.ticket_hash NOT GLOB 'sent:*' AND (j.failure IS NULL OR j.failure='queued')))`;
 // Old runs have no source. Only consider aged single reservations with no job,
 // no device and no activation. Keep explicit serial batches out of the station.
 const unused=`json_extract(r.payload,'$.count')=1
  AND coalesce(json_extract(r.payload,'$.source'),'board-station')='board-station'
  AND (r.created<=? OR (r.actor=? AND json_extract(r.payload,'$.stationKey')=? AND ?!=''))
  AND NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND (id='device:'||s.serial OR json_extract(payload,'$.code')=s.serial))
  AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=s.serial)
  AND NOT EXISTS(SELECT 1 FROM board_station_lab WHERE body=s.serial)
  AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.deviceSetSerial')=s.serial
   UNION ALL SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.setSerial')=s.serial
   UNION ALL SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.serial')=s.serial)`;
 const idleArgs=[new Date(now-600000).toISOString(),user,station,station];
 const selection=`FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id LEFT JOIN board_station_jobs j ON j.body=s.serial
   WHERE s.product_id=? AND r.product_id=s.product_id AND json_extract(r.payload,'$.serialGeneration')='HN-SWD-2'
   AND s.serial GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]' AND s.serial!='000000'`;
 for(let attempt=0;attempt<5;attempt++){
  const prior=await db.prepare("SELECT actor,payload FROM inventory_operations WHERE id=? AND kind='board_pick'").bind(id).first<{actor:string;payload:string}>();
  if(prior){
   const saved=JSON.parse(prior.payload);
   requireThat(prior.actor===user&&saved.station===station&&saved.product===product&&await db.prepare(
    "SELECT 1 FROM board_station_jobs WHERE body=? AND ticket_hash=? AND expires>?").bind(saved.body,lease,now).first(),'رزرو قبلی معتبر نیست. درخواست تازه بزنید.');
   return {body:saved.body as string,claim:requestId,unused:!!saved.unused};
  }
  if(await db.prepare("SELECT 1 FROM serial_runs WHERE id=?").bind(requestId).first())return null;
  if(resume&&station){
   // A closed form must not leave the operator skipping their own live lease.
   const open=await db.prepare(`SELECT substr(i.id,12) claim,j.body,json_extract(i.payload,'$.unused') unused
    FROM board_station_jobs j JOIN serial_reservations s ON s.serial=j.body
    JOIN inventory_operations i ON i.kind='board_pick' AND i.id>='board-pick:' AND i.id<'board-pick;'
      AND json_extract(i.payload,'$.body')=j.body AND json_extract(i.payload,'$.lease')=j.ticket_hash
    WHERE j.station_key=? AND j.failure='queued' AND j.expires>? AND s.product_id=? AND i.actor=?
     AND j.code IS NULL AND j.uid IS NULL AND j.delivered_at IS NULL
    ORDER BY j.issued_at,j.id LIMIT 1`).bind(station,now,product,user).first<{claim:string;body:string;unused:number}>();
   if(open)return {...open,unused:!!open.unused};
  }
  const j=await db.prepare(`SELECT s.serial body,j.uid,j.operator,j.failure,j.file_hash,j.firmware_id,j.issued_at,j.delivered_at,j.ticket_hash
   ${selection} AND ((j.id IS NULL AND ${unused}) OR (${eligible}))
   ORDER BY coalesce(j.issued_at,CAST((julianday(r.created)-2440587.5)*86400000 AS INTEGER)),s.serial LIMIT 1`)
   .bind(product,...idleArgs,now).first<{body:string;uid:string|null;ticket_hash:string|null}>();
  if(!j)return null;
  requireThat(/^[a-f0-9]{512}$/.test(agent),'برای دریافت سریال برگشتی، اتصال واسط ویندوز را بررسی کنید.');
  const {ticket_hash,...snapshot}=j,at=new Date(now).toISOString();
  const orphan=ticket_hash===null;
  const guard=orphan?`SELECT 1 ${selection} AND s.serial=? AND j.id IS NULL AND ${unused}`:
   `SELECT 1 FROM board_station_jobs j WHERE j.body=? AND j.ticket_hash=? AND ${eligible}`;
  const args=orphan?[product,j.body,...idleArgs]:[j.body,ticket_hash,now];
  try{
   await db.batch([
    db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_pick',?,?,?,
     EXISTS(${guard}) AND NOT EXISTS(SELECT 1 FROM serial_runs WHERE id=?))`)
     .bind(id,JSON.stringify({...snapshot,product,station,lease,unused:orphan}),user,at,...args,requestId),
    orphan?db.prepare(`INSERT INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash,station_key,failure)
      VALUES(?,?,?,?,?,?,'HN-SWD-2',?,?,'queued')`)
     .bind(j.body,active.version,active.file.sha256,user,now,now+600000,lease,station):
    db.prepare(`UPDATE board_station_jobs SET ticket_hash=?,expires=?,failure='queued',station_key=?,uid=NULL,delivered_at=NULL
     WHERE body=? AND ticket_hash=?`).bind(lease,now+600000,station,j.body,ticket_hash),
    ...[serialHold(j.body),...(j.uid?[chipHold(j.uid)]:[])].map(key=>db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
     VALUES(?,'board_erase_hold',?,?,?,1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`)
     .bind(key,JSON.stringify({body:j.body}),user,at))
   ]);
   return {body:j.body,claim:requestId,unused:orphan};
  }catch(e){if(!/constraint|inventory_operation_guard/i.test(String(e)))throw e}
 }
 throw new AccessError('سریال در حال تخصیص است. دوباره درخواست کنید.',409);
}
type Swap={
 id:string;body:string;product:string;model:string;oldUid:string;oldCode:string;uid:string;reason:string;
 requester:string;name:string;station:string;requested:number;state:'pending'|'approved'|'rejected'|'issued'|'sent'|'failed'|'done';
 firmware:string;sha256:string;version:string;revision:number;decisionBy?:string;decisionAt?:number;
 ticket?:string;issued?:number;expires?:number;sent?:number;code?:string;finished?:number;
 released?:ChipReview;direct?:boolean;cancelledBy?:string;cancelledAt?:number;
 previousProduction?:{firmware:string;version:string;revision:number};
};
const publicSwap=({ticket,station,sha256,...visible}:Swap)=>visible;
const currentSwap=(now:number)=>`(json_extract(payload,'$.state') IN ('pending','approved','sent') OR
 (json_extract(payload,'$.state')='issued' AND json_extract(payload,'$.expires')>${now}))`;
async function readSwap(id:string){
 const row=await storage().prepare("SELECT payload FROM inventory_operations WHERE id=? AND kind='board_exchange'").bind('board-swap:'+id).first<{payload:string}>();
 requireThat(row,'درخواست تعویض یافت نشد.',404);
 return JSON.parse(row.payload) as Swap;
}
async function activeSwap(body:string,now:number){
 const row=await storage().prepare(`SELECT payload FROM inventory_operations WHERE ${swapRange} AND json_extract(payload,'$.body')=? AND ${currentSwap(now)} LIMIT 1`).bind(body).first<{payload:string}>();
 return row?JSON.parse(row.payload) as Swap:null;
}
// Check and transition the exact revision in the same transaction as the audit and UID lock.
async function transition(s:Swap,next:Swap,user:string,now:number,extra:ReturnType<ReturnType<typeof storage>['prepare']>[]=[],condition='1',params:(string|number)[]=[]){
 const db=storage(),key='board-swap:'+s.id;
 try{
  await db.batch([
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_exchange_event',?,?,?,
    EXISTS(SELECT 1 FROM inventory_operations WHERE id=? AND payload=?) AND (${condition}))`)
    .bind('board-event:'+s.id+':'+next.state,JSON.stringify(publicSwap(next)),user,new Date(now).toISOString(),key,JSON.stringify(s),...params),
   db.prepare('UPDATE inventory_operations SET payload=? WHERE id=?').bind(JSON.stringify(next),key),
   ...extra
  ]);
 }catch(e){
  if(/constraint|inventory_operation_guard/i.test(String(e)))throw new AccessError('وضعیت درخواست یا برد تغییر کرده است. دوباره بررسی کنید.',409);
  throw e;
 }
}
// A confirmed result can only leave an unassigned production serial. Keep
// downstream devices paired until they have their own verified replacement.
const detachable=`j.code IS NOT NULL AND j.recorded_at IS NOT NULL AND j.failure IS NULL
 AND NOT EXISTS(SELECT 1 FROM records WHERE id IN ('device:'||j.body,'distribution:device:'||j.body)
  OR (kind='device' AND trim(json_extract(payload,'$.code'))=j.body))
 AND NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id='device:'||j.body)
 AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id IN ('device:'||j.body,'period-opening:'||json_array('serial',j.body))
  OR (type='phone_activation_event' AND json_extract(data,'$.serial')=j.body)
  OR (type='legacy_activation_event' AND j.body IN (json_extract(data,'$.event.deviceSetSerial'),json_extract(data,'$.event.setSerial'),json_extract(data,'$.event.serial'))))
 AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=j.body)`;
const interruptedJob=`j.code IS NULL AND j.recorded_at IS NULL AND j.failure IS NULL
 AND j.delivered_at IS NOT NULL AND j.station_key=?`;
function priorMatch(state:'registered'|'unresolved',now:number){
 return `j.uid=? AND j.body=? AND j.protocol='HN-SWD-2'
  AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE ${swapRange}
    AND json_extract(payload,'$.body')=j.body AND ${currentSwap(now)})
  AND ${state==='registered'?detachable:interruptedJob}`;
}
async function replacementReview(s:Swap,now:number){
 const item=(await reviews([s.uid],now)).get(s.uid);
 if(!item||!item.body||(item.state!=='registered'&&item.state!=='unresolved'))return item;
 const done=item.state==='registered';
 const prior=await storage().prepare(`SELECT j.id,j.issued_at,j.code,j.recorded_at,j.delivered_at
  FROM board_station_jobs j WHERE ${priorMatch(item.state,now)}`)
  .bind(s.uid,item.body,...(done?[]:[s.station])).first<{id:number;issued_at:number;code:string|null;recorded_at:number|null;delivered_at:number|null}>();
 if(prior&&(!done||prior.code&&matchesBoard(item.body,s.uid,prior.code))){
  item.releaseKey=[item.state,prior.id,prior.issued_at,prior.recorded_at||prior.delivered_at].join('-');
 }else item.guidance=done?'ابتدا روی سریال قبلی تعویض برد را تکمیل کنید تا دستگاه بدون برد فعال نماند. سپس وضعیت را تازه کنید.':
   'ابتدا رسید یا عملیات ناتمام را روی ایستگاه قبلی بررسی کنید. سپس وضعیت را تازه کنید.';
 return item;
}
async function swapProduction(s:Swap){
 const reserved=await reservation(s.body);
 requireThat(reserved.product_id===s.product,'مدل دستگاه تغییر کرده است. سریال را بررسی کنید.');
 const p=await policy(s.product);
 requireThat(protocolFor(reserved,p.version)===stationProtocol&&p.meta.deviceModel===s.model,'نسخهٔ تولید با مدل این دستگاه سازگار نیست.');
 return p;
}
async function describeSwap(s:Swap){
 if(s.state==='approved'){
  const assigned=await storage().prepare('SELECT body FROM board_station_jobs WHERE uid=? LIMIT 1').bind(s.uid).first<{body:string}>();
  if(assigned)return {...publicSwap(s),blocked:'این برد در اختیار سریال '+assigned.body+' است. برد جایگزین را تغییر دهید.'};
  try{
   const p=await swapProduction(s);
   return {...publicSwap(s),production:{version:p.meta.version,revision:p.revision,board:p.meta.board}};
  }catch(e){
   if(!(e instanceof AccessError))throw e;
   return {...publicSwap(s),blocked:e.message};
  }
 }
 const review=s.state==='pending'?await replacementReview(s,Date.now()):undefined;
 return {...publicSwap(s),review};
}
async function requestSwap(data:Record<string,string>,actor:{userId:string;name:string},now:number){
 const {body,chip,agent}=data,reason=data.reason?.trim(),db=storage();
 requireThat(reason&&reason.length<=300&&/^[a-f0-9]{24}$/.test(chip)&&!/^0+$|^f+$/.test(chip)&&/^[a-f0-9]{512}$/.test(agent),'برد جایگزین و دلیل تعویض را بررسی کنید.',400);
 requireThat(await hasColumns('board_station_jobs'),'ثبت شناسهٔ ایستگاه روی سرور لازم است.');
 const reserved=await reservation(body),product=reserved.product_id,p=await policy(product);
 requireThat(protocolFor(reserved,p.version)===stationProtocol,'تعویض فقط برای سریال شش‌رقمی تولید است.');
 const old=await db.prepare(`SELECT uid,code FROM board_station_jobs WHERE body=? AND protocol=? AND recorded_at IS NOT NULL AND failure IS NULL AND code IS NOT NULL`).bind(body,stationProtocol).first<{uid:string;code:string}>();
 requireThat(old&&matchesBoard(body,old.uid,old.code)&&old.uid!==chip&&!matchesBoard(body,chip,old.code),'برد دیگری با شناسه و کد متمایز وصل کنید.');
 const s:Swap={id:crypto.randomUUID(),body,product,model:p.meta.deviceModel,oldUid:old.uid,oldCode:old.code,uid:chip,reason,
  requester:actor.userId,name:actor.name,station:await digest(agent),requested:now,state:'pending',
  firmware:p.version,sha256:p.file.sha256,version:p.meta.version,revision:p.revision};
 // Reserve a free replacement in the same statement that records the operator's request.
 // Conflicts stay pending until the exact previous association is reviewed.
 const {checks,args}=exchangeChecks(s,now);
 const direct:Swap={...s,state:'approved',direct:true};
 const row=await db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
  SELECT ?,'board_exchange',CASE WHEN ${checks} AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
    THEN ? ELSE ? END,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM inventory_operations WHERE ${swapRange}
   AND json_extract(payload,'$.body')=? AND ${currentSwap(now)})
  AND EXISTS(SELECT 1 FROM board_station_jobs WHERE body=? AND uid=? AND code=?)
  RETURNING payload`).bind('board-swap:'+s.id,...args,s.uid,JSON.stringify(direct),JSON.stringify(s),actor.userId,new Date(now).toISOString(),
   body,body,s.oldUid,s.oldCode).first<{payload:string}>();
 if(!row){
  const existing=await activeSwap(body,Date.now());
  requireThat(existing,'برد اصلی تغییر کرد. سریال را دوباره بررسی کنید.');
  requireThat(existing.requester===s.requester&&existing.station===s.station&&existing.uid===chip,
   'درخواست باز برای همین سریال وجود دارد. شمارهٔ پیگیری '+existing.id+' · برای دیدن وضعیت، سریال را دوباره بررسی کنید.');
  return reply({swap:await describeSwap(existing),existing:true});
 }
 return reply({swap:await describeSwap(JSON.parse(row.payload) as Swap)});
}
// Regular grants keep their original archive protection. Only an explicitly
// reviewed replacement may reuse an archived chip with no current owner.
const unregisteredChip=`NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=? AND (code IS NOT NULL OR recorded_at IS NOT NULL))
 AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id>='board-previous:' AND id<'board-previous;'
   AND kind='board_previous' AND json_extract(payload,'$.uid')=?)`;
function exchangeChecks(s:Swap,now:number,reviewed=false){
 const checks=`EXISTS(SELECT 1 FROM board_station_jobs WHERE body=? AND uid=? AND code=?)
  AND ${reviewed?'1':unregisteredChip}
  AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id=?)
  AND NOT EXISTS(SELECT 1 FROM board_station_lab WHERE uid=? AND code IS NULL AND failure IS NULL)
  AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE ${swapRange} AND json_extract(payload,'$.uid')=? AND ${heldBySwap})`;
 const args=[s.body,s.oldUid,s.oldCode,...(reviewed?[]:[s.uid,s.uid]),swapLock(s.uid),s.uid,s.uid,now];
 return {checks,args};
}
// The operator has seen and confirmed the exact earlier serial. Retire
// its receipt, invalidate late writes and reserve this chip in one batch.
async function releasePrevious(s:Swap,next:Swap,review:ChipReview,user:string,now:number){
 const db=storage(),prior=review.body;
 requireThat(prior&&prior!==s.body&&review.releaseKey&&
  (review.state==='registered'||review.state==='unresolved'),'سابقهٔ قبلی با درخواست تطبیق ندارد.');
 const done=review.state==='registered',stamp=new Date(now).toISOString();
 const {checks,args}=exchangeChecks(s,now,true);
 const match=priorMatch(review.state,now)+` AND ?||'-'||j.id||'-'||j.issued_at||'-'||coalesce(j.recorded_at,j.delivered_at)=?`;
 const exact=[s.uid,prior,...(done?[]:[s.station]),review.state,review.releaseKey];
 const archive=db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
  SELECT ?,?,json_object('body',body,'uid',uid,'code',code,'operator',operator,'issued',issued_at,
   'recorded',recorded_at,'firmware',firmware_id,'sha256',file_hash,'station',station_key,
   'delivered',delivered_at,'protocol',protocol,'swap',?),?,?,1 FROM board_station_jobs WHERE body=? AND uid=?`)
  .bind((done?'board-previous:':'board-recovery:')+'detach:'+s.id,done?'board_previous':'board_interrupted',s.id,user,stamp,prior,s.uid);
 // A detached serial cannot resolve its printed QR until a new receipt
 // exists. Keep the opaque link private and bound to that serial only.
 const labels=done?[db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
   SELECT ?,'board_label_hold',json_object('label',activation_key),?,?,1 FROM board_station_jobs
    WHERE body=? AND uid=? AND activation_key IS NOT NULL
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`)
    .bind('board-label:'+prior,user,stamp,prior,s.uid)]:[];
 const hold=(id:string)=>db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
  VALUES(?,'board_erase_hold',?,?,?,1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`)
  .bind(id,JSON.stringify({body:prior,swap:s.id}),user,stamp);
 await transition(s,{...next,released:review},user,now,[
  archive,...labels,
  db.prepare(`UPDATE board_station_jobs SET uid=NULL,code=NULL,activation_key=NULL,recorded_at=NULL,
   ticket_hash=?,expires=0,failure='returned',delivered_at=NULL WHERE body=? AND uid=?`).bind('detached:'+s.id,prior,s.uid),
  hold(chipHold(s.uid)),hold(serialHold(prior))
 ],checks+` AND EXISTS(SELECT 1 FROM board_station_jobs j WHERE ${match})`,[...args,...exact]);
}
async function approveExchange(s:Swap,user:string,releaseKey:string|undefined,now:number,operator?:Record<string,string>){
 const direct=!!operator;
 const db=storage(),review=await replacementReview(s,now);
 requireThat(!review||!!review.releaseKey&&(review.state==='failed'||direct&&['retired','registered','unresolved'].includes(review.state)),'برد جایگزین آزاد نیست. سوابق را تازه کنید و پیش از تأیید، وضعیت برد را بررسی کنید.');
 requireThat((review?.releaseKey||'')===(releaseKey||''),'وضعیت برد تغییر کرده است. قبل از تصمیم، درخواست‌ها را تازه کنید.');
 if(review&&review.state!=='failed'){
  requireThat(review.body&&review.body===operator?.previous&&operator.confirm==='separated',
   'وضعیت برد یا سریال قبلی تغییر کرده است. وضعیت تعویض را دوباره بررسی کنید.');
 }
 const next:Swap={...s,state:'approved',decisionBy:user,decisionAt:now,...(direct?{direct:true}:{})};
 if(review&&(review.state==='registered'||review.state==='unresolved'))return releasePrevious(s,next,review,user,now);
 const {checks,args}=exchangeChecks(s,now,!!review);
 if(review?.state==='retired'){
  return transition(s,{...next,released:review},user,now,[],checks+` AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
    AND (SELECT 'retired-'||rowid FROM inventory_operations WHERE id>='board-previous:' AND id<'board-previous;'
     AND kind='board_previous' AND json_extract(payload,'$.uid')=? ORDER BY json_extract(payload,'$.recorded') DESC,rowid DESC LIMIT 1)=?`,
    [...args,s.uid,s.uid,review.releaseKey!]);
 }
 if(!review)return transition(s,next,user,now,[],checks+' AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)',[...args,s.uid]);
 // Keep the failed job and retain its former chip on the audited decision.
 // A stale page cannot release a retry, an unconfirmed receipt or a completed job.
 requireThat(review.body&&review.releaseKey,'شناسهٔ سابقهٔ ناموفق معتبر نیست.');
 const match=`j.uid=? AND j.body=? AND j.id||'-'||j.issued_at=? AND ${releasable}`;
 const exact=[s.uid,review.body,review.releaseKey];
 const hold=(id:string)=>db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
  VALUES(?,'board_erase_hold',?,?,?,1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`)
  .bind(id,JSON.stringify({body:review.body,swap:s.id}),user,new Date(now).toISOString());
 await transition(s,{...next,released:review},user,now,[
  db.prepare(`UPDATE board_station_jobs AS j SET uid=NULL WHERE ${match}`).bind(...exact),
  hold(chipHold(s.uid)),hold(serialHold(review.body))
 ],checks+` AND EXISTS(SELECT 1 FROM board_station_jobs j WHERE ${match})`,[...args,...exact]);
}
// The approval reserves the UID before the station receives any firmware.
const reservedUid=`SELECT json_extract(payload,'$.body') body FROM inventory_operations
 WHERE ${swapRange} AND json_extract(payload,'$.uid')=? AND ${heldBySwap}`;
async function checkReservation(uid:string,now:number){
 const held=await storage().prepare(reservedUid+' LIMIT 1').bind(uid,now).first<{body:string}>();
 if(held)throw new AccessError('برد برای تعویض سریال '+held.body+' رزرو شده است. برد دیگری وصل کنید یا درخواست قبلی را بررسی کنید.',409);
}
async function checkEraseTarget(uid:string){
 requireThat(await storage().prepare('SELECT 1 WHERE '+unregisteredChip).bind(uid,uid).first(),
  'این تراشه سابقهٔ موفق تولید دارد. پاک‌کردن انجام نشد. برای تعویض برد، یک برد آزاد وصل کنید.');
}
async function issueSwap(data:Record<string,string>,actor:Awaited<ReturnType<typeof actorFor>>,now:number,origin:string){
 const db=storage(),s=await readSwap(data.swap);
 requireThat(s.state==='approved'&&s.requester===actor.userId&&s.body===data.body&&s.uid===data.chip&&s.product===data.product&&
  s.station===await digest(data.agent)&&data.memory==='erase'&&data.retryCapable==='1','مجوز یک‌بارمصرف با این درخواست، برد یا ایستگاه تطبیق ندارد.');
 if(!s.released)await checkEraseTarget(s.uid);
 const p=await swapProduction(s);
 requireAgent(s.product,p.version,data);
 requireThat(data.revision===String(p.revision),'نسخهٔ تولید تغییر کرد. «بررسی سریال» را بزنید و نسخهٔ جدید را قبل از ادامه ببینید.');
 const refreshed:Swap=p.revision===s.revision?s:{
  ...s,previousProduction:{firmware:s.firmware,version:s.version,revision:s.revision},
  firmware:p.version,version:p.meta.version,revision:p.revision,sha256:p.file.sha256
 };
 requireThat(refreshed.firmware===p.version&&refreshed.sha256===p.file.sha256,'فایل نسخهٔ مصوب تغییر کرده است.');
 const held=await db.prepare("SELECT json_extract(payload,'$.body') body FROM inventory_operations WHERE id=? AND kind='board_erase_hold'").bind(chipHold(s.uid)).first<{body:string}>();
 const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join(''),ticket=await digest(secret);
 const wrapped=await seal(data,secret,held?.body||'000000');
 await bindAdminTicket(actor,ticket);
 await transition(s,{...refreshed,state:'issued',issued:now,expires:now+1800000,ticket},actor.userId,now,[
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_exchange_ticket',?,?,?,1)")
   .bind('board-grant:'+ticket,JSON.stringify({id:s.id}),actor.userId,new Date(now).toISOString()),
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_reference',?,?,?,1)")
   .bind('board-ref:'+await reference(ticket),JSON.stringify({body:s.body}),actor.userId,new Date(now).toISOString())
 ],`NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
 AND EXISTS(SELECT 1 FROM board_station_policy WHERE product_id=? AND firmware_id=? AND file_hash=? AND revision=?)`,
 [s.uid,s.product,p.version,p.file.sha256,p.revision]);
 return reply({origin,protocol:stationProtocol,body:s.body,serial:s.body,...wrapped});
}
const unlockSwap=(s:Swap)=>storage().prepare("DELETE FROM inventory_operations WHERE id=? AND kind='board_exchange_lock' AND payload=?").bind(swapLock(s.uid),s.id);
function holdAfterSwap(uid:string,s:Swap,now:number){
 return storage().prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_erase_hold',?,?,?,1)
 ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`).bind(chipHold(uid),JSON.stringify({body:s.body,swap:s.id}),s.requester,new Date(now).toISOString());
}
async function swapAgent(id:string,token:string,data:Record<string,string>,now:number){
 const s=await readSwap(id),db=storage(),{action,uid,code}=data;
 requireThat(s.ticket===token&&s.body===data.body&&await hasRole(s.requester,'board-operator',token),'مجوز تعویض معتبر نیست.',403);
 if(action==='complete'&&s.state==='done'){
  requireThat(uid===s.uid&&code===s.code&&data.sha256===s.sha256,'رسید تعویض مغایر است.');
  return reply({body:s.body,code,recorded:true});
 }
 if(action==='failed'&&(s.state==='issued'||s.state==='sent')){
  await transition(s,{...s,state:'failed',finished:now},s.requester,now,[unlockSwap(s)]);
  return reply({reported:true});
 }
 if(action==='complete'){
  requireThat(s.state==='sent'&&uid===s.uid&&code!==s.oldCode&&data.sha256===s.sha256&&matchesBoard(s.body,uid,code),'نتیجهٔ تعویض با سفارش سازگار نیست.');
  await checked(s.product,s.firmware);
  // Archive the entire original registration before switching the active pair. Keep the same QR key.
  await transition(s,{...s,state:'done',code,finished:now},s.requester,now,[
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    SELECT ?,'board_previous',json_object('body',body,'uid',uid,'code',code,'operator',operator,'issued',issued_at,
    'recorded',recorded_at,'firmware',firmware_id,'sha256',file_hash,'station',station_key,'delivered',delivered_at,'protocol',protocol),?,?,1
    FROM board_station_jobs WHERE body=?`).bind('board-previous:'+s.id,s.requester,new Date(now).toISOString(),s.body),
   db.prepare(`UPDATE board_station_jobs SET uid=?,code=?,operator=?,issued_at=?,recorded_at=?,delivered_at=?,station_key=?,
    firmware_id=?,file_hash=?,ticket_hash=?,expires=0 WHERE body=? AND uid=? AND code=?`)
    .bind(uid,code,s.requester,s.issued!,now,s.sent!,s.station,s.firmware,s.sha256,'swapped:'+s.id,s.body,s.oldUid,s.oldCode),
   holdAfterSwap(s.oldUid,s,now),unlockSwap(s)
  ],"EXISTS(SELECT 1 FROM board_station_jobs WHERE body=? AND uid=? AND code=?) AND EXISTS(SELECT 1 FROM inventory_operations WHERE id=? AND payload=?)",[s.body,s.oldUid,s.oldCode,swapLock(uid),s.id]);
  return reply({body:s.body,recorded:true,code});
 }
 requireThat(s.state==='issued'&&s.expires!>now,'این مجوز تعویض مصرف شده یا منقضی است.');
 const p=await release(s.firmware,s.body);
 requireThat(p.revision===s.revision&&p.file.sha256===s.sha256,'نسخهٔ مصوب تغییر کرده است.');
 if(action==='inspect')return reply({target:s.model,durableFetch:true,body:s.body,serial:s.body,protocol:stationProtocol,model:s.model,version:s.version,board:p.meta.board,sha256:s.sha256});
 requireThat(action==='image'&&uid===s.uid,'شناسهٔ برد جایگزین مغایر است.');
 const bytes=await imageBytes(p.file),check=roleCheck(s.requester,'board-operator',token);
 await transition(s,{...s,state:'sent',sent:now},s.requester,now,[
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_exchange_lock',?,?,?,1)")
    .bind(swapLock(uid),s.id,s.requester,new Date(now).toISOString())
 ],`EXISTS(SELECT 1 FROM board_station_jobs WHERE body=? AND uid=? AND code=?) AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
 AND ${s.released?'1':unregisteredChip}
 AND NOT EXISTS(SELECT 1 FROM board_station_lab WHERE uid=? AND code IS NULL AND failure IS NULL)
 AND EXISTS(SELECT 1 FROM board_station_policy WHERE product_id=? AND firmware_id=? AND revision=?) AND EXISTS(${check.sql}) AND ?>?`,
 [s.body,s.oldUid,s.oldCode,uid,...(s.released?[]:[uid,uid]),uid,s.product,s.firmware,s.revision,...check.args,s.expires!,Date.now()]);
 return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','X-Content-SHA256':s.sha256,'X-HN-Unregistered-Uid':uid}});
}

async function reservation(body:string){
 requireThat(body&&body.length<=100,'سریال بدنه را وارد کنید.',400);
 const record=await storage().prepare("SELECT s.product_id,json_extract(r.payload,'$.serialGeneration') AS generation FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id WHERE s.serial=?").bind(body).first<{product_id:string;generation:string|null}>();
 requireThat(record,'سریال بدنه در تولید رزرو نشده است.',404);
 return record;
}
function protocolFor(record:{generation:string|null},version:string){
 const protocol=record.generation===stationProtocol?stationProtocol:'HN-SWD-1';
 const approved=testedReleases.find(r=>r.versionId===version);
 // A non-bundled version can reach this point only through a checked V2 policy.
 requireThat((approved?(approved.protocol||'HN-SWD-1'):stationProtocol)===protocol,'نسخهٔ برد با نسل این سریال سازگار نیست.');
 return protocol;
}
const controllerBoard='SOSHYA STM32F030C8';
type Candidate={notes?:string;product:string;id:string;model:string;board:string;name:string;version:string;hash:string};
// These are candidates, never grants. Do not reinterpret a bundled digest as
// another model, product or protocol, even if somebody uploads a second copy.
async function candidates(products:string[],ids?:string[]){
 if(!products.length||ids?.length===0)return [];
 const rows=await storage().prepare(`SELECT p.id product,f.version_id id,f.sha256 hash,
   json_extract(r.payload,'$.deviceModel') model,json_extract(r.payload,'$.board') board,
   json_extract(r.payload,'$.name') name,json_extract(r.payload,'$.version') version,json_extract(r.payload,'$.notes') notes
   FROM firmware_files f JOIN records r ON r.id=f.version_id AND r.kind='firmware'
   JOIN records p ON p.kind='product' AND p.id IN (SELECT value FROM json_each(?))
    AND upper(trim(json_extract(p.payload,'$.model')))=upper(json_extract(r.payload,'$.deviceModel'))
   WHERE json_extract(r.payload,'$.board')=? ${ids?'AND f.version_id IN (SELECT value FROM json_each(?))':''}
   ORDER BY r.created DESC,r.id`).bind(JSON.stringify(products),controllerBoard,...(ids?[JSON.stringify(ids)]:[])).all<Candidate>();
 return rows.results.filter(c=>/^firmware:[a-f0-9]{64}$/.test(c.id)&&/^[a-f0-9]{64}$/.test(c.hash)
   &&c.name&&c.version&&typeof c.model==='string'&&c.model.trim()===c.model&&c.model.length>0&&c.model.length<=160&&!/[\x00-\x1f\x7f]/.test(c.model)
   &&[...labReleases,...testedReleases].every(v=>v.versionId!==c.id&&v.sha256!==c.hash||
      v.versionId===c.id&&v.sha256===c.hash&&v.productId===c.product&&v.deviceModel===c.model&&v.board===c.board&&v.protocol===stationProtocol));
}
function needsManagedAgent(product:string,version:string){
 return !testedReleases.some(v=>v.productId===product&&v.versionId===version);
}
function requireAgent(product:string,version:string,data:Record<string,string>){
 requireThat(!needsManagedAgent(product,version)||data.catalog==='models','برای این نسخه، واسط ویندوز با پشتیبانی از همهٔ مدل‌های سازگار لازم است.');
}
async function checked(productId:string,firmware:string,lab=false){
 const file=await firmwareFile(firmware),meta=(await firmwareRecord(firmware)).data;
 const bundled=(lab?labReleases:testedReleases).some(v=>(!lab||v.protocol===stationProtocol)&&v.productId===productId&&v.versionId===firmware&&v.board===meta.board&&v.deviceModel===meta.deviceModel&&v.sha256===file?.sha256);
 requireThat(file && (bundled||(await candidates([productId],[firmware])).some(c=>c.hash===file.sha256&&c.model===meta.deviceModel&&c.board===meta.board)),
 'این ترکیب برد، محصول و فایل هنوز مجوز پروگرام ندارد.',403);
 return {file,meta};
}
async function policy(productId:string){
 const row=await storage().prepare('SELECT firmware_id,file_hash,revision FROM board_station_policy WHERE product_id=?').bind(productId).first<{firmware_id:string,file_hash:string,revision:number}>();
 requireThat(row,'واحد فنی هنوز نسخه‌ای برای این مدل تعیین نکرده است.');
 const valid=await checked(productId,row.firmware_id);
 requireThat(valid.file.sha256===row.file_hash,'فایل مصوب تغییر کرده است.');
 return {...valid,version:row.firmware_id,revision:row.revision};
}
async function release(version:string,body:string){
 const active=await policy((await reservation(body)).product_id);
 requireThat(active.version===version,'نسخهٔ مصوب تغییر کرده است. سفارش را دوباره بررسی کنید.');
 return active;
}
const catalogSQL=`SELECT r.id AS productId,json_extract(r.payload,'$.name') AS name,json_extract(r.payload,'$.model') AS model,
 p.firmware_id AS active,(SELECT json_extract(v.payload,'$.version') FROM records v WHERE v.id=p.firmware_id) AS activeVersion,coalesce(p.revision,0) AS revision FROM records r LEFT JOIN board_station_policy p ON p.product_id=r.id
 WHERE r.kind='product'`;
function fail(e:unknown,operation="",labStage?:keyof typeof labErrors){
 const denied=accessResponse(e);if(denied)return denied;
 if(/no such column: .*erase_uid|board_station_lab has no column named erase_uid/i.test(String(e))){
  return Response.json({error:'پاک‌کردن کامل آزمایشی به به‌روزرسانی ۰۰۴۸ پایگاه داده نیاز دارد. سریالی صادر نشد.'},{status:503,headers});
 }
 if(labStage)return Response.json({error:labErrors[labStage],stage:labStage},{status:503,headers});
 const missing=/no such (table|column).*?(board_station_|delivered_at|station_key|j\.protocol)/i.test(String(e));
 const messages:Record<string,string>={
 history:'خواندن سوابق پروگرام از سرور ممکن نشد.',models:'دریافت فهرست مدل‌ها از سرور ممکن نشد.',

 };
 return Response.json({error:missing?'ساختار پایگاه دادهٔ ایستگاه کامل نیست. مدیر سرور به‌روزرسانی‌های ۰۰۴۴ تا ۰۰۴۶ را بررسی کند.':
 messages[operation]||'نتیجهٔ درخواست ایستگاه مشخص نیست. پیش از تکرار، سوابق را بررسی کنید.'},{status:503,headers});
}
export async function GET(request:Request){
 try{
 const q=new URL(request.url).searchParams,view=q.get('view')||'history',db=storage();
 const role=q.get('role')||'board-operator';
 requireThat(['technical','board-operator','quality','line-manager','admin'].includes(role),'نقش معتبر نیست.',403);
 const actor=await actorFor(role);

 let body=q.get('body')?.trim()||'';
 if(view==='decisions'){
  requireThat(role==='admin'&&!actor.actingRole,'فقط مدیر سامانه مجاز است.',403);
  const product=q.get('product')||'',before=Number(q.get('before')||Number.MAX_SAFE_INTEGER);
  requireThat(product&&product.length<=200&&Number.isSafeInteger(before)&&before>0,'مدل یا صفحه معتبر نیست.',400);
  const rows=await db.prepare(`SELECT rowid AS cursor,kind,payload,actor,created FROM inventory_operations
   WHERE ((id>=? AND id<? AND kind='board_trials_event') OR (id>=? AND id<? AND kind='board_policy_event'))
   AND rowid<? AND json_extract(payload,'$.product')=? ORDER BY rowid DESC LIMIT 21`)
   .bind('board-trials-log:'+product+':','board-trials-log:'+product+';','board-policy-log:'+product+':','board-policy-log:'+product+';',before,product)
   .all<{cursor:number;kind:string;payload:string;actor:string;created:string}>();
  const items=rows.results.slice(0,20).map(({payload,actor,created,kind,cursor})=>{
   const d=JSON.parse(payload),lab=kind==='board_trials_event';
   return {cursor,lab,by:d.name||actor,at:created,previous:lab?d.previous:[d.previous].filter(Boolean),next:lab?d.ids:[d.firmware]};
  });
  return reply({items,before:rows.results.length>20?items.at(-1)?.cursor:null});
 }
 if(view==='exchanges'){
  requireThat(role==='admin','فقط مدیر سامانه مجاز است.',403);
  const after=q.get('after')||'';
  const pending=q.get('all')!=='1';
  const rows=await db.prepare(`SELECT payload FROM inventory_operations WHERE ${swapRange} AND id>?
   ${pending?"AND json_extract(payload,'$.state')='pending'":''} ORDER BY id LIMIT 21`)
   .bind('board-swap:'+after).all<{payload:string}>();
  const page=rows.results.slice(0,20).map(row=>publicSwap(JSON.parse(row.payload)));
  const checks=await reviews(page.filter(s=>s.state==='pending').map(s=>s.uid),Date.now());
  const items=page.map(s=>({...s,review:s.state==='pending'?checks.get(s.uid):undefined}));
  return reply({items,after:rows.results.length>20?items.at(-1)?.id:null});
 }
 if(view==='models'){
  requireThat(role==='technical'||role==='admin'||role==='board-operator','دسترسی به مدل‌ها مجاز نیست.',403);
  const items=await db.prepare(catalogSQL+' AND r.id>? ORDER BY r.id LIMIT 101').bind(q.get('after')||'').all<{productId:string}>();
  const models=items.results.slice(0,100);
  const lab=q.get('lab')==='1'&&role==='board-operator';
  const overview=role==='admin'&&q.get('overview')==='1';
  const products=models.map(m=>m.productId);
  const catalog=lab||overview?await trialCatalog(products,overview?await candidates(products):undefined):null;
  return reply({models:catalog?models.map(m=>{
   const trials=(catalog.get(m.productId)?.items||[]).filter(v=>v.selected).map(({id,name,notes,requiresUpdate,managed})=>({id,name,notes,requiresUpdate,managed}));
   if(overview)return {...m,trialCount:trials.length,hasPrograms:!!catalog.get(m.productId)?.items.length||testedReleases.some(v=>v.productId===m.productId)};
   return {...m,trials,trial:trials.length===1?trials[0].id:null};
  }):models,after:items.results.length>100?models.at(-1)?.productId:null});
 }
 if(view==='versions'){
  requireThat(role==='technical'||role==='admin','انتخاب نسخه با مسئول فنی یا مدیر سامانه است.',403);
  const product=q.get('product')||'';
  const releases=testedReleases.filter(v=>v.productId===product);
  const versions=[];
  for(const item of releases){
   const {meta}=await checked(product,item.versionId);
   versions.push({id:item.versionId,board:item.board,version:meta.version,model:item.deviceModel,...(role==='admin'?{name:meta.name,notes:meta.notes,digest:item.sha256}:{})});
  }
  const choices=role==='admin'?await candidates([product]):[];
  const trials=role==='admin'?(await trialCatalog([product],choices)).get(product):undefined;
  const pending=choices.filter(c=>!releases.some(v=>v.versionId===c.id));
  const current=role==='admin'?await db.prepare(catalogSQL+' AND r.id=?').bind(product).first():undefined;
  return reply({current,versions,candidates:pending,trials,adminManaged:pending.length>0||releases.some(v=>v.board===controllerBoard&&v.protocol===stationProtocol)});
 }
 if(view==='resolve'){
  requireThat(role==='board-operator','انتخاب سفارش مجاز نیست.',403);
  if(q.has('qr')){
   const pair=await resolveBoardLink(db,q.get('qr')||'');
   requireThat(pair,'برچسب دستگاه معتبر نیست.',404);
   body=pair.serial;
  }
  const reserved=await reservation(body),product=reserved.product_id;
  requireThat(!q.get('product')||product===q.get('product'),'مدل انتخابی با سریال بدنه مطابقت ندارد.');
  const done=await db.prepare(`SELECT j.code,j.protocol,CASE WHEN j.ticket_hash GLOB 'swapped:*' THEN substr(j.ticket_hash,9) END completedSwap,json_extract(f.payload,'$.deviceModel') AS model,
    json_extract(f.payload,'$.version') AS version,json_extract(f.payload,'$.board') AS board,
    coalesce(nullif(trim(json_extract(r.payload,'$.name')),''),json_extract(p.payload,'$.name')) AS labelName,
    coalesce(nullif(trim(json_extract(r.payload,'$.model')),''),json_extract(f.payload,'$.deviceModel')) AS labelModel
    FROM board_station_jobs j JOIN records f ON f.id=j.firmware_id
    JOIN serial_reservations s ON s.serial=j.body JOIN serial_runs r ON r.id=s.run_id
    LEFT JOIN records p ON p.kind='product' AND p.id=s.product_id
    WHERE j.body=? AND j.recorded_at IS NOT NULL AND j.code IS NOT NULL AND j.failure IS NULL`)
    .bind(body).first<{model:string;version:string;board:string;code:string;labelName:string|null;labelModel:string|null}>();
  if(done){
   const qr=(await deviceLabels(db,boardActivationOrigin,[body])).get(body);
   const exchange=await activeSwap(body,Date.now());
   return reply({product,body,...done,printedOnly:true,qr,swap:exchange?await describeSwap(exchange):null,
    ownSwap:exchange?.requester===actor.userId});
  }
  const active=await policy(product);
  protocolFor(reserved,active.version);
  const retry=await db.prepare("SELECT 1 FROM inventory_operations WHERE id=? AND kind='board_erase_hold'").bind(serialHold(body)).first();
  return reply({product,body,...(retry?{requiresErase:true}:{}),revision:active.revision,model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
 }
 if(view==='warranty'){
  requireThat(role==='board-operator'&&!!body&&body.length<=100&&!q.has('code')&&!q.has('lab'),'استعلام فقط با سریال تولید انجام می‌شود.',403);
  await reservation(body);
  const prefix='phone-activation-event:'+await digest(body)+':';
  const offset=Number(q.get('offset')||0);
  requireThat(Number.isSafeInteger(offset)&&offset>=0,'صفحه نامعتبر است.',400);
  const warranty=await db.prepare('SELECT day,months FROM service_activations WHERE serial=?').bind(body).first();
  const history=await db.prepare(`SELECT created AS at,COUNT(*) OVER() AS total FROM flow_entities
    WHERE id>=? AND id<? AND type='phone_activation_event' AND json_extract(data,'$.serial')=?
    AND json_extract(data,'$.purpose')='board' ORDER BY created DESC,id DESC LIMIT 20 OFFSET ?`)
    .bind(prefix,prefix+'~',body,offset).all<{at:string;total:number}>();
  return reply({body,warranty,total:history.results[0]?.total||0,dates:history.results.map(r=>r.at)});
 }
 requireThat(view==='history'&&role!=='technical','گزارش در دسترس نیست.',403);
 const lab=q.get('lab')==='1',model=q.get('model')?.trim()||'',day=q.get('day')?.trim();
 requireThat(!lab||role==='board-operator'||role==='admin'&&!actor.actingRole,'دسترسی به سوابق آزمایشی مجاز نیست.',403);
 requireThat(model.length<=100,'نام مدل طولانی است.',400);
 const code=q.get('code')?.trim()||'';
 requireThat(role!=='quality'||body||code,'برای کنترل کیفیت، سریال یا کد برد را وارد کنید.',400);
 requireThat(body.length<=100&&(!code||/^[0-9]{10}$/.test(code)),'سریال یا کد نامعتبر است.',400);
 const before=Number(q.get('before')||Number.MAX_SAFE_INTEGER);
 requireThat(Number.isSafeInteger(before)&&before>0,'صفحه نامعتبر است.',400);
 const conditions=['j.id<?'],params:(string|number)[]=[before];
 if(body){conditions.push('j.body=?');params.push(body)}
 if(code){conditions.push('j.code=?');params.push(code)}
 if(role==='board-operator'){conditions.push('j.operator=?');params.push(actor.userId)}
 if(day){
  const start=tehranDay(day);
  conditions.push('coalesce(j.recorded_at,j.issued_at)>=? AND coalesce(j.recorded_at,j.issued_at)<?');
  params.push(start,start+86400000);
 }
 if(model){
  conditions.push("instr(lower("+(lab?'j.model':"json_extract(f.payload,'$.deviceModel')")+"),lower(?))>0");params.push(model);
 }
 const delivery=await deliveryFor(lab?'board_station_lab':'board_station_jobs');
 if(lab){
  if(q.get('firmware')&&role==='admin'){
   conditions.push('j.firmware_id=? AND j.product_id=?');params.push(q.get('firmware')!,q.get('product')||'');
  }
  const rows=await db.prepare(`SELECT j.id,j.body,j.body serial,j.code,j.uid,
   (SELECT payload FROM inventory_operations WHERE id='board-lab-result:'||j.id AND kind='board_lab_result') report,
   ${role==='admin'?`coalesce((SELECT m.name FROM app_members m WHERE 'local:'||m.id=j.operator OR m.subject=j.operator LIMIT 1),j.operator) AS operatorName,`:''}
   j.issued_at,j.recorded_at,j.model,j.version,
   (SELECT json_extract(f.payload,'$.deviceModel') FROM records f WHERE f.id=j.firmware_id AND f.kind='firmware') AS labelModel,
   CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IS NOT NULL THEN 'failed' WHEN NOT ${delivery.sent("j.")} AND j.expires<=? THEN 'expired' ELSE 'pending' END AS state
   FROM board_station_lab j WHERE ${conditions.join(' AND ')} ORDER BY j.id DESC LIMIT 31`).bind(Date.now(),...params)
   .all<{id:number;uid:string|null;code:string|null;body:string;report:string|null}>();
  const jobs=rows.results.slice(0,30).map(({uid,report,...j})=>{
   const valid=role==='board-operator'&&uid&&j.code&&matchesBoard(j.body,uid,j.code);
   return {...j,report:report?JSON.parse(report):null,activation:valid?activationFromValidatedDigits(j.code!):null};
  });
  return reply({jobs,before:rows.results.length>30?jobs[29].id:null});
 }
 const audit=role==='admin'?`(SELECT m.name FROM app_members m WHERE (m.id=substr(j.operator,7) AND j.operator LIKE 'local:%') OR (m.subject=j.operator AND j.operator NOT LIKE 'local:%') LIMIT 1) AS operatorName,
 (SELECT json_extract(r.payload,'$.operator') FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id WHERE s.serial=j.body) AS issuerName,`:'';
 // The live row owns the QR key. Retired boards remain searchable by their
 // original code or serial under the same operator, model and date filters.
 const withArchive=!!(body||code);
 const retired=withArchive?` UNION ALL SELECT ${audit}j.id,-j.id,j.body,j.protocol,j.code,j.issued_at,j.recorded_at,
  json_extract(f.payload,'$.version'),json_extract(f.payload,'$.deviceModel'),'retired' FROM
  (SELECT rowid AS id, json_extract(payload,'$.body') body, json_extract(payload,'$.protocol') protocol,
    json_extract(payload,'$.operator') operator,json_extract(payload,'$.code') code,json_extract(payload,'$.issued') issued_at,
    json_extract(payload,'$.recorded') recorded_at,json_extract(payload,'$.firmware') firmware_id
   FROM inventory_operations WHERE id>='board-previous:' AND id<'board-previous;' AND kind='board_previous') j
   JOIN records f ON f.id=j.firmware_id WHERE ${conditions.join(' AND ')}`:'';
 const liveId=withArchive?'j.id+4000000000000000':'j.id';
 const liveFilter=[liveId+'<?',...conditions.slice(1)];
 const rows=await db.prepare(`SELECT ${audit}${liveId} AS cursor,j.id,j.body,j.protocol,j.code,j.issued_at,j.recorded_at,
 json_extract(f.payload,'$.version') AS version,json_extract(f.payload,'$.deviceModel') AS model,
 CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IN ('returned','queued') THEN 'returned' WHEN j.failure IS NOT NULL THEN 'failed' WHEN NOT ${delivery.sent("j.")} AND j.expires<=? THEN 'expired' ELSE 'pending' END AS state
 FROM board_station_jobs j JOIN records f ON f.id=j.firmware_id WHERE ${liveFilter.join(' AND ')}
 ${retired} ORDER BY cursor DESC LIMIT 31`).bind(Date.now(),...params,...(withArchive?params:[])).all<{cursor:number;id:number;body:string;protocol:string}>();
 return reply({jobs:rows.results.slice(0,30).map(row=>({...row,serial:boardSerial(row.id,row.body,row.protocol)})),before:rows.results.length>30?rows.results[29].cursor:null});
 }catch(e){return fail(e,new URL(request.url).searchParams.get('view')||'history')}
}

export async function POST(request:Request){
 let operation='';
 try{
 const auth=request.headers.get('authorization');
 if(!auth)checkOrigin(request);
 requireThat(!trainingContext.getStore(),'محیط آموزشی به ایستگاه دسترسی ندارد.',403);
 let data:Record<string,string>;
 try{data=JSON.parse(new TextDecoder().decode(await boundedBody(request,2048)))}catch{throw new AccessError('درخواست نامعتبر است.',400)}
 requireThat(data && typeof data==='object' && !Array.isArray(data) && Object.values(data).every(v=>typeof v==='string'),'درخواست نامعتبر است.',400);
 const db=storage(),now=Date.now();
 if(new URL(request.url).searchParams.get('lab')==='1')return await labRequest(data,auth,now);
 if(!auth){
  operation=data.action;

  if(data.action==='decide-exchange'){
   const actor=await actorFor('admin');
   requireThat(!actor.actingRole&&['approved','rejected'].includes(data.decision),'تصمیم مدیر سامانه لازم است.',403);
   const s=await readSwap(data.id);
   requireThat((s.state==='pending'||s.state==='approved'&&data.decision==='rejected')&&s.uid===data.chip&&s.body===data.body,'درخواست تغییر کرده است.');
   requireThat(data.decision==='rejected'||s.requester!==actor.userId,'تأییدکننده باید با درخواست‌کننده متفاوت باشد.',403);
   if(data.decision==='approved')await approveExchange(s,actor.userId,data.releaseKey,now);
   else await transition(s,{...s,state:'rejected',decisionBy:actor.userId,decisionAt:now},actor.userId,now);
   return reply({decided:true});
  }
  if(data.action==='lab-result'){
   const actor=await actorFor('board-operator');
   const {job,verdict}=data,note=data.note?.trim()||'';
   requireThat(new URL(request.url).searchParams.get('role')==='board-operator'&&/^[1-9]\d{0,14}$/.test(job)&&
    ['pass','fail','review'].includes(verdict)&&note.length<=400&&(verdict==='pass'||note),'نتیجه و توضیح آزمون را بررسی کنید.',400);
   const report={verdict,note,by:actor.name,at:now};
   const saved=await db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    SELECT 'board-lab-result:'||id,'board_lab_result',?,?,?,1 FROM board_station_lab
    WHERE id=? AND operator=? AND code IS NOT NULL AND failure IS NULL AND body=?
    ON CONFLICT(id) DO NOTHING RETURNING id`).bind(JSON.stringify(report),actor.userId,new Date(now).toISOString(),Number(job),actor.userId,data.body||'').first();
   requireThat(saved,'فقط یک نتیجه برای پروگرام موفق خودتان قابل ثبت است. سوابق آزمایشی را تازه کنید.');
   return reply(report);
  }
  if(data.action==='set-trials'){
   const actor=await actorFor('admin');
   requireThat(!actor.actingRole&&new URL(request.url).searchParams.get('role')==='admin','انتخاب نسخه‌های آزمایشی با مدیر سیستم است.',403);
   return await setTrials(data,actor.userId,now,actor.name);
  }
  if(data.action==='approve'){
   const role=new URL(request.url).searchParams.get('role')??'technical';
   requireThat(role==='technical'||role==='admin','انتخاب نسخه با مسئول فنی یا مدیر سامانه است.',403);
   const actor=await actorFor(role);
   const {product,firmware}=data;
   requireThat(product&&firmware&&/^\d+$/.test(data.revision),'محصول و نسخه لازم است.',400);
   const {file,meta}=await checked(product,firmware);
   const dynamic=needsManagedAgent(product,firmware);
   if(dynamic||testedReleases.some(v=>v.productId===product&&v.board===controllerBoard&&v.protocol===stationProtocol))
    requireThat(role==='admin'&&!actor.actingRole,'انتخاب برنامهٔ تولید با مدیر سیستم است.',403);
   if(dynamic){
    requireThat(data.productionHash===file.sha256,'تأیید جداگانهٔ فایل برای تولید لازم است.',403);
    await imageBytes(file);
   }
   const revision=Number(data.revision);
   requireThat(Number.isSafeInteger(revision)&&revision<Number.MAX_SAFE_INTEGER,'شمارهٔ بازبینی معتبر نیست.',400);
   const withProtocol=await hasColumns('board_station_policy');
   requireThat(!dynamic||withProtocol,'برای ثبت تولید این نسخه، ساختار جدید ایستگاه لازم است.');
   const generation=dynamic?stationProtocol:testedReleases.find(v=>v.versionId===firmware&&v.productId===product)?.protocol||'HN-SWD-1';
   const change=db.prepare(`INSERT INTO board_station_policy(product_id,firmware_id,file_hash,revision,approved_by,approved_at${withProtocol?",protocol":""})
    SELECT id,?,?,1,?,?${withProtocol?",?":""} FROM records WHERE kind='product' AND id=? AND
    (?=0 OR EXISTS(SELECT 1 FROM board_station_policy WHERE product_id=? AND revision=?))
    ON CONFLICT(product_id) DO UPDATE SET firmware_id=excluded.firmware_id,file_hash=excluded.file_hash,
    revision=revision+1,${withProtocol?"protocol=excluded.protocol,":""}approved_by=excluded.approved_by,approved_at=excluded.approved_at WHERE revision=?`)
    .bind(firmware,file.sha256,actor.userId,now,...(withProtocol?[generation]:[]),product,revision,product,revision,revision);
   // Save the previous version and the new policy in the same guarded transaction.
   const event=db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    SELECT ?,'board_policy_event',json_object('product',r.id,'revision',?,'name',?,'previous',p.firmware_id,
     'previousBy',p.approved_by,'previousAt',p.approved_at,'firmware',?,'hash',?),?,?,r.id IS NOT NULL AND coalesce(p.revision,0)=?
    FROM (SELECT ? AS product) input LEFT JOIN records r ON r.id=input.product AND r.kind='product' LEFT JOIN board_station_policy p ON p.product_id=r.id`)
    .bind('board-policy-log:'+product+':'+(revision+1),revision+1,actor.name,firmware,file.sha256,actor.userId,new Date(now).toISOString(),revision,product);
   try{await db.batch([event,change])}
   catch(e){if(/constraint|inventory_operation_guard/i.test(String(e)))throw new AccessError('انتخاب تولید تغییر کرده است. مدل را دوباره باز کنید.',409);throw e}
   return reply({revision:revision+1,by:actor.name,at:now});
  }
  const actor=await actorFor('board-operator');
  if(data.action==='request-exchange')return await requestSwap(data,actor,now);
  if(data.action==='continue-exchange'||data.action==='cancel-exchange'){
   const s=await readSwap(data.id);
   requireThat(s.requester===actor.userId&&s.body===data.body&&s.uid===data.chip&&
    /^[a-f0-9]{512}$/.test(data.agent)&&s.station===await digest(data.agent),
    'ادامهٔ تعویض فقط با همان مسئول پروگرام، برد و ایستگاه ممکن است.',403);
   if(data.action==='cancel-exchange'){
    requireThat(s.state==='pending'||s.state==='approved','امکان تغییر برد پس از صدور مجوز یا بسته شدن درخواست وجود ندارد.');
    await transition(s,{...s,state:'rejected',cancelledBy:actor.userId,cancelledAt:now},actor.userId,now);
    return reply({cancelled:true});
   }
   requireThat(s.state==='pending','وضعیت درخواست تغییر کرده است. وضعیت تعویض را دوباره بررسی کنید.');
   await approveExchange(s,actor.userId,data.releaseKey,now,data);
   return reply({swap:await describeSwap(await readSwap(s.id))});
  }
  if(data.action==='issue-exchange')return await issueSwap(data,actor,now,new URL(request.url).origin);
  if(data.action==='return-interrupted')return await returnToQueue(data,actor.userId,now);
  if(data.action==='reserve'){
   requireThat(!!data.product&&!!data.requestId&&Object.keys(data).every(k=>['requestId','product','action','agent','resume','catalog'].includes(k)),'محصول را انتخاب کنید.',400);
   const active=await policy(data.product);
   requireAgent(data.product,active.version,data);
   protocolFor({generation:stationProtocol},active.version);
   const recycled=await pickRetry(data.product,data.requestId,actor.userId,data.agent,now,active,data.resume==='1');
   if(recycled)return reply({product:data.product,...recycled,requiresErase:true,revision:active.revision,
    model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
   await reserveSerials(actor,data.requestId,data.product,1,true,data.agent?await digest(data.agent):'');
   const row=await db.prepare(`SELECT s.serial FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id
    WHERE s.run_id=? AND s.product_id=? AND r.actor=? AND json_extract(r.payload,'$.serialGeneration')=?`)
    .bind(data.requestId,data.product,actor.userId,stationProtocol).first<{serial:string}>();
   requireThat(row,'نتیجهٔ تخصیص سریال در دسترس نیست.');
   return reply({product:data.product,body:row.serial,revision:active.revision,model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
  }
  const body=data.body?.trim();
  requireThat(data.action==='issue'&&data.product&&Object.keys(data).every(k=>['body','action','product','revision','agent','chip','memory','retryCapable','claim','catalog'].includes(k)),'مدل و سریال را بررسی کنید.',400);
  const reserved=await reservation(body),product=reserved.product_id;
  requireThat(product===data.product,'مدل انتخابی با سریال بدنه مطابقت ندارد.');
  const {file,revision,version}=await policy(product);
  requireAgent(product,version,data);
  const protocol=protocolFor(reserved,version);
  if(protocol===stationProtocol)boardSerial(0,body,protocol);
  requireThat(String(revision)===data.revision,'نسخه تغییر کرده است. دوباره استعلام بگیرید.');
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const holds=protocol===stationProtocol?(await db.prepare("SELECT id,json_extract(payload,'$.body') body FROM inventory_operations WHERE id IN (?,?) AND kind='board_erase_hold'")
   .bind(chipHold(data.chip),serialHold(body)).all<{id:string;body:string}>()).results:[];
  if(data.chip)await checkReservation(data.chip,now);
  if(protocol===stationProtocol&&data.memory==='erase'&&data.chip)await checkEraseTarget(data.chip);
  const retry=holds.length>0;
  const prior=holds.find(r=>r.id===chipHold(data.chip))?.body;
  if(retry){
   requireThat(data.retryCapable==='1'&&data.memory==='erase'&&await hasColumns('board_station_jobs'),'برای سفارش برگشتی یا برد قبلی، واسط جدید و «پاک‌کردن کامل» لازم است.');
  }
  const wrapped=await seal(data,secret,retry?prior||'000000':undefined);
  const hash=await digest(secret),expires=now+1800000;
  const issuedHash=retry?'retry:'+hash:hash;
  // Returning a checkpoint retires its ticket and archives its chip before this renewal.
  const previous=await db.prepare('SELECT id,protocol,ticket_hash,failure FROM board_station_jobs WHERE body=?').bind(body).first<{id:number;protocol:string;ticket_hash:string;failure:string|null}>();
  const leased=previous?.failure==='queued';
  requireThat(leased===!!data.claim,'این سریال به درخواست دیگری مربوط است. دوباره درخواست سریال بزنید.');
  const claim=leased?'queue:'+await digest(data.claim):'';
  const leaseCheck=leased?'ticket_hash=? AND station_key=? AND expires>?':"expires<=? AND coalesce(failure,'')!='queued'";
  const leaseArgs=leased?[claim,wrapped.fingerprint,now]:[now];
  requireThat(!previous||previous.protocol===protocol,'نسل سفارش قبلی مغایر است.');
  const delivery=await deliveryFor('board_station_jobs');
  const row=previous
   ?await db.prepare(`UPDATE board_station_jobs SET expires=?,ticket_hash=?,${delivery.renewal}operator=?,issued_at=?,failure=NULL,firmware_id=?,file_hash=?
     WHERE id=? AND body=? AND code IS NULL AND ticket_hash=? AND ${leaseCheck} AND (NOT ${delivery.sent()} OR failure IS NOT NULL) AND (uid IS NULL OR (uid=? AND firmware_id=? AND file_hash=?)) RETURNING id`)
     .bind(expires,...delivery.issue(issuedHash,wrapped.fingerprint),actor.userId,now,version,file.sha256,previous.id,body,previous.ticket_hash,...leaseArgs,data.chip,version,file.sha256).first<{id:number}>()
   :await db.prepare(`INSERT OR IGNORE INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash${delivery.columns})
     VALUES(?,?,?,?,?,?,?,?${delivery.value}) RETURNING id`).bind(body,version,file.sha256,actor.userId,now,expires,protocol,...delivery.issue(issuedHash,wrapped.fingerprint)).first<{id:number}>();
  requireThat(row,'این بدنه قبلاً ثبت شده یا مجوز فعال دارد.');
  if(protocol===stationProtocol)await db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_reference',?,?,?,1)")
   .bind('board-ref:'+await reference(hash),JSON.stringify({body}),actor.userId,new Date(now).toISOString()).run();
  await bindAdminTicket(actor,hash);
  return reply({origin:new URL(request.url).origin,protocol,body,serial:boardSerial(row.id,body,protocol),...wrapped});
 }
 requireThat(!('serial' in data),'سریال برد فقط در هم‌نفس تعیین می‌شود.',400);
 requireThat(/^Bearer [a-f0-9]{64}$/.test(auth),'مجوز نامعتبر است.',401);
 const delivery=await deliveryFor('board_station_jobs'),token=await digest(auth.slice(7));
 if(data.action==='returned'){
  const event=await recovered(await reference(token));
  requireThat(event&&event.body===data.body&&event.uid===data.uid&&event.sha256===data.sha256,'بازگشت این سفارش هنوز ثبت نشده است.',409);
  return reply({body:event.body,returned:true});
 }
 const grant=await db.prepare("SELECT json_extract(payload,'$.id') id FROM inventory_operations WHERE id=? AND kind='board_exchange_ticket'").bind('board-grant:'+token).first<{id:string}>();
 // Only used by the native pre-write checkpoint. Delivery may have won
 // the race with a lost download response, but no flash call was made.
 if(data.action==='fetch-failed'){
  const ref=await db.prepare("SELECT payload FROM inventory_operations WHERE id=? AND kind='board_reference'").bind('board-ref:'+await reference(token)).first<{payload:string}>();
  requireThat(ref&&JSON.parse(ref.payload).body===data.body,'سفارش دریافت فایل معتبر نیست.',403);
  if(grant){
   const swap=await readSwap(grant.id);
   requireThat(swap.ticket===token&&swap.body===data.body,'مجوز معتبر نیست.',403);
   if(swap.state!=='failed')await swapAgent(grant.id,token,{...data,action:'failed'},now);
  }else{
   await db.prepare(`UPDATE board_station_jobs SET failure='verification',expires=0
    WHERE body=? AND ticket_hash IN (?,?) AND protocol=? AND code IS NULL AND recorded_at IS NULL`)
    .bind(data.body,token,'retry:'+token,stationProtocol).run();
  }
  return reply({body:data.body,reported:true});
 }
 if(grant)return await swapAgent(grant.id,token,data,now);
 const job=await db.prepare(`SELECT id,protocol,operator,body,firmware_id,file_hash,uid,code,expires,ticket_hash FROM board_station_jobs WHERE ${delivery.lookup} AND (expires>? OR (?=1 AND ${delivery.sent()}))`).bind(...delivery.keys(token),now,data.action==='complete'?1:0).first<Job>();
 requireThat(job&&job.body===data.body,'مجوز پیدا نشد یا مهلت آن تمام شده است.',403);
 requireThat(await hasRole(job.operator,'board-operator',token),'دسترسی مسئول پروگرام لغو شده است.',403);
 const key=job.ticket_hash;
 if(data.action==='failed'&&!job.code){
  const failed=await db.prepare("UPDATE board_station_jobs SET failure='verification',expires=CASE WHEN protocol='HN-SWD-2' THEN 0 ELSE expires END WHERE id=? AND ticket_hash=? AND code IS NULL RETURNING id").bind(job.id,key).first();
  requireThat(failed,'وضعیت سفارش تغییر کرد.');
  return reply({reported:true});
 }
 const serial=boardSerial(job.id,job.body,job.protocol),uid=data.uid;
 if(data.action==='complete'&&job.code){
  requireThat(job.uid===uid&&job.code===data.code&&job.file_hash===data.sha256,'نتیجه قبلاً با مشخصات دیگری ثبت شده است.');
  return reply({code:job.code,body:job.body,recorded:true});
 }
 requireThat(!job.code,'برای این سفارش نتیجه ثبت شده است.');
 // A completed write reports its original, still qualified binary even if
 // the default for new writes changed after the chip was bound.
 const {file,meta}=data.action==='complete'&&job.uid&&job.uid===uid
  ?await checked((await reservation(job.body)).product_id,job.firmware_id)
  :await release(job.firmware_id,job.body);
 requireThat(job.file_hash===file.sha256,'نسخه تغییر کرده است.');
 if(data.action==='inspect')return reply({target:meta.deviceModel,durableFetch:job.protocol===stationProtocol&&!job.ticket_hash.startsWith('sealed:'),version:meta.version,model:meta.deviceModel,board:meta.board,body:job.body,serial,sha256:file.sha256,protocol:job.protocol});
 requireThat(/^[a-f0-9]{24}$/.test(uid)&&!/^([0]{24}|[f]{24})$/.test(uid)&&(!job.uid||job.uid===uid),'شناسه برد تطبیق ندارد.');
 if(data.action==='image'){
  const bytes=await imageBytes(file);
  const check=roleCheck(job.operator,'board-operator',token);
  const bound=await db.prepare(`UPDATE OR IGNORE board_station_jobs SET uid=?,${delivery.mark},failure=NULL WHERE id=? AND NOT ${delivery.sent()} AND (uid IS NULL OR uid=?) AND code IS NULL AND ticket_hash=? AND expires>?
   AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id=?)
   AND NOT EXISTS(${reservedUid})
   ${job.protocol===stationProtocol?'AND '+unregisteredChip:''}
   AND (ticket_hash GLOB 'retry:*' OR NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id IN (?,?) AND kind='board_erase_hold'))
   AND EXISTS(SELECT 1 FROM serial_reservations s JOIN board_station_policy p ON p.product_id=s.product_id
   WHERE s.serial=? AND p.firmware_id=? AND p.file_hash=?) AND EXISTS(${check.sql}) RETURNING id`)
   .bind(uid,delivery.delivered(token,now),job.id,uid,key,Date.now(),swapLock(uid),uid,now,...(job.protocol===stationProtocol?[uid,uid]:[]),chipHold(uid),serialHold(job.body),job.body,job.firmware_id,job.file_hash,...check.args).first();
  if(!bound)await checkReservation(uid,now);
  requireThat(bound,'اتصال برد به سفارش تأیید نشد. مجوز و نسخهٔ مصوب را بررسی کنید.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','X-Content-SHA256':file.sha256,
   ...(job.protocol===stationProtocol?{'X-HN-Unregistered-Uid':uid}:{})}});
 }
 requireThat(data.action==='complete'&&job.uid===uid&&data.sha256===job.file_hash&&matchesBoard(serial,uid,data.code),'کد برگشتی با تراشه و سریال سفارش مطابقت ندارد.');
 const label=job.protocol===stationProtocol&&key.startsWith('retry:')
  ?`coalesce((SELECT json_extract(payload,'$.label') FROM inventory_operations
    WHERE id='board-label:'||board_station_jobs.body AND kind='board_label_hold'),?)`:'?';
 const saved=await db.prepare(`UPDATE OR IGNORE board_station_jobs SET failure=NULL,code=?,recorded_at=?,activation_key=${label} WHERE id=? AND uid=? AND code IS NULL AND ticket_hash=? AND failure IS NULL AND ${delivery.sent()} RETURNING id`).bind(data.code,now,job.protocol===stationProtocol?crypto.randomUUID().replace(/-/g,""):null,job.id,uid,key).first();
 requireThat(saved,'نتیجه ثبت نشد. وضعیت همین سفارش را استعلام کنید.');
 return reply({code:data.code,body:job.body,recorded:true});
 }catch(e){return fail(e,operation)}
}

async function imageBytes(file:NonNullable<Awaited<ReturnType<typeof firmwareFile>>>){
 const object=await firmwareBucket().get(file.object_key);
 requireThat(object&&file.byte_size<=10485760,'فایل در دسترس نیست.',503);
 const bytes=await object.arrayBuffer();
 requireThat(bytes.byteLength===file.byte_size&&await sha256(bytes)===file.sha256,'محتوای فایل تغییر کرده است.');
 validateIntelHex(new Uint8Array(bytes),file.filename);
 return bytes;
}

function tehranDay(value:string){
 const iso=parseCalendarDay(value);
 requireThat(iso&&iso>='2023-03-21','تاریخ شمسی را مانند ۱۴۰۵/۰۹/۲۸ وارد کنید.',400);
 return Date.parse(iso+'T00:00:00+03:30');
}
// Human-readable aliases are tied to the exact artifacts. Do not edit the manifests.
function trialLabel(hash:string){
 switch(hash){
  case '67ba33fc9f129f0b78ba0992f2bc2bb116c746c766f173ae0656d6b78359979f':return 'سوشیا ۱۰ لیتری · آزمایش ۳۱ · 67ba33fc';
  case '26f9726c196991e99809cd2611a4cfda06fa138027ae7c9f317d785c73ebd509':return 'QC Reset R1 · میانبر صفر کردن ساعت · ۵۶۰۰/۵۰۰';
  case '889db2e4f1ea18baaf766a83f6d0450d74767409c2a93b0f3b2cf4e49d83b0a1':return 'سوشیا ۱۰ لیتری · زمان ثابت ۵۶۰۰/۵۰۰';
 }
}
type TrialChoice={notes?:string;version?:string;id:string;name:string;available:boolean;selected:boolean;hash:string;requiresUpdate:boolean;managed?:boolean};
const labPolicyKey=(product:string)=>'board-trials:'+product;
async function trialCatalog(products:string[],choices?:Candidate[]){
 const allowed=labReleases.filter(v=>products.includes(v.productId)&&v.protocol===stationProtocol);
 const lists=new Map<string,{revision:number;items:TrialChoice[]}>();
 if(!products.length)return lists;
 const db=storage();
 const rows=await db.prepare(`SELECT f.version_id id,f.sha256 hash,json_extract(r.payload,'$.deviceModel') model,
  json_extract(r.payload,'$.board') board,json_extract(r.payload,'$.version') version,json_extract(r.payload,'$.notes') notes
  FROM firmware_files f JOIN records r ON r.id=f.version_id AND r.kind='firmware'
  WHERE f.version_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(allowed.map(v=>v.versionId)))
  .all<{id:string;hash:string;model:string;board:string;version:string;notes?:string}>();
 const saved=await db.prepare(`SELECT id,payload FROM inventory_operations WHERE kind='board_trials'
   AND id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(products.map(labPolicyKey))).all<{id:string;payload:string}>();
 for(const v of allowed){
  const cfg=saved.results.find(p=>p.id===labPolicyKey(v.productId));
  const selection=cfg?JSON.parse(cfg.payload) as {revision:number;ids:string[]}:null;
  const f=rows.results.find(r=>r.id===v.versionId&&r.board===v.board&&r.model===v.deviceModel&&r.hash===v.sha256);
  const list=lists.get(v.productId)??{revision:selection?.revision??0,items:[] as TrialChoice[]};
  list.items.push({id:v.versionId,name:trialLabel(v.sha256)||v.label||f?.version||v.sha256.slice(0,8),notes:f?.notes,version:f?.version,hash:v.sha256,
   ...(v.deviceModel!=='SA10'&&v.board===controllerBoard?{managed:true}:{}),
   available:!!f,requiresUpdate:!!v.adminOnly,selected:!!f&&(selection?selection.ids.includes(v.versionId):!v.adminOnly)});
  lists.set(v.productId,list);
 }
 const selections=new Map(saved.results.map(row=>[row.id,JSON.parse(row.payload) as {revision:number;ids:string[];hashes?:Record<string,string>}]));
 const ids=[...new Set([...selections.values()].flatMap(s=>s.ids))];
 for(const c of choices??await candidates(products,ids)){
  const selection=selections.get(labPolicyKey(c.product));
  const list=lists.get(c.product)??{revision:selection?.revision??0,items:[]};
  if(list.items.some(v=>v.id===c.id))continue;
  const selected=!!selection?.ids.includes(c.id)&&selection.hashes?.[c.id]===c.hash;
  list.items.push({id:c.id,name:trialLabel(c.hash)||c.name+' · '+c.version,notes:c.notes,version:c.version,hash:c.hash,managed:true,requiresUpdate:true,available:true,selected});
  lists.set(c.product,list);
 }
 return lists;
}
async function setTrials(data:Record<string,string>,actor:string,now:number,name:string){
 const db=storage(),{product}=data,ids=data.ids?data.ids.split(','):[];
 const list=(await trialCatalog([product],await candidates([product]))).get(product);
 requireThat(list&&list.revision.toString()===data.revision&&new Set(ids).size===ids.length&&
  ids.every(id=>list.items.some(v=>v.id===id&&v.available)),'نسخه یا انتخاب مدیر تغییر کرده است. فهرست را دوباره بگیرید.');
 const revision=list.revision+1,at=new Date(now).toISOString(),key=labPolicyKey(product);
 const hashes=Object.fromEntries(list.items.filter(i=>ids.includes(i.id)).map(i=>[i.id,i.hash]));
 const dynamic=ids.filter(id=>!labReleases.some(v=>v.productId===product&&v.versionId===id));
 if(dynamic.length)requireThat(data.labHashes===ids.map(id=>hashes[id]).join(','),'فایل آزمایشی تغییر کرده است. فهرست را دوباره بگیرید.');
 const payload=JSON.stringify({revision,ids,hashes,product,name,previous:list.items.filter(i=>i.selected).map(i=>i.id)});
 try{
  await db.batch([
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_trials_event',?,?,?,
    coalesce((SELECT json_extract(payload,'$.revision') FROM inventory_operations WHERE id=?),0)=?)`)
    .bind('board-trials-log:'+product+':'+revision,payload,actor,at,key,list.revision),
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'board_trials',?,?,?,1)
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created`).bind(key,payload,actor,at)
  ]);
 }catch(e){if(/constraint|inventory_operation_guard/i.test(String(e)))throw new AccessError('انتخاب مدیر تغییر کرده است.',409);throw e}
 return reply({revision,at:now,by:name});
}
type Trial={ticket_hash:string;body:string;operator:string;product_id:string;model:string;version:string;firmware_id:string;file_hash:string;uid:string|null;code:string|null;failure:string|null};
// Only sealed full-erase lab tickets may ignore a failed job or its erase hold.
// A delivered production job can still receive an offline receipt after expiry.
function labEraseGuard(uid:string,now:number,retry?:{station:string;issued:number}){
 // D1 rejects a flat six-term compound SELECT. Keep both groups in a
 // single statement for the atomic delivery check, with registration first.
 const sql=`SELECT * FROM (
   SELECT 'registered' reason,body FROM board_station_jobs
   WHERE uid=? AND (code IS NOT NULL OR recorded_at IS NOT NULL)
  UNION ALL SELECT 'registered',json_extract(payload,'$.body') FROM inventory_operations
   WHERE id>='board-previous:' AND id<'board-previous;' AND kind='board_previous' AND json_extract(payload,'$.uid')=?
  ) UNION ALL SELECT * FROM (
   SELECT 'active',body FROM board_station_jobs WHERE uid=?
   AND coalesce(failure,'') NOT IN ('verification','returned')
   AND (expires>? OR delivered_at IS NOT NULL OR ticket_hash GLOB 'sent:*')
  UNION ALL SELECT 'active',json_extract(payload,'$.body') FROM inventory_operations
   WHERE ${swapRange} AND json_extract(payload,'$.uid')=? AND ${currentSwap(now)}
  UNION ALL SELECT 'active',NULL FROM inventory_operations WHERE id=?
  UNION ALL SELECT 'active',body FROM board_station_lab WHERE uid=? AND code IS NULL AND failure IS NULL AND expires>?
   ${retry?'AND NOT (station_key IS ? AND delivered_at IS NOT NULL AND delivered_at<=?)':''}
  ) LIMIT 1`;
 return {sql,args:[uid,uid,uid,now,uid,swapLock(uid),uid,now,...(retry?[retry.station,retry.issued]:[])]};
}
async function labStop(guard:ReturnType<typeof labEraseGuard>){
 const hit=await storage().prepare(guard.sql).bind(...guard.args).first<{reason:string;body:string|null}>();
 if(!hit)return;
 const serial=hit.body&&/^(?:\d{1,20}|[A-Za-z0-9._-]{1,60}-\d{8}-\d{4,8})$/.test(hit.body)?hit.body:'';
 const detail=serial?' برای سریال '+serial:'';
 const error=hit.reason==='registered'
  ?'این برد'+detail+' ثبت موفق تولید دارد. حافظه پاک نشد. پاک‌کردن این برد به تأیید مدیر سیستم نیاز دارد.'
  :'عملیات این برد'+detail+' هنوز باز است. حافظه پاک نشد. ابتدا نتیجهٔ عملیات قبلی را مشخص کنید.';
 return Response.json({error},{status:409,headers:{...headers,'X-HN-Lab-Stop':hit.reason,'X-HN-Lab-Serial':serial}});
}
const labErrors={
 access:'بررسی دسترسی کارشناس انجام نشد. سریال آزمایشی صادر نشد. اتصال به هم‌نفس را بررسی کنید.',
 version:'سرور نتوانست مجوز نسخهٔ آزمایشی و فایل آن را بررسی کند. سریالی صادر نشد. صفحه را تازه‌سازی کنید.',
 station:'آماده‌سازی مجوز ایستگاه انجام نشد. سریال آزمایشی صادر نشد. اتصال ایستگاه را دوباره بررسی کنید.',
 guard:'سرور نتوانست سوابق برد را برای پاک‌کردن کامل بررسی کند. سریال آزمایشی صادر نشد و برد پاک نشد. اگر خطا تکرار شد، به مدیر سامانه اطلاع دهید.',
 issue:'ثبت سریال آزمایشی در سرور قطعی نیست. فرمان پروگرام ارسال نشد. پیش از درخواست مجدد، «سوابق پروگرام» و سپس «سوابق آزمایشی» را بررسی کنید.',
 grant:'سریال آزمایشی ثبت شد ولی مجوز ایستگاه تکمیل نشد. پروگرام شروع نشد. سوابق آزمایشی را بررسی کنید.',
 inspect:'بررسی مجوز آزمایشی در سرور انجام نشد. فایل به ایستگاه تحویل نشد.',
 image:'سرور نتوانست فایل آزمایشی را تحویل دهد. سوابق آزمایشی همین سریال را بررسی کنید.',
 receipt:'ثبت نتیجهٔ آزمایش در سرور قطعی نیست. پروگرام را تکرار نکنید. سوابق آزمایشی همین سریال را بررسی کنید.'
};
async function labRequest(data:Record<string,string>,auth:string|null,now:number){
 let stage:keyof typeof labErrors=!auth?'access':data.action==='image'?'image':data.action==='complete'||data.action==='failed'?'receipt':'inspect';
 try{
 const db=storage();
 if(!auth){
  const actor=await actorFor('board-operator');
  requireThat(data.action==='issue'&&!!data.product&&Object.keys(data).every(k=>['action','product','trial','agent','chip','memory','catalog','retryLab'].includes(k)),'درخواست آزمون معتبر نیست.',400);
  stage='version';
  const release=(await trialCatalog([data.product])).get(data.product)?.items.find(v=>v.id===data.trial&&v.selected);
  requireThat(release,'نسخهٔ آزمایشی این محصول در دسترس نیست.');
  if(release.managed)requireThat(data.catalog==='models','برای این نسخه، واسط ویندوز با پشتیبانی از همهٔ مدل‌های سازگار لازم است.');
  else requireThat(!release.requiresUpdate||data.catalog==='1','واسط ویندوز را یک بار به نسخهٔ دارای انتخاب برنامه به‌روز کنید.');
  const {file,meta}=await checked(data.product,data.trial,true);
  stage='station';
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const wrapped=await seal(data,secret);
  const hash=await digest(secret);
  const delivery=await deliveryFor('board_station_lab');
  // The erase permission and chip come from the same fields as the sealed
  // command. Later image requests cannot choose or change the memory mode.
  const erase=data.memory==='erase';
  if(!erase)await checkReservation(data.chip,now);
  if(erase&&delivery.columns){
   stage='guard';
   const stop=await labStop(labEraseGuard(data.chip,now,data.retryLab==='1'?{station:wrapped.fingerprint,issued:now}:undefined));
   if(stop)return stop;
  }
  stage='issue';
  const ticket=await db.prepare(`WITH next AS (SELECT coalesce(max(body),'990001')+1 AS n FROM board_station_lab)
    INSERT INTO board_station_lab(body,product_id,model,version,firmware_id,file_hash,operator,issued_at,expires,ticket_hash${delivery.columns}${erase?',erase_uid':''})
    SELECT CAST(n AS TEXT),r.id,trim(coalesce(json_extract(r.payload,'$.name'),'')||' '||coalesce(json_extract(r.payload,'$.model'),'')),?,?,?,?,?,?,?${delivery.value}${erase?',?':''}
    FROM records r CROSS JOIN next WHERE r.kind='product' AND r.id=? AND n<=999999
    AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=CAST(n AS TEXT))
    AND NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND id='device:'||n)
    AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=CAST(n AS TEXT))
    RETURNING body`).bind(meta.version,data.trial,file.sha256,actor.userId,now,now+1800000,...delivery.issue(hash,wrapped.fingerprint),...(erase?[data.chip]:[]),data.product).first<{body:string}>();
  requireThat(ticket,'محصول یا سریال آزمایشی در دسترس نیست.');
  stage='grant';
  await bindAdminTicket(actor,hash);
  return reply({lab:true,protocol:stationProtocol,body:ticket.body,serial:ticket.body,...wrapped});
 }
 requireThat(/^Bearer [a-f0-9]{64}$/.test(auth)&&!('serial' in data),'مجوز آزمایشی معتبر نیست.',401);
 const delivery=await deliveryFor('board_station_lab'),token=await digest(auth.slice(7));
 // Older lab tables lack erase_uid. Such tickets always retain the original keep rules.
 const job=await db.prepare(`SELECT * FROM board_station_lab WHERE ${delivery.lookup} AND (expires>? OR (?=1 AND ${delivery.sent()}))`).bind(...delivery.keys(token),now,data.action==='complete'?1:0).first<Trial & {erase_uid?:string;station_key?:string;issued_at:number}>();
 requireThat(job&&job.body===data.body&&await hasRole(job.operator,'board-operator',token),'مجوز آزمایشی در دسترس نیست.',403);
 const hash=job.ticket_hash;
 const {action,uid,code}=data;
 if(action==='failed'){
  const result=await db.prepare("UPDATE board_station_lab SET failure='verification' WHERE ticket_hash=? AND code IS NULL RETURNING body").bind(hash).first();
  requireThat(result,'آزمون تکمیل شده است.');return reply({reported:true});
 }
 requireThat(!job.failure&&(!job.code||action==='complete'),'این مجوز بسته شده است.');
 const {file,meta}=await checked(job.product_id,job.firmware_id,true);
 requireThat(job.file_hash===file.sha256&&job.version===meta.version,'فایل آزمایش تغییر کرده است.');
 const rule=labReleases.find(v=>v.versionId===job.firmware_id&&v.productId===job.product_id);
 if(action!=='complete'){
  const choices=(await trialCatalog([job.product_id])).get(job.product_id);
  requireThat(choices?.items.some(v=>v.selected&&v.id===job.firmware_id),'مدیر این نسخه را از آزمایش خارج کرده است.');
 }
 if(action==='inspect')return reply({target:meta.deviceModel,lab:true,version:job.version,model:job.model,board:meta.board,body:job.body,serial:job.body,sha256:file.sha256,protocol:stationProtocol});
 requireThat(/^[a-f0-9]{24}$/.test(uid)&&!/^0+$|^f+$/.test(uid)&&(!job.uid||job.uid===uid)&&data.sha256===job.file_hash,'برد یا فایل آزمایشی مطابقت ندارد.');
 if(action==='image'){
  const bytes=await imageBytes(file);
  const check=roleCheck(job.operator,'board-operator',token);
  requireThat(!job.erase_uid||job.erase_uid===uid,'تراشه با مجوز پاک‌کردن آزمایشی مطابقت ندارد.');
  const guard=job.erase_uid?labEraseGuard(uid,Date.now(),job.station_key?{station:job.station_key,issued:job.issued_at}:undefined):null;
  const bound=await db.prepare(`UPDATE OR IGNORE board_station_lab SET uid=?,${delivery.mark} WHERE ticket_hash=? AND expires>? AND NOT ${delivery.sent()}
   AND (uid IS NULL OR uid=?) AND code IS NULL AND failure IS NULL
   ${guard?`AND erase_uid=? AND NOT EXISTS(${guard.sql})`:`AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
   AND NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id IN (?,?)) AND NOT EXISTS(${reservedUid})`}
   AND coalesce((SELECT EXISTS(SELECT 1 FROM json_each(payload,'$.ids') WHERE value=?)
    FROM inventory_operations WHERE id=? AND kind='board_trials'),?)=1
   AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=?) AND EXISTS(${check.sql}) RETURNING body`)
   .bind(uid,delivery.delivered(token,now),hash,Date.now(),uid,uid,...(guard?guard.args:[chipHold(uid),swapLock(uid),uid,now]),job.firmware_id,labPolicyKey(job.product_id),rule&&!rule.adminOnly?1:0,job.body,...check.args).first();
  if(!bound&&guard){const stop=await labStop(guard);if(stop)return stop}
  requireThat(bound,'برد یا سریال قبلاً استفاده شده است.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream',...(guard?{'X-HN-Lab-Erase-Uid':uid}:{})}});
 }
 requireThat(action==='complete'&&job.uid===uid&&matchesBoard(job.body,uid,code),'کد برگشتی با برد آزمایشی مطابقت ندارد.');
 const saved=await db.prepare(`UPDATE board_station_lab SET code=?,recorded_at=coalesce(recorded_at,?)
  WHERE ticket_hash=? AND ${delivery.sent()} AND uid=? AND (code IS NULL OR code=?) AND failure IS NULL
  AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=body) RETURNING body`)
  .bind(code,now,hash,uid,code).first();
 requireThat(saved,'نتیجهٔ آزمایش قابل ثبت نیست.');
 return reply({lab:true,recorded:true,body:job.body,code,activation:activationFromValidatedDigits(code)});
 }catch(e){return fail(e,'',stage)}
}
