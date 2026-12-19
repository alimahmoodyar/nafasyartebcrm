'use client';

import {useEffect,useRef,useState} from 'react';
import {activationRequestId,boardCodeError,boardDigits} from '@/lib/activation-input';
import {formatDate,latinDigits} from '@/lib/persian-date';
import {isActivationPersonalId,type GroupActivationSmsResult,type PhoneActivationDevice,type PhoneActivationResult} from '@/lib/phone-activation-contract';

type SaleStatus='invoiced'|'recorded'|'missing';
const saleLabels:Record<SaleStatus,string>={invoiced:'فروش و فاکتور متصل',recorded:'فروش ثبت شده',missing:'سابقهٔ فروش پیدا نشد'};
const serialPattern=/^[A-Z0-9][A-Z0-9._/-]{0,159}$/;
const maxDevices=30;
type Lookup={device:Pick<PhoneActivationDevice,'serial'|'state'|'devicesKnown'>;snapshot:string;grouped:boolean;siteProfile?:boolean;saleStatus:SaleStatus};
type Draft={name:string;mobile:string;nationalId:string};
type DeviceRow={
 id:number;serial:string;deviceCode:string;saleStatus?:SaleStatus;error?:string;result?:PhoneActivationResult;
};
type Props={
 lookup:(serial:string)=>Promise<Lookup>;
 issue:(body:Record<string,unknown>)=>Promise<PhoneActivationResult>;
 sendSms:(devices:{receiptId:string;deviceCode:string}[])=>Promise<GroupActivationSmsResult>;
 onBack:()=>void;
};

function priorSerial(devices:DeviceRow[],index:number){
 const serial=devices[index].serial.trim();
 return !!serial&&devices.slice(0,index).some(device=>device.serial.trim()===serial);
}

