"use client";

import {CalendarCheck,ClipboardPlus,ContactRound} from 'lucide-react';
import {useEffect,useState} from 'react';

export function BoothIntakeLink({accountId,card=false}:{accountId:string;card?:boolean}){
 const [access,setAccess]=useState<{account:string;manager:boolean}>();
 useEffect(()=>{
  const stop=new AbortController();
  let running=false;
  async function refresh(){
   if(running)return;
   running=true;
   try{
    const response=await fetch('/api/events?booth=1',{cache:'no-store',headers:{'x-assistant-account':accountId},signal:stop.signal});
    const result=response.ok?await response.json() as {events?:{canManageBooth?:boolean}[]}:null;
    if(!stop.signal.aborted)setAccess(result?.events?.length?{account:accountId,manager:result.events.some(event=>event.canManageBooth)}:undefined);
   }catch{if(!stop.signal.aborted)setAccess(undefined);}
   finally{running=false;}
  }
  void refresh();
  window.addEventListener('focus',refresh);
  const timer=window.setInterval(refresh,300000);
  return ()=>{stop.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[accountId]);
 if(access?.account!==accountId)return null;
 const className=card?'employee-home-card':'btn';
 const iconClass=card?'employee-service-icon':undefined;
 return <>
  {access.manager&&<a className={className} href="/events?booth=1&view=manager">
   <span className={iconClass}><ContactRound size={20} aria-hidden="true"/></span><strong>مسئول غرفه</strong>
  </a>}
  <a className={className} href="/events?booth=1&view=attendance">
   <span className={iconClass}><CalendarCheck size={20} aria-hidden="true"/></span><strong>حضور و غیاب نمایشگاه</strong>
  </a>
  <a className={className} href="/events?booth=1">
   <span className={iconClass}><ClipboardPlus size={20} aria-hidden="true"/></span><strong>ثبت سرنخ نمایشگاه</strong>
  </a>
 </>;
}
