const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),{createRequire}=require('node:module');const root=path.resolve(__dirname,'..'),out=path.resolve(process.env.DIRECT_CHAT_QA_DIR||path.join(root,'../direct-chat-runtime-preview'));fs.mkdirSync(out,{recursive:true});
(async()=>{const entry=path.join(out,'fixture.tsx');fs.writeFileSync(entry,String.raw`
import React from 'react';import {createRoot} from 'react-dom/client';import {DirectMessages} from '${root.replaceAll('\\','/')}/components/trace/direct-messages.tsx';import {MessengerLauncher} from '${root.replaceAll('\\','/')}/components/trace/messenger-launcher.tsx';
const nativeFetch=window.fetch.bind(window),calls:any[]=[],now=new Date().toISOString();const thread:any={id:'fixture-thread',title:'گفت‌وگو',kind:'message',recipientType:'person',sender:'alice',senderName:'علی رضایی',recipientId:'bob',recipientName:'مریم احمدی',isSender:true,state:'open',updated:now,revision:1,unread:true,unreadCount:3,lastMessage:'فهرست تجهیزات را فرستادم.'};let messages:any[]=[{id:'m1',author:'bob',created:now,body:'سلام، فهرست تجهیزات سفارش را بررسی می‌کنی؟',mode:'reply'},{id:'m2',author:'alice',created:now,body:'سلام، حتماً. فایل را همین‌جا بفرست.',mode:'reply',sentRevision:1},{id:'initial-unread',author:'bob',created:now,body:'فهرست تجهیزات را فرستادم.',mode:'reply'}];
let failHistory=true,clockDelay=210*60000;
let peerReadRevision=1,liveCursor=0;
const watchers=new EventTarget(),badgeWatchers=new EventTarget();
function notifyPeer(){liveCursor++;watchers.dispatchEvent(new Event('change'))}
let releaseDetail:undefined|(()=>void),holdDetail=false;
let releaseSend:undefined|(()=>void),holdFirst=true,lostAcknowledgements=0;
let newThread:any=null,newMessages:any[]=[];
const uploadedPhotos:any[]=[];
let badgeThreads=[{id:'fixture-thread',peer:'bob',revision:3,unread:3}],chimes=0;
let holdBadge=false,releaseBadge:undefined|(()=>void);
const mediaPlay=HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play=function(){
 const playing=mediaPlay.call(this);
 if(this.src.endsWith('/audio/hamnafas-message-chime.wav'))playing.then(()=>{chimes++},()=>{});
 return playing;
};

const savedOperations=new Set<string>(),attempts:string[]=[];
window.fetch=async(input:any,options:any={})=>{const url=new URL(String(input),location.origin);if(!url.pathname.startsWith('/api/inbox'))return nativeFetch(input,options);calls.push({url:url.href,method:options.method||'GET'});let data:any;
 if(url.searchParams.get("view")==="unread-count"){
  if(holdBadge){holdBadge=false;await new Promise<void>(resolve=>{releaseBadge=resolve});}
  return Response.json({accountId:"alice",me:"alice",liveCursor,count:badgeThreads.reduce((sum,t)=>sum+t.unread,0),threads:badgeThreads});
 }
 if(url.pathname==='/api/inbox/files'&&url.searchParams.has('peer')){
  const base={thread:thread.id,authorName:'مریم احمدی',created:now};
  return Response.json({files:[{...base,id:'doc',filename:'stock.csv',byteSize:12},{...base,id:'img',filename:'booth.png',byteSize:68}],next:null});
 }
 if(url.pathname==='/api/inbox/files'&&url.searchParams.get('id')==='doc')return new Response('name,qty\nX,1');
 if(url.pathname==='/api/inbox/live'){
  if(Number(url.searchParams.get('cursor'))===liveCursor)await new Promise<void>(resolve=>{
   const source=url.searchParams.get('mode')==='badge'?badgeWatchers:watchers;
   const done=()=>{source.removeEventListener('change',done);options.signal.removeEventListener('abort',done);resolve()};
   source.addEventListener('change',done);options.signal.addEventListener('abort',done,{once:true});
  });
  return Response.json({cursor:liveCursor,scope:'mailbox'});
 }
 if(options.method==='POST'&&url.pathname.endsWith('/files')){
  const file=options.body.get('file'),bytes=new Uint8Array(await file.arrayBuffer());
  if(url.searchParams.get('purpose')==='voice'){
   (window as any).voiceBytes=Array.from(bytes);
   messages.push({id:'inbox-upload:voice',author:'alice',created:new Date().toISOString(),mode:'attachment',body:'پیام صوتی آزمایشی',sentRevision:thread.revision+1});
  }
  else{const id=file.name.endsWith('.png')?'img':file.name.endsWith('.mp3')?'song':'doc';uploadedPhotos.push({id,audioMime:id==='song'?'audio/mpeg':'',filename:file.name,byteSize:bytes.length});messages.push({id:'inbox-upload:'+id,author:'alice',created:new Date().toISOString(),mode:'attachment',body:'پیوست',sentRevision:thread.revision+1});}
  data={file:{id:'new-file'},threadId:thread.id};thread.revision++;
 }
 else if(options.method==='POST'){const b=JSON.parse(options.body);if(b.mode==='edit_message'){
  const m=messages.find(item=>item.id===b.messageId);
  if(!m||b.messageRevision!==(m.messageRevision||1))return Response.json({error:'stale revision'},{status:409});
  m.body=b.body;m.messageRevision=b.messageRevision+1;m.editedAt=now;thread.contentVersion=b.id;thread.lastMessage=b.body;
  return Response.json({threadId:thread.id});
 }if(b.mode==='reply'||b.mode==='create'){
 attempts.push(b.id);
 if(b.mode==='create'){
  newThread={...thread,id:b.id,recipientId:b.recipientId,recipientName:b.title,revision:1,lastMessage:b.body};
  newMessages=[{id:'inbox-msg:'+b.id,created:now,author:'alice',body:b.body,mode:'create',sentRevision:1}];
  return Response.json({threadId:b.id});
 }
 if(holdFirst){holdFirst=false;await new Promise<void>(resolve=>{releaseSend=resolve})}
 if(!savedOperations.has(b.id)){savedOperations.add(b.id);const original=messages.find(m=>m.id===b.replyToMessageId);if(original)(window as any).replyMessageId=original.id;messages.push({id:'inbox-msg:'+b.id,author:'alice',created:new Date(Date.parse(now)-clockDelay).toISOString(),body:b.body,mode:'reply',sentRevision:++thread.revision,...(original?{replyTo:{messageId:original.id,authorName:'مریم احمدی',excerpt:original.body}}:{})});}
 if(lostAcknowledgements>0){lostAcknowledgements--;throw Error('پاسخ سرور دریافت نشد');}
 }if(b.mode==='read'){
  thread.unread=false;
  badgeThreads=badgeThreads.filter(t=>t.id!==b.threadId||t.revision>b.revision);
  (window as any).lastSeen=b.revision;
 }data={threadId:thread.id};}
 else if(url.searchParams.get('view')==='receipt')data={saved:savedOperations.has(url.searchParams.get('operation')!),threadId:thread.id};
 else if(url.searchParams.get('view')==='directory')data={me:'alice',people:[{id:'alice',name:'علی رضایی'},{id:'bob',name:'مریم احمدی',avatarUrl:'/api/inbox/files?id=img',positions:['مسئول فروش محصولات خانگی']},{id:'charlie',name:'حسین محمدی',positions:['اموال‌دار']}]};
 else if(newThread&&url.searchParams.get('thread')===newThread.id)data={me:'alice',thread:newThread,messages:newMessages,nextOffset:null,peerReadRevision:0,files:[]};
 else if(url.searchParams.has('thread')){if(failHistory)return new Response('<!DOCTYPE html><title>Proxy error</title>',{status:502,headers:{'Content-Type':'text/html'}});if(holdDetail){holdDetail=false;await new Promise<void>(resolve=>{releaseDetail=resolve})}data={me:'alice',thread:{...thread},messages:messages.map(m=>({messageRevision:1,...m})),nextOffset:null,peerReadRevision,files:uploadedPhotos};}
 else data={me:'alice',liveCursor,serverNowUtc:new Date(Date.now()-clockDelay).toISOString(),threads:[{...thread,peerReadRevision},...(newThread?[{...newThread,peerReadRevision:0}]:[])],limited:false};return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});};
let mediaCalls=0;Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(options:any){if(options.audio?.channelCount?.ideal!==1||options.video!==false)throw Error('wrong media request');mediaCalls++;const context=new AudioContext(),oscillator=context.createOscillator(),target=context.createMediaStreamDestination();oscillator.frequency.value=440;oscillator.connect(target);oscillator.start();target.stream.getAudioTracks()[0].addEventListener('ended',()=>{oscillator.stop();void context.close()},{once:true});return target.stream;}}});
const standalone=createRoot(document.getElementById('root')!);standalone.render(<DirectMessages/>);const sleep=(ms=20)=>new Promise(r=>setTimeout(r,ms)),wait=async(test:()=>any)=>{for(let i=0;i<150;i++){const v=test();if(v)return v;await sleep(30);}throw Error('UI wait timed out')},check=(ok:any,msg:string)=>{if(!ok)throw Error(msg)},contact=()=>Array.from(document.querySelectorAll('button[data-pair-item]')).find((b:any)=>b.getAttribute('data-pair-item')==='["bob"]') as HTMLButtonElement,click=(q:string)=>{const b=document.querySelector(q) as HTMLButtonElement;if(!b)throw Error('Missing '+q);b.click();};
(async()=>{await sleep(250);await wait(contact);const countInName=()=>contact().parentElement!.querySelector('strong .direct-chat-unread');check(countInName()?.textContent==='۳'&&contact().getAttribute('aria-label')?.includes('۳ پیام')&&!contact().parentElement!.textContent?.includes('خوانده‌نشده'),'unread message count appears only as a badge next to the contact name');check(mediaCalls===0,'microphone started without click');contact().click();await wait(()=>document.querySelector('textarea'));const alert=await wait(()=>document.querySelector('[role=alert]')?.textContent?.includes('پاسخ سرور پیام‌رسان قابل خواندن نبود'));check(alert&&!document.querySelector('.inbox-messages')?.textContent?.includes('هنوز پیامی'),'failed history must not be reported empty');failHistory=false;click('[role=alert] button');await wait(()=>!document.querySelector('[role=alert]')&&document.querySelector('[data-pair-row]'));await wait(()=>!countInName());const textarea=document.querySelector('textarea') as HTMLTextAreaElement,send=document.querySelector('[aria-label="ارسال پیام"]') as HTMLElement,list=document.querySelector('.direct-chat>.inbox-list') as HTMLElement,conversation=document.querySelector('.inbox-conversation') as HTMLElement;const layout={width:innerWidth,height:innerHeight,list:list.getBoundingClientRect().toJSON(),conversation:conversation.getBoundingClientRect().toJSON(),send:send.getBoundingClientRect().toJSON(),textarea:textarea.getBoundingClientRect().toJSON()};check(layout.send.left>=layout.textarea.right-1,'send icon is not right of text field');if(innerWidth>760)check(layout.list.left>=layout.conversation.right-1,'contacts must be RIGHT of conversation');else{check(getComputedStyle(list).display==='none','mobile contacts must hide after selection');check(Math.abs(layout.conversation.width-innerWidth)<2&&layout.conversation.top<3,'mobile conversation must fill screen');}
 await wait(()=>document.querySelector('.inbox-conversation header .direct-chat-identity small')?.textContent==='مسئول فروش محصولات خانگی');
 check(contact().parentElement!.querySelector('.direct-chat-identity small')?.textContent==='مسئول فروش محصولات خانگی','Assigned title appears below the contact name');
 const skewNotice=()=>document.querySelector('.direct-messenger .direct-clock-warning[role="status"]')?.textContent?.includes('ساعت هم‌نفس');
 check(!skewNotice(),'device clock drift must not display a warning');
 const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
 function typeMessage(value:string){
  setter.call(textarea,value);textarea.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function pressEnter(shiftKey=false){
  return textarea.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey,bubbles:true,cancelable:true}));
 }
 textarea.focus();
 typeMessage('پیام آزمایشی رابط');
 await wait(()=>!(send as HTMLButtonElement).disabled);
 check(pressEnter(true),'Shift+Enter remains available for a new line');
 check(!pressEnter(),'Enter submits and prevents a new line');
 await wait(()=>document.querySelector('.inbox-messages')?.textContent?.includes('پیام آزمایشی رابط'));
 check(document.activeElement===textarea&&!textarea.disabled&&!textarea.readOnly,'Enter keeps the composer focused and editable while the send is pending');
 typeMessage('پیام بعدی بدون کلیک');
 const attemptsBeforeAck=attempts.length;
 pressEnter();
 check(attempts.length===attemptsBeforeAck,'Sending another message still waits for acknowledgement');
 const receipt=()=>[...document.querySelectorAll('.inbox-message')].find(el=>el.querySelector('p')?.textContent==='پیام آزمایشی رابط')?.querySelector<HTMLElement>('.direct-message-receipt');
 const tick=receipt();
 check(tick?.dataset.state==='sending'&&tick.querySelector('svg.lucide-check')&&!messages.some(m=>m.body==='پیام آزمایشی رابط'),'one gray tick before server acknowledgement');
 const provisional=tick!.parentElement!.querySelector('time')!.dateTime;
 check(Math.abs(Date.parse(provisional)-(Date.now()-clockDelay))<15000,'pending message time must follow the server sample');
 const gray=getComputedStyle(tick!).color;
 holdDetail=true;
 releaseSend!();await wait(()=>receipt()?.dataset.state==='sent'&&releaseDetail);
 check(document.activeElement===textarea&&textarea.value==='پیام بعدی بدون کلیک','Acknowledgement preserves focus and the next draft');
 check(receipt()?.querySelector('svg.lucide-check-check')&&getComputedStyle(receipt()!).color===gray,'two gray ticks after acknowledgement even before history loads');
 releaseDetail!();await wait(()=>document.querySelector('[data-pair-row] p')&&[...document.querySelectorAll('[data-pair-row] p')].some(p=>p.textContent==='پیام آزمایشی رابط'));
 check([...document.querySelectorAll('.inbox-message p')].filter(p=>p.textContent==='پیام آزمایشی رابط').length===1,'confirmed echo must be deduplicated');
 check(receipt()?.dataset.state==='sent','reading a previous revision must not turn a newer message blue');
 check([...document.querySelectorAll('[data-pair-row] p')].at(-1)?.textContent==='پیام آزمایشی رابط','clock rollback must not move the newly confirmed message');
 clockDelay=0;
 const ownAction=(label:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pair-row] article.own button')).find(button=>button.textContent===label);
 const normalDraft='پیش‌نویس بعدی';
 setter.call(textarea,normalDraft);textarea.dispatchEvent(new Event('input',{bubbles:true}));
 const messageCount=messages.length;
 for(const replacement of ['متن اصلاحی','پیام آزمایشی رابط']){
  (await wait(()=>ownAction('ویرایش')&&!ownAction('ویرایش')!.disabled&&ownAction('ویرایش'))).click();
  await wait(()=>document.querySelector('[aria-label="لغو ویرایش"]')&&textarea.value===messages.at(-1).body);
  check(!document.querySelector('.inbox-message textarea'),'no second editor inside message');
  setter.call(textarea,replacement);textarea.dispatchEvent(new Event('input',{bubbles:true}));await sleep(40);
  click('[aria-label="ارسال پیام"]');
  await wait(()=>textarea.value===normalDraft&&[...document.querySelectorAll('.inbox-message.own')].some(el=>el.querySelector('p')?.textContent===replacement&&el.textContent?.includes('ویرایش‌شده')));
 }
 check(messages.length===messageCount,'editing twice must update the original message');
 (await wait(()=>ownAction('حذف'))).click();await wait(()=>ownAction('تأیید حذف'));ownAction('انصراف')!.click();
 const countDetails=()=>calls.filter(c=>c.method==='GET'&&new URL(c.url).searchParams.has('thread')).length;
 const countDirectory=()=>calls.filter(c=>new URL(c.url).searchParams.get('view')==='directory').length;
 const previousDetails=countDetails(),previousDirectory=countDirectory();
 window.dispatchEvent(new Event('focus'));peerReadRevision=thread.revision;notifyPeer();
 await wait(()=>receipt()?.dataset.state==='read');
 check(!skewNotice(),'clock warning remains absent after another server snapshot');
 check(!ownAction('ویرایش')&&!ownAction('حذف'),'read messages have no edit or delete actions');
 check(countDetails()===previousDetails&&countDirectory()===previousDirectory,'focus and read receipts must not download unchanged contacts or message history');
 check(receipt()?.querySelector('svg.lucide-check-check')&&getComputedStyle(receipt()!).color==='rgb(8, 118, 201)','two blue ticks only with the recipient read receipt');
 check(![...document.querySelectorAll('.inbox-message:not(.own)')].some(el=>el.querySelector('.direct-message-receipt')),'incoming messages have no sender ticks');
 click('[aria-label="جست‌وجو در پیام‌ها"]');
 const filter=await wait(()=>document.querySelector('.direct-message-search input'));
 const setFilter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;
 setFilter.call(filter,'unmatched-filter');filter.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>document.querySelector('.direct-search-empty'));
 const detailCount=calls.filter(c=>c.url.includes('thread=')).length;
 thread.unread=true;messages.push({id:'peer-live',author:'bob',created:new Date().toISOString(),body:'پیام زنده مخاطب',mode:'reply',sentRevision:++thread.revision});notifyPeer();
 await wait(()=>calls.filter(c=>c.url.includes('thread=')).length>detailCount);
 await sleep(100);
 check((window as any).lastSeen!==thread.revision,'filtered-out message must not be marked seen');
 click('[aria-label="جست‌وجو در پیام‌ها"]');
 const unreadMessage=await wait(()=>[...document.querySelectorAll('.inbox-message p')].find(p=>p.textContent==='پیام زنده مخاطب'));
 unreadMessage.scrollIntoView({block:'nearest'});
 await wait(()=>(window as any).lastSeen===thread.revision);
 const beforeLost=attempts.length;lostAcknowledgements=1;
 setter.call(textarea,'تلاش مجدد');textarea.dispatchEvent(new Event('input',{bubbles:true}));await wait(()=>!(send as HTMLButtonElement).disabled);send.click();
 await wait(()=>[...document.querySelectorAll('[data-pair-row] p')].some(p=>p.textContent==='تلاش مجدد'));
 check(attempts.length===beforeLost+1&&messages.filter(m=>m.body==='تلاش مجدد').length===1,'lost acknowledgement verified without duplicate POST');
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
 setter.call(textarea,'پیام در صف');textarea.dispatchEvent(new Event('input',{bubbles:true}));await wait(()=>!(send as HTMLButtonElement).disabled);send.click();
 await wait(()=>document.body.textContent?.includes('در صف ارسال'));
 check(Object.keys(localStorage).some(k=>k.startsWith('hn:outbox:'))&&attempts.length===beforeLost+1,'persist offline');
 Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
 window.dispatchEvent(new Event('online'));
 await wait(()=>messages.some(m=>m.body==='پیام در صف')&&!Object.keys(localStorage).some(k=>k.startsWith('hn:outbox:')));
 check(messages.filter(m=>m.body==='پیام در صف').length===1,'drain after reconnect');

 const firstMessage=[...document.querySelectorAll('.inbox-message')].find(el=>el.textContent?.includes(messages[0].body))!;
 const replyButton=firstMessage.querySelector('[aria-label="پاسخ به این پیام"]') as HTMLButtonElement;
 check(replyButton&&!replyButton.disabled,'reply action missing');
 replyButton.click();
 const draftQuote=await wait(()=>document.querySelector('.direct-reply-draft'));
 check(draftQuote.textContent.includes(messages[0].body)&&document.activeElement===textarea,'quoted draft missing or composer not focused');
 click('[aria-label="لغو پاسخ به پیام"]');await wait(()=>!document.querySelector('.direct-reply-draft'));
 replyButton.click();await wait(()=>document.querySelector('.direct-reply-draft'));
 setter.call(textarea,'جواب به پیام اول');textarea.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>!(document.querySelector('[aria-label="ارسال پیام"]') as HTMLButtonElement).disabled);
 click('[aria-label="ارسال پیام"]');
 const quoted=await wait(()=>[...document.querySelectorAll('.inbox-message')].find(el=>el.querySelector('p')?.textContent==='جواب به پیام اول'));
 check((window as any).replyMessageId==='m1'&&quoted.querySelector('blockquote')?.textContent?.includes(messages[0].body),'wrong original or missing saved quote');
 check(quoted.firstElementChild?.tagName==='BLOCKQUOTE'&&!document.querySelector('.direct-reply-draft'),'quote should precede sent body and clear draft');
 click('[aria-label="ضبط پیام صوتی"]');await wait(()=>document.querySelector('.voice-recording'));check(mediaCalls===1,'one explicit microphone request');await sleep(1100);const stop=Array.from(document.querySelectorAll('button')).find(b=>b.textContent?.includes('پایان ضبط')) as HTMLButtonElement;stop.click();await wait(()=>document.querySelector('.voice-preview audio'));check(!calls.some(c=>c.url.includes('/files')),'voice uploaded before explicit send');click('[aria-label="ارسال پیام صوتی"]');await wait(()=>calls.some(c=>c.url.includes('/files')));await wait(()=>document.querySelector('.voice-idle'));check((window as any).voiceBytes?.length>0,'recording produced no bytes');
 await wait(()=>[...document.querySelectorAll('.inbox-message p')].some(p=>p.textContent==='پیام صوتی آزمایشی'));
 if(innerWidth<=760){click('[aria-label="پاسخ به این پیام"]');await wait(()=>document.querySelector('.direct-reply-draft'));click('[aria-label="بازگشت به مخاطب‌ها"]');await wait(()=>!document.querySelector('.direct-chat.has-thread'));check(getComputedStyle(document.querySelector('.inbox-list')!).display!=='none','back must restore contacts');contact().click();await wait(()=>document.querySelector('.direct-chat.has-thread'));check(!document.querySelector('.direct-reply-draft'),'quote persisted after changing contact');}
 if(innerWidth<=760){click('[aria-label="بازگشت به مخاطب‌ها"]');await wait(()=>!document.querySelector('.direct-chat.has-thread'));}
 const charlie=Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-pair-item]')).find(b=>b.getAttribute('data-pair-item')===JSON.stringify(['charlie']));charlie!.click();
 const firstText=await wait(()=>document.querySelector('textarea'));setter.call(firstText,'شروع گفتگوی جدید');firstText.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>!(document.querySelector('[aria-label="ارسال پیام"]') as HTMLButtonElement).disabled);click('[aria-label="ارسال پیام"]');
 await wait(()=>[...document.querySelectorAll('[data-pair-row] p')].some(p=>p.textContent==='شروع گفتگوی جدید'));
 check([...document.querySelectorAll('.inbox-message p')].length===1,'new conversation reconciles once without leaking messages from previous contact');
 const requestsForBob=()=>calls.filter(c=>c.method==='GET'&&new URL(c.url).searchParams.get('thread')===thread.id).length;
 const priorRequests=requestsForBob();contact().click();
 await wait(()=>[...document.querySelectorAll('[data-pair-row] p')].some(p=>p.textContent==='پیام آزمایشی رابط'));
 check(requestsForBob()===priorRequests,'returning to unchanged conversation reuses message history');
 const restoreId=crypto.randomUUID(),queueKey='hn:outbox:1:'+JSON.stringify(['alice','alice'])+':'+restoreId;
 const restored={payload:{mode:'reply',id:restoreId,threadId:thread.id,revision:thread.revision,body:'بازیابی صف',expectedMailbox:'alice'},created:new Date().toISOString(),recipient:'bob',status:'sending',next:Date.now()+60000};
 localStorage.setItem(queueKey,JSON.stringify(restored));
 const unrelatedKey=queueKey.replace('alice','unknown');
 localStorage.setItem(unrelatedKey,JSON.stringify({...restored,payload:{...restored.payload,body:'حساب دیگر'}}));
 standalone.render(<DirectMessages key="restored"/>);
 await wait(()=>!document.querySelector('textarea'));await wait(contact);contact().click();
 await wait(()=>document.body.textContent?.includes('بازیابی صف')&&document.body.textContent?.includes('در صف ارسال'));
 check(!document.body.textContent?.includes('حساب دیگر')&&document.documentElement.scrollWidth<=innerWidth+1,'queue scope and layout');
 if(location.search.includes('queuePreview'))return;
 window.dispatchEvent(new Event('online'));
 await wait(()=>!localStorage.getItem(queueKey)&&messages.filter(m=>m.id==='inbox-msg:'+restoreId).length===1);
 check(!!localStorage.getItem(unrelatedKey),'other mailbox left alone');localStorage.removeItem(unrelatedKey);
 // Switch from the standalone fixture to the launcher. Only one messenger is mounted in the real workspace.
 standalone.render(<DirectMessages key="restored" visible={false}/>);
 await sleep(60);
 thread.unread=true;thread.unreadCount=3;thread.revision+=4;
 messages.push({id:'launcher-unread',author:'bob',created:new Date().toISOString(),body:'پیام خوانده‌نشده',mode:'reply',sentRevision:thread.revision-1});
 messages.push({id:'launcher-deleted',author:'bob',created:new Date().toISOString(),body:'پیام حذف شد',mode:'deleted',sentRevision:thread.revision});
 badgeThreads=[{id:thread.id,peer:'bob',revision:thread.revision,unread:3},{id:'another-thread',peer:'charlie',revision:2,unread:2}];
 const work=document.createElement('section');document.body.append(work);
 createRoot(work).render(<><input aria-label="نمونه کار" defaultValue="یادداشت ناتمام"/><MessengerLauncher workspace="" accountId="alice"/></>);
 const launch=await wait(()=>work.querySelector('.workspace-messenger') as HTMLButtonElement);
 await wait(()=>launch.querySelector('.messenger-count')?.textContent==='۵');
async function updateBadge(peer:string,revision:number,count:number){
 badgeThreads=[{id:peer==='bob'?'fixture-thread':'another-thread',peer,revision,unread:count}];
 window.dispatchEvent(new Event('nafasyar-tasks-changed'));
 await wait(()=>launch.querySelector('.messenger-count')?.textContent===count.toLocaleString('fa-IR'));
}
 check(chimes===0,'existing unread messages stay silent');
 badgeThreads[0].unread=2;liveCursor++;badgeWatchers.dispatchEvent(new Event('change'));
 await wait(()=>launch.querySelector('.messenger-count')?.textContent==='۴');
 badgeThreads[0].unread=3;liveCursor++;badgeWatchers.dispatchEvent(new Event('change'));
 await wait(()=>launch.querySelector('.messenger-count')?.textContent==='۵');
 check(chimes===0,'closed messenger syncs counts without a duplicate sound');
 launch.click();const dialog=await wait(()=>work.querySelector('dialog[open]') as HTMLDialogElement);
 const pick=await wait(()=>Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-pair-item]')).find(button=>button.getAttribute('data-pair-item')===JSON.stringify(['bob'])));const rowPhoto=pick.parentElement!.querySelector<HTMLButtonElement>('.chat-avatar-trigger')!;
 async function checkPhoto(trigger:HTMLButtonElement){
  trigger.click();
  const viewer=await wait(()=>dialog.querySelector<HTMLDialogElement>('.chat-profile-photo[open]'));
  await wait(()=>viewer.querySelector('img')?.naturalWidth===1);
  viewer.querySelector('button').click();
  await wait(()=>!dialog.querySelector('.chat-profile-photo'));
  check(dialog.open,'closing photo also closed messenger');
 }
 await checkPhoto(rowPhoto);
 holdBadge=true;
 pick.click();
 await wait(()=>dialog.querySelector('.inbox-conversation textarea'));
 await wait(()=>releaseBadge);
 await wait(()=>launch.querySelector('.messenger-count')?.textContent==='۲');
 check((window as any).lastSeen===thread.revision,'read receipt uses the visible incoming message even when the last one was deleted');
 releaseBadge!();
 badgeThreads=[];
 notifyPeer();
 await wait(()=>!launch.querySelector('.messenger-count'));
 await updateBadge('bob',thread.revision+1,4);
 check(chimes===0,'open conversation stays silent');
 await checkPhoto(dialog.querySelector<HTMLButtonElement>('header .chat-avatar-trigger')!);
 // The installed app may receive a Service Worker message while visibility-based polling is suspended.
 Object.defineProperty(document,'hidden',{configurable:true,value:true});
 document.dispatchEvent(new Event('visibilitychange'));
 await sleep(120);
 thread.revision++;
 messages.push({id:'desktop-push-message',author:'bob',created:new Date().toISOString(),body:'پیام تازه بدون بستن پنجره',mode:'reply',sentRevision:thread.revision});
 const push=(accountId:string)=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'hamnafas-inbox-push',accountId}}));
 push('other-account');await sleep(150);
 check(!dialog.textContent.includes('پیام تازه بدون بستن پنجره'),'other account must not wake this mailbox');
 push('alice');
 await wait(()=>dialog.textContent.includes('پیام تازه بدون بستن پنجره'));
 check(dialog.open,'push updates the existing conversation in place');
 delete (document as any).hidden;
 document.dispatchEvent(new Event('visibilitychange'));
 const archiveToggle=dialog.querySelector('[aria-label="پیوست‌های گفت‌وگو"]') as HTMLButtonElement;
 archiveToggle.click();const library=await wait(()=>dialog.querySelector('.conversation-files[open]'));
 const doc=await wait(()=>library.querySelector('[data-file-id="doc"]'));check(!library.querySelector('[data-file-id="img"]'),'mixed file categories');
 const search=library.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(search,'stock');search.dispatchEvent(new Event('input',{bubbles:true}));
 doc.click();await wait(()=>library.querySelector('td')?.textContent==='name');
 check(library.querySelector('a[download]').download==='stock.csv','download original');
 library.querySelector('.tools button').click();await wait(()=>library.querySelector('input')?.value==='stock');
 const archiveFilter=library.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(archiveFilter,'');archiveFilter.dispatchEvent(new Event('input',{bubbles:true}));
 library.querySelectorAll('.tools button')[1].click();await wait(()=>library.querySelector('[data-file-id="img"]'));check(!library.querySelector('[data-file-id="doc"]'),'mixed photos');
 library.querySelector('[data-file-id="img"]').click();await wait(()=>library.querySelector('.conversation-file-image')?.naturalWidth===1);
 library.querySelector('[aria-label="بستن پیوست‌ها"]').click();await wait(()=>!dialog.querySelector('.conversation-files'));
 const compose=dialog.querySelector<HTMLTextAreaElement>('.inbox-conversation textarea')!;
 const chatSpace=dialog.querySelector<HTMLElement>('.inbox-messages')!;
 const pasteOption=dialog.querySelector<HTMLButtonElement>('.inbox-conversation [popover]')!;
 let clipboardReads=0;
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{read:async()=>{
  clipboardReads++;
  return [new ClipboardItem({'image/png':new Blob(['sample'],{type:'image/png'})})];
 }}});
 const rightClick=()=>new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:160,clientY:240});
 check(compose.dispatchEvent(rightClick()),'Keep the native composer context menu');
 if(innerWidth<700){
  const touch=new Touch({identifier:1,target:chatSpace,clientX:160,clientY:240});
  chatSpace.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch]}));
  await sleep(650);
  chatSpace.dispatchEvent(new TouchEvent('touchend',{bubbles:true}));
  chatSpace.click();
 }else chatSpace.dispatchEvent(rightClick());
 await wait(()=>pasteOption.matches(':popover-open'));
 check(!clipboardReads,'No clipboard read on opening menu');
 pasteOption.click();
 await wait(()=>dialog.querySelector('.direct-chat-drafts li'));
 check(clipboardReads===1&&!uploadedPhotos.length,'Only explicit paste reads clipboard and no auto-send');
 (dialog.querySelector('.direct-chat-drafts button') as HTMLButtonElement).click();
 await wait(()=>!dialog.querySelector('.direct-chat-drafts'));
 delete (navigator as any).clipboard;
 const paste=(el:Element,data:DataTransfer)=>el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
 const plain=new DataTransfer();plain.setData('text/plain','پیام');
 check(paste(compose,plain),'Plain text keeps native paste');
 const clip=new DataTransfer();
 clip.items.add(new File(['image fixture'],'clipboard.png',{type:'image/png'}));
 clip.items.add(new File(['text fixture'],'sample.txt',{type:'text/plain'}));
 setter.call(compose,'پیش‌نویس');compose.dispatchEvent(new Event('input',{bubbles:true}));await sleep(30);
 check(!paste(compose,clip),'Paste multiple files in composer');
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===2);
 check(compose.value==='پیش‌نویس'&&uploadedPhotos.length===0,'Paste keeps draft and waits before sending');
 for(const name of ['clipboard.png','sample.txt']){
  (dialog.querySelector('[aria-label="برداشتن '+name+'"]') as HTMLButtonElement).click();await sleep(30);
 }
 setter.call(compose,'');compose.dispatchEvent(new Event('input',{bubbles:true}));
 await wait(()=>!dialog.querySelector('.direct-chat-drafts'));
 const dropped=new DataTransfer();
 dropped.items.add(new File(['image fixture'],'dropped.png',{type:'image/png'}));
 dropped.items.add(new File(['zip fixture'],'extra.zip',{type:'application/zip'}));
 const dropZone=dialog.querySelector('.inbox-conversation')!;
 dropZone.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:dropped}));
 await wait(()=>dialog.querySelector('.direct-chat-drop'));
 dropZone.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dropped}));
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===2);
 check(uploadedPhotos.length===0,'Dropping only stages the attachments');
 (dialog.querySelector('[aria-label="برداشتن extra.zip"]') as HTMLButtonElement).click();
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===1);
 const picker=dialog.querySelector<HTMLInputElement>('input[type=file]')!;
 check(picker.multiple,'The attachment picker accepts multiple files');
 const pickedFiles=new DataTransfer();
 pickedFiles.items.add(new File(['first'],'selected.mp3',{type:'audio/mpeg'}));
 pickedFiles.items.add(new File(['second'],'removed.pdf',{type:'application/pdf'}));
 picker.files=pickedFiles.files;picker.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===3);
 (dialog.querySelector('[aria-label="برداشتن removed.pdf"]') as HTMLButtonElement).click();
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===2);
 const documentClip=new DataTransfer();documentClip.items.add(new File(['text'],'sample.txt',{type:'text/plain'}));
 check(!paste(dropZone,documentClip),'Conversation handles paste outside the composer');
 await wait(()=>dialog.querySelectorAll('.direct-chat-drafts li').length===3);
 (dialog.querySelector('.direct-chat-draft-panel > button') as HTMLButtonElement).click();
 const inlinePhoto=await wait(()=>{const img=dialog.querySelector<HTMLImageElement>('.direct-chat-photo img');return img?.naturalWidth===1&&img;});
 const photoTrigger=inlinePhoto.closest('button');
 check(photoTrigger&&dialog.querySelector('a[download="dropped.png"]'),'Open photo in chat and keep original download');
 photoTrigger.focus();photoTrigger.click();
 const viewer=await wait(()=>dialog.querySelector<HTMLDialogElement>('.chat-profile-photo[open]'));
 await wait(()=>viewer.querySelector('img')?.naturalWidth===1);
 const bounds=viewer.getBoundingClientRect();
 check(Math.abs(bounds.left+bounds.width/2-document.documentElement.clientWidth/2)<10&&Math.abs(bounds.top+bounds.height/2-innerHeight/2)<10,'Photo should be centered in viewport');
 viewer.querySelector('button').click();
 await wait(()=>!dialog.querySelector('.chat-profile-photo'));
 check(dialog.open&&document.activeElement===photoTrigger,'Closing viewer should return to message photo');
 await wait(()=>!dialog.querySelector('.direct-chat-drafts'));
 check(uploadedPhotos.map(file=>file.filename).join(',')==='dropped.png,selected.mp3,sample.txt','One action sends dropped and selected attachments');
 const player=await wait(()=>dialog.querySelector<HTMLAudioElement>('audio[aria-label="selected.mp3"]'));
 check(player.controls&&player.src.includes('view=play')&&!picker.accept,'Selected music has an inline player');
 const close=dialog.querySelector(':scope > header button') as HTMLButtonElement;
 const rect=close.getBoundingClientRect();check(close.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)),'return button must remain reachable inside the conversation');
 const draftInput=dialog.querySelector<HTMLTextAreaElement>('[aria-label="متن پیام"]')!;
 setter.call(draftInput,'پیش‌نویس محفوظ');draftInput.dispatchEvent(new Event('input',{bubbles:true}));
 close.click();await wait(()=>!dialog.open&&launch.getAttribute('aria-expanded')==='false');
 const loads=countDirectory(),detailsBeforeRestore=countDetails();
 launch.click();await wait(()=>dialog.open);await sleep(150);
 check(dialog.querySelector('[aria-label="متن پیام"]')===draftInput&&draftInput.value==='پیش‌نویس محفوظ','restore selected chat and unsent draft');
 check(countDirectory()===loads&&countDetails()===detailsBeforeRestore,'restoring unchanged chat must reuse contacts and history '+JSON.stringify([loads,countDirectory(),detailsBeforeRestore,countDetails()]));
 dialog.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:-1,clientY:-1}));await wait(()=>!dialog.open&&launch.getAttribute('aria-expanded')==='false');check((work.querySelector('input') as HTMLInputElement).value==='یادداشت ناتمام'&&document.activeElement===launch,'return to existing work and restore focus');
 await updateBadge('bob',thread.revision+1,5);await wait(()=>chimes===1);
 await updateBadge('charlie',6,6);await sleep(120);
 check(chimes===1,'burst after minimization plays a single notification');
 await sleep(100);const result={passed:true,layout,mediaCalls,voiceBytes:(window as any).voiceBytes,postCount:calls.filter(c=>c.method==='POST').length,pageWidth:document.documentElement.scrollWidth};check(result.pageWidth<=innerWidth+1,'horizontal overflow');document.getElementById('result')!.textContent=JSON.stringify(result);await nativeFetch('/done',{method:'POST'});})().catch(async e=>{document.getElementById('result')!.textContent=JSON.stringify({error:e.stack||e.message});await nativeFetch('/done',{method:'POST'});});
`);const {build}=await import('vite');await build({configFile:false,root,publicDir:false,resolve:{alias:{'react-dom/client':require.resolve('react-dom/client'),'react/jsx-runtime':require.resolve('react/jsx-runtime'),'react':require.resolve('react'),'@':root}},define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'silent',build:{outDir:out,emptyOutDir:false,minify:false,lib:{entry,formats:['iife'],name:'ChatFixture',fileName:()=> 'fixture.js'}}});const css=fs.readFileSync(path.join(root,'app/globals.css'),'utf8').replace(/@import[^;]*;/g,'')+' '+fs.readFileSync(path.join(root,'components/trace/direct-message-reply.css'),'utf8'),font=fs.readFileSync(path.join(root,'public/fonts/Vazirmatn.woff2')).toString('base64');fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><style>*{box-sizing:border-box}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+font+')}body{margin:0;padding:18px}#result{display:none}#root{max-width:1400px;margin:auto}@media(max-width:760px){body{padding:10px}}</style><body><img src="/hold" alt="" style="display:none"><div id="root"></div><pre id="result"></pre><script src="/fixture.js"></script></body></html>');
const held=[];const server=http.createServer((request,response)=>{const url=new URL(request.url,'http://localhost');if(url.pathname==='/audio/hamnafas-message-chime.wav'){response.setHeader('Content-Type','audio/wav');response.end(fs.readFileSync(path.join(root,'public',url.pathname)));return;}if(url.pathname==='/api/inbox/files'&&url.searchParams.get('id')==='img'){response.setHeader('Content-Type','image/png');response.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=','base64'));return;}if(url.pathname==='/hold'){held.push(response);return;}if(url.pathname==='/done'){for(const h of held.splice(0)){h.setHeader('Content-Type','image/png');h.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=','base64'));}response.end('ok');return;}const file=url.pathname.startsWith('/brand/')?path.join(root,'public',url.pathname):path.join(out,url.pathname==='/'?'index.html':path.basename(url.pathname));if(!fs.existsSync(file)){response.writeHead(404);response.end();return;}const ext=path.extname(file);response.setHeader('Content-Type',ext==='.svg'?'image/svg+xml':ext==='.png'?'image/png':ext==='.js'?'text/javascript':'text/html');response.end(fs.readFileSync(file));});await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,results=[];try{for(const width of [1400,500]){const output=await new Promise((resolve,reject)=>{let stdout='',stderr='';const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--no-sandbox','--autoplay-policy=no-user-gesture-required','--force-device-scale-factor=1','--window-size='+width+',940','--user-data-dir='+path.join(out,'chrome-'+width),'--timeout=20000','--dump-dom','--screenshot='+path.join(out,'chat-'+width+'.png'),'http://127.0.0.1:'+port],{windowsHide:true});const timer=setTimeout(()=>{p.kill();reject(Error('browser timed out'))},60000);p.stdout.on('data',b=>stdout+=b);p.stderr.on('data',b=>stderr+=b);p.on('exit',()=>{clearTimeout(timer);resolve({stdout,stderr})})});const raw=/<pre id="result">([\s\S]*?)<\/pre>/.exec(output.stdout)?.[1];assert.ok(raw,output.stderr);const data=JSON.parse(raw.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>'));assert.ok(!data.error,data.error);assert.equal(data.passed,true);const bytes=Buffer.from(data.voiceBytes);fs.writeFileSync(path.join(out,'voice-'+width+'.webm'),bytes);delete data.voiceBytes;results.push(data);console.log('PASS actual React chat '+data.layout.width+'px: contacts right/conversation left or full-screen mobile, unread count by contact name, send on right, text send, quoted message send and cancel, browser MediaRecorder synthetic voice preview then explicit upload, mobile back and zero overflow');}fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
