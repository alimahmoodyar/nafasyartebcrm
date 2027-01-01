'use client';
import {ManagementReport} from './sales-insights';
import {WarehouseHelpers} from './warehouse-helpers';
import {PersonnelAdminPanel} from './personnel-admin-panel';
import {AssetsPanel} from './assets-panel';
import {IncomingQcScanner} from './incoming-qc-scanner';
import {warehouseTarget} from '@/lib/warehouse-workspace';
import {HomeSalesDashboard} from './home-sales-dashboard';
import {SalesManagerHome} from './sales-manager-home';
import {salesManager} from '@/lib/sales-access';
import {salesManagerProfileId} from '@/lib/sales-manager-navigation';
import {ServiceExpertDashboard} from './service-expert-dashboard';
import {DriverDashboard} from './driver-dashboard';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,Boxes,CalendarClock,CarFront,ChartLine,ChevronLeft,ClipboardList,DollarSign,FileCheck,Landmark,Search,Sheet,UserRound,Wallet} from 'lucide-react';
import {batchScanCode} from '@/lib/batch-qr';
import type {CartableRow} from '@/lib/cartable-view';
import {DomesticSupplyHome} from './domestic-supply-home';
import {ForeignCommerceHome} from './foreign-commerce-home';
import {LineManagerHome,LineWarehouseHome,OperationalRoleHome} from './line-manager-home';
import {HospitalSpecialistHome} from './hospital-specialist-home';
import {hospitalTaskTarget,isHospitalServiceProfile} from '@/lib/hospital-role-home';
import './technical-role.css';
import {BoardTools} from './board-job';
import {salesBankTestTarget,treasurerTools,treasuryTestTarget,type RoleProfile,type ProfileWork} from '@/lib/role-profiles';
import {formatDate} from '@/lib/persian-date';

