export class DirectInboxRequestError extends Error {
 constructor(message:string,readonly status?:number,readonly retryable=false,readonly revision?:number){
  super(message);
 }
}

const temporaryStatuses=new Set([408,429,502,503,504]);

export async function directInboxRequest<T>(url:string,options:RequestInit={},attempts=2,timeoutMs=10000):Promise<T>{
 const headers=new Headers(options.headers);
 headers.set('Accept','application/json');
 for(let attempt=1;;attempt++){
  const caller=options.signal;
  if(caller?.aborted)throw caller.reason;
  const controller=new AbortController(),signal=controller.signal;
  const cancel=()=>controller.abort(caller?.reason);
  caller?.addEventListener('abort',cancel,{once:true});
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
  let wait=350;
  try{
   const response=await fetch(url,{cache:'no-store',...options,headers,signal});
   let result:any;
   try{result=await response.json();}
   catch(error){
    if(signal.aborted)throw error;
    const path=response.url?new URL(response.url).pathname:'';
    const login=response.status===401||response.redirected&&/login|sign.?in|auth/i.test(path);
    throw new DirectInboxRequestError(login?'برای ادامهٔ پیام‌رسان دوباره وارد حساب شوید.':'پاسخ سرور پیام‌رسان قابل خواندن نبود.',
     login?401:response.status,!login&&(response.ok||temporaryStatuses.has(response.status)));
   }
   if(!response.ok)throw new DirectInboxRequestError(typeof result?.error==='string'?result.error:'ارتباط با صندوق پیام انجام نشد.',
    response.status,temporaryStatuses.has(response.status),result?.code==='inbox_revision'&&Number.isSafeInteger(result.revision)?result.revision:undefined);
   return result as T;
  }catch(error){
   if(caller?.aborted)throw caller.reason;
   const failure=error instanceof DirectInboxRequestError?error:new DirectInboxRequestError(
    timedOut?'پاسخ سرور پیام‌رسان به‌موقع نرسید.':'ارتباط با سرور پیام‌رسان برقرار نشد.',undefined,true);
   if(!failure.retryable||attempt>=attempts)throw failure;
   if(failure.status===429)wait=1000;
  }finally{
   clearTimeout(timer);
   caller?.removeEventListener('abort',cancel);
  }
  await new Promise(resolve=>setTimeout(resolve,wait));
 }
}
