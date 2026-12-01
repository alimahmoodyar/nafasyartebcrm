import {accessResponse,AccessError,checkOrigin,requireAccess} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {boundedBody,firmwareBucket} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';
import {sha256} from '@/lib/firmware';
import {validateBatchFile,MAX_BATCH_FILE_BYTES} from '@/lib/batch-files';
import {serviceContractWorkspace,applyServiceContract,type ContractAttachment} from '@/lib/service-contracts';
import {syncServiceContractTasks} from '@/lib/service-contract-tasks';

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
async function get(request?:Request){
 try{
  const u=await requireAccess(),q=request?new URL(request.url).searchParams:new URLSearchParams(),data=await serviceContractWorkspace(u,q.get('agency')||'');
  if(q.has('file')){
   const attachment:ContractAttachment|undefined=data.contracts.find(c=>c.id===q.get('file'))?.data.attachment;
   if(!attachment)throw new AccessError('فایل قرارداد پیدا نشد.',404);
   const stored=await firmwareBucket().get(attachment.objectKey);
   const bytes=await stored?.arrayBuffer();
   if(!bytes||bytes.byteLength!==attachment.size||await sha256(bytes)!==attachment.sha256)throw new AccessError('فایل قرارداد در دسترس نیست.',503);
   const filename=encodeURIComponent(attachment.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
   return new Response(bytes,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+filename,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"}});
  }
  await syncServiceContractTasks();
  return json({...data,contracts:data.contracts.map(c=>c.data.attachment?{...c,data:{...c.data,attachment:{filename:c.data.attachment.filename,size:c.data.attachment.size}}}:c)});
 }catch(error){return accessResponse(error)||json({error:'دریافت قرارداد نمایندگی انجام نشد.'},503);}
}

async function post(request:Request){
 let objectKey='',id='';
 try{
  checkOrigin(request);
  const user=await requireAccess(),ct=request.headers.get('content-type')||'';
  let result;
  if(ct.startsWith('multipart/form-data;')){
   const data=await boundedBody(request,MAX_BATCH_FILE_BYTES+20000);
   const form=await new Response(data,{headers:{'Content-Type':ct}}).formData();
   const input=form.get('metadata'),file=form.get('file');
   if(typeof input!=='string'||input.length>16000||!file||typeof file==='string'||form.getAll('file').length!==1)throw new AccessError('یک فایل و اطلاعات قرارداد لازم است.',400);
   validateBatchFile(file.name,file.size);
   if(!/\.(pdf|docx?|png|jpe?g|webp)$/i.test(file.name))throw new AccessError('فایل قرارداد باید PDF، Word یا تصویر باشد.',400);
   const body=JSON.parse(input),bytes=await file.arrayBuffer(),hash=await sha256(bytes);
   id=body.mode==='receive'?body.contractId:body.id;
   result=await applyServiceContract(user,body,{filename:file.name,size:file.size,sha256:hash},async()=>{
    objectKey='service-contract/'+id+'/'+crypto.randomUUID();
    await firmwareBucket().put(objectKey,bytes,{httpMetadata:{contentType:'application/octet-stream'},sha256:hash});
    return objectKey;
   });
  }else{
   result=await applyServiceContract(user,JSON.parse(new TextDecoder().decode(await boundedBody(request,16000))));
  }
  try{await syncServiceContractTasks();}catch{console.error('Contract warning projection deferred');}
  return json(result);
 }catch(error){
  if(objectKey)try{
   const record=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='as_service_contract'").bind(id).first();
   if(record&&JSON.parse(String(record.data)).attachment?.objectKey===objectKey)return json({saved:true,id});
   await firmwareBucket().delete(objectKey);
  }catch{console.error('Contract attachment reconciliation deferred');}
  return accessResponse(error)||json({error:/constraint|SQLITE|D1/i.test(String(error))?'قرارداد هم‌زمان تغییر کرده. اطلاعات را تازه کنید.':error instanceof Error?error.message:'ثبت قرارداد انجام نشد.'},409);
 }
}
export const GET=withServiceRolePreview(get);
export const POST=withServiceRolePreview(post);
