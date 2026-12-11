import {env} from 'cloudflare:workers';
import {after} from 'next/server';
import {AccessError} from './authorization';
import {storage} from './storage';

type Device={endpoint:string;keys:{auth:string;p256dh:string}};
type Subscription=Device&{mailbox:string;accountId:string};
type DirectThread={kind:string;recipientType:string;sender:string;recipientId:string};
const type='inbox_push_subscription';
const configured=(env||{}) as Record<string,string|undefined>;
function settings(){
 const runtime:Record<string,string|undefined>=typeof process==='undefined'?{}:process.env;
 const publicKey=configured.INBOX_PUSH_PUBLIC_KEY||runtime['INBOX_PUSH_PUBLIC_KEY'];
 const privateKey=configured.INBOX_PUSH_PRIVATE_KEY||runtime['INBOX_PUSH_PRIVATE_KEY'];
 const subject=configured.INBOX_PUSH_SUBJECT||runtime['INBOX_PUSH_SUBJECT'];
 return publicKey&&privateKey&&subject?{publicKey,privateKey,subject}:null;
}
export function inboxPushPublicKey(){return settings()?.publicKey||'';}

function permittedEndpoint(value:unknown){
 if(typeof value!=='string'||value.length>2400)return false;
 try{
  const url=new URL(value),host=url.hostname;
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&(
   host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='web.push.apple.com'||
   host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com'));
 }catch{return false;}
}
function subscriptionId(endpoint:string){return crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint))
 .then(hash=>'inbox-push:'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join(''));}
function key(value:unknown,bytes:number){
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))return false;
 try{return atob(value.replace(/-/g,'+').replace(/_/g,'/')).length===bytes;}catch{return false;}
}
export async function registerInboxPush(mailbox:string,accountId:string,device:Device){
 if(!settings())throw new AccessError('اعلان پیام‌رسان هنوز روی سرور فعال نشده است.',503);
 if(!permittedEndpoint(device?.endpoint)||!key(device?.keys?.p256dh,65)||!key(device?.keys?.auth,16))
  throw new AccessError('اطلاعات اعلان این دستگاه معتبر نیست.',400);
 const id=await subscriptionId(device.endpoint),now=new Date().toISOString();
 const data:Subscription={endpoint:device.endpoint,keys:{auth:device.keys.auth,p256dh:device.keys.p256dh},mailbox,accountId};
 await storage().prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)
  ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated`)
  .bind(id,type,JSON.stringify(data),now,now).run();
}
export async function unregisterInboxPush(mailbox:string,endpoint:string){
 if(!permittedEndpoint(endpoint))throw new AccessError('نشانی اعلان معتبر نیست.',400);
 await storage().prepare("DELETE FROM flow_entities WHERE id=? AND type=? AND json_extract(data,'$.mailbox')=?")
  .bind(await subscriptionId(endpoint),type,mailbox).run();
}

export function scheduleInboxRecipientNotification(thread:DirectThread,actor:string){
 if(!settings())return;
 try{after(()=>notifyInboxRecipient(thread,actor));}
 catch{return notifyInboxRecipient(thread,actor);}
}

export async function notifyInboxRecipient(thread:DirectThread,actor:string){
 const options=settings();
 if(!options||thread.kind!=='message'||thread.recipientType!=='person')return;
 const mailbox=actor===thread.sender?thread.recipientId:actor===thread.recipientId?thread.sender:'';
 if(!mailbox||mailbox===actor||mailbox.startsWith('@role:'))return;
 try{
  const db=storage();
  const {results}=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type=? AND json_extract(data,'$.mailbox')=? ORDER BY updated DESC LIMIT 20")
   .bind(type,mailbox).all<{id:string;data:string;revision:number}>();
  if(!results.length)return;
  const {default:webPush}=await import('web-push');
  await Promise.allSettled(results.map(async row=>{
   const device=JSON.parse(row.data) as Subscription;
   if(!permittedEndpoint(device.endpoint))return;
   const message=webPush.generateRequestDetails(device,JSON.stringify({accountId:device.accountId}),
    {vapidDetails:options,TTL:300,topic:'hamnafas-inbox',urgency:'normal'});
   const response=await fetch(message.endpoint,{method:'POST',headers:message.headers as Record<string,string>,
    body:new Uint8Array(message.body||[]),redirect:'error',signal:AbortSignal.timeout(2200)});
   if(response.status===404||response.status===410)
    await db.prepare('DELETE FROM flow_entities WHERE id=? AND type=? AND revision=?').bind(row.id,type,row.revision).run();
  }));
 }catch{/* Notification delivery must never change the result of a saved message. */}
}
