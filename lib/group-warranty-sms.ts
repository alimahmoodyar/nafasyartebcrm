import {AccessError} from './authorization';
import {activationForDevice,normalizeDeviceDigits} from './registered-board';
import {sendNafasyarSms,smsOptOutSuffix} from './asset-sms';
import type {GroupActivationSmsResult,PhoneActivationCustomer} from './phone-activation-contract';
import {panelConfig,validLine} from './sms-panel';
import {withSmsReport,type SmsOutcome} from './sms-report';

const receiptType='group_warranty_sms_receipt',partType='group_warranty_sms_part';
const receiptPrefix=receiptType+':';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxDevices=30;
const unicodeSmsLimit=70;
const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const header='نفس‌یار کد';
const longestIndex=' 30/30';

export async function smsChallengeProof(receiptId:string,deviceCode:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(receiptId+':'+deviceCode));
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function input(raw:unknown){
 if(!Array.isArray(raw)||!raw.length||raw.length>maxDevices)return fail('برای ارسال پیامک، کدهای یک گروه حداکثر ۳۰ دستگاه را وارد کنید.');
 const seen=new Set<string>();
 return raw.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(key=>key!=='receiptId'&&key!=='deviceCode'))
   return fail('اطلاعات کدهای گروهی نامعتبر است.');
  const {receiptId}=item as {receiptId:unknown};
  if(typeof receiptId!=='string'||!uuid.test(receiptId)||seen.has(receiptId))return fail('شناسهٔ صدور کد معتبر نیست.');
  seen.add(receiptId);
  let deviceCode:string;
  try{deviceCode=normalizeDeviceDigits(item.deviceCode);}catch(error){return fail((error as Error).message);}
  return {receiptId,deviceCode};
 });
}

type DeviceCode={receiptId:string;serial:string;code:string};
type SmsPart={entries:DeviceCode[];text:string};

export function packGroupWarrantySms(devices:DeviceCode[]):SmsPart[]{
 const parts:{entries:DeviceCode[];lines:string[]}[]=[];
 const textBudget=unicodeSmsLimit-header.length-longestIndex.length-smsOptOutSuffix.length;
 let part:{entries:DeviceCode[];lines:string[]}={entries:[],lines:[]};
 let used=0;
 for(const [index,entry]of devices.entries()){
  const serial=entry.serial.length<=40?entry.serial:entry.serial.slice(0,12)+'…'+entry.serial.slice(-16)+' #'+(index+1);
  const line=serial+': '+entry.code;
  if(used+line.length+1>textBudget&&part.entries.length){
   parts.push(part);part={entries:[],lines:[]};used=0;
  }
  part.entries.push(entry);part.lines.push(line);used+=line.length+1;
 }
 if(part.entries.length)parts.push(part);
 return parts.map(({entries,lines},index)=>({
  entries,text:header+(parts.length>1?' '+(index+1)+'/'+parts.length:'')+'\n'+lines.join('\n')+smsOptOutSuffix,
 }));
}

type StatusRow={receiptId:string;status:'sending'|'accepted'|'unknown'|null;partId:string|null};

async function smsStatuses(db:D1Database,ids:string[]){
 const {results}=await db.prepare(`SELECT requested.value receiptId,part.id partId,json_extract(part.data,'$.status') status
  FROM json_each(?) requested LEFT JOIN flow_entities claim ON claim.id=?||requested.value AND claim.type=?
  LEFT JOIN flow_entities part ON part.id=json_extract(claim.data,'$.partId') AND part.type=?`)
  .bind(JSON.stringify(ids),receiptPrefix,receiptType,partType).all<StatusRow>();
 const result:GroupActivationSmsResult={sentIds:[],unconfirmedIds:[],remaining:0,sentParts:0};
 const acceptedParts=new Set<string>();
 for(const row of results){
  if(row.status==='accepted'){
   result.sentIds.push(row.receiptId);
   if(row.partId)acceptedParts.add(row.partId);
  }else if(row.status)result.unconfirmedIds.push(row.receiptId);
  else result.remaining++;
 }
 result.sentParts=acceptedParts.size;
 return result;
}

