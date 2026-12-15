'use client';

import {useEffect,useState} from 'react';
import {ArrowLeft,ShoppingCart,Boxes,Camera,ChartNoAxesCombined,Inbox,KeyRound,ReceiptText,Store} from 'lucide-react';
import type {Session} from '@/lib/permissions';
import {returnCartonQr} from '@/lib/service-return-parcel-contract';
import {openWorkflowScan} from './workflow-scan-button';
import {HomePartsDesk} from './home-parts-desk';
import {HomeServiceAgencyWorkspace,readAgency} from './home-service-agency-workspace';
import './driver-dashboard.css';
import './employee-self-service.css';

type Warning={id:string;agentId:string;title:string;daysRemaining:number};
type Carton={parcelId:string;cartonId:string;agentId:string;code:string;sender:string;number:number};

export function ServiceExpertDashboard({user,headerScan=false,phoneActivation=false,taskCount,onNavigate}:{
 user:Session;headerScan?:boolean;phoneActivation?:boolean;taskCount?:number;onNavigate:(section:string,target?:string)=>void
}){
 const [destination,setDestination]=useState<string|null>(null),[activation,setActivation]=useState(false);
 const [warnings,setWarnings]=useState<Warning[]>([]),[cartons,setCartons]=useState<Carton[]>([]),[summaryError,setSummaryError]=useState(false);
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  if(destination!==null)return;
  const abort=new AbortController();
  setSummaryError(false);
  void readAgency<{warnings:Warning[]}>({summary:'1'},undefined,abort.signal)
   .then(d=>{if(!abort.signal.aborted)setWarnings(d.warnings);}).catch(()=>{if(!abort.signal.aborted)setSummaryError(true);});
  void fetch('/api/after-sales/return-parcels?workspace=expert&view=waiting',{cache:'no-store',signal:abort.signal}).then(async response=>{
   const data=(await response.json()) as {rows:Carton[];error?:string};
   if(!response.ok)throw Error(data.error);
   if(!abort.signal.aborted)setCartons(data.rows.slice(0,2));
  }).catch(()=>{if(!abort.signal.aborted)setSummaryError(true);});
  return ()=>abort.abort();
 },[destination,reload,user.userId]);
 if(destination==='supply')return <HomePartsDesk onBack={()=>setDestination(null)}/>;
 if(destination!==null)return <HomeServiceAgencyWorkspace expertDesk key={destination} user={user} target={destination} onBack={()=>setDestination(null)} onNavigate={onNavigate}/>;
 const tap=(Icon:typeof Boxes,label:string,action:()=>void)=><button type="button" className="employee-workspace-tile" onClick={action}>
  <span className="employee-service-icon"><Icon size={20}/></span><strong>{label}</strong></button>;
 const tasks=[
  ...warnings.slice(0,cartons.length?1:2).map(w=>({id:w.id,title:w.title,label:'بررسی قرارداد',target:'id/'+w.agentId+'/contract'})),
  ...cartons.filter(c=>c.agentId).map(c=>({id:c.cartonId,title:c.sender+' · '+c.code,label:'بررسی کارتن داغی',target:'carton/'+c.agentId+'/'+encodeURIComponent(returnCartonQr(c.parcelId,c.cartonId))}))
 ].slice(0,2);
 return <section className="agency-home employee-home" dir="rtl" aria-label="پنل کارشناس نمایندگی‌های خدمات خانگی">
  {!headerScan&&<div className="tools"><button type="button" className="btn" onClick={()=>openWorkflowScan()}><Camera size={19}/>اسکن</button></div>}
  <header className="agency-role-banner">
   <img src="/brand/nafasyar-logo.png" alt="نفس‌یار"/>
   <div><h2>کارشناس خدمات پس از فروش خانگی</h2><p>مسئول نمایندگی‌ها</p></div>
  </header>
  <button type="button" className="agency-hub" onClick={()=>setDestination('')}>
   <span className="employee-service-icon"><Store size={24}/></span>
   <span><strong>نمایندگی‌های خدمات خانگی</strong><small>جست‌وجو، ایجاد و پیگیری پروندهٔ نمایندگی</small></span>
   <ArrowLeft size={19} aria-hidden="true"/>
  </button>
  <section className="employee-home-summary" aria-label="کارهای در انتظار">
   <header><h3>کارهای در انتظار{taskCount!==undefined&&taskCount>=tasks.length?' · '+taskCount.toLocaleString('fa-IR'):''}</h3>
    <button type="button" onClick={()=>onNavigate('tasks')}><Inbox size={17}/>کارتابل نقش</button>
   </header>
   {tasks.map(item=><button type="button" className="employee-home-row" key={item.id} onClick={()=>setDestination(item.target)}><span>{item.title}</span><strong>{item.label}</strong></button>)}
   {summaryError&&<button type="button" className="btn" onClick={()=>setReload(n=>n+1)}>تلاش دوباره برای دریافت کارها</button>}
  </section>
  <section className="employee-workspaces" aria-label="ابزارهای مشترک">
   <h3>ابزارهای مشترک</h3><div className="employee-workspace-grid expert-home-tools">
    {phoneActivation&&tap(KeyRound,'فعال‌سازی دستگاه',()=>setActivation(v=>!v))}
    {tap(ShoppingCart,'درخواست و سفارش قطعه',()=>setDestination('supply'))}
    {tap(Boxes,'موجودی خدمات',()=>onNavigate('after-sales','service-stock:'))}
    {tap(ReceiptText,'تعرفه‌های خدمات',()=>onNavigate('after-sales','service-commercial:rates'))}
    {tap(ChartNoAxesCombined,'گزارش عملکرد شبکه',()=>onNavigate('after-sales','service-reports:'))}
   </div>
   {activation&&<div className="agency-activation" aria-label="فعال‌سازی دستگاه">
    <button type="button" className="btn" onClick={()=>onNavigate('phone-activation')}>صدور کد</button>
    <button type="button" className="btn" onClick={()=>onNavigate('activation-history')}>سوابق فعال‌سازی</button>
   </div>}
  </section>
 </section>;
}
