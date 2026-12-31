import {AccessError} from './authorization';
import {storage} from './storage';
import {internalWarehouseUser,type Session} from './permissions';
import {captureForm} from './form-control';
import {labels,waitForPacking,titles,packing,stepName,inspect,type Check,type Stamp,type SerialRow} from './serial-qc-contract';

type DB=ReturnType<typeof storage>;
type Source={serial:string;model:string;product:string;generation:string;revision:number;buildRevision:number;data:string|null;status:string|null};
const invalid=(message:string,status=409):never=>{throw new AccessError(message,status)};
export function serialInspector(u:Session){
 return internalWarehouseUser(u)&&(u.isAdmin||u.permissions.flowRoles?.includes('qc')===true);
}
function inspector(u:Session){
 if(!serialInspector(u))invalid('فقط مسئول کنترل کیفیت محصول یا مدیر مجاز است.',403);
}
const isSerial=(s:unknown):s is string=>typeof s==='string'&&/^\d{6}$/.test(s);
const model="upper(trim(json_extract(p.payload,'$.model')))";
const generation="(cast(j.id as text)||'-'||cast(j.recorded_at as text))";
const source=`SELECT j.body serial,s.product_id product,${model} model,${generation} generation,
 coalesce(q.revision,0) revision,coalesce(b.revision,0) buildRevision,q.data status,b.data data
 FROM board_station_jobs j JOIN serial_reservations s ON s.serial=j.body
 JOIN serial_runs r ON r.id=s.run_id AND r.product_id=s.product_id
 JOIN records p ON p.kind='product' AND p.id=s.product_id
 LEFT JOIN records d ON d.id='device:'||j.body AND d.kind='device'
 LEFT JOIN flow_entities b ON b.id='device:'||j.body AND b.type='build'
 LEFT JOIN flow_entities q ON q.id='serial-qc:'||j.body AND q.type='serial_qc'
 WHERE j.body GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]' AND j.protocol='HN-SWD-2'
 AND json_extract(r.payload,'$.serialGeneration')='HN-SWD-2' AND ${model} IN ('SA5','SA05','SA10')
 AND length(j.activation_key)=32 AND j.recorded_at IS NOT NULL AND j.failure IS NULL AND length(j.uid)=24 AND length(j.code)=10
 AND j.code NOT GLOB '*[^0-9]*'`;
const eligible=` AND ((b.id IS NULL AND d.id IS NULL
 AND NOT EXISTS(SELECT 1 FROM records WHERE kind='device' AND json_extract(payload,'$.code')=j.body)
 AND NOT EXISTS(SELECT 1 FROM records WHERE id='distribution:device:'||j.body)
 AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=j.body)
 AND NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id='device:'||j.body))
 OR (json_extract(d.payload,'$.code')=j.body AND json_extract(d.payload,'$.product')=s.product_id
 AND json_extract(b.data,'$.state') IN ('prepared','assembled')
 AND coalesce(json_extract(b.data,'$.lineReceived'),0)=0
 AND coalesce(json_extract(b.data,'$.latestQc.verdict'),'')<>'pass'
 AND NOT EXISTS (SELECT 1 FROM flow_entities t WHERE t.type='finaltest' AND json_type(b.data,'$.latestQc') IS NULL
 AND json_extract(t.data,'$.deviceId')=b.id AND json_extract(t.data,'$.buildRevision')=b.revision AND json_extract(t.data,'$.verdict')='pass')))
 AND NOT(coalesce(json_extract(q.data,'$.stage'),'')='done' AND json_extract(q.data,'$.generation')=${generation}
 AND b.id IS NULL)`;
