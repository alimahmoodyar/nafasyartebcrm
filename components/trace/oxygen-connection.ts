// Keep the sensor probe isolated from board tickets, serial allocation and the
// board's "probe"/"start" commands. No firmware bytes pass through the browser.
import type {SwdInfo} from './station-version';
export type SensorLink = SwdInfo & {
  reflash83?:boolean; managed83?:boolean; stationVersion?:string; bridge:boolean; usb:boolean; chip?:string; run?:string; agent?:string; calibration?:boolean; problem?:string;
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
  if(policy.protocol!==protocol||policy.target!=='STM32F030K6'||(policy.release!==null&&policy.release!=='R2.1'))
    throw Error('سازگاری نسخهٔ ایستگاه و سنسور تأیید نشد.');
  return policy.release==='R2.1';
}
export async function probeSensor(signal:AbortSignal,managed=false):Promise<SensorLink>{
  const run=crypto.randomUUID();
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(32000)]);
  const old={bridge:true,usb:false,problem:'واسط فعلی سنسور را پشتیبانی نمی‌کند. آخرین نسخه را از تنظیمات ایستگاه بگیرید.'};
  for(let i=0;i<40;++i){
    if(i)await new Promise(resolve=>setTimeout(resolve,750));
    timeout.throwIfAborted();
    const res=await fetch('http://127.0.0.1:18746/hn/',{
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:timeout,
      headers:{'Content-Type':'application/json','X-HamNafas':'1'},
      body:JSON.stringify({action:i?'oxygen-status':'oxygen-probe',run,protocol:managed?'HN-O2-83':undefined})
    });
    if(res.status===409)return old;
    if(!res.ok)throw Error();
    const data=fields(await res.json());
    if(data.protocol!==protocol)return old;
    if(data.run!==run)throw Error();
    if(data.phase==='probing')continue;
    const stationVersion=typeof data.stationVersion==='string'?data.stationVersion:undefined;
    if(data.phase==='busy')return {stationVersion,bridge:true,usb:false,problem:'ایستگاه مشغول است یا رسید قبلی باز مانده است. پس از پایان کار دوباره بررسی کنید.'};
    if(data.phase!=='ready')throw Error();
    const usb=data.usb===true&&data.tool===true;
    if(usb&&typeof data.chip==='string'&&/^[a-f0-9]{24}$/.test(data.chip)&&!/^0+$|^f+$/.test(data.chip))
      return {reflash83:data.reflash83===true,managed83:data.managed83===true,stationVersion,bridge:true,usb,chip:data.chip,run,
        swdKHz:typeof data.swdKHz==='number'?data.swdKHz:undefined,swdReported:data.swdReported===true,
        calibration:data.calibration==='R2-3PT',agent:(managed?data.managed83===true:data.release==='R2.1')&&typeof data.agent==='string'&&/^[89a-f][a-f0-9]{510}[13579bdf]$/.test(data.agent)?data.agent:undefined};
    return {stationVersion,bridge:true,usb,problem:typeof data.advice==='string'&&data.advice?data.advice.slice(0,240):'اتصال سنسور تأیید نشد.'};
  }
  throw Error();
}

export async function programSensor(link:SensorLink,signal:AbortSignal,progress:(step:number)=>void){
  const {chip,run,agent}=link;
  if(!chip||!run||!agent)throw Error('اتصال سنسور را بررسی کنید.');
  const ticket=await fetch('/api/board-station/oxygen',{
    method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'issue',release:'R2.1',confirmBench:true,chip,agent})
  });
  if(!ticket.ok)throw Error('مجوز آزمون از هم‌نفس دریافت نشد. دسترسی و نسخهٔ فایل را بررسی کنید.');
  const {envelope}=fields(await ticket.json());
  if(typeof envelope!=='string'||!envelope)throw Error('پاسخ مجوز آزمون معتبر نیست.');
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(180000)]);
  const uncertain='نتیجهٔ پروگرام مشخص نیست. تا بررسی وضعیت، اتصال را قطع نکنید و دوباره پروگرام نکنید.';
  let step=0;
  for(let first=true;;first=false){
    let data;
    try{
      if(!first)await new Promise(resolve=>setTimeout(resolve,1000));
      const res=await fetch('http://127.0.0.1:18746/hn/',{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:timeout,
        headers:{'Content-Type':'application/json','X-HamNafas':'1'},
        body:JSON.stringify(first?{action:'oxygen-start',protocol,run,lab:true,envelope}:{action:'oxygen-progress',protocol,run})
      });
      if(!res.ok)throw Error();
      data=fields(await res.json());
    }catch{throw Error(uncertain)}
    if(data.protocol!==protocol||data.run!==run||data.chip!==chip||typeof data.step!=='number'||
       !Number.isInteger(data.step)||data.step<step||data.step>6)throw Error(uncertain);
    if(data.phase==='done'&&data.step===6){progress(6);return}
    if(data.phase==='failed')throw Error(typeof data.message==='string'&&data.message?data.message.slice(0,300):'پروگرام سنسور کامل نشد.');
    if(data.phase!=='running')throw Error(uncertain);
    step=data.step;
    progress(Math.min(step,5));
  }
}
