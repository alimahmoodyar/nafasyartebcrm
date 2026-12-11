'use client';
import {useEffect,useState} from 'react';
import {Bell,BellOff} from 'lucide-react';

const preference='hamnafas-inbox-push-account';
function supportsPush(){
 return window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
async function post(accountId:string,payload:Record<string,unknown>){
 const response=await fetch('/api/inbox/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({accountId,...payload})});
 const result=await response.json() as {error?:string};
 if(!response.ok)throw Error(result.error||'ذخیرهٔ اعلان انجام نشد.');
}
export async function syncMessengerBadge(count:number){
 try{await navigator.setAppBadge?.(count);}catch{/* Some installed browsers show a dot instead. */}
 if(count===0&&'serviceWorker' in navigator){
  try{
   const worker=await navigator.serviceWorker.getRegistration('/');
   for(const notification of await worker?.getNotifications({tag:'hamnafas-inbox'})||[])notification.close();
  }catch{/* No registered notification to clear. */}
 }
}

export function MessengerDeviceNotifications({accountId,onEnabled}:{accountId:string;onEnabled:()=>void}){
 const [supported,setSupported]=useState(false),[active,setActive]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>{
  const allowed=supportsPush();
  setSupported(allowed);
  setActive(false);
  if(allowed&&Notification.permission==='granted'&&localStorage.getItem(preference)===accountId){
   let live=true;
   setBusy(true);
   void navigator.serviceWorker.getRegistration('/').then(worker=>worker?.pushManager.getSubscription())
    .then(async subscription=>{
     if(!live||!subscription)return;
     await post(accountId,{enabled:true,subscription:subscription.toJSON()});
     if(live){setActive(true);setStatus('');}
    }).catch(error=>{if(live)setStatus((error as Error).message);})
    .finally(()=>{if(live)setBusy(false);});
   return()=>{live=false;};
  }
 },[accountId]);
 async function toggle(){
  if(busy)return;
  setBusy(true);setStatus('');
  try{
   if(active){
    const worker=await navigator.serviceWorker.getRegistration('/');
    const subscription=await worker?.pushManager.getSubscription();
    if(subscription){
     await post(accountId,{enabled:false,endpoint:subscription.endpoint});
     await subscription.unsubscribe();
    }
    localStorage.removeItem(preference);
    setActive(false);setStatus('اعلان این دستگاه خاموش شد.');
    return;
   }
   const permission=await Notification.requestPermission();
   if(permission!=='granted')throw Error('برای اعلان هم‌نفس در زمان بسته‌بودن پنجره، اعلان این سایت را در تنظیمات مرورگر مجاز کنید.');
   const response=await fetch('/api/inbox/push',{cache:'no-store'});
   const config=await response.json() as {key?:string;accountId?:string;error?:string};
   if(!response.ok)throw Error(config.error||'تنظیمات اعلان در دسترس نیست.');
   if(config.accountId!==accountId)throw Error('حساب کاربر تغییر کرده است. صفحه را تازه کنید.');
   if(!config.key)throw Error('اعلان بیرون از هم‌نفس هنوز روی سرور فعال نشده است.');
   await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
   const ready=await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('آماده‌سازی اعلان طول کشید. دوباره تلاش کنید.')),8000)),
   ]);
   const old=await ready.pushManager.getSubscription();
   if(old&&localStorage.getItem(preference)!==accountId)await old.unsubscribe();
   const subscription=await ready.pushManager.getSubscription()||
    await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:config.key});
   await post(accountId,{enabled:true,subscription:subscription.toJSON()});
   localStorage.setItem(preference,accountId);
   setActive(true);onEnabled();setStatus('اعلان این دستگاه فعال شد. صدای اعلان از تنظیمات اعلان سیستم پخش می‌شود.');
  }catch(error){setStatus((error as Error).message);}
  finally{setBusy(false);}
 }
 if(!supported)return null;
 const Icon=active?BellOff:Bell;
 return <div>
  <button type="button" className="btn" disabled={busy} onClick={()=>void toggle()}><Icon size={16} aria-hidden="true"/>
   {active?'خاموش کردن اعلان این دستگاه':'فعال کردن اعلان این دستگاه'}
  </button>
  {status&&<p role="status">{status}</p>}
 </div>;
}
