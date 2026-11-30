import {usesSalesCallSample,withSalesCallSample} from '@/lib/sales-call-sample';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {readSalesCalls,writeSalesCall} from '@/lib/sales-calls';
import {syncLeadTasks} from '@/lib/sales-lead-tasks';
import {syncSalesTasks} from '@/lib/sales-tasks';

const companyCall=(request?:Request)=>!!request&&new URL(request.url).searchParams.get('scope')==='company';

export async function GET(request?:Request){
 try{
  const u=await requireAccess(),read=()=>readSalesCalls(u);
  return Response.json(await (companyCall(request)?read():withSalesCallSample(u,read)),{headers:{'Cache-Control':'private, no-store'}});
 }
 catch(e){return accessResponse(e)||Response.json({error:'دریافت تماس‌ها انجام نشد.'},{status:503});}
}

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const body=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  const u=await requireAccess(),sample=!companyCall(request)&&usesSalesCallSample(u);
  const write=()=>writeSalesCall(u,body);
  const result=await (sample?withSalesCallSample(u,write):write());
  const followupPending=!sample&&await Promise.allSettled([syncSalesTasks(),syncLeadTasks()]).then(results=>results.some(r=>r.status==='rejected'));
  return Response.json({...result,followupPending});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت تماس انجام نشد. دوباره تلاش کنید.'},{status:409});}
}