export function GroupActivationForm({lookup,issue,sendSms,onBack}:Props){
 const [draft,setDraft]=useState<Draft>({name:'',mobile:'',nationalId:''});
 const [devices,setDevices]=useState<DeviceRow[]>([{id:0,serial:'',deviceCode:''}]);
 const [busyId,setBusyId]=useState<number|null>(null);
 const [smsBusy,setSmsBusy]=useState(false),[smsStatus,setSmsStatus]=useState('');
 const [handledSms,setHandledSms]=useState<string[]>([]);
 const sendingSms=useRef(false);
 const nextDeviceId=useRef(1),focusDevice=useRef<number|null>(null);
 const requestIds=useRef(new Map<number,string>());
 const buyerLocked=busyId!==null||devices.some(device=>device.result);
 const mobile=latinDigits(draft.mobile.trim()).replace(/^\+98/,'0'),nationalId=latinDigits(draft.nationalId.trim());
 const buyerReady=!!draft.name.trim()&&/^0[1-9]\d{9}$/.test(mobile)&&
  (isActivationPersonalId(nationalId)||/^[1-9]\d{10}$/.test(nationalId));
 const candidate=buyerReady&&busyId===null&&!smsBusy?devices.find((device,index)=>
  !device.result&&!device.error&&serialPattern.test(device.serial.trim())&&!boardCodeError(device.deviceCode,device.serial)&&!priorSerial(devices,index)):undefined;

 useEffect(()=>{
  if(!candidate)return;
  const timer=setTimeout(async()=>{
   const serial=candidate.serial.trim(),customer={name:draft.name,mobile,nationalId};
   setBusyId(candidate.id);
   try{
    const found=await lookup(serial);
    setDevices(previous=>previous.map(device=>device.id===candidate.id?{...device,saleStatus:found.saleStatus}:device));
    if(!found.device.devicesKnown||found.device.state==='review')throw new Error('شناسنامهٔ این سریال باید بررسی شود.');
    if(found.device.state==='activated'&&!found.grouped&&!found.siteProfile)throw new Error('این سریال سابقهٔ فعال‌سازی دارد و انتساب آن باید بررسی شود.');
    const id=requestIds.current.get(candidate.id)||activationRequestId();
    requestIds.current.set(candidate.id,id);
    const result=await issue({id,confirmed:true,purpose:'activate',serial,deviceCode:candidate.deviceCode,snapshot:found.snapshot,group:true,customer});
    setDevices(previous=>previous.map(device=>device.id===candidate.id?{...device,result}:device));
   }catch(error){
    const message=error instanceof Error?error.message:String(error);
    setDevices(previous=>previous.map(device=>device.id===candidate.id?{...device,error:message}:device));
   }finally{setBusyId(null);}
  },350);
  return ()=>clearTimeout(timer);
 },[candidate,draft.name,mobile,nationalId,lookup,issue]);

 function change<K extends keyof Draft>(key:K,value:Draft[K]){
  setDraft(previous=>({...previous,[key]:value}));
  setDevices(previous=>previous.map(device=>({...device,error:undefined})));
  requestIds.current.clear();
 }
 function addDevice(){
  if(devices.length>=maxDevices)return;
  const id=nextDeviceId.current++;
  focusDevice.current=id;
  setDevices(previous=>[...previous,{id,serial:'',deviceCode:''}]);
 }
 function removeDevice(id:number){
  setDevices(previous=>previous.length>1?previous.filter(device=>device.id!==id):previous);
  requestIds.current.delete(id);
 }
 function editDevice(id:number,key:'serial'|'deviceCode',value:string){
  setDevices(previous=>previous.map(device=>device.id===id?{...device,[key]:value,error:undefined,saleStatus:undefined}:device));
  requestIds.current.delete(id);
 }
 const issued=devices.filter(device=>device.result);
 const eligibleSms=issued.flatMap(device=>{
  const receiptId=requestIds.current.get(device.id);
  return receiptId&&!handledSms.includes(receiptId)?[{receiptId,deviceCode:device.deviceCode}]:[];
 });
 const canSendSms=/^09\d{9}$/.test(mobile)&&eligibleSms.length>0&&busyId===null&&!smsBusy;
 async function sendCodes(){
  if(!canSendSms||sendingSms.current)return;
  sendingSms.current=true;setSmsBusy(true);setSmsStatus('');
  try{
   for(let attempt=0;attempt<eligibleSms.length;attempt++){
    const result=await sendSms(eligibleSms);
    const handled=[...result.sentIds,...result.unconfirmedIds];
    setHandledSms(previous=>[...new Set([...previous,...handled])]);
    const accepted=result.sentIds.length?result.sentParts.toLocaleString('fa-IR')+' پیامک برای '+result.sentIds.length.toLocaleString('fa-IR')+' دستگاه توسط پنل پذیرفته شد.':'';
    const unconfirmed=result.unconfirmedIds.length?'وضعیت ارسال برای '+result.unconfirmedIds.length.toLocaleString('fa-IR')+' دستگاه نامشخص است.':'';
    setSmsStatus([accepted,unconfirmed,result.error].filter(Boolean).join(' '));
    if(!result.remaining||result.error||result.unconfirmedIds.length)break;
   }
  }catch(error){setSmsStatus((error as Error).message);}
  finally{sendingSms.current=false;setSmsBusy(false);}
 }
 return <section className="panel inside phone-activation-form" dir="rtl" aria-label="فعال‌سازی گروهی">
  <header className="phone-activation-heading">
   <h2>فعال‌سازی گروهی</h2>
   <button className="btn" type="button" disabled={busyId!==null||smsBusy} onClick={onBack}>بازگشت به صدور کد</button>
  </header>
  <div className="phone-activation-fields">
   <label className="field">نام خریدار<input required maxLength={100} readOnly={buyerLocked} value={draft.name} onChange={event=>change('name',event.target.value)}/></label>
   <label className="field">شناسه ملی یا کد ملی<input dir="ltr" required inputMode="numeric" minLength={10} maxLength={11} readOnly={buyerLocked} value={draft.nationalId} onChange={event=>change('nationalId',event.target.value)}/></label>
   <label className="field">شماره تماس<input dir="ltr" required type="tel" maxLength={20} readOnly={buyerLocked} value={draft.mobile} onChange={event=>change('mobile',event.target.value)}/></label>
  </div>
  <section className="group-activation-devices" aria-label="دستگاه‌ها">
   <div className="group-activation-device-heading">
    <h3>دستگاه‌ها</h3>
    <button className="btn primary" type="button" disabled={!canSendSms} onClick={()=>void sendCodes()}>
     {smsBusy?'در حال ارسال پیامک…':'ارسال پیامک کدها'}
    </button>
   </div>
   {issued.length===0&&<p className="subtle">پس از صدور اولین کد، ارسال پیامک فعال می‌شود.</p>}
   {issued.length>0&&!/^09\d{9}$/.test(mobile)&&<p className="subtle">برای ارسال کدها، شمارهٔ خریدار باید همراه باشد.</p>}
   {smsStatus&&<p role="status">{smsStatus}</p>}
   {devices.map((device,index)=>{
    const number=(index+1).toLocaleString('fa-IR');
    const locked=busyId===device.id||!!device.result,duplicate=priorSerial(devices,index);
    const error=device.error||(duplicate?'این سریال در ردیف دیگری وارد شده است.':device.deviceCode.length>=10?boardCodeError(device.deviceCode,device.serial):'');
    return <div key={device.id} className="group-activation-device" role="group" aria-label={'دستگاه '+number}>
     <label className="field">سریال دستگاه
      <input aria-label={'سریال دستگاه '+number} dir="ltr" autoComplete="off" required maxLength={160} readOnly={locked} value={device.serial}
       ref={input=>{if(input&&focusDevice.current===device.id){focusDevice.current=null;input.focus();}}}
       onChange={event=>editDevice(device.id,'serial',latinDigits(event.target.value).toUpperCase())}/>
     </label>
     <label className="field">کد ۱۰ رقمی نمایشگر
      <input aria-label={'کد ۱۰ رقمی دستگاه '+number} dir="ltr" autoComplete="off" inputMode="numeric" required maxLength={10} readOnly={locked} value={device.deviceCode}
       onChange={event=>editDevice(device.id,'deviceCode',boardDigits(event.target.value))}/>
     </label>
     <button className="btn" type="button" aria-label={'حذف دستگاه '+number} disabled={devices.length===1||locked} onClick={()=>removeDevice(device.id)}>حذف</button>
     {device.saleStatus&&<small className="group-activation-sale">{saleLabels[device.saleStatus]}</small>}
     <div className="group-activation-output" aria-live="polite">
      <div className={device.result?'group-activation-code':'group-activation-code group-activation-code-pending'}>
       <span>کد پنج‌رقمی</span>
       {device.result?<><code dir="ltr">{device.result.activationCode}</code><small>{device.result.first?'شروع گارانتی':'صدور مجدد · شروع گارانتی قبلی'} {formatDate(device.result.activatedDay)}</small></>
        :<span>{busyId===device.id?'در حال صدور…':'—'}</span>}
      </div>
      {error?<span className="group-activation-error">{error}</span>
       :!device.result&&device.serial&&device.deviceCode.length===10&&!buyerReady?<span>مشخصات خریدار را کامل کنید.</span>:null}
      {device.error&&<button className="btn" type="button" onClick={()=>setDevices(previous=>previous.map(row=>row.id===device.id?{...row,error:undefined}:row))}>تلاش دوباره</button>}
     </div>
    </div>;
   })}
  </section>
  <div className="phone-activation-actions">
   <button className="btn" type="button" disabled={devices.length>=maxDevices} onClick={addDevice}>افزودن دستگاه</button>
  </div>
 </section>;
}
