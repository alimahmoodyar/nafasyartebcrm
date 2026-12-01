'use client';

import {useId,useState} from 'react';
import {Activity,Bell,CalendarDays,CalendarPlus,CalendarRange,ChartColumn,ChartNoAxesCombined,ChevronLeft,ClipboardCheck,ContactRound,CreditCard,FilePlus,Files,Flag,FolderOpen,Funnel,History,Inbox,ListChecks,MapPin,Package,Phone,QrCode,Receipt,RotateCcw,Settings,Tag,Target,UserCheck,Users,Wallet,type LucideIcon} from 'lucide-react';
import {searchBuyers} from '@/lib/buyer-search';
import {canAccessSection} from '@/lib/navigation-access';
import type {Session} from '@/lib/permissions';
import type {ProfileWork,RoleProfile} from '@/lib/role-profiles';
import {salesEventTargets} from '@/lib/sales-manager-navigation';
import './line-manager-home.css';
import './sales-manager-home.css';

type Tool={title:string;icon:LucideIcon;description?:string;section:string;target:string};
const sales=(view:string,title:string,icon:LucideIcon,description:string):Tool=>({section:'sales',target:'sales-view:'+view,title,icon,description});
const tools:readonly Tool[]=[
 sales('new_order','ثبت فروش و پیش‌فاکتور',FilePlus,'پیش‌فاکتورهای در جریان'),
 sales('orders','پیگیری و بررسی سفارش‌ها',ListChecks,'بررسی فروش، وضعیت سفارش و تحویل'),
 {section:'build-intake',target:'',title:'قطعی‌کردن سفارش سفارشی',icon:ClipboardCheck,description:'سفارش‌های سفارشی آمادهٔ بررسی'},
 {section:'sales-returns',target:'',title:'مرجوعی دستگاه',icon:RotateCcw,description:'پرونده‌های برگشت و جایگزینی'},
 sales('profiles','خریداران و نمایندگان',Users,'پرونده، قرارداد، ضمانت و اعتبار'),
 sales('assignments','تخصیص خریدار به کارشناس',UserCheck,'خریداران منتظر تخصیص'),
 sales('custody','امانت‌های نمایندگان',Package,'اقلام و پوز امانی'),
 sales('account','حساب و پرداخت',Wallet,'مانده و گردش حساب خریدار'),
 sales('new_payment','اعلام پرداخت خریدار',Receipt,'ثبت و پیگیری رسید پرداخت'),
 sales('bank','پوز و تطبیق دریافت‌ها',CreditCard,'دریافت‌های بانکی و پوز نماینده'),
 sales('opening','مانده‌های قبلی خریداران',History,'سوابق افتتاحیه و وضعیت تطبیق'),
 {section:'sales',target:salesEventTargets.directory,title:'فهرست و ایجاد رویداد',icon:CalendarPlus,description:'مشخصات نمایشگاه و مدیریت تیم'},
 {section:'sales',target:salesEventTargets.visits,title:'غرفه‌داران و بازدیدها',icon:ContactRound,description:'بازدیدکنندگان، گزارش روزانه و پیگیری سرنخ‌ها'},
 {section:'sales',target:salesEventTargets.materials,title:'کاتالوگ، کارت تماس و چاپ QR',icon:QrCode,description:'پیش‌نمایش ورق‌زدنی و برچسب چاپ'},
 sales('prices','قیمت فروش',Tag,'قیمت محصول و سطح خریدار'),
 sales('terms','الگوهای فروش و تخفیف پایه',Files,'الگوی پیش‌فاکتور، تخفیف و شرایط پرداخت'),
 sales('targets','تارگت و تخفیف',Target,'پله‌های تخفیف و تارگت نمایندگان'),
 sales('reward-quarter','هدف و پاداش فصلی',Flag,'اهداف فصل و میزان تحقق'),
 sales('reward-year','هدف و پاداش سالانه',ChartNoAxesCombined,'هدف سالانه و سابقهٔ دوره‌ها'),
 sales('resources','فایل‌های فروش و آموزش',FolderOpen,'فایل‌های محصول، آموزش و فروش'),
 sales('home','عملکرد فروش',ChartColumn,'فروش، وضعیت تحقق و کارهای باز'),
 sales('periodic','گزارش‌های دوره‌ای',CalendarRange,'گزارش روزانه، هفتگی و فصلی'),
 sales('monitor','هشدارها و پیگیری',Bell,'موعد، مسئول و وضعیت هشدارها'),
 sales('monitor_goals','اهداف مصوب فروش',Flag,'هدف مصوب و پیشرفت فروش'),
 sales('monitor_settings','قواعد گزارش و هشدارها',Settings,'زمان‌بندی گزارش و قواعد پیگیری'),
 sales('calls','تماس‌ها و پیگیری فروش',Phone,'تماس‌های ثبت‌شده و ارجاعی'),
 sales('leads','سرنخ‌ها و فرصت‌ها',Funnel,'مسئول پیگیری و مرحلهٔ فروش'),
 {section:'oxygen-capacity',target:'',title:'ظرفیت‌سنجی گازهای بیمارستانی',icon:Activity,description:'پرونده‌های ظرفیت و نتیجهٔ تحلیل'},
 {section:'personnel',target:'missions:',title:'مأموریت‌ها',icon:MapPin,description:'مأموریت‌های کاری تیم و وضعیت بررسی'},
];

