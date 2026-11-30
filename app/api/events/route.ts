import {AccessError,accessResponse,checkOrigin,requireAccess} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {deskActor,deskRead,deskWrite} from '@/lib/event-desk';
import {tracksDailyWork} from '@/lib/daily-work';
const failure=(e:unknown)=>accessResponse(e)||Response.json({error:'عملیات رویداد انجام نشد. فهرست را تازه کنید.'},{status:409});
export async function GET(req:Request){try{
 const user=await requireAccess(),account=req.headers.get('x-assistant-account');
 if(account&&account!==user.userId)throw new AccessError('حساب ورود تغییر کرده است؛ صفحه را تازه کنید.',409);
 const result=await deskRead(await deskActor(user),new URL(req.url).searchParams);
 return Response.json({...result,...(('events' in result||new URL(req.url).searchParams.get('home')==='1')&&tracksDailyWork(user)?{workAccount:user.userId}:{})},{headers:{'Cache-Control':'private, no-store'}});
}catch(e){return failure(e)}}
export async function POST(req:Request){try{checkOrigin(req);const u=await requireAccess(),account=req.headers.get('x-assistant-account');if(account&&account!==u.userId)throw new AccessError('حساب ورود تغییر کرده است.',409);return Response.json(await deskWrite(u,await deskActor(u),JSON.parse(new TextDecoder().decode(await boundedBody(req,250000)))))}catch(e){return failure(e)}}
