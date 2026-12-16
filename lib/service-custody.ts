import {storage} from './storage';
import {AccessError} from './authorization';
import type {Session} from './permissions';
import {conditions,ownerOf,pledge,type Seat,type Declaration} from './service-custody-contract';
import {trainingContext} from './training-context';
import {latinDigits,parseCalendarDay} from './persian-date';
import {dayAt} from './duties';
import {assetImageMime} from './asset-registration';
import {nextAssetYear} from './assets';
import {nextAssetCode} from './asset-categories';
import {firmwareBucket} from './firmware-storage';
import {sha256} from './firmware';

function check(ok:unknown,msg:string,status=400):asserts ok {if(!ok)throw new AccessError(msg,status)}
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
const agencySQL="type='as_agent' AND json_extract(data,'$.domain')='home' AND json_extract(data,'$.active')=1";
const type='service_asset_case';
// Match legacy serials written with either Persian or Arabic digits, without loading the ledger.
const normalizedSerial=Array.from('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩').reduce(
 (sql,digit,i)=>"replace("+sql+",'"+digit+"','"+(i%10)+"')","upper(trim(json_extract(data,'$.serial')))");
const collision="SELECT 1 FROM flow_entities WHERE (type='asset_item' OR (type='service_asset_case' AND id<>? AND json_extract(data,'$.state')<>'done')) AND "+normalizedSerial+"=? LIMIT 1";
function scope(u:Session,seat:Seat){
 const p=u.permissions,home=p.serviceDomains?.includes('home'),rep=p.serviceRoles?.includes('agent');
 const internal=!p.serviceAgentId&&!rep&&!p.salesAgentId&&!p.salesRoles?.includes('agent')&&!p.hospitalCenterId;
 const ok=seat==='representative'?home&&rep&&p.serviceAgentId:internal&&
  (seat==='custodian'?(u.isAdmin||p.assetRoles?.includes('custodian')):seat==='coordinator'&&(u.isAdmin||home&&p.serviceRoles?.includes('coordinator')));
 check(ok,'این نقش مجوز دسترسی ندارد.',403);
 return seat==='representative'?p.serviceAgentId!:'';
}
async function record(id:string,own:string){
 const row:any=await storage().prepare('SELECT id,data,revision FROM flow_entities WHERE id=? AND type=?').bind(id,type).first();
 check(row,'پرونده در دسترس نیست.',404);
 const d=JSON.parse(row.data);
 check(!own||d.agency===own,'پرونده در دسترس نیست.',403);
 return {...row,data:d};
}
async function agency(id:string){
 const row:any=await storage().prepare("SELECT revision,json_extract(data,'$.name') name,json_extract(data,'$.mobile') mobile FROM flow_entities WHERE id=? AND "+agencySQL).bind(id).first();
 check(row,'نمایندگی فعال خدمات خانگی لازم است.',403);return row;
}
export async function readCustody(u:Session,q:URLSearchParams){
 const own=scope(u,q.get('seat') as Seat),id=own||q.get('agency')||'',db=storage();
 const a=id?await agency(id):null;
 if(q.has('photo')){
  const {data:d}=await record(q.get('photo')!,own);
  check(d.photoId,'تصویر موجود نیست.',404);
  const f:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='asset_file'").bind(d.photoId).first();
  const file=f&&JSON.parse(f.data);
  check(file&&file.serviceCase===q.get('photo'),'تصویر موجود نیست.',404);
  const obj=await firmwareBucket().get(file.objectKey);
  check(obj,'تصویر در دسترس نیست.',404);
  const bytes=await obj.arrayBuffer();
  check(await sha256(bytes)===file.sha256&&assetImageMime(new Uint8Array(bytes))===file.mime,'تصویر نامعتبر است.');
  return new Response(bytes,{headers:{'Content-Type':file.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
 }
 const page=Math.min(100000,Math.max(0,parseInt(q.get('page')||'0')||0)),seat=q.get('seat');
 const result=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type=? "+(id?"AND json_extract(data,'$.agency')=? ":"")+
 "ORDER BY CASE WHEN json_extract(data,'$.state') IN (?,?) THEN 0 ELSE 1 END,updated DESC,id LIMIT 26 OFFSET ?")
 .bind(type,...(id?[id]:[]),seat,seat==='coordinator'?'correction':seat,page*25).all();
 const rows=result.results.slice(0,25).map((r:any)=>{const {history,...data}=JSON.parse(r.data);return {...r,data}});
 return {rows,more:result.results.length>25,account:u.userId,agency:id,agencyName:a?.name,canSign:!pledge.sample||!!trainingContext.getStore()||process.env.NODE_ENV==='test'};
}
export async function applyCustody(u:Session,b:any,file?:Blob){
 const seat:Seat=b.seat,own=scope(u,seat),db=storage(),op=clean(b.id);
 check(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(op)&&b.account===u.userId,'صفحه را تازه کنید.',409);
 const now=new Date().toISOString(),old=b.record?await record(b.record,own):null;
 const id=old?.id||'service-custody:'+op,agent=old?.data.agency||own||clean(b.agency),a=await agency(agent);
 check(old?old.revision===b.revision&&ownerOf(old.data.state)===seat:seat!=='custodian'&&b.action==='submit','پرونده تغییر کرده یا در اختیار این نقش نیست.',409);
 const d:Declaration & {history:any[]} =old?.data||{agency:agent,agencyName:a.name,origin:seat,history:[]};
 const before={...d,history:undefined},changes:D1PreparedStatement[]=[];
 const insert=(key:string,t:string,data:unknown)=>db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(key,t,JSON.stringify(data),now,now);
 let upload:{key:string;bytes:ArrayBuffer;mime:string}|undefined;
 let guard="EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND "+agencySQL+")";
 const params:(number|string)[]=[agent,a.revision];
 if(old){guard+=' AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?)';params.push(id,type,old.revision)}
 if(b.action==='return'){
  check(old&&d.state!=='correction'&&clean(b.reason)&&clean(b.reason).length<=500,'علت مغایرت یا اصلاح را بنویسید.');
  d.reason=clean(b.reason);d.state=seat==='representative'?'correction':'representative';delete d.signed;
 }else{
  check(b.action==='submit','عملیات نامعتبر است.');
  const edit=!old||d.state==='correction'||seat==='representative'&&d.origin===seat;
  if(edit){
   check(typeof b.device==='boolean'&&typeof b.opening==='boolean','نوع مال و تحویل لازم است.');
   d.device=b.device;d.opening=b.opening;d.name=clean(b.name);d.day=parseCalendarDay(b.day);
   check(d.name&&d.name.length<=160&&(!clean(b.day)||d.day&&d.day<=dayAt()),'نام و تاریخ تحویل معتبر لازم است.');
   if(!d.opening&&!d.day)d.day=dayAt();
  }
  if(edit||seat==='representative'){
   d.location=clean(b.location);d.condition=b.condition;
   check(d.location&&d.location.length<=200&&Object.hasOwn(conditions,d.condition),'محل و وضعیت مال را مشخص کنید.');
   const serial=d.device?latinDigits(clean(b.serial)).toUpperCase():'';
   check(serial.length<=100,'سریال بیش از حد طولانی است.');
   if(d.serial&&d.serial!==serial&&seat==='representative'&&d.origin!==seat)throw new AccessError('سریال متفاوت است. اعلام مغایرت کنید.',409);
   d.serial=serial;
   if(!d.device)d.hours=null;
  }
  if(d.serial){
   check(!await db.prepare(collision).bind(id,d.serial).first(),'این سریال قبلاً ثبت شده است. شناسنامه یا درخواست قبلی را بررسی کنید.',409);
   guard+=' AND NOT EXISTS('+collision+')';params.push(id,d.serial);
  }
  if(seat==='representative'){
   check(!pledge.sample||trainingContext.getStore()||process.env.NODE_ENV==='test','متن نهایی تعهدنامه هنوز ابلاغ نشده است.',409);
   check(b.accepted===true&&b.version===pledge.version,'پذیرش نسخه جاری تعهدنامه لازم است.');
   const hours=latinDigits(clean(b.hours)).replace('٫','.');
   check(!d.device||d.serial&&/^[0-9]{1,9}([.][0-9]{1,2})?$/.test(hours),'سریال و ساعت کارکرد معتبر لازم است.');
   d.hours=d.device?Number(hours):null;
   if(file){
    check(file.size<=10*1024*1024,'حداکثر حجم عکس ۱۰ مگابایت است.');
    const bytes=await file.arrayBuffer(),mime=assetImageMime(new Uint8Array(bytes));
    check(mime,'عکس معتبر JPEG، PNG یا WebP لازم است.');
    d.photoId=crypto.randomUUID();const key='service-custody/'+d.photoId;
    upload={key,bytes,mime};
    changes.push(insert(d.photoId,'asset_file',{purpose:'service_evidence',serviceCase:id,staged:true,actor:u.userId,objectKey:key,mime,filename:'service-'+d.photoId+'.'+mime.split('/')[1],byteSize:file.size,sha256:await sha256(bytes)}));
   }
   check(d.photoId,'عکس فعلی مال لازم است.');
   d.signed={...pledge,by:u.userId,at:now};d.state=d.origin==='representative'?'coordinator':'custodian';
  }else if(edit){d.state='representative';delete d.signed}
  else{
   check(d.signed&&d.signed.version===pledge.version&&d.signed.text===pledge.text&&d.photoId,'تأیید نماینده نیاز به تجدید دارد.');
   if(seat==='coordinator')d.state='custodian';
   else{
    check(seat==='custodian','دسترسی غیرمجاز.',403);
    const prior:any=await db.prepare(`SELECT max(cast(substr(code,4) as integer)) lastCode FROM
      (SELECT json_extract(data,'$.code') code FROM flow_entities WHERE type IN ('asset_item','asset_archived'))
      WHERE substr(code,1,3)='AM-' AND length(code) BETWEEN 4 AND 15 AND substr(code,4) NOT GLOB '*[^0-9]*'`).first();
    d.code=nextAssetCode([{type:'asset_item',data:{code:'AM-'+(prior?.lastCode||0)}}]);
    guard+=" AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type IN ('asset_item','asset_archived') AND json_extract(data,'$.code')=?) AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='asset_file' AND json_extract(data,'$.serviceCase')=?)";
    params.push(d.code,d.photoId,id);
    d.assetId=crypto.randomUUID();d.state='done';d.approvedAt=now;
    const custodyId=crypto.randomUUID(),event={assetId:d.assetId,custodyId,actor:u.userId,name:u.name,at:now,mode:d.opening?'opening_inventory':'accept_transfer',holderKind:'service',holderId:agent,holderName:a.name,location:d.location,condition:d.condition,details:{serviceCase:id}};
    const asset={name:d.name,code:d.code,category:'سایر',assetKind:'office',lifecycle:'active',
     holderKind:'service',holderId:agent,holderName:a.name,custodyId,mobile:a.mobile||'',
     location:d.location,condition:d.condition,signatureRequired:true,signedReceiptId:'',
     useState:d.condition==='good'?'available':'stopped',serial:d.serial,meters:{hours:d.hours??0,cycles:0},
     registrationBasis:event.mode,handedDay:d.day,inventoryAsOf:dayAt(),annualDue:nextAssetYear(dayAt()),
     serviceCase:id,registrationPhotoId:d.photoId,history:[event]};
    changes.push(insert(d.assetId,'asset_item',asset),insert(crypto.randomUUID(),'asset_event',event));
    changes.push(db.prepare("UPDATE flow_entities SET data=json_set(data,'$.assetId',?,'$.purpose','asset_photo','$.staged',0),updated=?,revision=revision+1 WHERE id=? AND type='asset_file'").bind(d.assetId,now,d.photoId));
   }
  }
  d.reason='';
 }
 d.history.push({at:now,by:u.userId,seat,action:b.action,before:old?before:null,state:d.state});
 changes.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?').bind(JSON.stringify(d),now,id,type,old.revision):insert(id,type,d));
 const signature=await sha256(new TextEncoder().encode(JSON.stringify(b)).buffer);
 if(upload)await firmwareBucket().put(upload.key,upload.bytes,{httpMetadata:{contentType:upload.mime}});
 try{
  await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(op,'asset_service_custody',signature,u.userId,now),
   db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+guard+' THEN guard ELSE 0 END WHERE id=?').bind(...params,op),...changes,
   db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)").bind(op,u.userId,id,'asset_service_custody',JSON.stringify({state:d.state,seat,assetId:d.assetId}),now)]);
 }catch(e){
  if(upload&&!await db.prepare('SELECT id FROM flow_entities WHERE id=?').bind(d.photoId!).first())await firmwareBucket().delete(upload.key);
  throw e;
 }
 return {id,state:d.state,code:d.code};
}
