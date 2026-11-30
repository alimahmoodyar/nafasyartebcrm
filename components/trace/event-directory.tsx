'use client';
import {useEffect,useState} from 'react';
import {DailyWorkNotice,useDailyWorkTracker} from './daily-work-tracker';
import {eventApi,PeoplePicker,type Person} from './event-controls';
import {ExhibitionVisits} from './exhibition-visits';
import {SolarDate} from './solar-date';
import {formatDate,localDay} from '@/lib/persian-date';
import {googleMapLinkPoint,hospitalCenterMapLink,type HospitalPoint} from '@/lib/hospital-location';
type Event={id:string;revision:number;name:string;brief:string;place:string;managerName:string;team:string[];start:string;end:string;mapLink?:string;mapPoint?:HospitalPoint|null};
type Directory={manager:boolean;events:Event[];workAccount?:string};
export function EventProfileLink(){
 const [visible,set]=useState(false);
 useEffect(()=>{let active=true;eventApi<Directory>('').then(d=>{if(active)set(d.manager||d.events.length>0)}).catch(()=>{});return ()=>{active=false}},[]);
 return visible?<a className="btn" href="/events">رویدادهای من</a>:null;
}
function EventMapFields({event}:{event?:Event}){
 const [link,setLink]=useState(event?.mapLink||''),[coordinates,setCoordinates]=useState(event?.mapPoint?event.mapPoint.latitude+', '+event.mapPoint.longitude:'');
 const linkPoint=googleMapLinkPoint(link.trim());
 return <div className="formgrid">
  <label className="field">لینک گوگل‌مپ
   <input name="mapLink" dir="ltr" inputMode="url" maxLength={2048} value={link} onChange={e=>{setLink(e.target.value);setCoordinates('')}}/>
  </label>
  <label className="field">مختصات دقیق محل
   <input name="mapCoordinates" dir="ltr" maxLength={100} placeholder="35.7461, 51.3744" value={coordinates} onChange={e=>setCoordinates(e.target.value)}/>
   <small>{linkPoint?'نقطهٔ دقیق از لینک قابل خواندن است.':'برای لینک کوتاه، مختصات پین گوگل‌مپ را هم وارد کنید تا محل دقیق ذخیره شود.'}</small>
  </label>
 </div>;
}
export function EventDirectory(){
 const [list,setList]=useState<Directory>(),[active,select]=useState<Event>(),[create,creating]=useState(false),[editLocation,setEditLocation]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useDailyWorkTracker(list?.workAccount||'');
 const [booth,setBooth]=useState(false);
 const [manager,setManager]=useState<Person[]>([]),[team,setTeam]=useState<Person[]>([]),[start,setStart]=useState(localDay()),[end,setEnd]=useState(localDay());
 const mapLink=active&&hospitalCenterMapLink(active.mapLink,active.mapPoint);
 async function load(quick=booth){setError('');try{
  const result=await eventApi<Directory>(quick?'?booth=1':'');setList(result);
  if(quick&&result.events.length===1)select(result.events[0]);
 }catch(e){setError((e as Error).message)}}
 useEffect(()=>{const quick=new URLSearchParams(window.location.search).get('booth')==='1';setBooth(quick);void load(quick)},[]);
 async function save(form:HTMLFormElement){
  setBusy(true);setError('');
  try{
   const data=Object.fromEntries(new FormData(form));
   if(editLocation&&active){
    const saved=await eventApi<Pick<Event,'revision'|'mapLink'|'mapPoint'>>('',{mode:'location',event:active.id,revision:active.revision,...data});
    select({...active,...saved});setEditLocation(false);
   }else{
    await eventApi('',{...data,start,end,mode:'create',manager:manager[0].id,team:team.map(m=>m.id)});
    creating(false);setTeam([]);setManager([]);
   }
   await load();
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <main dir="rtl" className="flow-card" style={{maxWidth:850,margin:'20px auto',padding:20}}>
  <a href="/">خانهٔ هم‌نفس</a>
  {list?.workAccount&&<DailyWorkNotice/>}
  <h2>{booth?'ثبت سرنخ نمایشگاه':'رویدادهای من'}</h2>
  {error&&<p role="alert">{error} <button className="btn" onClick={()=>{setEditLocation(false);select(undefined);void load()}}>تازه‌سازی فهرست</button></p>}
  {editLocation&&active?<form onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
   <fieldset disabled={busy}><legend>ویرایش محل {active.name}</legend>
    <EventMapFields key={active.id} event={active}/>
    <button className="btn primary">ذخیرهٔ محل رویداد</button>
    <button className="btn" type="button" onClick={()=>{setEditLocation(false);setError('')}}>انصراف</button>
   </fieldset>
  </form>:active?<>
   <p>{active.brief}</p>
   <small>مسئول رویداد: {active.managerName} · {active.team.length.toLocaleString('fa-IR')} عضو غرفه · {active.place} · {formatDate(active.start)} تا {formatDate(active.end)}</small>
   {(mapLink||list?.manager)&&<div className="tools">
    {mapLink&&<a className="btn" href={mapLink} target="_blank" rel="noopener noreferrer">باز کردن محل در گوگل‌مپ</a>}
    {list?.manager&&<button className="btn" type="button" onClick={()=>setEditLocation(true)}>ویرایش محل رویداد</button>}
   </div>}
   <ExhibitionVisits key={active.id} managed={active} beginVisit={booth} onExit={()=>select(undefined)}/>
  </>:create?<form onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
   <fieldset disabled={busy}><legend>تعریف رویداد</legend>
    <div className="formgrid">
     <label className="field">نام و دوره<input name="name" maxLength={120} required/></label>
     <label className="field">محل<input name="place" maxLength={200}/></label>
     <SolarDate label="شروع" value={start} onChange={setStart}/>
     <SolarDate label="پایان" value={end} onChange={setEnd}/>
     <label className="field">خلاصه رویداد<textarea name="brief" maxLength={1500}/></label>
    </div>
    <EventMapFields/>
    <PeoplePicker label="مسئول رویداد" values={manager} onChange={setManager}/>
    <PeoplePicker label="اعضای غرفه" multi values={team} onChange={setTeam}/>
    <button className="btn primary" disabled={!manager.length||!team.length}>ذخیرهٔ رویداد</button>
    <button className="btn" type="button" onClick={()=>creating(false)}>بازگشت</button>
   </fieldset>
  </form>:<>
   {list?.manager&&<button className="btn primary" onClick={()=>creating(true)}>تعریف رویداد</button>}
   {list?.events.map(e=><article className="flow-card" key={e.id}>
    <strong>{e.name}</strong><p>{e.brief}</p>
    <button className="btn" onClick={()=>select(e)}>{booth?'ثبت سرنخ':'باز کردن رویداد'}</button>
   </article>)}
   {list&&!list.events.length&&<p>هنوز رویدادی برای شما تعریف نشده است.</p>}
  </>}
 </main>;
}
