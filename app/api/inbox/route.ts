import {inboxPrivacyGuard} from '@/lib/inbox-privacy';
import {readMailboxCursor,advanceDirectCursor,changedDirectCursors,wakeDirectChat} from '@/lib/direct-chat-live';
import {checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {taskRequired as required,taskText as text,validDay} from '@/lib/duties';
import {requireInboxAccess,prepareInboxCreate,inboxCreateGuards,inboxAccess,inboxAssistantExecution,inboxClosed,inboxDirectory,inboxContactAvatar,inboxMailbox,inboxRecipientDirectory,checkInboxMailbox,inboxLink,directInboxList,unreadDirectMessages,inboxList,inboxState,inboxView} from '@/lib/inbox';
import {inboxReplyExcerpt,inboxQuotableThread,inboxModes,inboxStates,inboxHelp} from '@/lib/inbox-contract';
import {inboxReplyGuards,prepareInboxReply} from '@/lib/inbox-reply';
import {scheduleInboxRecipientNotification} from '@/lib/inbox-web-push';
import {ceoConsent} from '@/lib/ceo-inbox-grant';
const json=(x:unknown)=>Response.json(x,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
const fail=(s:string,status=400):never=>{throw new AccessError(s,status)};
function due(v:any){const s=required(v,40);if(!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:00\+03:30$/.test(s)||!validDay(s.slice(0,10))||Date.parse(s)<=Date.now())fail('مهلت آینده با ساعت تهران انتخاب کنید.');return new Date(s).toISOString();}
export async function GET(request:Request){try{const u=await requireInboxAccess(request),q=new URL(request.url).searchParams,db=storage(),id=q.get('thread')||'';if(q.get('view')==='ceo-consent')return json({tokens:await ceoConsent(u)});
 if(q.get('view')==='receipt'){
  const op=q.get('operation')||'',mailbox=await inboxMailbox(u);
  if(u.inboxChannel!=='direct'||q.get('mailbox')!==mailbox.id||!/^[-a-f0-9]{36}$/i.test(op))fail('استعلام پیام معتبر نیست.',400);
  const row=await db.prepare(`SELECT json_extract(m.data,'$.thread') AS threadId
   FROM inventory_operations o JOIN flow_entities m ON m.id=? AND m.type='inbox_message'
   WHERE o.id=? AND o.actor=? AND o.kind='inbox' AND json_extract(m.data,'$.author')=?
   AND json_extract(m.data,'$.mode') IN ('create','reply')`).bind('inbox-msg:'+op,op,u.userId,mailbox.id).first<{threadId:string}>();
  if(!row)return json({saved:false});
  await inboxAccess(row.threadId,u,mailbox);
  return json({saved:true,threadId:row.threadId});
 }
 if(q.get('view')==='directory'){
  const firstPage=u.inboxChannel==='direct'&&q.get('page')==='first';
  const directory=await inboxDirectory(u,firstPage);
  if(!firstPage)return json(directory);
  const people=directory.people.filter(person=>person.id!==directory.me);
  return json({...directory,people:people.slice(0,24),hasMore:people.length>24});
 }
 if(q.has('avatar'))return new Response(await inboxContactAvatar(u,q.get('avatar')||''),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','Vary':'Cookie, Authorization','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 if(id){
  const t=await inboxAccess(id,u),offset=Math.max(0,Math.min(10000,Number(q.get('offset'))||0));
  const recentPage=!!u.inboxChannel&&q.get('page')==='recent';
  const pageSize=recentPage?20:50;
  // A thread's write revision survives clock rollback. Apply it before LIMIT,
  // including the attachment subquery, so new arrivals cannot fall off page one.
  const order=inboxQuotableThread(t.data)
   ?"json_extract(data,'$.sentRevision') DESC,created DESC,id DESC"
   :"created DESC,id DESC";
  const messageQuery="SELECT id,created,data,revision FROM flow_entities WHERE type='inbox_message' AND json_extract(data,'$.thread')=? ORDER BY "+order+" LIMIT ? OFFSET ?";
  const fileQuery="SELECT id,data FROM flow_entities WHERE type='inbox_file' AND json_extract(data,'$.thread')=?";
  const attachments=recentPage
   ?db.prepare(fileQuery+" AND id IN (SELECT substr(id,14) FROM ("+messageQuery+") WHERE id LIKE 'inbox-upload:%')").bind(id,id,pageSize,offset)
   :db.prepare(fileQuery+' ORDER BY created DESC LIMIT 100').bind(id);
  const peer=t.data.kind==='message'&&t.data.recipientType==='person'?(t.isSender?t.data.recipientId:t.data.sender):'';
  const [messagePage,fileRows,thread,peerState,link]=await Promise.all([
   db.prepare(messageQuery).bind(id,pageSize+1,offset).all(),
   attachments.all(),
   inboxView(t),peer?inboxState(id,peer):null,inboxLink(u,t.data.link).catch(()=>null)
  ]);
  const messages=messagePage.results,files=fileRows.results.map((r:any)=>{const d=JSON.parse(r.data);delete d.objectKey;return {id:r.id,...d};});
  return json({accountId:u.userId,me:t.me,thread,peerReadRevision:peerState?.readRevision||0,messages:messages.slice(0,pageSize).reverse().map((r:any)=>({id:r.id,created:r.created,...JSON.parse(r.data),messageRevision:r.revision})),nextOffset:messages.length>pageSize?offset+pageSize:null,link,files});
 }
 const mailbox=await inboxMailbox(u);
 // Take the watermark before the snapshot. A concurrent write may cause a
 // redundant wake, but can never be skipped by the next long poll.
 const liveCursor=u.inboxChannel==='direct'&&q.get('sync')==='1'?await readMailboxCursor(db,mailbox.id):undefined;
 if(u.inboxChannel==='direct'&&q.get('view')==='unread-count')return json({accountId:u.userId,...(liveCursor===undefined?{}:{me:mailbox.id,liveCursor}),...await unreadDirectMessages(mailbox.id)});
 if(u.inboxChannel==='direct'&&q.get('view')==='badge')return json({accountId:u.userId,count:(await unreadDirectMessages(mailbox.id)).count});
 const availability=u.inboxChannel==='history'&&q.get('view')==='availability';
 const direct=u.inboxChannel?await directInboxList(mailbox.id,u.inboxChannel,availability):null;
 if(availability)return json({available:direct!.available});
 const d=direct?{threads:direct.threads,limited:direct.limited}:await inboxList(u);
 const attention=d.threads.filter((t:any)=>t.needsAttention);return json({accountId:u.userId,me:mailbox.id,...(u.inboxChannel==='direct'?{serverNowUtc:new Date().toISOString(),liveCursor}:{}),...(u.directAccountFromPreview?{directAccountName:mailbox.name}:{}),...d,summary:{unread:d.threads.filter((t:any)=>t.unread).length,overdue:d.threads.filter((t:any)=>t.overdue&&t.needsAttention).length,review:d.threads.filter((t:any)=>t.needsReview).length,attention:attention.length,next:attention.sort((a:any,b:any)=>(Number(b.priority==='urgent')-Number(a.priority==='urgent'))||(a.due||'9999').localeCompare(b.due||'9999')).slice(0,5).map((t:any)=>({id:t.id,title:t.title,sender:t.senderName,due:t.due,state:t.state}))},modes:inboxModes,states:inboxStates,help:inboxHelp});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت صندوق ممکن نشد؛ دوباره تلاش کنید.'},{status:503})}}
export async function POST(request:Request){
 const elapsedClock=()=>globalThis.performance?.now()??Date.now();
 const start=elapsedClock();
 let writeStart=0,writeEnd=0;
 function ack(data:object){
  const res=json(data),total=elapsedClock()-start;
  res.headers.set('Server-Timing','inbox;dur='+total.toFixed(1)+(writeEnd?', dbwrite;dur='+(writeEnd-writeStart).toFixed(1):''));

  return res;
 }
 try{checkOrigin(request);const u=await requireInboxAccess(request),db=storage(),mailbox=await inboxMailbox(u),me=mailbox.id,b=JSON.parse(new TextDecoder().decode(await boundedBody(request,80000))),id=required(b.id,100),mode=required(b.mode,40),now=new Date().toISOString();const changing=mode==='edit_message'||mode==='delete_message';if(mode==='ceo-consent')return json({tokens:await ceoConsent(u,id,b.enabled)});
 if(!/^[a-f0-9-]{36}$/i.test(id)||!(changing?u.inboxChannel==='direct':inboxModes[mode]))fail('عملیات معتبر نیست.');checkInboxMailbox(b.expectedMailbox,me);
 if(u.inboxChannel==='history'&&mode!=='read')fail('سوابق صندوق نقش فقط برای مشاهده در دسترس است.',403);
 if(u.inboxChannel==='direct'&&!changing&&(!['create','read','reply'].includes(mode)||mode==='create'&&(b.kind!=='message'||b.recipientType!=='person'||b.link?.id)))fail('این بخش برای پیام مستقیم به اشخاص است.',400);
 if(b.replyToMessageId!==undefined&&mode!=='reply'&&mode!=='create')fail('برای پاسخ به پیام، عملیات ارسال را انتخاب کنید.');
 const viaAssistant=inboxAssistantExecution.getStore()===true;if(mailbox.profileTitle&&viaAssistant&&b.expectedMailbox!==me)fail('پیام را در صندوق همین پروفایل دوباره آماده کنید.',409);
 const signature=JSON.stringify(mailbox.profileTitle?{mailbox:me,operation:b}:b);
 const [thread,previous]=await Promise.all([
  mode==='create'?null:inboxAccess(required(b.threadId,200),u,mailbox),
  db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(id).first<{payload:string;actor:string}>()
 ]);
 const t:any=thread;
 if(previous){if(previous.actor!==u.userId||previous.payload!==signature)fail('شناسه عملیات تکراری است.',409);return ack({saved:true,repeated:true,threadId:t?.id||id});}
 const statements:D1PreparedStatement[]=[],target=t?.id||id;let d:any=t?{...t.data}:null;let body=typeof b.body==='string'?text(b.body,12000):'';
 const guard=(sql:string,...args:any[])=>statements.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 if(changing){
  if(!inboxQuotableThread(d)||![d.sender,d.recipientId].includes(me)||d.sender===d.recipientId)fail('فقط پیام مستقیم خودتان قابل تغییر است.',403);
  const messageId=required(b.messageId,200),other=d.sender===me?d.recipientId:d.sender;
  const row=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='inbox_message' AND data->>'$.thread'=?").bind(messageId,target).first<{data:string;revision:number}>();
  if(!row)throw new AccessError('پیام پیدا نشد.',404);
  const m=JSON.parse(row.data),removing=mode==='delete_message';
  if(m.author!==me)fail('فقط فرستنده می‌تواند پیام را تغییر دهد.',403);
  if(!['create','reply',...(removing?['attachment']:[])].includes(m.mode)||!Number.isSafeInteger(m.sentRevision)||m.sentRevision<1||row.revision!==b.messageRevision)fail('این نسخهٔ پیام قابل تغییر نیست.',409);
  const peerState='inbox-state:'+target+':'+other;
  if((await inboxState(target,other)).readRevision>=m.sentRevision)fail('گیرنده این پیام را خوانده است.',409);
  guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='inbox_state' AND data->>'$.readRevision'>=?)",messageId,row.revision,target,t.revision,peerState,m.sentRevision);
  body=removing?'پیام حذف شد':required(b.body,12000);
  if(removing&&m.mode==='attachment')statements.push(db.prepare("UPDATE flow_entities SET type='inbox_file_deleted',updated=?,revision=revision+1 WHERE type='inbox_file' AND id=? AND data->>'$.thread'=?").bind(now,messageId.slice('inbox-upload:'.length),target));
  if(removing){m.mode='deleted';delete m.replyTo;}
  else m.editedAt=now;
  m.body=body;
  statements.push(db.prepare('UPDATE flow_entities SET data=?,updated=?,revision=revision+1 WHERE id=?').bind(JSON.stringify(m),now,messageId));
  // Invalidate cached conversations without counting an edit as another unread message.
  statements.push(db.prepare(`UPDATE flow_entities SET data=json_set(data,'$.contentVersion',?) WHERE type='inbox_thread' AND
   (id=? OR id IN (SELECT q.data->>'$.thread' FROM flow_entities q WHERE q.type='inbox_message' AND q.data->>'$.replyTo.messageId'=?))`).bind(id,target,messageId));
  statements.push(db.prepare("UPDATE flow_entities SET data=json_set(data,'$.replyTo.excerpt',?),revision=revision+1 WHERE type='inbox_message' AND data->>'$.replyTo.messageId'=?").bind(inboxReplyExcerpt(body),messageId));
  if(m.sentRevision===t.revision)statements.push(db.prepare("UPDATE flow_entities SET data=json_set(data,'$.lastMessage',?) WHERE id=?").bind(body.slice(0,160),target));
 }else if(mode==='read'||mode==='snooze'){
  const s=await inboxState(target,me);if(mode==='read'){if(!Number.isInteger(b.revision)||b.revision<1||b.revision>t.revision)fail('نسخه پیام معتبر نیست.');s.readRevision=Math.max(s.readRevision||0,b.revision);}else{s.snoozeUntil=due(b.until);if(Date.parse(s.snoozeUntil)>Date.now()+7*86400000)fail('یادآوری حداکثر هفت روز بعد باشد.');}
  const sid='inbox-state:'+target+':'+me;statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_state',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=json_set(flow_entities.data,'$.readRevision',MAX(COALESCE(json_extract(flow_entities.data,'$.readRevision'),0),?),'$.snoozeUntil',?),revision=flow_entities.revision+1,updated=excluded.updated").bind(sid,JSON.stringify(s),now,now,s.readRevision||0,s.snoozeUntil||''));
 }else{
  if(mode==='create'){
   const prepared=await prepareInboxCreate(u,{...b,body},new Date(now),await inboxRecipientDirectory(u,b.recipientId,mailbox));d=prepared.data;body=prepared.body;statements.push(...inboxCreateGuards(db,id,b.recipientType,prepared.recipient.id));
  }else{
   if(b.revision!==t.revision){
    if(mode==='reply'&&u.inboxChannel==='direct')return Response.json({error:'گفت‌وگو تغییر کرده است؛ ارسال دوباره را امتحان کنید.',code:'inbox_revision',revision:t.revision},{status:409});
    fail('گفت‌وگو تغییر کرده است؛ تازه‌سازی و دوباره بررسی کنید.',409);
   }
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',target,t.revision);
   if(inboxClosed(d.state))fail('این گفت‌وگو بسته است.');
   if(['claim','start','blocked','submit'].includes(mode)&&!t.isRecipient)fail('این اقدام فقط برای گیرنده است.',403);
   if(mode==='claim'){if(t.isSender)fail('درخواست‌کننده نباید مسئول انجام درخواست خودش شود.');if(t.responsible&&t.responsible!==me)fail('همکار دیگری مسئول رسیدگی است.',409);d.assignee=me;body=body||'مسئولیت رسیدگی را پذیرفتم.';}
   if(['start','blocked','submit'].includes(mode)&&!t.canWork)fail('ابتدا مسئولیت را بپذیرید.',403);
   if(['start','blocked','submit'].includes(mode)&&d.kind!=='request')fail('ابتدا پیام را به درخواست کاری تبدیل کنید.');
   if(mode==='start'){if(d.state==='submitted')fail('در انتظار تأیید درخواست‌کننده است.');d.state='working';body=body||'رسیدگی را شروع کردم.';}
   if(mode==='blocked'){if(d.state==='submitted')fail('در انتظار تأیید است.');body=required(b.body,12000);d.state='blocked';}
   if(mode==='submit'){if(d.state==='submitted')fail('قبلاً برای تأیید ارسال شده است.');body=required(b.body,12000);d.state='submitted';}
   if(['approve','reopen','cancel','convert','reschedule'].includes(mode)&&!t.isSender)fail('فقط درخواست‌کننده مجاز است.',403);
   if(mode==='approve'||mode==='reopen'){if(d.state!=='submitted')fail('درخواست آماده بررسی نیست.');if(t.responsible===me)fail('تأیید انجام توسط انجام‌دهنده مجاز نیست.');body=required(b.body,12000);d.state=mode==='approve'?'completed':'open';}
   if(mode==='cancel'){body=required(b.body,12000);d.state='cancelled';}
   if(mode==='convert'){if(d.kind!=='message')fail('قبلاً درخواست کاری است.');d.kind='request';d.due=due(b.due);body=required(b.body,12000);}
   if(mode==='reschedule'){if(d.kind!=='request')fail('فقط درخواست کاری مهلت دارد.');d.due=due(b.due);body=required(b.body,12000);}
   if(mode==='close'){if(d.kind!=='message')fail('درخواست کاری باید اعلام انجام و تأیید شود.');d.state='closed';body=required(b.body,12000);}
   if(mode==='reply'){
    if(d.kind==='message'&&d.recipientType==='person'&&(u.permissions.salesAgentId||u.profileReview?.id==='sales-representative')){
     const peer=t.isSender?d.recipientId:d.sender;
     if(!(await inboxRecipientDirectory(u,peer,mailbox)).people.some(contact=>contact.id===peer))fail('این مخاطب برای ارسال پیام در دسترس نیست.',403);
    }
    body=required(b.body,12000);
   }
   if(d.recipientType==='position'&&t.isRecipient&&!t.isSender)guard("EXISTS(SELECT 1 FROM flow_entities p,json_each(p.data,'$.members') m WHERE p.id=? AND p.type='position' AND json_extract(p.data,'$.active')=1 AND m.value=?)",d.recipientId,me);
  }
  const reply=await prepareInboxReply(db,u,d,b.replyToMessageId);
  statements.push(...inboxReplyGuards(db,id,target,reply));
  if(d.kind==='message'&&d.recipientType==='person')d.lastMessage=body.slice(0,160);
  statements.push(t?db.prepare("UPDATE flow_entities SET data=json_patch(?,json_object('contentVersion',data->>'$.contentVersion')),revision=revision+1,updated=? WHERE id=? AND revision=?").bind(JSON.stringify(d),now,target,t.revision):db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_thread',?,1,?,?)").bind(target,JSON.stringify(d),now,now));
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_message',?,1,?,?)").bind('inbox-msg:'+id,JSON.stringify({thread:target,body,mode,author:me,authorName:mailbox.name,viaAssistant,sentRevision:(t?.revision||0)+1,...(reply?{replyTo:reply.quote}:{})}),now,now));
  // The sender has seen this exact action; other participants stay unread.
  statements.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_state',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated").bind('inbox-state:'+target+':'+me,JSON.stringify({readRevision:(t?.revision||0)+1,snoozeUntil:''}),now,now));
 }
 statements.unshift(inboxPrivacyGuard(db,id,d));
 const cursors=changedDirectCursors(d,me);
 statements.push(...cursors.map(cursor=>advanceDirectCursor(db,cursor,now)));
 try{
  writeStart=elapsedClock();
  try{await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'inbox',?,?,?,1)").bind(id,signature,u.userId,now),...statements,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'inbox_'+mode,JSON.stringify({mode,viaAssistant,...(mailbox.profileTitle?{profileMailbox:me}:{})}),now)]);}finally{writeEnd=elapsedClock()}
 }catch(error){
  if(u.inboxChannel!=='direct'||!['create','reply'].includes(mode))throw error;
  const saved=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(id).first<{payload:string;actor:string}>().catch(()=>null);
  if(saved){
   if(saved.actor!==u.userId||saved.payload!==signature)fail('شناسه عملیات تکراری است.',409);
   return ack({saved:true,repeated:true,threadId:target});
  }
  return Response.json({error:'تأیید ارسال از سرور نرسید. دوباره تلاش کنید.'},{status:503});
 }
 cursors.forEach(wakeDirectChat);
 if(cursors.length&&!mailbox.profileTitle&&(mode==='create'||mode==='reply'))await scheduleInboxRecipientNotification(d,me);
 return ack({saved:true,threadId:target});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت نشد؛ احتمال تغییر هم‌زمان وجود دارد. صندوق را تازه کنید.'},{status:409})}
 finally{
  const total=elapsedClock()-start;
  if(total>=1500)console.warn('Slow inbox request',{ms:Math.round(total),beforeWriteMs:writeStart?Math.round(writeStart-start):null,
   writeMs:writeEnd?Math.round(writeEnd-writeStart):null,afterWriteMs:writeEnd?Math.round(elapsedClock()-writeEnd):null});
 }
}
