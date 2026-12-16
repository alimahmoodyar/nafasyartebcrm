// One durable cursor per direction. A change to Bob's side can only wake Alice's
// conversation with Bob. The cursor commits atomically with the inbox operation.
export function directCursorId(viewer:string, peer:string) {
  return 'direct-chat-cursor:'+JSON.stringify([viewer,peer]);
}

export function directMailboxCursorId(viewer:string) {
  return 'direct-chat-cursor:'+JSON.stringify([viewer]);
}

export function changedDirectCursor(thread:{kind:string;recipientType:string;sender:string;recipientId:string},actor:string) {
  if(thread.kind!=='message'||thread.recipientType!=='person')return null;
  if(actor===thread.sender)return directCursorId(thread.recipientId,actor);
  if(actor===thread.recipientId)return directCursorId(thread.sender,actor);
  return null;
}

export function changedDirectCursors(thread:{kind:string;recipientType:string;sender:string;recipientId:string},actor:string) {
  const peerCursor=changedDirectCursor(thread,actor);
  if(!peerCursor)return [];
  const other=actor===thread.sender?thread.recipientId:thread.sender;
  return [peerCursor,directMailboxCursorId(other)];
}

export function advanceDirectCursor(db:D1Database,id:string,now:string) {
  return db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
    VALUES(?,'direct_chat_cursor','{}',1,?,?)
    ON CONFLICT(id) DO UPDATE SET revision=flow_entities.revision+1,updated=excluded.updated`).bind(id,now,now);
}

const listeners=new Map<string,Set<()=>void>>();

export function wakeDirectChat(id:string) {
  listeners.get(id)?.forEach(wake=>wake());
}

export async function readMailboxCursor(db:D1Database,me:string){
 const row=await db.prepare("SELECT revision FROM flow_entities WHERE id=? AND type='direct_chat_cursor'").bind(directMailboxCursorId(me)).first<{revision:number}>();
 return row?.revision??0;
}

function waitForWrite(id:string,signal:AbortSignal,interval:number) {
  return new Promise<void>(resolve=>{
    const group=listeners.get(id)??new Set<()=>void>();
    const wake=()=>{
      clearTimeout(timer);
      group.delete(wake);
      if(!group.size)listeners.delete(id);
      signal.removeEventListener('abort',wake);
      resolve();
    };
    // A write may commit on a different worker. Check only the indexed cursor.
    const timer=setTimeout(wake,interval);
    group.add(wake);
    listeners.set(id,group);
    signal.addEventListener('abort',wake,{once:true});
    if(signal.aborted)wake();
  });
}

export async function watchDirectChat(db:D1Database,id:string,previous:number,signal:AbortSignal,maxChecks=6,interval=900) {
  const query=db.prepare("SELECT revision FROM flow_entities WHERE id=? AND type='direct_chat_cursor'").bind(id);
  for(let checks=0;;checks++){
    const cursor=(await query.first<{revision:number}>())?.revision??0;
    if(cursor!==previous||checks>=maxChecks||signal.aborted)return cursor;
    await waitForWrite(id,signal,interval);
  }
}
