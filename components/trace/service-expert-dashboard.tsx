'use client';

import {ServiceCustody} from './service-custody';
import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,Plus,Search,History,CircuitBoard,Layers,CalendarClock,ShoppingCart,Boxes,Camera,ChartNoAxesCombined,Inbox,KeyRound,ReceiptText,Store} from 'lucide-react';
import type {Session} from '@/lib/permissions';
import {returnCartonQr} from '@/lib/service-return-parcel-contract';
import {openWorkflowScan} from './workflow-scan-button';
import {HomePartsDesk} from './home-parts-desk';
import {HomeServiceAgencyWorkspace,readAgency} from './home-service-agency-workspace';
import './driver-dashboard.css';
import './employee-self-service.css';

import {ActivationCenterReport,PhoneActivationPanel} from './phone-activation-panel';
import type {PhoneActivationPurpose} from '@/lib/phone-activation-contract';

type Quick={id:string;name:string;city:string;contactName:string;code:string};
type Order={id:string;agentId:string;name:string};
const modes=[
 ['activate','فعال‌سازی اولیه','دستگاه جدید یا صدور مجدد',KeyRound],
 ['group','فعال‌سازی گروهی','چند دستگاه برای یک خریدار',Layers],
 ['board','تعویض برد الکترونیکی','با حفظ تاریخ گارانتی',CircuitBoard],
 ['legacy-correction','اصلاح سامانه قدیم','تاریخ واقعی شروع گارانتی',CalendarClock]
] as const;
type Warning={id:string;agentId:string;title:string;daysRemaining:number};
type Carton={parcelId:string;cartonId:string;agentId:string;code:string;sender:string;number:number};

