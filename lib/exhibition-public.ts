import {AccessError} from './authorization';
import {firmwareBucket} from './firmware-storage';
import {sha256} from './firmware';
import {latinDigits} from './persian-date';
import {storage} from './storage';
import {storedAccessPermissions} from './permissions';
import {boothTokenPattern,catalogIdPattern,eventIdPattern,defaultExhibitionContact,catalogFileProblem,catalogPdfProblem,type ExhibitionContact,type ExhibitionCatalog,type ExhibitionPublicSettings} from './exhibition-contract';

const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const clean=(value:unknown,length:number)=>{
 if(value===undefined)return '';
 if(typeof value!=='string'||value.length>length||/[\x00-\x1f\x7f]/.test(value))return fail('اطلاعات عمومی رویداد را بررسی کنید.');
 return value.trim();
};
type FileData=Omit<ExhibitionCatalog,'id'>&{event:string;actor:string;objectKey:string;sha256:string};
type FileRow={id:string;data:string};
type EventPublicData={name:string;manager:string;team:string[];publicSettings?:ExhibitionPublicSettings;eventCardToken?:string;publicCards?:Record<string,string>};

function contactInput(value:Partial<ExhibitionContact>|undefined){
 const name=clean(value?.name,80)||defaultExhibitionContact.name;
 const numbers={
  mobile:latinDigits(clean(value?.mobile,30)).replace(/[ ()-]/g,''),
  landline:latinDigits(clean(value?.landline,30)).replace(/[ ()-]/g,''),
 };
 for(const number of Object.values(numbers))if(number&&!/^\+?\d{7,15}$/.test(number))fail('شمارهٔ موبایل یا تلفن ثابت را بررسی کنید.');
 const email=clean(value?.email,120),website=clean(value?.website,160)||defaultExhibitionContact.website;
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('ایمیل شرکت معتبر نیست.');
 if(website){
  let url:URL;
  try{url=new URL(website)}catch{return fail('نشانی سایت شرکت معتبر نیست.')}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)fail('نشانی سایت شرکت معتبر نیست.');
 }
 return {name,...numbers,email,website};
}

const fileRow=(db:D1Database,id:string)=>db.prepare("SELECT id,data FROM flow_entities WHERE id=? AND type='booth_catalog_file'").bind(id).first<FileRow>();
const catalogProjection=(id:string,data:FileData):ExhibitionCatalog=>({id,title:data.title,filename:data.filename,size:data.size});

