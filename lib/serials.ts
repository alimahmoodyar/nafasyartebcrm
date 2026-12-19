import {receiptDay} from "./batch-number";
export type SerialRun={id:string;productId:string;day:string;created:string;data:{name:string;model:string;code:string;count:number;operator:string;jalaliDate:string}};
export type ReservedSerial={serial:string;deviceId:string|null;waitingForBoard?:boolean};
export function tehranDay(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
 const get=(t:string)=>parts.find(p=>p.type===t)!.value;return `${get("year")}-${get("month")}-${get("day")}`;
}
export function serialPrefix(code:string,day:string){return `${code}-${receiptDay(day).compact}-`;}
export function nextSerials(prefix:string,existing:string[],count:number){
 let last=0;for(const serial of existing){if(!serial.startsWith(prefix))continue;const suffix=serial.slice(prefix.length);if(/^\d{4,}$/.test(suffix)){const n=Number(suffix);if(!Number.isSafeInteger(n)||n>99999999)throw new Error("شماره ترتیب خارج از محدوده است.");last=Math.max(last,n);}}
 if(last+count>99999999)throw new Error("ظرفیت شماره ترتیب این روز تکمیل شده است.");
 return Array.from({length:count},(_,i)=>prefix+String(last+i+1).padStart(4,"0"));
}
export function parseRun(r:any):SerialRun{return {id:r.id,productId:r.product_id,day:r.day,created:r.created,data:JSON.parse(r.payload)}};

// All production entry points reserve these strings in their existing atomic batch.
// Unique reservation PK arbitrates concurrent issuers. Never infer generation from length.
export const serialGeneration='HN-SWD-2';
export async function productionSerials(db:ReturnType<typeof import('./storage').storage>,count:number){
 if(!Number.isSafeInteger(count)||count<1)throw Error('تعداد سریال نامعتبر است.');
 const high=await db.prepare("SELECT serial FROM serial_reservations s WHERE EXISTS(SELECT 1 FROM serial_runs r WHERE r.id=s.run_id AND json_extract(r.payload,'$.serialGeneration')='HN-SWD-2') AND serial GLOB '[0-9][0-9][0-9][0-9][0-9][0-9]' ORDER BY serial DESC LIMIT 1").first<{serial:string}>();
 let cursor=Number(high?.serial||0);
 const result:string[]=[];
 while(result.length<count){
  const n=Math.min(100,count-result.length);
  if(cursor+n>999999)throw Error('ظرفیت سریال شش‌رقمی تمام شده است. شماره‌ها تکرار نمی‌شوند.');
  const batch=Array.from({length:n},()=>String(++cursor).padStart(6,'0'));
  const occupied=await db.prepare(`SELECT value AS serial FROM json_each(?) nums WHERE
   EXISTS(SELECT 1 FROM serial_reservations WHERE serial=nums.value)
   OR EXISTS(SELECT 1 FROM board_station_lab WHERE body=nums.value)
   OR EXISTS(SELECT 1 FROM records WHERE kind='device' AND json_extract(payload,'$.code')=nums.value)
   OR EXISTS(SELECT 1 FROM records WHERE id='device:'||nums.value AND kind='device')
   OR EXISTS(SELECT 1 FROM service_activations WHERE serial=nums.value)
   OR EXISTS(SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.deviceSetSerial')=nums.value
    UNION ALL SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.setSerial')=nums.value
    UNION ALL SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND json_extract(data,'$.event.serial')=nums.value)`)
   .bind(JSON.stringify(batch)).all<{serial:string}>();
  const skip=new Set(occupied.results.map(x=>x.serial));
  for(const serial of batch)if(!skip.has(serial))result.push(serial);
 }
 return result;
}
// A lab release cannot change numbering or block printing for ordinary products.
export async function planSerials(db:ReturnType<typeof import('./storage').storage>,productId:string,code:string,day:string,count:number,station=false){
 // The station already checked the exact release and protocol before reserving.
 // On 0046 there is no policy.protocol. A later upgrade also defaults it to v1.
 const policy=station?null:await db.prepare("SELECT * FROM board_station_policy WHERE product_id=?").bind(productId).first<{firmware_id:string;file_hash:string;protocol?:string}>();
 const active=policy&&(policy.protocol===serialGeneration||(await import('./board-station')).testedReleases.some(v=>
  v.productId===productId&&v.versionId===policy.firmware_id&&v.sha256===policy.file_hash&&v.protocol===serialGeneration));
 if(active||station)return {serials:await productionSerials(db,count),serialGeneration};
 const prefix=serialPrefix(code,day);
 const existing=await db.prepare("SELECT serial FROM serial_reservations WHERE serial>=? AND serial<? UNION ALL SELECT substr(id,8) AS serial FROM records WHERE id>=? AND id<? AND kind='device'")
 .bind(prefix,prefix+'\uffff','device:'+prefix,'device:'+prefix+'\uffff').all<{serial:string}>();
 return {serials:nextSerials(prefix,existing.results.map(r=>r.serial),count),serialGeneration:undefined};
}
