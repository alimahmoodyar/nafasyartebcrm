import {AccessError} from './authorization';
import {asciiDigits,suggestBatchNumber} from './batch-number';
import {reservedBatchCodes} from './batch-code-reservations';
import {warehouseAccess} from './material-flow';
import {postSemiBatch} from './line-semi';
import {scaled} from './production';
import {tehranDay} from './serials';
import type {Session} from './permissions';
import {acceptsStock,materialCategory} from './warehouse-receipt-policy';

const deny=(message:string,status=409):never=>{throw new AccessError(message,status)};
export function lineKeeper(u:Session,w:any){
 return !!(w?.data.active&&!w.data.deletedAt&&w.data.warehouseType==='production_line'&&
  !u.rolePreview&&!u.profileReview&&warehouseAccess(u,'line')&&
  (u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===w.id)));
}
const single=`NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material_warehouse' AND id<>?
 AND json_extract(data,'$.warehouseType')='production_line' AND json_extract(data,'$.active')=1 AND coalesce(json_extract(data,'$.deletedAt'),'')='')`;
const sessionId=(wid:string)=>'line-opening:'+wid;
export const lineOrigin='line_opening';
type Device={serial:string;productId:string;jobId:number;recordedAt:number;name:string;model:string;code:string;templateId:string|null};
// Only the production station writes board_station_jobs. A reservation, a sent file
// or a lab completion is never enough. Do not expose UID, board code or service keys.
const success=`SELECT j.body serial,s.product_id productId,j.id jobId,j.recorded_at recordedAt,
 coalesce(json_extract(p.payload,'$.name'),json_extract(r.payload,'$.name'),s.product_id) name,
 coalesce(json_extract(p.payload,'$.model'),json_extract(r.payload,'$.model'),'') model,
 coalesce(json_extract(p.payload,'$.code'),json_extract(r.payload,'$.code'),'') code,
 CASE WHEN upper(trim(json_extract(p.payload,'$.model'))) IN ('SA5','SA05','SA10') AND j.protocol='HN-SWD-2' AND length(j.activation_key)=32
 AND json_extract(r.payload,'$.serialGeneration')='HN-SWD-2' THEN 'serial-qc-v1'
 ELSE (SELECT id FROM quality_templates WHERE product_id=s.product_id ORDER BY version DESC LIMIT 1) END templateId
 FROM board_station_jobs j JOIN serial_reservations s ON s.serial=j.body
 JOIN serial_runs r ON r.id=s.run_id AND r.product_id=s.product_id
 JOIN records p ON p.kind='product' AND p.id=s.product_id
 WHERE j.recorded_at IS NOT NULL AND j.failure IS NULL AND j.code IS NOT NULL AND j.uid IS NOT NULL
 AND length(j.code)=10 AND length(trim(j.uid))=24 AND j.code NOT GLOB '*[^0-9]*'`;
const available=success+`
 AND NOT EXISTS(SELECT 1 FROM records WHERE id IN ('device:'||j.body,'distribution:device:'||j.body))
 AND j.body NOT IN (SELECT coalesce(trim(json_extract(payload,'$.code')),'') FROM records WHERE kind='device')
 AND NOT EXISTS(SELECT 1 FROM inventory_balances WHERE item_id='device:'||j.body)
 AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id IN ('device:'||j.body,'period-opening:'||json_array('serial',j.body)))
 AND NOT EXISTS(SELECT 1 FROM service_activations WHERE serial=j.body)`;
// A programmed serial is eligible for a first receipt only while the same
// approved board has no production sheet, opening entry, stock or activation.
const approvedStation=`SELECT v.*,q.revision,q.data qc FROM flow_entities q
 JOIN (${available}) v ON v.serial=substr(q.id,11)
 WHERE q.type='serial_qc' AND q.id='serial-qc:'||v.serial AND v.templateId='serial-qc-v1'
 AND json_extract(q.data,'$.stage')='done' AND json_extract(q.data,'$.buildRevision')=0
 AND json_extract(q.data,'$.latestQc.verdict')='pass' AND json_extract(q.data,'$.product')=v.productId
 AND json_extract(q.data,'$.model')=upper(trim(v.model))
 AND json_extract(q.data,'$.generation')=cast(v.jobId as text)||'-'||cast(v.recordedAt as text)`;
