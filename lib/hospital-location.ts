import {asciiDigits} from './batch-number';

export type HospitalPoint={latitude:number;longitude:number};

export function hospitalPoint(value:unknown):HospitalPoint|null{
 if(!value||typeof value!=='object')return null;
 const {latitude,longitude}=value as Partial<HospitalPoint>;
 if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
 return {latitude:Math.round(latitude*1e6)/1e6,longitude:Math.round(longitude*1e6)/1e6};
}

export function hospitalDirections(point:HospitalPoint){
 return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point.latitude+','+point.longitude);
}

export function googleMapLocationLink(raw:string){
 try{
  const link=new URL(raw.includes('://')?raw:'https://'+raw);
  if(link.protocol!=='https:'||link.username||link.password||link.port)return null;
  const short=link.hostname==='maps.app.goo.gl'&&/^\/[\w-]+\/?$/.test(link.pathname)||
   link.hostname==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(link.pathname);
  const full=link.hostname==='maps.google.com'&&link.pathname==='/'||
   ['www.google.com','google.com','maps.google.com'].includes(link.hostname)&&/^\/maps(?:\/|$)/.test(link.pathname);
  return short||full?link.href:null;
 }catch{return null;}
}

export function coordinatePair(raw:string){
 const pair=/^\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(asciiDigits(raw).replace(/،/g,',').replace(/٫/g,'.'));
 return pair?hospitalPoint({latitude:Number(pair[1]),longitude:Number(pair[2])}):null;
}

export function googleMapLinkPoint(link:string){
 const safe=googleMapLocationLink(link);
 if(!safe)return null;
 const url=new URL(safe);
 // An explicit search target or destination can be a point. A map viewport can be elsewhere.
 const target=url.pathname.startsWith('/maps/dir')?url.searchParams.get('destination'):url.searchParams.get('query')||url.searchParams.get('q');
 return target?coordinatePair(target):null;
}

export function hospitalCenterMapLink(value:unknown,coordinates:unknown){
 const link=typeof value==='string'&&googleMapLocationLink(value);
 const point=hospitalPoint(coordinates);
 return link||(point?hospitalDirections(point):'');
}
