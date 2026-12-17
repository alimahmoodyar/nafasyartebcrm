import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {firmwareBucket,firmwareFile,firmwareRecord,boundedBody} from '@/lib/firmware-storage';
import {trainingContext} from '@/lib/training-context';
import {sha256,validateIntelHex} from '@/lib/firmware';
import {matchesBoard,testedReleases,stationProtocol} from '@/lib/board-station';

type Job={operator:string;id:number,body:string,firmware_id:string,file_hash:string,uid:string|null,code:string|null,expires:number};
function boardSerial(id:number){
 if(!Number.isSafeInteger(id)||id<1||id>99999)throw new AccessError('شمارهٔ سریال معتبر در دسترس نیست.',409);
 return String(id).padStart(5,'0');
}
const headers={'Cache-Control':'private, no-store'};
const reply=(data:unknown)=>Response.json(data,{headers});
const digest=(token:string)=>sha256(new TextEncoder().encode(token));
function requireThat(ok:unknown,msg:string,status=409):asserts ok {if(!ok)throw new AccessError(msg,status)}
async function hasRole(userId:string,role:string){
 const member=userId.startsWith('local:');
 const found=await storage().prepare(`SELECT 1 FROM app_members m
 JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
 WHERE m.status='active' AND ${member?'m.id':'m.subject'}=? AND json_extract(a.data,'$.memberId')=m.id
 AND EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b WHERE json_extract(b.value,'$.profileId')=?)`)
 .bind(member?userId.slice(6):userId,role).first();
 return !!found;
}
async function actorFor(role:string){
 const actor=await requireAccess();
 requireThat(!actor.profileReview&&!actor.rolePreview&&!trainingContext.getStore(),'این عملیات فقط در حساب واقعی نقش مجاز است.',403);
 requireThat(role==='admin'?actor.isAdmin:await hasRole(actor.userId,role),'دسترسی این ایستگاه به شما واگذار نشده است.',403);
 return actor;
}
async function reservation(body:string){
 requireThat(body&&body.length<=100,'سریال بدنه را وارد کنید.',400);
 const record=await storage().prepare("SELECT product_id FROM serial_reservations WHERE serial=?").bind(body).first<{product_id:string}>();
 requireThat(record,'سریال بدنه در تولید رزرو نشده است.',404);
 return record.product_id;
}
async function checked(productId:string,firmware:string){
 const file=await firmwareFile(firmware),meta=(await firmwareRecord(firmware)).data;
 requireThat(file && testedReleases.some(v=>v.productId===productId&&v.versionId===firmware&&v.board===meta.board&&v.deviceModel===meta.deviceModel&&v.sha256===file.sha256),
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
 const active=await policy(await reservation(body));
 requireThat(active.version===version,'نسخهٔ مصوب تغییر کرده است. سفارش را دوباره بررسی کنید.');
 return active;
}
const catalogSQL=`SELECT r.id AS productId,json_extract(r.payload,'$.name') AS name,json_extract(r.payload,'$.model') AS model,
 p.firmware_id AS active,coalesce(p.revision,0) AS revision FROM records r LEFT JOIN board_station_policy p ON p.product_id=r.id
 WHERE r.kind='product'`;
function fail(e:unknown){
 const denied=accessResponse(e);if(denied)return denied;
 return Response.json({error:'ثبت ایستگاه تأیید نشد. وضعیت سفارش را بررسی کنید.'},{status:503,headers});
}
export async function GET(request:Request){
 try{
 const q=new URL(request.url).searchParams,view=q.get('view')||'history',db=storage();
 const role=q.get('role')||'board-operator';
 requireThat(['technical','board-operator','quality','line-manager','admin'].includes(role),'نقش معتبر نیست.',403);
 const actor=await actorFor(role);
 const body=q.get('body')?.trim()||'';
 if(view==='models'){
  requireThat(role==='technical'||role==='board-operator','دسترسی به مدل‌ها مجاز نیست.',403);
  const items=await db.prepare(catalogSQL+' AND r.id>? ORDER BY r.id LIMIT 101').bind(q.get('after')||'').all<{productId:string}>();
  const models=items.results.slice(0,100);
  return reply({models,after:items.results.length>100?models.at(-1)?.productId:null});
 }
 if(view==='versions'){
  requireThat(role==='technical','انتخاب نسخه با واحد فنی است.',403);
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
  const product=await reservation(body);
  requireThat(!q.get('product')||product===q.get('product'),'مدل انتخابی با سریال بدنه مطابقت ندارد.');
  const active=await policy(product);
  return reply({product,body,revision:active.revision,model:active.meta.deviceModel,version:active.meta.version,board:active.meta.board});
 }
 requireThat(view==='history'&&role!=='technical','گزارش در دسترس نیست.',403);
 const code=q.get('code')?.trim()||'';
 requireThat(role!=='quality'||body||code,'برای کنترل کیفیت، سریال یا کد برد را وارد کنید.',400);
 requireThat(body.length<=100&&(!code||/^[0-9]{10}$/.test(code)),'سریال یا کد نامعتبر است.',400);
 const before=Number(q.get('before')||100000);
 requireThat(Number.isSafeInteger(before)&&before>0,'صفحه نامعتبر است.',400);
 const conditions=['j.id<?'],params:(string|number)[]=[before];
 if(body){conditions.push('j.body=?');params.push(body)}
 if(code){conditions.push('j.code=?');params.push(code)}
 if(role==='board-operator'){conditions.push('j.operator=?');params.push(actor.userId)}
 const rows=await db.prepare(`SELECT j.id,j.body,j.code,j.issued_at,j.recorded_at,
 json_extract(f.payload,'$.version') AS version,json_extract(f.payload,'$.deviceModel') AS model,
 CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IS NOT NULL THEN 'failed' WHEN j.expires<=? THEN 'expired' ELSE 'pending' END AS state
 FROM board_station_jobs j JOIN records f ON f.id=j.firmware_id WHERE ${conditions.join(' AND ')} ORDER BY j.id DESC LIMIT 31`).bind(Date.now(),...params).all<{id:number}>();
 return reply({jobs:rows.results.slice(0,30).map(row=>({...row,serial:boardSerial(row.id)})),before:rows.results.length>30?rows.results[29].id:null});
 }catch(e){return fail(e)}
}

export async function POST(request:Request){
 try{
 const auth=request.headers.get('authorization');
 if(!auth)checkOrigin(request);
 requireThat(!trainingContext.getStore(),'محیط آموزشی به ایستگاه دسترسی ندارد.',403);
 let data:Record<string,string>;
 try{data=JSON.parse(new TextDecoder().decode(await boundedBody(request,2048)))}catch{throw new AccessError('درخواست نامعتبر است.',400)}
 requireThat(data && typeof data==='object' && !Array.isArray(data) && Object.values(data).every(v=>typeof v==='string'),'درخواست نامعتبر است.',400);
 const db=storage(),now=Date.now();
 if(!auth){
  if(data.action==='approve'){
   const actor=await actorFor('technical');
   const {product,firmware}=data;
   requireThat(product&&firmware&&/^\d+$/.test(data.revision),'محصول و نسخه لازم است.',400);
   const {file}=await checked(product,firmware);
   const revision=Number(data.revision);
   const saved=await db.prepare(`INSERT INTO board_station_policy(product_id,firmware_id,file_hash,revision,approved_by,approved_at)
    SELECT id,?,?,1,?,? FROM records WHERE kind='product' AND id=? AND
    (?=0 OR EXISTS(SELECT 1 FROM board_station_policy WHERE product_id=? AND revision=?))
    ON CONFLICT(product_id) DO UPDATE SET firmware_id=excluded.firmware_id,file_hash=excluded.file_hash,
    revision=revision+1,approved_by=excluded.approved_by,approved_at=excluded.approved_at WHERE revision=? RETURNING revision`)
    .bind(firmware,file.sha256,actor.userId,now,product,revision,product,revision,revision).first();
   requireThat(saved,'تنظیمات تغییر کرده است. دوباره مدل را انتخاب کنید.');
   return reply(saved);
  }
  const actor=await actorFor('board-operator');
  const body=data.body?.trim();
  requireThat(data.action==='issue'&&data.product&&Object.keys(data).every(k=>['body','action','product','revision'].includes(k)),'مدل و سریال را بررسی کنید.',400);
  const product=await reservation(body);
  requireThat(product===data.product,'مدل انتخابی با سریال بدنه مطابقت ندارد.');
  const {file,revision,version}=await policy(product);
  requireThat(String(revision)===data.revision,'نسخه تغییر کرده است. دوباره استعلام بگیرید.');
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const hash=await digest(secret),expires=now+1800000;
  // Renew only an expired ticket, keeping its original serial, chip binding and version.
  const previous=await db.prepare('SELECT id FROM board_station_jobs WHERE body=?').bind(body).first<{id:number}>();
  const row=previous
   ?await db.prepare(`UPDATE board_station_jobs SET expires=?,ticket_hash=?,operator=?,issued_at=?,failure=NULL,firmware_id=?,file_hash=?
     WHERE id=? AND body=? AND code IS NULL AND expires<=? AND (uid IS NULL OR (firmware_id=? AND file_hash=?)) RETURNING id`)
     .bind(expires,hash,actor.userId,now,version,file.sha256,previous.id,body,now,version,file.sha256).first<{id:number}>()
   :await db.prepare(`INSERT OR IGNORE INTO board_station_jobs(body,firmware_id,file_hash,operator,issued_at,expires,ticket_hash)
     VALUES(?,?,?,?,?,?,?) RETURNING id`).bind(body,version,file.sha256,actor.userId,now,expires,hash).first<{id:number}>();
  requireThat(row,'این بدنه قبلاً ثبت شده یا مجوز فعال دارد.');
  return reply({origin:new URL(request.url).origin,protocol:stationProtocol,body,serial:boardSerial(row.id),secret});
 }
 requireThat(!('serial' in data),'سریال برد فقط در هم‌نفس تعیین می‌شود.',400);
 requireThat(/^Bearer [a-f0-9]{64}$/.test(auth),'مجوز نامعتبر است.',401);
 const key=await digest(auth.slice(7));
 const job=await db.prepare('SELECT id,operator,body,firmware_id,file_hash,uid,code,expires FROM board_station_jobs WHERE ticket_hash=? AND expires>?').bind(key,now).first<Job>();
 requireThat(job&&job.body===data.body,'مجوز پیدا نشد یا مهلت آن تمام شده است.',403);
 requireThat(await hasRole(job.operator,'board-operator'),'دسترسی مسئول پروگرام لغو شده است.',403);
 if(data.action==='failed'&&!job.code){
  const failed=await db.prepare("UPDATE board_station_jobs SET failure='verification' WHERE id=? AND ticket_hash=? AND code IS NULL RETURNING id").bind(job.id,key).first();
  requireThat(failed,'وضعیت سفارش تغییر کرد.');
  return reply({reported:true});
 }
 const serial=boardSerial(job.id),uid=data.uid;
 if(data.action==='complete'&&job.code){
  requireThat(job.uid===uid&&job.code===data.code&&job.file_hash===data.sha256,'نتیجه قبلاً با مشخصات دیگری ثبت شده است.');
  return reply({code:job.code,body:job.body,recorded:true});
 }
 requireThat(!job.code,'برای این سفارش نتیجه ثبت شده است.');
 // A completed write reports its original, still qualified binary even if
 // the default for new writes changed after the chip was bound.
 const {file,meta}=data.action==='complete'&&job.uid&&job.uid===uid
  ?await checked(await reservation(job.body),job.firmware_id)
  :await release(job.firmware_id,job.body);
 requireThat(job.file_hash===file.sha256,'نسخه تغییر کرده است.');
 if(data.action==='inspect')return reply({version:meta.version,model:meta.deviceModel,board:meta.board,body:job.body,serial,sha256:file.sha256,protocol:stationProtocol});
 requireThat(/^[a-f0-9]{24}$/.test(uid)&&!/^([0]{24}|[f]{24})$/.test(uid)&&(!job.uid||job.uid===uid),'شناسه برد تطبیق ندارد.');
 if(data.action==='image'){
  const object=await firmwareBucket().get(file.object_key);
  requireThat(object&&file.byte_size<=10485760,'فایل در دسترس نیست.',503);
  const bytes=await object.arrayBuffer();
  requireThat(bytes.byteLength===file.byte_size&&await sha256(bytes)===file.sha256,'محتوای فایل تغییر کرده است.');
  validateIntelHex(new Uint8Array(bytes),file.filename);
  const bound=await db.prepare(`UPDATE OR IGNORE board_station_jobs SET uid=? WHERE id=? AND (uid IS NULL OR uid=?) AND code IS NULL AND ticket_hash=? AND expires>?
   AND EXISTS(SELECT 1 FROM serial_reservations s JOIN board_station_policy p ON p.product_id=s.product_id
   WHERE s.serial=? AND p.firmware_id=? AND p.file_hash=?) RETURNING id`)
   .bind(uid,job.id,uid,key,Date.now(),job.body,job.firmware_id,job.file_hash).first();
  requireThat(bound,'اتصال برد به سفارش تأیید نشد. مجوز و نسخهٔ مصوب را بررسی کنید.');
  return new Response(bytes,{headers:{...headers,'Content-Type':'application/octet-stream','X-Content-SHA256':file.sha256}});
 }
 requireThat(data.action==='complete'&&job.uid===uid&&data.sha256===job.file_hash&&matchesBoard(serial,uid,data.code),'کد برگشتی با تراشه و سریال سفارش مطابقت ندارد.');
 const saved=await db.prepare('UPDATE OR IGNORE board_station_jobs SET failure=NULL,code=?,recorded_at=? WHERE id=? AND uid=? AND code IS NULL AND ticket_hash=? AND expires>? RETURNING id').bind(data.code,now,job.id,uid,key,Date.now()).first();
 requireThat(saved,'نتیجه ثبت نشد. وضعیت همین سفارش را استعلام کنید.');
 return reply({code:data.code,body:job.body,recorded:true});
 }catch(e){return fail(e)}
}
