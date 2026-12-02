'use client';
import dynamic from 'next/dynamic';
import {useCallback,useEffect,useRef,useState} from 'react';
import {LoginScreen} from '@/components/trace/login-screen';
import {readSession} from '@/lib/read-session';
import type {Session} from '@/lib/permissions';

const CompanyWorkspace=dynamic(()=>import('./company-workspace'),{
 loading:({error,retry})=>error
  ?<p className="notice error" role="alert">بارگذاری صفحهٔ کار انجام نشد. <button className="btn" onClick={retry}>تلاش دوباره</button></p>
  :<p className="notice" role="status">در حال باز کردن صفحهٔ کار…</p>
});

export default function Home(){
 const [account,setAccount]=useState<Session|null>(null),[checking,setChecking]=useState(true);
 const [retiredTraining,setRetiredTraining]=useState(false),[error,setError]=useState('');
 const pending=useRef<AbortController|null>(null);
 const check=useCallback(async()=>{
  pending.current?.abort();
  const controller=new AbortController();pending.current=controller;
  try{
   const next=await readSession(controller.signal);
   if(!controller.signal.aborted)setAccount(next);
  }catch(e){
   if(!controller.signal.aborted)setError(e instanceof Error?e.message:'بررسی دسترسی ممکن نشد.');
  }finally{
   if(pending.current===controller){pending.current=null;setChecking(false)}
  }
 },[]);
 useEffect(()=>{
  if(new URLSearchParams(location.search).has('training')){setRetiredTraining(true);return}
  if(account)return;
  void check();
  const refresh=()=>{if(!document.hidden&&!pending.current)void check()};
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  const timer=window.setInterval(refresh,60000);
  return ()=>{
   window.clearInterval(timer);
   window.removeEventListener('focus',refresh);
   document.removeEventListener('visibilitychange',refresh);
   pending.current?.abort();pending.current=null;
  };
 },[account,check]);
 if(retiredTraining)return <main className="shell"><p className="notice">محیط جداگانهٔ آزمایش حذف شده است.</p><a className="btn" href="/">بازگشت به سامانه</a></main>;
 if(account)return <CompanyWorkspace initialAccount={account}/>;
 return <LoginScreen checking={checking} error={error} onCheck={check} onLogin={check}/>;
}
