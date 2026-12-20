import {releaseNumber} from './release-number';

const actions=['pointerdown','keydown','input','wheel'] as const;

// Reuse the existing minute check. A hidden/closed page can flush its last action
// without asking for the workspace again. No event content is recorded.
export function watchWorkspaceSession(account:string,blocked:()=>boolean,sequence:()=>number,
 receive:(response:Response,signal:AbortSignal,sequence:number)=>Promise<void>,upgrade:(version:number)=>void){
 let pending:AbortController|undefined,stopped=false,latest=0,sent=0,lastCheck=0,inFlight=0;
 const visible=()=>!document.hidden&&navigator.onLine!==false;
 function activity(e:Event){
  if(!account||!e.isTrusted||!visible()||blocked())return;
  latest=Date.now();
  // First action after a long idle period may be close to the server deadline.
  if(latest-lastCheck>=7*3600000)void refresh();
 }
 async function refresh(leaving=false){
  if(stopped||blocked()||navigator.onLine===false||(!leaving&&(!visible()||pending)))return;
  const now=Date.now(),age=now-latest;
  const active=!!account&&latest>Math.max(sent,inFlight)&&age>=0&&age<=120000;
  if(leaving&&!active)return;
  const stamp=active?latest:0,version=sequence();
  const controller=new AbortController();
  if(!leaving)pending=controller;
  if(active){inFlight=stamp;lastCheck=now}
  const timeout=window.setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch('/api/session',{cache:'no-store',signal:controller.signal,
    ...(active?{method:'POST',keepalive:leaving,headers:{'x-hamnafas-account':account,
     'x-hamnafas-activity-ms':String(age),...(leaving?{'x-hamnafas-leaving':'1'}:{})}}:{})});
   if(controller.signal.aborted||stopped||version!==sequence())return;
   if(active&&response.ok)sent=Math.max(sent,stamp);
   if(leaving)return;
   const release=Number(response.headers.get('X-Hamnafas-Release'));
   if(response.ok&&Number.isSafeInteger(release)&&release>releaseNumber)upgrade(release);
   await receive(response,controller.signal,version);
  }catch{/* A transient gateway failure must not discard the open form. */}
  finally{
   if(inFlight===stamp)inFlight=0;
   if(pending===controller)pending=undefined;
   window.clearTimeout(timeout);
  }
 }
 let lastWake=-Infinity;
 function wake(){
  if(!visible()||Date.now()-lastWake<750)return;
  lastWake=Date.now();
  void refresh();
 }
 function leave(){void refresh(true)}
 function visibility(){if(document.hidden)leave();else wake()}
 const events=['focus','online','pageshow'] as const;
 for(const name of events)window.addEventListener(name,wake);
 for(const name of actions)window.addEventListener(name,activity,{capture:true,passive:true});
 window.addEventListener('pagehide',leave);
 document.addEventListener('visibilitychange',visibility);
 const timer=window.setInterval(()=>void refresh(),60000);
 return ()=>{
  stopped=true;pending?.abort();window.clearInterval(timer);
  for(const name of events)window.removeEventListener(name,wake);
  for(const name of actions)window.removeEventListener(name,activity,true);
  window.removeEventListener('pagehide',leave);
  document.removeEventListener('visibilitychange',visibility);
 };
}
