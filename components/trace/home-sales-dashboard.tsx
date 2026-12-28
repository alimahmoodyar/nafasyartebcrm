'use client';
import {useEffect,useState,type ComponentProps} from 'react';
import {BriefcaseBusiness,ChartNoAxesCombined,FolderOpen,ShoppingBag,Store,UsersRound,Search,FilePlus,ListChecks,RotateCcw,ArrowLeftRight,Target,Phone} from 'lucide-react';
import {partnerKinds} from '@/lib/sales-network-contract';
import {searchBuyers} from '@/lib/buyer-search';
import {OperationalRoleHome} from './line-manager-home';
import {SalesIdentityCard} from './sales-identity-card';
import './home-sales.css';

const shortcuts=[
 ['sales-view:profiles','خریداران و نمایندگان',Store],
 ['sales-view:custody','امانت‌های نمایندگان',ArrowLeftRight],
 ['sales-view:offers','پیشنهاد قیمت',BriefcaseBusiness],
 ['sales-view:new_order','ثبت سفارش و پیش‌فاکتور',FilePlus],
 ['sales-view:consumer_order','فروش مستقیم به مصرف‌کننده',ShoppingBag],
 ['sales-view:orders','پیگیری سفارش‌ها',ListChecks],
 ['sales-view:expo','سرنخ‌های نمایشگاه',BriefcaseBusiness],
 ['sales-view:leads','سرنخ‌ها و فرصت‌ها',UsersRound],
 ['sales-view:calls','ثبت و پیگیری تماس‌ها',Phone],
 ['sales-returns','پیگیری مرجوعی دستگاه',RotateCcw],
 ['missions:','مأموریت‌های کاری',BriefcaseBusiness],
 ['sales-view:targets','اهداف و تخفیف پلکانی',Target],
 ['sales-view:home','گزارش عملکرد فروش',ChartNoAxesCombined],
 ['sales-view:resources','فایل‌های فروش و آموزش',FolderOpen],
 ['sales-view:cutover','انتقال سوابق خریداران',ArrowLeftRight]
] as const;
type Partner={id:string;name:string;kind:string;city?:string;province?:string;contact?:string;mobile?:string;phone?:string;active:boolean};
type Props=Omit<ComponentProps<typeof OperationalRoleHome>,'children'|'loading'> & {count:number;loading?:boolean};
export function HomeSalesDashboard({count,loading,...props}:Props){
 const {profile,onNavigate}=props;
 const [query,search]=useState(''),[kind,filter]=useState(''),[partners,set]=useState<Partner[]>([]),[error,warn]=useState(''),[attempt,retry]=useState(0),[busy,wait]=useState(true);
 const link=profile.links.find(l=>!l.taskOnly&&l.target==='sales-view:profiles');
 useEffect(()=>{
  if(!link)return;
  const controller=new AbortController();
  wait(true);warn('');set([]);
  fetch('/api/sales?partnerLookup=1',{cache:'no-store',signal:controller.signal}).then(async res=>{
   const d=await res.json() as {partners:Partner[];error?:string};
   if(!res.ok||!Array.isArray(d.partners))throw Error(d.error||'فهرست فروش دریافت نشد.');
   if(!controller.signal.aborted)set(d.partners);
  }).catch(()=>{if(!controller.signal.aborted)warn('دریافت فهرست خریداران انجام نشد.')}).finally(()=>{if(!controller.signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[attempt,link?.target]);
 const items=partners.filter(p=>!kind||(p.kind||'representative')===kind).map(p=>({...p,detail:[p.province,p.city,p.mobile,p.phone,p.contact,partnerKinds[p.kind||'representative']].filter(Boolean).join(' ')}));
 const matches=searchBuyers(items,query);
 const filtered=!!query.trim()||!!kind;
 const tools=shortcuts.flatMap(([key,title,Icon])=>{
  const link=profile.links.find(x=>!x.taskOnly&&(x.target||x.section)===key);
  return link?[{key,title,Icon,link}]:[];
 });
 function open(id:string){if(link)onNavigate(link.section,link.target+':'+id)}
 return <OperationalRoleHome {...props} loading={!!loading} queueTitle={'کارتابل فروش خانگی'+(loading||props.error?'':' · '+count.toLocaleString('fa-IR')+(props.limited?' یا بیشتر':''))}>
  {link&&<section className="hs-box hs-stack">
   <div className="hs-identity-heading"><h2>جست‌وجوی خریداران</h2>
    {!busy&&!error&&matches.length>0&&<SalesIdentityCard partners={matches} agentId={matches.length===1?matches[0].id:undefined}/>}
   </div>
   <div className="hs-search"><Search size={19}/><input aria-label="جست‌وجوی خریدار" type="search" value={query} placeholder="نام، موبایل، شهر یا استان…" onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&query.trim()&&matches.length===1)open(matches[0].id);if(e.key==='Escape'){search('');filter('')}}}/>
    <select aria-label="نوع خریدار" value={kind} onChange={e=>filter(e.target.value)}><option value="">همهٔ خریداران</option>{Object.entries(partnerKinds).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></div>
   <div aria-live="polite" className="tools">{busy?'در حال دریافت فهرست…':error?<><span>{error}</span><button type="button" className="btn" onClick={()=>retry(attempt+1)}>تلاش دوباره</button></>:<>
    {filtered?<><small>{matches.length>10?'۱۰ مورد از ':''}{matches.length.toLocaleString('fa-IR')} نتیجه</small>
     <button type="button" className="btn" onClick={()=>{search('');filter('')}}>پاک کردن جست‌وجو</button></>:matches.length>0&&<small>دسترسی سریع</small>}
    {matches.slice(0,filtered?10:3).map(p=><button type="button" className="btn" key={p.id} onClick={()=>open(p.id)}>{p.name} · {partnerKinds[p.kind||'representative']} {p.city} {!p.active?'· غیرفعال':''}</button>)}
    {!matches.length&&<p>{filtered?'خریداری با این مشخصات پیدا نشد.':'پرونده‌ای در دسترس شما نیست.'} برای ثبت خریدار از «خریداران و نمایندگان» وارد شوید.</p>}
    {filtered&&matches.length>10&&<button type="button" className="btn" onClick={()=>onNavigate(link.section,link.target)}>فهرست کامل خریداران</button>}
   </>}</div>
  </section>}
  {tools.length>0&&<section className="hs-stack"><h2>ابزارهای فروش</h2><div className="hs-grid hs-home-tools">
   {tools.map(({key,title,Icon,link})=><button key={key} type="button" onClick={()=>onNavigate(link.section,link.target)}><span><Icon size={20}/></span>{title}</button>)}
  </div></section>}
 </OperationalRoleHome>
}
