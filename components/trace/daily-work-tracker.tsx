'use client';

import {useEffect} from 'react';
import {dailyWorkFormKind,dailyWorkIdleMs,dailyWorkSampleMs} from '@/lib/daily-work-contract';

const actions=['pointerdown','keydown','input','wheel'] as const;
const formMarker='[data-daily-work-form],[data-daily-work-visit]';
const formKey=(form:HTMLElement|null)=>form?.dataset.dailyWorkForm||form?.dataset.dailyWorkVisit||'';
export function useDailyWorkTracker(accountId:string){
 useEffect(()=>{
  if(!accountId)return;
  let timer:ReturnType<typeof setTimeout>|undefined,latest=-Infinity,activeForm:HTMLElement|null=null;
  let activeKey='';
  const active=()=>document.visibilityState==='visible'&&document.hasFocus();
  const abort=new AbortController();
  function pause(){
   clearTimeout(timer);
   timer=undefined;
   latest=-Infinity;
  }
  function send(sample:boolean,key=''){
   void fetch('/api/daily-work/signal',{
    method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},
    body:JSON.stringify({sample,...(key?{formKey:key}:{})}),
    signal:abort.signal,
   }).then(response=>{if(response.status===401||response.status===403)pause()}).catch(()=>{});
  }
  function tick(){
   if(!active()||performance.now()-latest>=dailyWorkIdleMs){pause();return;}
   const key=activeForm?.isConnected&&activeForm.getClientRects().length?formKey(activeForm):'';
   send(true,key===activeKey&&dailyWorkFormKind(key)?key:'');
   timer=setTimeout(tick,dailyWorkSampleMs);
  }
  function interact(event:Event){
   if(!event.isTrusted||!active())return;
   const now=performance.now();
   if(timer!==undefined&&now-latest>=dailyWorkIdleMs)pause();
   latest=now;
   activeForm=event.target instanceof Element?event.target.closest<HTMLElement>(formMarker):null;
   activeKey=formKey(activeForm);
   if(timer!==undefined)return;
   send(false);
   timer=setTimeout(tick,dailyWorkSampleMs);
  }
  function visibility(){if(!active())pause()}
  for(const event of actions)document.addEventListener(event,interact,{capture:true,passive:true});
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('blur',visibility);
  window.addEventListener('pagehide',pause);
  return ()=>{
   pause();
   abort.abort();
   for(const event of actions)document.removeEventListener(event,interact,true);
   document.removeEventListener('visibilitychange',visibility);
   window.removeEventListener('blur',visibility);
   window.removeEventListener('pagehide',pause);
  };
 },[accountId]);
}

export function DailyWorkNotice(){
 return <details className="subtle daily-work-notice">
  <summary>ثبت زمان فعالیت در هم‌نفس</summary>
  <p>مدیر سامانه می‌تواند تعداد فرم‌ها و نوع کارهای ثبت‌شدهٔ هر روز را ببیند. زمان فعال روی فرم برای بازدید نمایشگاه، پروندهٔ خریدار و گزارش سرویس و تعمیر اندازه‌گیری می‌شود. با خروج از صفحه یا ۹۰ ثانیه بی‌فعالیتی، زمان‌سنج مکث می‌کند.</p>
 </details>;
}