const roleSearchText=(s:string)=>s.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d\s]/g,'').toLocaleLowerCase();
const treasuryToolIcons={obligations:CalendarClock,bank:Sheet,usd:DollarSign,requests:ArrowLeftRight,accounts:Landmark,checks:FileCheck,expenses:Wallet,forecast:ChartLine};
type Snapshot={activeProfile?:string;profile:RoleProfile;work:ProfileWork[];workHasMore?:boolean;unverified:string[];personalPreview:boolean;buyerId?:string;buyerChoices?:{id:string;name:string}[];sample?:boolean};
async function readProfileResponse(response:Response){
 try{
  const data:unknown=await response.json();
  if(data && typeof data==='object' && !Array.isArray(data))return data;
 }catch{}
 throw new Error('پاسخ کامل پروفایل از سرور دریافت نشد. صفحه را تازه کنید. (کد '+response.status+')');
}
function BatchLookup(){
 const [open,setOpen]=useState(false),[value,setValue]=useState(''),[error,setError]=useState('');
 const input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{if(open)input.current?.focus()},[open]);
 const code=batchScanCode(value);
 const valid=/^\d{2,12}-\d{8}-\d{3,16}$/.test(code);
 function lookup(){
  if(!valid){
   setError('شمارهٔ کامل بچ را وارد کنید یا لیبل بچ را دوباره اسکن کنید.');
   return;
  }
  window.location.assign('/b/'+encodeURIComponent(code));
 }
 return <div>
  <button type="button" className="btn" aria-expanded={open} onClick={()=>setOpen(!open)}><Search size={18}/>اسکن یا جست‌وجوی بچ</button>
  {open&&<form onSubmit={event=>{event.preventDefault();lookup()}}>
   <label className="field">شمارهٔ کامل بچ
    <textarea ref={input} dir="ltr" rows={2} maxLength={3000} value={value}
     onChange={event=>{setValue(event.target.value);setError('')}}
     onKeyDown={event=>{if(valid&&event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();lookup()}}}/>
   </label>
   {error&&<p role="alert">{error}</p>}
   <button type="submit" className="btn">مشاهدهٔ شناسنامهٔ بچ</button>
  </form>}
 </div>;
}
export async function postRolePreview(profileId:string,buyerId='',operate=false,selection?:string){
 const r=await fetch('/api/role-profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),mode:profileId?'select_profile':'exit_profile',profileId:profileId||undefined,buyerId,confirmed:true,...(operate?{operate:true}:{}),...(selection?{selection}:{})})});const d=await readProfileResponse(r) as any;if(!r.ok)throw Error(d.error);
}
export function RoleTestingPanel({user,assigned,changePreview,targetId='',onNavigate,onProfile,onAccessChanged,representativeDashboard,serviceRepresentativeDashboard,officeServiceDashboard,centralWarehouseTools}:{user:import('@/lib/permissions').Session;assigned?:{centralQueue?:boolean;profile:RoleProfile;count:number;taskTitles?:string[];tasks?:CartableRow[];loading?:boolean;error?:string;limited?:boolean;exit:()=>void};targetId?:string;changePreview?:(id:string,buyerId:string)=>Promise<void>;onNavigate:(section:string,target?:string)=>void;onProfile:(profile:{id:string;title:string}|null)=>void;onAccessChanged?:()=>Promise<void>;representativeDashboard?:React.ReactNode;serviceRepresentativeDashboard?:React.ReactNode;centralWarehouseTools?:React.ReactNode;officeServiceDashboard?:React.ReactNode}){
 const [operate,setOperate]=useState(false);
 const [warehouseRoles,setWarehouseRoles]=useState<{id:string;title:string;profileId:string;untyped?:boolean}[]>([]);
 const [centralWarehouseId,setCentralWarehouseId]=useState('');
 const [profiles,setProfiles]=useState<RoleProfile[]>([]),[previewSnapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const snapshot:Snapshot|null=assigned?{profile:assigned.profile,work:[],unverified:[],personalPreview:false}:previewSnapshot;
 const [query,setQuery]=useState('');
 const [choosing,setChoosing]=useState<RoleProfile|null>(null),[choices,setChoices]=useState<{id:string;name:string}[]>([]),[buyer,setBuyer]=useState('');
 const selection=useRef(false);const id=targetId;
 useEffect(()=>{if(assigned)return;let live=true;setLoading(true);setError('');setSnapshot(null);
  fetch('/api/role-profiles'+(id?'?profile='+encodeURIComponent(id):''),{cache:'no-store'}).then(async r=>{
   const d=await readProfileResponse(r) as Snapshot&{profiles?:RoleProfile[];warehouseRoles?:{id:string;title:string;profileId:string;untyped?:boolean}[];centralWarehouseId?:string;error?:string};
   if(!r.ok)throw Error(d.error||'دریافت پروفایل انجام نشد.');
   if(!live)return;
   if(!id){
    // The layout back button can open the catalog without using the profile's exit button.
    if(d.activeProfile&&!await select(null))return;
    if(live){setProfiles((d.profiles||[]).map(p=>p.id==='central-store'&&d.centralWarehouseId?{...p,title:'مسئول انبار مرکزی'}:p));setWarehouseRoles(d.warehouseRoles||[]);setCentralWarehouseId(d.centralWarehouseId||'');}
    return;
   }
   if(d.activeProfile!==id){
    // A stale history entry must never reactivate a preview.
    setError('این پیش‌نمایش دیگر فعال نیست. نقش را دوباره از فهرست انتخاب کنید.');
    return;
   }
   setSnapshot(d);onProfile({id:d.profile.id,title:d.profile.title});
  }).catch(e=>{if(live)setError(e instanceof Error?e.message:'دریافت انجام نشد.')}).finally(()=>{if(live)setLoading(false)});return()=>{live=false};
 },[id,user.profileReview?.warehouseId]);
 async function select(p:RoleProfile|null,buyerId=''){if(assigned){assigned.exit();return true;}if(selection.current)return false;selection.current=true;setLoading(true);setError('');try{
   if(operate&&p){
    await postRolePreview(p.id,buyerId,true);
    window.location.replace('/');
    return true;
   }
   if(changePreview){
   await changePreview(p?.id||'',buyerId);
   setChoosing(null);setBuyer('');
  }else{
   await postRolePreview(p?.id||'',buyerId);setChoosing(null);setBuyer('');onProfile(p?{id:p.id,title:p.title}:null);onNavigate('role-testing',p?.id||'');await onAccessChanged?.();}if(p&&id===p.id){const fresh=await fetch('/api/role-profiles?profile='+encodeURIComponent(id),{cache:'no-store'});const next=await readProfileResponse(fresh) as Snapshot&{error?:string};if(!fresh.ok)throw Error(next.error);setSnapshot(next);}return true;}catch(e){setError((e as Error).message);return false;}finally{selection.current=false;setLoading(false)}}async function open(p:RoleProfile,chooseScope=false){
  if(operate&&(p.missionScope||p.serviceScope||p.buyerScope==='required'))chooseScope=true;
  if(!chooseScope){void select(p,p.id==='central-store'?centralWarehouseId:'');return;}
  setChoosing(p);setChoices([]);setBuyer('');setError('');setLoading(true);
  try{const r=await fetch('/api/role-profiles?profile='+encodeURIComponent(p.id)+(operate?'&scopes=1':''),{cache:'no-store'}),d=await readProfileResponse(r) as Snapshot&{error?:string};if(!r.ok)throw Error(d.error);setChoices(d.buyerChoices||[]);}
  catch(error){setError((error as Error).message);}finally{setLoading(false);}
 }
 const searchWords=query.trim().split(/\s+/).map(roleSearchText).filter(Boolean),visibleProfiles=profiles.filter(p=>p.id!=='line-store'&&(p.id!=='central-store'||!!centralWarehouseId)),filteredProfiles=visibleProfiles.filter(p=>{const text=roleSearchText(p.title+' '+p.group);return searchWords.every(word=>text.includes(word));});
 const filteredWarehouseRoles=warehouseRoles.filter(w=>searchWords.every(word=>roleSearchText(w.title).includes(word)));
 const salesScope=snapshot?.profile.id==='home-sales'||snapshot?.profile.id==='sales-representative';
 const scopedBuyer=snapshot?.buyerChoices?.find(choice=>choice.id===snapshot.buyerId)?.name;
 if(snapshot&&['home-service-customer-support','home-service-technician'].includes(snapshot.profile.id)&&officeServiceDashboard&&!choosing)return <>{officeServiceDashboard}</>;
 if(snapshot?.profile.id==='home-sales'&&!choosing){
  const work=assigned?(assigned.tasks||[]).map(row=>({
   id:row.id,title:row.title,context:row.context,
   ...(row.kind==='position'?{section:row.source.section||'tasks',target:row.source.target}:
    row.source.data?.sourceSection&&row.source.data.sourceId?{section:row.source.data.sourceSection,target:row.source.data.sourceId}:{section:'tasks',target:row.id})
  })):snapshot.work;
  return <HomeSalesDashboard key={user.userId+':'+(snapshot.buyerId||'')} profile={snapshot.profile}
   headerActions={!assigned&&<button type="button" className="btn" onClick={()=>void open(snapshot.profile,true)}>{scopedBuyer||'انتخاب پرونده برای آزمون'}</button>}
   onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'}
   limited={assigned?.limited||snapshot.workHasMore} work={work} count={assigned?.count??work.length}
   error={assigned?.error||error} loading={assigned?.loading??loading} onNavigate={onNavigate}/>;
 }
 if(snapshot?.profile.id===salesManagerProfileId&&!choosing&&salesManager(user)){
  const work=assigned?(assigned.tasks||[]).map(row=>({
   id:row.id,title:row.title,context:row.context,
   ...(row.kind==='position'?{section:row.source.section,target:row.source.target}:
    row.source.template_id?.startsWith('sales:rep-enrollment:')?{section:'sales',target:row.source.data.sourceId}:{section:'tasks',target:row.id}),
   review:row.review,
  })):snapshot.work.filter(row=>row.state!=='awaiting_other_reviewer');
  return <SalesManagerHome onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'} user={user} profile={snapshot.profile} work={work} count={assigned?.count??work.length}
   loading={assigned?.loading??loading} error={assigned?.error||error} limited={assigned?.limited||snapshot.workHasMore} onNavigate={onNavigate}/>;
 }
 if(snapshot?.profile.id==='home-service'&&!choosing)return <ServiceExpertDashboard headerScan phoneActivation={snapshot.profile.links.some(link=>link.section==='phone-activation')} taskCount={assigned?.count??snapshot.work.length} user={user} onNavigate={onNavigate}/>;
 if(id==='home-service'&&!snapshot&&!error&&!choosing)return <section className="panel inside" role="status">در حال دریافت پنل کارشناس…</section>;
 if(snapshot?.profile.id==='personnel-hr'&&!choosing)return <PersonnelAdminPanel onNavigate={onNavigate} onOpenAttendance={()=>onNavigate('personnel','management:attendance')}/>;
 if(snapshot?.profile.id==='custodian'&&!choosing)return <AssetsPanel onNavigate={onNavigate} onExit={()=>void select(null)}/>;
 if(id==='custodian'&&!snapshot&&!error&&!choosing)return <section className="panel inside" role="status">در حال دریافت پنل اموال‌دار…</section>;
 if(snapshot?.profile.id==='driver'&&!choosing)return <DriverDashboard accountKey={snapshot.profile.id} onNavigate={onNavigate}/>;
 if(id==='driver'&&!snapshot&&!error&&!choosing)return <section className="panel inside" role="status">در حال دریافت پنل راننده…</section>;
 if(snapshot?.profile.id==='foreign'&&!choosing)return <ForeignCommerceHome profile={snapshot.profile} count={assigned?.count??snapshot.work.length} limited={assigned?.limited||snapshot.workHasMore} onNavigate={onNavigate}/>;
 if(snapshot?.profile.id==='booth-manager'&&!choosing)return <OperationalRoleHome profile={snapshot.profile} work={[]} loading={assigned?.loading??loading} onNavigate={onNavigate} onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'}>
  <section aria-label="رویدادهای مسئول غرفه">
   <h2>رویدادهای من</h2>
   <p>کدهای ورود و خروج و سرنخ‌های غرفه از رویدادی باز می‌شوند که مدیر فروش شما را مسئول آن تعیین کرده است.</p>
   {assigned&&<a className="btn primary" href="/events?booth=1&view=manager">باز کردن رویدادهای من</a>}
  </section>
 </OperationalRoleHome>;
 if(id==='board-operator'&&snapshot?.profile.id===id&&!choosing)return <section className="panel" dir="rtl">
  {!assigned&&<button type="button" className="btn" onClick={()=>void select(null)}>همه نقش‌ها</button>}
  <BoardTools role={id} preview={!assigned}/>
 </section>;
 if(!assigned&&id==='central-store-helper'&&snapshot?.profile.id===id&&!choosing)return <section dir="rtl">
  <button type="button" className="btn" onClick={()=>void select(null)}>همه نقش‌ها</button>
  <p className="notice">اسکن و صف بچ آغازین انبار مرکزی فقط برای مشاهده‌اند. کارهای شخصی و ثبت عملیات در حساب کمک‌انباردار در دسترس‌اند.</p>
  <WarehouseHelpers central preview/>
 </section>;
 const hospitalProfile=isHospitalServiceProfile(id);
 if((hospitalProfile||['domestic','line-manager','central-store','line-store','office-manager','treasurer'].includes(id))&&snapshot?.profile.id===id&&!choosing){
  const treasuryProfile=id==='treasurer';
  const work=assigned?(assigned.tasks||[]).map(row=>{
   const task=row.source.data;
   const treasuryTask=treasuryProfile&&(task?.treasuryWorkflow||task?.guaranteeWorkflow)&&task.sourceSection&&task.sourceId;
   const hospitalTask=hospitalProfile&&task?.hospitalWorkflow;
   return {id:row.id,title:row.title,context:row.context,
    reference:treasuryProfile&&row.due?formatDate(row.due.slice(0,10)):row.subtitle,
    section:row.kind==='position'?row.source.section:hospitalTask?'hospital':treasuryTask?task.sourceSection:'tasks',
    target:row.kind==='position'?row.source.target:hospitalTask?hospitalTaskTarget(row.source):treasuryTask?task.sourceId:row.id};
  }):snapshot.work.filter(row=>row.state!=='awaiting_other_reviewer').map(row=>({...row,reference:treasuryProfile&&row.due?formatDate(row.due.slice(0,10)):row.sourceId}));
  const selectedWarehouseTitle=!assigned&&['central-store','line-store'].includes(id)&&user.profileReview?.warehouseId?user.profileReview.title:null;
  const home={profile:selectedWarehouseTitle?{...snapshot.profile,title:selectedWarehouseTitle}:snapshot.profile,work,loading:assigned?!!assigned.loading:loading,error:assigned?assigned.error:error,
   limited:assigned?.limited||snapshot.workHasMore,onExit:assigned?.exit,onNavigate};
  if(id==='domestic')return <DomesticSupplyHome {...home}/>;
  if(treasuryProfile){
   const links=home.profile.links;
   const tools=treasurerTools.filter(tool=>links.some(link=>link.section===tool.section&&(link.target||'')===tool.target));
   const tests=assigned?[]:links.filter(link=>link.target===treasuryTestTarget||link.target===salesBankTestTarget);
   return <OperationalRoleHome {...home} queueTitle="کارهای فرایندی باز" onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'}>
    <section aria-label="ابزارهای خزانه‌دار">
     <h2>ابزارهای نقش</h2>
     <div className="line-manager-grid treasurer-tool-grid">
      <button type="button" className="line-manager-tile" onClick={()=>onNavigate('tasks')}><span className="line-manager-icon"><ClipboardList size={20} aria-hidden="true"/></span><strong>کارتابل</strong><small>اقدام‌های امروز و کارهای منتظر تأیید</small></button>
      {tools.map(tool=>{
       const Icon=treasuryToolIcons[tool.key];
       return <button type="button" className="line-manager-tile" key={tool.key} onClick={()=>onNavigate(tool.section,tool.target)}>
        <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span><strong>{tool.title}</strong><small>{tool.description}</small>
       </button>;
      })}
     </div>
     {!!tests.length&&<details><summary>ابزارهای آزمایشی</summary>{tests.map(link=><button type="button" className="btn" key={link.target} onClick={()=>onNavigate(link.section,link.target)}>{link.title}</button>)}</details>}
    </section>
   </OperationalRoleHome>;
  }
  if(hospitalProfile)return <HospitalSpecialistHome {...home} onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'}/>;
  if(id==='office-manager')return <OperationalRoleHome {...home} onExit={assigned?.exit||(()=>void select(null))} exitLabel={assigned?undefined:'بازگشت به نقش‌ها'}>
   <section aria-label="ابزارهای نقش">
    <h2>ابزارهای نقش</h2>
    <div className="line-warehouse-tools">
     {home.profile.links.map(link=><button type="button" className="line-manager-tile line-warehouse-tile" key={link.section+':'+link.target} onClick={()=>onNavigate(link.section,link.target)}>
      <span className="line-manager-icon"><CarFront size={20} aria-hidden="true"/></span>
      <span className="line-warehouse-tile-copy"><strong>{link.title}</strong><small>خودروهای شرکت، مأموریت‌ها و سوابق سرویس</small></span>
      <ChevronLeft className="line-warehouse-arrow" size={17} aria-hidden="true"/>
     </button>)}
    </div>
   </section>
  </OperationalRoleHome>;
  if(id==='line-store')return <LineWarehouseHome {...home}/>;
  return id==='line-manager'?<LineManagerHome {...home} boardTools={<BoardTools role={id} preview={!assigned}/>}/>:<OperationalRoleHome {...home} groupLabel="انبار" showQueue={!assigned?.centralQueue}>
   {centralWarehouseTools||<p>ابزارهای انبار برای دسترسی فعلی در دسترس نیستند.</p>}
  </OperationalRoleHome>;
 }
 const technical=snapshot?.profile.id==='technical';
 const cartableButton=snapshot&&!snapshot.profile.pendingWorkflow&&<button className={'panel inside'+(technical?' technical-cartable':'')} disabled={loading} style={{cursor:"pointer",textAlign:"right",width:"100%"}} onClick={()=>onNavigate("tasks")}><ClipboardList size={28}/><h3>کارتابل ({(assigned?.count??snapshot.work.length).toLocaleString("fa-IR")})</h3><p>{snapshot.sample?'کارهای فرایندی این جایگاه':'پیام‌های مستقیم و کارهای فرایندی این جایگاه'}</p></button>;
 return <section className={'panel'+(technical?' technical-role-home':'')} dir="rtl"><div className="panelhead"><div><h2>{snapshot?'پروفایل نقش '+snapshot.profile.title:'پروفایل نقش‌ها'}</h2>{!assigned&&<p className="subtle">جایگاه مستقل از شخص؛ بررسی مرحله‌به‌مرحله فرایندهای فروش، انبار و تولید</p>}</div>{id&&<button className="btn" onClick={()=>void select(null)}>همه نقش‌ها</button>}</div>
 {!assigned&&!id&&<div className="notice" style={{background:operate?'#fff5df':undefined,display:'grid',gap:10}}>
  <div className="tools" role="group" aria-label="حالت ورود به نقش">
   <button type="button" className={'btn'+(!operate?' primary':'')} aria-pressed={!operate} disabled={loading} onClick={()=>{setOperate(false);setChoosing(null);setError('')}}>پیش‌نمایش</button>
   <button type="button" className={'btn'+(operate?' primary':'')} aria-pressed={operate} disabled={loading} onClick={()=>{setOperate(true);setChoosing(null);setError('')}}>عملیات واقعی مدیر</button>
  </div>
  <span role="status">{operate?'با انتخاب نقش به داده‌های واقعی وارد می‌شوید. عملیات به نام '+user.name+'، مدیر سامانه، همراه با نقش انتخابی ثبت می‌شود.':'برای دیدن چیدمان نقش‌ها پیش‌نمایش را انتخاب کنید. برای کار روی اطلاعات واقعی، «عملیات واقعی مدیر» را بزنید.'}</span>
 </div>}
 {!assigned&&!!id&&<p className="notice">انتخاب پروفایل، مجوزهای سمت سرور و فرم‌ها را به همین جایگاه محدود می‌کند؛ هویت ثبت‌کننده همچنان مدیر است و حساب شخصی ساخته نمی‌شود. آزمون انتساب به فرد و مسئولیت‌های شخصی جداگانه انجام می‌شود.</p>}
 {error&&<p className="notice error" role="alert">{error}<button className="btn" onClick={()=>id?onNavigate('role-testing'):void select(null)}>بازگشت به نقش‌ها</button></p>}{loading&&<p role="status">دریافت پروفایل…</p>}
 {choosing&&!loading&&<section className="inside"><h3>{choosing.title}</h3><p>{operate?'محدودهٔ واقعی عملیات مدیر را انتخاب کنید.':'این انتخاب فقط محدودهٔ پروندهٔ آزمایشی را تعیین می‌کند و کسی را به نقش منتسب نمی‌کند.'}</p><label className="field">{choosing.missionScope?'مأموریت حمل':choosing.serviceScope?'نمایندگی خدمات خانگی':'پرونده خریدار'}<select value={buyer} onChange={e=>setBuyer(e.target.value)}><option value="">{choosing.missionScope?'مأموریت را انتخاب کنید':choosing.serviceScope?'نمایندگی را انتخاب کنید':'ورود بدون انتخاب پرونده'}</option>{choices.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label><div className="tools"><button className="btn primary" disabled={(operate||!!choosing.missionScope||!!choosing.serviceScope&&choosing.buyerScope==='required')&&!buyer} onClick={()=>void select(choosing,buyer)}>{choosing.missionScope?'نمایش مأموریت':'ورود به پروفایل'}</button><button className="btn" onClick={()=>{setChoosing(null);if(id&&!snapshot)onNavigate('role-testing');}}>بازگشت</button></div></section>}
 {!id&&!choosing&&!loading&&<><div className="tools" role="search" aria-label="جست‌وجوی نقش‌های آزمایشی"><label className="field"><span><Search size={16} style={{display:'inline',marginLeft:6}}/>جست‌وجوی نقش</span><input type="search" value={query} placeholder="نام نقش یا گروه؛ مثلاً خدمات خانگی، مالی، انبار…" onChange={e=>setQuery(e.target.value)}/></label>{query&&<button type="button" className="btn" onClick={()=>setQuery('')}>پاک‌کردن جست‌وجو</button>}<p className="subtle" role="status" aria-live="polite">{(filteredProfiles.length+filteredWarehouseRoles.length).toLocaleString('fa-IR')} نقش از {(visibleProfiles.length+warehouseRoles.length).toLocaleString('fa-IR')} نقش</p></div>{!filteredProfiles.length&&!filteredWarehouseRoles.length&&<p className="notice">نقشی با این نام یا گروه پیدا نشد؛ عبارت دیگری جست‌وجو کنید.</p>}<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:16}}>{filteredWarehouseRoles.map(w=><button key={w.id} className="panel inside" onClick={()=>{const template=profiles.find(p=>p.id===w.profileId);if(template)void select({...template,title:w.title},w.id);}}><UserRound size={26}/><h3>پروفایل نقش {w.title}</h3><p className="subtle">{w.untyped?'نوع انبار تعیین نشده':'انبار · کارتابل و عملیات'}</p><span>{operate?'ورود به عملیات واقعی':'باز کردن پروفایل'}</span></button>)}{filteredProfiles.map(p=><button key={p.id} disabled={loading||operate&&!p.operational} className="panel inside" style={{textAlign:'right',cursor:'pointer'}} onClick={()=>open(p)}><UserRound size={26}/><h3>پروفایل نقش {p.title}</h3><p className="subtle">{p.group} · {p.pendingWorkflow?'در انتظار تعریف فرایند':p.operational?'کارتابل و عملیات':'پروفایل شخصی'}</p><span>{operate?p.operational?'ورود به عملیات واقعی':'عملیات تعریف نشده':'باز کردن پروفایل'}</span></button>)}</div></>}
 {snapshot&&!choosing&&<>
  {!assigned&&salesScope&&<div className="tools">{scopedBuyer&&<span>پروندهٔ آزمون: {scopedBuyer}</span>}<button type="button" className="btn" disabled={loading} onClick={()=>void open(snapshot.profile,true)}>{scopedBuyer?'تغییر پروندهٔ آزمون':'انتخاب پرونده برای آزمون'}</button></div>}
  {snapshot.workHasMore&&<p className="notice">۱۰۰ کار نخست نمایش داده می‌شود؛ پس از انجام کارها و تازه‌سازی، موارد بعدی در دسترس‌اند. همه اموال از پنل اموال قابل بررسی‌اند.</p>}{snapshot.sample&&<p className="subtle">داده‌های نمونهٔ نقش نماینده فروش</p>}
  {snapshot.profile.id==='home-service-representative'&&serviceRepresentativeDashboard?<>{serviceRepresentativeDashboard}</>:snapshot.profile.id==='sales-representative'&&representativeDashboard?<>
   {representativeDashboard}
  </>:<>
  {!assigned&&snapshot.profile.id==='home-service-representative'&&<p className="notice">آزمون مستقل نقش؛ بدون انتساب به شخص. فرم‌ها و گردش‌ها با نقش‌های خدمات، مدیرعامل و مالی روی داده‌های آزمایشی مشترک اجرا می‌شوند.</p>}
  {!assigned&&!salesScope&&snapshot.profile.id!=='home-service-representative'&&(snapshot.profile.buyerScope==='optional'||snapshot.profile.missionScope)&&<div className="tools"><p>{scopedBuyer||(snapshot.profile.missionScope?'کارتابل راننده':'پیش‌نمایش بدون پرونده خریدار')}</p><button className="btn" onClick={()=>void open(snapshot.profile,true)}>{snapshot.profile.missionScope?'انتخاب مأموریت برای بررسی':snapshot.buyerId?'تغییر پرونده خریدار':'انتخاب پرونده خریدار'}</button></div>}
  {!technical&&cartableButton}
  {assigned&&(snapshot.profile.id==='ceo'||snapshot.profile.id==='finance-director')&&<ManagementReport key={snapshot.profile.id} view={snapshot.profile.id}/>}
  {(technical||id==='quality')&&<BoardTools role={id} preview={!assigned}/>}
  {snapshot.profile.pendingWorkflow?<p className="notice">پروفایل این نقش ایجاد شده است. پس از تعریف فرایندها، فرم‌ها، کارتابل و دسترسی‌های مربوط به همین نقش اضافه می‌شوند.</p>:!snapshot.profile.operational?<div className="inside"><h3>پروفایل شخصی</h3><p>کارکرد، فیش حقوقی، مرخصی، مساعده، شرح وظایف و اموال امانی در این پروفایل قرار می‌گیرند. نمایش اطلاعات شخصی پس از اتصال فرد انجام می‌شود؛ برای این جایگاه فعلاً کارتابل عملیاتی تعریف نشده است.</p></div>:<>
  {centralWarehouseTools||<><h3><Boxes size={20} style={{display:'inline',marginLeft:8}}/>شروع کار و گزارش‌ها</h3><div className={technical?'technical-tool-grid':undefined} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>{snapshot.profile.links.map((a,i)=><button className="btn" key={i} disabled={loading} onClick={()=>onNavigate(a.section,a.target||(snapshot.profile.missionScope&&a.section==='transport'?snapshot.buyerId:undefined))}>{a.title}<ArrowLeftRight size={16}/></button>)}</div></>}{technical&&cartableButton}
  </>}
  </>}
  {!assigned&&(snapshot.profile.gaps.length>0||snapshot.unverified.length>0)&&<details style={{marginTop:24}}><summary>بخش‌های نیازمند تکمیل و آزمون</summary>{[...snapshot.profile.gaps,...snapshot.unverified].map((gap,i)=><p className="notice" key={i}>{gap}</p>)}</details>}
 </>}
 </section>;
}
