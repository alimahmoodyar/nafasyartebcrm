export function notifyAccountChange(){
 if(typeof BroadcastChannel!=='undefined'){const c=new BroadcastChannel('nafasyar-account');c.postMessage('changed');c.close();}
 if(typeof navigator!=='undefined'){
  void navigator.clearAppBadge?.().catch(()=>{});
  if('serviceWorker' in navigator)void navigator.serviceWorker.getRegistration('/')
   .then(worker=>worker?.getNotifications({tag:'hamnafas-inbox'}))
   .then(notifications=>notifications?.forEach(notification=>notification.close())).catch(()=>{});
 }
}
