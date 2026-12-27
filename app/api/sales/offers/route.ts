import {accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {liveSalesUser} from '@/lib/sales';
import {offerMatches,offerList,previewOffer,storeOffer} from '@/lib/price-offers';
import {boundedBody} from '@/lib/firmware-storage';

const json=(value:unknown)=>Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams;
  return json(await offerList(await liveSalesUser(await requireAccess()),Number(q.get('page')||1),q.get('filter')||'all'));
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت پیشنهادها انجام نشد.'},{status:503})}
}
export async function POST(request:Request){
 try{
  checkOrigin(request);
  const u=await liveSalesUser(await requireAccess()),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,16000)));
  if(b.mode==='match')return json(await offerMatches(u,b.number));
  return json(b.mode==='preview'?await previewOffer(u,b):await storeOffer(u,b));
 }catch(e){return accessResponse(e)||Response.json({error:'درخواست پیشنهاد قیمت معتبر نیست.'},{status:400})}
}
