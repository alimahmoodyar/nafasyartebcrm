import {AccessError,accessResponse,checkOrigin} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {hospitalUser,hreq,htext} from '@/lib/hospital';
import {hospitalImportEnabled,reviewKey,type Destination,type ImportCenter,type ReviewCenter} from '@/lib/hospital-import-review';
import {hospitalRegistrySpecialist} from '@/lib/hospital-registry-policy';
import {memberBindings} from '@/lib/member-cartable';
import {storage} from '@/lib/storage';
import {trainingContext} from '@/lib/training-context';

export const dynamic='force-dynamic';
const type='legacy_hospital_equipment_review';
const key=(id:number)=>'legacy-hospital-equipment-review:v1:'+id;
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
const reject=(message:string,status=400):never=>{throw new AccessError(message,status)};
type Stored={id:string;data:string;revision:number};
async function actor(request:Request){
 if(!hospitalImportEnabled)reject('بررسی اکسل پایان یافته است.',404);
 const user=await hospitalUser();
 if(user.mustChangePassword||user.rolePreview||trainingContext.getStore())reject('این ابزار در محیط عملیاتی کارشناس در دسترس است.',403);
 if(!(user.isAdmin&&!user.profileReview)){
  if(!hospitalRegistrySpecialist(user)||!user.profileReview&&!(await memberBindings(user)).some(b=>b.profileId==='hospital-service'))
   reject('دسترسی بررسی مراکز و تجهیزات ندارید.',403);
 }
 const expected=request.headers.get('x-assistant-account');
 if(expected&&expected!==user.userId)reject('حساب کاربری تغییر کرده است.',409);
 return user;
}
// Pin the approved projection. The original workbook and patient/contact columns are never uploaded.
const sourceId='legacy-hospital-equipment-source:v1';
const sourceType='legacy_hospital_equipment_source';
const approvedHash='8a429b877ab43a8b807e406a5c7eb8236be9fbbb1c83e01065dabf17d7e216bd';
async function sourceCenters():Promise<ImportCenter[]>{
 const row=await storage().prepare('SELECT data FROM flow_entities WHERE id=? AND type=?').bind(sourceId,sourceType).first<{data:string}>();
 return row?JSON.parse(row.data).centers:[];
}
async function initialize(centers:unknown,reviewer:string){
 const projection=JSON.stringify(centers);
 if(!Array.isArray(centers))reject('فهرست مراکز معتبر نیست.');
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(projection));
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==approvedHash)
  reject('این فایل با اکسل تأییدشدهٔ مراکز و تجهیزات مطابقت ندارد.');
 const now=new Date().toISOString();
 await storage().prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?) ON CONFLICT(id) DO NOTHING')
  .bind(sourceId,sourceType,JSON.stringify({centers,reviewer}),now,now).run();
 return reply({saved:true});
}
async function directory(){
 const rows=await storage().prepare("SELECT id,json_extract(data,'$.name') AS name,coalesce(json_extract(data,'$.city'),'') AS city FROM flow_entities WHERE type='hospital_center' AND json_extract(data,'$.active')=1 ORDER BY name,id").all<Destination>();
 return rows.results;
}
function group(source:ImportCenter,saved:Stored|undefined,targets:Destination[]):ReviewCenter{
 if(saved){const {destination,approved,devices}=JSON.parse(saved.data);return {source,revision:saved.revision,destination,approved,devices};}
 const matches=targets.filter(t=>reviewKey(t.name)===reviewKey(source.name)&&reviewKey(t.city)===reviewKey(source.city));
 return {source,revision:0,destination:matches.length===1?matches[0]:{id:'',name:source.name,city:source.city},approved:false,devices:source.devices.map(d=>({...d,approved:false}))};
}
function failure(error:unknown){
 return accessResponse(error)||(error instanceof SyntaxError?reply({error:'اطلاعات درخواست معتبر نیست.'},400):reply({error:'دریافت یا ذخیرهٔ بررسی ممکن نشد. دوباره تلاش کنید.'},503));
}
export async function GET(request:Request){
 try{
  const user=await actor(request);
  const [source,targets,saved]=await Promise.all([sourceCenters(),directory(),storage().prepare('SELECT id,data,revision FROM flow_entities WHERE type=?').bind(type).all<Stored>()]);
  const byId=new Map(saved.results.map(row=>[row.id,row]));
  return reply({accountId:user.userId,destinations:targets,centers:source.map(c=>group(c,byId.get(key(c.id)),targets))});
 }catch(e){return failure(e)}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);const user=await actor(request);
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,65536)));
  if(b?.action==='initialize')return await initialize(b.centers,user.userId);
  if(!b||!Number.isSafeInteger(b.centerId)||!Number.isSafeInteger(b.revision)||!['edit','approve'].includes(b.action))reject('درخواست بررسی نامعتبر است.');
  const source=(await sourceCenters()).find(c=>c.id===b.centerId);
  if(!source)return reject('مرکز اکسل پیدا نشد.',404);
  const db=storage(),id=key(source.id),[targets,saved]=await Promise.all([directory(),db.prepare('SELECT id,data,revision FROM flow_entities WHERE id=? AND type=?').bind(id,type).first<Stored>()]);
  const row=group(source,saved??undefined,targets),now=new Date().toISOString();
  if(row.revision!==b.revision)reject('این مرکز هم‌زمان ویرایش شده است. فهرست را تازه‌سازی کنید.',409);
  if(b.deviceId===undefined){
   const targetId=htext(b.destination?.id,250);
   const target=targetId?targets.find(t=>t.id===targetId):{id:'',name:hreq(b.destination?.name,250),city:htext(b.destination?.city,200)};
   if(!target)return reject('پروندهٔ انتخاب‌شده غیرفعال است یا وجود ندارد.',409);
   if(b.action==='approve'&&!target.id&&targets.some(t=>reviewKey(t.name)===reviewKey(target.name)))reject('مرکزی با همین نام وجود دارد. در ویرایش، پروندهٔ مقصد را مشخص کنید.');
   const changed=target.id!==row.destination.id||target.name!==row.destination.name||target.city!==row.destination.city;
   if(changed)row.devices=row.devices.map(d=>({...d,approved:false}));
   row.destination=target;row.approved=b.action==='approve'||(!changed&&row.approved);
  }else{
   const device=row.devices.find(d=>d.id===b.deviceId);
   if(!device)return reject('این تجهیز متعلق به مرکز انتخاب‌شده نیست.',400);
   if(b.action==='approve')device.approved=true;
   else{
    const name=hreq(b.device?.name,500),kind=htext(b.device?.kind,500),plate=htext(b.device?.plate,2000);
    if(name!==device.name||kind!==device.kind||plate!==device.plate)Object.assign(device,{name,kind,plate,approved:false});
   }
  }
  // Persist the reviewed values and their original identifiers even after the temporary tool is retired.
  const data=JSON.stringify({source,devices:row.devices,destination:row.destination,approved:row.approved,reviewer:user.userId,at:now});
  const result=await db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated)
   SELECT ?,?,?,1,?,? WHERE (?=0 OR EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type=? AND revision=?))
   AND (?='' OR EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='hospital_center' AND json_extract(data,'$.active')=1))
   ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated
   WHERE flow_entities.type=excluded.type AND flow_entities.revision=? RETURNING revision`)
   .bind(id,type,data,now,now,b.revision,id,type,b.revision,row.destination.id,row.destination.id,b.revision).first<{revision:number}>();
  if(!result)return reject('مقصد یا نتیجهٔ بررسی تغییر کرده است. فهرست را تازه‌سازی کنید.',409);
  return reply({accountId:user.userId,center:{...row,revision:result.revision}});
 }catch(e){return failure(e)}
}
