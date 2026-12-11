'use client';

import {useEffect,useRef,useState} from 'react';
import {startRegistration,startAuthentication,browserSupportsWebAuthn,browserSupportsWebAuthnAutofill,platformAuthenticatorIsAvailable,WebAuthnAbortService} from '@simplewebauthn/browser';
import type {PublicKeyCredentialCreationOptionsJSON,PublicKeyCredentialRequestOptionsJSON} from '@simplewebauthn/browser';
import {notifyAccountChange} from '@/lib/account-change';

const entryLabel='ورود با فیس‌آیدی یا اثر انگشت';
const endpoint='/api/auth/passkeys';
const serviceUnavailable='ارتباط با سرویس ورود با فیس‌آیدی یا اثر انگشت برقرار نشد. فعلاً با رمز عبور وارد شوید.';

async function readResponse(response:Response){
 const type=response.headers.get('content-type')?.split(';',1)[0].trim();
 if(response.redirected||response.type==='opaqueredirect'||type!=='application/json')throw new Error(serviceUnavailable);
 const data=await response.json().catch(()=>null) as Record<string,unknown>|null;
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error(serviceUnavailable);
 if(!response.ok)throw new Error((typeof data.error==='string'?data.error:'درخواست ورود با گوشی انجام نشد.')+(typeof data.reference==='string'?' کد پیگیری: '+data.reference:''));
 return data;
}

async function request(init?:RequestInit){
 const headers=new Headers(init?.headers);
 headers.set('Accept','application/json');
 const response=await fetch(endpoint,{...init,headers,cache:'no-store',redirect:'manual'})
  .catch(()=>{throw new Error(serviceUnavailable)});
 return readResponse(response);
}

async function post<T=Record<string,unknown>>(body:unknown,signal?:AbortSignal){
 return await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal}) as T;
}

function deviceErrorName(error:unknown){
 if(!(error instanceof Error))return '';
 if(error.cause instanceof Error)return error.cause.name;
 return error.name;
}

function message(error:unknown){
 const name=deviceErrorName(error);
 if(name==='InvalidStateError')return 'ورود با این دستگاه قبلاً ثبت شده است. از صفحهٔ ورود آن را امتحان کنید.';
 if(name==='NotAllowedError')return 'گوشی تأیید را انجام نداد یا مهلت تمام شد. دوباره تلاش کنید یا با رمز وارد شوید.';
 if(name==='SecurityError')return 'نشانی هم‌نفس را مستقیم در Safari یا Chrome روی گوشی باز کنید و دوباره تلاش کنید.';
 return error instanceof Error?error.message:'عملیات انجام نشد.';
}

const rememberKey='hamnafas-passkey-device';
const credentialId=/^[A-Za-z0-9_-]{1,2048}$/;
function rememberedDevice(){
 try{
  const id=window.localStorage.getItem(rememberKey)||'';
  return credentialId.test(id)?id:'';
 }catch{return '';}
}
function rememberDevice(id:string){
 if(!credentialId.test(id))return;
 try{window.localStorage.setItem(rememberKey,id);}catch{/* Browser storage is optional. */}
}
function forgetDevice(id:string){
 try{if(rememberedDevice()===id)window.localStorage.removeItem(rememberKey);}catch{/* Browser storage is optional. */}
}

type LoginChallenge={options:PublicKeyCredentialRequestOptionsJSON;attemptId?:string;deadline:number};
type LoginMode='automatic'|'conditional'|'manual';

