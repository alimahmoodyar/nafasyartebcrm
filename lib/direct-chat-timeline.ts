type Entry={id:string;created:string;sentRevision?:number};

// Only provisional rows need a clock. Confirmed rows always use the stored instant.
export function chatServerClock(utc:string|undefined){
 const at=utc?Date.parse(utc):NaN;
 if(!Number.isFinite(at))return;
 const sampled=performance.now();
 return ()=>new Date(at+performance.now()-sampled).toISOString();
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
