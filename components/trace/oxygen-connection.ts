// Keep the sensor probe isolated from board tickets, serial allocation and the
// board's "probe"/"start" commands. No firmware bytes pass through the browser.
export type SensorLink = {
  bridge:boolean; usb:boolean; chip?:string; problem?:string;
};
const protocol='HN-O2-1';
function fields(data:unknown):Record<string,unknown>{
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('ساختار پاسخ ایستگاه معتبر نیست.');
  return data as Record<string,unknown>;
}
export async function sensorPolicy(signal:AbortSignal){
  const res=await fetch('/api/board-station/oxygen',{cache:'no-store',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
  if(!res.ok)throw Error(res.status===403?'دسترسی مسئول پروگرام تأیید نشد.':'هم‌نفس پاسخ معتبر نداد.');
  const policy=fields(await res.json());
  if(policy.protocol!==protocol||policy.target!=='STM32F030K6'||policy.release!==null)
    throw Error('سازگاری نسخهٔ ایستگاه و سنسور تأیید نشد.');
  return policy.target as string;
}
export async function probeSensor(signal:AbortSignal):Promise<SensorLink>{
  const run=crypto.randomUUID();
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(32000)]);
  const old={bridge:true,usb:false,problem:'واسط فعلی سنسور را پشتیبانی نمی‌کند. نسخهٔ ۱٫۰٫۷ را از تنظیمات ایستگاه بگیرید.'};
  for(let i=0;i<40;++i){
    if(i)await new Promise(resolve=>setTimeout(resolve,750));
    timeout.throwIfAborted();
    const res=await fetch('http://127.0.0.1:18746/hn/',{
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:timeout,
      headers:{'Content-Type':'application/json','X-HamNafas':'1'},
      body:JSON.stringify({action:i?'oxygen-status':'oxygen-probe',run})
    });
    if(res.status===409)return old;
    if(!res.ok)throw Error();
    const data=fields(await res.json());
    if(data.protocol!==protocol)return old;
    if(data.run!==run)throw Error();
    if(data.phase==='probing')continue;
    if(data.phase==='busy')return {bridge:true,usb:false,problem:'ایستگاه مشغول است یا رسید قبلی باز مانده است. پس از پایان کار دوباره بررسی کنید.'};
    if(data.phase!=='ready')throw Error();
    const usb=data.usb===true&&data.tool===true;
    if(usb&&typeof data.chip==='string'&&/^[a-f0-9]{24}$/.test(data.chip)&&!/^0+$|^f+$/.test(data.chip))
      return {bridge:true,usb,chip:data.chip};
    return {bridge:true,usb,problem:typeof data.advice==='string'&&data.advice?data.advice.slice(0,240):'اتصال سنسور تأیید نشد.'};
  }
  throw Error();
}