export type StationDevice=Device&{revision:number;qc:string};
export async function awaitsLineReceipt(db:D1Database,serial:string){
 return !!await db.prepare("SELECT 1 FROM ("+approvedStation+" AND q.id=?) LIMIT 1").bind('serial-qc:'+serial).first();
}
export async function waitingStation(db:D1Database,after='',serial=''){
 return (await db.prepare("SELECT serial,model,productId,revision FROM ("+approvedStation+") WHERE serial>? AND (?='' OR serial=?) ORDER BY serial LIMIT 51").bind(after,serial,serial)
  .all<Pick<StationDevice,'serial'|'model'|'productId'|'revision'>>()).results;
}
export async function approvedReceipt(db:D1Database,serial:string,revision:number,guard:Context['guard']){
 const query=approvedStation+' AND q.id=? AND q.revision=?',args=['serial-qc:'+serial,revision];
 const r=await db.prepare(query).bind(...args).first<StationDevice>();
 if(!r)throw new AccessError('سریال، برد یا تأیید بسته‌بندی تغییر کرده یا دستگاه قبلاً دریافت شده است. فهرست را تازه کنید.',409);
 guard('EXISTS('+query+')',...args);
 return r;
}
const snapshot=(db:D1Database,wid:string)=>db.prepare("SELECT id,json_extract(data,'$.incremental') incremental FROM flow_entities WHERE id=? AND type='period_opening'").bind(sessionId(wid)).first();
export async function linePage(db:D1Database,w:any,after:string){
 const session=await snapshot(db,w.id),started=!!session;
 const editable=!!w.data.periodOpening&&(!started||!!session?.incremental);
 if(!started&&!w.data.periodOpening)deny('ثبت ابتدای دوره بسته است.',403);
 if(after.length>100)deny('سریال صفحه معتبر نیست.',400);
 if(!await db.prepare('SELECT 1 WHERE '+single).bind(w.id).first())deny('پیش از شمارش، موجودی خطوط فعال باید از هم جدا شود.');
 const tracked=`SELECT substr(id,8) serial,json_extract(data,'$.productName') name,
 json_extract(data,'$.model') model,json_extract(data,'$.productId') productId,
 json_extract(data,'$.state') state, json_extract(data,'$.templateId') templateId,
 json_extract(data,'$.latestQc.verdict') verdict,json_extract(data,'$.lineReceived') received,json_extract(data,'$.openingNonconforming') nonconforming,NULL jobId,NULL recordedAt
 FROM flow_entities WHERE type='build' AND json_extract(data,'$.origin')='line_opening'
 AND json_extract(data,'$.openingWarehouse')=? AND id>? AND json_extract(data,'$.state') IN ('awaiting_line_assembly','assembled')`;
 const query=editable?db.prepare(`SELECT * FROM (${tracked} UNION ALL
 SELECT serial,name,model,productId,NULL,templateId,NULL,0,0,jobId,recordedAt FROM (${available}) WHERE serial>?) ORDER BY serial LIMIT 101`).bind(w.id,'device:'+after,after):
 db.prepare(tracked+' ORDER BY id LIMIT 101').bind(w.id,'device:'+after);
 const rows=(await query.all()).results;
 const posted=started&&!after?(await db.prepare(`SELECT json_extract(data,'$.itemId') itemId,json_extract(data,'$.name') name,json_extract(data,'$.code') code,
 json_extract(data,'$.quantity') quantity,json_extract(data,'$.held') held,json_extract(data,'$.nc') nc,json_extract(data,'$.unit') unit,
 json_extract(data,'$.serial') serial,json_extract(data,'$.semi') semi,json_extract(data,'$.completedBeforeCount') complete,
 json_extract(data,'$.openingNonconforming') blocked,json_extract(data,'$.at') at
 FROM flow_entities WHERE type='period_opening' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.kind') IN ('material','product') ORDER BY created DESC,id`).bind(w.id).all()).results:[];
 const semi=started&&!after?(await db.prepare(`SELECT json_extract(data,'$.itemId') itemId,json_extract(data,'$.name') name,json_extract(data,'$.unit') unit,
  json_extract(data,'$.quantity') quantity,json_extract(data,'$.pending') pending,json_extract(data,'$.holdCode') holdCode,
  json_extract(data,'$.readyCode') readyCode FROM flow_entities WHERE type='period_opening' AND json_extract(data,'$.warehouseId')=?
  AND json_extract(data,'$.semi')=1 ORDER BY name`).bind(w.id).all()).results:[];
 return {started,editable,posted,semi,serials:rows.slice(0,100),more:rows.length>100};
}
type Context={
 db:D1Database;w:any;u:Session;b:any;id:string;now:string;stmts:D1PreparedStatement[];
 guard:(sql:string,...args:any[])=>void;entry:(id:string,wh:string,q:number)=>void;
 get:(id:string,type:string)=>Promise<any>;put:(id:string,type:string,data:any,old?:any)=>void;
 event:(id:string,stage:string,data:any)=>void;
};
type Item={id:string;quantity:string;nc?:string;held?:string;semi?:boolean;revision?:number};
function amount(value:string){
 const raw=asciiDigits(value.trim()).replace('٫','.');
 if(!/^\d{1,9}(\.\d{1,3})?$/.test(raw))deny('مقدار شمارش معتبر نیست.',400);
 return Number(raw)===0?0:scaled(raw);
}
async function countParts(ctx:Context){
 const {db,w,b,id,now,u,guard,put,entry,stmts}=ctx;
 const rows:Item[]=b.parts;
 if(!Array.isArray(rows)||rows.length>500||rows.some(r=>!r||typeof r.id!=='string'||typeof r.quantity!=='string')||
  new Set(rows.map(r=>r.id)).size!==rows.length)deny('فهرست شمارش تکراری یا نامعتبر است.',400);
 if(!rows.length)return;
 const ids=JSON.stringify(rows.map(r=>r.id));
 const source=`SELECT f.id,f.revision,f.data FROM flow_entities f JOIN json_each(?) j ON j.value=f.id WHERE f.type='material'`;
 const materials=(await db.prepare(source).bind(ids).all<{id:string;revision:number;data:string}>()).results;
 if(materials.length!==rows.length)deny('یکی از کالاها پیدا نشد.');
 guard(`NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN flow_entities f ON f.id=json_extract(j.value,'$.id') WHERE f.revision IS NOT json_extract(j.value,'$.revision'))`,JSON.stringify(materials.map(({id,revision})=>({id,revision}))));
 const codes=await reservedBatchCodes(),day=tehranDay(),seen=new Set<string>();
 const held=`SELECT i.part_code code,sum(b.quantity) qty FROM inventory_balances b
  JOIN inventory_batches i ON i.batch_id=b.item_id WHERE (b.warehouse='line' OR b.warehouse LIKE 'worker:%')
  AND i.part_code IN (SELECT value FROM json_each(?)) GROUP BY i.part_code HAVING sum(b.quantity)>0 ORDER BY i.part_code`;
 const recorded="SELECT 1 FROM flow_entities WHERE type='period_opening' AND json_extract(data,'$.kind')='material' AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.itemId') IN (SELECT value FROM json_each(?))";
 if(await db.prepare(recorded).bind(w.id,ids).first())deny('حداقل یک قلم قبلاً ثبت شده است. فهرست را تازه کنید.');
 guard('NOT EXISTS('+recorded+')',w.id,ids);
 const inputs=JSON.stringify(materials.map(m=>JSON.parse(m.data).code));
 const balances=(await db.prepare(held).bind(inputs).all<{code:string;qty:number}>()).results;
 guard("(SELECT json_group_array(json_array(code,qty)) FROM ("+held+"))=?",inputs,JSON.stringify(balances.map(x=>[x.code,x.qty])));
 for(const part of rows){
  const m=materials.find(x=>x.id===part.id)!;
  const d=JSON.parse(m.data);
  if(!d.code||seen.has(d.code)||d.active===false||d.deletedAt||!acceptsStock(w.data,materialCategory(d)))deny('کالا تکراری است یا در این انبار مجاز نیست. '+d.name);
  seen.add(d.code);
  const semi=d.kind==='semi_finished';
  if(semi!==(part.semi===true)||(!semi&&part.held!==undefined)||semi&&(typeof part.held!=='string'||part.revision!==m.revision))deny('نوع یا شناسنامهٔ کالا تغییر کرده است. '+d.name);
  if(part.nc!==undefined&&typeof part.nc!=='string')deny('مقدار نامنطبق معتبر نیست.',400);
  const nc=amount(part.nc?.trim()||'0'),pending=semi?amount(part.held!):0;
  // The row form sends a physical total. The original start API sends the ready balance.
  const incremental=b.lineAction==='post_rows';
  const q=amount(part.quantity)-(incremental?pending+nc:0);
  if(q<0||incremental&&!q&&!pending&&!nc||!incremental&&nc)deny('مقدار نامنطبق و منتظر کیفیت را بررسی کنید.',400);
  if(d.unit==='عدد'&&(q%1000||pending%1000||nc%1000))deny('تعداد صحیح وارد کنید. '+d.name,400);
  const prior=balances.find(x=>x.code===d.code)?.qty||0;
  if(prior&&prior!==q)deny(d.name+' در خط یا جایگاه مانده دارد. پیش از شروع، اختلاف با شمارش را بررسی کنید.');
  let stockId='',extra={},ncId='';
  if(nc){
   const lot=await postSemiBatch(ctx,{materialId:part.id,partCode:d.code,name:d.name,unit:d.unit,warehouseId:w.id,actor:u.userId,operationId:id,quantity:nc,source:'opening_nc'},codes);
   ncId=lot.id;
   put('worker-nc:'+ncId,'worker_nonconforming',{batchId:ncId,warehouseId:w.id,origin:lineOrigin,quantity:nc,remaining:nc,state:'pending',
    reason:'موجودی آغازین خط · '+d.name+' · '+lot.code,history:[{mode:'period_opening',actor:u.userId,at:now}]});
  }
  if(semi){
   const data={materialId:part.id,partCode:d.code,name:d.name,unit:d.unit,warehouseId:w.id,actor:u.userId,operationId:id};
   const ready=!prior&&q?await postSemiBatch(ctx,{...data,quantity:q,source:'opening_ready'},codes):null;
   const hold=pending?await postSemiBatch(ctx,{...data,quantity:pending,source:'opening_hold'},codes):null;
   stockId=ready?.id||'';
   extra={semi:true,warehouseName:w.data.name,readyCode:ready?.code,holdId:hold?.id,holdCode:hold?.code,held:pending,pending,quality:[]};
  }else if(!prior&&q){
   const code=suggestBatchNumber(d.code,day,codes).code;
   codes.push(code);stockId='batch:'+code;
   const batch={partCode:d.code,part:d.name,unit:d.unit,code,date:day,quantity:String(q/1000),warehouseId:w.id,origin:'period_opening',lineOpeningId:id,status:'موجودی ابتدای دوره',batchScheme:'part-jalali-v1'};
   stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(stockId,JSON.stringify(batch),now),
    db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(stockId,d.code,d.unit,now));
   entry(stockId,'line',q);
  }
  put('period-opening:'+JSON.stringify(['material',w.id,part.id]),'period_opening',{...extra,nc,ncId,stockId,warehouseId:w.id,itemId:part.id,kind:'material',code:d.code,name:d.name,unit:d.unit,quantity:q,prior,serial:'',state:'posted',actor:u.userId,operationId:id,at:now});
 }
}

