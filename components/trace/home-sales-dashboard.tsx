'use client';
import {useState} from 'react';
import {BriefcaseBusiness,ChartNoAxesCombined,Inbox,ShoppingCart,Store,UsersRound} from 'lucide-react';
import type {RoleLink} from '@/lib/role-profiles';
import {homeSalesTitle} from '@/lib/home-sales-title';
import './employee-self-service.css';
import './home-service-agency.css';
const groups=[
 {label:'نمایندگان فروش خانگی',icon:Store,targets:['sales-view:profiles']},
 {label:'فروش و سفارش‌ها',icon:ShoppingCart,targets:['sales-view:consumer_order','sales-view:new_order','sales-view:orders','sales-view:cutover','sales-returns']},
 {label:'سرنخ و فرصت فروش',icon:UsersRound,targets:['sales-view:leads']},
 {label:'گزارش و ابزار فروش',icon:ChartNoAxesCombined,targets:['sales-view:home','sales-view:targets','sales-view:resources']},
 {label:'مأموریت‌های کاری',icon:BriefcaseBusiness,targets:['missions:']}
];
type Work={id:string;title:string;section:string;target?:string};
export function HomeSalesDashboard({links,work,count,loading,error,onNavigate}:{links:RoleLink[];work:Work[];count:number;loading?:boolean;error?:string;onNavigate:(section:string,target?:string)=>void}){
 const [expanded,setExpanded]=useState('');
 const tools=groups.map(group=>({...group,links:links.filter(link=>group.targets.includes(link.target||link.section))})).filter(g=>g.links.length);
 const open=(link:RoleLink)=>onNavigate(link.section,link.target);
 return <section dir="rtl" className="agency-home employee-home" aria-label={'خانهٔ '+homeSalesTitle}>
 <header className="agency-role-banner"><img src="/brand/nafasyar-logo.png" alt="نفس‌یار"/><h2>{homeSalesTitle}</h2></header>
 <div className="employee-workspace-grid">{tools.map(({label,icon:Icon,links:items})=><button key={label} type="button" className="employee-workspace-tile" aria-expanded={items.length>1?expanded===label:undefined} onClick={()=>items.length===1?open(items[0]):setExpanded(expanded===label?'':label)}><span className="employee-service-icon"><Icon size={22}/></span><strong>{label}</strong></button>)}</div>
 {tools.filter(g=>g.label===expanded).map(g=><nav className="tools" key={g.label} aria-label={g.label}>{g.links.map(link=><button className="btn" key={link.title} onClick={()=>open(link)}>{link.title}</button>)}</nav>)}
 <section className="employee-home-summary"><header><h3>کارتابل</h3><button type="button" onClick={()=>onNavigate('tasks')}><Inbox size={18}/>باز کردن کارتابل{!error&&!loading&&' · '+count.toLocaleString('fa-IR')}</button></header></section>
 <section className="employee-home-summary"><h3>کارهای فرایندی باز</h3>{error?<p role="alert">{error}</p>:loading?<p role="status">در حال دریافت کارها…</p>:work.length?work.map(row=><button type="button" key={row.id} className="employee-home-row" onClick={()=>onNavigate(row.section,row.target)}>{row.title}</button>):<p>کار فرایندی بازی ندارید.</p>}</section>
 </section>;
}
