import type {ActivationDiagnostics} from './activation-diagnostics';
import {rate} from './sms-rate';
import {activationIdentityGuard,assertActivationIdentity} from './activation-customer-identity';
import {env} from 'cloudflare:workers';
import {activationForDevice,normalizeDeviceDigits} from './registered-board';
import {panelConfig,validLine,warrantyAccess,type PanelConfig} from './sms-panel';
import {sendWarrantyCodeSms,sendWarrantyWelcomeSms} from './warranty-sms';
import {readSmsDelivery} from './sms-delivery';
import {AccessError} from './authorization';
import {normalizeSerial} from './distribution';
import {dayAt} from './duties';
import {protectActivationCode} from './activation-resend';
import {customerInput,hospitalMatch,legacyMatch,lookup,product} from './phone-activation-service';
import {storage} from './storage';
import {WARRANTY_CODE_ISSUED} from './warranty';

const channel='public-warranty';
const label='فعال‌سازی از سایت نفس‌یار';
const issuanceType='public_warranty_issuance';
const settings=()=>env as typeof env & {PUBLIC_WARRANTY_ACTIVATION?:string;PUBLIC_WARRANTY_TEST_MOBILE?:string;PUBLIC_WARRANTY_TEST_SERIAL?:string};
const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const hash=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const contactSupport=()=>fail('این دستگاه برای فعال‌سازی اینترنتی آماده نیست. با پشتیبانی نفس‌یار تماس بگیرید.',409);

function ready(config:PanelConfig){
 const {mode,pilotMobile}=warrantyAccess(config);
 const configured=!!config.apiKey&&validLine(config.line);
 const explicitlyEnabled=config.warrantyMode==='public'||config.warrantyMode==='pilot'||settings().PUBLIC_WARRANTY_ACTIVATION==='1';
 return (configured||explicitlyEnabled)&&(mode==='public'||mode==='pilot'&&/^09\d{9}$/.test(pilotMobile));
}
export async function publicWarrantyReady(){
 return ready(await panelConfig());
}
export async function publicWarrantySmsTestReady(){
 const config=await panelConfig();
 return !!config.apiKey&&validLine(config.line)&&/^09\d{9}$/.test(config.mobile);
}
export {sendPublicWarrantyTestSms} from './panel-test-sms';
function input(raw:unknown,pilot:string){
 if(!raw||Array.isArray(raw)||typeof raw!=='object')return fail('اطلاعات فرم معتبر نیست.');
 const b=raw as Record<string,unknown>;
 if(Object.keys(b).some(key=>!['serial','deviceCode','name','mobile','nationalId','postalCode','referrer','address','link'].includes(key)))return fail('اطلاعات فرم معتبر نیست.');
 const serial=typeof b.serial==='string'&&b.serial.length<=160?normalizeSerial(b.serial):'';
 if(!/^[A-Z0-9][A-Z0-9._/-]{0,159}$/.test(serial))fail('سریال درج‌شده روی بدنهٔ دستگاه را وارد کنید.');
 let deviceCode:string;
 try{deviceCode=normalizeDeviceDigits(b.deviceCode);}catch(error){return fail((error as Error).message);}
 const address=b.address??'';
 if(typeof address!=='string'||address.length>400)return fail('آدرس باید حداکثر ۴۰۰ نویسه باشد.');
 const customer={...customerInput({name:b.name,mobile:b.mobile,nationalId:b.nationalId,postalCode:b.postalCode,referrer:b.referrer},{}),address:address.trim()};
 if(pilot&&pilot!==customer.mobile)fail('این فرم فعلاً برای آزمون محدود در دسترس است.',403);
 return {serial,deviceCode,customer};
}
async function candidate(serial:string, nationalId:string){
 const [found,reservation]=await Promise.all([lookup(serial).catch(error=>{
  if(error instanceof AccessError&&error.status===403)return contactSupport();
  throw error;
 }),storage().prepare('SELECT product_id FROM serial_reservations WHERE serial=?').bind(serial).first<{product_id:string}>()]);
 const usesGeneratedFormat=/^.+-\d{8}-\d{4,8}$/.test(serial);
 const generated=!!reservation||usesGeneratedFormat;
 if(generated&&(!found.device||!reservation||reservation.product_id!==found.productId))return contactSupport();
 if(found.result.state==='activated'||(found.result.state==='review'&&(generated||!found.result.canCorrectLegacy)))return contactSupport();
 if(found.result.customer.nationalId&&found.result.customer.nationalId!==nationalId)return contactSupport();
 const row=found.productId?await storage().prepare("SELECT id,payload FROM records WHERE id=? AND kind='product'").bind(found.productId).first<{id:string;payload:string}>():null;
 const savedProduct=row?product(row.id,row.payload):null,months=found.result.months??savedProduct?.months;
 if(!found.device||months===undefined||months<1||found.legacyEvents.length){
  if(generated)return contactSupport();
  return {found,device:found.device,selected:null,row:null,reservation};
 }
 const selected={id:found.productId,name:found.result.productName||savedProduct?.name||'',model:found.result.model||savedProduct?.model||'',code:savedProduct?.code||'',months};
 return {found,device:found.device,row,selected,reservation};
}
type SmsStatus='pending'|'sent'|'unconfirmed';
type DeliveryStatus='pending'|'delivered'|'failed'|'unknown';
const deliveryTimeoutMs=60000;
const deliveryCheckIntervalMs=5000;
type Issuance={
 fingerprint:string;
 activatedDay:string;
 legacyCodeOnly?:true;
 codeStatus:SmsStatus;
 welcomeStatus:SmsStatus;
 shownOnSite?:true;
 codeMessageId?:number;
 codeAcceptedAt?:string;
 deliveryStatus?:DeliveryStatus;
 deliveryCheckedAt?:string;
 sendingAt?:string;
};
const result=(issuance:Issuance,mobile:string,code?:string)=>({
 activatedDay:issuance.activatedDay,
 ...(issuance.legacyCodeOnly?{legacyCodeOnly:true}:{}),
 mobileLast4:mobile.slice(-4),
 codeStatus:issuance.codeStatus,
 welcomeStatus:issuance.welcomeStatus,
 ...(issuance.deliveryStatus?{deliveryStatus:issuance.deliveryStatus}:{}),
 ...(issuance.shownOnSite&&code!==undefined?{activationCode:code}:{}),
});

