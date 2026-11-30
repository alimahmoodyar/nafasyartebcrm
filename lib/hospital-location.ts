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

export function hospitalCenterMapLink(value:unknown,coordinates:unknown){
 const link=typeof value==='string'&&googleMapLocationLink(value);
 const point=hospitalPoint(coordinates);
 return link||(point?hospitalDirections(point):'');
}
