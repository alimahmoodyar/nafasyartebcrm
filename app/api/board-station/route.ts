import {parseCalendarDay} from '@/lib/persian-date';
import {reserveSerials} from '@/lib/reserve-serials';
import {deviceLabels,resolveBoardLink} from '@/lib/registered-board';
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

async function seal(data:Record<string,string>,secret:string){
 const {agent,chip,memory}=data;
 requireThat(/^[89a-f][a-f0-9]{510}[13579bdf]$/.test(agent)&&/^[a-f0-9]{24}$/.test(chip)&&!/^0+$|^f+$/.test(chip)&&['keep','erase'].includes(memory),'اتصال برد و نسخهٔ ایستگاه ویندوز را بررسی کنید.',400);
 const fingerprint=await digest(agent);
 const bytes=Uint8Array.from(agent.match(/../g)!,x=>parseInt(x,16));
 const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),e:'AQAB'}, {name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const sealed=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},key,new TextEncoder().encode([secret,chip,memory].join('|'))))));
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
  lookup:full?'(ticket_hash IN (?,?) OR (ticket_hash=? AND station_key IS NOT NULL))':'ticket_hash IN (?,?)',
  keys:(hash:string)=>full?['sealed:'+hash,'sent:'+hash,hash]:['sealed:'+hash,'sent:'+hash],
  mark:full?'delivered_at=?':'ticket_hash=?',
  delivered:(hash:string,time:number)=>full?time:'sent:'+hash
 };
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
 requireThat((approved?.protocol||'HN-SWD-1')===protocol,'نسخهٔ برد با نسل این سریال سازگار نیست.');
 return protocol;
}
async function checked(productId:string,firmware:string,lab=false){
 const file=await firmwareFile(firmware),meta=(await firmwareRecord(firmware)).data;
 requireThat(file && (lab?labReleases:testedReleases).some(v=>(!lab||v.protocol===stationProtocol)&&v.productId===productId&&v.versionId===firmware&&v.board===meta.board&&v.deviceModel===meta.deviceModel&&v.sha256===file.sha256),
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
 p.firmware_id AS active,coalesce(p.revision,0) AS revision FROM records r LEFT JOIN board_station_policy p ON p.product_id=r.id
 WHERE r.kind='product'`;
function fail(e:unknown,operation=""){
 const denied=accessResponse(e);if(denied)return denied;
 if(/no such column: .*erase_uid|board_station_lab has no column named erase_uid/i.test(String(e))){
  return Response.json({error:'پاک‌کردن کامل آزمایشی به به‌روزرسانی ۰۰۴۸ پایگاه داده نیاز دارد. سریالی صادر نشد.'},{status:503,headers});
 }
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
 if(view==='models'){
  requireThat(role==='technical'||role==='admin'||role==='board-operator','دسترسی به مدل‌ها مجاز نیست.',403);
  const items=await db.prepare(catalogSQL+' AND r.id>? ORDER BY r.id LIMIT 101').bind(q.get('after')||'').all<{productId:string}>();
  const models=items.results.slice(0,100);
  const lab=q.get('lab')==='1'&&role==='board-operator';
  return reply({models:lab?models.map(m=>({...m,trial:trialRelease(m.productId)?.versionId||null})):models,after:items.results.length>100?models.at(-1)?.productId:null});
 }
 if(view==='versions'){
  requireThat(role==='technical'||role==='admin','انتخاب نسخه با مسئول فنی یا مدیر سامانه است.',403);
  const product=q.get('product')||'';
  const releases=testedReleases.filter(v=>v.productId===product);
  const versions=[];
  for(const item of releases){
   const {meta}=await checked(product,item.versionId);
   versions.push({id:item.versionId,board:item.board,version:meta.version,model:item.deviceModel});
  }
  return reply({versions});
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
  const done=await db.prepare(`SELECT j.code,j.protocol,json_extract(f.payload,'$.deviceModel') AS model,
    json_extract(f.payload,'$.version') AS version,json_extract(f.payload,'$.board') AS board
    FROM board_station_jobs j JOIN records f ON f.id=j.firmware_id
    WHERE j.body=? AND j.recorded_at IS NOT NULL AND j.code IS NOT NULL AND j.failure IS NULL`)
    .bind(body).first<{model:string;version:string;board:string;code:string}>();
  if(done){
   const qr=(await deviceLabels(db,new URL(request.url).origin,[body])).get(body);
   return reply({product,body,...done,printedOnly:true,qr});
  }
  const active=await policy(product);
  protocolFor(reserved,active.version);
  return reply({product,body,revision:active.revision,model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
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
 requireThat(!lab||role==='board-operator','سوابق آزمایشی فقط برای مسئول پروگرام است.',403);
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
  const rows=await db.prepare(`SELECT j.id,j.body,j.body serial,j.code,j.uid,j.issued_at,j.recorded_at,j.model,j.version,
   CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IS NOT NULL THEN 'failed' WHEN NOT ${delivery.sent("j.")} AND j.expires<=? THEN 'expired' ELSE 'pending' END AS state
   FROM board_station_lab j WHERE ${conditions.join(' AND ')} ORDER BY j.id DESC LIMIT 31`).bind(Date.now(),...params)
   .all<{id:number;uid:string|null;code:string|null;body:string}>();
  const jobs=rows.results.slice(0,30).map(({uid,...j})=>{
   const valid=uid&&j.code&&matchesBoard(j.body,uid,j.code);
   return {...j,activation:valid?activationFromValidatedDigits(j.code!):null};
  });
  return reply({jobs,before:rows.results.length>30?jobs[29].id:null});
 }
 const audit=role==='admin'?`(SELECT m.name FROM app_members m WHERE (m.id=substr(j.operator,7) AND j.operator LIKE 'local:%') OR (m.subject=j.operator AND j.operator NOT LIKE 'local:%') LIMIT 1) AS operatorName,
 (SELECT json_extract(r.payload,'$.operator') FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id WHERE s.serial=j.body) AS issuerName,`:'';
 const rows=await db.prepare(`SELECT ${audit}j.id,j.body,j.protocol,j.code,j.issued_at,j.recorded_at,
 json_extract(f.payload,'$.version') AS version,json_extract(f.payload,'$.deviceModel') AS model,
 CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IS NOT NULL THEN 'failed' WHEN NOT ${delivery.sent("j.")} AND j.expires<=? THEN 'expired' ELSE 'pending' END AS state
 FROM board_station_jobs j JOIN records f ON f.id=j.firmware_id WHERE ${conditions.join(' AND ')} ORDER BY j.id DESC LIMIT 31`).bind(Date.now(),...params).all<{id:number;body:string;protocol:string}>();
 return reply({jobs:rows.results.slice(0,30).map(row=>({...row,serial:boardSerial(row.id,row.body,row.protocol)})),before:rows.results.length>30?rows.results[29].id:null});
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

  if(data.action==='approve'){
   const role=new URL(request.url).searchParams.get('role')??'technical';
   requireThat(role==='technical'||role==='admin','انتخاب نسخه با مسئول فنی یا مدیر سامانه است.',403);
   const actor=await actorFor(role);
   const {product,firmware}=data;
   requireThat(product&&firmware&&/^\d+$/.test(data.revision),'محصول و نسخه لازم است.',400);
   const {file}=await checked(product,firmware);
   const revision=Number(data.revision);
   const withProtocol=await hasColumns('board_station_policy');
   const generation=testedReleases.find(v=>v.versionId===firmware&&v.productId===product)?.protocol||'HN-SWD-1';
   const saved=await db.prepare(`INSERT INTO board_station_policy(product_id,firmware_id,file_hash,revision,approved_by,approved_at${withProtocol?",protocol":""})
    SELECT id,?,?,1,?,?${withProtocol?",?":""} FROM records WHERE kind='product' AND id=? AND
    (?=0 OR EXISTS(SELECT 1 FROM board_station_policy WHERE product_id=? AND revision=?))
    ON CONFLICT(product_id) DO UPDATE SET firmware_id=excluded.firmware_id,file_hash=excluded.file_hash,
    revision=revision+1,${withProtocol?"protocol=excluded.protocol,":""}approved_by=excluded.approved_by,approved_at=excluded.approved_at WHERE revision=? RETURNING revision`)
    .bind(firmware,file.sha256,actor.userId,now,...(withProtocol?[generation]:[]),product,revision,product,revision,revision).first();
   requireThat(saved,'تنظیمات تغییر کرده است. دوباره مدل را انتخاب کنید.');
   return reply(saved);
  }
  const actor=await actorFor('board-operator');
  if(data.action==='reserve'){
   requireThat(!!data.product&&!!data.requestId&&Object.keys(data).length===3,'محصول را انتخاب کنید.',400);
   const active=await policy(data.product);
   protocolFor({generation:stationProtocol},active.version);
   await reserveSerials(actor,data.requestId,data.product,1,true);
   const row=await db.prepare(`SELECT s.serial FROM serial_reservations s JOIN serial_runs r ON r.id=s.run_id
    WHERE s.run_id=? AND s.product_id=? AND r.actor=? AND json_extract(r.payload,'$.serialGeneration')=?`)
    .bind(data.requestId,data.product,actor.userId,stationProtocol).first<{serial:string}>();
   requireThat(row,'نتیجهٔ تخصیص سریال در دسترس نیست.');
   return reply({product:data.product,body:row.serial,revision:active.revision,model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
  }
  const body=data.body?.trim();
  requireThat(data.action==='issue'&&data.product&&Object.keys(data).every(k=>['body','action','product','revision','agent','chip','memory'].includes(k)),'مدل و سریال را بررسی کنید.',400);
  const reserved=await reservation(body),product=reserved.product_id;
  requireThat(product===data.product,'مدل انتخابی با سریال بدنه مطابقت ندارد.');
  const {file,revision,version}=await policy(product);
  const protocol=protocolFor(reserved,version);
  if(protocol===stationProtocol)boardSerial(0,body,protocol);
  requireThat(String(revision)===data.revision,'نسخه تغییر کرده است. دوباره استعلام بگیرید.');
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const wrapped=await seal(data,secret);
  const hash=await digest(secret),expires=now+1800000;
  // Renew only an expired ticket, keeping its original serial, chip binding and version.
  const previous=await db.prepare('SELECT id,protocol FROM board_station_jobs WHERE body=?').bind(body).first<{id:number;protocol:string}>();
  requireThat(!previous||previous.protocol===protocol,'نسل سفارش قبلی مغایر است.');
  const delivery=await deliveryFor('board_station_jobs');
  const row=previous
   ?await db.prepare(`UPDATE board_station_jobs SET expires=?,ticket_hash=?,${delivery.renewal}operator=?,issued_at=?,failure=NULL,firmware_id=?,file_hash=?
     WHERE id=? AND body=? AND code IS NULL AND expires<=? AND (NOT ${delivery.sent()} OR failure IS NOT NULL) AND (uid IS NULL OR (uid=? AND firmware_id=? AND file_hash=?)) RETURNING id`)
     .bind(expires,...delivery.issue(hash,wrapped.fingerprint),actor.userId,now,version,file.sha256,previous.id,body,now,data.chip,version,file.sha256).first<{id:number}>()
   :await db.prepare(`INSERT OR IGNORE INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,protocol,ticket_hash${delivery.columns})
     VALUES(?,?,?,?,?,?,?,?${delivery.value}) RETURNING id`).bind(body,version,file.sha256,actor.userId,now,expires,protocol,...delivery.issue(hash,wrapped.fingerprint)).first<{id:number}>();
  requireThat(row,'این بدنه قبلاً ثبت شده یا مجوز فعال دارد.');
  await bindAdminTicket(actor,hash);
  return reply({origin:new URL(request.url).origin,protocol,body,serial:boardSerial(row.id,body,protocol),...wrapped});
 }
 requireThat(!('serial' in data),'سریال برد فقط در هم‌نفس تعیین می‌شود.',400);
 requireThat(/^Bearer [a-f0-9]{64}$/.test(auth),'مجوز نامعتبر است.',401);
 const delivery=await deliveryFor('board_station_jobs'),token=await digest(auth.slice(7));
 const job=await db.prepare(`SELECT id,protocol,operator,body,firmware_id,file_hash,uid,code,expires,ticket_hash FROM board_station_jobs WHERE ${delivery.lookup} AND (expires>? OR (?=1 AND ${delivery.sent()}))`).bind(...delivery.keys(token),now,data.action==='complete'?1:0).first<Job>();
 requireThat(job&&job.body===data.body,'مجوز پیدا نشد یا مهلت آن تمام شده است.',403);
 requireThat(await hasRole(job.operator,'board-operator',token),'دسترسی مسئول پروگرام لغو شده است.',403);
 const key=job.ticket_hash;
 if(data.action==='failed'&&!job.code){
  const failed=await db.prepare("UPDATE board_station_jobs SET failure='verification' WHERE id=? AND ticket_hash=? AND code IS NULL RETURNING id").bind(job.id,key).first();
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
 if(data.action==='inspect')return reply({version:meta.version,model:meta.deviceModel,board:meta.board,body:job.body,serial,sha256:file.sha256,protocol:job.protocol});
 requireThat(/^[a-f0-9]{24}$/.test(uid)&&!/^([0]{24}|[f]{24})$/.test(uid)&&(!job.uid||job.uid===uid),'شناسه برد تطبیق ندارد.');
 if(data.action==='image'){
  const bytes=await imageBytes(file);
  const check=roleCheck(job.operator,'board-operator',token);
  const bound=await db.prepare(`UPDATE OR IGNORE board_station_jobs SET uid=?,${delivery.mark},failure=NULL WHERE id=? AND NOT ${delivery.sent()} AND (uid IS NULL OR uid=?) AND code IS NULL AND ticket_hash=? AND expires>?
   AND EXISTS(SELECT 1 FROM serial_reservations s JOIN board_station_policy p ON p.product_id=s.product_id
   WHERE s.serial=? AND p.firmware_id=? AND p.file_hash=?) AND EXISTS(${check.sql}) RETURNING id`)
   .bind(uid,delivery.delivered(token,now),job.id,uid,key,Date.now(),job.body,job.firmware_id,job.file_hash,...check.args).first();
  requireThat(bound,'اتصال برد به سفارش تأیید نشد. مجوز و نسخهٔ مصوب را بررسی کنید.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','X-Content-SHA256':file.sha256}});
 }
 requireThat(data.action==='complete'&&job.uid===uid&&data.sha256===job.file_hash&&matchesBoard(serial,uid,data.code),'کد برگشتی با تراشه و سریال سفارش مطابقت ندارد.');
 const saved=await db.prepare(`UPDATE OR IGNORE board_station_jobs SET failure=NULL,code=?,recorded_at=?,activation_key=? WHERE id=? AND uid=? AND code IS NULL AND ticket_hash=? AND ${delivery.sent()} RETURNING id`).bind(data.code,now,job.protocol===stationProtocol?crypto.randomUUID().replace(/-/g,""):null,job.id,uid,key).first();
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
function trialRelease(product:string){
 const candidates=labReleases.filter(v=>v.productId===product&&v.protocol===stationProtocol);
 return candidates.length===1?candidates[0]:null;
}
type Trial={ticket_hash:string;body:string;operator:string;product_id:string;model:string;version:string;firmware_id:string;file_hash:string;uid:string|null;code:string|null;failure:string|null};
async function labRequest(data:Record<string,string>,auth:string|null,now:number){
 const db=storage();
 if(!auth){
  const actor=await actorFor('board-operator');
  requireThat(data.action==='issue'&&!!data.product&&Object.keys(data).every(k=>['action','product','trial','agent','chip','memory'].includes(k)),'درخواست آزمون معتبر نیست.',400);
  const release=trialRelease(data.product);
  requireThat(release&&release.versionId===data.trial,'نسخهٔ آزمایشی این محصول در دسترس نیست.');
  const {file,meta}=await checked(data.product,data.trial,true);
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const wrapped=await seal(data,secret);
  const hash=await digest(secret);
  const delivery=await deliveryFor('board_station_lab');
  // The erase permission and chip come from the same fields as the sealed
  // command. Later image requests cannot choose or change the memory mode.
  const erase=data.memory==='erase';
  const ticket=await db.prepare(`WITH next AS (SELECT coalesce(max(body),'990001')+1 AS n FROM board_station_lab)
    INSERT INTO board_station_lab(body,product_id,model,version,firmware_id,file_hash,operator,issued_at,expires,ticket_hash${delivery.columns}${erase?',erase_uid':''})
    SELECT CAST(n AS TEXT),r.id,trim(coalesce(json_extract(r.payload,'$.name'),'')||' '||coalesce(json_extract(r.payload,'$.model'),'')),?,?,?,?,?,?,?${delivery.value}${erase?',?':''}
    FROM records r CROSS JOIN next WHERE r.kind='product' AND r.id=? AND n<=999999
    AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=CAST(n AS TEXT))
    AND NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND id='device:'||n)
    AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=CAST(n AS TEXT))
    RETURNING body`).bind(meta.version,data.trial,file.sha256,actor.userId,now,now+1800000,...delivery.issue(hash,wrapped.fingerprint),...(erase?[data.chip]:[]),data.product).first<{body:string}>();
  requireThat(ticket,'محصول یا سریال آزمایشی در دسترس نیست.');
  await bindAdminTicket(actor,hash);
  return reply({lab:true,protocol:stationProtocol,body:ticket.body,serial:ticket.body,...wrapped});
 }
 requireThat(/^Bearer [a-f0-9]{64}$/.test(auth)&&!('serial' in data),'مجوز آزمایشی معتبر نیست.',401);
 const delivery=await deliveryFor('board_station_lab'),token=await digest(auth.slice(7));
 const job=await db.prepare(`SELECT body,operator,product_id,model,version,firmware_id,file_hash,uid,code,failure,ticket_hash FROM board_station_lab WHERE ${delivery.lookup} AND (expires>? OR (?=1 AND ${delivery.sent()}))`).bind(...delivery.keys(token),now,data.action==='complete'?1:0).first<Trial>();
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
 if(action==='inspect')return reply({lab:true,version:job.version,model:job.model,board:meta.board,body:job.body,serial:job.body,sha256:file.sha256,protocol:stationProtocol});
 requireThat(/^[a-f0-9]{24}$/.test(uid)&&!/^0+$|^f+$/.test(uid)&&(!job.uid||job.uid===uid)&&data.sha256===job.file_hash,'برد یا فایل آزمایشی مطابقت ندارد.');
 if(action==='image'){
  const bytes=await imageBytes(file);
  const check=roleCheck(job.operator,'board-operator',token);
  const bound=await db.prepare(`UPDATE OR IGNORE board_station_lab SET uid=?,${delivery.mark} WHERE ticket_hash=? AND expires>? AND NOT ${delivery.sent()}
   AND (uid IS NULL OR uid=?) AND code IS NULL AND failure IS NULL
   AND NOT EXISTS(SELECT 1 FROM board_station_jobs WHERE uid=?)
   AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=?) AND EXISTS(${check.sql}) RETURNING body`)
   .bind(uid,delivery.delivered(token,now),hash,Date.now(),uid,uid,job.body,...check.args).first();
  requireThat(bound,'برد یا سریال قبلاً استفاده شده است.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream'}});
 }
 requireThat(action==='complete'&&job.uid===uid&&matchesBoard(job.body,uid,code),'کد برگشتی با برد آزمایشی مطابقت ندارد.');
 const saved=await db.prepare(`UPDATE board_station_lab SET code=?,recorded_at=coalesce(recorded_at,?)
  WHERE ticket_hash=? AND ${delivery.sent()} AND uid=? AND (code IS NULL OR code=?) AND failure IS NULL
  AND NOT EXISTS(SELECT 1 FROM serial_reservations WHERE serial=body) RETURNING body`)
  .bind(code,now,hash,uid,code).first();
 requireThat(saved,'نتیجهٔ آزمایش قابل ثبت نیست.');
 return reply({lab:true,recorded:true,body:job.body,code,activation:activationFromValidatedDigits(code)});
}
