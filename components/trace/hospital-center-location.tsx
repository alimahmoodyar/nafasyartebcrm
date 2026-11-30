'use client';

import {MapPin} from 'lucide-react';
import {hospitalCenterMapLink} from '@/lib/hospital-location';
import {iranLocalities,iranLocationText,iranProvinces} from '@/lib/iran-locations';
import {MaterialSelect} from './material-select';

const clearChoice={id:'__clear__',name:'پاک کردن انتخاب',code:''};
const locationChoices=(names:readonly string[],selected:string)=>{
 const choices=names.map(name=>({id:name,name,code:''}));
 if(selected&&!names.includes(selected))choices.unshift({id:selected,name:selected+' (ثبت قبلی)',code:''});
 if(selected)choices.push(clearChoice);
 return choices;
};

export function HospitalCenterLocationFields({province='',city='',mapLink,note='',coordinates,disabled,onLocation,onLink,onNote}:{
 province?:string;city?:string;mapLink?:string;note?:string;coordinates?:unknown;disabled:boolean;
 onLocation:(province:string,city:string)=>void;onLink:(link:string)=>void;onNote:(note:string)=>void;
}){
 const selectedProvince=iranProvinces.find(name=>iranLocationText(name)===iranLocationText(province))||province;
 const cities=[...new Set(iranLocalities(selectedProvince).filter(locality=>locality.kind==='city').map(locality=>locality.name))];
 const selectedCity=cities.find(name=>iranLocationText(name)===iranLocationText(city))||city;
 return <>
  <MaterialSelect title="استان" listLabel="استان‌ها" placeholder="جست‌وجو و انتخاب استان" emptyMessage="استانی پیدا نشد."
   value={selectedProvince} choices={locationChoices(iranProvinces,selectedProvince)} required={false} disabled={disabled}
   onChange={value=>{const next=value===clearChoice.id?'':value;if(next!==selectedProvince)onLocation(next,'');}}/>
  <MaterialSelect key={selectedProvince} title="شهر" listLabel="شهرها" placeholder={selectedProvince?'جست‌وجو و انتخاب شهر':'ابتدا استان را انتخاب کنید'} emptyMessage="شهری در این استان پیدا نشد."
   value={selectedCity} choices={locationChoices(cities,selectedCity)} required={false} disabled={disabled||!iranProvinces.includes(selectedProvince)}
   onChange={value=>onLocation(selectedProvince,value===clearChoice.id?'':value)}/>
  <label className="field wide"><span>لینک گوگل‌مپ (اختیاری)</span>
   <input type="text" inputMode="url" dir="ltr" disabled={disabled} maxLength={2048} autoComplete="off" placeholder="https://maps.app.goo.gl/…"
    value={mapLink??hospitalCenterMapLink(undefined,coordinates)} onChange={event=>onLink(event.target.value)}/>
  </label>
  <label className="field wide"><span>راهنمای ورود (اختیاری)</span>
   <input disabled={disabled} maxLength={400} placeholder="مثلاً ورودی تجهیزات پزشکی از خیابان پشتی" value={note} onChange={event=>onNote(event.target.value)}/>
  </label>
 </>;
}

export function HospitalCenterDirections({mapLink,coordinates,note}:{mapLink?:string;coordinates:unknown;note?:string}){
 const link=hospitalCenterMapLink(mapLink,coordinates);
 return <div>
  {note&&<p>{note}</p>}
  {link?<a className="btn" href={link} target="_blank" rel="noopener noreferrer"><MapPin size={16} aria-hidden/>باز کردن در گوگل‌مپ</a>:<p className="subtle">لینک موقعیت مرکز ثبت نشده است.</p>}
 </div>;
}
