import {requireAccess,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {normalizeFirmware,firmwareIdentity,sha256} from '@/lib/firmware';
import {boundedBody,firmwareFile,firmwareRecord,withFirmwareFile,type FirmwareFile} from '@/lib/firmware-storage';
import type {Row} from '@/lib/model';
export async function GET(){try{
 const actor=await requireAccess('firmware');
 const [records,files]=await Promise.all([storage().prepare("SELECT * FROM records WHERE kind='firmware' ORDER BY created DESC, id").all(),storage().prepare('SELECT * FROM firmware_files').all<FirmwareFile>()]);
 return Response.json({canEditNotes:actor.isAdmin,records:records.results.map((r:any)=>withFirmwareFile({id:r.id,kind:r.kind,created:r.created,data:JSON.parse(r.payload)},files.results.find(f=>f.version_id===r.id)||null))},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت نسخه‌ها انجام نشد؛ دوباره تلاش کنید.'},{status:503});}}
export async function PATCH(request:Request){
 try{
  checkOrigin(request);
  const actor=await requireAccess('firmware','write');
  if(!actor.isAdmin)throw new AccessError('فقط مدیر سیستم می‌تواند توضیحات نسخه را ویرایش کند.',403);
  const bytes=await boundedBody(request,52000);
  let input;
  try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
  catch{throw new AccessError('درخواست ویرایش معتبر نیست.',400);}
  if(!input||typeof input!=='object'||Array.isArray(input)||
     Object.keys(input).some(k=>!['id','previousNotes','notes'].includes(k))||
     typeof input.id!=='string'||!/^firmware:[a-f0-9]{64}$/.test(input.id)||
     typeof input.previousNotes!=='string'||input.previousNotes.length>4000||
     typeof input.notes!=='string'||!input.notes.trim()||input.notes.length>4000||input.notes.includes('\0'))
   throw new AccessError('شناسهٔ نسخه و توضیحات معتبر تا ۴۰۰۰ نویسه لازم است.',400);
  const {id,previousNotes}=input,notes=input.notes.trim();
  const current=await firmwareRecord(id);
  const conflict='توضیحات قبلاً تغییر کرده است. متن خود را کپی کنید و فهرست را تازه کنید.';
  if((current.data.notes??'')!==previousNotes)throw new AccessError(conflict,409);
  if(notes!==previousNotes){
   const db=storage(),auditId=crypto.randomUUID();
   // Both statements use the same condition in one atomic D1 batch.
   const match="id=? AND kind='firmware' AND coalesce(json_extract(payload,'$.notes'),'')=?";
   const [,update]=await db.batch([
    db.prepare(`INSERT INTO access_audit(id,actor,target,action,before,after,at)
     SELECT ?,?,id,'edit_firmware_notes',?,?,? FROM records WHERE ${match}`)
     .bind(auditId,actor.userId,JSON.stringify({notes:previousNotes}),JSON.stringify({notes}),new Date().toISOString(),id,previousNotes),
    db.prepare(`UPDATE records SET payload=json_set(payload,'$.notes',?) WHERE ${match}`).bind(notes,id,previousNotes)
   ]);
   if(update.meta.changes!==1)throw new AccessError(conflict,409);
  }
  const record=withFirmwareFile(await firmwareRecord(id),await firmwareFile(id));
  return Response.json({record});
 }catch(e){return accessResponse(e)||Response.json({error:'ذخیرهٔ توضیحات تأیید نشد. فهرست را تازه کنید.'},{status:503});}
}
export async function POST(request:Request){try{
 checkOrigin(request);const actor=await requireAccess('firmware','write');const bytes=await boundedBody(request,20000);
 let input:unknown;try{input=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new AccessError('مشخصات نسخه معتبر نیست.',400);}
 let data:Record<string,string>;try{data=normalizeFirmware(input);}catch(e){throw new AccessError((e as Error).message,400);}
 const id='firmware:'+await sha256(new TextEncoder().encode(firmwareIdentity(data)));
 const created=new Date().toISOString();data={...data,createdBy:actor.name};const record:Row={id,kind:'firmware',created,data};
 await storage().batch([
  storage().prepare('INSERT INTO records(id,kind,payload,created) VALUES(?,?,?,?)').bind(id,'firmware',JSON.stringify(data),created),
  storage().prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,id,'create_firmware',JSON.stringify(record),created)
 ]);
 return Response.json({record},{status:201});
 }catch(e){const denied=accessResponse(e);if(denied)return denied;if((e as Error).message?.includes('UNIQUE'))return Response.json({error:'این نام و شماره نسخه برای همین مدل دستگاه و برد قبلاً ثبت شده است.'},{status:409});console.error('Firmware metadata save failed');return Response.json({error:'ذخیره نسخه تأیید نشد؛ فهرست را تازه کنید و دوباره بررسی کنید.'},{status:503});}}