function project(x:Source):SerialRow{
 const {serial,model,generation,revision,buildRevision}=x;
 const state=x.status?JSON.parse(x.status):null;
 const valid=state?.generation===generation&&state.product===x.product&&state.model===model&&
  (state.buildRevision===buildRevision||state.stage!=='done'&&state.buildRevision===0&&JSON.parse(x.data||'{}').origin==='line_opening'&&!JSON.parse(x.data||'{}').repairAt&&!JSON.parse(x.data||'{}').openingNonconforming);
 return {serial,model,generation,revision,buildRevision,stage:valid?state.stage:'device',
  ...(valid?{first:state.first,last:state.last}:{})};
}
export function appliesToSerial(db:DB,id:string){
 if(!/^device:\d{6}$/.test(id))return Promise.resolve(null);
 return db.prepare(source+' AND j.body=?').bind(id.slice(7)).first<Source>();
}
export async function inspectableSerial(db:DB,serial:string){
 if(!isSerial(serial))return null;
 const x=await db.prepare(source+eligible+' AND j.body=?').bind(serial).first<Source>();
 return x?project(x):null;
}
export async function serialHistory(db:DB,serial:string,before=''){
 if(!isSerial(serial)||before&&!/^\d{4}-\d\d-\d\dT[0-9:.]+Z$/.test(before))invalid('شناسهٔ سابقه معتبر نیست.',400);
 const rows=await db.prepare(`SELECT data FROM flow_entities WHERE type='serial_qc_check'
 AND json_extract(data,'$.serial')=? AND created<? ORDER BY created DESC,id DESC LIMIT 51`).bind(serial,before||'9999').all<{data:string}>();
 const history=rows.results.slice(0,50).map(r=>JSON.parse(r.data).check as Check);
 return {history,more:rows.results.length>50?history[49].at:undefined};
}
export async function serialGet(u:Session,params:URLSearchParams){
 inspector(u);
 const db=storage(),serial=params.get('serial')||'',after=params.get('after')||'';
 if(params.get('serialQc')==='queue'){
  if(after&&!isSerial(after))invalid('نشانگر صفحه معتبر نیست.',400);
  const items=await db.prepare(source+eligible+' AND j.body>? ORDER BY j.body LIMIT 51').bind(after).all<Source>();
  const rows=items.results.slice(0,50).map(project);
  return {serverNow:new Date().toISOString(),rows,after:items.results.length>50?rows[49].serial:''};
 }
 const row=await inspectableSerial(db,serial);
 if(!row)invalid('سریال در انتظار کنترل نیست یا نتیجهٔ پروگرام آن تأیید نشده است.',404);
 return {serverNow:new Date().toISOString(),row,inspector:u.name,schema:{fields:row?.stage==='pack'?{...packing,...labels,backCode:titles.backCode,cartonCode:titles.cartonCode}:Object.fromEntries(Object.entries(titles).filter(([k])=>!(k in packing)&&!(k in labels)&&!['backCode','cartonCode'].includes(k))),
  outcomes:['pass','fail'],measurements:['panel','reference','temperature','low','high','fan','outlet','min','max'],
  retest:'sound or vibration = suspect requires Detail and Result, or pending without both',fanMin:1300,psi:[0.5,0.7]},...await serialHistory(db,serial,params.get('before')||'')};
}
export async function serialPost(u:Session,b:any){
 inspector(u);
 const {serial,requestId,stage,revision,generation,buildRevision}=b;
 if(!isSerial(serial)||typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)||
  !['device','pack'].includes(stage)||!b.answers||Array.isArray(b.answers)||typeof b.answers!=='object'||
  typeof b.notes!=='string'||b.notes.length>2000||!['pass','fail','pending'].includes(b.result))invalid('اطلاعات کنترل کیفیت ناقص است.',400);
 const {answers,problems,pending,missing}=inspect(stage,b.answers,serial);
 if(missing.length)invalid('تکمیل یا اصلاح کنید · '+missing.join('، '),400);
 if(b.result==='pass'&&(problems.length||pending))invalid('رفع ایراد یا آزمون مجدد لازم است.',400);
 if(b.result==='pending'&&(!pending||problems.length))invalid('وضعیت آزمون با نتیجه سازگار نیست.',400);
 if(b.result==='fail'&&!b.notes.trim())invalid('علت مردودی را ثبت کنید.',400);
 const db=storage(),id='serial-qc-check:'+requestId,did='device:'+serial,sid='serial-qc:'+serial;
 const signature=JSON.stringify([u.userId,serial,generation,revision,buildRevision,stage,answers,b.result,b.notes.trim()]);
 async function replay(){
  const old=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='serial_qc_check'").bind(id).first<{data:string}>();
  if(!old)return null;
  const record=JSON.parse(old.data);if(record.signature!==signature)invalid('شناسه برای آزمون دیگری استفاده شده است.');
  return {check:record.check,stage:record.next,replayed:true};
 }
 const previous=await replay();if(previous)return previous;
 const x=await db.prepare(source+eligible+' AND j.body=?').bind(serial).first<Source>();
 if(!x||generation!==x.generation||revision!==x.revision||buildRevision!==x.buildRevision||project(x).stage!==stage)
  return invalid('مرحله، برد یا سابقه تغییر کرده است. سریال را دوباره بررسی کنید.');
 const row=project(x),now=new Date().toISOString();
 const stamp:Stamp={id:requestId,stage,at:now,by:u.name,result:b.result};
 const check:Check={...stamp,answers,flow:x.model==='SA10'?10:5,notes:b.notes.trim(),generation};
 const next=b.result==='pass'?(stage==='device'?'pack':'done'):stage;
 const first=stage==='device'?(b.result==='pass'?stamp:undefined):row.first;
 if(stage==='pack'&&first?.result!=='pass')invalid('تأیید بدنه لازم است.');
 if(stage==='pack'&&!(Date.parse(now)-Date.parse(first?.at||'')>=waitForPacking))
  invalid('ثبت کنترل کارتن حداقل پنج دقیقه پس از تأیید بدنه مجاز است.');
 const closing=next==='done'||b.result==='fail';
 const latestQc={reportId:requestId,verdict:b.result,by:u.name,actor:u.userId,at:now,serialQc:true,generation};
 const status=JSON.stringify({product:x.product,model:x.model,generation,buildRevision:buildRevision?buildRevision+1:0,
  stage:next,first,last:stamp,...(closing?{latestQc}:{})});
 const payload={serial,signature,check,next,actor:u.userId,model:x.model,product:x.product,version:1,firstId:first?.id};
 const snapshots=await captureForm(id,'quality.final',{deviceId:did,title:stepName[stamp.stage],values:answers,verdict:b.result,notes:check.notes},u,x.product,
  Object.keys(answers).map(key=>({key,label:titles[key],type:['pass','fail'].includes(answers[key])?'result':'text'})),
  [{label:'سریال دستگاه',value:serial},{label:'مرحلهٔ کنترل',value:stepName[stamp.stage]}]);
 const stmts=[
  db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
   SELECT ?,'flow_qc','{}',?,?,CASE WHEN EXISTS(SELECT 1 FROM (${source+eligible})
    WHERE serial=? AND generation=? AND revision=? AND buildRevision=? AND model=? AND product=?) THEN 1 ELSE 0 END`)
   .bind(id,u.userId,now,serial,generation,revision,buildRevision,x.model,x.product),
  db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'serial_qc_check',?,1,?,?)").bind(id,JSON.stringify(payload),now,now),
  db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'serial_qc',?,1,?,?)
   ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=revision+1,updated=excluded.updated`).bind(sid,status,now,now),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)")
   .bind(crypto.randomUUID(),u.userId,did,'serial_qc_'+stage,JSON.stringify(stamp),now)
 ];
 if(x.data){
  const build=JSON.parse(x.data);
  stmts.push(db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND type='build'")
   .bind(JSON.stringify({...build,...(next==='done'?{packagedAt:now,packagedBy:u.userId,state:'assembled'}:{}),serialQc:stamp,latestQc:closing?latestQc:null}),now,did,buildRevision));
  if(closing)stmts.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'finaltest',?,1,?,?)")
   .bind('serial-final:'+requestId,JSON.stringify({deviceId:did,buildRevision,assembler:build.assembler,...latestQc,notes:check.notes,cause:'unknown'}),now,now));
 }
 try{await db.batch([...stmts,...snapshots])}catch(e){
  const again=await replay();if(again)return again;
  if(/constraint|conflict/i.test(String(e)))invalid('وضعیت سریال تغییر کرد. دوباره بررسی کنید.');
  throw e;
 }
 return {check,stage:next};
}
