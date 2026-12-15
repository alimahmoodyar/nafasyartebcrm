import {asciiDigits} from './batch-number';
import {productProductionMode,type Row} from './model';

export async function saveProductEdit(old:Row,draft:Row['data'],accountId:string,send=fetch){
 const trace='PRD-'+crypto.randomUUID();
 const url='/api/records?trace='+trace;
 const previous=JSON.stringify(old.data);
 const body=JSON.stringify({id:old.id,previous,data:draft});
 const expected={...draft};
 if(productProductionMode(expected)==='project')delete expected.warrantyMonths;
 if(expected.accountingCode!==undefined)expected.accountingCode=expected.accountingCode===old.data.accountingCode?expected.accountingCode:asciiDigits(expected.accountingCode.trim());
 else if(old.data.accountingCode!==undefined)expected.accountingCode=old.data.accountingCode;
 const conflict='اطلاعات محصول تغییر کرده است. پیش از ادامه، محصول را دوباره باز کنید.';
 const unknown='نتیجهٔ ذخیره مشخص نشد. وضعیت محصول را در فهرست بررسی کنید.';
 async function call(path:string,init:RequestInit){
  try{
   const res=await send(path,{...init,cache:'no-store',signal:AbortSignal.timeout(15000)});
   const data=await res.json().catch(()=>null) as {record?:Row;error?:string;accountId?:string;records?:Row[]}|null;
   return {res,data};
  }catch{return null}
 }
 for(let attempt=0;attempt<2;attempt++){
  const reply=await call(url,{method:'PATCH',headers:{'Content-Type':'application/json'},body});
  if(reply?.res.ok&&reply.data?.record?.id===old.id&&reply.data.record.kind==='product')return {record:reply.data.record};
  if(reply&&!reply.res.ok&&reply.res.status<500&&reply.res.status!==408&&!(attempt&&reply.res.status===409))
   throw new Error(reply.data?.error||('درخواست ذخیره پذیرفته نشد. کد '+reply.res.status+' · پیگیری '+trace));
  await new Promise(resolve=>setTimeout(resolve,500));
  const check=await call(url+'&productId='+encodeURIComponent(old.id),{});
  const current=check?.res.ok&&accountId&&check.data?.accountId===accountId
   ?check.data.records?.find(r=>r.id===old.id&&r.kind==='product'):undefined;
  if(!current?.data)throw new Error(unknown+' شماره پیگیری '+trace);
  if(Object.keys(current.data).length===Object.keys(expected).length&&Object.keys(expected).every(k=>current.data[k]===expected[k]))return {record:current};
  if(JSON.stringify(current.data)!==previous)throw new Error(conflict+' شماره پیگیری '+trace);
 }
 throw new Error('هنوز تغییرات در سرور دیده نشد. پیش از تلاش دوباره وضعیت محصول را بررسی کنید. شماره پیگیری '+trace);
}
