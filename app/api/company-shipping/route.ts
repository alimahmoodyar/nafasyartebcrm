import {AccessError,checkOrigin,requireAccess} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {boundedBody} from '@/lib/firmware-storage';
import {shippingContact,shippingKey,shippingMobile} from '@/lib/company-shipping';
import {asciiDigits} from '@/lib/batch-number';
import {storage} from '@/lib/storage';

async function manager(){
 const u=await requireAccess();
 if(!u.isAdmin||u.rolePreview||u.profileReview)throw new AccessError('فقط مدیر سامانه می‌تواند تنظیمات شرکت را تغییر دهد.',403);
 return u;
}
const reply=(result:unknown)=>Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
export const GET=withServiceRolePreview(async()=>{
 await manager();
 return reply(await shippingContact());
});

export const POST=withServiceRolePreview(async(request:Request)=>{
 checkOrigin(request);
 const u=await manager();
 const raw=await boundedBody(request,16384);
 let b;
 try{b=JSON.parse(new TextDecoder().decode(raw))}catch{throw new AccessError('درخواست نامعتبر است.',400)}
 if(b?.confirmed!==true||!Number.isSafeInteger(b.revision)||b.revision<0||typeof b.mobile!=='string'||b.mobile.length>50||typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id))
  throw new AccessError('اطلاعات و تأیید ثبت را بررسی کنید.',400);
 const mobile=shippingMobile(b.mobile);
 if(!mobile)throw new AccessError('شمارهٔ موبایل رابط باربری را با ۰۹ و یازده رقم وارد کنید.',400);
 const field=(key:string,label:string,max=200)=>{
  const v=b[key];
  if(typeof v!=='string'||!v.trim()||v.length>max)throw new AccessError(label+' را بررسی کنید.',400);
  return v.trim();
 };
 const contact={
  name:field('name','نام شرکت'),province:field('province','استان'),city:field('city','شهر'),
  address:field('address','نشانی کامل شرکت',2000),phone:asciiDigits(field('phone','تلفن ثابت شرکت',50)),
  contactName:field('contactName','نام رابط باربری',100),mobile
 };
 const db=storage(),now=new Date().toISOString(),payload=JSON.stringify({...contact,revision:b.revision}),value=JSON.stringify(contact);
 const prior=await db.prepare('SELECT kind,payload,actor FROM inventory_operations WHERE id=?').bind(b.id).first<{kind:string;payload:string;actor:string}>();
 if(prior){
  if(prior.kind!=='company_shipping'||prior.payload!==payload||prior.actor!==u.userId)throw new AccessError('شناسهٔ درخواست تکراری است.',409);
  return reply({saved:true,repeated:true});
 }
 try{
  await db.batch([
   db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
    VALUES(?,'company_shipping',?,?,?,CASE WHEN COALESCE((SELECT revision FROM flow_entities WHERE id=? AND type='company_shipping'),0)=? THEN 1 ELSE 0 END)`)
    .bind(b.id,payload,u.userId,now,shippingKey,b.revision),
   b.revision===0?db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'company_shipping',?,1,?,?)").bind(shippingKey,value,now,now):
    db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='company_shipping' AND revision=?").bind(value,now,shippingKey,b.revision),
   db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'company_shipping',?,?)").bind(b.id,u.userId,shippingKey,value,now)
  ]);
 }catch(e){
  if(/constraint|unique/i.test(String(e)))throw new AccessError('اطلاعات تغییر کرده است. تنظیمات شرکت را دوباره باز کنید.',409);
  throw e;
 }
 return reply({saved:true});
});
