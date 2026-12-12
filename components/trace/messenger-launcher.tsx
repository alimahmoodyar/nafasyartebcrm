'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Minus} from 'lucide-react';
import {directInboxUrl} from '@/lib/cartable-url';
import {directInboxRequest} from '@/lib/direct-inbox-request';
import {DirectMessages} from './direct-messages';
import {MessengerDeviceNotifications,syncMessengerBadge} from './messenger-device-notifications';

type UnreadThread={id:string;peer:string;revision:number;unread:number};

export function MessengerLauncher({workspace,accountId}:{workspace:string;accountId:string}){
 const [panelState,setPanelState]=useState<'idle'|'open'|'minimized'>('idle');
 const open=panelState==='open';
 const visiblePeer=useRef('');
 const rememberPeer=useCallback((peer:string)=>{visiblePeer.current=peer},[]);
 const [unreadThreads,setUnreadThreads]=useState<UnreadThread[]>([]);
 const [incomingVersion,setIncomingVersion]=useState(0);
 const [hasUnreadSnapshot,setHasUnreadSnapshot]=useState(false);
 const unread=unreadThreads.reduce((count,thread)=>count+thread.unread,0);
 const markThreadRead=useCallback((threadId:string,revision:number)=>{
  setUnreadThreads(threads=>threads.filter(t=>t.id!==threadId||t.revision>revision));
 },[]);
 useEffect(()=>{if(hasUnreadSnapshot)void syncMessengerBadge(unread);},[unread,hasUnreadSnapshot]);
 useEffect(()=>{
  const url=new URL(window.location.href);
  if(url.searchParams.get('messenger')==='1'){
   setPanelState('open');
   url.searchParams.delete('messenger');
   window.history.replaceState(window.history.state,'',url);
  }
 },[]);
 useEffect(()=>{
  let previous:Map<string,number>|null=null;
  let audio:HTMLAudioElement|undefined;
  let lastSound=-Infinity;
  let controller:AbortController|undefined;
  let queued=false;
  async function refresh(){
   if(controller){queued=true;return;}
   const request=new AbortController();controller=request;
   try{
    const value=await directInboxRequest<{accountId:string;threads:UnreadThread[]}>(directInboxUrl('/api/inbox?view=unread-count'),{signal:request.signal},1,8000);
    if(request.signal.aborted)return;
    if(value.accountId!==accountId){previous=null;setUnreadThreads([]);setHasUnreadSnapshot(false);return;}
    const threads=value.threads;
    if(!Array.isArray(threads))return;
    setUnreadThreads(threads);
    setHasUnreadSnapshot(true);
    const heard=previous;
    previous=new Map(threads.map(t=>[t.id,t.revision]));
    const incoming=heard?threads.filter(t=>t.revision>(heard.get(t.id)??0)):[];
    if(incoming.length)setIncomingVersion(version=>version+1);
    if(incoming.some(t=>document.hidden||t.peer!==visiblePeer.current)&&performance.now()-lastSound>=5000){
     lastSound=performance.now();
     audio??=new Audio('/audio/hamnafas-message-chime.wav');
     void audio.play().catch(()=>{});
    }
   }catch{/* Retry when the inbox changes or the page becomes visible. */}
   finally{
    controller=undefined;
    if(queued&&!request.signal.aborted){queued=false;void refresh();}
   }
  }
  void refresh();
  const timer=setInterval(refresh,15000);
  const onPush=(event:MessageEvent)=>{
   if(event.data?.type!=='hamnafas-inbox-push'||event.data.accountId!==accountId)return;
   setIncomingVersion(version=>version+1);
   void refresh();
  };
  navigator.serviceWorker?.addEventListener('message',onPush);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('nafasyar-tasks-changed',refresh);
  window.addEventListener('hamnafas-messenger-changed',refresh);
  window.addEventListener('online',refresh);
  return ()=>{queued=false;audio?.pause();controller?.abort();clearInterval(timer);navigator.serviceWorker?.removeEventListener('message',onPush);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('nafasyar-tasks-changed',refresh);window.removeEventListener('hamnafas-messenger-changed',refresh);window.removeEventListener('online',refresh);};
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
  <button type="button" className="workspace-messenger" ref={trigger} title="پیام‌رسان" aria-label={unread?'باز کردن پیام‌رسان، '+unread.toLocaleString('fa-IR')+' پیام خوانده‌نشده':'باز کردن پیام‌رسان'} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setPanelState('open')}>
   <span className="messenger-icon-wrap"><img src="/brand/hamnafas-messenger.svg" width="34" height="34" alt=""/>{unread>0&&<b className="messenger-count" aria-hidden="true">{unread.toLocaleString('fa-IR')}</b>}</span><span>پیام‌رسان</span>
  </button>
  {panelState!=='idle'&&<dialog ref={dialog} className="workspace-messenger-dialog" aria-label="پیام‌رسان هم‌نفس" onClick={event=>{
   if(event.target!==event.currentTarget)return;
   const r=event.currentTarget.getBoundingClientRect();
   if(event.clientX<r.left||event.clientX>=r.right||event.clientY<r.top||event.clientY>=r.bottom)event.currentTarget.close();
  }} onClose={()=>{if(!dialog.current?.open){setPanelState('minimized');trigger.current?.focus({preventScroll:true});}}}>
   <header><button type="button" autoFocus className="btn workspace-messenger-close" aria-label="کوچک‌سازی پیام‌رسان" title="کوچک‌سازی پیام‌رسان" onClick={()=>dialog.current?.close()}><Minus size={40} strokeWidth={2.2} aria-hidden="true"/></button>
    <MessengerDeviceNotifications key={accountId} accountId={accountId} onEnabled={()=>void syncMessengerBadge(unread)}/>
   </header>
   <div className="workspace-messenger-content"><DirectMessages workspace={workspace} visible={open} onVisiblePeer={rememberPeer} onRead={markThreadRead} incomingVersion={incomingVersion}/></div>
  </dialog>}
 </>;
}
