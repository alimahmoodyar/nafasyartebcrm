import {AccessError} from './authorization';
import {isIsoDay,latinDigits,localDay,solarParts} from './persian-date';
import {storedAccessPermissions,type Session} from './permissions';
import {financialWorkflowRole} from './financial-workflow-roles';
import {trainingContext} from './training-context';
import {premisesId} from './treasury-obligations-contract';
import {assetActor,assetMemberGuard,assetMembers} from './assets';
import {storage} from './storage';
import {premisesOwnership,premisesUses} from './premises-contract';

const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const clean=(value:unknown,max=200)=>typeof value==='string'&&value.length<=max?value.trim():fail('اطلاعات متنی معتبر وارد کنید.');
function area(value:unknown,label:string){
 const amount=latinDigits(clean(value??'',24)).replace('٫','.');
 if(amount&&!/^\d{1,9}(\.\d{1,2})?$/.test(amount))fail(label+' باید عدد غیرمنفی با حداکثر دو رقم اعشار باشد.');
 return amount;
}

export async function premisesAccess(user:Session){
 const members=await assetMembers();
 const actor=await assetActor(user,members);
 if(!actor.custodian||user.profileReview&&user.profileReview.id!=='custodian')
  fail('دسترسی اموال‌دار لازم است.',403);
 return members;
}

export async function premisesReadAccess(user:Session){
 const members=await assetMembers();
 const director=(user.actingRole||user.profileReview)?.id==='finance-director';
 const isManager=(permissions:Session['permissions'])=>financialWorkflowRole(permissions,'',[],'manager')&&
  !permissions.salesRoles?.includes('agent')&&!permissions.serviceRoles?.includes('agent');
 if(director&&!trainingContext.getStore()&&isManager(user.permissions))return {canEdit:false};
 const actor=await assetActor(user,members);
 if(actor.custodian&&(!user.profileReview||user.profileReview.id==='custodian'))return {canEdit:true};
 const member=members.find(m=>m.id===actor.id&&m.status==='active');
 if(!user.profileReview&&member&&isManager(user.permissions)&&isManager(storedAccessPermissions(member.permissions)))return {canEdit:false};
 return fail('دسترسی اموال‌دار یا مدیر مالی لازم است.',403);
}

export async function readPremises(user:Session){
 return (await premisesWorkspace(user)).rows;
}
export async function premisesWorkspace(user:Session){
 const {canEdit}=await premisesReadAccess(user);
 const db=storage();
 const [links,records,documents]=await Promise.all([
  db.prepare(`SELECT type,json_extract(data,'$.propertyId') AS propertyId,json_extract(data,'$.locationId') AS locationId,
   json_extract(data,'$.state') AS state,json_extract(data,'$.title') AS title,json_extract(data,'$.reference') AS reference,
   json_extract(data,'$.from') AS startDay,json_extract(data,'$.to') AS endDay,json_extract(data,'$.number') AS number
   FROM flow_entities WHERE type IN ('treasury_subscription','treasury_rent') ORDER BY created DESC`).all<{
   type:string;propertyId:string;locationId:string;state:string;title:string;reference:string;startDay:string;endDay:string;number:string}>(),
  db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='treasury_property' AND json_extract(data,'$.registry')=1 ORDER BY json_extract(data,'$.title'),id").all(),
  db.prepare("SELECT id,json_extract(data,'$.placeId') AS placeId,json_extract(data,'$.filename') AS filename FROM flow_entities WHERE type='premises_document' ORDER BY created,id").all<{id:string;placeId:string;filename:string}>(),
 ]);
 const byPlace=new Map<string,{id:string;filename:string}[]>();
 for(const {id,placeId,filename} of documents.results){
  const files=byPlace.get(placeId)||[];
  files.push({id,filename});
  byPlace.set(placeId,files);
 }
 const linked=new Map<string,typeof links.results>();
 for(const link of links.results){
  const key=link.type==='treasury_rent'?link.propertyId:premisesId(link.locationId||'');
  if(!key)continue;
  const list=linked.get(key)||[];
  list.push(link);linked.set(key,list);
 }
 return {canEdit,rows:records.results.map((row:any)=>({...row,data:JSON.parse(row.data),documents:byPlace.get(row.id)||[],links:linked.get(row.id)||[]}))};
}

