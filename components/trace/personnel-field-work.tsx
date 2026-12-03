"use client";

import {dailyFormFetch} from '@/lib/daily-form-request';
import {useEffect,useRef,useState} from 'react';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {hospitalDirections,type HospitalPoint} from '@/lib/hospital-location';
import {personnelStates} from '@/lib/personnel-contract';
import type {BoothAttendancePoint} from '@/lib/exhibition-contract';
import {SolarDate} from './solar-date';

type WorkEvent={id:string;name:string;start:string;end:string};
type Person={id:string;name:string};
type Point=BoothAttendancePoint;
type FieldRecord={id:string;revision:number;type:string;reviewers:string[];data:{
 kind:string;memberId:string;state:string;start:string;description:string;distanceKm:number;radius:number;
 fieldPlaces:{start:string;end:string;startPoint?:HospitalPoint;endPoint?:HospitalPoint};fieldStart?:Point;fieldEnd?:Point;eventAttendanceNote?:string;
}};
const matches={inside:'داخل محدوده',outside:'خارج از محدوده',uncertain:'دقت موقعیت برای تطبیق کافی نیست'};
const boothEvidence={qr:'ثبت با کد مسئول رویداد',station:'ثبت با ایستگاه نمایشگاه'};
export function currentPosition(){
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(Error('دریافت موقعیت در این مرورگر در دسترس نیست.'));return;}
  navigator.geolocation.getCurrentPosition(({coords,timestamp})=>resolve({
   latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,observedAt:new Date(timestamp).toISOString(),
  }),error=>reject(Error(error.code===1?'دسترسی موقعیت گوشی را برای این صفحه فعال و دوباره تلاش کنید.':'موقعیت دریافت نشد. دوباره تلاش کنید.')),
  {enableHighAccuracy:true,maximumAge:0,timeout:15000});
 });
}

