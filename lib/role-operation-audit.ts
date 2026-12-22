import {AsyncLocalStorage} from 'node:async_hooks';
import {storage} from './storage';
import {session,accessResponse} from './authorization';

const nested=new AsyncLocalStorage<boolean>();
// Strict projection. Never persist free text, credentials, cookies, file contents or request URLs.
const keys=['jobId','batchId','materialId','recordId','taskId','warehouseId','missionId','orderId','productId','requestId','id','mode','action','kind'];
function fields(value:any){
 const out:Record<string,string>={};
 for(const k of keys){
  const v=value?.[k];
  if((typeof v==='string'||typeof v==='number')&&/^[a-zA-Z0-9._:-]{1,160}$/.test(String(v)))out[k]=String(v);
 }
 return out;
}
async function references(req:Request){
 const query=new URL(req.url).searchParams;
 const ids=fields(Object.fromEntries(keys.map(k=>[k,query.get(k)])));
 if(!req.body||!req.headers.get('content-type')?.includes('application/json')||Number(req.headers.get('content-length'))>65536)return ids;
 const reader=req.clone().body!.getReader();
 try{
  const decoder=new TextDecoder();
  let n=0,s='';
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   n+=value.length;
   if(n>65536)return ids;
   s+=decoder.decode(value,{stream:true});
  }
  return {...ids,...fields(JSON.parse(s+decoder.decode()))};
 }catch{return ids}finally{void reader.cancel().catch(()=>{})}
}
const failed=(message:string,status=503)=>Response.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
export async function auditedRoleRequest(req:Request,route:string,dispatch:()=>Promise<Response>){
 if(nested.getStore())return dispatch();
 let account;
 try{account=await session()}catch(e){return accessResponse(e)||failed('هویت مدیر تأیید نشد.')}
 const role=account.actingRole;
 if(!role||req.method!=='GET'&&req.headers.get('x-hamnafas-role-operation')!==role.selection)
  return failed('نقش فعال تغییر کرده است. صفحه را دوباره باز کنید.',409);
 const db=storage(),key=crypto.randomUUID(),ids=await references(req);
 const target=ids.jobId||ids.batchId||ids.materialId||ids.recordId||ids.taskId||ids.missionId||ids.orderId||ids.id||ids.requestId||route;
 const detail={actorType:'administrator',actorName:account.name,profileId:role.id,roleTitle:role.title,selection:role.selection,
  warehouseId:ids.warehouseId||role.warehouseId,scope:role.warehouseId||role.buyerId||role.missionId,route,method:req.method,ids};
 let batchIds:string[]|undefined;
 const log=(stage:string,status?:number)=>db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)')
  .bind(stage==='started'?key:'result:'+key,account.userId,target,'role_operation_'+stage,JSON.stringify({...detail,operationId:key,status,batchIds}),new Date().toISOString()).run();
 try{await log('started')}catch{return failed('ثبت سابقه ممکن نشد. عملیات آغاز نشد.')}
 let response:Response;
 try{response=await nested.run(true,dispatch)}
 catch(e){await log('exception',500);throw e}
 if(response.ok&&ids.mode==='opening_labels'&&/\/(warehouse\/helpers|production)(\/route.ts)?$/.test(route)){
  try{
   const result=await response.clone().json() as {batches?:{id:string}[]};
   if(Array.isArray(result.batches))batchIds=result.batches.map(row=>fields(row).id).filter(Boolean);
  }catch{/* Request ID and material remain available for reconciliation. */}
 }
 try{await log(response.ok?'completed':'rejected',response.status)}
 catch{
  // Never run the business command a second time on a logging failure.
  return failed('نتیجهٔ عملیات در سابقه تأیید نشد. پیش از تکرار، وضعیت رکورد را بررسی کنید. کد پیگیری '+key);
 }
 return response;
}
