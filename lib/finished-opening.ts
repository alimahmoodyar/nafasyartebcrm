import {AccessError} from './authorization';
import {normalizeSerial} from './distribution';
import {warehouseAccess} from './material-flow';
import type {Session} from './permissions';
import {acceptsStock} from './warehouse-receipt-policy';
import {isCentralWarehouseRoot} from './warehouse-tree';

export function admitsFinishedOpening(u:Session,w:any){
 return isCentralWarehouseRoot(w)&&!!w.data.periodOpening&&!!w.data.active&&acceptsStock(w.data,'finished')
  &&warehouseAccess(u,'finished')&&!u.profileReview&&!u.rolePreview
  &&(u.isAdmin||u.permissions.warehouseResponsibilities?.some(g=>g.role==='inventory'&&g.warehouseId===w.id));
}

// Legacy sales imports can contain Persian digits. Current activation imports use
// normalized, indexed keys. Check all serials together, including at commit.
function digits(expr:string){
 return [...'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'].reduce((s,c,i)=>"replace("+s+",'"+c+"','"+(i%10)+"')","upper(trim("+expr+"))");
}
const conflicts=`WITH input AS (SELECT value AS sn FROM json_each(?))
  , checked AS (SELECT sn, CASE WHEN
 EXISTS(SELECT 1 FROM serial_reservations WHERE serial=sn)
 OR EXISTS(SELECT 1 FROM board_station_lab WHERE body=sn)
 OR EXISTS(SELECT 1 FROM board_station_jobs WHERE body=sn)
 THEN 'issued' WHEN EXISTS(SELECT 1 FROM records WHERE id IN ('device:'||sn,'distribution:device:'||sn))
 OR EXISTS(SELECT 1 FROM flow_entities WHERE id IN ('device:'||sn,'period-opening:'||json_array('serial',sn)))
 OR EXISTS(SELECT 1 FROM inventory_balances WHERE item_id='device:'||sn)
 OR EXISTS(SELECT 1 FROM service_activations WHERE serial=sn)
 OR EXISTS(SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.deviceSetSerial')=sn)
 OR EXISTS(SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.setSerial')=sn)
 OR EXISTS(SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.serial')=sn)
 OR sn IN (SELECT ${digits("json_extract(payload,'$.code')")} FROM records WHERE kind='device')
 OR sn IN (SELECT ${digits("json_extract(payload,'$.serial')")} FROM records WHERE kind='distribution')
 OR sn IN (SELECT ${digits("json_extract(data,'$.serial')")} FROM flow_entities WHERE type IN ('phone_activation_device','phone_activation_event','as_case','hospital_asset'))
 OR ('device:'||sn) IN (SELECT j.value FROM flow_entities f,json_each(f.data,'$.deviceIds') j WHERE f.type='sale') THEN 'existing' END reason FROM input)
 SELECT sn,reason FROM checked WHERE reason IS NOT NULL`;

export async function inspectFinishedOpening(db:D1Database,b:any){
 const bad=(s:string):never=>{throw new AccessError(s,400)};
 if(b.serial!==undefined||b.quantity!==undefined||!Array.isArray(b.serials)||b.serials.length<1||b.serials.length>20)
  bad('برای هر ثبت بین ۱ تا ۲۰ سریال بدنه وارد کنید.');
 const serials:string[]=b.serials.map((s:unknown)=>typeof s==='string'?normalizeSerial(s):'');
 if(serials.some(s=>!/^[A-Z0-9][A-Z0-9._/-]{0,99}$/.test(s)))bad('سریال بدنه معتبر نیست.');
 if(new Set(serials).size!==serials.length)bad('سریال تکراری در فهرست وجود دارد.');
 const input=JSON.stringify(serials);
 const rows=await db.prepare(conflicts).bind(input).all<{sn:string;reason:'issued'|'existing'}>();
 return {serials,issues:rows.results};
}

export async function checkFinishedOpening(db:D1Database,b:any,guard:(q:string,...args:any[])=>void){
 const {serials,issues}=await inspectFinishedOpening(db,b);
 if(issues.length)throw new AccessError('هیچ موردی ثبت نشد. '+issues.map(r=>r.sn+(r.reason==='issued'?' صادرشده در هم‌نفس':' دارای سابقه')).join('، '),409);
 const input=JSON.stringify(serials);
 guard('NOT EXISTS('+conflicts+')',input);
 return serials;
}