type Work=Pick<ProfileWork,'id'|'title'|'context'|'section'|'target'|'review'>;
type Props={
 user:Session;profile:RoleProfile;work:readonly Work[];count:number;loading?:boolean;error?:string;limited?:boolean;
 onNavigate:(section:string,target?:string)=>void;
};

const routeKey=(section:string,target='')=>section+'|'+target;
const listedRoutes=new Set(tools.map(tool=>routeKey(tool.section,tool.target)));
// Keep the filter when returning from a tool in the current page. A new page
// load starts with all tools visible, even if an old browser filter was saved.
let lastSearch:{scope:string;value:string}|undefined;

function WorkRows({work,onNavigate}:{work:readonly Work[];onNavigate:Props['onNavigate']}){
 return <div className="line-manager-queue">{work.slice(0,5).map(row=><div className="line-manager-job" key={row.id}>
  <div><h3>{row.title}</h3>{row.context&&<small>{row.context}</small>}</div>
  <button className="btn" type="button" aria-label={'باز کردن '+row.title} onClick={()=>onNavigate(row.section,row.target)}>باز کردن <ChevronLeft size={16} aria-hidden="true"/></button>
 </div>)}</div>;
}

export function SalesManagerHome({user,profile,work,count,loading,error,limited,onNavigate}:Props){
 const titleId=useId(), toolsId=useId(), searchId=useId();
 const scope=user.userId+':'+(user.profileReview?'review':'role');
 const [filter,setFilter]=useState(()=>lastSearch);
 const search=filter?.scope===scope?filter.value:'';
 function updateSearch(value:string){
  lastSearch=value?{scope,value}:undefined;
  setFilter(lastSearch);
 }
 const existing=profile.links.filter(link=>!link.taskOnly&&!listedRoutes.has(routeKey(link.section,link.target)))
  .map(link=>({...link,target:link.target||'',icon:CalendarDays}));
 const available=[...tools,...existing].filter(tool=>canAccessSection(user,tool.section));
 const matches=new Set(searchBuyers(available.map(tool=>({id:routeKey(tool.section,tool.target),name:tool.title,detail:'description' in tool?tool.description:undefined})),search).map(result=>result.id));
 const displayed=available.filter(tool=>matches.has(routeKey(tool.section,tool.target)));
 const total=count.toLocaleString('fa-IR')+(limited?' +':'');
 const reviewWork=work.filter(row=>row.review),openWork=work.filter(row=>!row.review);
 return <section dir="rtl" className="line-manager-home sales-manager-home" aria-labelledby={titleId}>
  <header className="line-manager-hero"><div><p>خانهٔ نقش · فروش</p><h1 id={titleId}>{profile.title}</h1></div></header>
  <section className="sales-manager-tools" aria-labelledby={toolsId}>
   <h2 id={toolsId}>ابزارهای فروش</h2>
   <div className="sales-manager-search" role="search">
    <label className="field" htmlFor={searchId}>جست‌وجوی ابزار<input id={searchId} type="search" maxLength={160} value={search} placeholder="مثلاً رویداد یا قیمت فروش" onChange={event=>updateSearch(event.target.value)}/></label>
    {search&&<button type="button" className="btn" onClick={()=>{updateSearch('');document.getElementById(searchId)?.focus();}}>پاک‌کردن جست‌وجو</button>}
    <p role="status" className="subtle">{search.trim()&&(displayed.length?displayed.length.toLocaleString('fa-IR')+' از '+available.length.toLocaleString('fa-IR')+' ابزار':'ابزاری پیدا نشد.')}</p>
   </div>
   <div className="line-manager-grid sales-manager-grid">
    {displayed.map(({section,target,title,icon:Icon,...tool})=><button type="button" className="line-manager-tile line-warehouse-tile sales-manager-tile" key={routeKey(section,target)} onClick={()=>onNavigate(section,target)}>
     <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
     <span className="line-warehouse-tile-copy"><strong>{title}</strong>{'description' in tool&&tool.description&&<small>{tool.description}</small>}</span>
     <ChevronLeft className="line-warehouse-arrow" size={17} aria-hidden="true"/>
    </button>)}
   </div>
  </section>
  <section className="sales-manager-work">
   <div className="line-manager-heading"><h2>کارتابل مدیر فروش{!loading&&!error&&' · '+total+' کار'}</h2>
    <button type="button" className="btn" onClick={()=>onNavigate('tasks')}><Inbox size={17} aria-hidden="true"/> مشاهدهٔ همهٔ کارها</button>
   </div>
   {!loading&&!error&&reviewWork.length>0&&<WorkRows work={reviewWork} onNavigate={onNavigate}/>}
  </section>
  <section className="sales-manager-work">
   <h2>کارهای فرایندی باز</h2>
   {loading?<p role="status">در حال دریافت کارها…</p>:error?<p className="notice error" role="alert">{error}</p>:openWork.length?
    <WorkRows work={openWork} onNavigate={onNavigate}/>:<p>کار فرایندی بازی ندارید.</p>}
  </section>
 </section>;
}
