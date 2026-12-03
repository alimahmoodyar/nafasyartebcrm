"use client";

import {CalendarCheck,ClipboardPlus} from 'lucide-react';
import {useEffect,useState} from 'react';

export function BoothIntakeLink({accountId,card=false}:{accountId:string;card?:boolean}){
 const [eligible,setEligible]=useState('');
 useEffect(()=>{
  const stop=new AbortController();
  let running=false;
  async function refresh(){
   if(running)return;
   running=true;
   try{
    const response=await fetch('/api/events?booth=1',{cache:'no-store',headers:{'x-assistant-account':accountId},signal:stop.signal});
    const result=response.ok?await response.json() as {events?:unknown[]}:null;
    if(!stop.signal.aborted)setEligible(result?.events?.length?accountId:'');
   }catch{if(!stop.signal.aborted)setEligible('');}
   finally{running=false;}
  }
  void refresh();
  window.addEventListener('focus',refresh);
  const timer=window.setInterval(refresh,300000);
  return ()=>{stop.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[accountId]);
 if(!eligible||eligible!==accountId)return null;
 const className=card?'employee-home-card':'btn';
 const iconClass=card?'employee-service-icon':undefined;
 return <>
  <a className={className} href="/events?booth=1&view=attendance">
   <span className={iconClass}><CalendarCheck size={20} aria-hidden="true"/></span><strong>حضور و غیاب نمایشگاه</strong>
  </a>
  <a className={className} href="/events?booth=1">
   <span className={iconClass}><ClipboardPlus size={20} aria-hidden="true"/></span><strong>ثبت سرنخ نمایشگاه</strong>
  </a>
 </>;
}