export async function savePremises(user:Session,input:any){
 const members=await premisesAccess(user),db=storage();
 const title=clean(input.title),address=clean(input.address||'',500),day=localDay();
 const requestedUses=input.usages??[input.usage];
 if(!Array.isArray(requestedUses)||!requestedUses.length||requestedUses.length>Object.keys(premisesUses).length||
  requestedUses.some(usage=>typeof usage!=='string'||!Object.hasOwn(premisesUses,usage)))fail('حداقل یک کاربری معتبر انتخاب کنید.');
 const usages=[...new Set<string>(requestedUses)];
 if(!title||!address||!Object.hasOwn(premisesOwnership,input.ownership)||
  !['active','inactive'].includes(input.state)||!isIsoDay(day))fail('عنوان، نشانی، کاربرد و وضعیت محل را تکمیل کنید.');
 const id=input.id?clean(input.id):'premises:'+crypto.randomUUID();
 const rows=(await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='treasury_property' AND json_extract(data,'$.registry')=1").all()).results
  .map((row:any)=>({...row,data:JSON.parse(row.data)}));
 const old=rows.find(row=>row.id===id),parentId=old?.data.parentId||'';
 if(input.id&&(!old||input.revision!==old.revision))fail('اطلاعات محل تغییر کرده است. صفحه را تازه کنید.',409);
 if(input.state==='inactive'&&rows.some(row=>row.data.parentId===id&&row.data.state==='active'))
  fail('ابتدا وضعیت واحدهای زیرمجموعه را مشخص کنید.',409);
 if(old?.data.effectiveDay&&day<old.data.effectiveDay)fail('تاریخ اثر قبل از آخرین تغییر است.');
 const leased=input.ownership==='leased';
 const parcel=clean((leased?undefined:input.parcel)??old?.data.parcel??'',100);
 const deed=clean((leased?undefined:input.deed)??old?.data.deed??'',100);
 const constructionYear=latinDigits(clean((leased?undefined:input.constructionYear)??old?.data.constructionYear??'',4));
 if(!leased&&constructionYear&&(!/^\d{4}$/.test(constructionYear)||Number(constructionYear)<1000||Number(constructionYear)>solarParts(day).year))
  fail('سال ساخت شمسی معتبر وارد کنید.');
 const acquisitionDay=clean((leased?undefined:input.acquisitionDay)??old?.data.acquisitionDay??'',10);
 if(!leased&&acquisitionDay&&(!isIsoDay(acquisitionDay)||acquisitionDay>day))fail('تاریخ تملک معتبر وارد کنید.');
 const landArea=area(input.landArea??old?.data.landArea,'مساحت زمین');
 const buildingArea=area(input.buildingArea??old?.data.buildingArea,'زیربنا');
 const location=old?.data.title===title&&old.data.location?old.data.location:title;
 const data={...old?.data,registry:1,title,caption:title,parentId,address,usages,ownership:input.ownership,
  kind:old?.data.kind||'site',state:input.state,effectiveDay:day,location,deed,parcel,constructionYear,acquisitionDay,landArea,buildingArea};
 const constraints:string[]=[];
 if(old&&(input.state==='inactive'||old.data.ownership!==input.ownership)){
  constraints.push("(type='treasury_rent' AND json_extract(data,'$.propertyId')=? AND json_extract(data,'$.state') IN ('review','active','approved'))");
  if(input.state==='inactive')constraints.push(
   "(type='treasury_subscription' AND json_extract(data,'$.locationId')=? AND json_extract(data,'$.state')='active')",
   "(type='asset_item' AND json_extract(data,'$.premisesId')=? AND json_extract(data,'$.premisesCustody')=json_extract(data,'$.custodyId'))");
 }
 const conflict=constraints.join(' OR '),args=constraints.map(()=>id);
 if(conflict&&await db.prepare("SELECT 1 FROM flow_entities WHERE "+conflict+" LIMIT 1").bind(...args).first())
  fail('ابتدا قرارداد جاری، اشتراک فعال یا اموال مستقر را تعیین تکلیف کنید.',409);
 const now=new Date().toISOString(),op=crypto.randomUUID();
 await db.batch([
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) SELECT ?,'premises',?,?,?,CASE WHEN "+
   "(SELECT COUNT(*) FROM flow_entities WHERE type='treasury_property' AND json_extract(data,'$.registry')=1)=?"+
   " AND (SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE type='treasury_property' AND json_extract(data,'$.registry')=1)=?"+
   " AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE id<>? AND type='treasury_property' AND json_extract(data,'$.registry')=1"+
   " AND COALESCE(json_extract(data,'$.parentId'),'')=? AND json_extract(data,'$.title')=?) THEN 1 ELSE 0 END")
   .bind(op,JSON.stringify({id,day}),user.userId,now,rows.length,rows.reduce((sum,row)=>sum+row.revision,0),id,parentId,title),
  assetMemberGuard(db,op,members),
  ...(conflict?[db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE "+conflict+") THEN 0 ELSE guard END WHERE id=?").bind(...args,op)]:[]),
  old?db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?").bind(JSON.stringify(data),now,id):
   db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_property',?,1,?,?)").bind(id,JSON.stringify(data),now,now),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'premises',?,?)").bind(op,user.userId,id,JSON.stringify(data),now),
 ]);
 return {id};
}