export function PersonnelFieldWork({data,targetId='',onSaved,onBack}:{
 data:{me:string;accountId:string;today:string;records:FieldRecord[];fieldWorkPeople?:Person[];members:Person[]};
 targetId?:string;onSaved:()=>Promise<unknown>;onBack?:()=>void;
}){
 const people=data.fieldWorkPeople||[];
 const [planning,setPlanning]=useState(false),[member,setMember]=useState(''),[day,setDay]=useState(data.today),[eventId,setEventId]=useState('');
 const [events,setEvents]=useState<WorkEvent[]>([]),[eventError,setEventError]=useState(''),[overnight,setOvernight]=useState(false),[distance,setDistance]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const flight=useRef(false),retry=useRef({signature:'',id:''});
 const records=data.records.filter(r=>r.type==='hr_request'&&r.data.kind==='field_work'&&(targetId?r.id===targetId:
  r.data.memberId===data.me||people.some(person=>person.id===r.data.memberId)));
 useEffect(()=>{
  setEvents([]);setEventError('');
  if(!member||!planning)return;
  const stop=new AbortController();
  fetch('/api/personnel?fieldEventsFor='+encodeURIComponent(member),{signal:stop.signal,cache:'no-store',headers:{'x-assistant-account':data.accountId}})
   .then(async result=>{if(!result.ok)throw Error('فهرست رویدادها در دسترس نیست.');return await result.json() as {events:WorkEvent[]};})
   .then(value=>{if(!stop.signal.aborted)setEvents(value.events);})
   .catch(e=>{if(!stop.signal.aborted)setEventError(e.message);});
  return ()=>stop.abort();
 },[member,planning,data.accountId]);

 async function save(fields:Record<string,unknown>,withLocation=false){
  if(flight.current)return;
  flight.current=true;setBusy(true);setError('');setMessage('');
  try{
   const body={revision:0,confirmed:true,...fields};
   const signature=JSON.stringify(body);
   if(retry.current.signature!==signature)retry.current={signature,id:crypto.randomUUID()};
   const position=withLocation?await currentPosition():undefined;
   // A new GPS reading needs a new operation identity. The record revision still prevents recording twice.
   const id=withLocation?crypto.randomUUID():retry.current.id;
   const response=await dailyFormFetch('/api/personnel',{
    method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':data.accountId},
    body:JSON.stringify({...body,id,...(position?{position}:{})}),
   });
   const value=await response.json() as {error?:string;followupPending?:boolean};
   if(!response.ok)throw Error(value.error||'ثبت کار خارج شرکت انجام نشد.');
   retry.current={signature:'',id:''};
   if(fields.mode==='field_plan')setPlanning(false);
   setMessage(fields.mode==='field_end'?'پایان کار ثبت شد و برای تأیید مدیر رفت.':'ثبت شد.');
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   try{await onSaved();}catch{setError('عملیات ثبت شد. برای دیدن اطلاعات تازه صفحه را دوباره باز کنید.');}
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);flight.current=false;}
 }

 function decision(record:FieldRecord,mode:string,notes=''){
  return save({mode,recordId:record.id,revision:record.revision,notes},mode==='field_start'||mode==='field_end');
 }

 return <section className="panel inside hr-field-work" dir="rtl" aria-label="کار خارج شرکت">
  <div className="panelhead"><h3>کار خارج شرکت</h3>{onBack&&<button type="button" className="btn" disabled={busy} onClick={onBack}>بازگشت به کارتابل</button>}</div>
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="notice error">{error}</p>}
  {!targetId&&!!people.length&&<button type="button" className="btn primary" disabled={busy} onClick={()=>setPlanning(!planning)}>{planning?'بستن برنامه':'تعریف کار خارج شرکت'}</button>}
  {planning&&<form onSubmit={event=>{
   event.preventDefault();const form=Object.fromEntries(new FormData(event.currentTarget));
   void save({...form,mode:'field_plan',memberId:member,start:day,eventId,overnight,distanceKm:Number(distance),radius:Number(form.radius)});
  }}>
   <fieldset disabled={busy} className="formgrid">
    <legend>برنامهٔ کار</legend>
    <label className="field">همکار <select required value={member} onChange={e=>{setMember(e.target.value);setEventId('');}}>
     <option value="">انتخاب همکار</option>{people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
    </select></label>
    <SolarDate label="روز کار" required value={day} onChange={value=>{setDay(value);setEventId('');}}/>
    {events.some(event=>event.start<=day&&day<=event.end)&&<label className="field">رویداد نمایشگاه
     <select value={eventId} onChange={e=>setEventId(e.target.value)}>
      <option value="">ثبت محل جداگانه</option>
      {events.filter(event=>event.start<=day&&day<=event.end).map(event=><option key={event.id} value={event.id}>{event.name}</option>)}
     </select>
    </label>}
    {eventError&&<p role="alert">{eventError}</p>}
    {eventId?<p>محل شروع و پایان از پین ذخیره‌شدهٔ نمایشگاه برداشته می‌شود.</p>:<>
     <label className="field">محل شروع<input name="startPlace" required maxLength={200}/></label>
     <label className="field">مختصات شروع<input name="startPoint" required dir="ltr" placeholder="35.7461, 51.3744" maxLength={100}/></label>
     <label className="field">محل پایان<input name="endPlace" required maxLength={200}/></label>
     <label className="field">مختصات پایان<input name="endPoint" required dir="ltr" placeholder="35.7461, 51.3744" maxLength={100}/></label>
    </>}
    <label className="field">شعاع تطبیق موقعیت (متر)<input type="number" name="radius" required min={25} max={1000} defaultValue={150}/></label>
    <label className="field">مسافت از کارگاه اصلی (کیلومتر)<input type="number" min={0} step="any" required value={distance} onChange={e=>setDistance(e.target.value)}/></label>
    <label><input type="checkbox" checked={overnight} onChange={e=>setOvernight(e.target.checked)}/> اقامت شبانه دارد</label>
    <label className="field wide">شرح کار<textarea name="notes" required maxLength={4000}/></label>
    {(overnight||Number(distance)>=50)&&<p role="status">این کار را از مسیر «مأموریت کاری» پیگیری کنید.</p>}
    <button type="submit" className="btn primary" disabled={!member||!day||!distance||overnight||Number(distance)>=50}>ثبت برنامه</button>
   </fieldset>
  </form>}
  {records.slice().reverse().map(record=>{
   const work=record.data,own=work.memberId===data.me;
   const review=!own&&work.state==='manager'&&record.reviewers.includes(data.me);
   const cancel=!own&&people.some(person=>person.id===work.memberId)&&['field_planned','field_running','manager','approved'].includes(work.state);
   return <article key={record.id} className="flow-card">
    <h4>{formatDate(work.start)} · {own?'برنامهٔ من':data.members.find(person=>person.id===work.memberId)?.name||'همکار'}</h4>
    <p>{personnelStates[work.state]||work.state} · {work.description}</p>
    <p>شروع: {work.fieldPlaces.start} · پایان: {work.fieldPlaces.end}</p>
    {(work.fieldPlaces.startPoint||work.fieldPlaces.endPoint)&&<div className="tools">
     {work.fieldPlaces.startPoint&&<a className="btn" href={hospitalDirections(work.fieldPlaces.startPoint)} target="_blank" rel="noopener noreferrer">مسیر محل شروع</a>}
     {work.fieldPlaces.endPoint&&<a className="btn" href={hospitalDirections(work.fieldPlaces.endPoint)} target="_blank" rel="noopener noreferrer">مسیر محل پایان</a>}
    </div>}
    {[work.fieldStart,work.fieldEnd].map((point,i)=>point&&<p key={i}>{i?'پایان':'شروع'} · {formatDateTime(point.at)} · {'distance' in point?<>{matches[point.match]} · فاصله {point.distance} متر · دقت {Math.round(point.accuracy)} متر</>:boothEvidence[point.match]}</p>)}
    {work.eventAttendanceNote&&<p>{work.eventAttendanceNote}</p>}
    {own&&['field_planned','field_running'].includes(work.state)&&(work.state==='field_running'?work.fieldPlaces.endPoint:work.fieldPlaces.startPoint)&&<button type="button" className="btn primary" disabled={busy||work.start!==data.today}
     onClick={()=>void decision(record,work.state==='field_running'?'field_end':'field_start')}>{work.state==='field_running'?'ثبت پایان و موقعیت':'ثبت شروع و موقعیت'}</button>}
    {(review||cancel)&&<form className="hr-field-decision" onSubmit={event=>{
     event.preventDefault();const mode=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value;
     if(!mode)return;
     const notes=String(new FormData(event.currentTarget).get('notes')||'').trim();
     if(!notes){setError('توضیح تصمیم را وارد کنید.');return;}
     void decision(record,mode,notes);
    }}>
     <label className="field">توضیح تصمیم<textarea name="notes" required maxLength={4000} rows={2}/></label>
     <div className="tools">
      {review&&<><button className="btn primary" disabled={busy} type="submit" value="approve">تأیید کارکرد</button>
       <button className="btn" disabled={busy} type="submit" value="reject">رد کارکرد</button></>}
      {cancel&&!review&&<button className="btn" disabled={busy} type="submit" value="field_cancel">لغو برنامه</button>}
     </div>
    </form>}
   </article>;
  })}
  {!records.length&&!planning&&<p>{targetId?'برنامهٔ کار در دسترس نیست.':'برنامه‌ای برای کار خارج شرکت در این فهرست نیست.'}</p>}
 </section>;
}
