import {inboxPrivacyGuard} from '@/lib/inbox-privacy';
import {advanceDirectCursor,changedDirectCursors,wakeDirectChat} from '@/lib/direct-chat-live';
import {scheduleInboxRecipientNotification} from '@/lib/inbox-web-push';
import {directAttachmentLimit,validDirectFilename} from '@/lib/inbox-contract';
import {validateInboxMp3,validateInboxVoice} from '@/lib/inbox-voice';
import {inboxVoiceLimit,inboxVoiceMaxDurationMs} from '@/lib/inbox-voice-format';
import {respondInboxAudio} from '@/lib/inbox-audio-response';
import {checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {conversationFiles,requireInboxAccess,inboxAccess,inboxClosed,checkInboxMailbox,inboxMailbox,inboxRecipientDirectory,prepareInboxCreate,inboxCreateGuards} from '@/lib/inbox';
import {firmwareBucket,boundedBody} from '@/lib/firmware-storage';
import {sha256} from '@/lib/firmware';
import {validateFinanceFile,MAX_FINANCE_BYTES} from '@/lib/finance-control';
import {inboxReplyGuards,prepareInboxReply} from '@/lib/inbox-reply';
const present=(r:any)=>{const d=JSON.parse(r.data);delete d.objectKey;return {id:r.id,...d};};
export async function GET(request:Request){try{const u=await requireInboxAccess(request),q=new URL(request.url).searchParams,thread=q.get('thread')||'';
 if(q.has('peer'))return Response.json(await conversationFiles(u,q),{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
 await inboxAccess(thread,u);const db=storage(),id=q.get('id');if(!id)return Response.json({files:(await db.prepare("SELECT * FROM flow_entities WHERE type='inbox_file' AND json_extract(data,'$.thread')=? ORDER BY created DESC LIMIT 100").bind(thread).all()).results.map(present)},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
 const row:any=await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='inbox_file' AND json_extract(data,'$.thread')=?").bind(id,thread).first();if(!row)throw new AccessError('فایل یافت نشد.',404);const f=JSON.parse(row.data),bucket=firmwareBucket();
 const audio=['audio/webm','audio/ogg','audio/mp4','audio/mpeg'].includes(f.audioMime);
 const play=q.get('view')==='play'&&audio,showImage=q.get('view')==='image';
 const headers=new Headers({
  'Content-Type':play?f.audioMime:'application/octet-stream',
  'Content-Disposition':(play||showImage?'inline':'attachment')+"; filename=inbox-file; filename*=UTF-8''"+encodeURIComponent(f.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'",
  'Cache-Control':'private, no-store, no-transform','Vary':'Cookie, Authorization',
 });
 if(audio&&!showImage)return await respondInboxAudio(bucket,f,request,headers);
 const object=await bucket.get(f.objectKey);if(!object)throw new Error('missing');
 const bytes=await object.arrayBuffer();if(bytes.byteLength!==f.byteSize||await sha256(bytes)!==f.sha256)throw new Error('integrity');
 let imageType='';
 if(showImage){
  const prefix=new Uint8Array(bytes,0,Math.min(bytes.byteLength,8));
  if(/\.png$/i.test(f.filename)&&[137,80,78,71,13,10,26,10].every((n,i)=>prefix[i]===n))imageType='image/png';
  else if(/\.jpe?g$/i.test(f.filename)&&prefix[0]===255&&prefix[1]===216&&prefix[2]===255)imageType='image/jpeg';
  else throw new AccessError('قالب تصویر معتبر نیست.',415);
 }
 if(imageType)headers.set('Content-Type',imageType);
 return new Response(request.method==='HEAD'?null:bytes,{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت پیوست انجام نشد.'},{status:503})}}
export async function HEAD(request:Request){return GET(request);}

export async function POST(request:Request){let key='',id='';try{
 checkOrigin(request);const u=await requireInboxAccess(request),q=new URL(request.url).searchParams,db=storage(),mailbox=await inboxMailbox(u);checkInboxMailbox(request.headers.get('x-inbox-mailbox'),mailbox.id);
 if(u.inboxChannel==='history')throw new AccessError('سوابق صندوق نقش فقط برای مشاهده در دسترس است.',403);
 id=q.get('requestId')||'';if(!/^[a-f0-9-]{36}$/i.test(id))throw new AccessError('شناسه فایل معتبر نیست.',400);
 const suppliedThread=q.get('thread')||'',recipientId=q.get('recipientId')||'',purpose=q.get('purpose')||'document',replyToMessageId=q.get('replyToMessageId')??undefined;
 if(!['voice','document'].includes(purpose)||!!suppliedThread===!!recipientId)throw new AccessError('یک گفت‌وگو یا یک گیرنده مشخص کنید.',400);
 if(purpose==='voice'&&q.get('confirmed')!=='true')throw new AccessError('تأیید ارسال پیام صوتی لازم است.',400);
 const thread=suppliedThread||'inbox-direct:'+id;let t:any=null,prepared:any=null;
 if(suppliedThread)t=await inboxAccess(thread,u,mailbox);else {
  // Shared recipient selection and profile mailbox rules; no placeholder text message is posted.
  const dir=await inboxRecipientDirectory(u,recipientId,mailbox);const person=dir.people.find(p=>p.id===recipientId);
  prepared=await prepareInboxCreate(u,{recipientType:'person',recipientId,kind:'message',priority:'normal',title:person?.name||'',body:purpose==='voice'?'پیام صوتی':'پیوست'},new Date(),dir);
  const exists=await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='inbox_thread'").bind(thread).first();if(exists)t=await inboxAccess(thread,u,mailbox);
 }
 if(t&&t.data.kind==='message'&&t.data.recipientType==='person'&&(u.permissions.salesAgentId||u.profileReview?.id==='sales-representative')){const peer=t.isSender?t.data.recipientId:t.data.sender;if(!(await inboxRecipientDirectory(u,peer,mailbox)).people.some(p=>p.id===peer))throw new AccessError('این مخاطب برای ارسال پیام در دسترس نیست.',403);}
 const conversation=t?.data??prepared?.data;
 const direct=conversation.kind==='message'&&conversation.recipientType==='person';
 const fileLimit=purpose==='voice'?inboxVoiceLimit:direct?directAttachmentLimit:MAX_FINANCE_BYTES;
 const ct=request.headers.get('content-type')||'',bytes=await boundedBody(request,fileLimit+128000),form=await new Response(bytes,{headers:{'Content-Type':ct}}).formData(),file=form.get('file');
 if(!file||typeof file==='string'||form.getAll('file').length!==1)throw new AccessError('یک فایل انتخاب کنید.',400);
 if(file.size>fileLimit)throw new AccessError('حداکثر حجم مجاز '+(fileLimit/1024/1024).toLocaleString('fa-IR')+' مگابایت است.',413);
 const music=direct&&purpose==='document'&&/\.(mp3)$/i.test(file.name);
 if(direct&&purpose==='document'&&(!validDirectFilename(file.name)||!file.size))throw new AccessError('فایل خالی، اجرایی یا دارای نام نامعتبر مجاز نیست.',400);
 if(purpose!=='voice'&&!(direct&&purpose==='document'))try{validateFinanceFile(file.name,file.size,fileLimit)}catch(e){throw new AccessError((e as Error).message,400)}
 const buffer=await file.arrayBuffer(),audioMime=purpose==='voice'?validateInboxVoice(file.name,new Uint8Array(buffer)):music?validateInboxMp3(file.name,new Uint8Array(buffer)):'';
 if(direct&&purpose==='document'&&/\.wav$/i.test(file.name)){
  const bytes=new Uint8Array(buffer);
  const marker=(at:number)=>String.fromCharCode(...bytes.subarray(at,at+4));
  if(bytes.length<44||!['RIFF','RF64','RIFX'].includes(marker(0))||marker(8)!=='WAVE')throw new AccessError('قالب فایل WAV معتبر نیست.',400);
 }
 const rawDuration=form.get('durationMs'),durationMs=rawDuration===null?null:Number(rawDuration);if(durationMs!==null&&(!Number.isInteger(durationMs)||durationMs<1||durationMs>inboxVoiceMaxDurationMs))throw new AccessError('مدت پیام صوتی معتبر نیست.',400);
 const hash=await sha256(buffer),old:any=await db.prepare('SELECT * FROM flow_entities WHERE id=?').bind(id).first();
 if(old){const f=JSON.parse(old.data);if(old.type!=='inbox_file'||f.thread!==thread||f.sha256!==hash||f.filename!==file.name||f.author!==mailbox.id||(f.purpose||'document')!==purpose||(f.originRecipient||'')!==recipientId||((f.durationMs??null)!==durationMs)||f.replyToMessageId!==replyToMessageId)throw new AccessError('شناسه فایل تکراری است.',409);return Response.json({file:present(old),threadId:thread,repeated:true});}
 if(t&&inboxClosed(t.data.state))throw new AccessError('گفت‌وگو بسته است.',400);
 const count:any=await db.prepare("SELECT COUNT(*) n FROM flow_entities WHERE type='inbox_file' AND json_extract(data,'$.thread')=?").bind(thread).first();if(count.n>=100)throw new AccessError('حداکثر ۱۰۰ پیوست در هر گفت‌وگو.',400);
 const reply=await prepareInboxReply(db,u,t?.data||prepared.data,replyToMessageId);
 key='inbox-files/'+id+'/'+crypto.randomUUID();await firmwareBucket().put(key,buffer,{httpMetadata:{contentType:'application/octet-stream'},sha256:hash});const now=new Date().toISOString(),f={thread,objectKey:key,filename:file.name,byteSize:buffer.byteLength,sha256:hash,author:mailbox.id,authorName:mailbox.name,created:now,purpose,audioMime,durationMs,originRecipient:recipientId,...(reply?{replyToMessageId:reply.quote.messageId}:{})},sentRevision=(t?.revision||0)+1,checks=inboxReplyGuards(db,id,thread,reply),body=purpose==='voice'?'پیام صوتی':'پیوست: '+file.name;
 checks.push(inboxPrivacyGuard(db,id,conversation));
 if(t)checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) THEN guard ELSE 0 END WHERE id=?').bind(thread,t.revision,id));
 else checks.push(...inboxCreateGuards(db,id,'person',recipientId));
 if(!mailbox.profileTitle&&mailbox.id!=='@owner')checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active') THEN guard ELSE 0 END WHERE id=?").bind(mailbox.id,id));
 if(t?.data.recipientType==='position'&&!t.isSender)checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities p,json_each(p.data,'$.members') m WHERE p.id=? AND p.type='position' AND json_extract(p.data,'$.active')=1 AND m.value=?) THEN guard ELSE 0 END WHERE id=?").bind(t.data.recipientId,mailbox.id,id));
 checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN (SELECT COUNT(*) FROM flow_entities WHERE type='inbox_file' AND json_extract(data,'$.thread')=?)<100 THEN guard ELSE 0 END WHERE id=?").bind(thread,id));
 const data={...(t?.data||prepared.data),...((t?.data||prepared.data).kind==='message'&&(t?.data||prepared.data).recipientType==='person'?{lastMessage:body.slice(0,160)}:{})};
 const cursors=changedDirectCursors(data,mailbox.id);
 checks.push(...cursors.map(cursor=>advanceDirectCursor(db,cursor,now)));
 await db.batch([
 db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'inbox_file',?,?,?,1)").bind(id,JSON.stringify({thread,purpose,hash}),u.userId,now),...checks,
 t?db.prepare("UPDATE flow_entities SET data=json_patch(?,json_object('contentVersion',data->>'$.contentVersion')),revision=revision+1,updated=? WHERE id=? AND revision=?").bind(JSON.stringify(data),now,thread,t.revision):db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_thread',?,1,?,?)").bind(thread,JSON.stringify(data),now,now),
 db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_file',?,1,?,?)").bind(id,JSON.stringify(f),now,now),
 db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_message',?,1,?,?)").bind('inbox-upload:'+id,JSON.stringify({thread,mode:'attachment',body,author:mailbox.id,authorName:mailbox.name,viaAssistant:false,sentRevision,...(reply?{replyTo:reply.quote}:{})}),now,now),
 db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'inbox_state',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated").bind('inbox-state:'+thread+':'+mailbox.id,JSON.stringify({readRevision:sentRevision,snoozeUntil:''}),now,now),
 db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,thread,'inbox_file',JSON.stringify({fileId:id,purpose,...(mailbox.profileTitle?{profileMailbox:mailbox.id}:{})}),now)]);
 cursors.forEach(wakeDirectChat);
 if(cursors.length&&!mailbox.profileTitle)await scheduleInboxRecipientNotification(data,mailbox.id);
 return Response.json({file:{id,...f,objectKey:undefined},threadId:thread},{status:201});
 }catch(e){if(key&&id)try{const linked:any=await storage().prepare("SELECT * FROM flow_entities WHERE id=? AND type='inbox_file'").bind(id).first();if(linked&&JSON.parse(linked.data).objectKey===key)return Response.json({file:present(linked),threadId:JSON.parse(linked.data).thread},{status:201});await firmwareBucket().delete(key)}catch{}return accessResponse(e)||Response.json({error:'پیوست ذخیره نشد؛ صندوق را تازه کنید.'},{status:409})}}
