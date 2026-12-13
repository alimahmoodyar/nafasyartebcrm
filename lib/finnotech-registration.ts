function publicIPv4(value:string){
 if(!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value))return false;
 const octets=value.split('.').map(Number),[a,b,c]=octets;
 return octets.every(n=>n<256)&&a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&
  !(a===172&&b>=16&&b<=31)&&!(a===100&&b>=64&&b<=127)&&
  !(a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99))&&
  !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113);
}
const providers=[
 ['ipify','https://api.ipify.org'],
 ['Amazon Check IP','https://checkip.amazonaws.com/'],
 ['ident.me','https://4.ident.me/'],
 ['icanhazip','https://ipv4.icanhazip.com/']
] as const;

const timeoutMs=6000;
function failure(error:unknown,signal:AbortSignal){
 const e=error as {name?:string;code?:string;cause?:{code?:string}};
 const code=String(e?.cause?.code??e?.code??'');
 if(signal.aborted||e?.name==='TimeoutError'||/TIMEOUT|ETIMEDOUT/.test(code))return 'پایان مهلت ۶ ثانیه‌ای پاسخ';
 if(['ENOTFOUND','EAI_AGAIN','EAI_FAIL'].includes(code))return 'خطای DNS در یافتن نشانی سرویس';
 if(/CERT|TLS|SSL|VERIFY_LEAF_SIGNATURE/.test(code))return 'خطای ارتباط امن یا اعتبار گواهی TLS';
 if(code==='ECONNREFUSED')return 'سرویس اتصال را رد کرد';
 if(['EHOSTUNREACH','ENETUNREACH'].includes(code))return 'مسیر شبکه در دسترس نیست';
 if(['ECONNRESET','UND_ERR_SOCKET','EPIPE'].includes(code))return 'ارتباط هنگام دریافت پاسخ قطع شد';
 return 'ارتباط با سرویس برقرار نشد یا پاسخ ناقص بود. علت دقیق در سرور مشخص نیست.';
}
async function probe([provider,url]:typeof providers[number]){
 const start=Date.now();
 const result=(message:string,ip='',status?:number)=>({provider,ip,message,status,ms:Math.max(0,Date.now()-start)});
 let signal:AbortSignal|undefined;
 let status:number|undefined;
 try{
  signal=AbortSignal.timeout(timeoutMs);
  const response=await fetch(url,{cache:'no-store',redirect:'manual',credentials:'omit',signal});
  status=response.status;
  if(!response.ok){
   void response.body?.cancel().catch(()=>{});
   const reason=status>=300&&status<400?'تغییر مسیر مجاز نیست':status===429?'محدودیت تعداد درخواست':status===403?'سرویس دسترسی را رد کرد':status>=500?'خطای سرویس مقصد':'پاسخ ناموفق';
   return result(reason,'',status);
  }
  // Accept one short plain-text address only. Never echo provider bodies or network errors.
  const reader=response.body?.getReader();
  if(!reader)return result('پاسخ خالی بود','',status);
  const bytes=new Uint8Array(128);
  let length=0;
  try{
   for(;;){
    const chunk=await reader.read();
    if(chunk.done)break;
    if(length+chunk.value.length>bytes.length){
     void reader.cancel().catch(()=>{});
     return result('پاسخ بیش از حد طولانی بود','',status);
    }
    bytes.set(chunk.value,length);length+=chunk.value.length;
   }
  }finally{reader.releaseLock();}
  const value=new TextDecoder().decode(bytes.subarray(0,length)).trim();
  if(publicIPv4(value))return result('پاسخ معتبر',value,status);
  const reason=!value?'پاسخ خالی بود':/^[a-f0-9:]*:[a-f0-9:]+$/i.test(value)?'به‌جای IPv4 پاسخ IPv6 دریافت شد':
   /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)&&value.split('.').every(x=>Number(x)<256&&String(Number(x))===x)?'نشانی خصوصی یا رزروشده دریافت شد':'پاسخ حاوی IPv4 معتبر نبود';
  return result(reason,'',status);
 }catch(error){return result(signal?failure(error,signal):'امکان تنظیم مهلت درخواست روی این سرور وجود ندارد','',status);}
}

export async function serverAddresses(){
 const results=await Promise.all(providers.map(probe));
 const valid=results.flatMap(r=>r.ip?[r.ip]:[]);
 return {ips:[...new Set(valid)],checks:valid.length,results,checkedAt:new Date().toISOString()};
}
export type RegistrationReport=Awaited<ReturnType<typeof serverAddresses>>;
