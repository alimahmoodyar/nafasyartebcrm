import {materialCodes} from '@/lib/material-public-codes';
import {acceptsStock,materialCategory} from '@/lib/warehouse-receipt-policy';
import {storedMaterialPhoto,materialPhotoBytes,MAX_MATERIAL_PHOTOS,MAX_MATERIAL_PHOTO_BYTES,MAX_MATERIAL_THUMB_BYTES} from '@/lib/material-photos';
import {centralKeeperRoot} from '@/lib/warehouse-tree';
import {requireAccess,requireProfileAdmin,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {internalWarehouseUser} from '@/lib/permissions';
import {assistantRequest,centralHelper} from '@/lib/warehouse-assistance';
import {helperOpening,openingGuard,openingSelection} from '@/lib/helper-opening';
import {POST as production} from '../../production/route';
import {boundedBody} from '@/lib/firmware-storage';
import {scaled} from '@/lib/production';
import {validWarehouseLocation} from '@/lib/warehouse-floor';
import {tehranDay} from '@/lib/serials';
import * as movements from '../movements/route';
import {POST as receipt} from '../../flow/route';
import {POST as photo} from '../../material-photos/route';

const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function fail(message='دسترسی این عملیات را ندارید.',status=403):never{throw new AccessError(message,status)}
function str(v:unknown,max=200):string{
 if(typeof v!=='string'||!v.trim()||v.length>max)fail('اطلاعات فرم کامل یا معتبر نیست.',400);
 return v.trim();
}
const conflict=()=>fail('وضعیت تغییر کرده؛ دوباره بررسی کنید.',409);
const decode=(r:any)=>({...r,data:JSON.parse(r.data)});
async function context(){
 const u=await requireAccess();
 if(u.profileReview||u.rolePreview||!internalWarehouseUser(u))fail();
 const db=storage(),now=new Date().toISOString();
 const members=(await db.prepare("SELECT id,name,permissions,subject,revision FROM app_members WHERE status='active'").all()).results as any[];
 const me=members.find(m=>'local:'+m.id===u.userId||m.subject&&m.subject===u.userId||m.id===u.userId);
 if(!u.isAdmin&&!u.actingRole&&!me)fail();
 const ws=(await warehouseDirectory(undefined,members)).filter(w=>w.data.active&&!w.data.deletedAt);
 const helper=u.actingRole?u.actingRole.id==='central-store-helper'&&u.actingRole.warehouseId===centralKeeperRoot(ws)?.id?{warehouseId:u.actingRole.warehouseId,binding:null}:null:me?await centralHelper(db,me.id,ws):null;
 const list=ws.map(w=>({
  id:w.id,name:w.id===helper?.warehouseId?'انبار مرکزی':w.data.name,
  keeper:warehouseMember(u,w,'inventory'),helper:w.id===helper?.warehouseId
 })).filter(w=>w.keeper||w.helper);
 return {u,db,me,now,ws,helper,list};
}
type Context=Awaited<ReturnType<typeof context>>;
async function stock(c:Context,wid:string,request:Request){
 const res=await movements.GET(assistantRequest(new Request(new URL('/api/warehouse/movements',request.url)),c.u,wid));
 if(!res.ok)fail('دریافت موجودی ممکن نشد.',res.status);
 const data:any=await res.json();
 const items=data.stock.filter((s:any)=>s.warehouseId===wid);
 const incoming=data.transfers.filter((r:any)=>r.canReceive&&r.data.toWarehouseId===wid&&!r.data.officeRequest)
 .map(({id,data:d}:any)=>({id,name:d.name,code:d.code,quantity:d.quantity,unit:d.unit,kind:d.kind}));
 const catalog=(await c.db.prepare("SELECT id,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.unit') unit FROM flow_entities WHERE type='material' AND COALESCE(json_extract(data,'$.deletedAt'),'')='' ORDER BY code").all()).results;
 const pending=(await c.db.prepare("SELECT id,json_extract(data,'$.materialId') materialId,json_extract(data,'$.quantity') quantity,json_extract(data,'$.state') state FROM flow_entities WHERE type='receipt' AND json_extract(data,'$.quarantineWarehouseId')=? AND json_extract(data,'$.state') IN ('pending_qc','awaiting_qc_template','awaiting_relabel','awaiting_warehouse')").bind(wid).all()).results;
 const aliases=await materialCodes(c.db);
 return {items,incoming,catalog:catalog.map((m:any)=>aliases.project(m)),pending};
}
async function dossierCatalog(db:D1Database,w:any,desk=false){
 // Historical addresses belong to the label. Never use them to populate eligible bins.
 const deskHistory=desk?`,json_group_array(DISTINCT json_extract(payload,'$.openingLocation'))
   FILTER (WHERE json_type(payload,'$.openingLocation')='text' AND trim(json_extract(payload,'$.openingLocation'))<>'') bins`:'';
 const rows=await db.prepare(`WITH pictures AS (
 SELECT json_extract(data,'$.materialId') mid,count(*) n ${desk?",max(CASE WHEN json_extract(data,'$.thumbObjectKey') IS NOT NULL THEN created||'|'||id END) latest":""} FROM flow_entities
 WHERE type='material_photo' AND json_extract(data,'$.active')=1 GROUP BY 1),
 issued AS (SELECT json_extract(payload,'$.partCode') code,
 max(coalesce(json_extract(payload,'$.openingLocation'),'')='') unlocated${deskHistory} FROM records
 WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.warehouseId')=? GROUP BY 1)
 SELECT m.id,m.revision,json_extract(m.data,'$.code') code,json_extract(m.data,'$.name') name,
 json_extract(m.data,'$.unit') unit,json_extract(m.data,'$.accountingCode') accountingCode,
 json_extract(m.data,'$.kind') kind,json_extract(m.data,'$.stockCategory') stockCategory,
 (SELECT value FROM json_each(m.data,'$.defaultLocations') WHERE key=?) location,
 coalesce(p.n,0) photos,${desk?"substr(p.latest,instr(p.latest,'|')+1) deskPhoto,issued.bins issuedBins,": ""}issued.code IS NOT NULL issued, issued.unlocated FROM flow_entities m LEFT JOIN pictures p ON m.id=p.mid
 LEFT JOIN issued ON issued.code=json_extract(m.data,'$.code')
 WHERE m.type='material' AND coalesce(json_extract(m.data,'$.deletedAt'),'')='' ORDER BY code LIMIT 20001`).bind(w.id,w.id).all<any>();
 if(rows.results.length>20000)fail('فهرست بزرگ است. نمایش ناقص انجام نشد.',409);
 const aliases=await materialCodes(db);
 const catalog=rows.results.filter(r=>acceptsStock(w.data,materialCategory(r))).map(r=>aliases.project(r));
 if(!desk)return catalog;
 // Same positive, warehouse-scoped slots as the passport. No per-item fetches
 // or inference of a current address from a previously issued label.
 const slots=await db.prepare(`SELECT DISTINCT json_extract(r.data,'$.materialId') mid,
  CASE WHEN instr(s.location,'|') THEN substr(s.location,instr(s.location,'|')+1) ELSE s.location END bin
  FROM flow_slots s JOIN flow_entities r ON r.id=s.batch_id AND r.type='receipt'
  WHERE s.quantity>0 AND CASE WHEN instr(s.location,'|') THEN substr(s.location,1,instr(s.location,'|')-1)
   ELSE json_extract(r.data,'$.warehouseId') END=? ORDER BY mid,bin`).bind(w.id).all<{mid:string;bin:string}>();
 const occupied=new Map<string,string[]>();
 for(const {mid,bin} of slots.results){
  if(!bin)continue;
  if(!occupied.has(mid))occupied.set(mid,[]);
  occupied.get(mid)!.push(bin);
 }
 return catalog.map(({issuedBins,...m})=>({
  ...m,
  ...(occupied.has(m.id)?{occupied:occupied.get(m.id)}:{}),
  ...(issuedBins?{issuedBins:JSON.parse(issuedBins).sort()}:{}),
 }));
}
async function dossierMaterial(db:D1Database,w:any,id:string){
 const row=await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='material'").bind(id).first();
 if(!row)fail('شناسنامه در دسترس نیست.',404);
 const m=decode(row);
 if(m.data.deletedAt||!acceptsStock(w.data,materialCategory(m.data)))fail();
 return m;
}
async function dossierDetails(db:D1Database,w:any,params:URLSearchParams,keeper:boolean,actor:string){
 const m=await dossierMaterial(db,w,str(params.get('materialId')));
 if(params.has('thumb')){
  const img=await storedMaterialPhoto(str(params.get('thumb')));
  if(!img||img.data.materialId!==m.id)fail();
  if(!img.data.active){
   if(!img.data.pendingJob||!actor)fail();
   const job:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='warehouse_helper_job'").bind(img.data.pendingJob).first();
   const d=job&&JSON.parse(job.data);
   if(!d||d.state!=='pending'||d.warehouseId!==w.id||d.photoId!==img.id||(!keeper&&d.by!==actor))fail();
  }
  const full=params.get('full')==='1';
  if(full&&(!keeper||!actor))fail();
  return new Response(new Uint8Array(await materialPhotoBytes(img,!full)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}});
 }
 const photos=(await db.prepare("SELECT id FROM flow_entities WHERE type='material_photo' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.active')=1 ORDER BY created DESC LIMIT 20").bind(m.id).all()).results;
 const offset=Number(params.get('labelOffset')||0);
 if(!Number.isSafeInteger(offset)||offset<0)fail('صفحهٔ لیبل‌ها معتبر نیست.',400);
 const labels=(await db.prepare(`SELECT id,json_extract(payload,'$.code') code,json_extract(payload,'$.openingLocation') location,
 json_extract(payload,'$.manufacturerLot') manufacturerLot
 FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.partCode')=? AND json_extract(payload,'$.warehouseId')=? ORDER BY created DESC,id DESC LIMIT 21 OFFSET ?`).bind(m.data.code,w.id,offset).all()).results;
 const history={labels:labels.slice(0,20),moreLabels:labels.length>20};
 if(offset)return json({id:m.id,revision:m.revision,...history});
 // Only the current warehouse and the event responsible for its current default.
 const location=m.data.defaultLocations?.[w.id]||'';
 const last=Array.isArray(m.data.locationHistory)?[...m.data.locationHistory].reverse().find(h=>h.warehouseId===w.id):null;
 let placement;
 if(actor&&location&&last?.location===location){
  if(last.jobId){
   const row=await db.prepare(`SELECT json_extract(data,'$.byName') submittedBy,
    json_extract(data,'$.reviewerName') approvedBy,json_extract(data,'$.reviewedAt') approvedAt
    FROM flow_entities WHERE id=? AND type='warehouse_helper_job' AND json_extract(data,'$.kind')='dossier'
    AND json_extract(data,'$.state')='approved' AND json_extract(data,'$.materialId')=?
    AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.location')=?`)
    .bind(last.jobId,m.id,w.id,location).first();
   if(row)placement=row;
  }else placement={submittedBy:last.name,savedAt:last.at};
 }
 const slots=await db.prepare(`SELECT DISTINCT
  CASE WHEN instr(s.location,'|') THEN substr(s.location,instr(s.location,'|')+1) ELSE s.location END bin
  FROM flow_slots s JOIN flow_entities r ON r.id=s.batch_id AND r.type='receipt'
  WHERE s.quantity>0 AND json_extract(r.data,'$.materialId')=?
  AND CASE WHEN instr(s.location,'|') THEN substr(s.location,1,instr(s.location,'|')-1)
   ELSE json_extract(r.data,'$.warehouseId') END=? ORDER BY bin`).bind(m.id,w.id).all<{bin:string}>();
 return json({id:m.id,revision:m.revision,location,placement,occupied:slots.results.map(s=>s.bin).filter(Boolean),note:m.data.defaultLocationNotes?.[w.id]||'',
  description:m.data.warehouseDescriptions?.[w.id]||'',photos,...history});
}
// Bounded diagnostics. Never log the body, query, user, headers or raw error.
const nextWarning = new Map<string, number>();
async function observed(method:'GET'|'POST', run:()=>Promise<Response>){
 const report=(status:number)=>{
  try{
   const key=method+':'+status, now=Date.now();
   if((nextWarning.get(key)??0)>now)return;
   nextWarning.set(key,now+60000);
   console.warn(JSON.stringify({event:'warehouse_helpers_failure',method,status}));
  }catch{ /* Observability must not affect warehouse operations. */ }
 };
 try{
  const result=await run();
  if(result.status>=400)report(result.status);
  return result;
 }catch(error){report(500);throw error}
}
export async function GET(request:Request){return observed('GET',()=>readHelpers(request))}
async function readHelpers(request:Request){try{
 const params=new URL(request.url).searchParams;
 if(params.get('previewOpening')==='1'){
  await requireProfileAdmin();
  const user=await requireAccess();
  if(user.profileReview?.id!=='central-store-helper'||user.rolePreview||params.has('warehouseId'))fail();
  const central=centralKeeperRoot((await warehouseDirectory()).filter(w=>w.data.active&&!w.data.deletedAt));
  if(!central)fail('انبار مرکزی فعال پیدا نشد.',404);
  if(params.get('view')==='passport')return await dossierDetails(storage(),central,params,false,'');
  const queue=await helperOpening(storage(),central);
  return json({...params.get('view')==='dossier'?{catalog:await dossierCatalog(storage(),central)}:{},opening:queue?{items:queue.items,enabled:false,recent:[]}:null});
 }
 const c=await context(),wid=new URL(request.url).searchParams.get('warehouseId');
 const summary={accountId:c.u.userId,admin:c.u.isAdmin,warehouses:c.list};
 if(!wid)return json(summary);
 const role=c.list.find(w=>w.id===wid);if(!role)fail();
 if(new URL(request.url).searchParams.get('view')==='assign')fail();
 const w=c.ws.find(w=>w.id===wid)!;
 if(params.get('view')==='review'){
  // A single indexed read for the visible proposal. No catalog or stock reload while waiting.
  const row=await c.db.prepare(`SELECT revision FROM flow_entities WHERE id=? AND type='warehouse_helper_job'
   AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.kind')='dossier'
   AND json_extract(data,'$.state')='pending' AND (?=1 OR json_extract(data,'$.by')=?)`)
   .bind(str(params.get('jobId')),wid,role.keeper?1:0,c.u.userId).first<{revision:number}>();
  return json({revision:row?.revision??null});
 }
 if(params.get('view')==='passport')return await dossierDetails(c.db,w,params,role.keeper,c.u.userId);
 if(params.get('view')==='dossier'){
  const pending=(await c.db.prepare(`SELECT id,revision,data FROM flow_entities WHERE type='warehouse_helper_job'
    AND json_extract(data,'$.warehouseId')=? AND json_extract(data,'$.kind')='dossier'
    AND json_extract(data,'$.state')='pending' AND (?=1 OR json_extract(data,'$.by')=?)`)
    .bind(wid,role.keeper?1:0,c.u.userId).all<any>()).results.map(row=>{
     const d=JSON.parse(row.data);
     return {id:row.id,revision:row.revision,materialId:d.materialId,materialRevision:d.materialRevision,byName:d.byName,location:d.location,note:d.note,description:d.description,photoId:d.photoId,canReview:!!role.keeper&&d.by!==c.u.userId&&(!d.memberId||d.memberId!==c.me?.id)};
    });
  const returned=(await c.db.prepare(`WITH ranked AS (
   SELECT json_extract(data,'$.materialId') materialId,json_extract(data,'$.state') state,
   row_number() OVER (PARTITION BY json_extract(data,'$.materialId') ORDER BY updated DESC,id DESC) n
   FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.warehouseId')=?
   AND json_extract(data,'$.kind')='dossier' AND (?=1 OR json_extract(data,'$.by')=?))
   SELECT materialId FROM ranked WHERE n=1 AND state='returned'`)
   .bind(wid,role.keeper?1:0,c.u.userId).all<{materialId:string}>()).results.map(r=>r.materialId);
  const desk=params.get('desk')==='1'&&!!role.keeper;
  return json({returned,catalog:await dossierCatalog(c.db,w,desk),opening:await helperOpening(c.db,w),pending,locations:w.data.locations||[],keeper:!!role.keeper});
 }
 const team={...summary,keepers:w.inventoryMembers.map((m:any)=>m.name)};
 const work=(await c.db.prepare("SELECT * FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.warehouseId')=? ORDER BY updated DESC").bind(wid).all()).results.map(decode)
 .filter(j=>role.keeper||j.data.by===c.u.userId)
 .map(({id,revision,data:d})=>({id,revision,...d,own:d.by===c.u.userId,canReview:d.state==='pending'&&role.keeper&&d.by!==c.u.userId&&d.memberId!==c.me?.id}));
 return json({...team,work,opening:await helperOpening(c.db,w),locations:w.data.locations||[],destinations:c.ws.filter(w=>w.id!==wid).map(w=>({id:w.id,name:w.data.name})),
 ...await stock(c,wid,request)});
 }catch(e){return accessResponse(e)||jsonError()}}
