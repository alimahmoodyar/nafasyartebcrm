import {AccessError,accessResponse,requireAdmin} from '@/lib/authorization';
import {panelConfig} from '@/lib/sms-panel';
import {smsPanelNetworkFailure,smsPanelTimeoutMs} from '@/lib/sms-panel-network';
import {listSmsReports,reportMessageId} from '@/lib/sms-report';
import {rate} from '@/lib/sms-rate';
import {trainingContext} from '@/lib/training-context';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers});
type DeliveryReply={status?:unknown;data?:{messageId?:unknown;deliveryState?:unknown}|null};

const deliveryErrors:Partial<Record<number,string>>={
 10:'پنل کلید را نامعتبر اعلام کرد.',
 11:'کلید پنل غیرفعال است.',
 12:'پنل نشانی IP سرور را مجاز نمی‌داند.',
 20:'پنل تعداد استعلام‌ها را محدود کرده است.',
 111:'پنل این شناسهٔ پیامک را پیدا نکرد.',
};

async function lookup(entry:string,actor:string){
 const id=await reportMessageId(entry);
 await rate('admin-sms-delivery-report',actor,30,60000);
 const {apiKey}=await panelConfig();
 if(!apiKey)throw new AccessError('کلید پنل برای استعلام تحویل تنظیم نشده است.',503);
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),smsPanelTimeoutMs);
 let response:Response,result:DeliveryReply|null=null;
 try{
  response=await fetch('https://api.sms.ir/v1/send/'+id,{
   method:'GET',cache:'no-store',redirect:'manual',signal:controller.signal,
   headers:{'X-API-KEY':apiKey,Accept:'application/json'},
  });
  // The response may contain an OTP and the full mobile. Return only the delivery state.
  if(response.status<300||response.status>=400){
   try{result=await response.json() as DeliveryReply|null;}
   catch(error){if(controller.signal.aborted||!(error instanceof SyntaxError))throw error;}
  }
 }catch(error){
  const failure=smsPanelNetworkFailure(error,controller.signal);
  throw new AccessError(failure.message+' وضعیت تحویل نامشخص است.',503);
 }finally{clearTimeout(timer);}
 if(response.status>=300&&response.status<400){
  throw new AccessError('پنل استعلام تحویل را به نشانی دیگری هدایت کرد. وضعیت HTTP '+response.status+'.',502);
 }
 if(!response.ok||result?.status!==1||result.data?.messageId!==id){
  const code=typeof result?.status==='number'&&Number.isInteger(result.status)&&result.status>=0&&result.status<=9999?result.status:null;
  const detail=(code===null?null:deliveryErrors[code])||
   (response.status===401||response.status===403?'پنل دسترسی استعلام تحویل را رد کرد.':'پنل وضعیت تحویل را برنگرداند.');
  throw new AccessError(detail+' وضعیت HTTP '+response.status+(code===null?'.':'، کد پنل '+code+'.'),502);
 }
 const state=result.data.deliveryState;
 return {deliveryState:typeof state==='number'&&Number.isInteger(state)&&state>=0&&state<=255?state:null};
}

export async function GET(request:Request){
 try{
  const user=await requireAdmin();
  if(user.rolePreview||user.profileReview||trainingContext.getStore())throw new AccessError('با حساب مدیر وارد شوید.',403);
  const query=new URL(request.url).searchParams,entry=query.get('entry');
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
