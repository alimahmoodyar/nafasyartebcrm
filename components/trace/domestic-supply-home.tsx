'use client';

import {ChevronLeft,Building2,ClipboardList,History,House,Inbox,ListChecks,Truck} from 'lucide-react';
import {OperationalRoleHome} from './line-manager-home';
import {useState,type ComponentProps} from 'react';
import {domesticSourcingTabs,type DomesticSourcingTab} from './domestic-sourcing-panel';
import {useWorkspaceBack} from './program-workspace';
import {SourcingPanel} from './sourcing-panel';
import {SupplierPanel} from './supplier-panel';
import './domestic-supply-home.css';

type View='home'|'suppliers'|DomesticSourcingTab;
const icons={inbox:Inbox,needs:ListChecks,quotes:ClipboardList,orders:Truck,history:History};


const hints={
 suppliers:'پروندهٔ فروشندگان، سازندگان و کالاهای مرتبط',
 inbox:'نیازهای تأییدشده و خریدهای منتظر اقدام',
 needs:'ثبت استعلام و مقایسهٔ تأمین‌کنندگان',
 quotes:'پیگیری پاسخ‌ها و نتیجهٔ بررسی',
 orders:'وضعیت سفارش، ارسال و دریافت کالا',
 history:'جست‌وجو در سوابق تأمین داخلی'
};

export function DomesticSupplyHome(props:Omit<ComponentProps<typeof OperationalRoleHome>,'children'>){
 const {profile,onNavigate}=props;
 const canOpenCatalog=profile.links.some(link=>link.target==='domestic-suppliers:');
 const [view,setView]=useState<View>('home');
 const backRef=useWorkspaceBack(()=>setView('home'),view!=='home',50);
 const actions=[
  ...(canOpenCatalog?[{id:'suppliers' as const,title:'تأمین‌کنندگان',Icon:Building2}]:[]),
  ...domesticSourcingTabs.map(([id,title])=>({id,title,Icon:icons[id]})),
 ];
 if(view==='home')return <OperationalRoleHome {...props} groupLabel="بازرگانی" queueTitle="کارهای منتظر اقدام">
  <nav className="line-warehouse-tools line-store-tools" aria-label="ابزارهای تأمین داخلی">
   {actions.map(({id,title,Icon})=><button type="button" className="line-manager-tile line-warehouse-tile" key={id} data-domestic-tool={id} onClick={()=>setView(id)}>
    <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
    <span className="line-warehouse-tile-copy"><strong>{title}</strong><small>{hints[id]}</small></span>
    <ChevronLeft size={17} className="line-warehouse-arrow" aria-hidden="true"/>
   </button>)}
  </nav>
 </OperationalRoleHome>;
 return <section className="domestic-supply-home" dir="rtl" aria-label={profile.title}>
  <div className="domestic-supply-layout" ref={backRef}>
   <nav aria-label="ابزارهای تأمین داخلی">
    <button type="button" className="btn" onClick={()=>setView('home')}><House size={18} aria-hidden="true"/>خانهٔ نقش</button>
    {actions.map(({id,title,Icon})=><button type="button" className="btn" key={id} aria-current={view===id?'page':undefined} onClick={()=>setView(id)}>
     <Icon size={18} aria-hidden="true"/>{title}
    </button>)}
   </nav>
   <div className="domestic-supply-content">
    {view==='suppliers'?canOpenCatalog&&<SupplierPanel routeScope="domestic"/>:
      <SourcingPanel key={view} demo={false} domesticTab={view} onNavigate={onNavigate}/>}
   </div>
  </div>
 </section>;
}
