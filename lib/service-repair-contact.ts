import {asciiDigits} from './batch-number';

export const repairCallbackNumber='02145715000';
export const repairCallbackExtension='۲';
export const repairCallbackMessage='سلام، برای ادامهٔ تعمیر دستگاه، لطفاً با خدمات پس از فروش شرکت نفس‌یار طب تماس بگیرید.\n'+repairCallbackNumber+'\nداخلی '+repairCallbackExtension;

export function repairDialNumber(raw:unknown){
 const value=asciiDigits(String(raw??'').trim());
 const phone=value.replace(/[\s()-]/g,'');
 return value.length<=40&&/^\+?\d{8,15}$/.test(phone)?phone:'';
}

function repairLocalMobile(phone:string){
 const mobile=phone.replace(/^(?:\+98|0098|98)(?=9\d{9}$)/,'0');
 return /^09\d{9}$/.test(mobile)?mobile:'';
}

export function repairContacts(data:any){
 const deliverer=repairDialNumber(data.intake?.delivererPhone),primary=deliverer||repairDialNumber(data.phone);
 const backup=repairDialNumber(data.intake?.backupContactPhone);
 const candidates=[
  {key:'deliverer',label:deliverer?'تحویل‌دهنده':'مشتری',phone:primary,mobile:repairLocalMobile(primary)},
  {key:'backup',label:'پاسخ‌گوی پشتیبان',phone:backup,mobile:repairLocalMobile(backup)},
 ];
 return candidates.filter(c=>!!c.phone);
}
