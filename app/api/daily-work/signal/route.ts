import {AccessError,accessResponse,checkOrigin,session} from '@/lib/authorization';
import {recordDailySignal,tracksDailyWork} from '@/lib/daily-work';
import {dailyOperationPattern,isDailyFormKey,dailyWorkVisitPattern} from '@/lib/daily-work-contract';
import {boundedBody} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await session();
  if(!tracksDailyWork(user)||request.headers.get('x-assistant-account')!==user.userId)throw new AccessError('حساب فعال برای ثبت کارکرد لازم است.',403);
  let signal:unknown;
  try{signal=JSON.parse(new TextDecoder().decode(await boundedBody(request,256)));}
  catch{throw new AccessError('درخواست ثبت کارکرد معتبر نیست.',400);}
  if(!signal||typeof signal!=='object'||!('sample' in signal)||typeof signal.sample!=='boolean')throw new AccessError('درخواست ثبت کارکرد معتبر نیست.',400);
  const visitId='visitId' in signal?signal.visitId:undefined;
  if(visitId!==undefined&&(typeof visitId!=='string'||!dailyWorkVisitPattern.test(visitId)))throw new AccessError('شناسهٔ بازدید معتبر نیست.',400);
  const formKey='formKey' in signal?signal.formKey:undefined;
  if(formKey!==undefined&&(visitId!==undefined||typeof formKey!=='string'||!isDailyFormKey(formKey)))throw new AccessError('شناسهٔ فرم معتبر نیست.',400);
  const seconds='seconds' in signal?signal.seconds:undefined;
  if(seconds!==undefined&&(typeof seconds!=='number'||!Number.isSafeInteger(seconds)||seconds<=0||seconds>28800||signal.sample||!formKey||!dailyOperationPattern.test(formKey)))throw new AccessError('زمان فرم معتبر نیست.',400);
  await recordDailySignal(storage(),user,{sample:signal.sample,visitId,formKey,seconds});
  return new Response(null,{status:204});
 }catch(error){return accessResponse(error)||Response.json({error:'ثبت کارکرد موقتاً در دسترس نیست.'},{status:503});}
}
