'use client';

import {useEffect,useRef,useState} from 'react';
import {DailyWorkNotice,useDailyWorkTracker} from './daily-work-tracker';
import {eventApi,PeoplePicker,type Person} from './event-controls';
import {ExhibitionVisits} from './exhibition-visits';
import {ExhibitionLeadReport} from './exhibition-lead-report';
import {BoothHome,type BoothEvent} from './exhibition-booth-home';
import {ExhibitionSettingsFields,exhibitionSettingsDraft,uploadExhibitionSettings} from './exhibition-settings-fields';
import {ExhibitionPrint} from './exhibition-print';
import {ExhibitionCatalogs} from '@/app/exhibition/[event]/[card]/exhibition-catalogs';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {SolarDate} from './solar-date';
import {formatDate,isIsoDay,localDay} from '@/lib/persian-date';
import {googleMapLinkPoint,hospitalCenterMapLink} from '@/lib/hospital-location';
import {defaultExhibitionContact,exhibitionCardPath,type ExhibitionPublicSettings} from '@/lib/exhibition-contract';
import type {SalesEventEntry} from '@/lib/sales-manager-navigation';
import {useWorkspaceBack} from './program-workspace';
import {BoothAttendanceDays} from './booth-attendance-days';
import type {BoothAttendanceException} from '@/lib/exhibition-attendance';
import '@/app/events/events.css';
import '@/app/exhibition/[event]/[card]/exhibition-public.css';

type Event=BoothEvent&{unresolvedMembers?:string[];manager:string;managerName:string;team:string[];publicSettings?:ExhibitionPublicSettings;eventCardToken?:string;attendanceExceptions?:BoothAttendanceException[]};
type Directory={manager:boolean;events:Event[];workAccount?:string};
type Edit='create'|'location'|'public'|'attendance'|'';
type Preview={kind:'card'}|{kind:'catalogs';catalogId?:string};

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
  <label className="field">مختصات دقیق پین
   <input name="mapCoordinates" dir="ltr" maxLength={100} placeholder="35.7461, 51.3744" value={coordinates} onChange={e=>setCoordinates(e.target.value)}/>
   <small>{linkPoint?'پین از لینک خوانده شد.':'برای لینک کوتاه، مختصات پین را هم وارد کنید.'}</small>
  </label>
 </div>;
}

const entryTitles:Record<SalesEventEntry,string>={
 directory:'رویدادهای فروش',
 visits:'غرفه‌داران و بازدیدها',
 materials:'کاتالوگ، کارت تماس و چاپ QR',
};

