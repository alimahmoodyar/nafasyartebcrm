import {requireAccess,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';
import {archived,archiveOperator,operatorSql,reviews,swapLock,swapRange} from '@/lib/board-chip-review';

const headers={'Cache-Control':'private, no-store'};
const reply=(data:unknown)=>Response.json(data,{headers});
function requireThat(ok:unknown,msg:string,status:number):asserts ok {if(!ok)throw new AccessError(msg,status)}
export async function GET(request:Request){
 try{
  const actor=await requireAccess();
  requireThat(actor.isAdmin&&!actor.actingRole&&!actor.profileReview&&!actor.rolePreview&&!trainingContext.getStore(),'فقط مدیر سامانه مجاز است.',403);
  const q=new URL(request.url).searchParams;
  requireThat([...q.keys()].every(k=>['serial','uid','offset'].includes(k)&&q.getAll(k).length===1),'پارامتر جست‌وجو معتبر نیست.',400);
  return await programHistory(q);
 }catch(e){return accessResponse(e)||Response.json({error:'خواندن سوابق پروگرام ممکن نشد.'},{status:503,headers})}
}
// Exact, read-only admin diagnosis. This view cannot resolve a QR, issue a
// ticket or return raw operation payloads. Cursor is a server-side page offset.
async function programHistory(q:URLSearchParams){
 const serial=q.get('serial')?.trim(),uid=q.get('uid')?.trim().toLowerCase();
 const byChip=!!uid,key=uid||serial,offset=Number(q.get('offset')||0);
 requireThat(key&&!(serial&&uid)&&(byChip?/^[a-f0-9]{24}$/.test(key)&&!/^0+$|^f+$/.test(key):/^[0-9]{6}$/.test(key)&&key!=='000000')
  &&Number.isSafeInteger(offset)&&offset>=0&&offset<=100000,'یک سریال شش‌رقمی یا شناسهٔ کامل تراشه را وارد کنید.',400);
 const db=storage(),now=Date.now(),field=byChip?'uid':'body';
 const job=await db.prepare(`SELECT j.body,j.uid,j.code,j.issued_at AS issued,j.recorded_at AS recorded,
  ${operatorSql} AS operatorName,json_extract(f.payload,'$.deviceModel') AS model,json_extract(f.payload,'$.version') AS version,
  CASE WHEN j.code IS NOT NULL THEN 'done' WHEN j.failure IN ('returned','queued') THEN 'returned'
   WHEN j.failure IS NOT NULL THEN 'failed' WHEN NOT (j.delivered_at IS NOT NULL OR j.ticket_hash GLOB 'sent:*') AND j.expires<=? THEN 'expired' ELSE 'pending' END AS state
  FROM board_station_jobs j LEFT JOIN records f ON f.id=j.firmware_id WHERE j.${field}=?`).bind(now,key)
  .first<{body:string;uid:string|null}>();
 const rows=await db.prepare(`SELECT kind,payload,${archiveOperator} operatorName FROM inventory_operations i
  WHERE ((${archived}) OR (${swapRange}) OR (id>='board-recovery:' AND id<'board-recovery;' AND kind='board_interrupted'))
  AND (json_extract(payload,'$.${field}')=? OR json_extract(payload,'$.${byChip?'oldUid':'released.body'}')=?)
  ORDER BY created DESC,id DESC LIMIT 21 OFFSET ?`).bind(key,key,offset).all<{operatorName:string|null;kind:string;payload:string}>();
 const history=rows.results.slice(0,20).map(row=>{
  const x=JSON.parse(row.payload);
  if(row.kind==='board_exchange')return {kind:row.kind,id:x.id,body:x.body,uid:x.uid,oldUid:x.oldUid,
   state:x.state,operatorName:x.name,requested:x.requested,decided:x.decisionAt,finished:x.finished,
   releasedFrom:x.released?.body,model:x.model,version:x.version};
  return {kind:row.kind,operatorName:row.operatorName,body:x.body,uid:x.uid,code:x.code,issued:x.issued,recorded:x.recorded};
 });
 const target=uid||job?.uid;
 const review=target?(await reviews([target],now)).get(target):undefined;
 const lock=target?await db.prepare("SELECT payload AS requestId FROM inventory_operations WHERE id=? AND kind='board_exchange_lock'").bind(swapLock(target)).first<{requestId:string}>():null;
 return reply({job,history,review:review?{state:review.state,body:review.body,at:review.at}:null,
  lock:lock?.requestId||null,nextOffset:rows.results.length>20?offset+20:null});
}
