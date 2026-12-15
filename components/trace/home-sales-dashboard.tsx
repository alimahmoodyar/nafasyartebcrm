'use client';
import {useEffect,useState,type ComponentProps} from 'react';
import {BriefcaseBusiness,ChartNoAxesCombined,FolderOpen,ShoppingBag,Store,UsersRound,Search} from 'lucide-react';
import {partnerKinds} from '@/lib/sales-network-contract';
import {searchBuyers} from '@/lib/buyer-search';
import {OperationalRoleHome} from './line-manager-home';
import {SalesIdentityCard} from './sales-identity-card';
import './home-sales.css';

const shortcuts=[
 ['sales-view:profiles','نمایندگان و عوامل فروش',Store],
 ['sales-view:consumer_order','فروش مستقیم به مصرف‌کننده',ShoppingBag],
 ['sales-view:leads','سرنخ‌ها و فرصت‌ها',UsersRound],
 ['sales-view:home','گزارش عملکرد فروش',ChartNoAxesCombined],
 ['sales-view:resources','فایل‌های فروش و آموزش',FolderOpen],
 ['missions:','مأموریت‌های کاری',BriefcaseBusiness]
] as const;
type Partner={id:string;name:string;kind:string;city?:string;province?:string;contact?:string;mobile?:string;phone?:string;active:boolean};
type Props=Omit<ComponentProps<typeof OperationalRoleHome>,'children'|'loading'> & {count:number;loading?:boolean};
export function HomeSalesDashboard({count,loading,...props}:Props){
 const {profile,onNavigate}=props;
 const [query,search]=useState(''),[kind,filter]=useState(''),[partners,set]=useState<Partner[]>([]),[error,warn]=useState(''),[attempt,retry]=useState(0),[busy,wait]=useState(true);
 const link=profile.links.find(l=>l.target==='sales-view:profiles');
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
 const items=partners.filter(p=>!kind||p.kind===kind).map(p=>({...p,detail:[p.province,p.city,p.mobile,p.phone,p.contact,partnerKinds[p.kind]].filter(Boolean).join(' ')}));
 const ids=new Set(searchBuyers(items,query).map(i=>i.id));
 const matches=items.filter(p=>ids.has(p.id));
 function open(id:string){if(link)onNavigate(link.section,link.target+':'+id)}
 return <OperationalRoleHome {...props} loading={!!loading} queueTitle={'کارهای فرایندی باز · '+count.toLocaleString('fa-IR')}>
  {link&&<section className="hs-box hs-stack">
   <div className="hs-identity-heading"><h2>جست‌وجوی خریداران</h2>
    {!busy&&!error&&<SalesIdentityCard partners={matches} agentId={matches.length===1?matches[0].id:undefined}/>}
   </div>
   <div className="hs-search"><Search size={19}/><input aria-label="جست‌وجوی خریدار" type="search" value={query} placeholder="نام، موبایل، شهر یا استان…" onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&query.trim()&&matches.length===1)open(matches[0].id);if(e.key==='Escape'){search('');filter('')}}}/>
    <select aria-label="نوع خریدار" value={kind} onChange={e=>filter(e.target.value)}><option value="">همه</option>{Object.entries(partnerKinds).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></div>
   <div aria-live="polite" className="tools">{busy?'در حال دریافت فهرست…':error?<><span>{error}</span><button type="button" className="btn" onClick={()=>retry(attempt+1)}>تلاش دوباره</button></>:<>
    {query||kind?<small>{matches.length.toLocaleString('fa-IR')} نتیجه</small>:<small>دسترسی سریع</small>}
    {matches.slice(0,query||kind?10:3).map(p=><button type="button" className="btn" key={p.id} onClick={()=>open(p.id)}>{p.name} · {partnerKinds[p.kind]} {p.city} {!p.active?'· غیرفعال':''}</button>)}
    {(!matches.length||matches.length>10&&(query||kind))&&<button type="button" className="btn" onClick={()=>onNavigate(link.section,link.target)}>فهرست کامل و ثبت خریدار</button>}
   </>}</div>
  </section>}
  <section className="hs-stack"><h2>ابزارهای فروش</h2><div className="hs-grid">{shortcuts.map(([key,title,Icon])=>{
   const l=profile.links.find(x=>(x.target||x.section)===key);
   return l&&<button key={key} type="button" onClick={()=>onNavigate(l.section,l.target)}><span><Icon size={20}/></span>{title}</button>
  })}</div></section>
 </OperationalRoleHome>
}
