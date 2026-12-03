'use client';

import {useState} from 'react';
import {formatDate,isIsoDay} from '@/lib/persian-date';
import type {BoothAttendanceException} from '@/lib/exhibition-attendance';
import type {Person} from './event-controls';

const dayMs=86400000;
const pageSize=14;
const number=(value:number)=>value.toLocaleString('fa-IR');
const weekday=new Intl.DateTimeFormat('fa-IR',{weekday:'long',timeZone:'Asia/Tehran'});

export function BoothAttendanceDays({people,start,end,exceptions,onToggle}:{
 people:Person[];start:string;end:string;exceptions:BoothAttendanceException[];
 onToggle:(memberId:string,day:string,checked:boolean)=>void;
}){
 const [page,setPage]=useState(0);
 const first=Date.parse(start+'T00:00:00Z'),last=Date.parse(end+'T00:00:00Z');
 if(!people.length||!isIsoDay(start)||!isIsoDay(end)||start>end)return null;
 const total=(last-first)/dayMs+1;
 const pages=Math.ceil(total/pageSize);
 const activePage=Math.min(page,pages-1);
 const days=Array.from({length:Math.min(pageSize,total-activePage*pageSize)},(_,index)=>
  new Date(first+(activePage*pageSize+index)*dayMs).toISOString().slice(0,10));

 return <section className="exhibition-attendance-plan" aria-label="روزهای حضور هر نفر">
  <h4>روزهای حضور هر نفر</h4>
  {people.map(person=>{
   const excluded=new Set(exceptions.find(item=>item.memberId===person.id)?.days.filter(day=>day>=start&&day<=end));
   return <fieldset key={person.id} className="exhibition-attendance-person">
    <legend>{person.name}</legend>
    <span className="subtle">{number(total-excluded.size)} از {number(total)} روز</span>
    <div className="exhibition-attendance-days">
     {days.map(day=><label key={day}>
      <input type="checkbox" checked={!excluded.has(day)} onChange={event=>onToggle(person.id,day,event.target.checked)}/>
      <span><strong>{formatDate(day)}</strong><small className="subtle">{weekday.format(new Date(day+'T12:00:00Z'))}</small></span>
     </label>)}
    </div>
   </fieldset>;
  })}
  {pages>1&&<div className="tools">
   <button type="button" className="btn" disabled={activePage===0} onClick={()=>setPage(activePage-1)}>روزهای قبل</button>
   <button type="button" className="btn" disabled={activePage===pages-1} onClick={()=>setPage(activePage+1)}>روزهای بعد</button>
  </div>}
 </section>;
}
