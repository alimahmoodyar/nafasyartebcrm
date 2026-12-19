'use client';
import {ProductSelect} from './material-select';
import {useEffect,useRef,useState} from 'react';
import {CameraCodeScanner} from './camera-code-scanner';
import {NumberInput} from './number-input';
import {SolarDate} from './solar-date';
import {ServiceWarrantyDetails} from './service-warranty-preview';
import {serviceWarrantyStates} from '@/lib/service-warranty-labels';
import {boardLinkKey,parseServiceDeviceQr,serviceDeviceSerial} from '@/lib/service-device-contract';
import {formatDate,isIsoDay} from '@/lib/persian-date';

type Customer={name:string;mobile:string;nationalId:string;postalCode:string;referrer:string};
type Identity={model?:string;productId?:string;customer?:string;phone?:string};
export function OfficeIntakeDevice({serial,day,accountId,disabled,customer,phone,products,onSerial,onIdentity}:{
 serial:string;day:string;accountId:string;disabled:boolean;customer:string;phone:string;products:string[][];
 onSerial:(serial:string)=>void;onIdentity:(serial:string,identity:Identity)=>void;
}){
 const normalized=parseServiceDeviceQr(serial)||serviceDeviceSerial(serial);
 const key=JSON.stringify([normalized,day,accountId]);
 const selectedKey=useRef(key);selectedKey.current=key;
 const identity=useRef(onIdentity);identity.current=onIdentity;
 const [result,setResult]=useState<{key:string;warranty?:any;passport?:any;error?:string}|null>(null);
 const [retry,setRetry]=useState(0),[scanError,setScanError]=useState(''),[scanOpen,setScanOpen]=useState(false);
 const [history,setHistory]=useState<{key:string;id:string;productId:string;start:string;customer:Customer}|null>(null);
 const [working,setWorking]=useState(false),[error,setError]=useState('');
 const w=result?.key===key?result?.warranty:null,passport=result?.key===key?result?.passport:null;
 const draft=history?.key===key?history:null;
 useEffect(()=>{
  const [s,day,account]=JSON.parse(key) as [string,string,string];
  if(!s||!isIsoDay(day))return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const query=new URLSearchParams({serial:s,day,domain:'home',officeIntake:'1'});
    const response=await fetch('/api/after-sales/warranty?'+query,{cache:'no-store',signal:controller.signal,headers:{'x-assistant-account':account}});
    const data=await response.json() as any;
    if(!response.ok||data.accountId!==account)throw Error(data.error||'استعلام دستگاه انجام نشد.');
    if(controller.signal.aborted)return;
    setResult({key,warranty:data.warranty,passport:data.passport});
    if(data.passport?.known)identity.current(s,{model:data.passport.model,productId:data.passport.productId});
   }catch(e){if(!controller.signal.aborted)setResult({key,error:(e as Error).message});}
  },350);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[key,retry]);
 const scanSequence=useRef(0);
 async function scan(code:string){
  const turn=++scanSequence.current;
  if(boardLinkKey(code,location.origin)){
   try{
    const response=await fetch('/api/after-sales/office?'+new URLSearchParams({code,resolveOnly:'1'}),{cache:'no-store'});
    const result=await response.json() as {serial?:string};
    if(turn!==scanSequence.current||key!==selectedKey.current)return;
    if(!response.ok||!result.serial||!/^\d{6}$/.test(result.serial))throw Error();
    setScanError('');setScanOpen(false);onSerial(result.serial);
   }catch{if(turn===scanSequence.current&&key===selectedKey.current)setScanError('سریال برچسب دریافت نشد. دوباره اسکن کنید.')}
   return;
  }
  const found=parseServiceDeviceQr(code)||serviceDeviceSerial(code);
  if(!/^[A-Z0-9][A-Z0-9._/-]{0,159}$/.test(found)){setScanError('لیبل سریال معتبر دستگاه را اسکن کنید.');return;}
  setScanError('');setScanOpen(false);onSerial(found);
 }
 async function save(){
  if(!draft||working)return;
  setWorking(true);setError('');
  try{
   const response=await fetch('/api/after-sales/office',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},
    body:JSON.stringify({id:draft.id,confirmed:true,serial:normalized,productId:draft.productId,warrantyStartDay:draft.start,customer:draft.customer})});
   const data=await response.json() as any;
   if(!response.ok||data.accountId!==accountId)throw Error(data.error||'ثبت سابقه انجام نشد.');
   if(selectedKey.current!==key)return;
   identity.current(normalized,{model:data.warranty.model,productId:data.warranty.productId,customer:draft.customer.name,phone:draft.customer.mobile});
   setHistory(null);
   setResult(null);
   setRetry(count=>count+1);
  }catch(e){if(selectedKey.current===key)setError((e as Error).message);}finally{setWorking(false);}
 }
 return <section className="wide flow-card" aria-label="شناسنامه در پذیرش دستگاه">
  <div className="formgrid"><label className="field">سریال دستگاه<NumberInput fieldKey="serial" dir="ltr" required maxLength={160} value={serial} disabled={disabled||working}
   onChange={e=>{setScanError('');onSerial(parseServiceDeviceQr(e.target.value)||e.target.value);}}/></label>
  {scanOpen?<CameraCodeScanner autoStart disabled={disabled||working} onScan={scan}/>:<div className="tools"><button type="button" className="btn" disabled={disabled||working} onClick={()=>setScanOpen(true)}>اسکن سریال دستگاه</button></div>}</div>
  {scanError&&<p role="alert">{scanError}</p>}
  {result?.key===key&&result.error?<p role="alert">{result.error} <button type="button" className="link" onClick={()=>setRetry(count=>count+1)}>استعلام دوباره</button></p>:
   w&&passport?.known?<><p role="status">{serviceWarrantyStates[w.state as keyof typeof serviceWarrantyStates]||serviceWarrantyStates.unknown}
    {w.endsAt&&' · پایان '+formatDate(w.endsAt)}{w.state==='active'&&' · '+Number(w.remainingDays).toLocaleString('fa-IR')+' روز باقی‌مانده'}</p>
    <details key={normalized}><summary>شناسنامهٔ دستگاه</summary><p>سریال <bdi dir="ltr">{normalized}</bdi></p><ServiceWarrantyDetails w={w}/></details></>:
   w&&passport?.canRegister?<><p>شناسنامه‌ای برای این سریال پیدا نشد.</p>{!draft&&<button type="button" className="btn" disabled={disabled}
    onClick={()=>{setError('');setHistory({key,id:crypto.randomUUID(),productId:'',start:'',customer:{name:customer,mobile:phone,nationalId:'',postalCode:'',referrer:''}});}}>تکمیل اطلاعات دستگاه قدیمی</button>}</>:
   w?<p>سابقهٔ سریال برای تشکیل شناسنامه نیاز به بررسی دارد.</p>:normalized&&isIsoDay(day)?<p role="status">در حال بررسی سریال…</p>:null}
  {draft&&passport?.canRegister&&<fieldset className="as-rows" disabled={working||disabled}>
   <legend>تکمیل اطلاعات دستگاه قدیمی</legend>
   <div className="formgrid">
    <ProductSelect title="محصول و مدل" value={draft.productId} onChange={productId=>setHistory({...draft,productId})} products={products.map(([id,name])=>({id,name}))}/>
    <SolarDate label="تاریخ واقعی شروع گارانتی" value={draft.start} onChange={start=>setHistory({...draft,start})}/>
    {([['name','نام و نام خانوادگی مشتری'],['mobile','شماره همراه مشتری'],['nationalId','کد ملی مشتری'],['postalCode','کد پستی (اختیاری)'],['referrer','پزشک یا مرکز معرفی‌کننده (اختیاری)']] as [keyof Customer,string][]).map(([field,label])=>
     <label className="field" key={field}>{label}<NumberInput fieldKey={field} maxLength={field==='referrer'?120:field==='name'?100:20} value={draft.customer[field]} onChange={e=>setHistory({...draft,customer:{...draft.customer,[field]:e.target.value}})}/></label>)}
   </div>
   <p className="subtle">گارانتی ۲۴ ماه از تاریخ واقعی شروع محاسبه می‌شود.</p>
   {error&&<p role="alert" className="notice error">{error}</p>}
   <div className="tools"><button type="button" className="btn primary" disabled={!draft.productId||!draft.start} onClick={()=>void save()}>{working?'در حال ثبت…':'ثبت سابقه'}</button>
    <button type="button" className="btn" onClick={()=>setHistory(null)}>انصراف</button></div>
  </fieldset>}
 </section>;
}
