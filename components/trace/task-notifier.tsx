'use client';
import {cartableUrl,directInboxUrl} from '@/lib/cartable-url';
import {useEffect,useState} from 'react';
import {Bell} from 'lucide-react';
import {actionableCartableRows,cartableRows} from '@/lib/cartable-view';

type ProfileScope={id:string;buyerId?:string;missionId?:string};
type Work={id:string;title:string;section?:string;target?:string};
type TaskSummary={
 accountId:string;profileReview?:ProfileScope|null;positionWork:unknown[];memberId:string;
 tasks:unknown[];
};
type InboxSummary={accountId:string;me:string;threads:{kind:string;recipientType:string;isRecipient:boolean;unread:boolean}[]};

export function TaskNotifier({workspace='',accountId,profile,onOpen}:{workspace?:string;accountId:string;profile?:ProfileScope;onOpen:(section:string,target?:string)=>void}){
 const profileId=profile?.id||'',buyerId=profile?.buyerId||'',missionId=profile?.missionId||'';
 const [work,setWork]=useState<Work[]>([]),[messages,setMessages]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let generation=0,schedulerRunning=false;
  async function read<T>(path:string,scope=workspace):Promise<{data:T;isolated:boolean}>{
   const response=await fetch(cartableUrl(path,scope),{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('Cartable unavailable');
   return {data:await response.json() as T,isolated:response.headers.get('X-Training-Workspace')==='isolated'};
  }
  function refresh(){
   if(document.hidden)return;
   const current=++generation;
   const active=()=>!controller.signal.aborted&&current===generation;
   void read<TaskSummary>('/api/tasks').then(({data,isolated})=>{
    if(!active())return;
    const scope=data.profileReview;
    const sample=isolated&&profileId==='sales-representative'&&!buyerId;
    const scopeMatches=(scope?.id||'')===profileId&&(sample||(scope?.buyerId||'')===buyerId)&&(scope?.missionId||'')===missionId;
    if(data.accountId!==accountId||!scopeMatches){setWork([]);return;}
    setWork(actionableCartableRows(cartableRows(data)).map(row=>{
     const section=row.kind==='position'?row.source.section:row.source.data.sourceSection;
     const target=row.kind==='position'?row.source.target:row.source.data.sourceId;
     const direct=target&&(section==='sales'&&['sales-view:calls:','sales-view:custody:','sales-view:profiles:'].some(prefix=>target.startsWith(prefix))||section==='sales-bank'&&target.startsWith('sales-bank-gap:'));
     return {id:row.id,title:row.title,...(direct?{section,target}:{})};
    }));
   }).catch(()=>{});
   void read<InboxSummary>(directInboxUrl('/api/inbox'),'').then(({data})=>{
    if(!active())return;
    const scopeMatches=profileId?data.me==='@profile:'+profileId:!/^@(profile|role):/.test(data.me);
    setMessages(data.accountId===accountId&&scopeMatches?data.threads.filter(thread=>thread.kind==='message'&&thread.recipientType==='person'&&thread.isRecipient&&thread.unread).length:0);
   }).catch(()=>{});
  }
  const wake=()=>void refresh();
  const checkSchedule=()=>{
   wake();
   if(profileId||document.hidden||schedulerRunning)return;
   schedulerRunning=true;
   void fetch('/api/tasks/tick',{method:'POST',signal:controller.signal}).then(async response=>{
    if(!response.ok)return;
    const result=await response.json() as {skipped?:boolean};
    if(!result.skipped&&!controller.signal.aborted)window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   }).catch(()=>{}).finally(()=>{schedulerRunning=false});
  };
  checkSchedule();
  const timer=setInterval(checkSchedule,60000);
  window.addEventListener('nafasyar-tasks-changed',wake);
  document.addEventListener('visibilitychange',wake);
  return()=>{
   controller.abort();
   clearInterval(timer);
   window.removeEventListener('nafasyar-tasks-changed',wake);
   document.removeEventListener('visibilitychange',wake);
  };
 },[accountId,profileId,buyerId,missionId,workspace]);
 if(!work.length&&!messages)return null;
 const first=work[0];
 return <div className="task-nudge">
  {first&&<button data-pair-open="task-notifier:5c21c71928c4" type="button" className="link" onClick={()=>onOpen(first.section||'tasks',first.target||first.id)}
   title={first.title} aria-label={'باز کردن کار فرایندی: '+first.title}>
   <Bell size={18}/><span className="task-question">{first.title}</span>
   <span>{work.length.toLocaleString('fa-IR')} کار فرایندی باز</span>
  </button>}
  {messages>0&&<button data-pair-open="task-notifier:0aa31c121e09" type="button" className="link" onClick={()=>onOpen('tasks','inbox')} aria-label="باز کردن پیام‌های مستقیم">
   {!first&&<Bell size={18}/>}<span>{messages.toLocaleString('fa-IR')} پیام مستقیم خوانده‌نشده</span>
  </button>}
 </div>;
}
