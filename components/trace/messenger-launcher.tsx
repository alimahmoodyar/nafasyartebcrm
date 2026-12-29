'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {RefreshCw,X} from 'lucide-react';
import {directInboxUrl} from '@/lib/cartable-url';
import {directInboxRequest,followDirectMailbox} from '@/lib/direct-inbox-request';
import {DirectMessages} from './direct-messages';
import {MessengerDeviceNotifications,syncMessengerBadge} from './messenger-device-notifications';

type UnreadThread={id:string;peer:string;revision:number;unread:number};

export function MessengerLauncher({workspace,accountId}:{workspace:string;accountId:string}){
 const [panelState,setPanelState]=useState<'idle'|'open'|'minimized'>('idle');
 const open=panelState==='open';
 const [position,setPosition]=useState<{accountId:string;me:string;cursor:number}|null>(null);
 const badgeHealthy=useRef(false);
 const syncBadge=useRef<(()=>Promise<boolean>)|null>(null);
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
  let lastSnapshot=0,stopped=false;
  let pending:Promise<boolean>|undefined,queued:Promise<boolean>|undefined;
  function refresh(event?:Event):Promise<boolean>{
   if(stopped||navigator.onLine===false||event?.type==='visibilitychange'&&document.hidden)return Promise.resolve(false);
   if(pending)return queued??=pending.then(()=>{
    queued=undefined;
    return refresh(event);
   });
   const fromMailbox=event instanceof CustomEvent&&event.detail?.source==='mailbox'||event?.type==='message';
   return pending=readBadge(fromMailbox).finally(()=>{pending=undefined});
  }
  async function readBadge(fromMailbox:boolean){
   const request=new AbortController();controller=request;
   try{
    const value=await directInboxRequest<{accountId:string;me?:string;liveCursor?:number;threads:UnreadThread[]}>(directInboxUrl('/api/inbox?view=unread-count&sync=1'),{signal:request.signal,priority:'high'},1,8000);
    if(request.signal.aborted)return false;
    if(value.accountId!==accountId){previous=null;setPosition(null);setUnreadThreads([]);setHasUnreadSnapshot(false);return false;}
    const threads=value.threads;
    if(!Array.isArray(threads))return false;
    lastSnapshot=Date.now();
    setPosition(value.me&&Number.isSafeInteger(value.liveCursor)?{accountId,me:value.me,cursor:value.liveCursor!}:null);
    setUnreadThreads(threads);
    setHasUnreadSnapshot(true);
    const heard=previous;
    previous=new Map(threads.map(t=>[t.id,t.revision]));
    const incoming=heard?threads.filter(t=>t.revision>(heard.get(t.id)??0)):[];
    if(incoming.length&&!fromMailbox)setIncomingVersion(version=>version+1);
    if(incoming.some(t=>document.hidden||t.peer!==visiblePeer.current)&&performance.now()-lastSound>=5000){
     lastSound=performance.now();
     audio??=new Audio('/audio/hamnafas-message-chime.wav');
     void audio.play().catch(()=>{});
    }
    return true;
   }catch{return false}
   finally{controller=undefined}
  }
  syncBadge.current=refresh;
  void refresh();
  const timer=setInterval(()=>{
   if(!document.hidden&&(!badgeHealthy.current||Date.now()-lastSnapshot>=60000))void refresh();
  },15000);
  const onPush=(event:MessageEvent)=>{
   if(event.data?.type!=='hamnafas-inbox-push'||event.data.accountId!==accountId)return;
   setIncomingVersion(version=>version+1);
   void refresh(event);
  };
  const cancel=()=>controller?.abort();
  const visibility=(event:Event)=>{if(document.hidden)cancel();else void refresh(event)};
  navigator.serviceWorker?.addEventListener('message',onPush);
  window.addEventListener('offline',cancel);
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('nafasyar-tasks-changed',refresh);
  window.addEventListener('hamnafas-messenger-changed',refresh);
  window.addEventListener('online',refresh);
  return ()=>{stopped=true;syncBadge.current=null;audio?.pause();controller?.abort();clearInterval(timer);navigator.serviceWorker?.removeEventListener('message',onPush);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('offline',cancel);window.removeEventListener('nafasyar-tasks-changed',refresh);window.removeEventListener('hamnafas-messenger-changed',refresh);window.removeEventListener('online',refresh);};
 },[accountId,workspace]);
 // While the dialog is open its list owns the live connection instead.
 useEffect(()=>{
  if(open||position?.accountId!==accountId)return;
  return followDirectMailbox(position.me,position.cursor,true,async()=>{
   if(!await syncBadge.current?.())throw Error('Badge read incomplete');
  },healthy=>{badgeHealthy.current=healthy});
 },[accountId,workspace,open,position?.me,position?.accountId]);
 const refreshRef=useRef<(()=>Promise<void>)|null>(null);
 const [refreshing,setRefreshing]=useState(false);
 async function reloadMessenger(){
  if(refreshing||!refreshRef.current)return;
  setRefreshing(true);
  try{await Promise.all([refreshRef.current(),syncBadge.current?.()])}
  finally{setRefreshing(false)}
 }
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
   <header>
    <div className="messenger-actions">
     <button type="button" autoFocus className="btn workspace-messenger-close" aria-label="بستن پیام‌رسان" title="بستن پیام‌رسان" onClick={()=>dialog.current?.close()}><X size={23} aria-hidden="true"/></button>
     <button type="button" className="btn workspace-messenger-refresh" aria-label="به‌روزرسانی پیام‌رسان" title="به‌روزرسانی پیام‌رسان" disabled={refreshing} aria-busy={refreshing} onClick={reloadMessenger}><RefreshCw size={19} aria-hidden="true"/><span>{refreshing?'در حال به‌روزرسانی…':'به‌روزرسانی'}</span></button>
    </div>
    <MessengerDeviceNotifications key={accountId} accountId={accountId} onEnabled={()=>void syncMessengerBadge(unread)}/>
   </header>
   <div className="workspace-messenger-content"><DirectMessages refreshRef={refreshRef} workspace={workspace} visible={open} onVisiblePeer={rememberPeer} onRead={markThreadRead} incomingVersion={incomingVersion} incomingThreads={unreadThreads} accountId={accountId}/></div>
  </dialog>}
 </>;
}
