import {activationDiagnosticResponse,type ActivationDiagnostics} from '@/lib/activation-diagnostics';
import {accessResponse,checkOrigin,requireAdmin,AccessError} from '@/lib/authorization';
import {panelConfig,publicFields,savePanel} from '@/lib/sms-panel';
import {boundedBody} from '@/lib/firmware-storage';
import {publicWarrantyReady,requestPublicWarranty,publicWarrantySmsTestReady,sendPublicWarrantyTestSms} from '@/lib/public-warranty';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function smsTestAdmin(){
 const user=await requireAdmin();
 if(user.rolePreview||user.profileReview)throw new AccessError('برای تست پیامک از حساب مدیر استفاده کنید.',403);
}
export async function GET(request?:Request){
 if(request&&new URL(request.url).searchParams.get('view')==='readiness')return reply({ready:await publicWarrantyReady()});
 let smsTest=false;
 if(await publicWarrantySmsTestReady())try{await smsTestAdmin();smsTest=true;}catch{}
 return reply({ready:await publicWarrantyReady(),smsTest});
}
export async function POST(request:Request){
 const diagnostic:ActivationDiagnostics={channel:'site',stage:'request',saved:false};
 try{
  checkOrigin(request);
  const body=JSON.parse(new TextDecoder().decode(await boundedBody(request,4000)));
  const client=(request.headers.get('cf-connecting-ip')||request.headers.get('x-real-ip')||'shared').slice(0,64);
  if(body?.mode==='request'){return reply(await requestPublicWarranty(body.details,client,false,diagnostic));}
  if(body?.mode==='status'){return reply(await requestPublicWarranty(body.details,client,true,diagnostic));}
  if(body?.mode==='panel-settings'||body?.mode==='save-panel'){
   await smsTestAdmin();
   return reply(body.mode==='save-panel'?await savePanel(body):publicFields(await panelConfig()));
  }
  if(body?.mode==='test-sms'){diagnostic.stage='sms';await smsTestAdmin();return reply(await sendPublicWarrantyTestSms());}
  return reply({error:'نوع عملیات معتبر نیست.'},400);
 }catch(error){
  const known=accessResponse(error);
  if(known)return known;
  if(error instanceof SyntaxError&&diagnostic.stage==='request')return reply({error:'اطلاعات درخواست معتبر نیست.'},400);
  return activationDiagnosticResponse(error,diagnostic);
 }
}
