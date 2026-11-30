'use client';

import {useEffect,useRef,useState} from 'react';
import {Link2,MapPin,Search} from 'lucide-react';
import type {Map as LeafletMap,Marker} from 'leaflet';
import {hospitalDirections,hospitalPoint,iranMapCenter,type HospitalPoint} from '@/lib/hospital-location';
import 'leaflet/dist/leaflet.css';
import './hospital-center-location.css';

type Place={title:string;address:string;point:HospitalPoint};
type LocationMapProps={point:HospitalPoint|null;disabled:boolean;onPoint:(point:HospitalPoint)=>void;onMove:(point:HospitalPoint)=>void};

function LocationMap(props:LocationMapProps){
 const element=useRef<HTMLDivElement>(null),latest=useRef(props);
 latest.current=props;
 const sync=useRef<()=>void>(()=>{});
 const mapRef=useRef<LeafletMap|null>(null);
 const [ready,setReady]=useState(false),[tileError,setTileError]=useState(false);

 useEffect(()=>{
  let disposed=false,map:LeafletMap|undefined,resize:ResizeObserver|undefined;
  void import('leaflet').then(L=>{
   if(disposed||!element.current)return;
   const initial=latest.current.point||iranMapCenter;
   map=L.map(element.current,{scrollWheelZoom:false,maxZoom:19}).setView([initial.latitude,initial.longitude],latest.current.point?17:5);
   mapRef.current=map;
   const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',
    attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
   });
   tiles.on('tileerror',()=>setTileError(true)).on('tileload',()=>setTileError(false)).addTo(map);
   const position=(lat:number,lng:number)=>{
    const point=hospitalPoint({latitude:lat,longitude:((lng+180)%360+360)%360-180});
    if(point&&!latest.current.disabled)latest.current.onPoint(point);
   };
   map.on('click',event=>position(event.latlng.lat,event.latlng.lng));
   map.on('moveend',()=>{
    const center=map!.getCenter().wrap();
    const point=hospitalPoint({latitude:center.lat,longitude:center.lng});
    if(point)latest.current.onMove(point);
   });
   const icon=L.divIcon({className:'hospital-location-pin',iconSize:[24,24],iconAnchor:[12,22]});
   let marker:Marker|undefined,previous:HospitalPoint|null=null;
   sync.current=()=>{
    const {point,disabled}=latest.current;
    if(!point){marker?.remove();marker=undefined;previous=null;return;}
    const coords:[number,number]=[point.latitude,point.longitude];
    if(!marker){
     marker=L.marker(coords,{icon,draggable:true,title:'موقعیت مرکز',autoPan:true}).addTo(map!);
     marker.on('dragend',()=>{const current=marker!.getLatLng();position(current.lat,current.lng);});
    }else marker.setLatLng(coords);
    if(disabled)marker.dragging?.disable();else marker.dragging?.enable();
    if(!previous||previous.latitude!==point.latitude||previous.longitude!==point.longitude){
     if(!map!.getBounds().contains(coords)||map!.getZoom()<16)map!.setView(coords,Math.max(17,map!.getZoom()));
    }
    previous=point;
   };
   sync.current();
   if(typeof ResizeObserver!=='undefined'){
    resize=new ResizeObserver(()=>map?.invalidateSize({pan:false}));
    resize.observe(element.current);
   }
   setReady(true);
  }).catch(()=>{if(!disposed)setTileError(true);});
  return ()=>{disposed=true;resize?.disconnect();map?.remove();mapRef.current=null;sync.current=()=>{};};
 },[]);
 useEffect(()=>sync.current(),[props.point,props.disabled]);

 return <>
  <div ref={element} className="hospital-location-map" aria-label="نقشهٔ موقعیت مرکز"/>
  <div className="hospital-location-map-tools">
   <span className="subtle">{tileError?'تصویر نقشه کامل بارگیری نشد. لینک گوگل‌مپ هم قابل استفاده است.':'روی ورودی مرکز بزنید یا پین را جابه‌جا کنید.'}</span>
   <button type="button" className="btn" disabled={!ready||props.disabled||tileError} onClick={()=>{
    const center=mapRef.current?.getCenter().wrap();
    const point=center&&hospitalPoint({latitude:center.lat,longitude:center.lng});
    if(point)props.onPoint(point);
   }}>انتخاب وسط نقشه</button>
  </div>
 </>;
}

