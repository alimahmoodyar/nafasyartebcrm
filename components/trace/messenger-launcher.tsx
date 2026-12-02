'use client';
import {useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {directInboxUrl} from '@/lib/cartable-url';
import {DirectMessages} from './direct-messages';

export function MessengerLauncher({workspace,accountId}:{workspace:string;accountId:string}){
 const [open,setOpen]=useState(false);
 const [unread,setUnread]=useState(0);
 useEffect(()=>{
  let controller:AbortController|undefined;
  async function refresh(){
   if(document.hidden)return;
   controller?.abort();
   const request=new AbortController();controller=request;
   try{
    const response=await fetch(directInboxUrl('/api/inbox?view=unread-count'),{cache:'no-store',signal:request.signal});
    if(!response.ok)return;
    const value=await response.json() as {accountId:string;count:number};
    if(!request.signal.aborted)setUnread(value.accountId===accountId&&Number.isSafeInteger(value.count)?value.count:0);
   }catch{/* Retry when the inbox changes or the page becomes visible. */}
  }
  void refresh();
  const timer=setInterval(refresh,30000);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('nafasyar-tasks-changed',refresh);
  return ()=>{controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('nafasyar-tasks-changed',refresh);};
 },[accountId,workspace]);
 const trigger=useRef<HTMLButtonElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(!open)return;
  const panel=dialog.current!;
  panel.showModal();
  return ()=>{if(panel.open)panel.close();};
 },[open]);
 return <>
  <button type="button" className="workspace-messenger" ref={trigger} title="پیام‌رسان" aria-label={unread?'باز کردن پیام‌رسان، '+unread.toLocaleString('fa-IR')+' پیام خوانده‌نشده':'باز کردن پیام‌رسان'} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
   <span className="messenger-icon-wrap"><img src="/brand/hamnafas-messenger.svg" width="34" height="34" alt=""/>{unread>0&&<b className="messenger-count" aria-hidden="true">{unread.toLocaleString('fa-IR')}</b>}</span><span>پیام‌رسان</span>
  </button>
  {open&&<dialog ref={dialog} className="workspace-messenger-dialog" aria-label="پیام‌رسان هم‌نفس" onClose={()=>{if(!dialog.current?.open){setOpen(false);trigger.current?.focus({preventScroll:true});}}}>
   <header><button type="button" autoFocus className="btn workspace-messenger-close" aria-label="بستن پیام‌رسان و بازگشت به کار" onClick={()=>dialog.current?.close()}><X size={40} strokeWidth={2.2} aria-hidden="true"/></button></header>
   <div className="workspace-messenger-content"><DirectMessages workspace={workspace}/></div>
  </dialog>}
 </>;
}
