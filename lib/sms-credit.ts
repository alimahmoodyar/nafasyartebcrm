import {AccessError} from './authorization';
import {sendSmsCreditWarning,SmsCreditExhausted} from './asset-sms';
import {advanceDirectCursor,directCursorId,directMailboxCursorId,wakeDirectChat} from './direct-chat-live';
import {dayAt} from './duties';
import {memberContactsForAccounts} from './member-contact';
import {panelConfig,type PanelConfig} from './sms-panel';
import {rate} from './sms-rate';
import {storage} from './storage';
import {trainingContext} from './training-context';

export const smsCreditWarningThreshold=100;
const sender='@system:sms-credit';
const senderName='هم‌نفس · پنل پیامک';

const rechargeRecipients=`SELECT m.id,m.name FROM app_members m
 LEFT JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
 WHERE m.status='active'
 AND COALESCE(json_extract(m.permissions,'$.salesAgentId'),'')=''
 AND COALESCE(json_extract(m.permissions,'$.serviceAgentId'),'')=''
 AND COALESCE(json_extract(m.permissions,'$.hospitalCenterId'),'')=''
 AND (EXISTS(SELECT 1 FROM json_each(a.data,'$.bindings') b
             WHERE json_extract(b.value,'$.profileId') IN ('office-manager','treasurer'))
      OR EXISTS(SELECT 1 FROM json_each(m.permissions,'$.treasuryWorkflowRoles') r WHERE r.value='treasury'))`;

export async function notifySmsCredit(level:'low'|'insufficient',credit?:number,config?:PanelConfig){
 if(trainingContext.getStore())return;
 const db=storage(),now=new Date(),at=now.toISOString();
 const title=level==='low'?'اعتبار پنل پیامک رو به پایان است':credit===0?'اعتبار پیامک تمام شد':'اعتبار پنل پیامک کافی نیست';
 const balance=credit===undefined?'':' اعتبار باقی‌ماندهٔ پنل '+credit.toLocaleString('fa-IR')+' است.';
 const body=level==='insufficient'
  ?'هشدار نفس‌یار\n'+title+'. لطفاً پنل را شارژ کنید.'
  :title+'.'+balance+' لطفاً پنل SMS.ir را شارژ کنید تا ارسال پیامک‌های شرکت ادامه پیدا کند.';
 const smsRecipients:string[]=[];
 const {results}=await db.prepare(rechargeRecipients).all<{id:string;name:string}>();
 for(const recipient of results){
  const thread='sms-credit:'+dayAt(now)+':'+level+':'+recipient.id;
  const message='inbox-msg:'+thread;
  const cursor=directCursorId(recipient.id,sender);
  const data={sender,senderName,recipientType:'person',recipientId:recipient.id,recipientName:recipient.name,
   kind:'message',title,lastMessage:body,state:'open',priority:'urgent'};
  // The day, level, and recipient form a stable ID, including during concurrent checks.
  const writes=await db.batch([
   db.prepare(`INSERT OR IGNORE INTO flow_entities(id,type,data,revision,created,updated)
    SELECT ?,'inbox_thread',?,1,?,? WHERE EXISTS(SELECT 1 FROM (${rechargeRecipients}) WHERE id=?)`)
    .bind(thread,JSON.stringify(data),at,at,recipient.id),
   db.prepare(`INSERT OR IGNORE INTO flow_entities(id,type,data,revision,created,updated)
    SELECT ?,'inbox_message',?,1,?,? WHERE EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='inbox_thread')`)
    .bind(message,JSON.stringify({thread,body,mode:'create',author:sender,authorName:senderName,sentRevision:1}),at,at,thread),
  ]);
  if(writes[1].meta.changes===1){
   const cursors=[cursor,directMailboxCursorId(recipient.id)];
   await db.batch(cursors.map(id=>advanceDirectCursor(db,id,at)));
   cursors.forEach(wakeDirectChat);
   smsRecipients.push(recipient.id);
  }
 }
 if(level!=='low'||!config||credit===undefined||credit<1)return;
 let smsBudget=Math.floor(credit);
 const amount=credit.toLocaleString('fa-IR',{maximumFractionDigits:1});
 const text='هشدار نفس‌یار\nماندهٔ پنل پیامک '+amount+' واحد است. لطفاً شارژ کنید.\nلغو11';
 for(const recipient of smsRecipients){
  if(smsBudget===0)break;
  try{
   const [contact]=await memberContactsForAccounts([recipient]);
   if(!contact?.mobile)continue;
   smsBudget--;
   await sendSmsCreditWarning(contact.mobile,text,config);
  }catch(error){
   if(error instanceof SmsCreditExhausted)break;
   console.warn('SMS credit warning could not be sent.');
  }
 }
}

export async function readSmsCredit(apiKey:string){
 if(!apiKey)throw new AccessError('کلید پنل پیامک تنظیم نشده است.',503);
 try{
  const response=await fetch('https://api.sms.ir/v1/credit',{
   method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000),
   headers:{'X-API-KEY':apiKey,Accept:'application/json'},
  });
  if(!response.ok)throw Error('SMS credit lookup failed');
  const reply=await response.json() as {status?:unknown;data?:unknown};
  if(reply.status!==1||typeof reply.data!=='number'||!Number.isFinite(reply.data)||reply.data<0)throw Error('Invalid SMS credit');
  return reply.data;
 }catch{
  throw new AccessError('ماندهٔ اعتبار از پنل پیامک دریافت نشد.',502);
 }
}

export async function scanSmsCredit(){
 if(trainingContext.getStore())return;
 try{
  await rate('sms-credit-monitor','panel',1,30*60*1000);
  const config=await panelConfig();
  if(!config.apiKey)return;
  const credit=await readSmsCredit(config.apiKey);
  if(credit<=smsCreditWarningThreshold)await notifySmsCredit(credit<1?'insufficient':'low',credit,config);
 }catch(error){
  if(!(error instanceof AccessError&&[429,502].includes(error.status)))console.warn('SMS credit monitor failed.');
 }
}
