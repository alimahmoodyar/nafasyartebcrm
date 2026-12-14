// UTC for application code. Keep the platform's Date and network timeouts untouched.
const origins=['https://www.google.com/generate_204','https://www.apple.com/','https://aws.amazon.com/'];
const minute=60000,hold=6*60*minute;
export function createClock(wall=()=>Date.now(),tick=()=>performance.now(),send:typeof fetch=(url,init)=>fetch(url,init)){
 let anchor:{utc:number;tick:number;wall:number;votes:number}|undefined;
 let retryAt=-Infinity,pending:Promise<void>|undefined,failed=false;
 const elapsed=()=>anchor?tick()-anchor.tick:Infinity;
 function valid(){
  if(!anchor)return false;
  const age=elapsed();
  if(age<0||age>hold)return false;
  return true;
 }
 function now(){return anchor&&valid()?Math.floor(anchor.utc+elapsed()):wall();}
 async function sample(origin:string){
  const before=tick(),control=new AbortController();
  const timer=setTimeout(()=>control.abort(),2500);
  try{
   const response=await send(origin+'?clock='+crypto.randomUUID(),{
    method:'HEAD',credentials:'omit',redirect:'manual',cache:'no-store',signal:control.signal,
    headers:{'Cache-Control':'no-cache'}});
   const after=tick(),stamp=Date.parse(response.headers.get('date')||'');
   if(!response.ok||Number(response.headers.get('age')||0)!==0||!Number.isFinite(stamp)||
      after<before||after-before>2600)return null;
   // HTTP dates have one-second precision. Compare at the same monotonic instant.
   return stamp+500-(before+after)/2;
  }catch{return null;}finally{clearTimeout(timer);}
 }
 async function refresh(){
  const values=(await Promise.all(origins.map(sample))).filter((x):x is number=>x!==null).sort((a,b)=>a-b);
  const median=values[Math.floor(values.length/2)];
  const votes=values.filter(x=>Math.abs(x-median)<=2000);
  const t=tick(),raw=wall();
  if(votes.length>=2&&Math.abs(median+t-raw)<=24*60*minute){
   const utc=median+t;
   // Avoid small backward steps when refreshing a healthy sample.
   const previous=now();
   anchor={utc:Math.abs(previous-utc)<1500?Math.max(previous,utc):utc,tick:t,wall:raw,votes:votes.length};
   failed=false;retryAt=t+5*minute;
  }else{failed=true;retryAt=t+minute;}
 }
 async function ready(){
  const t=tick();
  if(pending)return pending;
  if(t<retryAt&&retryAt-t<=5*minute&&(!anchor||failed||(
   valid()&&Math.abs(wall()-anchor.wall-elapsed())<2000)))return;
  pending=refresh().catch(()=>{failed=true;retryAt=t+minute;}).finally(()=>{pending=undefined;});
  return pending;
 }
 function status(){
  const trusted=valid();
  return {mode:trusted?(failed?'holdover':'internet'):'unverified',
   differenceSeconds:trusted?Math.round((now()-wall())/1000):null,
   verifiedAt:anchor?new Date(anchor.utc).toISOString():null,sources:anchor?.votes??0};
 }
 return {ready,now,status};
}
export const clock=createClock();
export const applicationDate=new Proxy(Date,{
 construct(target,args,newTarget){return Reflect.construct(target,args.length?args:[clock.now()],newTarget);},
 apply(){return new Date(clock.now()).toString();},
 get(target,key){return key==='now'?clock.now:Reflect.get(target,key);}
});
