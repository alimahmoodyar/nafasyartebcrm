'use client';
import {useId,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight} from 'lucide-react';
import {formatDate,iranWeekdays,isIsoDay,localDay,solarMonthDays,solarMonths,solarParts,solarToIso} from '@/lib/persian-date';
import './solar-calendar-date.css';

const number=new Intl.NumberFormat('fa-IR',{useGrouping:false});
type Props={label:string;value:string;onChange:(day:string)=>void;required?:boolean};

export function SolarCalendarDate({label,value,onChange,required=true}:Props){
 const panelId=useId(),today=localDay();
 const [visible,setVisible]=useState(false);
 const [month,setMonth]=useState(()=>solarParts(isIsoDay(value)?value:today));
 const {year}=month,start=solarToIso(year,month.month,1);
 const offset=(new Date(start+'T12:00:00Z').getUTCDay()+1)%7;
 const count=visible?solarMonthDays(year,month.month):0;
 const years=Array.from({length:201},(_,i)=>1300+i);
 function move(delta:number){
  const index=year*12+month.month-1+delta,nextYear=Math.floor(index/12);
  if(nextYear>=1300&&nextYear<=1500)setMonth({year:nextYear,month:index%12+1,day:1});
 }
 return <fieldset className="field solar-picker">
  <legend>{label} (شمسی){required?'':' — اختیاری'}</legend>
  <div className="solar-picker-actions">
   <button type="button" className="btn" aria-expanded={visible} aria-controls={panelId} onClick={()=>{
    if(!visible)setMonth(solarParts(isIsoDay(value)?value:today));
    setVisible(!visible);
   }}><CalendarDays size={16} aria-hidden="true"/>{isIsoDay(value)?formatDate(value):'انتخاب از تقویم'}</button>
   {!required&&value&&<button type="button" className="link" onClick={()=>{onChange('');setVisible(false);}}>پاک کردن تاریخ</button>}
  </div>
  <div id={panelId} hidden={!visible} className="solar-picker-calendar">
   {visible&&<>
    <div className="solar-picker-nav">
     <button className="btn" type="button" onClick={()=>move(-1)} disabled={year===1300&&month.month===1} aria-label="ماه قبل"><ChevronRight size={16} aria-hidden="true"/></button>
     <select aria-label={label+' — ماه'} value={month.month} onChange={event=>setMonth({...month,month:Number(event.target.value)})}>{solarMonths.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select>
     <select aria-label={label+' — سال'} value={year} onChange={event=>setMonth({...month,year:Number(event.target.value)})}>{years.map(option=><option key={option} value={option}>{number.format(option)}</option>)}</select>
     <button className="btn" type="button" onClick={()=>move(1)} disabled={year===1500&&month.month===12} aria-label="ماه بعد"><ChevronLeft size={16} aria-hidden="true"/></button>
    </div>
    <div className="solar-picker-days" aria-label={'تقویم '+solarMonths[month.month-1]+' '+number.format(year)}>
     {iranWeekdays.map(({label:day})=><abbr key={day} title={day}>{day==='شنبه'?'ش':day==='جمعه'?'ج':day[0]}</abbr>)}
     {Array.from({length:offset},(_,i)=><span key={'gap-'+i} aria-hidden="true"/>)}
     {Array.from({length:count},(_,i)=>{
      const day=solarToIso(year,month.month,i+1);
      return <button key={day} type="button" aria-label={formatDate(day)} aria-pressed={day===value} aria-current={day===today?'date':undefined}
       onClick={()=>{onChange(day);setVisible(false);}}>{number.format(i+1)}</button>;
     })}
    </div>
   </>}
  </div>
 </fieldset>;
}
