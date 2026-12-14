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
    const status=await response.json() as {mode:string;differenceSeconds:number|null},seconds=status.differenceSeconds??0;
    const amount=Math.abs(seconds);
    const gap=amount>120?'ساعت سرور حدود '+Math.round(amount/60).toLocaleString('fa-IR')+
      ' دقیقه'+(seconds>0?' عقب است. ':' جلو است. '):'';
    const warning=status.mode==='unverified'?'زمان اینترنتی تأیید نشد. ساعت سرور در حال استفاده است. ثبت‌های زمان‌دار را بررسی کنید.':
      status.mode==='holdover'?gap+'ارتباط با منابع زمان قطع است. هم‌نفس از آخرین زمان معتبر استفاده می‌کند.':
      gap?gap+'هم‌نفس با زمان اینترنتی کار می‌کند. همگام‌سازی سرور را بررسی کنید.':'';
    if(!stopped)setNotice(warning);
   }catch{if(!stopped)setNotice('بررسی وضعیت ساعت هم‌نفس ممکن نشد.');}
   finally{busy=false;}
  }
  void check();
  const timer=window.setInterval(check,60000);
  document.addEventListener('visibilitychange',check);
  return ()=>{stopped=true;controller.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
 },[]);
 return notice?<div role="alert" dir="rtl" className="notice error"><strong>هشدار ساعت سامانه</strong> {notice}</div>:null;
}
