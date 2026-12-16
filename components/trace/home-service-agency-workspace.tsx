'use client';

import {ServiceCustody} from './service-custody';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,Plus,Search,ContactRound,Files,GraduationCap,PackageOpen,Boxes,PackageCheck,Wrench,Wallet,ChartNoAxesCombined,PhoneCall,History} from 'lucide-react';
import type {Session} from '@/lib/permissions';
import {agencyStatuses} from '@/lib/home-service-agency-access';
import {formatDate,localDay} from '@/lib/persian-date';
import {serviceProvinces,type Coverage} from '@/lib/service-coverage';
import {RepresentativePartyFields} from './representative-party-fields';
import {ProvinceCityFields} from './province-city-fields';
import {ServiceFields} from './service-fields';
import {AfterSalesPanel} from './after-sales-panel';
import {ServicePartsPanel} from './service-parts-panel';
import {ServiceContractsPanel} from './service-contracts-panel';
import {ServiceCommercialPanel} from './service-commercial-panel';
import {RepresentativeIdentityPanel} from './representative-identity-panel';
import {ServiceReturnParcelsPanel} from './service-return-parcels-panel';
import './home-service-agency.css';

import {HomePartsDesk} from './home-parts-desk';
import {ActivationHistoryPanel} from './activation-history-panel';
import {canOpenPhoneActivation} from '@/lib/phone-activation-policy';
import {SolarDate} from './solar-date';

const endpoint='/api/after-sales/agencies';
const tabs={profile:'شناسنامه',contract:'قرارداد',training:'آموزش و ارزیابی',parts:'سفارش قطعه و داغی',account:'حساب و اعتبار',repairs:'تعمیرات و عملکرد'};
const expertTabs=[
 ['profile','اطلاعات هویتی',ContactRound],['contract','قرارداد و مدارک',Files],['training','آموزش و ارزیابی',GraduationCap],
 ['parts','سفارش قطعه',PackageOpen],['stock','موجودی نماینده',Boxes],['claims','داغی قطعات',PackageCheck],
 ['repairs','تعمیرات',Wrench],['account','حساب و اعتبار',Wallet],['reports','عملکرد',ChartNoAxesCombined],['followup','ارتباط و پیگیری',PhoneCall]
] as const;
type AgencyTab=typeof expertTabs[number][0]|'history';
const recentTabs={as_order:'parts',as_case:'repairs',as_return_parcel:'claims',as_service_contract:'contract'} as const;
type Overview={orders:number;repairs:number;cartons:number;debt:string;credit:string|null;recent?:{type:keyof typeof recentTabs;id:string;at:string;state:string}[]};
const money=(value:string|null)=>value===null?'تعیین نشده':BigInt(value).toLocaleString('fa-IR')+' ریال';
function AgencyOverview({id,select}:{id:string;select:(tab:AgencyTab)=>void}){
 const [info,setInfo]=useState<Overview|null>(null),[failed,setFailed]=useState(false),[reload,setReload]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setFailed(false);
  void readAgency<Overview>({id,desk:'overview'},undefined,controller.signal)
   .then(r=>{
    if(!/^\d+$/.test(r.debt)||!(r.credit===null||/^\d+$/.test(r.credit))||![r.orders,r.repairs,r.cartons].every(Number.isSafeInteger))throw Error('خلاصه ناقص است.');
    if(!controller.signal.aborted)setInfo(r);
   })
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[id,reload]);
 if(failed)return <button className="btn" onClick={()=>setReload(n=>n+1)}>خلاصهٔ پرونده دریافت نشد · تلاش دوباره</button>;
 if(!info)return <p role="status">در حال دریافت خلاصهٔ پرونده…</p>;
 const stats:[AgencyTab,string,string][]=[['account','مانده بدهی',money(info.debt)],['account','اعتبار آزاد',money(info.credit)],['parts','سفارش منتظر بررسی',info.orders.toLocaleString('fa-IR')],['claims','کارتن داغی باز',info.cartons.toLocaleString('fa-IR')],['repairs','تعمیر باز',info.repairs.toLocaleString('fa-IR')]];
 return <><div className="expert-stats">{stats.map(([tab,title,value])=><button type="button" key={title} onClick={()=>select(tab)}><small>{title}</small><strong>{value}</strong></button>)}</div>
  {!!info.recent?.length&&<details className="panel"><summary>سوابق اخیر نمایندگی</summary>
   {info.recent.map(event=><button className="employee-home-row" type="button" key={event.id} onClick={()=>select(recentTabs[event.type])}>
    <span>{expertTabs.find(([key])=>key===recentTabs[event.type])?.[1]}{event.type==='as_order'&&event.state==='requested'?' · در انتظار بررسی':''}</span>
    <span>{formatDate(event.at.slice(0,10))}</span>
   </button>)}
  </details>}</>;
}
type Log={by:string;name:string;at:string;mode:string;state:string;reason?:string};
type Qualification={id:string;title:string;productId:string;day:string;status:string;notes:string;name:string};
type Agency={salesAgentId?:string;followups?:{id:string;name:string;at:string;day:string;notes:string}[];hasSalesDossier?:boolean;partyType?:string;partyNumber?:string;id:string;revision:number;code:string;name:string;mobile:string;nationalId:string;contactName:string;province:string;city:string;address:string;coverage:Coverage[];status:string;active:boolean;loginStatus:'missing'|'ready'|'needs_review';canEnroll:boolean;terminated:boolean;reason:string;history:Log[];training:Qualification[];evaluations:Qualification[]};
type Directory={rights:{manager:boolean};agencies:Pick<Agency,'id'|'code'|'name'|'mobile'|'province'|'city'|'status'>[];page:number;pages:number};
type Props={user:Session;initialSearch?:string;expertDesk?:boolean;target?:string;onBack:()=>void;onNavigate:(section:string,target?:string)=>void};