export async function exhibitionSettings(db:D1Database,event:string,actor:string,input:any,current:ExhibitionPublicSettings|undefined){
 if(!input||typeof input.enabled!=='boolean'||!Array.isArray(input.catalogIds)||input.catalogIds.length>24)fail('تنظیمات صفحهٔ عمومی رویداد معتبر نیست.');
 const contact=contactInput(input.contact);
 if(input.enabled&&!contact.mobile&&!contact.landline&&!contact.email)fail('برای انتشار کارت تماس، حداقل یک شماره یا ایمیل وارد کنید.');
 const ids=[...new Set<string>(input.catalogIds)];
 if(ids.some(id=>typeof id!=='string'||!catalogIdPattern.test(id)))fail('کاتالوگ انتخاب‌شده معتبر نیست.');
 const rows=ids.length?(await db.prepare("SELECT id,data FROM flow_entities WHERE type='booth_catalog_file' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).all<FileRow>()).results:[];
 const prior=new Set(current?.catalogs.map(file=>file.id)||[]);
 const catalogs=ids.map(id=>{
  const row=rows.find(file=>file.id===id);
  if(!row)return fail('کاتالوگ رویداد پیدا نشد.',409);
  const data=JSON.parse(row.data) as FileData;
  if(data.event!==event||data.actor!==actor&&!prior.has(id))return fail('کاتالوگ به این رویداد تعلق ندارد.',403);
  return catalogProjection(id,data);
 });
 return {enabled:input.enabled,contact,catalogs};
}

export function boothCards(manager:string,team:string[],existing:Record<string,string>={}){
 return Object.fromEntries([...new Set([manager,...team])].map(member=>[member,existing[member]||crypto.randomUUID()]));
}

export async function storeBoothCatalog(db:D1Database,input:{event:string;id:string;actor:string;title:string;filename:string;bytes:Uint8Array<ArrayBuffer>}){
 if(!eventIdPattern.test(input.event)||!catalogIdPattern.test(input.id))return fail('شناسهٔ رویداد یا کاتالوگ معتبر نیست.');
 const title=clean(input.title,160);
 if(!title)return fail('عنوان کاتالوگ را وارد کنید.');
 const invalidFile=catalogFileProblem(input.filename,input.bytes.byteLength);
 if(invalidFile)return fail(invalidFile);
 const problem=catalogPdfProblem(input.bytes);
 if(problem)return fail(problem);
 const hash=await sha256(input.bytes),existing=await fileRow(db,input.id);
 function compatible(row:FileRow|null){
  if(!row)return false;
  const data=JSON.parse(row.data) as FileData;
  return data.event===input.event&&data.actor===input.actor&&data.filename===input.filename&&data.title===title&&data.sha256===hash;
 }
 if(existing){
  if(!compatible(existing))return fail('این شناسهٔ کاتالوگ قبلاً استفاده شده است.',409);
  return catalogProjection(existing.id,JSON.parse(existing.data));
 }
 const objectKey='booth-catalogs/'+input.event+'/'+crypto.randomUUID();
 const data:FileData={event:input.event,actor:input.actor,title,filename:input.filename,size:input.bytes.length,sha256:hash,objectKey};
 const bucket=firmwareBucket(),now=new Date().toISOString();
 await bucket.put(objectKey,input.bytes,{sha256:hash});
 try{
  const saved=await db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'booth_catalog_file',?,1,?,?) ON CONFLICT(id) DO NOTHING")
   .bind(input.id,JSON.stringify(data),now,now).run();
  if(saved.meta.changes)return catalogProjection(input.id,data);
  const previous=await fileRow(db,input.id);
  if(!compatible(previous))return fail('این شناسهٔ کاتالوگ قبلاً استفاده شده است.',409);
  await bucket.delete(objectKey).catch(()=>{});
  return catalogProjection(input.id,JSON.parse(previous!.data));
 }catch(error){
  let latest:FileRow|null;
  try{latest=await fileRow(db,input.id)}catch{throw error;}
  if(latest&&(JSON.parse(latest.data) as FileData).objectKey===objectKey)return catalogProjection(input.id,data);
  await bucket.delete(objectKey).catch(()=>{});
  throw error;
 }
}

export async function publicBoothCard(event:string,token:string){
 if(!eventIdPattern.test(event)||!boothTokenPattern.test(token))return null;
 const db=storage(),row=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='booth_event'").bind(event).first<{data:string}>();
 if(!row)return null;
 const data=JSON.parse(row.data) as EventPublicData;
 if(!data.publicSettings?.enabled)return null;
 const contact=data.publicSettings.contact;
 const card={event:data.name,contact:{...contact,website:contact.website||defaultExhibitionContact.website},catalogs:data.publicSettings.catalogs};
 if(data.eventCardToken===token)return {...card,presenter:null};
 const member=Object.entries(data.publicCards||{}).find(([,value])=>value===token)?.[0];
 if(!member||(data.manager!==member&&!data.team.includes(member)))return null;
 const active=await db.prepare("SELECT name,permissions FROM app_members WHERE id=? AND status='active'").bind(member).first<{name:string;permissions:string}>();
 if(!active)return null;
 const permissions=storedAccessPermissions(active.permissions);
 if(permissions.salesAgentId||permissions.serviceAgentId||permissions.hospitalCenterId)return null;
 return {...card,presenter:active.name};
}

export async function publicBoothCatalog(event:string,token:string,id:string){
 const card=await publicBoothCard(event,token);
 if(!card||!card.catalogs.some(file=>file.id===id))return null;
 return readBoothCatalog(storage(),event,id);
}

export async function savedBoothCatalog(db:D1Database,event:string,id:string){
 if(!eventIdPattern.test(event)||!catalogIdPattern.test(id))return null;
 const row=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='booth_event'").bind(event).first<{data:string}>();
 if(!row)return null;
 const data=JSON.parse(row.data) as EventPublicData;
 if(!data.publicSettings?.catalogs.some(file=>file.id===id))return null;
 return readBoothCatalog(db,event,id);
}

async function readBoothCatalog(db:D1Database,event:string,id:string){
 if(!catalogIdPattern.test(id))return null;
 const row=await fileRow(db,id);
 if(!row)return null;
 const file=JSON.parse(row.data) as FileData;
 if(file.event!==event)return null;
 const object=await firmwareBucket().get(file.objectKey);
 if(!object||object.size!==file.size)return null;
 return {file,body:object.body};
}

export const exhibitionAssetHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"sandbox; default-src 'none'"};

export function exhibitionPdfResponse(value:NonNullable<Awaited<ReturnType<typeof readBoothCatalog>>>,cacheControl='no-store'){
 const filename=encodeURIComponent(value.file.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
 return new Response(value.body,{headers:{...exhibitionAssetHeaders,'Cache-Control':cacheControl,'Content-Type':'application/pdf','Content-Disposition':"attachment; filename=catalog.pdf; filename*=UTF-8''"+filename,'Content-Length':String(value.file.size)}});
}
