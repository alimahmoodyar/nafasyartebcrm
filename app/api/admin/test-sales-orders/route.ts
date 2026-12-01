import {AccessError,accessResponse,checkOrigin} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';
import {previewTestSalesOrders,removeTestSalesOrders,testOrderAdmin,testOrderSelection,testSalesOrders} from '@/lib/test-sales-orders';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
const failure=(error:unknown)=>accessResponse(error)||json({error:'پاک‌سازی انجام نشد. سفارش‌ها را تازه‌سازی و دوباره بررسی کنید.'},409);

export async function GET(request:Request){
 try{
  await testOrderAdmin();
  return json(await testSalesOrders(storage(),new URL(request.url).searchParams));
 }catch(error){return failure(error);}
}

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const user=await testOrderAdmin();
  if(request.headers.get('x-assistant-account')!==user.userId)throw new AccessError('حساب ورود تغییر کرده است. صفحه را تازه کنید.',409);
  const body:Record<string,unknown>=JSON.parse(new TextDecoder().decode(await boundedBody(request,10000)));
  if(!body||typeof body!=='object')throw new AccessError('درخواست پاک‌سازی معتبر نیست.',400);
  const selection=testOrderSelection(body),db=storage();
  if(body.mode==='preview')return json(await previewTestSalesOrders(db,selection));
  if(body.mode!=='delete'||body.confirmed!==true||typeof body.id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.id)||
     typeof body.token!=='string'||!/^[0-9a-f]{64}$/.test(body.token))
   throw new AccessError('پیش‌نمایش و تأیید حذف لازم است.',400);
  return json(await removeTestSalesOrders(db,user.userId,selection,body.id,body.token));
 }catch(error){return failure(error);}
}
