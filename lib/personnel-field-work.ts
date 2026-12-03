import {AccessError} from './authorization';
import {coordinatePair,hospitalPoint,type HospitalPoint} from './hospital-location';
import {storage} from './storage';

export const fieldWorkTitle='کار خارج شرکت';
export const fieldWorkDistanceLimit=50;
export const defaultLocationRadius=150;

const fail=(message:string,status=400)=>{throw new AccessError(message,status);};
export function fieldWorkPoint(value:unknown,label:string){
 const point=typeof value==='string'&&coordinatePair(value);
 return point||fail('مختصات '+label+' را وارد کنید.');
}
export function fieldWorkDistance(value:unknown,overnight:unknown){
 if(typeof overnight!=='boolean')return fail('وضعیت اقامت شبانه را تعیین کنید.');
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return fail('مسافت مستند از محل کارگاه اصلی را وارد کنید.');
 if(overnight||value>=fieldWorkDistanceLimit)return fail('مسافت ۵۰ کیلومتر یا بیشتر، یا اقامت شبانه، از مسیر مأموریت کاری رسیدگی می‌شود.');
 return value;
}
export function checkInRadius(value:unknown){
 if(typeof value!=='number'||!Number.isInteger(value)||value<25||value>1000)return fail('شعاع محل باید بین ۲۵ تا ۱۰۰۰ متر باشد.');
 return value;
}
export function distanceMeters(a:HospitalPoint,b:HospitalPoint){
 const rad=Math.PI/180,lat=(b.latitude-a.latitude)*rad,lon=(b.longitude-a.longitude)*rad;
 const h=Math.sin(lat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(lon/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function fieldCheckIn(value:any,planned:HospitalPoint,radius:number,at:string){
 const point=hospitalPoint(value),accuracy=value?.accuracy,capturedAt=Date.parse(value?.observedAt),now=Date.parse(at);
 if(!point||typeof accuracy!=='number'||!Number.isFinite(accuracy)||accuracy<0||accuracy>10000||
  !Number.isFinite(capturedAt)||capturedAt>now+10000||capturedAt<now-60000)return fail('موقعیت فعلی گوشی را دوباره بگیرید.');
 const distance=distanceMeters(point,planned);
 const match=distance+accuracy<=radius?'inside':distance-accuracy>radius?'outside':'uncertain';
 return {...point,accuracy,at,distance:Math.round(distance),match};
}

export async function fieldEvents(memberId:string,eventId=''){
 const db=storage();
 const rows=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='booth_event' AND (?='' OR id=?) AND (json_extract(data,'$.manager')=? OR EXISTS(SELECT 1 FROM json_each(data,'$.team') WHERE value=?)) ORDER BY created DESC LIMIT 200")
  .bind(eventId,eventId,memberId,memberId).all<{id:string;revision:number;data:string}>();
 return rows.results.flatMap(({id,revision,data:json})=>{
  const {name,start,end,mapPoint}=JSON.parse(json);
  const point=hospitalPoint(mapPoint);
  return point?[{id,revision,name,start,end,point}]:[];
 });
}

export function fieldWorkMatch(data:any){
 if(data.fieldEvent?.name&&[data.fieldStart,data.fieldEnd].some(point=>point?.match==='station'))
  return data.fieldStart?.match==='station'&&data.fieldEnd?.match==='station'?'شروع و پایان حضور با ایستگاه نمایشگاه ثبت شد.':'بخشی از حضور با ایستگاه نمایشگاه ثبت شد.';
 if(data.fieldEvent?.name&&[data.fieldStart,data.fieldEnd].some(point=>point?.match==='qr'))
  return (data.fieldStart?.match==='qr'&&data.fieldEnd?.match==='qr'?'شروع و پایان حضور با کد مسئول رویداد ثبت شد.':'بخشی از حضور با کد مسئول رویداد ثبت شد.');
 return data.fieldEvent?.name&&data.fieldStart?.match==='inside'&&data.fieldEnd?.match==='inside'
  ?'شروع و پایان کار در محدودهٔ '+data.fieldEvent.name+' تأیید شد.'
  :'';
}