export function EventDirectory({entry}:{entry?:SalesEventEntry}){
 const [list,setList]=useState<Directory>(),[active,select]=useState<Event>(),[edit,setEdit]=useState<Edit>('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[booth,setBooth]=useState(false);
 const [savedPlan,setSavedPlan]=useState('');
 const [attendanceOnly,setAttendanceOnly]=useState(false);
 const [managerOnly,setManagerOnly]=useState(false);
 const [manager,setManager]=useState<Person[]>([]),[team,setTeam]=useState<Person[]>([]),[start,setStart]=useState(localDay),[end,setEnd]=useState(localDay);
 const [exceptions,setExceptions]=useState<BoothAttendanceException[]>([]);
 const boothPeople=[...manager,...team.filter(person=>person.id!==manager[0]?.id)];
 const [settings,setSettings]=useState(exhibitionSettingsDraft);
 const [preview,setPreview]=useState<Preview>();
 const [reportEvent,setReportEvent]=useState<Event>();
 const requestId=useRef(''),saving=useRef(false);
 const backRef=useWorkspaceBack(()=>{
  if(busy)return;
  if(preview)setPreview(undefined);
  else if(reportEvent)setReportEvent(undefined);
  else if(edit)begin('');
  else select(undefined);
 },!!entry&&!!(active||edit||preview||reportEvent),80);
 useDailyWorkTracker(entry?'':list?.workAccount||'');
 const mapLink=active&&hospitalCenterMapLink(active.mapLink,active.mapPoint);
 const publicPath=active?.eventCardToken?exhibitionCardPath(active.id,active.eventCardToken):'';
 const previewSettings=edit==='create'||edit==='public'?settings:active?.publicSettings;
 const previewCatalogs=previewSettings?.catalogs||[];
 const printPath=previewSettings?.enabled?publicPath:'';
 function openCatalogs(catalogId?:string){
  setPreview({kind:'catalogs',catalogId:catalogId??(previewCatalogs.length===1?previewCatalogs[0].id:undefined)});
 }
 const previewActions=<div className="tools">
  <button className="btn" type="button" onClick={()=>setPreview({kind:'card'})}>پیش‌نمایش کارت کاتالوگ و تماس</button>
  {edit&&settings.enabled&&<button className="btn primary" type="submit" value="publish-card">ذخیره و نمایش QR عمومی</button>}
 </div>;
 async function load(quick=booth,open='',openCard=false,managedBooths=managerOnly){
  try{
   const result=await eventApi<Directory>(quick&&!open?'?booth=1':'');
   const events=managedBooths?result.events.filter(event=>event.canManageBooth):result.events;
   setList({...result,events});
   if(open){
    const saved=events.find(event=>event.id===open);select(saved);
    if(openCard&&saved)setPreview({kind:'card'});
   }
   else if(quick&&events.length===1)select(events[0]);
  }catch(e){setError((e as Error).message);}
 }
 useEffect(()=>{
  if(entry){void load(false);return;}
  const query=new URLSearchParams(window.location.search),quick=query.get('booth')==='1';
  const attendance=quick&&query.get('view')==='attendance';
  const managedBooths=quick&&query.get('view')==='manager';
  setBooth(quick);setAttendanceOnly(attendance);setManagerOnly(managedBooths);
  void load(quick,attendance||managedBooths?'':query.get('event')||'',false,managedBooths);
 },[]);
 function begin(mode:Edit){
  setError('');setSavedPlan('');setEdit(mode);
  if(mode==='create'){
   requestId.current='event-'+crypto.randomUUID();
   select(undefined);setManager([]);setTeam([]);setExceptions([]);setStart(localDay());setEnd(localDay());setSettings(exhibitionSettingsDraft());
  }
  if(mode!=='create')requestId.current=crypto.randomUUID();
  if(mode==='public')setSettings(exhibitionSettingsDraft(active?.publicSettings));
 }
 async function editAttendance(){
  if(!active)return;
  setBusy(true);setError('');
  try{
   const {event,people}=await eventApi<{event:Event;people:Person[]}>('?event='+encodeURIComponent(active.id)+'&attendance=1');
   select(event);setStart(event.start);setEnd(event.end);
   setManager(people.filter(person=>person.id===event.manager));
   setTeam(people.filter(person=>event.team.includes(person.id)));
   setExceptions(event.attendanceExceptions||[]);
   begin('attendance');
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 function changeAttendance(memberId:string,day:string,checked:boolean){
  setExceptions(current=>{
   const days=new Set(current.find(item=>item.memberId===memberId)?.days);
   if(checked)days.delete(day);
   else days.add(day);
   return [...current.filter(item=>item.memberId!==memberId),...(days.size?[{memberId,days:[...days]}]:[])];
  });
 }
 function changePeople(kind:'manager'|'team',values:Person[]){
  const updated=kind==='manager'?[...values,...team]:[...manager,...values];
  setExceptions(current=>current.filter(item=>updated.some(person=>person.id===item.memberId)));
  if(kind==='manager')setManager(values);
  else setTeam(values);
 }
 async function save(form:HTMLFormElement,openCard:boolean){
  if(saving.current||!edit)return;
  const data=Object.fromEntries(new FormData(form)),account=list?.workAccount||'';
  saving.current=true;setBusy(true);setError('');
  try{
   const plan={start,end,manager:manager[0]?.id,team:team.map(person=>person.id),attendanceExceptions:exceptions
    .filter(item=>boothPeople.some(person=>person.id===item.memberId))
    .map(item=>({...item,days:item.days.filter(day=>day>=start&&day<=end)}))};
   if((edit==='create'||edit==='attendance')&&(!plan.manager||!isIsoDay(start)||!isIsoDay(end)||start>end))throw Error('مسئول و بازهٔ درست رویداد را انتخاب کنید.');
   if(edit==='create'){
    const publicSettings=await uploadExhibitionSettings(requestId.current,settings,account);
    const created=await eventApi<{id:string}>('',{...data,...plan,mode:'create',event:requestId.current,publicSettings},undefined,account);
    setEdit('');await load(false,created.id,openCard);
   }else if(active){
    const publicSettings=edit==='public'?await uploadExhibitionSettings(active.id,settings,account):undefined;
    const mode=edit==='public'?'public_settings':edit==='attendance'?'attendance_plan':'location';
    const updated=await eventApi<Event>('',{...data,...(edit==='attendance'?plan:{}),operationId:requestId.current,mode,event:active.id,revision:active.revision,publicSettings},undefined,account);
    setList(current=>current&&({...current,events:current.events.map(event=>event.id===updated.id?{...event,...updated}:event)}));
    select({...active,...updated});setEdit('');
    if(edit==='attendance')setSavedPlan(updated.id);
    if(openCard)setPreview({kind:'card'});
   }
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);saving.current=false;}
 }
 if(booth&&active)return <BoothHome key={active.id} event={active} account={list?.workAccount||''} attendanceOnly={attendanceOnly} onExit={()=>select(undefined)}/>;
 const showVisits=entry!=='materials',showMaterials=entry!=='visits';
 const title=attendanceOnly?'حضور و غیاب نمایشگاه':managerOnly?'مسئول غرفه':edit==='create'?'تعریف رویداد جدید':edit==='attendance'?'برنامهٔ حضور تیم غرفه':active?.name||(entry?entryTitles[entry]:list?.manager?'رویدادهای فروش':'رویدادهای من');
 const Container=entry?'section':'main';
 if(reportEvent)return <Container ref={backRef} dir="rtl" className="exhibition-workspace">
  <ExhibitionLeadReport key={reportEvent.id} event={reportEvent} events={list?.manager?list.events:undefined}
   account={list?.workAccount||''} onEvent={id=>setReportEvent(list?.events.find(event=>event.id===id))}
   onBack={()=>setReportEvent(undefined)}/>
 </Container>;
 return <Container ref={backRef} dir="rtl" className={entry?'exhibition-workspace':'shell exhibition-workspace'}>
  {!entry&&<header className="exhibition-header">
   <div className="exhibition-brand"><img src="/brand/nafasyar-icon.svg" width="33" height="37" alt=""/><strong>نفس‌یار طب</strong></div>
   <a href="/" className="btn">خانهٔ هم‌نفس</a>
  </header>}
  <div className="exhibition-title"><h1>{title}</h1>{list?.manager&&!active&&!edit&&<div className="tools">
   {showVisits&&list.events.length>0&&<button className="btn" type="button" onClick={()=>setReportEvent(list.events[0])}>گزارش سرنخ‌های نمایشگاه</button>}
   {(!entry||entry==='directory')&&<button className="btn primary" type="button" onClick={()=>begin('create')}>تعریف رویداد جدید</button>}
  </div>}</div>
  {error&&!edit&&<p className="notice error" role="alert">{error} <button type="button" className="link" onClick={()=>{setError('');void load()}}>تازه‌سازی</button></p>}
  {edit?<form noValidate={edit==='attendance'} data-work-operation={requestId.current} className="exhibition-editor" onSubmit={e=>{e.preventDefault();void save(e.currentTarget,((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value==='publish-card')}}>
   <fieldset disabled={busy}>
    {(edit==='create'||edit==='attendance')&&<>
     <section className="flow-card"><h3>مشخصات و زمان رویداد</h3>
      <div className="formgrid">
       {edit==='create'&&<>
        <label className="field">نام رویداد<input name="name" maxLength={120} required/></label>
        <label className="field">محل، سالن یا شمارهٔ غرفه<input name="place" maxLength={200}/></label>
       </>}
       <SolarDate label="روز شروع" value={start} onChange={setStart}/>
       <SolarDate label="روز پایان" value={end} onChange={setEnd}/>
       {edit==='create'&&<label className="field wide">خلاصهٔ رویداد<textarea name="brief" maxLength={1500}/></label>}
      </div>
     </section>
     <section className="flow-card"><h3>تیم غرفه</h3>
      <PeoplePicker label="مسئول رویداد" values={manager} onChange={people=>changePeople('manager',people)}/>
      <p className="subtle">مسئول رویداد به خانهٔ غرفه‌دار و فرم ثبت بازدید هم دسترسی دارد.</p>
      <PeoplePicker label="اعضای غرفه" multi values={team} onChange={people=>changePeople('team',people)}/>
      <BoothAttendanceDays key={start+':'+end} people={boothPeople} start={start} end={end} exceptions={exceptions} onToggle={changeAttendance}/>
     </section>
    </>}
    {(edit==='create'||edit==='location')&&<section className="flow-card"><h3>پین محل رویداد</h3><EventMapFields key={active?.id||'new'} event={active}/></section>}
    {(edit==='create'||edit==='public')&&<ExhibitionSettingsFields value={settings} onChange={setSettings} onError={setError} onPreviewCatalog={openCatalogs} previewActions={previewActions}/>}
    {error&&<p className="notice error" role="alert">{error}</p>}
    <div className="exhibition-form-actions">
     <button type="submit" className="btn primary" disabled={busy}>{busy?'در حال ذخیره…':edit==='create'?'ایجاد رویداد':edit==='public'?'ذخیره تنظیمات رویداد':edit==='attendance'?'ذخیرهٔ برنامهٔ حضور':'ذخیرهٔ محل'}</button>
     <button className="btn" type="button" onClick={()=>begin('')}>انصراف</button>
    </div>
   </fieldset>
  </form>:active?<>
   <section className="flow-card exhibition-event-summary">
    {savedPlan===active.id&&<p className="notice" role="status">برنامهٔ حضور تیم غرفه ذخیره شد.{!!active.unresolvedMembers?.length&&' برای اتصال حساب فعلی این افراد، مشخصات هویتی پروندهٔ پرسنلی باید بررسی شود: '+active.unresolvedMembers.join('، ')}</p>}
    {active.brief&&<p>{active.brief}</p>}
    <p>{active.place} · {formatDate(active.start)} تا {formatDate(active.end)}</p>
    <p>مسئول رویداد {active.managerName} · {active.team.length.toLocaleString('fa-IR')} عضو دیگر</p>
    <div className="tools">
     <button className="btn" type="button" onClick={()=>select(undefined)}>فهرست رویدادها</button>
     {showVisits&&<a className="btn" href={'/events?booth=1&event='+encodeURIComponent(active.id)}>خانهٔ غرفه‌دار</a>}
     {showVisits&&!list?.manager&&active.canManageBooth&&<button className="btn" type="button" onClick={()=>setReportEvent(active)}>گزارش سرنخ‌های نمایشگاه</button>}
     {mapLink&&<a className="btn" href={mapLink} target="_blank" rel="noopener noreferrer">باز کردن محل در گوگل‌مپ</a>}
     {list?.manager&&(!entry||entry==='directory')&&<button className="btn" type="button" onClick={()=>begin('location')}>ویرایش پین محل</button>}
     {list?.manager&&showVisits&&<button className="btn" type="button" disabled={busy} onClick={()=>void editAttendance()}>ویرایش تیم و برنامهٔ حضور</button>}
     {list?.manager&&showMaterials&&<>
      <button className="btn" type="button" onClick={()=>openCatalogs()}>کاتالوگ‌های عمومی</button>
      <button className="btn" type="button" onClick={()=>begin('public')}>ویرایش کاتالوگ‌ها و اطلاعات تماس</button>
     </>}
     {list?.manager&&showMaterials&&publicPath&&<a className="btn" href={publicPath} target="_blank" rel="noopener noreferrer">صفحهٔ بازدیدکننده</a>}
    </div>
    {list?.manager&&showMaterials&&<div className="exhibition-print-tools">
     <h2>پیش‌نمایش و چاپ برای غرفه</h2>
     {previewActions}
    </div>}
   </section>
   {showVisits&&(list?.manager
    ?<ExhibitionLeadReport key={active.id} event={active} account={list.workAccount||''} embedded/>
    :<ExhibitionVisits key={active.id} managed={active} account={list?.workAccount} onExit={()=>select(undefined)}/>)}
  </>:<>
   {!list&&!error&&<p role="status">در حال دریافت رویدادها…</p>}
   {list?.events.map(event=><article className="flow-card exhibition-event-summary" key={event.id}>
    <strong>{event.name}</strong>{event.brief&&<p>{event.brief}</p>}<p>{formatDate(event.start)} تا {formatDate(event.end)}</p>
    <button type="button" className="btn" onClick={()=>select(event)}>{attendanceOnly?'حضور امروز':booth?'خانهٔ غرفه‌دار':entry==='visits'?'باز کردن بازدیدها':entry==='materials'?'باز کردن کاتالوگ و کارت':'باز کردن رویداد'}</button>
   </article>)}
   {list&&!list.events.length&&<p>هنوز رویدادی برای شما تعریف نشده است.</p>}
  </>}
  {list?.manager&&preview?.kind==='card'&&<ExhibitionPrint path={printPath} editing={!!edit} contact={previewSettings?.contact||defaultExhibitionContact} onClose={()=>setPreview(undefined)}/>}
  {list?.manager&&preview?.kind==='catalogs'&&<Dialog open onOpenChange={open=>{if(!open)setPreview(undefined)}}>
   <DialogContent dir="rtl" className="exhibition-catalog-preview" style={{width:'min(94vw,740px)',maxWidth:'none',maxHeight:'90vh',overflowY:'auto'}}>
    <DialogTitle style={{paddingInlineStart:24}}>پیش‌نمایش کاتالوگ‌های رویداد</DialogTitle>
    <DialogDescription>{previewCatalogs.length?'صفحه‌ها را ورق بزنید یا فایل PDF را ذخیره کنید.':'هنوز کاتالوگی برای این رویداد اضافه نشده است.'}</DialogDescription>
    <ExhibitionCatalogs catalogs={previewCatalogs} asset={'/api/events/catalogs?event='+encodeURIComponent(active?.id||'')} initialCatalogId={preview.catalogId}/>
    <div className="tools"><button className="btn" type="button" onClick={()=>setPreview(undefined)}>بستن</button></div>
   </DialogContent>
  </Dialog>}
  {!entry&&list?.workAccount&&<DailyWorkNotice/>}
 </Container>;
}
