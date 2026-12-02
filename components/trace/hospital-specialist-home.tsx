'use client';
import {BookOpen,Boxes,CalendarDays,ChartNoAxesCombined,ClipboardList,FileText,Gauge,Hospital,Mail,PackageOpen,ReceiptText,Wallet,Wrench} from 'lucide-react';
import {useEffect,useState,type ComponentProps} from 'react';
import {hospitalManagerProfileId,hospitalManagerRoleTools,hospitalRoleTools} from '@/lib/hospital-role-home';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {OperationalRoleHome} from './line-manager-home';
import './hospital-center-workspace.css';

const icons={'legacy-review':ClipboardList,missions:CalendarDays,jobs:ClipboardList,office:Wrench,devices:Hospital,manuals:BookOpen,
 schedule:CalendarDays,inbox:Mail,maintenance:Gauge,parts:PackageOpen,expenses:ReceiptText,contracts:FileText,account:Wallet,stock:Boxes,reports:ChartNoAxesCombined};
type Props=Omit<ComponentProps<typeof OperationalRoleHome>,'children'>;
type Overview={
 services:{id:string;center:string;serial:string;overdue:boolean;remaining:number|null;predictedDay:string|null}[];
 messages:{id:string;center:string;subject:string;created:string}[];
};
const primaryIds=['devices','legacy-review','jobs','schedule','inbox'] as const;

export function HospitalSpecialistHome(props:Props){
 const [overview,setOverview]=useState<Overview|null>(null),[overviewError,setOverviewError]=useState(false);
 const manager=props.profile.id===hospitalManagerProfileId;
 const tools=(manager?hospitalManagerRoleTools:hospitalRoleTools).filter(tool=>props.profile.links.some(link=>link.section===tool.section&&link.target===tool.target));
 const primary=(manager?['jobs','devices','contracts','schedule']:primaryIds).flatMap(id=>tools.filter(tool=>tool.id===id)),secondary=tools.filter(tool=>!primary.some(item=>item.id===tool.id));
 const hasSchedule=tools.some(tool=>tool.id==='schedule'),hasInbox=tools.some(tool=>tool.id==='inbox');
 useEffect(()=>{
  if(!hasSchedule&&!hasInbox)return;
  const controller=new AbortController();
  async function load(){
   setOverviewError(false);setOverview(null);
   try{
    const response=await fetch('/api/hospital?overview=1',{signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error();
    const snapshot:Overview=await response.json();
    if(!controller.signal.aborted)setOverview(snapshot);
   }catch{if(!controller.signal.aborted)setOverviewError(true);}
  }
  void load();
  return ()=>controller.abort();
 },[hasSchedule,hasInbox]);
 const tiles=(items:typeof tools)=>items.map(tool=>{
  const Icon=icons[tool.id];
  return <button type="button" className="line-manager-tile" key={tool.id} onClick={()=>props.onNavigate(tool.section,tool.target)}>
   <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span><strong>{tool.title}</strong><small>{tool.hint}</small>
  </button>;
 });
 return <OperationalRoleHome {...props} groupLabel="خدمات بیمارستانی">
  <section aria-label="خدمات مراکز"><div className="line-manager-grid">{tiles(primary)}</div></section>
  {secondary.length>0&&<details className="line-manager-queue"><summary>ابزارهای خدمات</summary><div className="line-manager-grid">{tiles(secondary)}</div></details>}
  {(hasSchedule||hasInbox)&&<section className="hospital-desk-columns hospital-home-overview" aria-label="پیگیری مراکز">
   {hasSchedule&&<div className="line-manager-queue"><h3>سرویس‌های نیازمند پیگیری</h3>
    {overview?.services.length?overview.services.map(item=><div key={item.id} className="line-manager-job"><div>
     <strong>{item.center} · <bdi>{item.serial}</bdi></strong>
     <small>{item.overdue?'گذشته از موعد کارکرد':item.predictedDay?'موعد تخمینی '+formatDate(item.predictedDay):item.remaining!=null?item.remaining.toLocaleString('fa-IR')+' ساعت تا سرویس':'نزدیک موعد'}</small>
    </div><button type="button" className="btn" onClick={()=>props.onNavigate('hospital',item.id)}>شناسنامه</button></div>):
     <p className="subtle">{overviewError?'سرویس‌ها دریافت نشدند.':overview?'سرویس نزدیک یا عقب‌افتاده‌ای در پایش نیست.':'در حال دریافت سرویس‌ها…'}</p>}
   </div>}
   {hasInbox&&<div className="line-manager-queue"><h3>آخرین پیام‌های مراکز</h3>
    {overview?.messages.length?overview.messages.map(item=><div key={item.id} className="line-manager-job"><div>
     <strong>{item.subject}</strong><small>{item.center} · {formatDateTime(item.created)}</small>
    </div><button type="button" className="btn" onClick={()=>props.onNavigate('hospital',item.id)}>خواندن پیام</button></div>):
     <p className="subtle">{overviewError?'پیام‌ها دریافت نشدند.':overview?'پیامی ثبت نشده است.':'در حال دریافت پیام‌ها…'}</p>}
   </div>}
  </section>}
 </OperationalRoleHome>;
}