async function start(ctx:Context){
 const {db,w,b,id,now,u,guard,put,stmts}=ctx;
 const incremental=b.lineAction==='post_rows',session=await snapshot(db,w.id);
 if(!w.data.periodOpening||session&&(!incremental||!session.incremental))deny('این دوره بسته شده یا قبلاً شروع شده است.');
 const choices:{serial:string;productId:string;jobId:number;recordedAt:number;complete:boolean;blocked?:boolean}[]=b.decisions;
 if(!Array.isArray(choices)||choices.length>1500||choices.some(d=>!d||d.blocked!==undefined&&(!incremental||typeof d.blocked!=='boolean'||d.blocked&&!d.complete)||typeof d.serial!=='string'||typeof d.complete!=='boolean')||
  new Set(choices.map(d=>d.serial)).size!==choices.length)deny('برای هر سریال دقیقاً یک وضعیت تعیین کنید.',400);
 const selected=available+(incremental?' AND j.body IN (SELECT value FROM json_each(?))':'');
 const args=incremental?[JSON.stringify(choices.map(c=>c.serial))]:[];
 const rows=(await db.prepare(selected+' ORDER BY j.body LIMIT ?').bind(...args,choices.length+1).all<Device>()).results;
 if(!rows.length&&!b.parts?.length)deny('حداقل یک قلم یا سریال لازم است.',400);
 if(rows.length&&!acceptsStock(w.data,'finished'))deny('این انبار مجوز محصول نهایی ندارد.',403);
 const lookup=new Map(choices.map(x=>[x.serial,x]));
 if(rows.length!==choices.length||rows.some(r=>{
  const d=lookup.get(r.serial);return !d||d.productId!==r.productId||d.jobId!==r.jobId||d.recordedAt!==r.recordedAt;
 }))deny('فهرست پروگرام‌های موفق تغییر کرده است. دوباره بررسی کنید.');
 const set="(SELECT json_group_array(json_array(serial,productId,jobId,recordedAt,templateId)) FROM ("+selected+" ORDER BY j.body))";
 guard(set+'=?',...args,JSON.stringify(rows.map(d=>[d.serial,d.productId,d.jobId,d.recordedAt,d.templateId])));
 // Link station-only checks when the line records the completed unit. QC never creates stock.
 const serials=JSON.stringify(rows.filter(d=>d.templateId==='serial-qc-v1').map(r=>'serial-qc:'+r.serial));
 const tests="SELECT id,revision,data FROM flow_entities WHERE type='serial_qc' AND id IN (SELECT value FROM json_each(?)) ORDER BY id";
 const states=(await db.prepare(tests).bind(serials).all<{id:string;data:string;revision:number}>()).results;
 if(serials!=='[]')guard("(SELECT json_group_array(json_array(id,revision)) FROM ("+tests+"))=?",serials,JSON.stringify(states.map(r=>[r.id,r.revision])));
 const inspected=new Map(states.map(r=>[r.id,JSON.parse(r.data)]));
 await countParts(ctx);
 const source={origin:lineOrigin,warehouseId:w.id,openingWarehouse:w.id,operationId:id,actor:u.userId,at:now};
 if(!session)put(sessionId(w.id),'period_opening',{...source,incremental,kind:'line_session',semiQuality:true,state:'posted',count:rows.length});
 for(const r of rows){
  const complete=lookup.get(r.serial)!.complete;
  const did='device:'+r.serial;
  const qc=inspected.get('serial-qc:'+r.serial);
  const approved=complete&&!lookup.get(r.serial)!.blocked&&qc?.stage==='done'&&qc.buildRevision===0&&
   qc.product===r.productId&&qc.model===r.model.trim().toUpperCase()&&qc.generation===r.jobId+'-'+r.recordedAt&&qc.latestQc?.verdict==='pass';
  const trace={...source,openingNonconforming:!!lookup.get(r.serial)!.blocked,jobId:r.jobId,recordedAt:r.recordedAt,completedBeforeCount:complete};
  stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)")
   .bind(did,JSON.stringify({...trace,code:r.serial,product:r.productId,productName:r.name,productCode:r.code,model:r.model}),now));
  put(did,'build',{...trace,deviceId:did,productId:r.productId,productName:r.name,model:r.model,planId:'line-opening:'+r.serial,
   ...(approved?{latestQc:qc.latestQc,serialQc:qc.last,packagedAt:qc.last.at,packagedBy:qc.latestQc.actor}:{}),templateId:r.templateId,workflowVersion:3,materials:[],lineReceived:false,materialsConsumed:complete,
   state:complete?'assembled':'awaiting_line_assembly'});
  put('period-opening:'+JSON.stringify(['serial',r.serial]),'period_opening',{...trace,itemId:r.productId,kind:'product',serial:r.serial,code:r.code,name:r.name,unit:'دستگاه',quantity:complete?1000:0,stockId:did,state:complete?'assembled':'pending'});
 }
}