export function PasskeyLogin({onLogin,paused=false}:{onLogin:()=>void;paused?:boolean}){
 const [supported,setSupported]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const challenge=useRef<LoginChallenge|null>(null),loading=useRef<Promise<LoginChallenge>|null>(null);
 const current=useRef<{mode:LoginMode;stage:'auth'|'verify';signal:AbortController}|null>(null);
 const lifecycle=useRef<AbortController|null>(null),attempted=useRef(false),autofill=useRef(false),manualPending=useRef(false);
 const onSuccess=useRef(onLogin);
 onSuccess.current=onLogin;

 function abortCurrent(){
  if(!current.current)return;
  current.current.signal.abort();
  current.current=null;
  WebAuthnAbortService.cancelCeremony();
 }
 function fresh(){
  const item=challenge.current;
  return item&&item.deadline>Date.now()+3000?item:null;
 }
 function prepare(signal:AbortSignal){
  if(loading.current)return loading.current;
  const started=Date.now();
  const promise=post<{options?:PublicKeyCredentialRequestOptionsJSON;validForMs?:number;attemptId?:string}>({mode:'login_options',isolated:true},signal)
   .then(({options,validForMs,attemptId})=>{
    if(signal.aborted||!options)throw new Error(serviceUnavailable);
    const item={options,attemptId,deadline:started+(validForMs??300000)};
    challenge.current=item;
    return item;
   });
  loading.current=promise;
  return promise.finally(()=>{if(loading.current===promise)loading.current=null;});
 }
 async function authenticate(item:LoginChallenge,mode:LoginMode,id=''){
  abortCurrent();
  const run={mode,stage:'auth' as 'auth'|'verify',signal:new AbortController()};
  current.current=run;
  if(mode!=='conditional'){setBusy(true);setError('');}
  try{
   const optionsJSON:PublicKeyCredentialRequestOptionsJSON=id?{...item.options,allowCredentials:[{id,type:'public-key' as const,transports:['internal' as const]}],hints:['client-device']} : item.options;
   const response=await startAuthentication({optionsJSON,useBrowserAutofill:mode==='conditional'});
   if(run.signal.signal.aborted)return;
   run.stage='verify';challenge.current=null;setBusy(true);
   const result=await post<{loggedIn?:boolean}>({mode:'login_verify',response,...(item.attemptId?{attemptId:item.attemptId}:{})},run.signal.signal);
   if(run.signal.signal.aborted)return;
   if(result.loggedIn!==true)throw new Error(serviceUnavailable);
   if(response.authenticatorAttachment==='platform'&&response.id)rememberDevice(response.id);
   lifecycle.current?.abort();
   notifyAccountChange();onSuccess.current();
  }catch(error){
   if(run.signal.signal.aborted)return;
   if(mode==='manual'||run.stage==='verify')setError(message(error));
   if(mode==='automatic'&&run.stage==='auth'&&autofill.current&&fresh()){
    void authenticate(fresh()!,'conditional');
   }
  }finally{
   if(current.current===run)current.current=null;
   if(!run.signal.signal.aborted)setBusy(false);
   else if(current.current?.mode==='conditional')setBusy(false);
  }
 }

 useEffect(()=>{
  if(!browserSupportsWebAuthn()||!window.isSecureContext)return;
  setSupported(true);
  if(paused){setBusy(false);return;}
  const controller=new AbortController();
  lifecycle.current=controller;
  const {signal}=controller;
  async function warm(first:boolean){
   if(signal.aborted||manualPending.current||current.current?.stage==='verify'||current.current?.mode==='manual'||current.current?.mode==='automatic')return;
   const existing=fresh();
   if(!first&&existing&&existing.deadline>Date.now()+30000)return;
   if(!first)abortCurrent();
   try{
    const options=first&&existing?existing:await prepare(signal);
    if(signal.aborted||manualPending.current||current.current)return;
    const id=first&&!attempted.current?rememberedDevice():'';
    if(id){
     attempted.current=true;
     const platform=await platformAuthenticatorIsAvailable().catch(()=>false);
     if(signal.aborted||manualPending.current||current.current)return;
     if(platform){void authenticate(options,'automatic',id);return;}
    }
    if(autofill.current)void authenticate(options,'conditional');
   }catch{/* Password and explicit device login remain available. */}
  }
  void browserSupportsWebAuthnAutofill().catch(()=>false).then(supported=>{
   if(signal.aborted)return;
   autofill.current=supported;
   void warm(true);
  });
  const timer=setInterval(()=>{if(!document.hidden)void warm(false);},20000);
  return ()=>{
   controller.abort();
   clearInterval(timer);
   loading.current=null;
   abortCurrent();
  };
 },[paused]);

 async function login(){
  if(paused||manualPending.current||current.current?.stage==='verify'||current.current?.mode==='manual')return;
  const ready=fresh(),signal=lifecycle.current?.signal;
  if(!signal||signal.aborted)return;
  if(ready){await authenticate(ready,'manual');return;}
  setBusy(true);setError('');manualPending.current=true;
  try{
   const item=await prepare(signal);
   if(!signal.aborted)await authenticate(item,'manual');
  }catch(error){if(!signal.aborted){setError(message(error));setBusy(false);}}
  finally{manualPending.current=false;}
 }

 if(!supported)return null;
 return <div>
  <button type="button" className="btn" disabled={busy||paused} style={{width:'100%',marginTop:12}} onClick={login}>
   {busy?'در حال تأیید…':entryLabel}
  </button>
  {error&&<p className="notice error" role="alert">{error}</p>}
 </div>;
}

type DeviceKey={id:string;name:string;rp_id:string};