const jsonError=()=>Response.json({error:'عملیات انجام نشد. فهرست را تازه کنید.'},{status:409});
export async function POST(request:Request){return observed('POST',()=>writeHelpers(request))}
async function writeHelpers(request:Request){try{
 checkOrigin(request);
 // Keep the validated public origin and IIS forwarding context on nested POSTs.
 // The target handlers independently recheck the same origin.
 const originHeaders:Record<string,string>={origin:request.headers.get('origin')!};
 for(const key of ['x-forwarded-host','x-forwarded-proto']){
  const value=request.headers.get(key);
  if(value)originHeaders[key]=value;
 }
 const c=await context(),{u,db,now,me}=c;
 const q=new URL(request.url).searchParams,upload=q.get('photo')==='1';
 const withImage=upload&&q.get('dossier')==='1';
 let photoRequest=request,proposal:any;
 if(withImage){
  const ct=request.headers.get('content-type')||'';
  if(!ct.startsWith('multipart/form-data;'))fail('فرم تصویر معتبر نیست.',400);
  const bytes=await boundedBody(request,MAX_MATERIAL_PHOTO_BYTES+MAX_MATERIAL_THUMB_BYTES+20000);
  const form=await new Response(bytes,{headers:{'Content-Type':ct}}).formData();
  proposal=JSON.parse(str(form.get('change'),10000));
  if(proposal.mode!=='dossier'||form.get('confirmed')!=='true')fail();
  const target=new URL(request.url);
  target.searchParams.set('materialId',str(proposal.materialId));
  target.searchParams.set('requestId',str(proposal.id));
  photoRequest=new Request(target,{method:'POST',headers:originHeaders,body:form});
 }
 const b=withImage?proposal:upload?{mode:'photo',warehouseId:q.get('warehouseId'),id:q.get('requestId'),materialId:q.get('materialId'),confirmed:true}:JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
 const wid=str(b.warehouseId),id=str(b.id),w=c.ws.find(w=>w.id===wid),role=c.list.find(r=>r.id===wid);
 if(!w||!role||!upload&&b.mode==='photo')fail();
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||b.confirmed!==true)fail('تأیید صریح عملیات لازم است.',400);
 const commit:D1PreparedStatement[]=[];
 const guard=(sql:string,...args:any[])=>commit.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id));
 const check=(r:any)=>guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?)',r.id,r.type,r.revision);
 check(w);
 const activeMember=(m:any)=>guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND revision=?)",m.id,m.revision);
 if(!u.isAdmin&&!u.actingRole)activeMember(me);
 const save=(key:string,type:string,data:any,old?:any)=>{
  if(old){check(old);commit.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=? AND revision=?').bind(JSON.stringify(data),now,key,type,old.revision))}
  else commit.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(key,type,JSON.stringify(data),now,now));
  commit.push(db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,key,'warehouse_helper_'+b.mode,JSON.stringify(data),now));
 };
 const finish=async()=>{await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'warehouse_helper',?,?,?,1)").bind(id,JSON.stringify(b),u.userId,now),...commit]);return json({saved:true})};
 const review=['approve','return'].includes(b.mode);
 if(b.mode==='assign'||review&&!role.keeper)fail();
 if(!role.keeper){
  if(!c.helper||c.helper.warehouseId!==wid)fail();
  if(c.helper.binding)check(c.helper.binding);
 }
 const actor={by:u.userId,memberId:me?.id||'',byName:u.name,at:now,warehouseId:wid};
 async function applyDossier(change:any,jobId?:string){
  const m=await dossierMaterial(db,w,str(change.materialId));
  if(change.materialRevision!==m.revision)conflict();
  const location=change.location;
  const next={...m.data};
  if(location!==undefined){
   if(!validWarehouseLocation(location,w.data.locations||[]))fail('محل انتخابی متعلق به این انبار نیست.',400);
   next.defaultLocations={...next.defaultLocations,[wid]:location};
   next.defaultLocationNotes={...next.defaultLocationNotes,[wid]:change.note};
   next.locationHistory=[...(next.locationHistory||[]),{warehouseId:wid,location,note:change.note,actor:u.userId,name:u.name,at:now,jobId}];
  }
  if(change.description!==undefined)next.warehouseDescriptions={...next.warehouseDescriptions,[wid]:change.description};
  if(jobId&&change.photoId){
   const image=await storedMaterialPhoto(change.photoId);
   if(!image||image.data.active||image.data.pendingJob!==jobId||image.data.materialId!==m.id)conflict();
   guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='material_photo' AND revision=?)",image.id,image.revision);
   guard("(SELECT COUNT(*) FROM flow_entities WHERE type='material_photo' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.active')=1)<?",m.id,MAX_MATERIAL_PHOTOS);
   commit.push(db.prepare("UPDATE flow_entities SET data=json_remove(json_set(data,'$.active',json('true')),'$.pendingJob'),updated=?,revision=revision+1 WHERE id=? AND type='material_photo'").bind(now,image.id));
  }
  save(m.id,'material',next,m);
 }
 if(b.mode==='dossier'){
  const m=await dossierMaterial(db,w,str(b.materialId));
  if(m.revision!==b.revision)conflict();
  const change:any={materialId:m.id,materialRevision:m.revision,title:m.data.code+' · '+m.data.name};
  if(b.location!==undefined){
   change.location=str(b.location,100);
   if(!validWarehouseLocation(change.location,w.data.locations||[]))fail('محل انتخابی معتبر نیست.',400);
   change.note=b.note?str(b.note,500):'';
  }
  if(b.description!==undefined)change.description=b.description?str(b.description,500):'';
  if(!withImage&&change.location===undefined&&change.description===undefined)fail('تغییری ثبت نشده است.',400);
  if(withImage)change.photoId='material-photo:'+id;
  const jobId='wh-job:'+id;
  if(role.keeper)await applyDossier(change);
  else{
   check(m);
   guard("NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='warehouse_helper_job' AND json_extract(data,'$.kind')='dossier' AND json_extract(data,'$.state')='pending' AND json_extract(data,'$.materialId')=? AND json_extract(data,'$.warehouseId')=?)",m.id,wid);
   save(jobId,'warehouse_helper_job',{...actor,...change,kind:'dossier',state:'pending'});
  }
  if(withImage)return photo(assistantRequest(photoRequest,u,wid,commit,role.keeper?undefined:jobId));
  return finish();
 }
 if(b.mode==='opening_labels'){
  const materialId=str(b.materialId);
  const additionalLot=b.additionalLot===true;
  if(!Array.isArray(b.locations)||!b.locations.length||b.locations.length>(additionalLot?1:20))fail('محل ثبت‌شده را انتخاب کنید.',400);
  const allowed=await openingSelection(db,w,materialId,additionalLot);
  if(!allowed)fail('لیبل‌گذاری آغازین در این انبار باز نیست.',409);
  if(!allowed.length)fail('وضعیت صدور این کالا تغییر کرده است. لیبل‌های قبلی را در شناسنامه بررسی کنید.',409);
  const locations=b.locations.map((v:any)=>{
   const location=str(v?.location,100);
   if(!allowed.includes(location))fail('محل برای این نوع صدور در دسترس نیست. شناسنامه و لیبل‌های قبلی را بررسی کنید.',400);
   const manufacturerLot=v.manufacturerLot?str(v.manufacturerLot,200):'';
   if(additionalLot&&!manufacturerLot)fail('برای لات دیگر، شمارهٔ لات سازنده لازم است.',400);
   return {warehouseId:wid,location,manufacturerLot};
  });
  guard(openingGuard,wid,wid,wid,materialId,Number(additionalLot),JSON.stringify(locations.map((v:{location:string})=>v.location)),locations.length);
  const next=new Request(request.url,{method:'POST',headers:{...originHeaders,'Content-Type':'application/json'},
   body:JSON.stringify({id,confirmed:true,mode:'opening_labels',materialId,locations})});
  return production(assistantRequest(next,u,wid,commit));
 }
 if(upload){
  const materialId=str(b.materialId);
  const linked="EXISTS(SELECT 1 FROM flow_entities r LEFT JOIN flow_slots s ON s.batch_id=r.id AND s.quantity>0 WHERE r.type='receipt' AND json_extract(r.data,'$.materialId')=? AND (CASE WHEN instr(s.location,'|')>0 THEN substr(s.location,1,instr(s.location,'|')-1) WHEN s.location IS NOT NULL THEN json_extract(r.data,'$.warehouseId') WHEN json_extract(r.data,'$.state') IN ('pending_qc','awaiting_qc_template','awaiting_relabel','awaiting_warehouse') THEN json_extract(r.data,'$.quarantineWarehouseId') END)=?)";
  if(!await db.prepare('SELECT 1 WHERE '+linked).bind(materialId,wid).first())fail();
  guard(linked,materialId,wid);
  save('wh-job:'+id,'warehouse_helper_job',{...actor,kind:'photo',materialId,state:'done'});
  return photo(assistantRequest(request,u,wid,commit));
 }
 let action:any;
 if(review){
  const row=await db.prepare("SELECT * FROM flow_entities WHERE id=? AND type='warehouse_helper_job'").bind(str(b.jobId)).first();
  if(!row)fail();
  const job=decode(row),d=job.data;
  if(d.warehouseId!==wid||d.by===u.userId||d.memberId&&d.memberId===me?.id)fail();
  if(d.state!=='pending'||job.revision!==b.revision)conflict();
  const back=b.mode==='return';
  save(job.id,job.type,{...d,state:back?'returned':'approved',reviewer:u.userId,reviewerName:u.name,acting:!!u.actingRole,...(u.actingRole?{reviewerRole:u.actingRole.id,reviewerAdmin:true}:{}),reviewedAt:now,feedback:back?str(b.feedback,500):'',operationId:id},job);
  if(back||['count','discrepancy'].includes(d.kind))return finish();
  if(d.kind==='dossier'){await applyDossier(d,job.id);return finish()}
  action=d.action;
  if(!action||!['send','receive','receipt'].includes(action.mode))fail();
 }else{
  if(b.mode!=='submit')fail();
  const kind=str(b.kind),notes=b.notes?str(b.notes,500):'';
  const data=await stock(c,wid,request),item=data.items.find((s:any)=>s.key===b.key);
  let title='',unit='',quantity='',location='',destination='';
  const qty=()=>{const v=str(b.quantity,24);scaled(v);return v};
  if(kind==='receipt'){
   const material:any=data.catalog.find((m:any)=>m.id===b.materialId);if(!material)fail('کالا را انتخاب کنید.',400);
   title=material.code+' · '+material.name;unit=material.unit;quantity=qty();
   action={mode:kind,materialId:material.id,warehouseId:wid,quantity,day:b.day?str(b.day,10):tehranDay(),expiry:b.expiry?str(b.expiry,10):'',receiptVersion:2};
  }else if(kind==='receive'){
   const t=data.incoming.find((t:any)=>t.id===b.transferId);if(!t)conflict();
   title=t.code+' · '+t.name;quantity=String(t.quantity/1000);unit=t.unit;
   location=t.kind==='batch'?str(b.location,100):'';
   action={mode:kind,transferId:t.id,location};
  }else if(kind==='discrepancy'){
   title=str(b.notes,500);
   if(item)title=item.code+' · '+item.name;
  }else{
   if(!item||!['relocate','send','count'].includes(kind))fail('ردیف موجودی معتبر انتخاب کنید.',400);
   title=item.code+' · '+item.name;unit=item.unit;
   quantity=kind==='count'&&b.quantity==='0'?'0':kind!=='count'&&item.kind==='device'?'1':qty();
   if(kind!=='count'){
    if(scaled(quantity)>item.quantity)conflict();
    action={mode:kind,fromWarehouseId:wid,itemId:item.itemId,sourceLocation:item.location,quantity,notes};
    if(kind==='send'){
     const dest=c.ws.find(x=>x.id===b.toWarehouseId&&x.id!==wid);
     if(!dest)fail('مقصد را انتخاب کنید.',400);
     destination=dest.data.name;action.toWarehouseId=dest.id;
    }else{
     if(item.kind!=='batch')fail('جانمایی برای بچ است.',400);
     action.location=location=str(b.location,100);
    }
   }
  }
  if(location&&!validWarehouseLocation(location,w.data.locations||[]))fail('محل انبار معتبر نیست.',400);
  const immediate=kind==='relocate';
  save('wh-job:'+id,'warehouse_helper_job',{...actor,title,unit,quantity,kind,notes,location,destination,action,
   itemId:item?.itemId,sourceLocation:item?.location,state:immediate?'done':'pending'});
  if(!immediate)return finish();
 }
 // Construct the exact previously submitted operation. No reviewer-supplied payload is forwarded.
 const next=new Request(request.url,{method:'POST',headers:{...originHeaders,'Content-Type':'application/json'},body:JSON.stringify({...action,id,confirmed:true})});
 const scoped=assistantRequest(next,u,wid,commit);
 return action.mode==='receipt'?receipt(scoped):movements.POST(scoped);
 }catch(e){return accessResponse(e)||jsonError()}}
