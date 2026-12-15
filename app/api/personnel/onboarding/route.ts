import {checkOrigin,requireAccess,accessResponse,AccessError} from '@/lib/authorization';
import {dayAt,addDay,notice} from '@/lib/duties';
import {boundedBody} from '@/lib/firmware-storage';
import {commitHr,internal,hrFail,hrActor,hrRows} from '@/lib/personnel';
import {leadMembers} from '@/lib/sales-leads';
import {personnelDocumentStatus} from '@/lib/personnel-documents';
import {personnelDirectoryRows} from '@/lib/personnel-profile';
import {storage} from '@/lib/storage';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
export async function GET(request?:Request){try{const desk=request&&new URL(request.url).searchParams.get('view')==='desk',day=dayAt();const u=await requireAccess(),members=await leadMembers(),a=await hrActor(u,members);if(!a.admin&&!a.has('hr'))throw new AccessError('پیگیری پرونده و حساب فقط برای اداری است.',403);const rows=await hrRows(),accounts=(await storage().prepare("SELECT m.id,m.status,a.must_change,a.password_changed_at FROM app_members m LEFT JOIN password_accounts a ON a.member_id=m.id").all()).results as any[],claims=(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='asset_declaration' ORDER BY updated DESC,id").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));return Response.json({identityPolicy:219,asOf:new Date().toISOString(),accountId:u.userId,people:personnelDirectoryRows(rows,members).filter(r=>r.type==='hr_employee').map(r=>{const account=accounts.find(m=>m.id===r.data.memberId),claim=claims.find(c=>c.data.memberId===r.data.memberId);const {groups,states,...documents}=personnelDocumentStatus(rows,r.id,day);
 return {id:r.id,name:r.data.name,code:r.data.code,state:r.data.state,documents:desk?{...documents,groups,states}:documents,...(desk?{canRemind:!u.rolePreview&&!u.profileReview&&members.some(m=>m.id===r.data.memberId&&internal(m))}:{}),account:account?{status:account.status,firstEntry:account.must_change?'pending':account.password_changed_at?'completed':'unknown'}:null,provisioning:r.data.accountProvisioning?.state||'',assets:claim?{state:claim.data.state,noAssets:!!claim.data.noAssets,count:claim.data.items.length}:null};})},{headers});}catch(e){return accessResponse(e)||Response.json({error:'دریافت پیگیری استقرار انجام نشد.'},{status:503,headers});}}

// Interactive HR action only. No arbitrary messages or recipient addresses.
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const u=await requireAccess();
  if(u.profileReview||u.rolePreview||request.headers.get('x-assistant-account')!==u.userId)hrFail('ارسال فقط در حساب واقعی مسئول اداری مجاز است.',403);
  const members=await leadMembers(),actor=await hrActor(u,members);
  if(!actor.has('hr'))hrFail('دسترسی اداری لازم است.',403);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  if(b.confirmed!==true||!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100||b.ids.some((id:any)=>typeof id!=='string')||new Set(b.ids).size!==b.ids.length)hrFail('حداکثر ۱۰۰ پرونده یکتا انتخاب کنید.');
  const db=storage(),rows=await hrRows(),day=dayAt(),now=new Date().toISOString(),op=crypto.randomUUID();
  const recipients=personnelDirectoryRows(rows,members).filter(r=>r.type==='hr_employee'&&b.ids.includes(r.id));
  const notified=new Set((await db.prepare("SELECT task_id FROM duty_notices WHERE phase=?").bind('identity:'+day).all<any>()).results.map(n=>n.task_id));
  const extra:D1PreparedStatement[]=[],sent:string[]=[];
  for(const r of recipients){
   const mid=r.data.memberId,id='personnel:identity:'+r.id+':'+mid;
   if(r.data.state!=='active'||!members.some(m=>m.id===mid&&internal(m))||notified.has(id))continue;
   const status=personnelDocumentStatus(rows,r.id,day);
   if(!status.action.length||status.familyUnknown)continue;
   const title='لطفاً مدارک باقی‌مانده را در بخش «مدارک هویتی من» تکمیل کنید.';
   const data={personnelWorkflow:true,recordId:r.id,sourceSection:'personnel',sourceId:r.id,title,instructions:title,stage:'identity',evidence:'text',history:[]};
   extra.push(db.prepare(`INSERT INTO duty_runs(id,template_id,period,assignee,supervisor,due,state,data,revision,created,updated)
    VALUES(?,'personnel',?,?,'@admin',?,'open',?,1,?,?)
    ON CONFLICT(id) DO UPDATE SET state='open',due=excluded.due,updated=excluded.updated,revision=duty_runs.revision+1`)
    .bind(id,'identity:'+r.id,mid,addDay(day,2)+'T12:00:00Z',JSON.stringify(data),now,now),notice(id,mid,'identity:'+day,title,now));
   sent.push(r.id);
  }
  if(sent.length)await commitHr(u,op,JSON.stringify({sent,day}),rows,members,[],'identity_reminder',extra);
  return Response.json({sent:sent.length,skipped:b.ids.length-sent.length},{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'ارسال تأیید نشد. فهرست را تازه کنید.'},{status:409,headers})}
}
