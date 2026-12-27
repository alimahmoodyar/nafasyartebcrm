'use client';

import {useId,useState} from 'react';
import {Activity,ArrowLeftRight,Award,Bell,CalendarDays,CalendarPlus,CalendarRange,ChartColumn,ChartNoAxesCombined,ChevronLeft,ClipboardCheck,ContactRound,CreditCard,FilePlus,Flag,FolderOpen,Funnel,History,Inbox,ListChecks,MapPin,Package,Phone,QrCode,Receipt,RotateCcw,Settings,Tag,Target,UserCheck,Users,Wallet,type LucideIcon} from 'lucide-react';
import {searchBuyers} from '@/lib/buyer-search';
import {canAccessSection} from '@/lib/navigation-access';
import type {Session} from '@/lib/permissions';
import type {ProfileWork,RoleProfile} from '@/lib/role-profiles';
import {canUseSalesBank,salesEventTargets} from '@/lib/sales-manager-navigation';
import './line-manager-home.css';
import './sales-manager-home.css';

type Tool={group:string;title:string;icon:LucideIcon;description?:string;section:string;target:string};
const sales=(group:string,view:string,title:string,icon:LucideIcon,description:string):Tool=>({group,section:'sales',target:'sales-view:'+view,title,icon,description});
const tools:readonly Tool[]=[
 sales('سفارش و تحویل','offers','پیشنهاد قیمت',Tag,'صدور و بررسی قیمت پیشنهادی خریداران'),
 sales('سفارش و تحویل','new_order','ثبت سفارش و پیش‌فاکتور',FilePlus,'ثبت فروش و محاسبه مبلغ سفارش'),
 sales('سفارش و تحویل','orders','بررسی و پیگیری سفارش‌ها',ListChecks,'بررسی فروش، وضعیت سفارش و تحویل'),
 {group:'سفارش و تحویل',section:'build-intake',target:'',title:'بررسی سفارش ساخت',icon:ClipboardCheck,description:'ثبت مشخصات و تأیید تجاری ساخت'},
 {group:'سفارش و تحویل',section:'sales-returns',target:'',title:'پیگیری مرجوعی دستگاه',icon:RotateCcw,description:'پرونده‌های برگشت و جایگزینی'},
 sales('خریداران و نمایندگان','profiles','خریداران و نمایندگان',Users,'پرونده، قرارداد، ضمانت و اعتبار'),
 sales('خریداران و نمایندگان','assignments','تعیین کارشناس خریدار',UserCheck,'تخصیص خریدار به کارشناس فروش'),
 sales('خریداران و نمایندگان','custody','امانت‌های نمایندگان',Package,'اقلام و پوز امانی'),
 sales('حساب و پرداخت','account','گردش حساب خریداران',Wallet,'مانده حساب و پرداخت‌ها'),
 sales('حساب و پرداخت','new_payment','اعلام پرداخت خریدار',Receipt,'ثبت و پیگیری رسید پرداخت'),
 sales('حساب و پرداخت','bank','تطبیق بانکی و کارت‌خوان‌ها',CreditCard,'دریافت‌های بانکی و پوز نماینده'),
 sales('حساب و پرداخت','cutover','انتقال سوابق خریداران',ArrowLeftRight,'تطبیق مانده و ضمانت‌های میان‌سال'),
 sales('حساب و پرداخت','opening','ثبت مانده اول دوره',History,'مانده‌های قبلی خریداران و وضعیت تطبیق'),
 {group:'نمایشگاه و بازدید',section:'sales',target:salesEventTargets.directory,title:'ثبت و مدیریت نمایشگاه‌ها',icon:CalendarPlus,description:'فهرست رویدادها و اعضای تیم'},
 {group:'نمایشگاه و بازدید',section:'sales',target:salesEventTargets.visits,title:'ثبت و پیگیری بازدیدها',icon:ContactRound,description:'غرفه‌داران، بازدیدکنندگان و گزارش روزانه'},
 {group:'نمایشگاه و بازدید',section:'sales',target:salesEventTargets.materials,title:'کاتالوگ و کارت تماس',icon:QrCode,description:'پیش‌نمایش و چاپ برچسب QR'},
 sales('شرایط فروش و پاداش','terms','قیمت‌گذاری و شرایط فروش',Tag,'قیمت فروش، الگوهای فروش، تخفیف پایه، شرایط پرداخت و سوابق قیمت‌ها'),
 sales('شرایط فروش و پاداش','targets','تخفیف پلکانی نمایندگان',Target,'حد خرید و درصد تخفیف سفارش بعدی'),
 sales('شرایط فروش و پاداش','reward-quarter','هدف و پاداش فصلی',Award,'اهداف فصل و میزان تحقق'),
 sales('شرایط فروش و پاداش','reward-year','هدف و پاداش سالانه',ChartNoAxesCombined,'هدف سالانه و سابقهٔ دوره‌ها'),
 sales('شرایط فروش و پاداش','resources','فایل‌های فروش و آموزش',FolderOpen,'فایل‌های محصول، آموزش و فروش'),
 sales('گزارش و نظارت','home','گزارش عملکرد فروش',ChartColumn,'فروش، وضعیت تحقق و کارهای باز'),
 sales('گزارش و نظارت','periodic','گزارش‌های دوره‌ای',CalendarRange,'گزارش روزانه، هفتگی و فصلی'),
 sales('گزارش و نظارت','monitor','پیگیری هشدارهای فروش',Bell,'موعد، مسئول و وضعیت هشدارها'),
 sales('گزارش و نظارت','monitor_goals','تعیین هدف فروش',Flag,'اهداف مصوب فروش و میزان تحقق'),
 sales('گزارش و نظارت','monitor_settings','تنظیم گزارش‌ها و هشدارها',Settings,'زمان‌بندی گزارش و قواعد هشدارها'),
 sales('پیگیری و مأموریت','expo','مسیر فروش و پیگیری‌ها',ContactRound,'جست‌وجوی مرکز، کارشناس و افراد پروژه، مذاکرات و سرنخ‌های نمایشگاه'),
 sales('پیگیری و مأموریت','calls','ثبت تماس و بررسی ارجاع‌ها',Phone,'تماس‌ها و پیگیری فروش'),
 sales('پیگیری و مأموریت','leads','سرنخ‌ها و فرصت‌ها',Funnel,'مسئول پیگیری و مرحلهٔ فروش'),
 {group:'پیگیری و مأموریت',section:'oxygen-capacity',target:'',title:'ظرفیت‌سنجی گازهای بیمارستانی',icon:Activity,description:'پرونده‌های ظرفیت و نتیجهٔ تحلیل'},
 {group:'پیگیری و مأموریت',section:'personnel',target:'missions:',title:'بررسی مأموریت‌های فروش',icon:MapPin,description:'گزارش سفر و زمان کار تیم فروش'},
];

