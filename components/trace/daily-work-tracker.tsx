'use client';

import {useEffect} from 'react';
import {dailyWorkFormKind,dailyWorkIdleMs,dailyWorkSampleMs} from '@/lib/daily-work-contract';

const actions=['pointerdown','keydown','input','wheel'] as const;
const formMarker='[data-daily-work-form],[data-daily-work-visit]';
const formKey=(form:HTMLElement|null)=>form?.dataset.dailyWorkForm||form?.dataset.dailyWorkVisit||'';
function currentForm(){
 for(const form of document.querySelectorAll<HTMLElement>(formMarker)){
  const key=formKey(form);
  if(dailyWorkFormKind(key)&&form.getClientRects().length>0)return key;
 }
 return '';
}

export function useDailyWorkTracker(accountId:string){
 useEffect(()=>{
  if(!accountId)return;
  let timer:ReturnType<typeof setTimeout>|undefined,latest=-Infinity,activeForm='';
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
   const next=currentForm();
   send(true,next===activeForm?activeForm:'');
   activeForm=next;
   timer=setTimeout(tick,dailyWorkSampleMs);
  }
  function interact(event:Event){
   if(!event.isTrusted||!active())return;
   const now=performance.now();
   if(timer!==undefined&&now-latest>=dailyWorkIdleMs)pause();
   latest=now;
   if(timer!==undefined){
    // Opening a form can follow the click that started this sampling window.
    const form=event.target instanceof Element?event.target.closest<HTMLElement>(formMarker):null;
    const key=formKey(form);
    if(dailyWorkFormKind(key))activeForm=key;
    return;
   }
   activeForm=currentForm();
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
  <p>هم‌نفس زمان تقریبی کار در صفحهٔ فعال و وضعیت ذخیرهٔ فرم‌های بازدید نمایشگاه، پروندهٔ خریدار و گزارش سرویس و تعمیر را برای مدیر سامانه ثبت می‌کند. با خروج از صفحه یا ۹۰ ثانیه بی‌فعالیتی، زمان‌سنج مکث می‌کند. متن تایپ‌شده در این گزارش ذخیره نمی‌شود.</p>
 </details>;
}
