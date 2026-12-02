'use client';
import {useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {DirectMessages} from './direct-messages';

export function MessengerLauncher({workspace}:{workspace:string}){
 const [open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(!open)return;
  const panel=dialog.current!;
  panel.showModal();
  return ()=>{if(panel.open)panel.close();};
 },[open]);
 return <>
  <button type="button" className="workspace-messenger" ref={trigger} title="پیام‌رسان" aria-label="باز کردن پیام‌رسان" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
   <img src="/brand/hamnafas-messenger.svg" width="34" height="34" alt=""/><span>پیام‌رسان</span>
  </button>
  {open&&<dialog ref={dialog} className="workspace-messenger-dialog" aria-label="پیام‌رسان هم‌نفس" onClose={()=>{if(!dialog.current?.open){setOpen(false);trigger.current?.focus({preventScroll:true});}}}>
   <header><button type="button" autoFocus className="btn workspace-messenger-close" aria-label="بستن پیام‌رسان و بازگشت به کار" onClick={()=>dialog.current?.close()}><X size={40} strokeWidth={2.2} aria-hidden="true"/></button></header>
   <div className="workspace-messenger-content"><DirectMessages workspace={workspace}/></div>
  </dialog>}
 </>;
}
