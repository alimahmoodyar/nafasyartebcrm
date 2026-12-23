import {AccessError} from './authorization';
import {materialCodes} from './material-public-codes';
import {invalidateMaterialReports} from './material-report';
import {decisionKey,verifySource,workbookHash,normalize,type Decision,type Evidence,type Material} from './purchase-review';
import type {Session} from './permissions';
import {trainingContext} from './training-context';
import {mcpActor} from './mcp/context';
import {accountKey} from './material-identity';

const prefix='purchase.review.1:',kind='purchase_review_head';
const fail=(msg:string,status=409):never=>{throw new AccessError(msg,status)};
export function reviewAccess(u:Session,write=false){
 if(!u.isAdmin||u.rolePreview||u.profileReview||u.actingRole||trainingContext.getStore()||write&&mcpActor.getStore())
  fail('این بخش فقط برای مدیر سیستم در حساب اصلی در دسترس است.',403);
}
const columns="id,revision,json_extract(data,'$.code') code,json_extract(data,'$.name') name,coalesce(json_extract(data,'$.unit'),'') unit,coalesce(json_extract(data,'$.accountingCode'),'') account,coalesce(json_extract(data,'$.deletedAt'),'')<>'' archived";
export async function reviewPage(db:D1Database,u:Session,p:URLSearchParams){
 reviewAccess(u);
 const page=p.get('page'),cursor=p.get('cursor')||'',limit=Number(p.get('limit')||100);
 if(cursor.length>500||!Number.isInteger(limit)||limit<1||limit>400)fail('صفحه نامعتبر است.',400);
 if(page==='materials'){
  const codes=await materialCodes(db);
  const items=(await db.prepare("SELECT "+columns+" FROM flow_entities WHERE type='material' AND id>? ORDER BY id LIMIT ?").bind(cursor,limit+1).all<Material>()).results;
  return {next:items.length>limit?items[limit-1].id:null,items:items.slice(0,limit).map(m=>({...m,code:codes.display(m.code)}))};
 }
 if(page!=='decisions')fail('نوع گزارش را انتخاب کنید.',400);
 const rows=(await db.prepare('SELECT id,payload FROM inventory_operations WHERE id>? AND id<? AND kind=? ORDER BY id LIMIT ?').bind(prefix+cursor,prefix+'\uffff',kind,limit+1).all<{id:string;payload:string}>()).results;
 return {next:rows.length>limit?rows[limit-1].id.slice(prefix.length):null,items:rows.slice(0,limit).map(r=>JSON.parse(r.payload) as Decision)};
}
const stale='شناسنامه یا تصمیم قبلی تغییر کرده است. فهرست را تازه کنید.';
const invalid='پیش‌نمایش و تأیید صریح همین مورد لازم است.';
const collision='این کد حسابداری قبلاً برای کالا یا محصول دیگری استفاده شده است.';
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function saveReview(db:D1Database,u:Session,b:any){
 reviewAccess(u,true);
 if(!b||b.confirmed!==true||b.workbook!==workbookHash||typeof b.token!=='string'||!uuid.test(b.token)||
    !['approve','reject','undo'].includes(b.action)||typeof b.id!=='string'||b.id.length>200||
    !Number.isSafeInteger(b.revision)||typeof b.previous!=='string'||typeof b.key!=='string'||b.key.length>500)
  fail(invalid,400);
 const op='purchase.decision:'+b.token,head=prefix+b.key;
 const sig=JSON.stringify([b.id,b.key,b.revision,b.previous,b.action,b.workbook,b.before,b.after,b.code,b.name,b.source]);
 const prior=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(op).first<{payload:string;actor:string}>();
 if(prior){
  if(prior.actor!==u.userId||prior.payload!==sig)fail('شناسهٔ تصمیم تکراری است.');
  const latest=await db.prepare('SELECT payload FROM inventory_operations WHERE id=? AND kind=?').bind(head,kind).first<{payload:string}>();
  if(!latest||JSON.parse(latest.payload).token!==b.token)fail(stale);
  return {decision:JSON.parse(latest!.payload) as Decision,repeated:true};
 }
 const codes=await materialCodes(db);
 const row=await db.prepare("SELECT "+columns+",data FROM flow_entities WHERE id=? AND type='material'").bind(b.id).first<Material&{data:string}>();
 if(!row||row.archived||row.revision!==b.revision||row.account!==b.before||row.name!==b.name||codes.display(row.code)!==b.code)throw new AccessError(stale,409);
 const {data,...raw}=row,material={...raw,code:codes.display(row.code)};
 const old=await db.prepare('SELECT payload FROM inventory_operations WHERE id=? AND kind=?').bind(head,kind).first<{payload:string}>();
 const prev:Decision|undefined=old?JSON.parse(old.payload):undefined;
 if((prev?.token||'')!==b.previous)fail(stale);
 let source:Evidence,next:string|null=material.account;
 if(b.action==='undo'){
  if(!prev||prev.action==='undo'||prev.material.id!==b.id||prev.revision!==row.revision)throw new AccessError(stale,409);
  source=prev.source;
  if(prev.changed)next=prev.material.account;
 }else{
  if(prev&&prev.action!=='undo')fail(stale);
  const e=b.source;
  if(!e||!['account','title','supplier','vendor','refs','date'].every(k=>typeof e[k]==='string')||typeof e.negative!=='boolean'||!/^\d{8}$/.test(e.account)||!await verifySource(e,b.proof))fail('ردیف خرید در فایل بررسی‌شده وجود ندارد.',400);
  source={account:e.account,title:e.title,supplier:e.supplier,vendor:e.vendor,refs:e.refs,date:e.date,negative:e.negative};
  if(e.vendor&&(material.account!==e.account||normalize(material.name)!==normalize(e.title)))fail(stale);
  if(b.action==='approve'&&!e.vendor)next=e.account;
 }
 if(decisionKey(b.id,source)!==b.key||b.after!==next)fail(invalid,400);
 const changed=next!==material.account;
 const now=new Date().toISOString();
 const decision:Decision={key:b.key,token:b.token,source,material,changed,kind:source.vendor?'supplier':source.account===material.account&&b.action!=='undo'?'description':b.action==='undo'?prev!.kind:'code',
  action:b.action,revision:row.revision+Number(changed),at:now,by:u.name};
 const checks=['EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=\'material\' AND revision=? AND data=?)',
  "EXISTS(SELECT 1 FROM inventory_operations WHERE id='material_public_codes_v1' AND kind='material_public_codes_v1')=?",
  'COALESCE((SELECT payload FROM inventory_operations WHERE id=?),?)=?'];
 const args:(string|number)[]=[b.id,row.revision,data,Number(codes.active),head,'',old?.payload||''];
 if(changed&&b.action==='undo'){
  const start=head+'/'+material.account+'/';
  const independent="NOT EXISTS(SELECT 1 FROM inventory_operations WHERE id>? AND id<? AND kind=? AND json_extract(payload,'$.action')='approve')";
  const scope=[start,start+'\uffff',kind];
  if(!(await db.prepare('SELECT 1 WHERE '+independent).bind(...scope).first()))fail('ابتدا تأیید سابقهٔ خرید وابسته به این کد را بازگردانید.');
  checks.push(independent);args.push(...scope);
 }
 if(next&&(changed||b.action==='approve')){
  const unique="NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material' AND id<>? AND trim(json_extract(data,'$.accountingCode'))=?) AND NOT EXISTS(SELECT 1 FROM records WHERE kind='product' AND trim(json_extract(payload,'$.accountingCode'))=?)";
  if(!(await db.prepare('SELECT 1 WHERE '+unique).bind(b.id,next,next).first()))fail(collision);
  checks.push(unique);args.push(b.id,next,next);
  // Legacy values may use Persian digits, spaces or directional marks.
  const legacy=`(SELECT json_group_array(v) FROM (
    SELECT json_extract(data,'$.accountingCode') v FROM flow_entities WHERE type='material' AND id<>?
    UNION ALL SELECT json_extract(payload,'$.accountingCode') v FROM records WHERE kind='product'
   ) WHERE v IS NOT NULL AND CAST(v AS TEXT) GLOB '*[^0-9]*')`;
  const other=await db.prepare('SELECT '+legacy+' vals').bind(b.id).first<{vals:string}>();
  if(!other||JSON.parse(other.vals).some((v:string)=>accountKey(v)===accountKey(next)))fail(collision);
  checks.push(legacy+'=?');args.push(b.id,other!.vals);
 }
 const previousData=JSON.parse(data);
 const payload=JSON.stringify({...decision,wasMissing:!Object.hasOwn(previousData,'accountingCode'),wasNull:previousData.accountingCode===null,resultAccount:next});
 const batch=[
  db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(op,'purchase_review',sig,u.userId,now),
  db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+checks.join(' AND ')+' THEN 1 ELSE 0 END WHERE id=?').bind(...args,op)
 ];
 if(changed){
  // Never replace a master, rewrite a public code or update related inventory rows.
  const undoMissing=b.action==='undo'&&!next&&JSON.parse(old!.payload).wasMissing===true;
  const expr=undoMissing?"json_remove(data,'$.accountingCode')":"json_set(data,'$.accountingCode',?)";
  const restoreNull=b.action==='undo'&&!next&&JSON.parse(old!.payload).wasNull===true;
  batch.push(db.prepare('UPDATE flow_entities SET data='+expr+',revision=revision+1,updated=? WHERE id=? AND revision=?').bind(...(undoMissing?[]:[restoreNull?null:next]),now,b.id,row.revision));
 }
 batch.push(db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,actor=excluded.actor,created=excluded.created').bind(head,kind,payload,u.userId,now),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,before,after,at) VALUES(?,?,?,?,?,?,?)').bind(op,u.userId,b.id,'purchase_review_'+b.action,JSON.stringify({account:material.account,revision:material.revision,previous:b.previous}),payload,now));
 try{await db.batch(batch)}catch(err){
  if(/inventory_operation_guard|UNIQUE constraint|CHECK constraint/i.test(String(err)))fail(stale);
  throw err;
 }
 if(changed)invalidateMaterialReports(db);
 return {decision:JSON.parse(payload) as Decision};
}
