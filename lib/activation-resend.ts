import {AccessError} from './authorization';
import {activationForDevice} from './registered-board';
import {encryptToken,decryptToken} from './llm-secrets';
import {latinDigits} from './persian-date';
import {panelConfig} from './sms-panel';
import {sendWarrantyCodeSms} from './warranty-sms';
import type {lookup} from './phone-activation-service';
import type {storage} from './storage';

export function protectActivationCode(serial:string,code:string){
 // Missing encryption configuration must not block initial activation.
 return encryptToken(code,'activation:'+serial).catch(()=>undefined);
}

type Attempt={at:string;actor:string;last4:string;status:'pending'|'sent'|'unconfirmed'};
export async function activationResend(db:ReturnType<typeof storage>,found:Awaited<ReturnType<typeof lookup>>,
 user:{userId:string;name:string},body?:Record<string,unknown>){
 const {serial,state,legacy}=found.result;
 const prefix='activation-resend:'+found.historyPrefix.slice('phone-activation-event:'.length);
 const history=async()=> (await db.prepare("SELECT data FROM flow_entities WHERE id>=? AND id<? AND type='activation_resend' ORDER BY created DESC LIMIT 20")
  .bind(prefix,prefix+'~').all<{data:string}>()).results.map(row=>{const {at,actor,status,last4}=JSON.parse(row.data) as Attempt;return {at,actor,status,last4};});
 const latest=await db.prepare("SELECT id,data FROM flow_entities WHERE id>=? AND id<? AND type='phone_activation_event' ORDER BY created DESC,id LIMIT 1")
  .bind(found.historyPrefix,found.historyPrefix+'~').first<{id:string;data:string}>();
 const event=latest&&JSON.parse(latest.data);
 // Never substitute a service intake contact or a distributor for the registered buyer.
 const mobile=latinDigits(String(found.registeredMobile||event?.customer?.mobile||legacy?.details?.mobile||''))
  .replace(/[\s-]/g,'').replace(/^(?:0098|\+98|98)(?=9\d{9}$)/,'0');
 const unavailable=state!=='activated'&&!event?.legacyCodeOnly?'سابقهٔ فعال‌سازی معتبر پیدا نشد.':
  !/^09\d{9}$/.test(mobile)?'شمارهٔ همراه معتبر در سابقهٔ فعال‌سازی ثبت نشده است.':'';
 let code=event?.protectedCode?await decryptToken(event.protectedCode,'activation:'+serial).catch(()=>''):'';
 if(!latest&&found.legacyEvents.length===1)code=latinDigits(legacy?.details?.issuedCode||'');
 const needsCode=!/^\d{5}$/.test(code);
 const token=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(
  JSON.stringify([found.snapshot,latest?.id,mobile,needsCode])))),n=>n.toString(16).padStart(2,'0')).join('');
 const last4=mobile.slice(-4);
 if(!body)return {unavailable,last4,needsCode,token,attempts:await history()};
 if(unavailable)throw new AccessError(unavailable,409);
 if(body.token!==token)throw new AccessError('سابقه تغییر کرده است. بخش ارسال مجدد را دوباره باز کنید.',409);
 if(needsCode){
  try{code=await activationForDevice(db,serial,body.deviceCode);}catch(error){throw new AccessError((error as Error).message,400);}
 }else if(body.deviceCode!==undefined)throw new AccessError('کد دستگاه از سابقه خوانده می‌شود.',400);
 const now=new Date(),at=now.toISOString(),id=prefix+body.id;
 const attempt:Attempt={at,actor:user.name,last4,status:'pending'};
 const claim=await db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
  SELECT ?,'activation_resend',?,1,?,? WHERE NOT EXISTS(
   SELECT 1 FROM flow_entities WHERE id>=? AND id<? AND type='activation_resend' AND created>=?)
   AND COALESCE((SELECT id FROM flow_entities WHERE id>=? AND id<? AND type='phone_activation_event' ORDER BY created DESC,id LIMIT 1),'')=?
  ON CONFLICT(id) DO NOTHING`)
  .bind(id,JSON.stringify({...attempt,actorId:user.userId,serial}),at,at,prefix,prefix+'~',new Date(+now-60000).toISOString(),
    found.historyPrefix,found.historyPrefix+'~',latest?.id||'').run();
 if(!claim.meta.changes)throw new AccessError('درخواست تکراری یا سابقه تغییر کرده است. سوابق را بررسی کنید و بین دو ارسال یک دقیقه فاصله بدهید.',409);
 let messageId:number|undefined;
 try{messageId=await sendWarrantyCodeSms(mobile,code,await panelConfig());attempt.status='sent';}
 catch{attempt.status='unconfirmed';}
 await db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='activation_resend'")
  .bind(JSON.stringify({...attempt,actorId:user.userId,serial,messageId}),new Date().toISOString(),id).run();
 return {unavailable,last4,needsCode,token,attempts:await history(),status:attempt.status};
}