type Work=Pick<ProfileWork,'id'|'title'|'context'|'section'|'target'|'review'>;
type Props={
 user:Session;profile:RoleProfile;work:readonly Work[];count:number;loading?:boolean;error?:string;limited?:boolean;
 onExit?:()=>void;exitLabel?:string;
 onNavigate:(section:string,target?:string)=>void;
};

const routeKey=(section:string,target='')=>section+'|'+target;
const listedRoutes=new Set(tools.map(tool=>routeKey(tool.section,tool.target)));
// Keep the filter when returning from a tool in the current page. A new page
// load starts with all tools visible, even if an old browser filter was saved.
let lastSearch:{scope:string;value:string;group:string}|undefined;

function WorkRows({work,onNavigate}:{work:readonly Work[];onNavigate:Props['onNavigate']}){
 return <div className="line-manager-queue">{work.slice(0,5).map(row=><div className="line-manager-job" key={row.id}>
  <div><h3>{row.title}</h3>{row.context&&<small>{row.context}</small>}</div>
  <button className="btn" type="button" aria-label={'باز کردن '+row.title} onClick={()=>onNavigate(row.section,row.target)}>باز کردن <ChevronLeft size={16} aria-hidden="true"/></button>
 </div>)}</div>;
}

export function SalesManagerHome({user,profile,work,count,loading,error,limited,onNavigate,onExit,exitLabel='بازگشت به خانهٔ من'}:Props){
 const titleId=useId(), toolsId=useId(), searchId=useId();
 const scope=user.userId+':'+(user.profileReview?'review':'role');
 const [filter,setFilter]=useState(()=>lastSearch);
 const search=filter?.scope===scope?filter.value:'';
 const existing=profile.links.filter(link=>!link.taskOnly&&link.target!=='sales-view:prices'&&!listedRoutes.has(routeKey(link.section,link.target)))
  .map(link=>({...link,group:'سایر ابزارها',target:link.target||'',icon:CalendarDays}));
 const byRoute=new Map<string,Tool>();
 for(const tool of [...tools,...existing]){
  if(tool.section==='sales'&&tool.target==='sales-view:bank'&&!canUseSalesBank(user))continue;
  const key=routeKey(tool.section,tool.target);
  if(!byRoute.has(key)&&canAccessSection(user,tool.section))byRoute.set(key,tool);
 }
 const available=[...byRoute.values()];
 const groups=Array.from(new Set(available.map(tool=>tool.group)));
 const group=filter?.scope===scope&&groups.includes(filter.group)?filter.group:'';
 function updateSearch(value:string,nextGroup=group){
  lastSearch=value||nextGroup?{scope,value,group:nextGroup}:undefined;
  setFilter(lastSearch);
 }
 const matches=new Set(searchBuyers(available.map(tool=>({id:routeKey(tool.section,tool.target),name:tool.title,detail:'description' in tool?tool.description:undefined})),search).map(result=>result.id));
 const displayed=available.filter(tool=>(!group||tool.group===group)&&matches.has(routeKey(tool.section,tool.target)));
 const total=count.toLocaleString('fa-IR')+(limited?' +':'');
 const reviewWork=work.filter(row=>row.review),openWork=work.filter(row=>!row.review);
 return <section dir="rtl" className="line-manager-home sales-manager-home" aria-labelledby={titleId}>
  <header className="line-manager-hero"><div><p>خانهٔ نقش · فروش</p><h1 id={titleId}>{profile.title}</h1></div>
   {onExit&&<button type="button" className="btn role-home-exit" onClick={onExit}>{exitLabel}</button>}
  </header>
  <section className="sales-manager-tools" aria-labelledby={toolsId}>
   <h2 id={toolsId}>ابزارهای فروش</h2>
   <div className="sales-manager-search" role="search">
    <label className="field">دستهٔ ابزارها<select value={group} onChange={event=>updateSearch(search,event.target.value)}><option value="">همهٔ ابزارها</option>{groups.map(name=><option key={name}>{name}</option>)}</select></label>
    <label className="field" htmlFor={searchId}>جست‌وجوی ابزار<input id={searchId} type="search" maxLength={160} value={search} placeholder="مثلاً رویداد یا قیمت فروش" onChange={event=>updateSearch(event.target.value)}/></label>
    {group&&<button type="button" className="btn" onClick={()=>updateSearch('','')}>نمایش همه</button>}
    {search&&!group&&<button type="button" className="btn" onClick={()=>{updateSearch('');document.getElementById(searchId)?.focus();}}>پاک‌کردن جست‌وجو</button>}
    <p role="status" className="subtle">{(search.trim()||group)&&(displayed.length?displayed.length.toLocaleString('fa-IR')+' از '+available.length.toLocaleString('fa-IR')+' ابزار':'ابزاری پیدا نشد.')}</p>
   </div>
   <div className="line-manager-grid sales-manager-grid">
    {displayed.map(({section,target,title,icon:Icon,...tool})=><button type="button" className="line-manager-tile line-warehouse-tile sales-manager-tile" title={tool.description} key={routeKey(section,target)} onClick={()=>onNavigate(section,target)}>
     <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
     <span className="line-warehouse-tile-copy"><strong>{title}</strong>{'description' in tool&&tool.description&&<small>{tool.description}</small>}</span>
    </button>)}
   </div>
  </section>
  <section className="sales-manager-work">
   <div className="line-manager-heading"><h2>کارتابل مدیر فروش{!loading&&!error&&' · '+total+' کار'}</h2>
    <button type="button" className="btn" onClick={()=>onNavigate('tasks')}><Inbox size={17} aria-hidden="true"/> مشاهدهٔ همهٔ کارها</button>
   </div>
   {loading?<p role="status">در حال دریافت کارها…</p>:error?<p className="notice error" role="alert">{error}</p>:<>
    {reviewWork.length>0&&<><h3>منتظر بررسی شما</h3><WorkRows work={reviewWork} onNavigate={onNavigate}/></>}
    {openWork.length>0&&<><h3>کارهای در حال پیگیری</h3><WorkRows work={openWork} onNavigate={onNavigate}/></>}
    {!count&&!work.length&&<p>کاری در انتظار اقدام شما نیست.</p>}
    {(limited||count>work.length||reviewWork.length>5||openWork.length>5)&&<p className="subtle">برای بقیهٔ موارد، «مشاهدهٔ همهٔ کارها» را بزنید.</p>}
   </>}
  </section>
 </section>;
}
