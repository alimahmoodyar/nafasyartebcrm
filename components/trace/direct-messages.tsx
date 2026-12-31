'use client';
import {cartableUrl,directInboxUrl} from '@/lib/cartable-url';
import {useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {Check,CheckCheck,Paperclip,Search,ArrowRight,FileText,MessageCircle,Reply,X} from 'lucide-react';
import {VoiceMessageRecorder} from './voice-message-recorder';
import {formatDate} from '@/lib/persian-date';
import {directAttachmentLimit,validDirectFilename,inboxQuotableMessage,inboxQuotableThread,inboxReplyExcerpt,type InboxReplyQuote} from '@/lib/inbox-contract';
import {ConversationAttachments} from './conversation-attachments';
import {DirectInboxRequestError,directInboxRequest,followDirectMailbox} from '@/lib/direct-inbox-request';
import {chatServerClock,orderedChatTimeline} from '@/lib/direct-chat-timeline';
import './direct-message-reply.css';

type Contact={id:string;name:string;active:boolean;positions?:string[];avatarUrl?:string|null};
type Thread={contentVersion?:string;id:string;title:string;kind:string;recipientType:string;sender:string;senderName:string;recipientId:string;recipientName:string;isSender:boolean;state:string;updated:string;revision:number;peerReadRevision?:number;unread:boolean;unreadCount?:number;lastMessage?:string;link?:unknown};
type Message={messageRevision?:number;editedAt?:string;id:string;author:string;authorName?:string;created:string;body:string;mode:string;sentRevision?:number;replyTo?:InboxReplyQuote};
type SendPayload={id:string;body:string;expectedMailbox:string;replyToMessageId?:string} & (
 {mode:'reply';threadId:string;revision:number}|{mode:'create';recipientId:string;recipientType:'person';kind:'message';priority:'normal';title:string});
type Outgoing={payload:SendPayload;recipient:string;created:string;serverCreated?:string;quote:InboxReplyQuote|null;status:'sending'|'sent'|'failed'|'queued';attempt?:number;next?:number;error?:string};
type Conversation={accountId?:string;me:string;thread:Thread;messages:Message[];nextOffset:number|null;peerReadRevision:number;files:{id:string;filename:string;purpose?:string;audioMime?:string;byteSize?:number;durationMs?:number}[]};
type IncomingThread={id:string;peer:string;revision:number;unread:number};
type Mailbox={accountId?:string;liveCursor?:number;serverNowUtc?:string;me:string;threads:Thread[];limited:boolean;directAccountName?:string};
const clock=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'});
const direct=(t:Thread)=>t.kind==='message'&&t.recipientType==='person';
const peer=(t:Thread)=>t.isSender?t.recipientId:t.sender;
const open=(t:Thread)=>!['closed','cancelled','completed'].includes(t.state);
const searchKey=(value:string)=>value.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d]/g,'').toLocaleLowerCase('fa').trim();
const receiptLabels={
 sending:'در انتظار تأیید سرور',
 sent:'ثبت‌شده در سرور',
 read:'خوانده‌شده توسط گیرنده'
};
function MessageReceipt({state}:{state:keyof typeof receiptLabels}){
 const Icon=state==='sending'?Check:CheckCheck;
 return <span className="direct-message-receipt" data-state={state} role="img" aria-label={receiptLabels[state]} title={receiptLabels[state]}>
  <Icon size={18} strokeWidth={2.2} aria-hidden="true"/>
 </span>;
}
function ReplyExcerpt({quote}:{quote:InboxReplyQuote}){
 return <blockquote className="direct-reply-quote" aria-label="پیام اصلی">
  <strong dir="auto">{quote.authorName||'پیام اصلی'}</strong>
  <span dir="auto">{quote.excerpt}</span>
 </blockquote>;
}
function ContactIdentity({contact,onPhoto,unread=0,status}:{contact:Contact;status?:React.ReactNode;onPhoto:(contact:Contact)=>void;unread?:number}){
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[contact.avatarUrl]);
 const title=contact.positions?.join('، ');
 return <span className="direct-chat-identity">
  {contact.avatarUrl&&!failed?<button type="button" className="chat-avatar-trigger" aria-label={'نمایش عکس پروفایل '+contact.name} onClick={()=>onPhoto(contact)}><img src={contact.avatarUrl} alt="" loading="lazy" onError={()=>setFailed(true)}/></button>:<span className="direct-chat-avatar" aria-hidden="true">{Array.from(contact.name.trim())[0]||'؟'}</span>}
  <span><strong><span dir="auto">{contact.name}</span>{unread>0&&<span className="direct-chat-unread" aria-hidden="true">{unread.toLocaleString('fa-IR')}</span>}</strong>{title&&<small>{title}</small>}{status}</span>
 </span>;
}
type RefreshRef=React.Ref<()=>Promise<void>>;
type OnRead=(threadId:string,revision:number)=>void;
export function DirectMessages({refreshRef,workspace='',visible=true,onVisiblePeer,onRead,incomingVersion=0,incomingThreads=[],accountId}:{refreshRef?:RefreshRef;accountId?:string;incomingThreads?:IncomingThread[];workspace?:string;visible?:boolean;onVisiblePeer?:(peer:string)=>void;onRead?:OnRead;incomingVersion?:number}={}){
 const [history,setHistory]=useState(false),[available,setAvailable]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();
  setHistory(false);setAvailable(false);
  fetch(cartableUrl(directInboxUrl('/api/inbox?view=availability','history'),workspace),{cache:'no-store',signal:abort.signal})
   .then(response=>response.ok?response.json() as Promise<{available?:boolean}>:null)
   .then(result=>{if(!abort.signal.aborted)setAvailable(result?.available===true);}).catch(()=>{});
  return()=>abort.abort();
 },[workspace]);
 return <>{available&&<div className="tools"><button type="button" className="btn" onClick={()=>setHistory(value=>!value)}>{history?'بازگشت به پیام‌های مستقیم':'سوابق پیام‌های صندوق نقش'}</button></div>}
 <DirectInbox refreshRef={refreshRef} key={JSON.stringify([workspace,history])} workspace={workspace} history={history} panelVisible={visible} onVisiblePeer={onVisiblePeer} onRead={history?undefined:onRead} incomingVersion={incomingVersion} incomingThreads={incomingThreads} accountId={accountId}/></>;
}
type ChatPhoto={src:string;title:string};
function PhotoViewer({photo,onClose}:{photo:ChatPhoto;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal()},[]);
 return <dialog ref={ref} className="chat-profile-photo" aria-label={photo.title} onClose={onClose} onClick={event=>{if(event.target===event.currentTarget)ref.current?.close()}}>
  <header><strong>{photo.title}</strong><button type="button" className="btn chat-icon" aria-label="بستن عکس" onClick={()=>ref.current?.close()}><X/></button></header>
  <img src={photo.src} alt={photo.title}/>
 </dialog>;
}
function DirectInbox({refreshRef,workspace,history,panelVisible,onVisiblePeer,onRead,incomingVersion,incomingThreads,accountId}:{refreshRef?:RefreshRef;accountId?:string;incomingThreads:IncomingThread[];workspace:string;history:boolean;panelVisible:boolean;onVisiblePeer?:(peer:string)=>void;onRead?:OnRead;incomingVersion:number}){
 const [photo,setPhoto]=useState<ChatPhoto|null>(null);
 function showProfilePhoto(contact:Contact){
  if(contact.avatarUrl)setPhoto({src:contact.avatarUrl,title:'عکس پروفایل '+contact.name});
 }
 const route=(path:string)=>history?cartableUrl(directInboxUrl(path,'history'),workspace):directInboxUrl(path);
 const request=<T,>(url:string,options?:RequestInit,attempts?:number,timeout?:number)=>directInboxRequest<T>(route(url),options,attempts,timeout);

 const post=(body:object)=>request<{threadId:string}>('/api/inbox',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});


 const serverNow=useRef<ReturnType<typeof chatServerClock>>(undefined);
 const [box,setBox]=useState<Mailbox|null>(null),[directory,setDirectory]=useState<Contact[]>([]),[contactId,setContactId]=useState(''),[query,setQuery]=useState(''),[body,setBody]=useState(''),[details,setDetails]=useState<Conversation[]>([]),[limit,setLimit]=useState(2),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [fullDirectory,setFullDirectory]=useState(false),[moreContacts,setMoreContacts]=useState(false),[contactLimit,setContactLimit]=useState(24);
 const [listError,setListError]=useState(''),[peopleError,setPeopleError]=useState(''),[threadError,setThreadError]=useState('');
 const [deleting,setDeleting]=useState<string|null>(null);
 const [edit,setEdit]=useState<{id:string;threadId:string;revision:number;text:string}|null>(null);
 const inputText=edit?edit.text:body;
 const [retryVersion,setRetryVersion]=useState(0);
 const [detailRetry,setDetailRetry]=useState(0);
 const [voiceActive,setVoiceActive]=useState(false),[messageQuery,setMessageQuery]=useState(''),[showSearch,setShowSearch]=useState(false);
 const [outgoing,setOutgoing]=useState<Outgoing[]>([]);
 const [archiveOpen,setArchiveOpen]=useState(false);
 const [draggingFiles,setDraggingFiles]=useState(false),[pendingFiles,setPendingFiles]=useState<File[]>([]);
 const [sendingFiles,setSendingFiles]=useState(false);
 const fileDragDepth=useRef(0);
 const [replyTo,setReplyTo]=useState<InboxReplyQuote|null>(null);
 const voiceChange=useCallback((active:boolean)=>setVoiceActive(active),[]);
 const uploadOperation=useRef<{file:File;recipient:string;mailbox:string;replyToMessageId?:string;id:string;query:Record<string,string>}|null>(null);
 const composer=useRef<HTMLTextAreaElement>(null),list=useRef<HTMLDivElement>(null),contactRef=useRef(''),operation=useRef(false),refreshVersion=useRef(0);
 const recent=useRef(new Map<string,Conversation>());
 const detailCache=useRef<Conversation[]>([]);
 const [connection,connect]=useState<'online'|'offline'|'connecting'>('connecting');
 const lastCursor=useRef<number|undefined>(undefined);
 const refreshPending=useRef<{version:number;result:Promise<void>;after?:Promise<void>;controller:AbortController}|null>(null);
 const listFailures=useRef(0),hasMailbox=useRef(false),recoverDetails=useRef(false),liveHealthy=useRef(false);
 const seenIncomingVersion=useRef(incomingVersion);
 detailCache.current=details;
 const conversations=(box?.threads||[]).filter(direct);
 const contacts=new Map(directory.map(contact=>[contact.id,contact]));
 for(const thread of conversations){
  const id=peer(thread);
  if(!contacts.has(id))contacts.set(id,{id,name:thread.isSender?thread.recipientName:thread.senderName,active:false});
 }
 const contact=contacts.get(contactId);
 const grouped=new Map<string,Thread[]>();
 for(const thread of conversations){
  const id=peer(thread),group=grouped.get(id);
  if(group)group.push(thread);else grouped.set(id,[thread]);
 }
 const threads=grouped.get(contactId)||[], visible=threads.slice(0,limit);
 const visibleById=new Map(visible.map(t=>[t.id,t]));
 // The badge and mailbox are independent snapshots. A badge can start a
 // scoped recent-page read, but cannot supply content or a read receipt.
 const hints=new Map(history?[]:incomingThreads.filter(t=>t.peer===contactId).map(t=>[t.id,t.revision]));
 // A selected contact may be sending their first message. Resolve a single
 // new id through the same authenticated endpoint before adding it to the UI.
 type ReadTarget=Pick<Thread,'id'|'revision'|'contentVersion'>;
 const first=!visible.length&&contactId&&hints.size===1?[...hints.keys()][0]:undefined;
 const requested:ReadTarget[]=first?[{id:first,revision:0}]:visible;
 const targetRevision=(t:ReadTarget)=>Math.max(t.revision,hints.get(t.id)??0);
 const signature=JSON.stringify(requested.map(t=>[t.id,t.revision,targetRevision(t),t.contentVersion]));
 const activeReads=useRef(new Map<string,{request:Promise<Conversation>;controller:AbortController}>());
 const legacyMailbox=visible.some(t=>t.peerReadRevision===undefined)?box:null;
 const terms=searchKey(query).split(/\s+/).filter(Boolean);
 const ordered=[...contacts.values()].filter(contact=>{
  const label=searchKey([contact.name,...(contact.positions||[])].join(' '));
  return terms.every(term=>label.includes(term));
 }).sort((a,b)=>(grouped.get(b.id)?.[0]?.updated||'').localeCompare(grouped.get(a.id)?.[0]?.updated||'')||a.name.localeCompare(b.name,'fa'));
 // Multiple notifications during one list read need at most one trailing read.
 function refreshAfterChange(cursor?:number){
  const caughtUp=()=>cursor!==undefined&&lastCursor.current!==undefined&&lastCursor.current>=cursor;
  if(caughtUp())return Promise.resolve();
  const pending=refreshPending.current;
  if(!pending)return refresh();
  return pending.after??=pending.result.catch(()=>{}).then(()=>{
   if(!caughtUp()&&!pending.controller.signal.aborted&&pending.version===refreshVersion.current)return refresh();
  });
 }
 async function refresh(force=false){
  if(!force&&refreshPending.current?.version===refreshVersion.current)return refreshPending.current.result;
  const version=++refreshVersion.current;
  refreshPending.current?.controller.abort();
  const controller=new AbortController();
  const result=(async()=>{
   try{
   const result=await request<Mailbox>(history?'/api/inbox':'/api/inbox?sync=1',{signal:controller.signal,priority:'high'});
   if(typeof result?.me!=='string'||!Array.isArray(result.threads))throw new DirectInboxRequestError('فهرست گفتگوها از سرور کامل دریافت نشد.',undefined,true);
   if(accountId&&result.accountId&&accountId!==result.accountId)throw new DirectInboxRequestError('حساب فعال تغییر کرده است.',409);
   if(version===refreshVersion.current){
    lastCursor.current=result.liveCursor;
    connect(navigator.onLine===false?'offline':'online');
    serverNow.current=chatServerClock(result.serverNowUtc);
    hasMailbox.current=true;listFailures.current=0;setBox(result);setListError('');
    if(recoverDetails.current&&!activeReads.current.size){recoverDetails.current=false;setDetailRetry(value=>value+1);}
   }
   }catch(e){
    if(version===refreshVersion.current){
     listFailures.current++;
     if(listFailures.current===1)console.warn('Messenger list unavailable',{status:e instanceof DirectInboxRequestError?e.status:undefined});
     if(navigator.onLine===false||listFailures.current>=2)connect('offline');
    }
    if(version===refreshVersion.current&&(!hasMailbox.current||listFailures.current>=2||!(e instanceof DirectInboxRequestError&&e.retryable)))
     setListError((e as Error).message);
    throw e;
   }finally{if(refreshPending.current?.version===version)refreshPending.current=null;}
  })();
  refreshPending.current={version,result,controller};
  return result;
 }
 useEffect(()=>{
  onVisiblePeer?.(panelVisible&&!history?contactId:'');
  return ()=>onVisiblePeer?.('');
 },[panelVisible,history,contactId,onVisiblePeer]);
 const [directoryRefresh,reloadDirectory]=useState(0);
 const rereadLatest=useRef('');
 useImperativeHandle(refreshRef,()=>async()=>{
  if(!panelVisible)return;
  if(navigator.onLine===false){connect('offline');return}
  const selected=contactRef.current;
  reloadDirectory(v=>v+1);
  try{
   await refresh(true);
   if(selected&&selected===contactRef.current){
    rereadLatest.current=selected;
    setDetailRetry(v=>v+1);
   }
  }catch(e){
   if(!(e instanceof DOMException&&e.name==='AbortError'))setListError((e as Error).message);
  }
 });
 const directoryCache=useRef({key:'',at:0});
 useEffect(()=>{
  let active=true;
  if(!panelVisible)return;
  const failed=(e:Error)=>{if(active)setPeopleError(e.message)};
  const controller=new AbortController();
  let directoryPending=false;
  const cacheKey=JSON.stringify([retryVersion,fullDirectory,directoryRefresh]);
  const refreshContacts=async(force=false)=>{
   if(history||directoryPending||(!force&&directoryCache.current.key===cacheKey&&Date.now()-directoryCache.current.at<60000))return;
   directoryPending=true;
   try{
    const result=await request<{me:string;people:Contact[];hasMore?:boolean}>('/api/inbox?view=directory'+(fullDirectory?'':'&page=first'),{signal:controller.signal});
    if(active){setDirectory(result.people.filter(c=>c.id!==result.me).map(c=>({...c,active:true})));setMoreContacts(!!result.hasMore);setPeopleError('');directoryCache.current={key:cacheKey,at:Date.now()};}
   }catch(e){if(active)failed(e as Error)}finally{directoryPending=false}
  };
  const photoChanged=()=>{void refreshContacts(true)};
  const wake=()=>{if(!operation.current&&!document.hidden&&navigator.onLine!==false){void refreshContacts();}};
  wake();
  window.addEventListener('focus',wake);
  window.addEventListener('online',wake);
  window.addEventListener('nafasyar-profile-photo-changed',photoChanged);
  document.addEventListener('visibilitychange',wake);
  const timer=setInterval(wake,15000);
  return()=>{active=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);window.removeEventListener('nafasyar-profile-photo-changed',photoChanged);document.removeEventListener('visibilitychange',wake)};
 },[retryVersion,fullDirectory,history,panelVisible,directoryRefresh]);
 useEffect(()=>{
  if(!panelVisible)return;
  let lastWake=-Infinity;
  const sync=()=>{if(!document.hidden&&navigator.onLine!==false)void refresh().catch(()=>{})};
  const suspend=()=>{
   refreshVersion.current++;
   refreshPending.current?.controller.abort();refreshPending.current=null;
   liveHealthy.current=false;
   if(activeReads.current.size){
    recoverDetails.current=true;
    for(const read of activeReads.current.values())read.controller.abort();
    activeReads.current.clear();
   }
   if(navigator.onLine===false)connect('offline');
   lastWake=-Infinity;
  };
  const wake=()=>{
   if(document.hidden||navigator.onLine===false){suspend();return}
   if(performance.now()-lastWake<500)return;
   lastWake=performance.now();sync();
  };
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)wake()};
  wake();
  window.addEventListener('focus',wake);
  window.addEventListener('online',wake);
  window.addEventListener('offline',suspend);
  window.addEventListener('pageshow',restore);
  document.addEventListener('visibilitychange',wake);
  const safety=setInterval(()=>{if(!operation.current)sync()},30000);
  let tick=0;
  const fallback=setInterval(()=>{
   if(!operation.current&&!history&&(!liveHealthy.current||recoverDetails.current)&&++tick%2**Math.min(listFailures.current,3)===0)wake();
  },4000);
  return()=>{refreshVersion.current++;refreshPending.current?.controller.abort();clearInterval(safety);clearInterval(fallback);window.removeEventListener('offline',suspend);window.removeEventListener('pageshow',restore);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)};
 },[retryVersion,panelVisible,history]);
 useEffect(()=>{
  if(seenIncomingVersion.current===incomingVersion)return;
  seenIncomingVersion.current=incomingVersion;
  if(!panelVisible||history)return;
  void refreshAfterChange().catch(()=>{});
 },[incomingVersion,panelVisible,history]);
 useEffect(()=>{
  if(!panelVisible||history||!box?.me)return;
  liveHealthy.current=Number.isSafeInteger(box.liveCursor);
  return followDirectMailbox(box.me,box.liveCursor,false,async cursor=>{
   // Fetch the existing badge in parallel with the list, not after it.
   window.dispatchEvent(new CustomEvent('hamnafas-messenger-changed',{detail:{source:'mailbox'}}));
   await refreshAfterChange(cursor);
  },healthy=>{
   liveHealthy.current=healthy;
   // The list sync determines reachability. A transport change or a
   // heartbeat cannot invalidate a good snapshot or mask a failed read.
   if(navigator.onLine===false)connect('offline');
  });
 },[history,box?.me,panelVisible,retryVersion]);
 useEffect(()=>{
  let active=true;
  if(!panelVisible)return;
  const me=box?.me;
  if(!requested.length||!me){
   for(const read of activeReads.current.values())read.controller.abort();
   activeReads.current.clear();
   setDetails([]);setLoading(false);return;
  }
  const key=(id:string)=>JSON.stringify([me,id]);
  const current=new Map(detailCache.current.filter(d=>d.me===me).map(d=>[d.thread.id,d]));
  const cached=(t:ReadTarget)=>current.get(t.id)||recent.current.get(key(t.id));
  const manual=!!contactId&&rereadLatest.current===contactId;
  rereadLatest.current='';
  const pending=requested.filter(t=>{
   const saved=cached(t)?.thread;
   return (manual&&t===requested[0])||legacyMailbox||!saved||saved.revision<targetRevision(t)||(saved.revision===t.revision&&saved.contentVersion!==t.contentVersion);
  });
  const known=visible.flatMap(t=>cached(t)||[]);
  setDetails(known);setLoading(pending.length>0);setThreadError('');
  const reads=activeReads.current;
  const readKey=(t:ReadTarget)=>JSON.stringify([me,contactId,t.id,targetRevision(t),t.contentVersion,detailRetry,retryVersion]);
  const keep=new Set(pending.map(readKey));
  for(const [id,read] of reads)if(!keep.has(id)){reads.delete(id);read.controller.abort()}
  if(!pending.length)return;
  const inFlight:AbortController[]=[];
  void Promise.allSettled(pending.map(async t=>{
   // Reuse a badge-triggered read when the list catches up during the same request.
   const id=readKey(t);
   let read=reads.get(id);
   if(!read){
    const controller=new AbortController();
    const page=request<Conversation>('/api/inbox?thread='+encodeURIComponent(t.id)+'&page=recent',{signal:controller.signal,priority:'high'});
    read={controller,request:page};reads.set(id,read);
   }
   inFlight.push(read.controller);
   let next:Conversation;
   try{next=await read.request}catch(e){if(read.controller.signal.aborted)return;throw e}finally{if(reads.get(id)===read)reads.delete(id)}
   if(!active||read.controller.signal.aborted||next.me!==me||next.thread.id!==t.id||peer(next.thread)!==contactId||
      (accountId&&next.accountId&&next.accountId!==accountId))return;
   if(first===t.id&&direct(next.thread)){
    setBox(prev=>!prev||prev.me!==me||prev.threads.some(x=>x.id===t.id)?prev:{
     ...prev,threads:[{...next.thread,peerReadRevision:next.peerReadRevision},...prev.threads]
    });
   }
   recent.current.delete(key(t.id));
   recent.current.set(key(t.id),next);
   if(recent.current.size>32)recent.current.delete(recent.current.keys().next().value!);
   setDetails(previous=>{
    const old=previous.find(d=>d.me===me&&d.thread.id===t.id);
    let value=next;
    if(old&&old.thread.contentVersion===next.thread.contentVersion&&old.messages.length>20){
     const merged=new Map([...old.messages,...next.messages].map(m=>[m.id,m]));
     value={...next,files:[...new Map([...old.files,...next.files].map(f=>[f.id,f])).values()],messages:[...merged.values()],nextOffset:old.nextOffset===null?null:old.nextOffset+Math.max(0,next.thread.revision-old.thread.revision)};
    }
    return [...previous.filter(d=>d.thread.id!==t.id),value];
   });
   const received=new Set(next.messages.map(m=>m.id));
   for(const row of outgoing)if(received.has('inbox-msg:'+row.payload.id))forget(row.payload.id);
   setOutgoing(previous=>previous.filter(row=>!received.has('inbox-msg:'+row.payload.id)));
  })).then(results=>{
   if(!active)return;
   const failure=results.find(r=>r.status==='rejected');
   if(!failure&&inFlight.some(c=>c.signal.aborted))return;
   recoverDetails.current=failure?.status==='rejected'&&!!failure.reason.retryable;
   if(failure?.status==='rejected')setThreadError(failure.reason.message);
   setLoading(false);
  });
  return()=>{active=false};
 },[contactId,signature,box?.me,legacyMailbox,retryVersion,detailRetry,panelVisible]);
 useEffect(()=>{
  const reads=activeReads.current;
  return ()=>{for(const read of reads.values())read.controller.abort();reads.clear()};
 },[panelVisible,contactId,box?.me]);
 // A receipt belongs to a message rendered in the visible conversation.
 // Filtering messages, switching contacts or hiding the tab must not mark it seen.
 const pendingReads=useRef(new Set<string>());
 useEffect(()=>{
  if(!panelVisible||archiveOpen||!list.current||!contactId||!box?.me)return;
  const root=list.current;
  const unread=new Map(details.filter(d=>d.me===box.me&&peer(d.thread)===contactId&&(visibleById.get(d.thread.id)?.unread??d.thread.unread))
   .map(d=>[d.thread.id,d]));
  if(!unread.size)return;
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting||document.hidden||contactRef.current!==contactId)continue;
    const element=entry.target as HTMLElement;
    const d=unread.get(element.dataset.readThread||'');
    if(!d)continue;
    const key=JSON.stringify([d.me,d.thread.id,d.thread.revision]);
    if(pendingReads.current.has(key))continue;
    pendingReads.current.add(key);
    observer.unobserve(element);
    void post({id:crypto.randomUUID(),mode:'read',threadId:d.thread.id,revision:d.thread.revision,expectedMailbox:d.me})
     .then(()=>{
      onRead?.(d.thread.id,d.thread.revision);
      window.dispatchEvent(new Event(history?'nafasyar-tasks-changed':'hamnafas-messenger-changed'));
      return refreshAfterChange();
     })
     .catch(()=>{}).finally(()=>pendingReads.current.delete(key));
   }
  },{root});
  root.querySelectorAll<HTMLElement>('[data-read-thread]').forEach(element=>observer.observe(element));
  return()=>observer.disconnect();
 },[details,contactId,box,messageQuery,archiveOpen,panelVisible,onRead,history]);
 function select(id:string){
  if(contactRef.current===id)return;
  setEdit(null);setDeleting(null);recoverDetails.current=false;
  if(id&&!history&&!contacts.get(id)?.active)setFullDirectory(true);
  contactRef.current=id;setThreadError('');setArchiveOpen(false);
  fileDragDepth.current=0;setDraggingFiles(false);setPendingFiles([]);
  setMessageQuery('');setShowSearch(false);setVoiceActive(false);setContactId(id);setBody('');setReplyTo(null);setDetails([]);setLimit(2);setError('');
 }
 const timeline=orderedChatTimeline<Message,Conversation>(
  details.filter(d=>d.me===box?.me&&visibleById.has(d.thread.id)),d=>inboxQuotableThread(d.thread));
 const latestIncoming=new Map(details.map(d=>[d.thread.id,d.messages.findLast(m=>m.author!==d.me&&m.mode!=='deleted')?.id]));
 const shownTimeline=messageQuery.trim()?timeline.filter(({m,d})=>searchKey(m.body+' '+(d.files.find(f=>m.id==='inbox-upload:'+f.id)?.filename||'')).includes(searchKey(messageQuery))):timeline;
 const localRows=outgoing.filter(row=>row.payload.expectedMailbox===box?.me&&row.recipient===contactId&&
  !timeline.some(({m})=>m.id==='inbox-msg:'+row.payload.id)&&searchKey(row.payload.body).includes(searchKey(messageQuery)));
 const lastMessage=localRows.at(-1)?.payload.id||timeline.at(-1)?.m.id;
 const historyLoaded=timeline.length>0;
 useEffect(()=>{const input=composer.current;if(input){input.style.height='auto';input.style.height=Math.min(140,input.scrollHeight)+'px';}},[inputText,contactId]);
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[contactId,lastMessage,historyLoaded]);
 const target=threads.find(t=>open(t)&&!t.link);
 const editingRow=edit?timeline.find(({m})=>m.id===edit.id):undefined;
 const editRead=!!editingRow&&Math.max(editingRow.d.peerReadRevision,visibleById.get(editingRow.d.thread.id)?.peerReadRevision??0)>=(editingRow.m.sentRevision??Infinity);
 const editStale=!!edit&&(!editingRow||editingRow.m.messageRevision!==edit.revision);
 const canSubmit=!busy&&!voiceActive&&!!inputText.trim()&&!editRead&&!editStale;
 const canAttach=!edit&&!!contact?.active&&!!box&&!history&&!busy&&!voiceActive&&!sendingFiles;
 function queueFiles(files:File[]){
  if(!canAttach||!files.length)return;
  const valid=files.filter(file=>validDirectFilename(file.name)&&file.size>0&&file.size<=directAttachmentLimit);
  setError(valid.length===files.length?'':'فایل‌های اجرایی، خالی، با نام نامعتبر یا بزرگ‌تر از ۳۲ مگابایت به فهرست اضافه نشدند.');
  if(valid.length)setPendingFiles(current=>[...current,...valid]);
 }
 const pasteButton=useRef<HTMLButtonElement>(null),hold=useRef<ReturnType<typeof setTimeout>|null>(null);
 const pasteEnabled=canAttach&&panelVisible&&!archiveOpen&&!photo;
 const pasteVersion=useRef(0);
 useEffect(()=>{
  if(!pasteEnabled)return;
  // A native auto popover closes on the synthesized click at the end of a long press.
  const button=pasteButton.current;
  const dismiss=(e:PointerEvent|KeyboardEvent)=>{
   if(e instanceof KeyboardEvent?e.key==='Escape':e.target!==button)button?.hidePopover?.();
  };
  document.addEventListener('pointerdown',dismiss,true);
  document.addEventListener('keydown',dismiss,true);
  return ()=>{
   document.removeEventListener('pointerdown',dismiss,true);
   document.removeEventListener('keydown',dismiss,true);
  };
 },[pasteEnabled]);
 function cancelHold(){
  if(hold.current!==null)clearTimeout(hold.current);
  hold.current=null;
 }
 useEffect(()=>()=>{
  cancelHold();
  pasteVersion.current++;
  pasteButton.current?.hidePopover?.();
 },[contactId,box?.me,pasteEnabled,workspace]);
 function showPaste(x:number,y:number){
  const button=pasteButton.current;
  if(!pasteEnabled||!button?.showPopover||!button.isConnected)return;
  button.style.left=Math.max(8,Math.min(innerWidth-144,x-68))+'px';
  button.style.top=Math.max(8,Math.min(innerHeight-60,y-64))+'px';
  if(!button.matches(':popover-open'))button.showPopover();
 }
 async function pasteFromMenu(){
  pasteButton.current?.hidePopover?.();
  const version=++pasteVersion.current;
  const current=()=>version===pasteVersion.current&&contactRef.current===contactId;
  try{
   const items=await navigator.clipboard.read();
   const files:File[]=[];
   let text='';
   for(const item of items){
    const type=item.types.find(t=>t==='image/png'||t==='image/jpeg')||item.types.find(t=>!t.startsWith('text/'));
    if(type){
     const blob=await item.getType(type);
     const ext=type==='image/jpeg'?'jpg':type.split('/')[1]?.replace(/[^a-z0-9]/gi,'').slice(0,12)||'bin';
     files.push(blob instanceof File&&blob.name?blob:new File([blob],'clipboard-'+(files.length+1)+'.'+ext,{type}));
    }else if(item.types.includes('text/plain'))text+=await (await item.getType('text/plain')).text();
   }
   if(!current())return;
   if(files.length){queueFiles(files);return}
   const input=composer.current;
   if(!input||!text)throw Error();
   const start=input.selectionStart,end=input.selectionEnd;
   if(input.value.length+text.length-(end-start)>input.maxLength){setError('متن از حد مجاز پیام طولانی‌تر است.');return}
   input.focus();input.setRangeText(text,start,end,'end');setBody(input.value);setError('');
  }catch{
   if(!current())return;
   composer.current?.focus();
   setError('مرورگر محتوای حافظه را تحویل نداد. در کادر پیام از «چسباندن» یا برای فایل از گیره استفاده کنید.');
  }
 }
 function chooseReply(message:Message,thread:Thread){
  const authorName=message.authorName||(message.author===thread.sender?thread.senderName:thread.recipientName);
  setReplyTo({messageId:message.id,authorName,excerpt:inboxReplyExcerpt(message.body)});
  composer.current?.focus();
 }
 async function act(run:()=>Promise<void>,waitForRefresh=true){
  if(operation.current)return;
  operation.current=true;setBusy(true);setError('');
  try{
   await run();
   const updated=refresh(true).catch(()=>{});
   if(waitForRefresh)await updated;
   window.dispatchEvent(new Event(history?'nafasyar-tasks-changed':'hamnafas-messenger-changed'));
   return true;
  }
  catch(e){setError((e as Error).message);void refresh().catch(()=>{});return false;}
  finally{operation.current=false;setBusy(false)}
 }
 function submitComposer(){
  if(!canSubmit)return;
  if(!edit){void send();return;}
  void act(async()=>{
   await post({mode:'edit_message',id:crypto.randomUUID(),threadId:edit.threadId,messageId:edit.id,messageRevision:edit.revision,body:edit.text.trim(),expectedMailbox:box!.me});
   setEdit(null);
  });
 }
 function payloadFor(text:string,quote:InboxReplyQuote|null):SendPayload{
  const common={id:crypto.randomUUID(),body:text,expectedMailbox:box!.me,replyToMessageId:quote?.messageId};
  return target?{...common,mode:'reply',threadId:target.id,revision:target.revision}:
   {...common,mode:'create',recipientId:contact!.id,recipientType:'person',kind:'message',priority:'normal',title:contact!.name};
 }
 const scope=!history&&box?.me?'hn:outbox:1:'+JSON.stringify([box.accountId||box.me,box.me])+':':'';
 const currentScope=useRef(scope);
 useEffect(()=>{currentScope.current=scope;return ()=>{currentScope.current=''}},[scope]);
 const [wakeQueue,wakeNow]=useState(0);
 function persist(row:Outgoing){
  try{localStorage.setItem(scope+row.payload.id,JSON.stringify(row));return true}
  catch{return false}
 }
 function forget(id:string){
  try{localStorage.removeItem(scope+id)}catch{}
 }
 useEffect(()=>{
  if(!scope){setOutgoing([]);return}
  const restored:Outgoing[]=[];
  try{
   for(const key of Object.keys(localStorage)){
    if(!key.startsWith(scope))continue;
    try{
     const r=JSON.parse(localStorage.getItem(key)||'null') as Outgoing;
     if(!r||key!==scope+r.payload.id||r.payload.expectedMailbox!==box?.me||
       !['create','reply'].includes(r.payload.mode)||typeof r.payload.body!=='string'||
       !Number.isFinite(Date.parse(r.created)))continue;
     if(Date.now()-Date.parse(r.created)>86400000){
      restored.push({...r,status:'failed',error:'بیش از یک روز گذشته است. برای ارسال دوباره تصمیم بگیرید.'});continue
     }
     restored.push({...r,status:r.status==='failed'?'failed':'queued',error:r.error||'در صف ارسال'});
    }catch{}
   }
  }catch{}
  setOutgoing(restored.sort((a,b)=>a.created.localeCompare(b.created)));
  function online(){
   setOutgoing(rows=>rows.map(r=>r.status==='queued'?{...r,next:0}:r));
   wakeNow(n=>n+1);
  }
  window.addEventListener('online',online);
  return ()=>window.removeEventListener('online',online);
 },[scope]);
 useEffect(()=>{
  if(!scope||busy||!panelVisible||navigator.onLine===false)return;
  const row=outgoing.find(r=>r.status==='queued'&&r.payload.expectedMailbox===box?.me);
  if(!row)return;
  const timer=setTimeout(()=>{
   if(!operation.current)void send(row,true);
   else wakeNow(n=>n+1);
  },Math.max(operation.current?500:0,(row.next||0)-Date.now()));
  return ()=>clearTimeout(timer);
 },[scope,outgoing,busy,panelVisible,wakeQueue]);
 async function send(previous?:Outgoing,automatic=false){
  if(operation.current||!box||!scope||(!previous&&!contact?.active))return;
  const text=previous?.payload.body||body.trim();
  if(!text)return;
  const quote=previous?previous.quote:replyTo;
  const payload=previous?{...previous.payload}:payloadFor(text,quote);
  const recipient=previous?.recipient||contact!.id;
  if(automatic){
   try{
    if(!localStorage.getItem(scope+payload.id)){
     setOutgoing(rows=>rows.filter(r=>r.payload.id!==payload.id));
     void refresh().catch(()=>{});return;
    }
   }catch{}
  }
  // Keep the device timestamp only for the existing local outbox expiry and retry order.
  const row:Outgoing={payload,recipient,serverCreated:previous?.serverCreated??serverNow.current?.(),created:previous?.created||new Date().toISOString(),quote,status:'sending',attempt:automatic?previous?.attempt||0:0};
  const durable=persist(row);
  if(!durable&&navigator.onLine===false){
   setError('ذخیرهٔ پیام در این مرورگر ممکن نشد. متن را تا اتصال مجدد نگه دارید.');return;
  }
  operation.current=true;setBusy(true);setError('');
  setOutgoing(rows=>previous?rows.map(r=>r.payload.id===payload.id?row:r):[...rows,row]);
  if(!previous){setBody('');setReplyTo(null);}
  try{
   if(navigator.onLine===false)throw new DirectInboxRequestError('در انتظار اتصال',undefined,true);
   const sendOnce=async()=>{
    const result=await request<{threadId:string}>('/api/inbox',{method:'POST',priority:'high',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},1);
    if(!result?.threadId)throw new DirectInboxRequestError('تأیید ارسال نرسید.',undefined,true);
    return result;
   };
   const check=async()=>{
    const query=new URLSearchParams({view:'receipt',mailbox:payload.expectedMailbox,operation:payload.id});
    const result=await request<{saved:boolean;threadId:string}>('/api/inbox?'+query,{priority:'high'},1,5000);
    if(typeof result?.saved!=='boolean'||(result.saved&&!result.threadId))throw new DirectInboxRequestError('استعلام ناموفق بود.',undefined,true);
    return result.saved?result:null;
   };
   let result:{threadId:string}|null=previous?await check():null;
   if(!result){
    if(currentScope.current!==scope)return;
    try{result=await sendOnce()}
    catch(e){
     if(!(e instanceof DirectInboxRequestError))throw e;
     if(payload.mode==='reply'&&e.revision!==undefined){
      payload.revision=e.revision;
      if(durable&&!persist(row))throw e;
      result=await sendOnce();
     }else if(e.retryable&&e.status!==429&&navigator.onLine){
      result=await check();
      if(!result)throw e;
     }else throw e;
    }
   }
   forget(payload.id);
   if(currentScope.current!==scope)return;
   const sentPayload=payload;
   const {threadId}=result;
   setOutgoing(rows=>rows.map(item=>item.payload.id===payload.id?{...item,status:'sent'}:item));
   if(contactRef.current!==recipient||contact?.id!==recipient){void refresh(true).catch(()=>{});return}
   // Advance the local revision after acknowledgement, so the next send can start immediately.
   setBox(current=>{
    if(current?.me!==payload.expectedMailbox)return current;
    const existing=current.threads.find(t=>t.id===threadId);
    const revision=sentPayload.mode==='reply'?sentPayload.revision+1:1;
    if(existing&&existing.revision>=revision)return current;
    const thread:Thread=existing||(target?.id===threadId?target:null)||{id:threadId,title:contact.name,kind:'message',recipientType:'person',
     sender:box.me,senderName:box.directAccountName||'',recipientId:contact.id,recipientName:contact.name,isSender:true,state:'open',updated:row.serverCreated??'',revision,peerReadRevision:0,unread:false};
    return {...current,threads:[{...thread,revision,updated:serverNow.current?.()??row.serverCreated??thread.updated,lastMessage:text.slice(0,160),unread:false},...current.threads.filter(t=>t.id!==threadId)]};
   });
   void refresh(true).catch(()=>{});
   window.dispatchEvent(new Event('hamnafas-messenger-changed'));
  }catch(e){
   if(currentScope.current!==scope)return;
   const failure=e as DirectInboxRequestError;
   const attempt=(row.attempt||0)+(navigator.onLine?1:0);
   const retry=durable&&failure.retryable&&attempt<6;
   const delay=Math.max(failure.status===429?15000:0,Math.min(60000,1500*2**attempt));
   const pending:Outgoing={...row,attempt,status:retry?'queued':'failed',next:Date.now()+delay,
    error:retry?'در صف ارسال · در انتظار تأیید':failure.message};
   if(!persist(pending)){pending.status='failed';pending.error='تأیید نرسید و ذخیرهٔ محلی ممکن نشد. پیش از بستن صفحه دوباره بررسی کنید.'}
   setOutgoing(rows=>rows.map(item=>item.payload.id===payload.id?pending:item));
  }finally{operation.current=false;setBusy(false)}
 }
 async function attach(file:File,durationMs?:number,batchThread?:string,clearReply=true){
  if(durationMs===undefined&&file.size>directAttachmentLimit){
   const message='حداکثر حجم هر پیوست ۳۲ مگابایت است.';
   setError(message);
   throw Error(message);
  }
  if(!contact?.active||!box)throw Error('مخاطب فعال انتخاب کنید.');
  const recipient=contact.id,mailbox=box.me,replyToMessageId=replyTo?.messageId;
  const destination=batchThread||target?.id;
  if(uploadOperation.current?.file!==file||uploadOperation.current.recipient!==recipient||uploadOperation.current.mailbox!==mailbox||uploadOperation.current.replyToMessageId!==replyToMessageId)
   uploadOperation.current={file,recipient,mailbox,replyToMessageId,id:crypto.randomUUID(),query:destination?{thread:destination}:{recipientId:recipient}};
  const operation=uploadOperation.current,voice=durationMs!==undefined,form=new FormData();form.set('file',file);if(voice)form.set('durationMs',String(durationMs));
  const q=new URLSearchParams({...operation.query,requestId:operation.id,...(replyToMessageId?{replyToMessageId}:{}),...(voice?{purpose:'voice',confirmed:'true'}:{})});
  let threadId='',failure='';
  const saved=await act(async()=>{
   const url='/api/inbox/files?'+q,options={method:'POST',headers:{'x-inbox-mailbox':mailbox},body:form};
   const upload=()=>request<{threadId:string}>(url,options,1,120000);
   try{
    let result;
    try{result=await upload();}
    catch(error){
     const status=(error as {status?:number}).status;
     if(!voice||status!==undefined&&![502,503,504].includes(status))throw error;
     result=await upload();
    }
    threadId=result.threadId;
   }catch(error){failure=(error as Error).message;throw error;}
   if(clearReply&&contactRef.current===recipient)setReplyTo(null);
  },false);
  if(!saved)throw Error(failure||'ارسال انجام نشد. فایل را می‌توانید دوباره ارسال کنید.');
  if(uploadOperation.current===operation)uploadOperation.current=null;
  return threadId;
 }
 async function sendPendingFiles(){
  if(!canAttach)return;
  setSendingFiles(true);
  const recipient=contactRef.current;
  let threadId:string|undefined;
  try{
   for(const file of pendingFiles){
    if(contactRef.current!==recipient)return;
    threadId=await attach(file,undefined,threadId,false);
    setPendingFiles(files=>files.filter(item=>item!==file));
   }
   if(contactRef.current===recipient)setReplyTo(null);
  }catch{
   // The upload action reports the error and keeps the remaining files available.
  }finally{setSendingFiles(false);}
 }
 async function older(){
  const selected=contactId;
  await act(async()=>{
   const pages=await Promise.all(details.filter(d=>d.nextOffset!==null).map(d=>request<Conversation>('/api/inbox?thread='+encodeURIComponent(d.thread.id)+'&page=recent&offset='+d.nextOffset)));
   if(contactRef.current!==selected)return;
   setDetails(previous=>previous.map(d=>{
    const page=pages.find(p=>p.thread.id===d.thread.id);
    if(!page||page.thread.contentVersion!==d.thread.contentVersion)return d;
    return {...d,files:[...new Map([...page.files,...d.files].map(f=>[f.id,f])).values()],messages:[...new Map([...page.messages,...d.messages].map(m=>[m.id,m])).values()],nextOffset:page.nextOffset};
   }));
   if(threads.length>limit)setLimit(limit+8);
  });
 }
 const status=!history&&<span role="status" className={'direct-connection '+connection}>
  {connection==='online'?'متصل':connection==='offline'?'ارتباط قطع است':'در حال اتصال…'}
 </span>;
 return <div dir="rtl" className={'direct-messenger'+(contact?' has-thread':'')}>
  {photo&&<PhotoViewer photo={photo} onClose={()=>setPhoto(null)}/>}
  <div className="direct-chat-brand"><img src="/brand/nafasyar-icon.svg" alt=""/><strong>نفس‌یار</strong><span>{history?'سوابق صندوق نقش':'پیام‌های مستقیم'}</span>{!contact&&status}</div>
  {box?.directAccountName&&<p className="notice">پیام‌های مستقیم با حساب «{box.directAccountName}» خوانده و ارسال می‌شوند.</p>}
  {(error||threadError||listError||peopleError)&&<p className="notice error" role="alert">{error||threadError||listError||peopleError} <button type="button" className="btn" onClick={()=>{setError('');setRetryVersion(v=>v+1)}}>تلاش دوباره</button></p>}
  <div className={'inbox-layout direct-chat'+(contact?' has-thread':'')}>
   <aside className="inbox-list"><h3>گفت‌وگوها</h3><label className="field">جست‌وجوی نام یا نقش<input placeholder="جست‌وجوی همکار…" type="search" value={query} onChange={event=>{setQuery(event.target.value);setContactLimit(24);if(event.target.value.trim())setFullDirectory(true)}}/></label>
    {ordered.slice(0,contactLimit).map(c=>{
     const items=grouped.get(c.id)||[];
     const unread=items.reduce((count,t)=>count+(t.unread?(t.unreadCount??1):0),0);
     return <div key={c.id} className={'inbox-thread '+(c.id===contactId?'selected ':'')+(unread?'unread':'')}>
      <button data-pair-open="direct-messages:397ee31dba32" data-pair-item={JSON.stringify([c.id])} type="button" className="chat-thread-hit" aria-label={unread?c.name+'، '+unread.toLocaleString('fa-IR')+' پیام خوانده‌نشده':c.name} aria-pressed={c.id===contactId} onClick={()=>select(c.id)}></button>
      <ContactIdentity contact={c} onPhoto={showProfilePhoto} unread={unread}/>
      {items[0]?.lastMessage&&<span className="direct-chat-preview">{items[0].lastMessage}</span>}
      {items[0]?.updated&&<small>{formatDate(items[0].updated)} · {clock.format(new Date(items[0].updated))}</small>}
     </div>;
    })}
    {(ordered.length>contactLimit||moreContacts)&&<button type="button" className="btn" onClick={()=>{setFullDirectory(true);setContactLimit(n=>n+24)}}>مخاطب‌های بیشتر</button>}
    {!ordered.length&&<p>{box?'مخاطبی پیدا نشد.':'در حال دریافت مخاطب‌ها…'}</p>}
    {box?.limited&&<small>فهرست شامل ۳۰۰ گفت‌وگوی اخیر است.</small>}
   </aside>
   <section className="inbox-conversation" aria-label="گفت‌وگوی مستقیم"
    tabIndex={-1}
    onPaste={event=>{
     if(!panelVisible||!canAttach||archiveOpen||photo||event.defaultPrevented)return;
     const target=event.target;
     if(target instanceof HTMLElement&&target!==composer.current&&target.closest('input,textarea,[contenteditable=true]'))return;
     pasteButton.current?.hidePopover?.();
     const data=event.clipboardData;
     // A file may appear in both collections. Read the second only as a fallback.
     const files=Array.from(data.files);
     if(!files.length)for(const item of Array.from(data.items)){
      const file=item.kind==='file'?item.getAsFile():null;
      if(file)files.push(file);
     }
     if(!files.length)return;
     event.preventDefault();
     queueFiles(files);
    }}
    onDragEnter={event=>{
     if(!event.dataTransfer.types.includes('Files'))return;
     event.preventDefault();
     fileDragDepth.current++;
     if(canAttach)setDraggingFiles(true);
    }}
    onDragOver={event=>{
     if(!event.dataTransfer.types.includes('Files'))return;
     event.preventDefault();
     event.dataTransfer.dropEffect=canAttach?'copy':'none';
    }}
    onDragLeave={()=>{
     fileDragDepth.current=Math.max(0,fileDragDepth.current-1);
     if(!fileDragDepth.current)setDraggingFiles(false);
    }}
    onDrop={event=>{
     if(!event.dataTransfer.types.includes('Files'))return;
     event.preventDefault();
     fileDragDepth.current=0;setDraggingFiles(false);
     queueFiles(Array.from(event.dataTransfer.files));
    }}>
    {draggingFiles&&canAttach&&<div className="direct-chat-drop" role="status">فایل‌ها را اینجا رها کنید</div>}
    {!contact?<div className="empty direct-chat-empty"><MessageCircle size={52}/><h3>گفت‌وگو با همکاران</h3><p>برای شروع، یک مخاطب انتخاب کنید.</p></div>:<>
     <header><button data-pair-open="direct-messages:47b176ac5e26" type="button" className="btn inbox-back" aria-label="بازگشت به مخاطب‌ها" onClick={()=>select('')}><ArrowRight size={22}/></button><h3><ContactIdentity contact={contact} onPhoto={showProfilePhoto} status={status}/></h3><button type="button" className="btn chat-icon" title="پیوست‌های گفت‌وگو" aria-label="پیوست‌های گفت‌وگو" disabled={voiceActive||!box?.me} onClick={()=>setArchiveOpen(true)}><FileText size={20}/></button><button type="button" className="btn chat-icon direct-chat-search-toggle" aria-label="جست‌وجو در پیام‌ها" aria-expanded={showSearch} onClick={()=>{setShowSearch(!showSearch);setMessageQuery('')}}><Search size={20}/></button></header>{archiveOpen&&box?.me&&<ConversationAttachments key={box.me+':'+contact.id} name={contact.name} archiveUrl={route('/api/inbox/files?peer='+encodeURIComponent(contact.id)+'&mailbox='+encodeURIComponent(box.me))} fileBase={route('/api/inbox/files')} onClose={()=>setArchiveOpen(false)}/>}
     {showSearch&&<label className="direct-message-search">جست‌وجو در پیام‌های بارگذاری‌شده<input type="search" value={messageQuery} placeholder="متن پیام یا نام فایل…" onChange={e=>setMessageQuery(e.target.value)}/></label>}
     {pasteEnabled&&<button type="button" ref={pasteButton} popover="manual" onClick={()=>void pasteFromMenu()}
      style={{position:'fixed',inset:'auto',margin:0,width:136,height:48,borderRadius:12,border:'1px solid #d5dfe9',background:'white',color:'#105f4c',fontWeight:700,fontFamily:'inherit',boxShadow:'0 4px 18px #17314b30',cursor:'pointer'}}>چسباندن</button>}
     <div className="inbox-messages" ref={list}
      onContextMenu={e=>{
       if(e.target!==e.currentTarget||!pasteEnabled||!pasteButton.current?.showPopover)return;
       e.preventDefault();cancelHold();showPaste(e.clientX,e.clientY);
      }}
      onTouchStart={e=>{
       cancelHold();
       if(e.target!==e.currentTarget||!pasteEnabled||e.touches.length!==1)return;
       const {clientX,clientY}=e.touches[0];
       hold.current=setTimeout(()=>showPaste(clientX,clientY),550);
      }}
      onTouchMove={cancelHold} onTouchEnd={cancelHold} onTouchCancel={cancelHold} onScroll={()=>{cancelHold();pasteButton.current?.hidePopover?.()}}>
      {(threads.length>limit||details.some(d=>d.nextOffset!==null))&&<button type="button" className="btn" disabled={busy||loading} onClick={()=>void older()}>پیام‌های قدیمی‌تر</button>}
      {loading&&!timeline.length&&!localRows.length&&<p role="status">در حال دریافت پیام‌ها…</p>}
      {!loading&&!!box&&!threadError&&!listError&&(!threads.length||details.length>0)&&!timeline.length&&!localRows.length&&<p className="empty">هنوز پیامی در این گفت‌وگو نیست.</p>}
      {shownTimeline.map(({m,d},i)=>{
       const own=m.author===d.me,day=formatDate(m.created),read=Math.max(d.peerReadRevision,visibleById.get(d.thread.id)?.peerReadRevision??0)>=(m.sentRevision??d.thread.revision);
       const file=m.mode==='attachment'?d.files.find(f=>m.id==='inbox-upload:'+f.id):null;
       const fileUrl=file?route('/api/inbox/files?thread='+encodeURIComponent(d.thread.id)+'&id='+encodeURIComponent(file.id)):'';
       const canReply=!history&&contact.active&&inboxQuotableThread(d.thread)&&inboxQuotableMessage(m.mode);
       return <div data-pair-row={JSON.stringify(m.id)} key={m.id} className={'direct-chat-row'+(own?' own':'')}>
        {(!i||formatDate(shownTimeline[i-1].m.created)!==day)&&<time className="direct-chat-day">{day}</time>}
        <article data-read-thread={m.id===latestIncoming.get(d.thread.id)?d.thread.id:undefined} className={'inbox-message'+(own?' own':'')}>
         {deleting===m.id&&!read&&<form onSubmit={event=>{event.preventDefault();void act(async()=>{
          await post({mode:'delete_message',id:crypto.randomUUID(),threadId:d.thread.id,messageId:m.id,messageRevision:m.messageRevision,expectedMailbox:d.me});setDeleting(null);
         })}}>
          <p>این پیام برای هر دو نفر حذف شود؟</p>
          <button type="submit" disabled={busy}>تأیید حذف</button>
          <button type="button" disabled={busy} onClick={()=>setDeleting(null)}>انصراف</button>
         </form>}
         {m.replyTo&&<ReplyExcerpt quote={m.replyTo}/>}
         {file?<div className="direct-chat-file">{(file.purpose==='voice'||file.audioMime)?<>
          {file.purpose!=='voice'&&<strong dir="auto">{file.filename}</strong>}
          <audio controls preload="none" src={fileUrl+'&view=play'} aria-label={file.purpose==='voice'?'پیام صوتی':file.filename}/>
          <a href={fileUrl}>{file.purpose==='voice'?'دریافت پیام صوتی':'دانلود موسیقی'}</a>
         </>: /\.(png|jpe?g)$/i.test(file.filename)?<>
          <button type="button" className="direct-chat-photo" onClick={()=>setPhoto({src:fileUrl+'&view=image',title:file.filename})} aria-label={'نمایش اندازهٔ اصلی '+file.filename}>
           <img src={fileUrl+'&view=image'} loading="lazy" decoding="async" alt={file.filename}/>
          </button>
          <a href={fileUrl} download={file.filename} aria-label={'دانلود '+file.filename}>دانلود عکس</a>
         </>:<a href={fileUrl}><FileText size={28}/><span>{file.filename}{file.byteSize&&<small>{Math.ceil(file.byteSize/1024).toLocaleString('fa-IR')} کیلوبایت</small>}</span></a>}</div>:<p>{m.body}</p>}
         <div className="direct-reply-message-meta">
          <small><time dateTime={m.created}>{clock.format(new Date(m.created))}</time>{own&&<MessageReceipt state={read?'read':'sent'}/>}</small>
          {m.editedAt&&m.mode!=='deleted'&&<small>ویرایش‌شده</small>}
          {own&&!history&&!read&&m.sentRevision&&m.messageRevision&&inboxQuotableThread(d.thread)&&['create','reply','attachment'].includes(m.mode)&&deleting!==m.id&&!edit&&<>
           {m.mode!=='attachment'&&contact.active&&<button type="button" disabled={busy||voiceActive||sendingFiles||loading} onClick={()=>{setDeleting(null);setError('');setEdit({id:m.id,threadId:d.thread.id,revision:m.messageRevision!,text:m.body});composer.current?.focus();}}>ویرایش</button>}
           <button type="button" disabled={busy} onClick={()=>setDeleting(m.id)}>حذف</button>
          </>}
          {canReply&&!edit&&<button type="button" className="direct-reply-button" aria-label="پاسخ به این پیام" title="پاسخ به این پیام" disabled={busy||voiceActive} onClick={()=>chooseReply(m,d.thread)}><Reply size={16} aria-hidden="true"/></button>}
         </div>
        </article>
       </div>;
      })}
      {localRows.map(row=><div key={row.payload.id} className="direct-chat-row own"><article className="inbox-message own">
       {row.quote&&<ReplyExcerpt quote={row.quote}/>}<p>{row.payload.body}</p>
       <small>{row.serverCreated&&Number.isFinite(Date.parse(row.serverCreated))&&<time dateTime={row.serverCreated}>{clock.format(new Date(row.serverCreated))}</time>}{row.status==='failed'||row.status==='queued'?<span role="status"> · {row.error||'ارسال تأیید نشد.'}</span>:<MessageReceipt state={row.status}/>}</small>
       {(row.status==='queued'||row.status==='failed')&&<button type="button" className="btn" disabled={busy} onClick={()=>{forget(row.payload.id);setOutgoing(rows=>rows.filter(r=>r!==row))}}>حذف از صف</button>}
       {row.status==='failed'&&<button type="button" className="btn" disabled={busy||voiceActive} onClick={()=>void send(row)}>ارسال دوباره</button>}
      </article></div>)}
     </div>
     {showSearch&&!shownTimeline.length&&!localRows.length&&<p className="direct-search-empty">در پیام‌های بارگذاری‌شده نتیجه‌ای پیدا نشد.</p>}
     {contact.active&&<div className={'direct-chat-composer'+(voiceActive?' voice-active':'')}>
      {!edit&&!!pendingFiles.length&&<div className="direct-chat-draft-panel">
       <ul className="direct-chat-drafts" aria-label="فایل‌های آمادهٔ ارسال">{pendingFiles.map((file,index)=><li key={index}><bdi>{file.name}</bdi>
        <button type="button" className="btn" disabled={sendingFiles} onClick={()=>setPendingFiles(files=>files.filter(item=>item!==file))} aria-label={'برداشتن '+file.name}><X size={16}/></button>
       </li>)}</ul>
       <button type="button" className="btn primary" disabled={!canAttach} onClick={()=>void sendPendingFiles()}>{sendingFiles?'در حال ارسال فایل‌ها…':'ارسال فایل‌ها ('+pendingFiles.length.toLocaleString('fa-IR')+')'}</button>
      </div>}
      {!edit&&replyTo&&<div className="direct-reply-draft" role="group" aria-label="پیش‌نمایش پاسخ">
       <ReplyExcerpt quote={replyTo}/>
       <button type="button" className="direct-reply-button" aria-label="لغو پاسخ به پیام" title="لغو پاسخ به پیام" disabled={busy||voiceActive} onClick={()=>{setReplyTo(null);composer.current?.focus();}}><X size={18} aria-hidden="true"/></button>
      </div>}
      {edit&&<div className="direct-reply-draft"><small>{editRead?'پیام خوانده شد و دیگر قابل ویرایش نیست.':editStale?'پیام تغییر کرده است. ویرایش را دوباره باز کنید.':'ویرایش پیام'}</small>
       <button type="button" className="direct-reply-button" aria-label="لغو ویرایش" disabled={busy} onClick={()=>{setEdit(null);composer.current?.focus();}}><X size={16}/></button></div>}
      <form className="inbox-compose direct-chat-compose" onSubmit={event=>{event.preventDefault();submitComposer()}}>
       <button type="submit" title="ارسال پیام" aria-label="ارسال پیام" className="btn direct-chat-send" disabled={!canSubmit}><img src="/brand/nafasyar-icon.svg" alt=""/></button>
       <div className="direct-chat-input"><textarea ref={composer} aria-label="متن پیام" rows={1} placeholder="پیام بنویسید یا فایل پیست کنید…" value={inputText} maxLength={12000} disabled={voiceActive} readOnly={!!edit&&busy} onChange={event=>edit?setEdit({...edit,text:event.target.value}):setBody(event.target.value)} onKeyDown={event=>{if(event.key!=='Enter'||event.shiftKey||event.nativeEvent.isComposing||event.keyCode===229)return;event.preventDefault();if(canSubmit)event.currentTarget.form?.requestSubmit();}}/>
        <label className="btn chat-icon" title="انتخاب فایل‌ها، هرکدام تا ۳۲ مگابایت"><Paperclip size={22} aria-hidden="true"/><span className="sr-only">پیوست</span><input className="sr-only" type="file" multiple aria-label="پیوست" disabled={!canAttach} onChange={event=>{queueFiles(Array.from(event.currentTarget.files||[]));event.currentTarget.value=''}}/></label>
       </div>
      </form>
      <VoiceMessageRecorder visible={panelVisible} key={box?.me+':'+contact.id} disabled={!!edit||busy||sendingFiles} onSend={async(file,duration)=>{await attach(file,duration)}} onActiveChange={voiceChange}/>
      {!voiceActive&&<small className="direct-chat-compose-help">Enter برای ارسال · Shift + Enter برای خط جدید</small>}
     </div>}

    </>}
   </section>
  </div>
 </div>;
}