function DeviceSetup(){
 const [available,setAvailable]=useState<boolean|null>(null);
 const [keys,setKeys]=useState<DeviceKey[]|null>(null);
 const [password,setPassword]=useState('');
 const [registration,setRegistration]=useState<{options:PublicKeyCredentialCreationOptionsJSON;deadline:number}|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');

 async function refresh(){
  const data=await request() as {keys:DeviceKey[]};
  if(!Array.isArray(data.keys))throw new Error(serviceUnavailable);
  return data.keys.filter(key=>key.rp_id===window.location.hostname);
 }

 useEffect(()=>{
  let active=true;
  if(!window.isSecureContext||!browserSupportsWebAuthn()){setAvailable(false);return;}
  void platformAuthenticatorIsAvailable().then(value=>{if(active)setAvailable(value);},()=>{if(active)setAvailable(false);});
  void refresh().then(value=>{if(active)setKeys(value);},error=>{if(active)setError(message(error));});
  return ()=>{active=false;};
 },[]);

 async function prepare(){
  if(busy||!password)return;
  setBusy(true);setError('');setNotice('');
  try{
   const started=Date.now();
   const {options,validForMs}=await post<{options:PublicKeyCredentialCreationOptionsJSON;validForMs?:number}>({mode:'register_options',password});
   if(!options)throw new Error(serviceUnavailable);
   setPassword('');setRegistration({options,deadline:started+(validForMs??300000)});
  }catch(error){setError(message(error));}finally{setBusy(false);}
 }

 async function activate(){
  if(busy||!registration)return;
  const remaining=registration.deadline-Date.now()-3000;
  const expired='مهلت فعال‌سازی تمام شد. رمز فعلی هم‌نفس را وارد کنید تا درخواست تازه آماده شود.';
  if(remaining<=0){setRegistration(null);setError(expired);return;}
  setBusy(true);setError('');
  let received=false;
  try{
   // Keep the browser prompt on the user's tap and within the server challenge lifetime.
   const response=await startRegistration({optionsJSON:{...registration.options,timeout:Math.min(registration.options.timeout??60000,remaining)}});
   received=true;
   setRegistration(null);
   const result=await post({mode:'register_verify',response,name:'ورود با دستگاه'});
   if(!result.saved)throw new Error('ذخیرهٔ روش ورود تأیید نشد.');
   rememberDevice(response.id);
   setNotice('ورود با گوشی فعال شد. هم‌نفس در ورود بعدی روی همین مرورگر از این روش شروع می‌کند.');
   await refresh().then(setKeys,()=>{});
  }catch(error){
   const name=deviceErrorName(error);
   const canRetry=!received&&['NotAllowedError','AbortError','NotReadableError'].includes(name);
   if(canRetry&&Date.now()<registration.deadline-3000){
    setError('تأیید از گوشی دریافت نشد. «تأیید روی همین گوشی» را دوباره بزنید و ساخت کلید ورود را با اثر انگشت، تشخیص چهره یا رمز قفل گوشی کامل کنید. اگر تکرار شد، قفل صفحه و فعال بودن مدیر کلیدهای ورود (Passkeys) را در تنظیمات گوشی بررسی کنید.');
   }else{
    setRegistration(null);
    const incompatible=!received&&['ConstraintError','NotSupportedError'].includes(name);
    setError(canRetry?expired:incompatible?'ساخت کلید ورود با تنظیمات فعلی گوشی ممکن نیست. قفل صفحه و مدیر کلیدهای ورود گوشی را بررسی کنید و در مرورگر اصلی گوشی دوباره امتحان کنید.':message(error));
   }
  }finally{setBusy(false);}
 }

 async function remove(id:string){
  if(busy||!password||!window.confirm('ورود با این دستگاه حذف شود؟'))return;
  setBusy(true);setError('');setNotice('');
  try{
   await post({mode:'remove',credentialId:id,password,confirmed:true});
   forgetDevice(id);
   setKeys(current=>current?.filter(key=>key.id!==id)||[]);
   setPassword('');setNotice('این روش ورود حذف شد.');
  }catch(error){setError(message(error));}finally{setBusy(false);}
 }

 return <>
  <p>یک‌بار روی گوشی فعالش کنید. بعد از آن، گوشی هنگام ورود از فیس‌آیدی، اثر انگشت یا رمز قفل دستگاه استفاده می‌کند.</p>
  {available===false&&<p role="status">برای راه‌اندازی، همین نشانی را مستقیم در Safari یا Chrome گوشی باز کنید و قفل صفحه را فعال کنید.</p>}
  {available===null&&!error&&<p role="status">در حال بررسی امکان ورود با دستگاه…</p>}
  {registration?<div className="tools">
   <button type="button" className="btn primary" disabled={busy} onClick={activate}>{busy?'در حال تأیید…':'تأیید روی همین گوشی'}</button>
   <button type="button" className="btn" disabled={busy} onClick={()=>{setRegistration(null);setError('');}}>انصراف</button>
  </div>:<>
   {(available||!!keys?.length)&&<label className="field">رمز فعلی هم‌نفس
    <input type="password" autoComplete="current-password" maxLength={128} value={password} onChange={event=>setPassword(event.target.value)}/>
   </label>}
   {available&&<button type="button" className="btn primary" disabled={busy||!password} onClick={prepare}>
    {busy?'در حال آماده‌سازی…':'آماده‌سازی ورود با گوشی'}
   </button>}
   {keys?.map(key=><div key={key.id}><span>{key.name}</span>
    <button type="button" className="btn" disabled={busy||!password} onClick={()=>void remove(key.id)}>حذف این روش ورود</button>
   </div>)}
  </>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p className="notice error" role="alert">{error}</p>}
 </>;
}

export function PasskeySettings(){
 const [open,setOpen]=useState(false);
 return <section>
  <button type="button" className="btn" aria-expanded={open} onClick={()=>setOpen(!open)}>{entryLabel}</button>
  {open&&<DeviceSetup/>}
 </section>;
}
