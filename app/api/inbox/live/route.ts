import {AccessError,accessResponse,checkOrigin} from '@/lib/authorization';
import {checkInboxPair,checkInboxMailbox,inboxMailbox,requireInboxAccess} from '@/lib/inbox';
import {directCursorId,directMailboxCursorId,watchDirectChat} from '@/lib/direct-chat-live';
import {storage} from '@/lib/storage';

export async function GET(request:Request) {
  try {
    const socket=request.headers.get('upgrade')?.toLowerCase()==='websocket';
    if(socket)checkOrigin(request);
    const user=await requireInboxAccess(request);
    if(user.inboxChannel!=='direct')throw new AccessError('صندوق پیام مستقیم لازم است.',400);
    const params=new URL(request.url).searchParams;
    const me=(await inboxMailbox(user)).id;
    checkInboxMailbox(params.get('mailbox'),me);
    const peer=params.get('peer');
    const all=params.get('scope')==='mailbox';
    const previous=Number(params.get('cursor')??-1);
    if((!all&&(!peer||peer===me||peer.length>200))||!Number.isSafeInteger(previous)||previous< -1)
      throw new AccessError('درخواست گفت‌وگو معتبر نیست.',400);
    if(socket){
      if(!all||peer!==null||params.get('mailbox')!==me)throw new AccessError('صندوق پیام معتبر نیست.',400);
      if(typeof WebSocketPair==='undefined')return new Response(null,{status:426});
      return mailboxNotifications(storage(),directMailboxCursorId(me),params.get('mode')==='badge');
    }
    // Proxy stripped Upgrade. Fail fast so the browser can use a regular live read.
    if(params.get('transport')==='ws')return new Response(null,{status:426});
    // An idle badge needs fewer indexed checks. A local write still wakes it immediately.
    if(!all)await checkInboxPair(me,peer!);
    const idle=all&&params.get('mode')==='badge';
    const cursor=await watchDirectChat(storage(),all?directMailboxCursorId(me):directCursorId(me,peer!),previous,request.signal,idle?4:6,idle?3000:900);
    return Response.json({cursor,...(all?{scope:'mailbox'}:{})},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
  } catch(error) {
    return accessResponse(error)??Response.json({error:'ارتباط زنده برقرار نشد.'},{status:503});
  }
}

// One-way invalidations only. Renew through GET to recheck the browser session,
// including role/mailbox changes. Never accept a peer, message or action here.
function mailboxNotifications(db:D1Database,id:string,idle:boolean){
  const pair=new WebSocketPair();
  const server=pair[1];
  const controller=new AbortController();
  const {signal}=controller;
  function finish(code:number){
    if(signal.aborted)return;
    controller.abort();
    clearTimeout(expiry);
    try{server.close(code)}catch{/* peer already gone */}
  }
  const expiry=setTimeout(()=>finish(4001),120000);
  server.accept();
  server.addEventListener('close',()=>finish(1000));
  server.addEventListener('error',()=>finish(1011));
  server.addEventListener('message',()=>finish(1008));
  async function stream(){
    let cursor=-1;
    while(!signal.aborted){
      // Immediately send the current revision, then wake on a local write or
      // check the indexed revision for other workers. Repeat as a heartbeat.
      cursor=await watchDirectChat(db,id,cursor,signal,idle?4:8,idle?4000:2000);
      if(!signal.aborted)server.send(JSON.stringify({scope:'mailbox',cursor}));
    }
  }
  void stream().catch(()=>finish(1011));
  return new Response(null,{status:101,webSocket:pair[0]} as ResponseInit);
}
