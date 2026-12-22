import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {readCosts,writeCost} from '@/lib/fleet-costs';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
export async function GET(req:Request){
 try{return Response.json(await readCosts(await requireAccess(),new URL(req.url).searchParams),{headers});}
 catch(e){return accessResponse(e)||Response.json({error:'هزینه‌های خودرو دریافت نشد.'},{status:503,headers});}
}
export async function POST(req:Request){
 try{
   checkOrigin(req);
   const user=await requireAccess();
   const b=JSON.parse(new TextDecoder().decode(await boundedBody(req,150000)));
   return Response.json(await writeCost(user,b),{headers});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت هزینه تأیید نشد. اطلاعات را تازه کنید و دوباره بررسی کنید.'},{status:409,headers});}
}
