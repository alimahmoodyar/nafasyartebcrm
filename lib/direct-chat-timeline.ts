type Entry={id:string;created:string;sentRevision?:number};

// Compare instants only. Network transit and retries can span the server sample.
// The device is a cross-check, never an authority for persisted timestamps.
export function chatClockMismatch(utc:string|undefined,started:number,received:number){
 const server=utc?Date.parse(utc):NaN;
 return Number.isFinite(server)&&received>=started&&
  (server<started-120000||server>received+120000);
}

// Revision is local to one thread. Use a non-decreasing merge key per stream
// rather than comparing revision across threads or changing the displayed date.
export function orderedChatTimeline<M extends Entry,D extends {thread:{id:string};messages:M[]}>(
 conversations:D[],sequenced:(conversation:D)=>boolean
){
 return conversations.flatMap(d=>{
  const byRevision=sequenced(d);
  const items=d.messages.slice().sort((a,b)=>
   (byRevision?(a.sentRevision??0)-(b.sentRevision??0):0)||
   a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
  let key='';
  return items.map((m,index)=>{
   if(m.created>key)key=m.created;
   return {d,m,key,index};
  });
 }).sort((a,b)=>a.key.localeCompare(b.key)||a.d.thread.id.localeCompare(b.d.thread.id)||a.index-b.index);
}
