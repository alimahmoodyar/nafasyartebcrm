import {panelConfig,validLine,type PanelConfig} from './sms-panel';
import {AccessError} from './authorization';
import {mirrorBaleSms} from './bale-safir';
import {withSmsReport,type SmsReportUpdate,type SmsPurpose} from './sms-report';
import {smsPanelNetworkFailure,smsPanelTimeoutMs} from './sms-panel-network';
// SMS.ir official API: https://github.com/IPeCompany/SmsPanelV2.nodejs (SendBulk).
// Fixed destination: credentials can never be redirected to a client-supplied host.
export async function assetSmsReady(){const config=await panelConfig();return !!config.apiKey&&validLine(config.line);}
export const smsOptOutSuffix='\nلغو11';
export class SmsCreditExhausted extends AccessError {}
export function sendSmsCreditWarning(mobile:string,text:string,config:PanelConfig){
 return withSmsReport('sms_credit_warning',update=>send(mobile,text,config,undefined,update,false));
}
export function sendNafasyarSms(mobile:string,message:string,config?:PanelConfig,otp?:string,report?:SmsReportUpdate|SmsPurpose){
 if(typeof report==='function')return send(mobile,message,config,otp,report);
 return withSmsReport(report||'other',update=>send(mobile,message,config,otp,update));
}
async function send(mobile:string,message:string,config:PanelConfig|undefined,otp:string|undefined,report:SmsReportUpdate,mirror=true){
 report('config_unavailable',{mobile});
 const {apiKey,line}=config??await panelConfig();
 if(!apiKey||!validLine(line))throw new AccessError('تنظیمات پنل پیامک را در خانهٔ مدیر تکمیل کنید.',503);
 if(!/^09\d{9}$/.test(mobile)){report('invalid_mobile');throw new AccessError('شماره موبایل معتبر نیست.',400);}
 const body=message.trimEnd();
 const messageText=body.endsWith(smsOptOutSuffix)?body:body+smsOptOutSuffix;
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),smsPanelTimeoutMs);
 type SendReply={status?:unknown;data?:{messageIds?:unknown}};
 let r:Response,reply:SendReply|null=null;
 try{
  r=await fetch('https://api.sms.ir/v1/send/bulk',{method:'POST',redirect:'manual',headers:{'X-API-KEY':apiKey,'Content-Type':'application/json; charset=utf-8',Accept:'application/json'},body:JSON.stringify({lineNumber:Number(line),MessageText:messageText,Mobiles:[mobile],SendDateTime:null}),signal:controller.signal});
  try{reply=await r.json() as SendReply|null;}catch(error){if(controller.signal.aborted)throw error;}
 }catch(error){
  const {reason,message}=smsPanelNetworkFailure(error,controller.signal);
  report(reason);
  throw new AccessError(message+' وضعیت ارسال نامشخص است.',503);
 }finally{clearTimeout(timer);}
 const panelCode=typeof reply?.status==='number'&&Number.isSafeInteger(reply.status)?reply.status:undefined;
 const ids=reply?.data?.messageIds,messageId=Array.isArray(ids)&&ids.length===1&&Number.isSafeInteger(ids[0])&&ids[0]>0?Number(ids[0]):undefined;
 if(!r.ok||panelCode!==1||messageId===undefined){
  report(panelCode!==undefined&&panelCode!==1||r.status>=400&&r.status<500?'provider_rejected':'provider_response_unknown',{httpStatus:r.status,panelCode});
  if(panelCode===102){
   try{await (await import('./sms-credit')).notifySmsCredit('insufficient');}
   catch{console.warn('SMS credit notification failed.');}
   throw new SmsCreditExhausted('اعتبار پنل پیامک کافی نیست (کد پنل 102).',503);
  }
  throw new AccessError('پنل پیامک ارسال را تأیید نکرد. وضعیت HTTP '+r.status+'، کد پنل '+(panelCode??'نامشخص')+'؛ خط، اعتبار و دسترسی IP سرور را در SMS.ir بررسی کنید.',503);
 }
 report('provider_accepted',{httpStatus:r.status,panelCode,messageId});
 if(mirror)await mirrorBaleSms(mobile,body.replace(/\nلغو11$/,''),otp);
 return messageId;
}
export async function sendAssetOtp(mobile:string,code:string){
 if(!/^\d{6}$/.test(code))throw new AccessError('شماره موبایل یا رمز معتبر نیست.',400);
 await sendNafasyarSms(mobile,'نفس‌یار\nکد تأیید شما: '+code+'\nاعتبار: ۵ دقیقه\nاین کد را در اختیار دیگران نگذارید.',undefined,code,'asset_otp');
}
