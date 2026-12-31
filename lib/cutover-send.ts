import {dailyFormFetch} from './daily-form-request';

type Agreement={agentId:string;revision:number;id:string;mode:'cutover';decision:'agree';confirmed:true};
type Status={agentId:string;state:string;revision:number;acceptedAt:string|null};
type Reply=Partial<Status>&{saved?:boolean;cutoverReceipt?:Status;error?:string};
export type Feedback={checkOnly:boolean;checking:()=>void};
export type SendResult={phase:'unknown'|'retry'|'changed';message:string};

async function request(url:string,body?:Agreement){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),body?20000:10000);
 try{
  const response=await dailyFormFetch(url,body
   ?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal}
   :{cache:'no-store',signal:controller.signal});
  const data=await response.json() as Reply;
  return {ok:response.ok,status:response.status,data};
 }catch{return null}
 finally{clearTimeout(timeout)}
}

// Only an explicit user action can POST. A missing reply triggers a read of this buyer's case.
export async function sendCutover(api:string,body:Agreement,feedback:Feedback){
 const sent=feedback.checkOnly?null:await request(api,body);
 const saved=sent?.ok&&sent.data?.saved===true;
 let receipt:Partial<Status>|null|undefined=saved?sent.data.cutoverReceipt:null;
 if(!receipt){
  feedback.checking();
  const status=await request(api+(api.includes('?')?'&':'?')+'cutoverStatus='+encodeURIComponent(body.agentId));
  if(status?.ok)receipt=status.data;
 }
 if(receipt?.agentId===body.agentId&&receipt.state==='finance'&&receipt.revision===body.revision+1
   &&typeof receipt.acceptedAt==='string'&&Number.isFinite(Date.parse(receipt.acceptedAt))){
  return {phase:'sent' as const,acceptedAt:receipt.acceptedAt as string};
 }
 if(receipt?.agentId===body.agentId&&receipt.state==='buyer'&&receipt.revision===body.revision&&!saved){
  const reason=sent&&!sent.ok&&sent.status<500&&typeof sent.data?.error==='string'?sent.data.error:'';
  return {phase:'retry' as const,message:reason||'هنوز ارسالی برای این نسخه ثبت نشده است. می‌توانید دوباره تلاش کنید.'};
 }
 if(receipt?.agentId===body.agentId||sent?.status===403){
  return {phase:'changed' as const,message:receipt?.state==='approved'
   ?'مالی پرونده را تأیید کرده است. برای دیدن آخرین وضعیت، صفحه را تازه کنید.'
   :'وضعیت پرونده یا دسترسی شما تغییر کرده است. برای بررسی، صفحه را تازه کنید.'};
 }
 return {phase:'unknown' as const,message:saved
  ?'ارسال ثبت شد. برای دیدن وضعیت فعلی، نتیجه را بررسی کنید.'
  :'نتیجهٔ ارسال هنوز مشخص نیست. پس از برقراری ارتباط، نتیجه را بررسی کنید. دوباره ارسال نکنید.'};
}