export function ServiceExpertDashboard({user,headerScan=false,phoneActivation=false,taskCount,onNavigate}:{
 user:Session;headerScan?:boolean;phoneActivation?:boolean;taskCount?:number;onNavigate:(section:string,target?:string)=>void
}){
 const [destination,setDestination]=useState<string|null>(null),[activation,setActivation]=useState(false);
 const [warnings,setWarnings]=useState<Warning[]>([]),[cartons,setCartons]=useState<Carton[]>([]),[summaryError,setSummaryError]=useState(false);
 const [mode,setMode]=useState<PhoneActivationPurpose|'group'|null>(null);
 const [query,setQuery]=useState(''),[quick,setQuick]=useState<Quick[]|null>(null),[searchError,setSearchError]=useState(false);
 const [orders,setOrders]=useState<Order[]>([]);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  if(destination!==null||activation)return;
  const abort=new AbortController();
  setSearchError(false);setQuick(null);
  const timer=setTimeout(()=>void readAgency<{agencies:Quick[]}>({desk:'quick',q:query.trim()},undefined,abort.signal)
   .then(d=>{if(!abort.signal.aborted)setQuick(d.agencies);})
   .catch(()=>{if(!abort.signal.aborted)setSearchError(true);}),query?280:0);
  return ()=>{clearTimeout(timer);abort.abort();};
 },[query,destination,activation,reload,user.userId]);
 useEffect(()=>{
  if(destination!==null)return;
  const abort=new AbortController();
  setSummaryError(false);
  void readAgency<{warnings:Warning[];orders:Order[]}>({summary:'1'},undefined,abort.signal)
   .then(d=>{if(!abort.signal.aborted){setWarnings(d.warnings);setOrders(d.orders||[]);}}).catch(()=>{if(!abort.signal.aborted)setSummaryError(true);});
  void fetch('/api/after-sales/return-parcels?workspace=expert&view=waiting',{cache:'no-store',signal:abort.signal}).then(async response=>{
   const data=(await response.json()) as {rows:Carton[];error?:string};
   if(!response.ok)throw Error(data.error);
   if(!abort.signal.aborted)setCartons(data.rows.slice(0,2));
  }).catch(()=>{if(!abort.signal.aborted)setSummaryError(true);});
  return ()=>abort.abort();
 },[destination,reload,user.userId]);
 if(destination==='custody')return <ServiceCustody seat="coordinator" onBack={()=>setDestination(null)}/>;
 if(destination==='supply')return <HomePartsDesk onBack={()=>setDestination(null)}/>;
 if(destination!==null)return <HomeServiceAgencyWorkspace expertDesk key={destination} user={user} target={destination} initialSearch={destination===''?query.trim():''} onBack={()=>setDestination(null)} onNavigate={onNavigate}/>;
 if(activation&&phoneActivation)return <section dir="rtl" className="agency-home employee-home">
  <header className="agency-role-banner expert-banner"><h2>فعال‌سازی دستگاه</h2>
   <button type="button" className="btn" onClick={()=>mode?setMode(null):setActivation(false)}><ArrowRight size={17}/>بازگشت</button>
  </header>
  {mode?<PhoneActivationPanel accountId={user.userId} initialMode={mode} onExit={()=>setMode(null)}/>:<>
   <div className="expert-heading"><h3>صدور کد فعال‌سازی</h3><button type="button" className="btn" onClick={()=>onNavigate('activation-history')}><History size={17}/>سوابق فعال‌سازی</button></div>
   <div className="expert-modes">{modes.map(([key,title,hint,Icon])=><button type="button" key={key} className="employee-workspace-tile" onClick={()=>setMode(key)}>
    <span className="employee-service-icon"><Icon size={20}/></span><span><strong>{title}</strong><small>{hint}</small></span></button>)}</div>
   <ActivationCenterReport accountId={user.userId} onBack={()=>setActivation(false)} embedded/>
  </>}
 </section>;
 const tap=(Icon:typeof Boxes,label:string,action:()=>void)=><button type="button" className="employee-workspace-tile" onClick={action}>
  <span className="employee-service-icon"><Icon size={20}/></span><strong>{label}</strong></button>;
 const tasks=[
  ...orders.map(o=>({id:o.id,title:o.name,label:'بررسی درخواست قطعه',target:'order/'+o.agentId+'/'+encodeURIComponent(o.id)})),
  ...warnings.slice(0,cartons.length?1:2).map(w=>({id:w.id,title:w.title,label:'بررسی قرارداد',target:'id/'+w.agentId+'/contract'})),
  ...cartons.filter(c=>c.agentId).map(c=>({id:c.cartonId,title:c.sender+' · '+c.code,label:'بررسی کارتن داغی',target:'carton/'+c.agentId+'/'+encodeURIComponent(returnCartonQr(c.parcelId,c.cartonId))}))
 ];
 return <section className="agency-home employee-home" dir="rtl" aria-label="پنل کارشناس نمایندگی‌های خدمات خانگی">
  {!headerScan&&<div className="tools"><button type="button" className="btn" onClick={()=>openWorkflowScan()}><Camera size={19}/>اسکن</button></div>}
  <header className="agency-role-banner expert-banner">
   <img src="/brand/nafasyar-logo.png" alt="نفس‌یار"/>
   <div><p>خانهٔ نقش · مسئول نمایندگی‌ها</p><h2>کارشناس خدمات پس از فروش خانگی</h2></div>
   <button type="button" className="btn" onClick={()=>onNavigate('tasks')}><Inbox size={17}/>کارتابل نقش {taskCount?.toLocaleString('fa-IR')}</button>
  </header>
  <section className="panel expert-search">
   <div className="expert-heading"><h3>جست‌وجوی نماینده</h3><div className="tools">
    <button className="btn" onClick={()=>setDestination('new')}><Plus size={16}/>پروندهٔ جدید</button>
    <button className="btn" onClick={()=>setDestination('')}>{query.trim()?'همهٔ نتایج':'نمایندگی‌های خدمات خانگی'}<ArrowLeft size={16}/></button>
   </div></div>
   <form onSubmit={e=>{e.preventDefault();setDestination('')}}><Search size={20}/><input aria-label="جست‌وجوی نماینده" type="search" maxLength={100} placeholder="نام، موبایل، کد نمایندگی، شهر یا استان" value={query} onChange={e=>setQuery(e.target.value)}/></form>
   {searchError?<button className="btn" onClick={()=>setReload(n=>n+1)}>دریافت ناموفق بود · تلاش دوباره</button>:!quick?<span role="status">در حال جست‌وجو…</span>:<>
    <small>{query.trim()?'نتیجهٔ جست‌وجو':'آخرین پرونده‌ها'}</small>
    <div className="expert-results">{quick.map(a=><button key={a.id} className="employee-workspace-tile" onClick={()=>setDestination('id/'+a.id)}>
     <span className="employee-service-icon"><Store size={19}/></span><span><strong>{a.name||a.code}</strong><small>{[a.contactName,a.city].filter(Boolean).join(' · ')}</small></span>
    </button>)}</div>
    {!quick.length&&<p>نمایندگی‌ای پیدا نشد.</p>}
   </>}
  </section>
  <section className="employee-workspaces" aria-label="ابزارهای مشترک">
   <h3>ابزارهای مشترک</h3><div className="employee-workspace-grid expert-home-tools">
    {phoneActivation&&tap(KeyRound,'فعال‌سازی دستگاه',()=>setActivation(v=>!v))}
    {tap(ShoppingCart,'درخواست و سفارش قطعه',()=>setDestination('supply'))}
    {tap(Boxes,'پیگیری اموال امانی',()=>setDestination('custody'))}
    {tap(Boxes,'موجودی خدمات',()=>onNavigate('after-sales','service-stock:'))}
    {tap(ReceiptText,'تعرفه‌های خدمات',()=>onNavigate('after-sales','service-commercial:rates'))}
    {tap(ChartNoAxesCombined,'گزارش عملکرد شبکه',()=>onNavigate('after-sales','service-reports:'))}
   </div>
  </section>
  <section className="employee-home-summary" aria-label="کارهای در انتظار">
   <header><h3>کارهای در انتظار</h3><button type="button" onClick={()=>onNavigate('tasks')}>مشاهدهٔ همه <ArrowLeft size={17}/></button></header>
   {tasks.map(item=><button type="button" className="employee-home-row" key={item.id} onClick={()=>setDestination(item.target)}><span>{item.title}</span><strong>{item.label}</strong></button>)}
   {summaryError&&<button type="button" className="btn" onClick={()=>setReload(n=>n+1)}>تلاش دوباره برای دریافت کارها</button>}
  </section>
 </section>;
}
