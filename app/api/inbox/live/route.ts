import {AccessError,accessResponse} from '@/lib/authorization';
import {checkInboxMailbox,inboxMailbox,requireInboxAccess} from '@/lib/inbox';
import {directCursorId,directMailboxCursorId,watchDirectChat} from '@/lib/direct-chat-live';
import {storage} from '@/lib/storage';

export async function GET(request:Request) {
  try {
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
    const cursor=await watchDirectChat(storage(),all?directMailboxCursorId(me):directCursorId(me,peer!),previous,request.signal);
    return Response.json({cursor,...(all?{scope:'mailbox'}:{})},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
  } catch(error) {
    return accessResponse(error)??Response.json({error:'ارتباط زنده برقرار نشد.'},{status:503});
  }
}