async function preparePilotDevice(serial:string,pilotMobile:string){
 const {PUBLIC_WARRANTY_TEST_MOBILE:mobile,PUBLIC_WARRANTY_TEST_SERIAL:testSerial}=settings();
 if(!mobile||mobile!==pilotMobile||testSerial!==serial||!/^WARRANTY-TEST-[A-Z0-9-]{1,40}$/.test(serial))return;
 const db=storage(),now=new Date().toISOString(),productId='public-warranty-test-product:'+serial;
 const seed=(id:string,kind:string,data:unknown)=>db.prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(id,kind,JSON.stringify(data),now);
 await db.batch([
  seed(productId,'product',{name:'دستگاه آزمایشی فعال‌سازی',model:'TEST',code:'TEST',status:'فعال',warrantyMonths:24}),
  seed('device:'+serial,'device',{code:serial,product:productId,productName:'دستگاه آزمایشی فعال‌سازی',model:'TEST',warrantyMonths:24}),
 ]);
}

async function sendIssuance(id:string,issuance:Issuance,mobile:string,code:string,config:PanelConfig){
 const db=storage();
 const sendingAt=issuance.sendingAt;
 if(!sendingAt)throw Error('Missing warranty SMS claim');
 const update=async()=>{
  const saved=await db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND json_extract(data,'$.sendingAt')=?")
   .bind(JSON.stringify(issuance),new Date().toISOString(),id,issuanceType,sendingAt).run();
  if(saved.meta.changes!==1)fail('ارسال پیامک در حال پیگیری است. کمی بعد دوباره تلاش کنید.',409);
 };
 if(issuance.codeStatus!=='sent'){
  try{
   issuance.codeMessageId=await sendWarrantyCodeSms(mobile,code,config);
   issuance.codeAcceptedAt=new Date().toISOString();
   issuance.deliveryStatus='pending';
   issuance.codeStatus='sent';
  }catch{
   issuance.codeStatus='unconfirmed';
   issuance.shownOnSite=true;
  }
  await update();
 }
 if(issuance.codeStatus==='sent'&&issuance.welcomeStatus!=='sent'){
  try{
   await sendWarrantyWelcomeSms(mobile,issuance.activatedDay,!!issuance.legacyCodeOnly,config);
   issuance.welcomeStatus='sent';
  }catch{issuance.welcomeStatus='unconfirmed';}
 }
 delete issuance.sendingAt;
 await update();
 return result(issuance,mobile,code);
}

