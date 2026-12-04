'use client';

import {useRef,useState,type RefObject} from 'react';
import {Globe2,Search} from 'lucide-react';
import {getCountries,getCountryCallingCode} from 'libphonenumber-js/min';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
import {exhibitionCountry} from '@/lib/exhibition-phone';
import {latinDigits} from '@/lib/persian-date';
import './exhibition-phone-input.css';

const labels=new Intl.DisplayNames(['fa'],{type:'region'});
const english=new Intl.DisplayNames(['en'],{type:'region'});
const searchKey=(value:string)=>latinDigits(value).normalize('NFKC').replace(/ي/g,'ی').replace(/ك/g,'ک')
 .replace(/[\u064B-\u065F\u200c\u200d]/g,'').trim().toLowerCase();
const countries=getCountries().map(code=>{
 const name=labels.of(code)||code,callingCode=getCountryCallingCode(code);
 return {code,name,callingCode,search:searchKey([name,english.of(code),code,callingCode,'+'+callingCode].join(' '))};
}).sort((a,b)=>a.name.localeCompare(b.name,'fa'));

export function exhibitionCountryName(value:string){
 return exhibitionCountry(value)?labels.of(value):undefined;
}

export function ExhibitionPhoneInput({phone,country,disabled,inputRef,onNumber,onCountry}:{
 phone:string;country:string;disabled:boolean;inputRef:RefObject<HTMLInputElement|null>;
 onNumber:(value:string)=>void;onCountry:(country:string)=>void;
}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState('');
 const picked=useRef(false);
 const current=exhibitionCountry(country)||'IR';
 const key=searchKey(query),matches=key?countries.filter(option=>option.search.includes(key)):countries;
 function choose(code:string){picked.current=true;onCountry(code);setOpen(false)}
 return <div className="exhibition-phone-field">
  <div className="exhibition-phone-controls">
   <Popover open={open} onOpenChange={next=>{setOpen(next);if(next)setQuery('')}}>
    <PopoverTrigger asChild>
     <button type="button" className="btn exhibition-phone-country" disabled={disabled} aria-label={'کشور شمارهٔ همراه، '+labels.of(current)}>
      <Globe2 size={16} aria-hidden="true"/><span>{labels.of(current)}</span><bdi dir="ltr">+{getCountryCallingCode(current)}</bdi>
     </button>
    </PopoverTrigger>
    <PopoverContent dir="rtl" align="start" className="exhibition-phone-picker" aria-label="انتخاب کشور شمارهٔ همراه" onCloseAutoFocus={event=>{
     if(picked.current){picked.current=false;event.preventDefault();inputRef.current?.focus()}
    }}>
     <label className="field exhibition-phone-search">
      <Search size={16} aria-hidden="true"/>
      <input type="search" autoComplete="off" placeholder="جست‌وجوی کشور یا پیش‌شماره" aria-label="جست‌وجوی کشور یا پیش‌شماره" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={event=>{
       if(event.key==='Enter'&&matches.length===1){event.preventDefault();choose(matches[0].code)}
      }}/>
     </label>
     <div className="exhibition-phone-options">
      {matches.map(option=><button type="button" key={option.code} aria-pressed={option.code===current} onClick={()=>choose(option.code)}>
       <span>{option.name}</span><bdi dir="ltr">+{option.callingCode}</bdi>
      </button>)}
      {!matches.length&&<p role="status">کشوری پیدا نشد.</p>}
     </div>
    </PopoverContent>
   </Popover>
   <label className="field exhibition-phone-number">شماره همراه
    <input ref={inputRef} value={phone} maxLength={35} dir="ltr" type="tel" autoComplete="tel" onChange={e=>onNumber(e.target.value)}/>
   </label>
  </div>
 </div>;
}
