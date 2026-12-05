import type {Session} from './permissions';
import {storage} from './storage';
import {fail,need,past,req,warranty} from './after-sales';
import {dayAt} from './duties';
import {lookup,legacyMatch,hospitalMatch,customerInput} from './phone-activation-service';
import {serviceDeviceSerial} from './service-device-contract';
import {legacyCorrectionMonths} from './phone-activation-contract';
import {digest} from './password-auth';

export async function registerOfficeDeviceHistory(user:Session,body:any){
 need(user,'home','intake');
 if(user.permissions.serviceAgentId||user.permissions.salesAgentId||user.permissions.hospitalCenterId)fail('ثبت سابقه مخصوص پذیرش دفتر است.',403);
 const id=req(body.id,36),serial=serviceDeviceSerial(req(body.serial,160)),start=past(body.warrantyStartDay);
 if(!/^[a-f0-9-]{36}$/i.test(id)||! /^[A-Z0-9][A-Z0-9._/-]{0,159}$/.test(serial)||body.confirmed!==true)fail('سریال و تأیید ثبت سابقه لازم است.');
 const customer=customerInput(body.customer,{}),productId=req(body.productId,200),db=storage();
 const signature=await digest(JSON.stringify([serial,productId,start,customer]));
 async function repeated(){
  const old=await db.prepare("SELECT actor,kind,payload FROM inventory_operations WHERE id=?").bind(id).first<{actor:string;kind:string;payload:string}>();
  if(old&&(old.actor!==user.userId||old.kind!=='office_device_history'||old.payload!==signature))fail('شناسهٔ ثبت سابقه تکراری است.',409);
  return !!old;
 }
 if(await repeated())return warranty(serial,dayAt());
 const found=await lookup(serial);
 if(found.result.devicesKnown||!found.result.canCorrectLegacy)fail('برای این سریال سابقه وجود دارد؛ دوباره استعلام بگیرید.',409);
 const row=await db.prepare("SELECT payload FROM records WHERE kind='product' AND id=?").bind(productId).first<{payload:string}>();
 const item=row?JSON.parse(row.payload):null;
 if(!item||!['فعال','توقف تولید'].includes(item.status)||!item.name)fail('محصول و مدل را از فهرست معتبر انتخاب کنید.');
 const product={id:productId,name:item.name,model:item.model||'',code:item.code||'',months:legacyCorrectionMonths};
 const now=new Date().toISOString();
 try{
  await db.batch([
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    VALUES(?,'office_device_history',?,?,?,CASE WHEN
    NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND json_extract(payload,'$.code')=?)
    AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE ${legacyMatch})
    AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE ${hospitalMatch})
    AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='as_case' AND json_extract(data,'$.serial')=?)
    AND EXISTS(SELECT 1 FROM records WHERE kind='product' AND id=? AND payload=?)
    THEN 1 ELSE 0 END)`).bind(id,signature,user.userId,now,serial,serial,serial,serial,serial,serial,'','',serial,productId,row!.payload),
   db.prepare("INSERT INTO service_activations(serial,day,months,source,created,actor) VALUES(?,?,?,'office-legacy-history',?,?)").bind(serial,start,legacyCorrectionMonths,now,user.userId),
   db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'phone_activation_device',?,1,?,?)").bind(found.profileId,JSON.stringify({serial,customer,product,warrantyStartDay:start,actorId:user.userId,actorName:user.name,at:now}),now,now),
   db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'office_device_history',?,?)").bind(crypto.randomUUID(),user.userId,found.profileId,JSON.stringify({serial,productId,start}),now),
  ]);
 }catch(error){if(!await repeated())throw error;}
 return warranty(serial,dayAt());
}
