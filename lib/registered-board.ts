import {matchesBoard} from './board-match';
import {generateActivationCode,activationFromValidatedDigits} from './activation-code';
import {AccessError} from './authorization';
import {serviceDeviceQr} from './service-device-contract';

type DB=ReturnType<typeof import('./storage').storage>;
type Pair={serial:string;generation:string|null;uid:string|null;code:string|null;token:string|null};
const selectPair=`SELECT s.serial,json_extract(r.payload,'$.serialGeneration') generation,
 j.uid,j.code,j.activation_key token FROM serial_reservations s
 JOIN serial_runs r ON r.id=s.run_id AND r.product_id=s.product_id
 LEFT JOIN board_station_jobs j ON j.body=s.serial AND j.protocol='HN-SWD-2'
 AND j.recorded_at IS NOT NULL AND j.failure IS NULL `;
const valid=(p:Pair|null):p is Pair & {code:string;token:string}=>!!p&&p.generation==='HN-SWD-2'&&
 /^[0-9]{6}$/.test(p.serial)&&!!p.token&&/^[a-f0-9]{32}$/.test(p.token)&&!!p.uid&&!!p.code&&matchesBoard(p.serial,p.uid,p.code);
const invalid=()=>new AccessError('سریال و کد دستگاه با نتیجهٔ تأییدشدهٔ پروگرام مطابقت ندارند.',409);
export async function resolveBoardLink(db:DB,token:string){
 if(!/^[a-f0-9]{32}$/.test(token))return null;
 const pair=await db.prepare(selectPair+'WHERE j.activation_key=?').bind(token).first<Pair>();
 return valid(pair)?{serial:pair.serial,deviceCode:pair.code}:null;
}
export function normalizeDeviceDigits(value:unknown){
 const code=typeof value==='string'?value.trim().replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?0x6f0:0x660))):'';
 if(!/^[0-9]{10}$/.test(code))throw Error('کد نمایش‌داده‌شده روی دستگاه را دقیقاً با ۱۰ رقم وارد کنید.');
 return code;
}
async function knownSerial(db:DB,serial:string){
 return await db.prepare(`SELECT 1 FROM records WHERE kind='device' AND id='device:'||?
   UNION ALL SELECT 1 FROM serial_reservations WHERE serial=?
   UNION ALL SELECT 1 FROM service_activations WHERE serial=?
   UNION ALL SELECT 1 FROM flow_entities WHERE type='legacy_activation_event' AND
    (json_extract(data,'$.event.deviceSetSerial')=? OR json_extract(data,'$.event.setSerial')=? OR json_extract(data,'$.event.serial')=?) LIMIT 1`)
   .bind(serial,serial,serial,serial,serial,serial).first();
}
export async function activationForDevice(db:DB,serial:string,value:unknown,token?:unknown){
 const digits=normalizeDeviceDigits(value);
 if(/^[0-9]{6}$/.test(serial)){
  const pair=await db.prepare(selectPair+'WHERE s.serial=?').bind(serial).first<Pair>();
  if(pair?.generation==='HN-SWD-2'){
   if(!valid(pair)||pair.code!==digits||(token!==undefined&&token!==pair.token))throw invalid();
   return activationFromValidatedDigits(digits);
  }
  // An unrecognized six-digit number must never fall back to code-only issuance.
  if(!pair&&!await knownSerial(db,serial))throw invalid();
 }
 if(token!==undefined)throw invalid();
 // The old ten-digit space overlaps with factory codes. A real eight-digit
 // legacy serial must still work even when its challenge occurs on a new unit.
 if(await db.prepare("SELECT 1 FROM board_station_jobs WHERE code=? AND protocol='HN-SWD-2'").bind(digits).first()
    &&!await knownSerial(db,serial))throw invalid();
 return generateActivationCode(digits);
}
export async function deviceReadiness(db:DB,serials:string[]){
 const waiting=new Set(serials);
 const rows=await db.prepare(selectPair+'WHERE s.serial IN (SELECT value FROM json_each(?))').bind(JSON.stringify(serials)).all<Pair>();
 for(const pair of rows.results)if(valid(pair))waiting.delete(pair.serial);
 return waiting;
}
export async function deviceLabels(db:DB,origin:string,serials:string[]){
 const labels=new Map(serials.map(serial=>[serial,serviceDeviceQr(serial)]));
 const six=serials.filter(s=>/^[0-9]{6}$/.test(s));
 if(!six.length)return labels;
 const rows=await db.prepare(selectPair+'WHERE s.serial IN (SELECT value FROM json_each(?))').bind(JSON.stringify(six)).all<Pair>();
 for(const pair of rows.results){
  if(pair.generation!=='HN-SWD-2')continue;
  if(!valid(pair))throw new AccessError('پروگرام دستگاه '+pair.serial+' هنوز تأیید نشده است. ابتدا نتیجه را ثبت یا یک سریال تکمیل‌شده را برای چاپ انتخاب کنید.',409);
  const url=new URL('/warranty/activate',origin);
  url.searchParams.set('q',pair.token);labels.set(pair.serial,url.href);
 }
 return labels;
}
