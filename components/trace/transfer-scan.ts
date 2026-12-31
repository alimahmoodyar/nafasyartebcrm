// A fresh authenticated scan is consumed once. URLs, history and reloads cannot post receipts.
type Handler=(id:string,serial:string)=>boolean;
let pending:{id:string;code:string;expires:number}|undefined;
export function listenTransfer(handler:Handler){
 const listener=(e:Event)=>{const {id,code}=(e as CustomEvent).detail;if(handler(id,code))e.preventDefault()};
 window.addEventListener('nafasyar-active-transfer',listener);
 return ()=>window.removeEventListener('nafasyar-active-transfer',listener);
}
export function clearTransfer(){pending=undefined}
export function offerTransfer(id:string,code?:string){
 clearTransfer();
 if(!code||!/^\d{6}$/.test(code)||!(['serial-out','line-intake','final-qc'].includes(id)||id.startsWith('serial-in:')))return false;
 if(!window.dispatchEvent(new CustomEvent('nafasyar-active-transfer',{detail:{id,code},cancelable:true})))return true;
 if(id.startsWith('serial-in:'))pending={id,code,expires:Date.now()+15000};
 return false;
}
export function takeTransfer(id:string){
 if(pending?.id!==id)return '';
 const {expires,code}=pending;clearTransfer();return Date.now()<expires?code:'';
}
