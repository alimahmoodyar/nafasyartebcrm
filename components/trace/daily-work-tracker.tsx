'use client';

import {useEffect} from 'react';
import {observeFormRequests} from '@/lib/daily-form-request';
import {isDailyFormKey,dailyWorkIdleMs,dailyWorkSampleMs} from '@/lib/daily-work-contract';

const actions=['pointerdown','keydown','input','wheel'] as const;
const formMarker='[data-daily-work-form],[data-daily-work-visit],[data-work-operation]';
const formKey=(form:HTMLElement|null)=>form?.dataset.dailyWorkForm||form?.dataset.dailyWorkVisit||(form?.dataset.workOperation?'op-'+form.dataset.workOperation:'');
export function useDailyWorkTracker(accountId:string){
 useEffect(()=>{
  if(!accountId)return;
  let timer:ReturnType<typeof setTimeout>|undefined,latest=-Infinity,activeForm:HTMLElement|null=null;
  let activeKey='';
  const elapsed=new WeakMap<HTMLFormElement,number>();
  let editing:HTMLFormElement|null=null,gesture:HTMLFormElement|null=null,started=0;
  function accrue(){
   const now=performance.now();
   if(editing?.isConnected)elapsed.set(editing,(elapsed.get(editing)||0)+Math.max(0,Math.min(now,latest+dailyWorkIdleMs)-started));
   started=now;
  }
  function submitGesture(e:Event){
   if(!e.isTrusted||!(e.target instanceof Element))return;
   gesture=e.target.closest('form');
   const clicked=gesture;setTimeout(()=>{if(gesture===clicked)gesture=null},0);
  }
  const active=()=>document.visibilityState==='visible'&&document.hasFocus();
  const abort=new AbortController();
  function pause(){
   accrue();editing=null;gesture=null;
   clearTimeout(timer);
   timer=undefined;
   latest=-Infinity;
  }
  function send(sample:boolean,key='',seconds?:number){
   void fetch('/api/daily-work/signal',{
    method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},
    body:JSON.stringify({sample,...(key?{formKey:key}:{}),...(seconds?{seconds}:{})}),
    signal:abort.signal,
   }).then(response=>{if(response.status===401||response.status===403)pause()}).catch(()=>{});
  }
  function tick(){
   if(!active()||performance.now()-latest>=dailyWorkIdleMs){pause();return;}
   const key=activeForm?.isConnected&&activeForm.getClientRects().length?formKey(activeForm):'';
   send(true,key===activeKey&&isDailyFormKey(key)?key:'');
   timer=setTimeout(tick,dailyWorkSampleMs);
  }
  function interact(event:Event){
   if(!event.isTrusted||!active())return;
   const now=performance.now();
   if(timer!==undefined&&now-latest>=dailyWorkIdleMs)pause();
   accrue();latest=now;
   activeForm=event.target instanceof Element?event.target.closest<HTMLElement>(formMarker):null;
   activeKey=formKey(activeForm);
   editing=!isDailyFormKey(activeKey)&&event.target instanceof Element?event.target.closest('form'):null;
   if(timer!==undefined)return;
   send(false);
   timer=setTimeout(tick,dailyWorkSampleMs);
  }
  const stopObserving=observeFormRequests(()=>{
   if(!gesture||gesture!==editing||!active()||abort.signal.aborted)return null;
   accrue();
   const form=gesture,total=elapsed.get(form)||0,seconds=Math.min(28800,Math.floor(total/1000));
   if(!seconds)return null;
   return {seconds,save:(key,value)=>{
    if(abort.signal.aborted)return;
    elapsed.set(form,Math.max(0,(elapsed.get(form)||0)-total));
    send(false,key,value);
   }};
  });
  document.addEventListener('submit',submitGesture,true);
  document.addEventListener('click',submitGesture,true);
  function visibility(){if(!active())pause()}
  for(const event of actions)document.addEventListener(event,interact,{capture:true,passive:true});
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('blur',visibility);
  window.addEventListener('pagehide',pause);
  return ()=>{
   pause();
   stopObserving();abort.abort();
   document.removeEventListener('submit',submitGesture,true);document.removeEventListener('click',submitGesture,true);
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
  <p>مدیر سامانه می‌تواند تعداد فرم‌ها و نوع کارهای ثبت‌شدهٔ هر روز را ببیند. زمان کار روی فرم‌های متصل با نمونه‌های ۳۰ ثانیه‌ای اندازه‌گیری می‌شود. میانگین از فرم‌هایی به دست می‌آید که هم ثبت موفق و هم نمونهٔ زمانی دارند. با خروج از صفحه یا ۹۰ ثانیه بی‌فعالیتی، زمان‌سنج مکث می‌کند.</p>
 </details>;
}
