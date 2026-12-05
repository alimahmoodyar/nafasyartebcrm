import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {caseAccess,need} from '@/lib/after-sales';
import {officeRepairCase} from '@/lib/office-repair-billing';
import {officeServiceAccess} from '@/lib/service-office-access';
import {repairCallbackMessage,repairContacts} from '@/lib/service-repair-contact';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {sendNafasyarSms} from '@/lib/asset-sms';
import {panelConfig,validLine} from '@/lib/sms-panel';
import {withSmsReport} from '@/lib/sms-report';
import {boundedBody} from '@/lib/firmware-storage';
import {digest} from '@/lib/password-auth';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});

async function post(request:Request){
 try{
  checkOrigin(request);
  const user=await requireAccess(),account=request.headers.get('x-assistant-account');
  if(account&&account!==user.userId)throw new AccessError('حساب ورود تغییر کرده است.',409);
  need(user,'home','support');
  if(!officeServiceAccess(user)||trainingContext.getStore())throw new AccessError('ارسال پیامک برای پروندهٔ واقعی خدمات دفتر در دسترس است.',403);
  const body=JSON.parse(new TextDecoder().decode(await boundedBody(request,2000)));
  if(!body||typeof body.caseId!=='string'||body.caseId.length>100||!['deliverer','backup'].includes(body.recipient))throw new AccessError('پرونده و گیرندهٔ پیامک را انتخاب کنید.',400);
  if(body.confirmed!==true)throw new AccessError('تأیید ارسال پیامک لازم است.',400);
  const row=await caseAccess(body.caseId,user),d=row.data;
  if(!officeRepairCase(d))throw new AccessError('این پرونده مربوط به پذیرش تعمیر در دفتر شرکت نیست.',403);
  if(row.revision!==body.revision||!d.estimateVersion||!['diagnosed','approved'].includes(d.state)||d.consent)
   throw new AccessError('وضعیت برآورد عوض شده است؛ پرونده را دوباره باز کنید.',409);
  const recipient=repairContacts(d).find(contact=>contact.key===body.recipient);
  if(!recipient?.mobile)throw new AccessError('برای این گیرنده شمارهٔ همراه قابل ارسال پیامک ثبت نشده است.',400);

  const db=storage(),id='service-repair-sms:'+await digest(JSON.stringify([row.id,d.estimateVersion,recipient.mobile]));
  const state=async()=>db.prepare("SELECT json_extract(data,'$.status') AS status FROM flow_entities WHERE id=? AND type='as_repair_followup_sms'").bind(id).first<{status:string}>();
  const previous=await state();
  if(previous?.status==='sent')return reply({sent:true,repeated:true});
  if(previous&&previous.status!=='rejected')throw new AccessError('وضعیت ارسال قبلی هنوز مشخص نیست. گزارش پنل پیامک را بررسی کنید.',409);
  const config=await panelConfig();
  if(!config.apiKey||!validLine(config.line))throw new AccessError('تنظیمات پنل پیامک را در خانهٔ مدیر تکمیل کنید.',503);
  const now=new Date().toISOString();
  const claim=await db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
   SELECT ?,'as_repair_followup_sms',?,1,?,? FROM flow_entities WHERE id=? AND type='as_case' AND revision=?
   ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated
   WHERE flow_entities.type='as_repair_followup_sms' AND json_extract(flow_entities.data,'$.status')='rejected'`)
   .bind(id,JSON.stringify({caseId:row.id,version:d.estimateVersion,recipient:recipient.key,actor:user.userId,status:'sending'}),now,now,row.id,row.revision).run();
  if(!claim.meta.changes){
   if((await state())?.status==='sent')return reply({sent:true,repeated:true});
   throw new AccessError('پرونده تغییر کرده یا ارسال دیگری در حال انجام است.',409);
  }
  let status='unknown',messageId:number|null=null;
  try{
   await withSmsReport('repair_followup',update=>sendNafasyarSms(recipient.mobile,repairCallbackMessage,config,undefined,(outcome,details)=>{
    if(outcome==='provider_rejected')status='rejected';
    if(outcome==='provider_accepted'){status='sent';messageId=details?.messageId??null;}
    update(outcome,details);
   }));
  }finally{
   try{
    await db.prepare("UPDATE flow_entities SET data=json_set(data,'$.status',?,'$.messageId',?),revision=revision+1,updated=? WHERE id=? AND json_extract(data,'$.status')='sending'")
     .bind(status,messageId,new Date().toISOString(),id).run();
   }catch{console.warn('Repair follow-up SMS status could not be saved');}
  }
  return reply({sent:true});
 }catch(error){return accessResponse(error)||reply({error:'ارسال پیامک پیگیری انجام نشد.'},503);}
}

export const POST=withServiceRolePreview(post);
