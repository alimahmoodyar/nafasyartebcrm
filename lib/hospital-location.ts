export type HospitalPoint={latitude:number;longitude:number};
export const iranMapCenter:HospitalPoint={latitude:32.4,longitude:54};

export function hospitalPoint(value:unknown):HospitalPoint|null{
 if(!value||typeof value!=='object')return null;
 const {latitude,longitude}=value as Partial<HospitalPoint>;
 if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
 return {latitude:Math.round(latitude*1e6)/1e6,longitude:Math.round(longitude*1e6)/1e6};
}

export function hospitalDirections(point:HospitalPoint){
 return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point.latitude+','+point.longitude);
}

export function googleMapLocationLink(raw:string,base?:URL){
 try{
  const link=new URL(base||raw.includes('://')?raw:'https://'+raw,base);
  if(link.protocol!=='https:'||link.username||link.password||link.port)return null;
  const short=link.hostname==='maps.app.goo.gl'&&/^\/[\w-]+\/?$/.test(link.pathname)||
   link.hostname==='goo.gl'&&/^\/maps\/[\w-]+\/?$/.test(link.pathname);
  const full=link.hostname==='maps.google.com'||
   ['www.google.com','google.com'].includes(link.hostname)&&/^\/maps(?:\/|$)/.test(link.pathname);
  return short||full?{link,short}:null;
 }catch{return null;}
}

export function googleMapPoint(link:URL){
 const number='(-?\\d{1,3}(?:\\.\\d+)?)';
 const pair=new RegExp('^\\s*'+number+'\\s*,\\s*'+number+'\\s*$');
 const path=link.pathname.replace(/%2C|%21|%40/gi,match=>decodeURIComponent(match));
 // An explicit pin or destination is more accurate than the map viewport.
 const pinned=new RegExp('!3d'+number+'!4d'+number+'(?=!|/|$)').exec(path);
 const destination=['destination','query','q','ll'].map(key=>pair.exec(link.searchParams.get(key)||'')).find(Boolean);
 const viewport=new RegExp('@'+number+','+number+'(?=,|/|$)').exec(path);
 const match=destination||pinned||viewport;
 return match?hospitalPoint({latitude:Number(match[1]),longitude:Number(match[2])}):null;
}
