import {AccessError,accessResponse,requireAdmin} from '@/lib/authorization';
import {dailyWorkReport,tracksDailyWork} from '@/lib/daily-work';
import {storage} from '@/lib/storage';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};

export async function GET(request:Request){
 try{
  const user=await requireAdmin();
  if(!tracksDailyWork(user))throw new AccessError('با حساب مدیر سامانه وارد شوید.',403);
  return Response.json(await dailyWorkReport(storage(),new URL(request.url).searchParams),{headers});
 }catch(error){
  const response=accessResponse(error)||Response.json({error:'گزارش کارکرد موقتاً در دسترس نیست.'},{status:503});
  for(const [name,value] of Object.entries(headers))response.headers.set(name,value);
  return response;
 }
}
