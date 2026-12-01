import {AccessError,accessResponse,checkOrigin} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {storage} from '@/lib/storage';
import {previewTestSalesOrders,removeTestSalesOrders,testOrderAdmin,testOrderSelection,testSalesOrders} from '@/lib/test-sales-orders';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
function failure(error:unknown,stage:'list'|'request'|'preview'|'delete'){
 const expected=accessResponse(error);
 if(expected)return expected;
 const parts:string[]=[];
 for(let cause=error,i=0;cause instanceof Error&&i<4;i++,cause=cause.cause)parts.push(cause.message);
 const detail=parts.join(' ');
 if(stage==='delete'&&/CHECK constraint failed.*inventory_operation_guard/i.test(detail))
  return json({error:'سفارش یا یکی از پرونده‌های وابسته هم‌زمان تغییر کرد. پیش‌نمایش تازه بگیرید.'},409);
 const reference=crypto.randomUUID();
 const reason=/no such (?:table|column)/i.test(detail)?'schema':/malformed JSON/i.test(detail)?'data':/SQLITE_BUSY|database is locked|timeout/i.test(detail)?'busy':'unexpected';
 console.error('Test sales order cleanup failed',{stage,reason,reference});
 const status=stage==='preview'?'پیش‌نمایش پاک‌سازی':stage==='delete'?'حذف سفارش‌های انتخابی':'دریافت اطلاعات سفارش';
 const hint=reason==='schema'?' ساختار پایگاه داده باید بررسی شود.':reason==='data'?' دادهٔ یکی از پرونده‌ها نیاز به بررسی دارد.':'';
 return json({error:status+' انجام نشد.'+hint+' کد پیگیری '+reference},503);
}

export async function GET(request:Request){
 try{
  await testOrderAdmin();
  return json(await testSalesOrders(storage(),new URL(request.url).searchParams));
 }catch(error){return failure(error,'list');}
}

export async function POST(request:Request){
 let stage:'request'|'preview'|'delete'='request';
 try{
  checkOrigin(request);
  const user=await testOrderAdmin();
  if(request.headers.get('x-assistant-account')!==user.userId)throw new AccessError('حساب ورود تغییر کرده است. صفحه را تازه کنید.',409);
  const raw=await boundedBody(request,10000);
  let body:Record<string,unknown>;
  try{body=JSON.parse(new TextDecoder().decode(raw));}
  catch{throw new AccessError('درخواست پاک‌سازی معتبر نیست.',400);}
  if(!body||typeof body!=='object'||Array.isArray(body))throw new AccessError('درخواست پاک‌سازی معتبر نیست.',400);
  const selection=testOrderSelection(body),db=storage();
  if(body.mode==='preview'){stage='preview';return json(await previewTestSalesOrders(db,selection));}
  if(body.mode!=='delete'||body.confirmed!==true||typeof body.id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.id)||
     typeof body.token!=='string'||!/^[0-9a-f]{64}$/.test(body.token))
   throw new AccessError('پیش‌نمایش و تأیید حذف لازم است.',400);
  stage='delete';
  return json(await removeTestSalesOrders(db,user.userId,selection,body.id,body.token));
 }catch(error){return failure(error,stage);}
}