export async function sendGroupWarrantySms(db:D1Database,actorId:string,raw:unknown):Promise<GroupActivationSmsResult>{
 const requested=input(raw),ids=requested.map(device=>device.receiptId);
 const {results}=await db.prepare(`SELECT operation.id, json_extract(operation.payload,'$.groupSms.proof') proof, profile.data
  FROM json_each(?) requested JOIN inventory_operations operation ON operation.id=requested.value
  JOIN flow_entities profile ON profile.id=json_extract(operation.payload,'$.groupSms.profileId') AND profile.type='phone_activation_device'
  WHERE operation.kind='phone_activation' AND operation.actor=?`)
  .bind(JSON.stringify(ids),actorId).all<{id:string;proof:string;data:string}>();
 if(results.length!==requested.length)return fail('تمام کدها باید از همین حساب صادر شده باشند.',403);
 const byId=new Map(results.map(row=>[row.id,row]));
 const seenSerials=new Set<string>(),devices:DeviceCode[]=[];
 let identity:Pick<PhoneActivationCustomer,'mobile'|'nationalId'>|undefined;
 for(const {receiptId,deviceCode}of requested){
  const row=byId.get(receiptId)!;
  const {serial,customer,activationGroup,actorId:registeredBy}=JSON.parse(row.data) as {serial:string;customer:PhoneActivationCustomer;activationGroup?:true;actorId?:string};
  if((!activationGroup&&registeredBy!=='public-warranty')||row.proof!==await smsChallengeProof(receiptId,deviceCode)||seenSerials.has(serial))
   return fail('کد نمایشگر یا سابقهٔ صدور گروهی این دستگاه معتبر نیست.',409);
  if(!/^09\d{9}$/.test(customer.mobile))return fail('برای پیامک گروهی، شمارهٔ همراه معتبر لازم است.');
  if(identity&&(identity.mobile!==customer.mobile||identity.nationalId!==customer.nationalId))return fail('همهٔ کدها باید متعلق به یک خریدار باشند.');
  identity={mobile:customer.mobile,nationalId:customer.nationalId};
  seenSerials.add(serial);
  devices.push({receiptId,serial,code:await activationForDevice(db,serial,deviceCode)});
 }
 const state=await smsStatuses(db,ids);
 if(!state.remaining)return state;
 const handled=new Set([...state.sentIds,...state.unconfirmedIds]);
 // A request sends one independent SMS. The client can continue the same list without repeating earlier parts.
 const planned=packGroupWarrantySms(devices);
 const candidate=planned.find(part=>part.entries.some(device=>!handled.has(device.receiptId)))!;
 // Concurrent overlapping submissions can leave only some entries of a planned part unsent.
 const available=candidate.entries.filter(device=>!handled.has(device.receiptId));
 const part=available.length===candidate.entries.length?candidate:packGroupWarrantySms(available)[0];
 const config=await panelConfig();
 if(!config.apiKey||!validLine(config.line))return {...state,error:'تنظیمات پنل پیامک کامل نیست.'};
 const partId=partType+':'+crypto.randomUUID(),now=new Date().toISOString();
 const store=(id:string,type:string,data:unknown)=>db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)')
  .bind(id,type,JSON.stringify(data),now,now);
 try{
  await db.batch([store(partId,partType,{status:'sending'}),...part.entries.map(entry=>store(receiptPrefix+entry.receiptId,receiptType,{partId}))]);
 }catch(error){
  const latest=await smsStatuses(db,ids);
  if(latest.remaining<state.remaining)return latest;
  throw error;
 }
 let outcome:SmsOutcome|undefined,providerId:number|undefined,message:string|undefined;
 try{
  providerId=await withSmsReport('warranty_group_activation',update=>sendNafasyarSms(identity!.mobile,part.text,config,undefined,(status,details)=>{
   outcome=status;update(status,details);
  }));
 }catch(error){
  message=error instanceof AccessError?error.message:'نتیجهٔ ارسال پیامک مشخص نیست.';
 }
 if(outcome==='provider_rejected'){
  await db.batch([
   db.prepare(`DELETE FROM flow_entities WHERE type=? AND id IN (
    SELECT ?||value FROM json_each(?)) AND json_extract(data,'$.partId')=?`)
    .bind(receiptType,receiptPrefix,JSON.stringify(part.entries.map(entry=>entry.receiptId)),partId),
   db.prepare('DELETE FROM flow_entities WHERE id=? AND type=?').bind(partId,partType),
  ]);
 }else{
  await db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type=?')
   .bind(JSON.stringify({status:providerId?'accepted':'unknown',...(providerId?{providerId}:{})}),new Date().toISOString(),partId,partType).run();
 }
 return {...await smsStatuses(db,ids),...(message?{error:message}:{})};
}
