import {env} from 'cloudflare:workers';
import {AccessError} from './authorization';
import {boundedBody} from './firmware-storage';
import {hreq} from './hospital';
import {googleMapLocationLink,googleMapPoint,hospitalPoint,iranMapCenter} from './hospital-location';
import {trainingContext} from './training-context';

export async function resolveHospitalMapLink(value:unknown){
 let parsed=googleMapLocationLink(hreq(value,2048));
 if(!parsed)throw new AccessError('لینک اشتراک‌گذاری گوگل‌مپ را وارد کنید.',400);
 const signal=AbortSignal.timeout(6500);
 for(let hop=0;parsed.short&&hop<3;hop++){
  if(trainingContext.getStore())throw new AccessError('در محیط آموزشی، لینک کاملِ دارای مختصات را وارد کنید.',400);
  const response=await fetch(parsed.link,{redirect:'manual',signal});
  const target=response.headers.get('location');
  void response.body?.cancel().catch(()=>{});
  if(!target||![301,302,303,307,308].includes(response.status))break;
  parsed=googleMapLocationLink(target,parsed.link);
  if(!parsed)throw new AccessError('مقصد این لینک، گوگل‌مپ نیست.',400);
 }
 const point=!parsed.short&&googleMapPoint(parsed.link);
 if(!point)throw new AccessError('مختصات از این لینک خوانده نشد. پین را روی نقشه انتخاب کنید یا لینک دارای مختصات را وارد کنید.',422);
 return point;
}

export async function searchHospitalLocations(query:unknown,around:unknown){
 const term=hreq(query,220);
 if(term.length<2)throw new AccessError('دست‌کم دو حرف از نام یا نشانی را وارد کنید.',400);
 const key=env.NESHAN_API_KEY?.trim();
 if(!key||trainingContext.getStore())throw new AccessError('جست‌وجوی نقشه فعال نیست. می‌توانید از لینک گوگل‌مپ یا انتخاب پین استفاده کنید.',503);
 const point=hospitalPoint(around)||iranMapCenter;
 const url=new URL('https://api.neshan.org/v1/search');
 url.search=new URLSearchParams({term,lat:String(point.latitude),lng:String(point.longitude)}).toString();
 const response=await fetch(url,{headers:{'Api-Key':key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6500)});
 if(!response.ok){
  void response.body?.cancel().catch(()=>{});
  throw new AccessError('سرویس جست‌وجوی نقشه پاسخ نداد. دوباره تلاش کنید یا پین را روی نقشه بگذارید.',503);
 }
 const data=JSON.parse(new TextDecoder().decode(await boundedBody(response,192000)));
 if(!Array.isArray(data.items))throw new AccessError('پاسخ سرویس نقشه قابل خواندن نیست.',503);
 return data.items.slice(0,12).flatMap((item:unknown)=>{
  if(!item||typeof item!=='object')return [];
  const {title,address,location}=item as {title?:unknown;address?:unknown;location?:{x?:unknown;y?:unknown}};
  const point=hospitalPoint({latitude:location?.y,longitude:location?.x});
  if(!point||typeof title!=='string'||!title.trim())return [];
  return [{title:title.trim().slice(0,200),address:typeof address==='string'?address.trim().slice(0,400):'',point}];
 });
}