// Detect a direct BOM item repeated underneath a subassembly before issuing stock.
// Never infer that repeated materials are interchangeable or silently drop a line.
const overlap=`WITH RECURSIVE direct(code) AS (SELECT value FROM json_each(?)),
 latest AS (SELECT data,row_number() OVER (PARTITION BY json_extract(data,'$.materialId')
 ORDER BY CAST(json_extract(data,'$.version') AS INTEGER) DESC) rn FROM flow_entities WHERE type='semi_bom'),
 edges(parent,child) AS (SELECT json_extract(s.data,'$.code'),json_extract(j.value,'$.partCode')
 FROM latest s,json_each(s.data,'$.lines') j WHERE s.rn=1),
 nested(root,component) AS (SELECT code,child FROM direct JOIN edges ON parent=code
 UNION SELECT root,child FROM nested JOIN edges ON parent=component)
 SELECT root,component FROM nested JOIN direct ON component=code LIMIT 1`;
async function production(db:D1Database,wid:string,serial:string){
 const row=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='build'").bind('device:'+serial).first<{data:string}>();
 const d=row&&JSON.parse(row.data);
 if(!d||d.origin!==lineOrigin||d.openingWarehouse!==wid||d.state!=='awaiting_line_assembly'||d.materialsConsumed)deny('این دستگاه در انتظار تولید نیست.');
 return sharedLineParts(db,wid,d.productId);
}
export async function sharedLineParts(db:D1Database,wid:string,productId:string){
 const bom=await db.prepare(`SELECT b.id,b.version,b.lines FROM bom_versions b JOIN flow_entities e
  ON e.id='bom-effective:'||b.product_id AND e.type='bom_effectivity' AND json_extract(e.data,'$.bomId')=b.id WHERE b.product_id=?`).bind(productId).first<{id:string;version:number;lines:string}>();
 if(!bom)throw new AccessError('نسخهٔ قابل اجرای BOM این مدل را تضمین کیفیت باید مشخص کند.',409);
 const lines:{partCode:string;quantity:string;unit:string}[]=JSON.parse(bom.lines);
 if(!lines.length||new Set(lines.map(l=>l.partCode)).size!==lines.length)deny('ریز قطعات BOM نیاز به بررسی دارد.');
 const direct=JSON.stringify(lines.map(l=>l.partCode));
 const conflict=await db.prepare(overlap).bind(direct).first<{component:string;root:string}>();
 if(conflict)deny('کد '+conflict.component+' هم در دستگاه و هم در مجموعهٔ '+conflict.root+' آمده است. پیش از مصرف، BOM بررسی شود.');
 const query=`SELECT r.id,r.payload,b.quantity,json_extract(f.data,'$.expiry') expiry FROM inventory_balances b
  JOIN records r ON r.id=b.item_id AND r.kind='batch' JOIN inventory_batches i ON i.batch_id=r.id
  LEFT JOIN flow_entities f ON f.id=r.id AND f.type='receipt'
  WHERE b.warehouse='line' AND b.quantity>0 AND i.part_code IN (SELECT value FROM json_each(?))
  AND (json_extract(r.payload,'$.status')='تأیید' OR (json_extract(r.payload,'$.origin')='period_opening'
    AND json_extract(r.payload,'$.warehouseId')=? AND json_extract(r.payload,'$.status')='موجودی ابتدای دوره'))
  ORDER BY coalesce(json_extract(f.data,'$.day'),json_extract(r.payload,'$.date')),r.created,r.id`;
 const args=[direct,wid];
 const stock=(await db.prepare(query).bind(...args).all<{id:string;payload:string;quantity:number;expiry:string|null}>()).results;
 const materials:{batchId:string;partCode:string;name:string;unit:string;quantity:number;code:string;available:number}[]=[];
 const day=tehranDay();
 for(const l of lines){
  let need=scaled(l.quantity);
  for(const s of stock){
   if(!need)break;
   const p=JSON.parse(s.payload);
   if(p.partCode!==l.partCode||p.unit!==l.unit||s.expiry&&s.expiry<day||p.expiry&&p.expiry<day)continue;
   const quantity=Math.min(s.quantity,need);need-=quantity;
   materials.push({batchId:s.id,partCode:l.partCode,name:p.part,unit:l.unit,quantity,code:p.code,available:s.quantity});
  }
  if(need)deny('ماندهٔ قابل مصرف خط برای کد '+l.partCode+' کافی نیست. کسری '+String(need/1000)+' '+l.unit+' است. هیچ قطعه‌ای کسر نشد.');
 }
 const signature=JSON.stringify([bom.id,materials]);
 return {bom,lines,materials,signature,query,args,stock};
}
export async function previewLineConsumption(db:D1Database,wid:string,serial:string){
 const p=await production(db,wid,serial);
 return {materials:p.materials,version:p.bom.version,signature:p.signature};
}
export async function handleLineOpening(ctx:Context){
 const {db,w,u,b,id,now,guard,put,entry,get,event}=ctx;
 if(!lineKeeper(u,w))deny('دسترسی مسئول انبار خط لازم است.',403);
 if(!await db.prepare('SELECT 1 WHERE '+single).bind(w.id).first())deny('موجودی چند خط فعال مشترک است.');
 guard(single,w.id);
 if(b.lineAction==='start'||b.lineAction==='post_rows')return start(ctx);
 if(!['complete','link_qc'].includes(b.lineAction)||typeof b.serial!=='string'||!b.serial)deny('درخواست خط معتبر نیست.',400);
 const did='device:'+b.serial,old=await get(did,'build'),d=old.data;
 if(d.origin!==lineOrigin||d.openingWarehouse!==w.id||d.lineReceived)deny('سریال در این فهرست نیست.');
 const stillValid='EXISTS(SELECT 1 FROM ('+success+') WHERE serial=? AND productId=? AND jobId=?)';
 const keys=[b.serial,d.productId,d.jobId];
 if(!await db.prepare('SELECT 1 WHERE '+stillValid).bind(...keys).first())deny('رسید موفق پروگرام را بررسی کنید.');
 guard(stillValid,...keys);
 const templateId=d.templateId||(await db.prepare("SELECT templateId FROM ("+success+") WHERE serial=? AND productId=? AND jobId=? AND templateId='serial-qc-v1'").bind(...keys).first<{templateId:string}>())?.templateId||(await db.prepare('SELECT id FROM quality_templates WHERE product_id=? ORDER BY version DESC LIMIT 1').bind(d.productId).first<{id:string}>())?.id;
 if(!templateId)deny('ابتدا فرم کنترل کیفیت این مدل را تعریف کنید.');
 if(b.lineAction==='link_qc'){
  if(d.templateId||d.state!=='assembled')deny('وضعیت فرم تغییر کرده است.');
  put(did,'build',{...d,templateId},old);return;
 }
 const p=await production(db,w.id,b.serial);
 if(b.signature!==p.signature)deny('بچ یا مقدار مصرف تغییر کرده است. پیش‌نمایش را تازه کنید.');
 guardLineParts(guard,d.productId,p);
 for(const m of p.materials){
  entry(m.batchId,'line',-m.quantity);
  event(did,'مصرف قطعه',{batch:m.batchId,quantity:String(m.quantity/1000),operator:u.name,productionOrder:did});
 }
 put(did,'build',{...d,templateId,bomId:p.bom.id,bomSnapshot:p.lines,state:'assembled',materialsConsumed:true,
  materials:p.materials.map(({batchId,partCode,quantity})=>({batchId,partCode,quantity})),
  builtAt:now,builtBy:u.name,productionActor:u.userId,consumptionOperationId:id},old);
}

export function guardLineParts(guard:Context['guard'],productId:string,p:Awaited<ReturnType<typeof sharedLineParts>>){
 guard("EXISTS(SELECT 1 FROM flow_entities WHERE type='bom_effectivity' AND id=? AND json_extract(data,'$.bomId')=?)",'bom-effective:'+productId,p.bom.id);
 guard('NOT EXISTS('+overlap+')',p.args[0]);
 guard('(SELECT json_group_array(json_array(id,quantity,payload,expiry)) FROM ('+p.query+'))=?',...p.args,
  JSON.stringify(p.stock.map(r=>[r.id,r.quantity,r.payload,r.expiry])));
}
