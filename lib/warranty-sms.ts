import {sendNafasyarSms} from './asset-sms';
import type {PanelConfig} from './sms-panel';

const localizedDate=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Tehran'});

export function sendWarrantyCodeSms(mobile:string,code:string,config:PanelConfig){
 return sendNafasyarSms(mobile,`نفس‌یار طب\nکد فعال‌سازی: ${code}\nکد را روی دستگاه وارد کنید.`,config,undefined,'warranty_activation');
}

export function sendWarrantyWelcomeSms(mobile:string,day:string,legacyCodeOnly:boolean,config:PanelConfig){
 const message=legacyCodeOnly?'نفس‌یار طب\nدرخواست فعال‌سازی دستگاه شما در هم‌نفس ثبت شد.':'به خانوادهٔ نفس‌یار خوش آمدید!\nشروع گارانتی دستگاه: '+localizedDate.format(new Date(day+'T12:00:00Z'));
 return sendNafasyarSms(mobile,message,config,undefined,'warranty_welcome');
}
