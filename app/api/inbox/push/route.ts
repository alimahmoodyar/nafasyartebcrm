import {AccessError,accessResponse,checkOrigin} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {inboxMailbox,requireInboxAccess} from '@/lib/inbox';
import {inboxPushPublicKey,registerInboxPush,unregisterInboxPush} from '@/lib/inbox-web-push';

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
async function realMailbox(){
 const account=await requireInboxAccess();
 if(account.profileReview||account.rolePreview)throw new AccessError('اعلان را از حساب اصلی فعال کنید.',403);
 return {account,mailbox:await inboxMailbox(account)};
}
export async function GET(){
 try{const {account}=await realMailbox();return json({accountId:account.userId,key:inboxPushPublicKey()});}
 catch(error){return accessResponse(error)||json({error:'تنظیمات اعلان در دسترس نیست.'},503);}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const {account,mailbox}=await realMailbox(),body=JSON.parse(new TextDecoder().decode(await boundedBody(request,6000)));
  if(body?.accountId!==account.userId)throw new AccessError('حساب کاربر تغییر کرده است. صفحه را تازه کنید.',409);
  if(body.enabled===false)await unregisterInboxPush(mailbox.id,body.endpoint);
  else if(body.enabled===true)await registerInboxPush(mailbox.id,account.userId,body.subscription);
  else throw new AccessError('عملیات اعلان معتبر نیست.',400);
  return json({saved:true});
 }catch(error){return accessResponse(error)||json({error:'تنظیم اعلان ذخیره نشد.'},503);}
}
