import {drainAccountingQueue} from '@/lib/accounting';
import {AccessError,accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {closeSmsAccounting,readSmsAccounting,registerSmsPurchase} from '@/lib/sms-accounting';

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(){
 try{return json(await readSmsAccounting(await requireAccess()));}
 catch(e){return accessResponse(e)||json({error:'گزارش مالی پیامک دریافت نشد.'},503);}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await requireAccess();
  const body=JSON.parse(new TextDecoder().decode(await boundedBody(request,8192)));
  if(body.confirmed!==true||!['purchase','close'].includes(body.mode))throw new AccessError('عملیات و تأیید معتبر لازم است.',400);
  const result=body.mode==='purchase'?await registerSmsPurchase(user,body):await closeSmsAccounting(user);
  await drainAccountingQueue().catch(()=>{});
  return json(result);
 }catch(e){return accessResponse(e)||json({error:'ثبت یا دریافت گزارش پنل انجام نشد. دوباره تلاش کنید.'},409);}
}
