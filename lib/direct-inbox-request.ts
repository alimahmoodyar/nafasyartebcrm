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
  const started=Date.now();
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
  let wait=350;
  try{
   const response=await fetch(url,{cache:'no-store',priority:'low',...options,headers,signal});
   if(options.priority==='high'&&Date.now()-started>=2000)
    console.warn('Slow chat response',{elapsedMs:Date.now()-started,serverTiming:response.headers.get('Server-Timing'),status:response.status});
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
   if(timedOut&&options.priority==='high')console.warn('Chat timeout',{timeoutMs});
   const failure=error instanceof DirectInboxRequestError?error:new DirectInboxRequestError(
    timedOut?'پاسخ سرور پیام‌رسان به‌موقع نرسید.':'ارتباط با سرور پیام‌رسان برقرار نشد.',undefined,true);
   if(!failure.retryable||attempt>=attempts)throw failure;
   if(failure.status===429)wait=1000;
  }finally{
   clearTimeout(timer);
   caller?.removeEventListener('abort',cancel);
  }
  await new Promise<void>((resolve,reject)=>{
   const abort=()=>{clearTimeout(pause);reject(caller?.reason)};
   const pause=setTimeout(()=>{caller?.removeEventListener('abort',abort);resolve()},wait);
   caller?.addEventListener('abort',abort,{once:true});
   if(caller?.aborted)abort();
  });
 }
}

type MailboxSignal={cursor:number;scope?:string};
function mailboxCursor(result:MailboxSignal){
 if(result?.scope!=='mailbox'||!Number.isSafeInteger(result.cursor)||result.cursor<0)throw Error('Invalid chat cursor');
 return result.cursor;
}

// A handshake alone is not proof of a working stream. Require a valid first
// revision and periodic heartbeats. Collapse bursts while a list read runs.
function watchSocket(path:string,signal:AbortSignal,consume:(cursor:number)=>Promise<void>){
 return new Promise<'renew'|'fallback'>((resolve,reject)=>{
  let socket:WebSocket;
  try{
   const url=new URL(path,window.location.href);
   url.protocol=url.protocol==='https:'?'wss:':'ws:';
   url.searchParams.set('transport','ws');
   socket=new WebSocket(url);
  }catch{resolve('fallback');return}
  let timer:ReturnType<typeof setTimeout>,pending:number|undefined;
  let ended=false,ready=false,busy=false,renew=false;
  const abort=()=>finish();
  function finish(){
   if(ended)return;
   ended=true;
   clearTimeout(timer);
   signal.removeEventListener('abort',abort);
   socket.onclose=socket.onmessage=socket.onerror=null;
   socket.close();
   if(!busy||signal.aborted)resolve(renew?'renew':'fallback');
  }
  async function drain(){
   busy=true;
   try{
    while(pending!==undefined&&!ended){
     const revision=pending;
     pending=undefined;
     await consume(revision);
    }
   }catch(error){reject(error);finish()}
   finally{
    busy=false;
    if(ended)resolve(renew?'renew':'fallback');
   }
  }
  timer=setTimeout(finish,5000);
  signal.addEventListener('abort',abort,{once:true});
  socket.onerror=finish;
  socket.onclose=event=>{renew=ready&&event.code===4001;finish()};
  socket.onmessage=event=>{
   try{pending=mailboxCursor(JSON.parse(event.data))}catch{finish();return}
   ready=true;
   clearTimeout(timer);
   timer=setTimeout(finish,26000);
   if(!busy)void drain();
  };
 });
}

// Keep one outstanding read per visible messenger. The cursor is advanced only
// after the consumer has processed the signal, so a failed refresh can be replayed.
export function followDirectMailbox(mailbox:string,initial:number|undefined,idle:boolean,
 onChange:(cursor:number)=>Promise<void>,health:(healthy:boolean)=>void){
 let cursor=Number.isSafeInteger(initial)?initial!:-1;
 let controller:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined;
 let stopped=false,failures=0,nextSocket=0,socketFailures=0;
 let reportedFallback=false;
 const available=()=>!stopped&&!document.hidden&&navigator.onLine!==false;
 function pause(){
  clearTimeout(timer);
  controller?.abort();
  controller=undefined;
  health(false);
 }
 async function listen(){
  if(!available()||controller)return;
  const current=new AbortController();
  controller=current;
  const {signal}=current;
  async function consume(revision:number){
   if(signal.aborted)return;
   if(cursor!==revision)await onChange(revision);
   if(signal.aborted)return;
   cursor=revision;
   failures=0;
   health(true);
  }
  let transport:'socket'|'poll'='poll';
  try{
   while(available()&&!signal.aborted){
    const started=Date.now();
    const params=new URLSearchParams({channel:'direct',scope:'mailbox',mailbox,cursor:String(cursor)});
    if(idle)params.set('mode','badge');
    const path='/api/inbox/live?'+params;
    if(typeof WebSocket!=='undefined'&&started>=nextSocket){
     transport='socket';
     const reason=await watchSocket(path,signal,consume);
     if(signal.aborted)return;
     if(reason==='renew'){
      socketFailures=0;reportedFallback=false;
      continue;
     }
     // The HTTP path remains active throughout the cooldown. Retry only
     // between reads, without another reader or advancing the failed cursor.
     nextSocket=Date.now()+Math.min(300000,30000*2**Math.min(socketFailures++,4))+Math.random()*3000;
     if(!reportedFallback)console.warn('Messenger live stream unavailable, using HTTP',{idle});
     reportedFallback=true;
     continue;
    }
    transport='poll';
    const result=await directInboxRequest<MailboxSignal>(path,{signal},1,idle?18000:11000);
    if(signal.aborted)return;
    const revision=mailboxCursor(result);
    if(cursor===revision&&Date.now()-started<150)throw Error('Live read returned too early');
    await consume(revision);
   }
  }catch(error){
   if(signal.aborted)return;
   health(false);
   const status=error instanceof DirectInboxRequestError?error.status:undefined;
   if(!failures)console.warn('Messenger sync interrupted',{transport,status,idle});
   const wait=status===401||status===403||status===409?30000:status===429?15000:Math.min(15000,750*2**Math.min(failures,5));
   failures++;
   if(available())timer=setTimeout(listen,wait+Math.floor(Math.random()*350));
  }finally{if(controller===current)controller=undefined}
 }
 function resume(){
  if(!available()){pause();return}
  clearTimeout(timer);
  void listen();
 }
 function restore(event:PageTransitionEvent){if(event.persisted){pause();resume()}}
 window.addEventListener('pageshow',restore);
 window.addEventListener('offline',pause);
 window.addEventListener('online',resume);
 document.addEventListener('visibilitychange',resume);
 resume();
 return ()=>{
  stopped=true;pause();
  window.removeEventListener('pageshow',restore);
  window.removeEventListener('offline',pause);
  window.removeEventListener('online',resume);
  document.removeEventListener('visibilitychange',resume);
 };
}
