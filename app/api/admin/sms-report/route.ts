import {AccessError,accessResponse,requireAdmin} from '@/lib/authorization';
import {panelConfig} from '@/lib/sms-panel';
import {readSmsDelivery} from '@/lib/sms-delivery';
import {listSmsReports,reportMessageId} from '@/lib/sms-report';
import {rate} from '@/lib/sms-rate';
import {trainingContext} from '@/lib/training-context';
import {readSmsCredit,smsCreditWarningThreshold} from '@/lib/sms-credit';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers});
async function lookup(entry:string,actor:string){
 const id=await reportMessageId(entry);
 await rate('admin-sms-delivery-report',actor,30,60000);
 const {apiKey}=await panelConfig();
 return {deliveryState:await readSmsDelivery(id,apiKey)};
}

export async function GET(request:Request){
 try{
  const user=await requireAdmin();
  if(user.rolePreview||user.profileReview||trainingContext.getStore())throw new AccessError('با حساب مدیر وارد شوید.',403);
  const query=new URL(request.url).searchParams,entry=query.get('entry');
  if(query.get('view')==='credit'){
   await rate('admin-sms-credit',user.userId,6,60000);
   const {apiKey}=await panelConfig();
   return respond({credit:await readSmsCredit(apiKey),warningThreshold:smsCreditWarningThreshold});
  }
  return respond(entry===null?await listSmsReports(query):await lookup(entry,user.userId));
 }catch(error){
  const expected=accessResponse(error);
  if(expected){
   for(const [key,value] of Object.entries(headers))expected.headers.set(key,value);
   return expected;
  }
  return respond({error:'دریافت گزارش پیامک در حال حاضر ممکن نیست.'},503);
 }
}