export function HospitalCenterLocationFields({point,note,city,initiallyOpen,disabled,onPoint,onNote}:{point:HospitalPoint|null;note:string;city:string;initiallyOpen:boolean;disabled:boolean;onPoint:(point:HospitalPoint|null)=>void;onNote:(note:string)=>void}){
 const [open,setOpen]=useState(initiallyOpen),[method,setMethod]=useState<'search'|'link'>('search');
 const [query,setQuery]=useState(''),[link,setLink]=useState(''),[results,setResults]=useState<Place[]>([]),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(''),[error,setError]=useState('');
 const operation=useRef<AbortController|null>(null),around=useRef(point||iranMapCenter);
 useEffect(()=>()=>operation.current?.abort(),[]);

 function clearLookup(){
  operation.current?.abort();operation.current=null;setBusy(false);setResults([]);setNotice('');setError('');
 }
 function select(point:HospitalPoint|null){
  clearLookup();onPoint(point);
 }
 async function lookup(){
  if(disabled||busy)return;
  const text=(method==='search'?query:link).trim();
  if(!text){setError(method==='search'?'نام مرکز یا نشانی را بنویسید.':'لینک گوگل‌مپ را وارد کنید.');return;}
  clearLookup();
  const controller=new AbortController();operation.current=controller;setBusy(true);
  try{
   const locality=city.trim();
   const search=locality&&!text.includes(locality)?text+'، '+locality:text;
   const body=method==='search'?{mode:'location_search',query:search.slice(0,220),around:around.current}:{mode:'location_link',link:text};
   const response=await fetch('/api/hospital',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
   const data=await response.json() as {error?:string;point?:HospitalPoint;results?:Place[]};
   if(!response.ok)throw Error(data.error||'موقعیت دریافت نشد.');
   if(operation.current!==controller)return;
   if(method==='search'){
    setResults(data.results||[]);
    if(!data.results?.length)setNotice('مکانی پیدا نشد. نام شهر یا بخشی از نشانی را هم بنویسید.');
   }else{
    const next=hospitalPoint(data.point);
    if(!next)throw Error('مختصات این لینک دریافت نشد.');
    onPoint(next);setNotice('جای پین را روی ورودی مرکز بررسی کنید.');
   }
  }catch(e){if(operation.current===controller)setError((e as Error).message);}
  finally{if(operation.current===controller){operation.current=null;setBusy(false);}}
 }

 return <section className="hospital-location-fields wide" aria-label="موقعیت مرکز روی نقشه">
  <button type="button" className="btn" aria-expanded={open} onClick={()=>{if(open)clearLookup();setOpen(!open);}}><MapPin size={17} aria-hidden/>موقعیت روی نقشه (اختیاری)</button>
  {open&&<div className="hospital-location-content">
   <div className="tools" role="group" aria-label="روش پیدا کردن موقعیت">
    <button type="button" className={'btn'+(method==='search'?' primary':'')} disabled={disabled} aria-pressed={method==='search'} onClick={()=>{clearLookup();setMethod('search');}}><Search size={16} aria-hidden/>جست‌وجوی مکان</button>
    <button type="button" className={'btn'+(method==='link'?' primary':'')} disabled={disabled} aria-pressed={method==='link'} onClick={()=>{clearLookup();setMethod('link');}}><Link2 size={16} aria-hidden/>لینک گوگل‌مپ</button>
   </div>
   <div className="hospital-location-lookup">
    <label className="field">
     {method==='search'?'نام مرکز یا نشانی':'لینک اشتراک‌گذاری گوگل‌مپ'}
     <input type={method==='search'?'search':'text'} inputMode={method==='link'?'url':undefined} dir={method==='link'?'ltr':undefined} maxLength={method==='search'?180:2048}
      placeholder={method==='search'?'مثلاً نام بیمارستان یا خیابان':'https://maps.app.goo.gl/…'} autoComplete="off" disabled={disabled}
      value={method==='search'?query:link} onChange={event=>{clearLookup();(method==='search'?setQuery:setLink)(event.target.value);}}
      onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void lookup();}}}/>
    </label>
    <button type="button" className="btn" disabled={disabled||busy} onClick={()=>void lookup()}>{busy?'در حال دریافت…':method==='search'?'جست‌وجو':'نمایش پین'}</button>
   </div>
   {error&&<p className="notice error" role="alert">{error}</p>}
   {notice&&<p className="subtle" role="status">{notice}</p>}
   {!!results.length&&<ul className="hospital-location-results" aria-label="نتایج جست‌وجو">{results.map((result,index)=><li key={index}>
    <button type="button" className="btn" disabled={disabled} onClick={()=>select(result.point)}><strong>{result.title}</strong>{result.address&&<small>{result.address}</small>}</button>
   </li>)}</ul>}
   <LocationMap point={point} disabled={disabled} onPoint={select} onMove={position=>{around.current=position;}}/>
   <div className="tools">
    {point?<><bdi className="subtle" aria-label="مختصات موقعیت مرکز">{point.latitude.toFixed(6)}، {point.longitude.toFixed(6)}</bdi><button type="button" className="btn" disabled={disabled} onClick={()=>select(null)}>حذف پین</button></>:<span className="subtle">موقعیتی انتخاب نشده است.</span>}
   </div>
   <label className="field">راهنمای ورود (اختیاری)<input disabled={disabled} maxLength={400} placeholder="مثلاً ورودی تجهیزات پزشکی از خیابان پشتی" value={note} onChange={event=>onNote(event.target.value)}/></label>
  </div>}
 </section>;
}

export function HospitalCenterDirections({coordinates,note}:{coordinates:unknown;note?:string}){
 const point=hospitalPoint(coordinates);
 return <div className="hospital-location-content">
  {note&&<p>{note}</p>}
  {point?<a className="btn" href={hospitalDirections(point)} target="_blank" rel="noopener noreferrer"><MapPin size={16} aria-hidden/>مسیریابی تا مرکز</a>:<p className="subtle">موقعیت روی نقشه ثبت نشده است.</p>}
 </div>;
}