export async function readAgency<T>(params:Record<string,string>,body?:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
 const response=await fetch(endpoint+'?'+new URLSearchParams(params),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store',signal});
 const result=(await response.json()) as T&{error?:string};
 if(!response.ok)throw Error(result.error||'عملیات نمایندگی انجام نشد.');
 return result as T;
}

export function HomeServiceAgencyWorkspace({user,expertDesk=false,target='',initialSearch='',onBack,onNavigate}:Props){
 const separateOrders=expertDesk||user.profileReview?.id==='home-service'||(!user.isAdmin&&!user.profileReview&&!!user.permissions.serviceRoles?.includes('coordinator'));
 const [showCustody,setShowCustody]=useState(false);
 const [agency,setAgency]=useState<Agency|null>(null),[directory,setDirectory]=useState<Directory|null>(null),[manager,setManager]=useState(false);
 const [query,setQuery]=useState(initialSearch),[search,setSearch]=useState(initialSearch),[page,setPage]=useState(1),[pendingOnly,setPendingOnly]=useState(false);
 const [selection,setSelection]=useState(target),[tab,setTab]=useState<AgencyTab>('profile'),[form,setForm]=useState(target==='new'?'profile':''),[values,setValues]=useState<Record<string,any>>({});
 const [subview,setSubview]=useState<'orders'|'dossier'>('dossier'),[carton,setCarton]=useState(''),[repairId,setRepairId]=useState('');
 const [orderId,setOrderId]=useState(''),[overviewVersion,setOverviewVersion]=useState(0);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 const [products,setProducts]=useState<{id:string;name:string;model?:string}[]>([]);
 const operation=useRef<{signature:string;id:string}|null>(null);
 useEffect(()=>{
  if(selection==='new'){start('profile',null);setLoading(false);return;}
  const abort=new AbortController();
  const request=async()=>{
   setLoading(true);setError('');
   try{
    if(selection&&selection!=='pending'){
     const [kind,key,extra]=selection.split('/');
     const params:Record<string,string>=kind==='contract'?{contract:key}:{id:kind==='id'||kind==='order'||kind==='carton'||kind==='repair'?key:selection};
     const d=await readAgency<{rights:{manager:boolean};agency:Agency}>(params,undefined,abort.signal);
     if(abort.signal.aborted)return;
     setManager(d.rights.manager);setAgency(d.agency);
     setTab(kind==='contract'||kind==='id'&&extra==='contract'?'contract':kind==='carton'?(separateOrders?'claims':'parts'):kind==='order'?'parts':kind==='repair'?'repairs':'profile');
     setOrderId(kind==='order'?decodeURIComponent(extra||''):'');
     setCarton(kind==='carton'?decodeURIComponent(extra||''):'');setRepairId(kind==='repair'?extra||'':'');
    }else{
     const d=await readAgency<Directory>({page:String(page),q:search,...(selection==='pending'||pendingOnly?{status:'pending'}:{})},undefined,abort.signal);
     if(abort.signal.aborted)return;
     setDirectory(d);setManager(d.rights.manager);setAgency(null);
    }
   }catch(e){if(!abort.signal.aborted)setError((e as Error).message);}
   finally{if(!abort.signal.aborted)setLoading(false);}
  };
  void request();
  return ()=>abort.abort();
 },[selection,page,search,pendingOnly,reload]);
 useEffect(()=>{
  if(tab!=='training'||!agency||agency.status!=='active')return;
  const abort=new AbortController();
  const q=new URLSearchParams({agent:agency.id,catalog:'products'});
  void fetch('/api/after-sales/parts?'+q,{signal:abort.signal,cache:'no-store'}).then(async r=>{
   const d=(await r.json()) as {products?:{id:string;name:string;model?:string}[];error?:string};
   if(!r.ok)throw Error(d.error);
   if(!abort.signal.aborted)setProducts(d.products||[]);
  }).catch(e=>{if(!abort.signal.aborted)setError(e.message);});
  return ()=>abort.abort();
 },[tab,agency]);

 function route(next:string){
  if(busy)return;
  setAgency(null);setOrderId('');setCarton('');setRepairId('');setError('');setMessage('');setForm('');setSubview('dossier');
  setSelection(next);setLoading(next!=='new');
 }
 function start(mode:string,current=agency){
  setError('');setMessage('');setForm(mode);operation.current=null;
  setValues(mode==='profile'?{partyType:current?.partyType||'',partyNumber:current?.partyNumber||'',name:current?.name||'',mobile:current?.mobile||'',nationalId:current?.nationalId||'',contactName:current?.contactName||'',province:current?.province||'',city:current?.city||'',address:current?.address||'',coverage:current?.coverage||[]}:mode==='return'?{notes:''}:{day:localDay(),title:'',productId:'',status:mode==='training'?'planned':'pending',notes:''});
 }
 async function save(mode:string,fields:Record<string,unknown>){
  if(busy)return;
  const payload={...fields,mode,confirmed:true,...(agency?{agentId:agency.id,revision:agency.revision}:{})},signature=JSON.stringify(payload);
  if(operation.current?.signature!==signature)operation.current={signature,id:crypto.randomUUID()};
  setBusy(true);setError('');setMessage('');
  try{
   const data=await readAgency<{agency:Agency}>({}, {...payload,id:operation.current.id});
   setAgency(data.agency);setValues({});setForm('');operation.current=null;
   setMessage(mode==='submit'&&data.agency.status==='pending'?'پرونده برای تأیید و ساخت پروفایل به کارتابل مدیر رفت.':mode==='approve'||mode==='submit'&&data.agency.loginStatus==='ready'?'دسترسی خدمات نماینده فعال شد.':mode==='return'?'پرونده برای تکمیل برگشت داده شد.':'اطلاعات ثبت شد.');
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 const isNew=selection==='new'&&!agency,active=agency?.active===true,isDirectory=!agency&&!isNew&&!loading;
 const canSubmit=!agency||agency.canEnroll&&agency.status!=='pending';
 const directApproval=manager&&(!agency||agency.status==='draft'&&agency.history[0]?.by===user.userId);
 const notice=error&&<div className="notice error" role="alert">{error}{!form&&<button type="button" className="btn" onClick={()=>setReload(n=>n+1)}>تلاش دوباره</button>}</div>;
 const showProfile=(!isNew&&agency&&tab==='profile')||isNew;
 const setField=(key:string,value:unknown)=>setValues(prior=>({...prior,[key]:value}));
 const coverage=values.coverage as Coverage[]|undefined;
 const coverageFields=[
  {key:'coverage',label:'محدودهٔ خدمت‌دهی',type:'rows',fields:[
   {key:'province',label:'استان تحت پوشش',type:'select',options:serviceProvinces.map(p=>[p,p] as [string,string])},
   {key:'allCities',label:'تمام شهرهای استان',type:'boolean'},{key:'cities',label:'شهرها (با ویرگول جدا شوند)',type:'text',optional:true}
  ]}
 ];
 function select(next:AgencyTab){
  if(busy)return;
  if(next==='followup')setValues({});
  setTab(next);setSubview('dossier');setForm('');setError('');setMessage('');setCarton('');setOrderId('');setRepairId('');
 }
 const canCustody=agency?.status==='active'&&(user.isAdmin||user.permissions.serviceRoles?.includes('coordinator'));
 if(agency&&canCustody&&showCustody)return <ServiceCustody key={agency.id} seat="coordinator" agency={agency.id} onBack={()=>setShowCustody(false)}/>;
 if(separateOrders&&agency&&subview==='orders')return <HomePartsDesk key={agency.id} agency={agency} onBack={()=>{setSubview('dossier');setOverviewVersion(n=>n+1);}}/>;
 const scoped=(which:string)=>agency&&<AfterSalesPanel hideOrderEntry={separateOrders} key={tab+':'+which+':'+agency.id+':'+orderId} dispatchOrderId={which==='orders'?orderId:''} onSaved={()=>setOverviewVersion(n=>n+1)} demo={false} user={user} domain="home" embedded agencyId={agency.id} initialTab={which} agencyActive={active} workTarget={which==='cases'?repairId:separateOrders&&which==='orders'?tab==='claims'?'dashboard-claims':'expert-orders':''} transportAvailable={false} onNavigate={onNavigate}/>;
 return <section dir="rtl" className="home-service-agency" aria-label="پروندهٔ یکپارچهٔ نمایندگی">
  <header className="agency-top">
   <button type="button" className="btn" disabled={busy} onClick={()=>{if(selection&&selection!=='pending'){route('');setPage(1);}else onBack();}}><ArrowRight size={17}/>{selection&&selection!=='pending'?'فهرست نمایندگی‌ها':'بازگشت به خانه'}</button>
   {agency&&separateOrders?<span className="as-badge">{agency.code} · {agencyStatuses[agency.status]}</span>:<h2>{agency?agency.name||'پروندهٔ بدون نام':isNew?'پروندهٔ جدید':'نمایندگی‌های خدمات خانگی'}</h2>}
  </header>
  {notice}{message&&<p className="notice" role="status">{message}</p>}
  {loading&&<p className="notice" role="status">در حال دریافت نمایندگی‌ها…</p>}
  {isDirectory&&directory&&<section className="panel agency-directory">
   <div className="tools"><button type="button" className="btn primary" onClick={()=>route('new')}><Plus size={18}/>پروندهٔ جدید</button>
   {manager&&<button type="button" className="btn" aria-pressed={pendingOnly||selection==='pending'} onClick={()=>{setPage(1);if(selection==='pending'){setSelection('');setPendingOnly(false);}else setPendingOnly(v=>!v);}}>منتظر تأیید مدیر</button>}</div>
   <form className="tools" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(query.trim());}}><label className="field">نام نمایندگی یا مسئول، کد، موبایل، شهر یا استان<input type="search" value={query} maxLength={100} onChange={e=>setQuery(e.target.value)}/></label><button type="submit" className="btn"><Search size={18}/>جست‌وجو</button></form>
   {!directory.agencies.length&&<p>نمایندگی‌ای با این مشخصات پیدا نشد.</p>}
   <div className="agency-directory-rows">{directory.agencies.map(row=><button type="button" className="agency-directory-row" key={row.id} onClick={()=>route('id/'+row.id)}>
    <span><strong>{row.name||'پروندهٔ بدون نام'}</strong><small>{[row.city,row.province].filter(Boolean).join('، ')}</small></span>
    <bdi>{row.code}</bdi><span className="as-badge">{agencyStatuses[row.status]}</span>
   </button>)}</div>
   {directory.pages>1&&<div className="tools"><button className="btn" disabled={page<=1} onClick={()=>setPage(page-1)}>قبلی</button><span>{page.toLocaleString('fa-IR')} از {directory.pages.toLocaleString('fa-IR')}</span><button className="btn" disabled={page>=directory.pages} onClick={()=>setPage(page+1)}>بعدی</button></div>}
  </section>}
  {agency&&<>{canCustody&&<button type="button" className="btn" onClick={()=>setShowCustody(true)}>اموال امانی نمایندگی</button>}{!separateOrders&&<div className="tools"><bdi>{agency.code}</bdi><span className="as-badge">{agencyStatuses[agency.status]}</span></div>}
   {separateOrders?<>
    <div className="agency-role-banner expert-banner"><div><h2>{agency.name}</h2><p>{[agency.contactName,agency.city,agency.mobile].filter(Boolean).join(' · ')}</p></div>
     {agency.mobile&&<a className="btn" href={'tel:'+agency.mobile.replace(/[^+0-9]/g,'')}><PhoneCall size={17}/>تماس</a>}
    </div>
    <AgencyOverview key={agency.id+':'+overviewVersion} id={agency.id} select={select}/>
    <nav className="expert-tabs" aria-label="بخش‌های پرونده">{expertTabs.map(([key,title,Icon])=><button key={key} type="button" disabled={busy} className="employee-workspace-tile" aria-pressed={tab===key} onClick={()=>select(key)}><span className="employee-service-icon"><Icon size={18}/></span>{title}</button>)}</nav>
    {canOpenPhoneActivation(user)&&<button type="button" className="btn" aria-pressed={tab==='history'} disabled={busy} onClick={()=>select('history')}><History size={17}/>سوابق فعال‌سازی این نمایندگی</button>}
   </>:<nav className="agency-tabs" aria-label="بخش‌های پرونده">{Object.entries(tabs).map(([key,title])=><button key={key} type="button" disabled={busy} className="btn" aria-pressed={tab===key} onClick={()=>{setSubview('dossier');setTab(key as AgencyTab);setForm('');setError('');setMessage('');setCarton('');}}>{key==='parts'&&separateOrders?'پیگیری سفارش‌ها و داغی':title}</button>)}</nav>}
  </>}
  {agency&&tab==='stock'&&scoped('stock')}
  {agency&&tab==='reports'&&scoped('reports')}
  {agency&&tab==='history'&&canOpenPhoneActivation(user)&&(agency.salesAgentId?<ActivationHistoryPanel key={agency.id} accountId={user.userId} agencyKey={'sales:'+agency.salesAgentId}/>:<p className="notice">پروندهٔ فروش مرتبط مشخص نشده است. برای جست‌وجوی مشتری، از سوابق فعال‌سازی دستگاه وارد شوید.</p>)}
  {agency&&tab==='followup'&&<section className="panel">
   <h3>ارتباط و پیگیری</h3><p>{agency.contactName} · <bdi>{agency.mobile}</bdi></p>
   <form onSubmit={e=>{e.preventDefault();void save('followup',{notes:values.notes,day:values.day});}}>
    <label className="field">نتیجهٔ تماس یا یادداشت<textarea required maxLength={1500} value={values.notes||''} onChange={e=>setField('notes',e.target.value)}/></label>
    <SolarDate required={false} label="موعد پیگیری" value={values.day||''} onChange={d=>setField('day',d)}/>
    <button className="btn primary" disabled={busy||!values.notes?.trim()}>ثبت پیگیری</button>
   </form>
   {agency.followups?.length===50&&<small>۵۰ پیگیری اخیر نمایش داده می‌شود.</small>}
   {[...(agency.followups||[])].reverse().map(f=><article className="flow-card" key={f.id}><strong>{f.name} · {formatDate(f.at.slice(0,10))}</strong><p>{f.notes}</p>{f.day&&<small>موعد پیگیری · {formatDate(f.day)}</small>}</article>)}
  </section>}
  {showProfile&&<section className="panel">
   {agency?.reason&&<p className="notice">دلیل برگشت برای تکمیل · {agency.reason}</p>}
   {form==='profile'?<form onSubmit={e=>{e.preventDefault();const intent=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')||'save';void save(intent,{...values,coverage});}}>
    <div className="formgrid">
     <label className="field">شمارهٔ همراه <input autoFocus={isNew} type="tel" dir="ltr" required maxLength={25} value={values.mobile||''} onChange={e=>setField('mobile',e.target.value)}/></label>
     <label className="field">نام نمایندگی<input maxLength={200} value={values.name||''} onChange={e=>setField('name',e.target.value)}/></label>
     <RepresentativePartyFields value={values} optional disabled={!!agency&&!agency.canEnroll&&(!manager||!!agency.partyType)} onChange={(partyType,partyNumber)=>setValues(v=>({...v,partyType,partyNumber}))}/><label className="field">نام مسئول نمایندگی (اختیاری)<input maxLength={100} value={values.contactName||''} onChange={e=>setField('contactName',e.target.value)}/></label>
     <label className="field">کد ملی مسئول نمایندگی<input inputMode="numeric" autoComplete="off" dir="ltr" maxLength={10} readOnly={!!agency&&!agency.canEnroll} value={values.nationalId||''} onChange={e=>setField('nationalId',e.target.value)}/>{canSubmit&&<small>برای ساخت پروفایل لازم است.</small>}</label>
     <ProvinceCityFields province={values.province} city={values.city} onChange={(province,city)=>setValues(v=>({...v,province,city}))}/>
     <label className="field">نشانی<textarea maxLength={1000} value={values.address||''} onChange={e=>setField('address',e.target.value)}/></label>
    </div>
    <details><summary>محدودهٔ خدمت‌دهی</summary><ServiceFields fields={coverageFields} value={values} onChange={setValues} options={()=>[]} disabled={busy}/></details>
    <div className="tools"><button type="submit" value="save" className="btn" disabled={busy}>{active||agency?.status==='inactive'?'ذخیرهٔ تغییرات':'ذخیرهٔ پیش‌نویس'}</button>
     {canSubmit&&<button type="submit" value="submit" className="btn primary" disabled={busy||!values.partyType||!values.partyNumber}>{directApproval?'تأیید و ساخت پروفایل':'ارسال برای تأیید مدیر'}</button>}
     <button type="button" className="btn" disabled={busy} onClick={()=>isNew?route(''):setForm('')}>انصراف</button></div>
   </form>:agency&&<>
    {agency.hasSalesDossier&&<p>این نمایندگی پروندهٔ فروش هم دارد.</p>}<dl className="agency-facts">{[[agency.partyType==='company'?'شناسه ملی شرکت':'کد ملی صاحب نمایندگی',agency.partyNumber],['همراه',agency.mobile],['مسئول نمایندگی',agency.contactName],['کد ملی مسئول',agency.nationalId],['استان و شهر',[agency.province,agency.city].filter(Boolean).join('، ')],['نشانی',agency.address],['محدودهٔ خدمت‌دهی',agency.coverage.map(c=>c.province+(c.allCities?' · تمام شهرها':' · '+c.cities)).join(' / ')]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'ثبت نشده'}</dd></div>)}</dl>
    <p className="notice">{agency.loginStatus==='ready'?'پروفایل ورود این نمایندگی آماده است.':agency.loginStatus==='needs_review'?'پروفایل موجود برای ورود نیاز به بررسی مدیر سامانه دارد.':agency.status==='pending'?'ساخت پروفایل ورود در انتظار تأیید مدیر است.':agency.terminated?'همکاری این نمایندگی پایان یافته است.':'برای این نمایندگی هنوز پروفایل ورود ساخته نشده است.'}</p>
    <div className="tools">{agency.status!=='pending'&&<button type="button" className="btn" onClick={()=>start('profile')}>{agency.canEnroll?'ویرایش و تکمیل برای ساخت پروفایل':'ویرایش و تکمیل'}</button>}
     {active&&<RepresentativeIdentityPanel buttonLabel="مدارک و مشخصات تکمیلی" kind="service" agentId={agency.id} accountKey={user.userId}/>}
     {manager&&agency.status==='pending'&&<><button type="button" className="btn primary" disabled={busy||!agency.nationalId||!agency.canEnroll} onClick={()=>void save('approve',{})}>تأیید و ساخت پروفایل</button><button type="button" className="btn" disabled={busy} onClick={()=>start('return')}>برگشت برای تکمیل</button></>}</div>
    {form==='return'&&<form onSubmit={e=>{e.preventDefault();void save('return',{notes:values.notes});}}><label className="field">دلیل برگشت<textarea required value={values.notes} onChange={e=>setField('notes',e.target.value)}/></label><button className="btn primary" disabled={busy}>ثبت و برگشت</button></form>}
    {agency.history.length>0&&<details><summary>سوابق ثبت و تأیید</summary>{[...agency.history].reverse().map((item,index)=><p key={item.at+index}>{formatDate(item.at.slice(0,10))} · {item.name} · {agencyStatuses[item.state]}{item.reason?' · '+item.reason:''}</p>)}</details>}
    {manager&&agency.status==='pending'&&!agency.nationalId&&<p>پرونده را برای تکمیل کد ملی برگشت دهید.</p>}
   </>}
  </section>}
  {agency&&tab==='contract'&&<ServiceContractsPanel key={agency.id} agencyId={agency.id}/>}
  {agency&&tab==='training'&&<>{active&&<ServicePartsPanel key={agency.id} agencyId={agency.id} qualificationOnly/>}
   <section className="panel"><div className="tools">{active&&<><button type="button" className="btn" onClick={()=>start('training')}>ثبت آموزش</button><button type="button" className="btn" onClick={()=>start('evaluation')}>ثبت ارزیابی</button></>}</div>
    {['training','evaluation'].includes(form)&&<form onSubmit={(e:FormEvent)=>{e.preventDefault();void save(form,values);}}>
      <div className="formgrid"><ServiceFields fields={[
       ...(form==='training'?[{key:'title',label:'عنوان آموزش',type:'text'}]:[]),{key:'productId',label:'محصول',type:'select',source:'products',optional:form==='training'},
       {key:'day',label:'تاریخ',type:'date'},
       {key:'status',label:'وضعیت',type:'select',options:form==='training'?[['planned','برنامه‌ریزی‌شده'],['completed','انجام‌شده']]:[['pending','در انتظار نتیجه'],['passed','قبول'],['retrain','نیازمند آموزش مجدد']]},
       {key:'notes',label:'توضیحات',type:'textarea',optional:true}
      ]} value={values} onChange={setValues} options={s=>s==='products'?products.map(p=>[p.id,p.name]):[]} disabled={busy}/></div>
      <div className="tools"><button className="btn primary" disabled={busy}>ذخیره</button><button type="button" className="btn" disabled={busy} onClick={()=>setForm('')}>انصراف</button></div>
    </form>}
    {[['سوابق آموزش',agency.training],['سوابق ارزیابی',agency.evaluations]].map(([title,value])=><section key={String(title)}><h3>{title as string}</h3>{!(value as Qualification[]).length&&<p>سابقه‌ای ثبت نشده است.</p>}{[...(value as Qualification[])].reverse().map(r=><article className="flow-card" key={r.id}><strong>{r.title||products.find(p=>p.id===r.productId)?.name||r.productId}</strong><p>{formatDate(r.day)} · {r.name} · {({planned:'برنامه‌ریزی‌شده',completed:'انجام‌شده',pending:'در انتظار نتیجه',passed:'قبول',retrain:'نیازمند آموزش مجدد'} as Record<string,string>)[r.status]}</p>{r.notes&&<p>{r.notes}</p>}</article>)}</section>)}
   </section></>}
  {agency&&(tab==='parts'||tab==='claims')&&<>
    {separateOrders&&tab==='parts'&&<div className="tools">
     {active&&<button className="btn primary" onClick={()=>setSubview('orders')}><Plus size={16}/>ثبت سفارش قطعه</button>}
     {orderId&&<button className="btn" onClick={()=>setOrderId('')}>همهٔ سفارش‌های نمایندگی</button>}
    </div>}
    {carton?<ServiceReturnParcelsPanel expert scopeAgent={agency.id} agentId={agency.id} accountKey={user.userId} initialCode={carton} onClose={()=>setCarton('')} onOpenCase={id=>{setRepairId(id);setTab('repairs');setCarton('');}}/>:<>
    {!separateOrders&&<div className="tools" aria-label="عملیات قطعه">{active&&<button type="button" className="btn primary" aria-pressed={subview==='orders'} onClick={()=>setSubview(v=>v==='orders'?'dossier':'orders')}>{subview==='orders'?'پیگیری سفارش‌ها و داغی':'ثبت سفارش قطعه'}</button>}</div>}
    {!separateOrders&&subview==='orders'?<ServicePartsPanel key={agency.id} agencyId={agency.id}/>:scoped('orders')}
    </>}
   </>}
  {agency&&tab==='account'&&<><ServiceCommercialPanel key={agency.id} agencyId={agency.id}/>{scoped('accounts')}</>}
  {agency&&tab==='repairs'&&scoped('cases')}
 </section>;
}
