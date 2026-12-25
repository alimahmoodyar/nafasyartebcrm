import {AccessError} from './authorization';
import {suggestBatchNumber} from './batch-number';
import {reservedBatchCodes} from './batch-code-reservations';
import {warehouseAccess} from './material-flow';
import {storageLocation} from './material-warehouses';
import {tehranDay} from './serials';
import type {Session} from './permissions';
import {isFloorLocation,validWarehouseLocation} from './warehouse-floor';
import {isCentralWarehouseRoot} from './warehouse-tree';
import {acceptsStock,materialCategory} from './warehouse-receipt-policy';
import {openingChange} from './central-opening-count';

const deny=(message:string,status=409):never=>{throw new AccessError(message,status)};
export function centralKeeper(u:Session,w:any){
 return isCentralWarehouseRoot(w)&&w.data.active&&!w.data.deletedAt&&w.data.warehouseType==='storage'&&
  warehouseAccess(u,'raw')&&!u.profileReview&&!u.rolePreview&&
  (u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.warehouseId===w.id&&g.role==='inventory'));
}
export const centralScrap=(wid:string)=>'central_scrap:'+wid;
const openingKey=(wid:string,id:string)=>'period-opening:'+JSON.stringify(['material',wid,id]);
type Guard=(sql:string,...args:any[])=>void;

// Split stock by physical slot, even when a batch was moved between stores.
// Never silently treat a missing or inconsistent slot balance as zero.
const priorSql=`WITH selected AS (
 SELECT i.part_code code,i.unit,b.item_id,b.warehouse,b.quantity,
 coalesce(nullif(json_extract(f.data,'$.warehouseId'),''),json_extract(r.payload,'$.warehouseId'),'') wid,
 json_extract(r.payload,'$.code') lot,json_extract(r.payload,'$.status') status,
 coalesce(nullif(json_extract(r.payload,'$.expiry'),''),json_extract(f.data,'$.expiry'),'') expiry
 FROM inventory_batches i JOIN inventory_balances b ON b.item_id=i.batch_id
 JOIN records r ON r.id=i.batch_id LEFT JOIN flow_entities f ON f.id=i.batch_id AND f.type='receipt'
 WHERE i.part_code IN (SELECT value FROM json_each(?)) AND b.quantity>0 AND b.warehouse IN ('raw',?)
), physical AS (
 SELECT a.*,s.location,coalesce(s.quantity,a.quantity) qty,
 CASE WHEN a.warehouse<>'raw' THEN ? WHEN instr(s.location,'|')>0 THEN substr(s.location,1,instr(s.location,'|')-1) ELSE a.wid END owner,
 coalesce(sum(s.quantity) OVER (PARTITION BY a.item_id,a.warehouse),a.quantity) assigned
 FROM selected a LEFT JOIN flow_slots s ON a.item_id=s.batch_id AND a.warehouse='raw'
)
SELECT code,unit,lot,warehouse,qty,location,status,expiry,assigned,quantity,owner FROM physical
 WHERE owner IN ('',?) AND (qty>0 OR assigned<>quantity) ORDER BY code,lot,warehouse,location`;