export async function premisesDetails(user:Session,placeId:string){
 await premisesReadAccess(user);
 const db=storage();
 const [assets,history]=await Promise.all([
  db.prepare(`SELECT json_extract(data,'$.code') AS code,json_extract(data,'$.name') AS name
   FROM flow_entities WHERE type='asset_item' AND json_extract(data,'$.premisesId')=?
    AND json_extract(data,'$.premisesCustody')=json_extract(data,'$.custodyId') ORDER BY code`).bind(placeId).all(),
  db.prepare(`SELECT at,action,json_extract(after,'$.title') AS title,json_extract(after,'$.state') AS state,
   json_extract(after,'$.ownership') AS ownership,json_extract(after,'$.filename') AS filename,json_extract(after,'$.code') AS code
   FROM access_audit WHERE target=? AND action IN ('premises','premises_document_upload','premises_attach','premises_detach') ORDER BY at DESC`).bind(placeId).all(),
 ]);
 return {assets:assets.results,history:history.results};
}

// A handover changes custodyId. A prior placement must never follow the item to its next holder.
export async function placeAsset(user:Session,input:any){
 const members=await premisesAccess(user),db=storage(),place=clean(input.place),code=clean(input.code,80).toUpperCase();
 const detach=input.mode==='detach',op=crypto.randomUUID(),now=new Date().toISOString();
 const item=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='asset_item' AND json_extract(data,'$.code')=?").bind(code).first<{id:string;revision:number;data:string}>();
 if(!item)return fail('کد اموال پیدا نشد.',404);
 const d=JSON.parse(item.data),current=d.premisesCustody===d.custodyId?d.premisesId:'';
 if(!d.custodyId||!place||(detach?current!==place:!!current))fail('محل استقرار را بررسی کنید. برای جابه‌جایی ابتدا اتصال قبلی را بردارید.',409);
 const mode=detach?'premises_detach':'premises_attach',payload=JSON.stringify({code,place});
 await db.batch([
  db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) SELECT ?,?,?,?,?,CASE WHEN
   EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='treasury_property' AND json_extract(data,'$.registry')=1 AND json_extract(data,'$.state')='active')
   AND EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='asset_item' AND revision=?) THEN 1 ELSE 0 END`)
   .bind(op,mode,payload,user.userId,now,place,item.id,item.revision),
  assetMemberGuard(db,op,members),
  db.prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?")
   .bind(JSON.stringify({...d,premisesId:detach?undefined:place,premisesCustody:detach?undefined:d.custodyId}),now,item.id),
  db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)").bind(op,user.userId,place,mode,payload,now),
 ]);
 return {id:place};
}
