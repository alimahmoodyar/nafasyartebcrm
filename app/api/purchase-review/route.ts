import {requireAdmin,checkOrigin,accessResponse,AccessError} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {boundedBody} from '@/lib/firmware-storage';
import {reviewAccess,reviewPage,saveReview} from '@/lib/purchase-review-server';

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
function error(e:unknown){return accessResponse(e)??json({error:'نتیجه مشخص نیست. فهرست را تازه کنید.'},500)}
export async function GET(request:Request){
 try{return json(await reviewPage(storage(),await requireAdmin(),new URL(request.url).searchParams))}
 catch(e){return error(e)}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const u=await requireAdmin();reviewAccess(u,true);
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new AccessError('نوع درخواست نامعتبر است.',400);
  const bytes=await boundedBody(request,24000);
  let body;
  try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{throw new AccessError('درخواست نامعتبر است.',400)}
  return json(await saveReview(storage(),u,body));
 }catch(e){return error(e)}
}