type Lot={code:string;unit:string;lot:string;warehouse:string;qty:number;location:string|null;status:string;expiry:string;assigned:number;quantity:number;owner:string};
export async function centralBalances(db:D1Database,wid:string,items:{id:string;code:string;unit:string}[],guard?:Guard){
 if(!items.length)return [];
 const args=[JSON.stringify(items.map(m=>m.code)),centralScrap(wid),wid,wid],day=tehranDay();
 const rows=(await db.prepare(priorSql).bind(...args).all<Lot>()).results;
 if(guard){
  const cols='code,unit,lot,warehouse,qty,location,status,expiry,assigned,quantity,owner';
  guard('(SELECT json_group_array(json_array('+cols+')) FROM ('+priorSql+'))=?',...args,
   JSON.stringify(rows.map(r=>cols.split(',').map(k=>r[k as keyof Lot]))));
 }
 const keys=items.map(m=>openingKey(wid,m.id));
 const existing=(await db.prepare('SELECT id FROM flow_entities WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).all<{id:string}>()).results;
 return items.map((m,i)=>{
  let ready=0,scrap=0,blocked=false;
  const lots:string[]=[];
  for(const r of rows.filter(r=>r.code===m.code)){
   if(!r.owner||r.assigned!==r.quantity||r.unit!==m.unit||r.warehouse==='raw'&&(r.status==='رد'||r.expiry&&r.expiry<day)){blocked=true;continue}
   if(r.warehouse==='raw')ready+=r.qty;else scrap+=r.qty;
   lots.push(r.lot+(r.location?' · '+r.location.split('|').pop():''));
  }
  return {ready,scrap,lots,blocked,posted:existing.some(e=>e.id===keys[i])};
 });
}
type Context={db:D1Database;w:any;u:Session;b:any;id:string;now:string;stmts:D1PreparedStatement[];guard:Guard;
 entry:(item:string,stage:string,qty:number)=>void;put:(key:string,type:string,data:any)=>void};
export async function postCentralOpening(ctx:Context){
 const {db,w,u,b,id,now,stmts,guard,entry,put}=ctx;
 if(!centralKeeper(u,w)||!w.data.periodOpening)deny('ثبت آغازین انبار مرکزی مجاز نیست.',403);
 const parts:{id:string;revision:number;total:string;damaged:string;ready:number;scrap:number;place:string}[]=b.parts;
 if(b.kind!=='material'||b.lineAction!==undefined||b.finishedOpening!==undefined||!Array.isArray(parts)||!parts.length||parts.length>50||
  parts.some(p=>!p||typeof p.id!=='string'||typeof p.total!=='string'||typeof p.damaged!=='string'||typeof p.place!=='string')||
  new Set(parts.map(p=>p.id)).size!==parts.length)deny('یک تا ۵۰ ردیف یکتا انتخاب کنید.',400);
 const rows=(await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='material' AND id IN (SELECT value FROM json_each(?)) ORDER BY id")
  .bind(JSON.stringify(parts.map(p=>p.id))).all<{id:string;revision:number;data:string}>()).results;
 const items=rows.map(r=>({...JSON.parse(r.data),id:r.id,revision:r.revision}));
 if(items.length!==parts.length||new Set(items.map(i=>i.code)).size!==items.length)deny('کالا پیدا نشد یا کد تکراری است.');
 const balances=await centralBalances(db,w.id,items,guard),codes=await reservedBatchCodes(),day=tehranDay(),slots=new Set<string>();
 for(const [i,d] of items.entries()){
  const p=parts.find(p=>p.id===d.id)!,old=balances[i];
  if(!d.code||!d.unit||d.deletedAt||d.active===false||p.revision!==d.revision||!acceptsStock(w.data,materialCategory(d)))deny('شناسنامه تغییر کرده یا کالا در این انبار مجاز نیست.');
  guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',d.id,d.revision);
  if(old.posted||old.blocked||old.ready!==p.ready||old.scrap!==p.scrap)deny('ماندهٔ '+d.name+' تغییر کرده یا قبلاً ثبت شده است. دوباره جست‌وجو کنید.');
  const c=openingChange({...p,unit:d.unit});
  if(c.error)deny(d.name+' · '+c.error,400);
  const place=c.add?p.place.trim():'',slot=storageLocation(w.id,place);
  if(c.add){
   const def=d.defaultLocations?.[w.id]||'';
   if(!validWarehouseLocation(place,w.data.locations||[],def)||!isFloorLocation(place)&&place!==def&&!w.data.locations?.includes(place))deny('محل معتبر برای '+d.name+' انتخاب کنید.',400);
   if(!isFloorLocation(place)){
    const occupied='SELECT 1 FROM flow_slots WHERE location=? AND quantity>0';
    if(slots.has(slot)||await db.prepare(occupied).bind(slot).first())deny('خانهٔ '+place+' در اختیار بچ دیگری است. محل آزاد انتخاب کنید.');
    slots.add(slot);guard('NOT EXISTS('+occupied+')',slot);
   }
  }
  const source={origin:'central_opening',warehouseId:w.id,materialId:d.id,openingOperationId:id,actor:u.userId};
  function post(qty:number,damaged:boolean){
   if(!qty)return '';
   const code=suggestBatchNumber(d.code,day,codes).code,batchId='batch:'+code;
   codes.push(code);
   const payload={...source,partCode:d.code,part:d.name,unit:d.unit,code,date:day,quantity:String(qty/1000),
    status:damaged?'رد':'تأیید',centralScrap:damaged,batchScheme:'part-jalali-v1'};
   stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(batchId,JSON.stringify(payload),now),
    db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(batchId,d.code,d.unit,now));
   entry(batchId,damaged?centralScrap(w.id):'raw',qty);
   if(!damaged){
    stmts.push(db.prepare("INSERT INTO flow_slots(location,batch_id,quantity,note) VALUES(?,?,?,'')").bind(slot,batchId,qty));
    put(batchId,'receipt',{...source,batchId,materialRevision:d.revision,quantity:qty,accepted:qty,rejected:0,
     day,state:'stored',location:slot,locationLabel:place,storedBy:u.name,storedAt:now,purchaseOrderId:'',fields:[],specs:d.specs||''});
   }
   return batchId;
  }
  const stockId=post(c.add,false),scrapId=post(c.loss,true);
  put(openingKey(w.id,d.id),'period_opening',{...source,itemId:d.id,kind:'material',code:d.code,name:d.name,unit:d.unit,
   stockId,scrapId,quantity:c.add,scrap:c.loss,prior:old.ready,priorScrap:old.scrap,counted:c.total,location:place,
   serial:'',state:'posted',operationId:id,at:now});
 }
}