export async function requestPublicWarranty(raw:unknown,client:string,statusOnly=false,diagnostic:ActivationDiagnostics={channel:'site',stage:'settings',saved:false}){
 diagnostic.stage='settings';
 const config=await panelConfig();
 if(!ready(config))fail('ارسال پیامک فعال‌سازی فعلاً در دسترس نیست.',503);
 diagnostic.stage='request';
 const {pilotMobile}=warrantyAccess(config);
 const details=input(raw,pilotMobile),{serial,customer,deviceCode}=details,mobile=customer.mobile;
 diagnostic.stage='limit';
 if(statusOnly)await rate('delivery',client+':'+serial,30,120000);
 else await rate('client',client,10,600000);
 const db=storage();
 let verifiedCode:string;
 try{verifiedCode=await activationForDevice(db,serial,deviceCode,(raw as {link?:unknown}).link);}
 catch(error){return fail((error as Error).message);}
 const id=issuanceType+':'+await hash(serial);
 const fingerprint=await hash(JSON.stringify(details));
 const findIssuance=()=>db.prepare('SELECT data,revision,created FROM flow_entities WHERE id=? AND type=?').bind(id,issuanceType)
  .first<{data:string;revision:number;created:string}>();
 const sendLimits=async()=>{
  await rate('serial',serial,3,3600000);
  await rate('mobile',mobile,4,3600000);
  await rate('send','global',80,3600000);
 };
 diagnostic.stage='history';
 const existing=await findIssuance();
 if(statusOnly){
  if(!existing)return contactSupport();
  const saved=JSON.parse(existing.data) as Issuance;
  if(saved.fingerprint!==fingerprint)return contactSupport();
  diagnostic.saved=true;
  diagnostic.stage='delivery';
  const code=()=>saved.shownOnSite?verifiedCode:undefined;
  if(saved.shownOnSite||saved.deliveryStatus==='delivered')return result(saved,mobile,code());
  const save=(value:Issuance,revision:number)=>db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=? RETURNING revision")
   .bind(JSON.stringify(value),new Date().toISOString(),id,issuanceType,revision).first<{revision:number}>();
  const now=Date.now();
  // The committed issuance starts the clock. Neither the welcome SMS nor a retry resets it.
  const deadline=Math.min(Date.parse(existing.created),saved.codeAcceptedAt?Date.parse(saved.codeAcceptedAt):Infinity)+deliveryTimeoutMs;
  if(now>=deadline){
   delete saved.sendingAt;
   saved.shownOnSite=true;saved.deliveryStatus='unknown';
   if(await save(saved,existing.revision))return result(saved,mobile,code());
  }else if(saved.sendingAt)return result(saved,mobile);
  else if(saved.deliveryStatus==='pending'&&saved.codeMessageId&&saved.codeAcceptedAt){
   if(saved.deliveryCheckedAt&&now-Date.parse(saved.deliveryCheckedAt)<deliveryCheckIntervalMs)return result(saved,mobile);
   saved.deliveryCheckedAt=new Date(now).toISOString();
   const claim=await save(saved,existing.revision);
   if(claim){
    const state=await readSmsDelivery(saved.codeMessageId,config.apiKey,Math.max(1,Math.min(4000,deadline-Date.now()))).catch(()=>null);
    if(state===1)saved.deliveryStatus='delivered';
    else if(state!==null&&[2,4,6,7].includes(state))saved.deliveryStatus='failed';
    else if(Date.now()>=deadline)saved.deliveryStatus='unknown';
    if(saved.deliveryStatus==='pending')return result(saved,mobile);
    if(saved.deliveryStatus!=='delivered')saved.shownOnSite=true;
    if(await save(saved,claim.revision))return result(saved,mobile,code());
   }
  }else return result({...saved,deliveryStatus:'pending'},mobile);
  const latest=await findIssuance();
  if(!latest)return contactSupport();
  const snapshot=JSON.parse(latest.data) as Issuance;
  if(snapshot.fingerprint!==fingerprint)return contactSupport();
  return result(snapshot,mobile,snapshot.shownOnSite?verifiedCode:undefined);
 }
 if(existing){
  const saved=JSON.parse(existing.data) as Issuance;
  if(saved.fingerprint!==fingerprint)return contactSupport();
  diagnostic.saved=true;
  if(saved.shownOnSite)return result(saved,mobile,verifiedCode);
  if(saved.deliveryStatus!=='delivered'&&Date.now()-Date.parse(existing.created)>=deliveryTimeoutMs)
   return result({...saved,deliveryStatus:'pending'},mobile);
  if(saved.codeStatus==='sent'&&saved.welcomeStatus==='sent')return result({...saved,deliveryStatus:saved.deliveryStatus||'pending'},mobile);
  if(saved.sendingAt&&Date.now()-Date.parse(saved.sendingAt)<120000)
   return result({...saved,codeStatus:saved.codeStatus==='sent'?'sent':'pending'},mobile);
  diagnostic.stage='sms';
  await sendLimits();
  saved.sendingAt=new Date().toISOString();
  const claimed=await db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=? RETURNING revision')
   .bind(JSON.stringify(saved),saved.sendingAt,id,issuanceType,existing.revision).first();
  if(!claimed)return result({...saved,codeStatus:saved.codeStatus==='sent'?'sent':'pending'},mobile);
  return sendIssuance(id,saved,mobile,verifiedCode,config);
 }

 diagnostic.stage='lookup';
 if(pilotMobile)await preparePilotDevice(serial,pilotMobile);
 const {found,device,row:productRow,selected,reservation}=await candidate(serial,customer.nationalId);
 diagnostic.stage='identity';
 await assertActivationIdentity(db,serial,customer);
 const identity=activationIdentityGuard(serial,customer);
 diagnostic.stage='limit';
 await sendLimits();
 const now=new Date().toISOString(),day=dayAt(new Date(now)),op=crypto.randomUUID();
 const code=verifiedCode;
 const issuance:Issuance={fingerprint,activatedDay:day,...(!selected?{legacyCodeOnly:true as const}:{}),codeStatus:'pending',welcomeStatus:'pending',sendingAt:now};
 const guard=(sql:string,...args:unknown[])=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,op);
 const profile={serial,customer,product:selected,actorId:channel,actorName:label,at:now};
 diagnostic.stage='save';
 try{
  await db.batch([
   db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'public_warranty_activation','{}',?,?,1)").bind(op,channel,now),
   guard(identity.condition,...identity.args),
   guard("COALESCE((SELECT product_id FROM serial_reservations WHERE serial=?),'')=?",serial,reservation?.product_id||''),
   guard("(SELECT COUNT(*) FROM records WHERE kind='device' AND json_extract(payload,'$.code')=?)=?",serial,device?1:0),
   ...(device?[guard("EXISTS(SELECT 1 FROM records WHERE id=? AND kind='device' AND payload=?)",device.id,device.payload),
    guard("COALESCE((SELECT payload FROM records WHERE id=? AND kind='distribution'),'')=?",'distribution:'+device.id,found.dist?.payload||''),
    guard('NOT EXISTS(SELECT 1 FROM access_audit WHERE target=? AND action=?)','warranty:'+device.id,WARRANTY_CODE_ISSUED)]:[]),
   ...(productRow?[guard("EXISTS(SELECT 1 FROM records WHERE id=? AND kind='product' AND payload=?)",productRow.id,productRow.payload)]:[]),
   guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE '+hospitalMatch+')',serial,serial,device?.id||'',device?.id||''),
   guard('(SELECT count(*) FROM flow_entities WHERE '+legacyMatch+')=?',serial,serial,serial,found.legacyRows.length),
   ...found.legacyRows.map(row=>guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND data=?)',row.id,row.data)),
   guard('NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=?)',serial),
   guard('NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=?)',found.profileId),
   ...(selected&&device?[
    db.prepare('INSERT INTO service_activations(serial,day,months,source,created,actor) VALUES(?,?,?,?,?,?)').bind(serial,day,selected.months,channel,now,channel),
    db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'phone_activation_device',?,1,?,?)").bind(found.profileId,JSON.stringify(profile),now,now),
    db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),channel,'warranty:'+device.id,WARRANTY_CODE_ISSUED,JSON.stringify({operationId:op}),now),
   ]:[]),
   db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'phone_activation_event',?,1,?,?)").bind(found.historyPrefix+op,JSON.stringify({purpose:'activate',serial,protectedCode:await protectActivationCode(serial,code),day,first:!!selected,...(!selected?{customer,legacyCodeOnly:true}: {}),at:now,actorName:label,actorId:channel,dealer:found.result.dealer}),now,now),
   db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,issuanceType,JSON.stringify(issuance),now,now),
  ]);
 }catch(error){
  const winner=await findIssuance();
  if(!winner){await assertActivationIdentity(db,serial,customer);throw error;}
  const saved=JSON.parse(winner.data) as Issuance;
  if(saved.fingerprint!==fingerprint)return contactSupport();
  diagnostic.saved=true;
  return result(saved,mobile,code);
 }
 diagnostic.saved=true;
 diagnostic.stage='sms';
 return sendIssuance(id,issuance,mobile,code,config);
}
