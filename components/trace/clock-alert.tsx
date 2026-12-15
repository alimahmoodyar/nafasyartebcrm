"use client";
import {useEffect,useState} from "react";
export function ClockAlert(){
 const [notice,setNotice]=useState('');
 useEffect(()=>{
  let stopped=false,busy=false;
  const controller=new AbortController();
  async function check(){
   if(stopped||busy||document.hidden)return;
   busy=true;
   try{
    const response=await fetch('/api/session?clock=1',{cache:'no-store',signal:controller.signal});
    if(response.status===401||response.status===403){setNotice('');return;}
    if(!response.ok)throw Error();
    const {mode}=await response.json() as {mode:string};
    if(stopped)return;
    if(mode==='unverified'){
     setNotice('اصلاح خودکار ساعت ممکن نشد. هم‌نفس از ساعت سرور استفاده می‌کند. همگام‌سازی ساعت سرور را بررسی کنید.');
    }else if(mode==='internet'||mode==='holdover'){
     setNotice('');
    }
   }catch{
    // A failed status request does not establish whether the clock lost its reference.
   }
   finally{busy=false;}
  }
  void check();
  const timer=window.setInterval(check,60000);
  document.addEventListener('visibilitychange',check);
  return ()=>{stopped=true;controller.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
 },[]);
 return notice?<div role="alert" dir="rtl" className="notice error"><strong>هشدار ساعت سامانه</strong> {notice}</div>:null;
}
