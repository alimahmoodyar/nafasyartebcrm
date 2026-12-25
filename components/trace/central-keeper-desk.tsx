'use client';
import {useState} from 'react';
import {
 ArrowRight,Boxes,ChevronLeft,ClipboardList,Clock3,ClipboardPlus,History,Factory,House,LayoutGrid,
 MapPin,Package,PackageOpen,Printer,RefreshCw,RotateCcw,ScanLine,Search,ShoppingCart,Tag,Truck,
 TriangleAlert,type LucideIcon
} from 'lucide-react';
import type {Session} from '@/lib/permissions';
import type {WarehouseMenu,WarehouseMenuLink} from '@/lib/central-warehouse-menu';
import {warehouseNavigation} from '@/lib/navigation-access';
import {warehouseTarget} from '@/lib/warehouse-workspace';
import {materialNameKey} from '@/lib/material-identity';
import {WarehouseDossier,type DeskCatalog} from './warehouse-dossier';
import {openWorkflowScan} from './workflow-scan-button';
import {OfficeSales} from './office-sales';
import {CentralWarehouseMenu} from './central-warehouse-menu';
import './central-keeper-desk.css';
import {DeskPhoto} from './central-keeper-photo';

type Props={
 user:Session;warehouse:{id:string;name:string};menus:WarehouseMenu[];activeId:string;
 onSelect:(id:string)=>void;onNavigate:(section:string,target?:string)=>void;
};
export function CentralWarehousePreview({user,...props}:Omit<Props,'warehouse'>){
 const review=user.profileReview;
 if(review?.id==='central-store'&&review.centralDesk&&review.warehouseId&&!user.rolePreview&&
    props.menus.some(menu=>menu.links.some(link=>link.entryKey==='materials'))){
  return <CentralKeeperDesk key={review.warehouseId} user={user} warehouse={{id:review.warehouseId,name:review.title}} {...props}/>;
 }
 return <CentralWarehouseMenu assigned={!!review?.warehouseId} {...props}/>;
}
type Material=NonNullable<DeskCatalog['list']>['catalog'][number];
type Tool={name:string;run:()=>void;link?:WarehouseMenuLink};
type Group={id:string;title:string;icon:LucideIcon;tools:Tool[]};
const icons:Record<string,LucideIcon>={
 stock:Boxes,operations:PackageOpen,production:Factory,supply:ShoppingCart,
 dispatch:Truck,returns:RotateCcw,counts:ClipboardList,locations:MapPin
};
const stockIcons:Record<string,LucideIcon>={'material-stock':Boxes,batches:History,'central-opening':ClipboardPlus};
const titles=['در انتظار تأیید','آمادهٔ ساخت بچ','بچ صادرشده','نیاز به تکمیل','جانمایی‌شده‌ها','همهٔ کالاها','برگشت برای اصلاح','بدون عکس','بدون محل پیش‌فرض'];
const stages=[Clock3,Tag,Printer,TriangleAlert];
const fa=(n:number)=>n.toLocaleString('fa-IR');
const normalize=(value:unknown)=>materialNameKey(value).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const places=(m:Material)=>[...new Set([m.location,...m.occupied||[]].filter((l):l is string=>!!l))];

export function CentralKeeperDesk({user,warehouse,menus,activeId,onSelect,onNavigate}:Props){
 const [filter,setFilter]=useState(0),[page,setPage]=useState(0),[query,setQuery]=useState('');
 const term=normalize(query);
 function choose(n:number){
  setPage(0);setFilter(n);setQuery('');onSelect('');
 }
 const show=(id:string)=>{setQuery('');setPage(0);onSelect(id)};
 const group=(id:string,title:string):Group=>({id,title,icon:icons[id],tools:[]});
 const groups=menus.map(m=>group(m.id,m.title));
 const production=group('production','تولید و تحویل');
 const locations=groups.find(g=>g.id==='locations')||group('locations','شناسنامه و محل کالا');
 if(!groups.includes(locations))groups.push(locations);
 const dispatch=groups.find(g=>g.id==='dispatch');
 const linkTool=(link:WarehouseMenuLink):Tool=>({name:link.title,link,run:()=>onNavigate(link.section,link.target)});
 for(const menu of menus){
  const current=groups.find(g=>g.id===menu.id)!;
  for(const link of menu.links){
   if(link.entryKey==='requests')production.tools.push({...linkTool(link),name:'تحویل مواد به خط'});
   else current.tools.push(linkTool(link));
  }
 }
 // Reuse the authorized hub targets for actions outside the short role menu.
 const extra:Record<string,string>={'material-tasks':'operations','project-materials':'production',
  'service-issue-home':'dispatch','service-issue-hospital':'dispatch','service-return-hospital':'returns'};
 for(const entry of Object.values(warehouseNavigation(user)).flat()){
  const id=extra[entry.key];
  if(!id)continue;
  const dest=id==='production'?production:groups.find(g=>g.id===id);
  dest?.tools.push(linkTool({entryKey:entry.key,title:entry.title,section:'warehouse',target:warehouseTarget(entry.source,'',entry.view)}));
 }
 if(production.tools.length)groups.splice(2,0,production);
 const order=['locations','stock','operations','production','supply','dispatch','returns','counts'];
 groups.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 const scan={name:'اسکن بارکد',run:()=>openWorkflowScan()};
 const queues=[0,4,1,3,2,6,7,8].map(i=>({name:i===0?'بررسی جانمایی و تغییرات':i===2?'سوابق و چاپ مجدد لیبل':titles[i],run:()=>choose(i)}));
 locations.tools.unshift(...queues);
 // Scanning stays on the desk and in quick access, outside the three stock actions.
 const office=<><OfficeSales view="postal"/><OfficeSales view="store"/></>;
 const active=groups.find(g=>g.id===activeId);
 const all=activeId==='all';
 const tools=groups.flatMap(g=>g.tools);
 const byKey=(key:string)=>tools.find(t=>t.link?.entryKey===key);
 const found=term?[...tools,scan].filter(t=>normalize(t.name).includes(term)):[];
 const shortcut=(tool:Tool|undefined,Icon:LucideIcon,name?:string)=>tool&&
  <button type="button" onClick={tool.run}><Icon/>{name||tool.name}</button>;
 function directory(g:Group){
  const Icon=g.icon;
  return <section className="ck-group" key={g.id}>
   <h3><Icon/>{g.title}</h3>
   {g.tools.map(t=>{const Action=g.id==='stock'&&stockIcons[t.link?.entryKey||''];return <button key={t.name} type="button" data-warehouse-entry={t.link?.entryKey||t.link?.target} onClick={t.run}>{Action&&<Action aria-hidden="true"/>}<span style={{flex:1}}>{t.name}</span><ChevronLeft/></button>})}
   {g===dispatch&&all&&<button type="button" onClick={()=>show('dispatch')}>فروش پستی و تحویل فروشگاه<ChevronLeft/></button>}
  </section>;
 }
 function catalog({list,pending,ready,returned,readyHere,badge,select,error,reload}:DeskCatalog){
  const data=list?.keeper?list:undefined;
  const enabled=!!data?.opening?.enabled;
  const needs=(m:Material)=>!pending.has(m.id)&&!readyHere(m)&&
   (returned.has(m.id)||(!m.issued&&(!m.photos||!m.location&&!m.occupied?.length)));
  const predicates=[
   (m:Material)=>pending.has(m.id),readyHere,(m:Material)=>!!m.issued,needs,
   (m:Material)=>!!m.location||!!m.occupied?.length,()=>true,
   (m:Material)=>returned.has(m.id),(m:Material)=>!m.photos,(m:Material)=>!m.location
  ];
  const items=data?.catalog||[],current=term?5:filter;
  const rows=items.filter(m=>predicates[current](m)&&(!term||
   [m.name,m.code,m.accountingCode,m.legacyCode,m.location,pending.get(m.id)?.location,...m.occupied||[]].some(s=>normalize(s).includes(term))));
  const size=10,pages=Math.ceil(rows.length/size),index=Math.max(0,Math.min(page,pages-1));
  const readyBins=rows.reduce((n,m)=>n+(ready.get(m.id)?.locations.length||0),0);
  const openRow=(m:Material)=>{
   const job=pending.get(m.id),canIssue=readyHere(m)&&enabled;
   const loc=job?.location&&current===0?[job.location]:current===1?ready.get(m.id)?.locations:places(m);
   const action=current===2?'مشاهده و چاپ':job?.canReview?'بررسی و تأیید':canIssue?'ساخت بچ':'باز کردن شناسنامه';
   const proposal=current===0?job?.photoId:undefined;
   const photo=proposal||m.deskPhoto;
   return <div key={m.id} className="ck-row">
    <div className="ck-material">
    {photo&&<DeskPhoto key={photo} wid={warehouse.id} mid={m.id} photo={photo} name={m.name} proposal={!!proposal}/>}
    <button type="button" className="ck-name" onClick={()=>select(m.id)}>
     {!photo&&<Package/>}<span>{m.name}<small><bdi>{m.code}</bdi></small></span>
    </button>
    </div>
    <div>{loc?.length?loc.map(l=><bdi className="ck-bin" key={l}>{l}</bdi>):'—'}
     <small>{current===0?job?.location?'پیشنهادی':'بدون تغییر محل':current===1?'بدون بچ آغازین':m.location?'محل ثبت‌شده':m.occupied?.length?'موجودی فیزیکی':'بدون محل ثبت‌شده'}</small>
     {!!m.issuedBins?.length&&<div className="ck-previous-bins">
      <small>محل‌های دارای بچ قبلی</small>
      {m.issuedBins.map(bin=><bdi className="ck-bin" key={bin}>{bin}</bdi>)}
     </div>}
    </div>
    <div>{current===0&&job?<><strong>{job.byName||'نامشخص'}</strong><small>{job.canReview?'منتظر بررسی':'فقط مشاهدهٔ پیشنهاد'}</small></>:<>
     {badge(m)}
     {returned.has(m.id)&&!!m.issued&&<small>برگشت برای اصلاح</small>}
     {!!m.unlocated&&<small>لیبل قدیمی بدون نشانی</small>}
    </>}</div>
    <button type="button" className={'btn'+(current===2||canIssue||job?.canReview?' primary':'')} onClick={()=>select(m.id)}>{action}</button>
   </div>;
  };
  return layout(
    <section className="ck-board">
     <div className="ck-bar"><h3>جانمایی و بچ آغازین</h3>
      <button type="button" onClick={()=>choose(4)}>جانمایی‌شده‌ها {data&&'('+fa(items.filter(predicates[4]).length)+')'}</button>
      <button type="button" onClick={reload}><RefreshCw/>تازه‌سازی</button>
     </div>
     {error?<p role="alert" className="notice error">{error}</p>:!list?<p role="status">در حال دریافت جانمایی‌ها…</p>:!data?<p role="alert">مسئولیت انبار را دوباره بررسی کنید.</p>:<>
      {!enabled&&<p className="notice" role="status">{data.opening?'صدور بچ آغازین بسته است.':'این انبار برای صدور فعال نیست.'} سوابق و چاپ مجدد در دسترس است.</p>}
      {stageButtons(current,enabled,i=>fa(items.filter(predicates[i]).length))}
      <div className="ck-bar"><strong aria-live="polite">{term?'نتایج جست‌وجو':current===1&&!enabled?'در صف صدور':titles[current]} · {fa(rows.length)} کالا{current===1&&' · '+fa(readyBins)+' محل بدون بچ'}</strong>
       <button type="button" onClick={()=>choose(5)}>همهٔ کالاها <ChevronLeft/></button>
      </div>
      {current===2&&<small>محل زمان صدور را کنار کد هر لیبل در شناسنامه ببینید.</small>}
      {current===4&&<small>محل پیش‌فرض ثبت‌شده یا محل موجودی فیزیکی در این انبار</small>}
      {current===0&&<small>پیشنهادهای تغییر محل، عکس و مشخصات شناسنامه</small>}
      {rows.length?<><div className="ck-row ck-cols"><span>کالا و کد هم‌نفس</span><span>{current===0?'محل پیشنهادی':'محل نگهداری'}</span><span>{current===0?'ثبت‌کننده':'وضعیت'}</span><span>اقدام</span></div>
       {rows.slice(index*size,(index+1)*size).map(openRow)}</>:<p className="ck-empty">موردی در این فهرست نیست.</p>}
      {pages>1&&<div className="ck-bar"><button type="button" className="btn" disabled={!index} onClick={()=>setPage(index-1)}>قبلی</button>
       {fa(index+1)} از {fa(pages)}<button type="button" className="btn" disabled={index+1===pages} onClick={()=>setPage(index+1)}>بعدی</button></div>}
     </>}
    </section>,!!error);
 }
 function stageButtons(current:number,enabled:boolean,count?:(i:number)=>string){
  return <div className="ck-stages">{stages.map((Icon,i)=><button type="button" key={i} aria-pressed={current===i} onClick={()=>choose(i)}>
       <span><Icon/><strong>{count?count(i):'—'}</strong></span>
       {i===1&&!enabled?'صف صدور بسته':titles[i]}</button>)}</div>;
 }
 function previewBoard(){
  return <section className="ck-board">
   <div className="ck-bar"><h3>جانمایی و بچ آغازین</h3>
    <button type="button" onClick={()=>choose(4)}>جانمایی‌شده‌ها</button>
   </div>
   {stageButtons(filter,true)}
   <div className="ck-bar"><strong aria-live="polite">{titles[filter]}</strong>
    <button type="button" onClick={()=>choose(5)}>همهٔ کالاها <ChevronLeft/></button>
   </div>
   <p className="notice">در پیش‌نمایش، چیدمان صف‌ها را می‌بینید. تعداد و جزئیات کالاها فقط در حساب مسئول انبار نمایش داده می‌شود.</p>
  </section>;
 }
 function layout(board:React.ReactNode,error=false){
  const input=<label className="ck-search"><Search/><input aria-label={user.profileReview?'جست‌وجوی ابزار':'جست‌وجوی کالا و ابزار'} type="search" value={query}
   placeholder={user.profileReview?'نام ابزار…':'نام، کد، محل کالا یا ابزار…'} onChange={e=>{setQuery(e.target.value);setPage(0);if(activeId)onSelect('')}}/></label>;
  return <div className="ck-layout">
   <nav aria-label="ابزارهای انبار مرکزی" className="ck-side">
    <button type="button" aria-current={!active&&!all?'page':undefined} onClick={()=>choose(0)}><House/>میز کار</button>
    <button type="button" aria-current={all?'page':undefined} onClick={()=>show('all')}><LayoutGrid/>همهٔ ابزارها</button>
    <h3>عملیات انبار</h3>
    {groups.map(g=><button type="button" key={g.id} aria-current={g===active?'page':undefined} onClick={()=>show(g.id)}><g.icon/>{g.title}</button>)}
    <h3>دسترسی سریع</h3>
    {shortcut(scan,ScanLine)}{shortcut(queues[4],Printer,'چاپ مجدد لیبل')}
   </nav>
   <div className="ck-body">
    <div className="ck-bar"><h2>{active?.title||(all?'همهٔ ابزارها':'میز کار انبار مرکزی')}</h2>
     {input}
     {all||active?<button type="button" className="btn" onClick={()=>choose(0)}><ArrowRight/>میز کار</button>:
      <button type="button" className="btn" onClick={()=>show('all')}><LayoutGrid/>همهٔ ابزارها</button>}
    </div>
    {active||all?<><div className="ck-directory">{(active?[active]:groups).map(directory)}</div>
     {active?.id==='dispatch'&&office}
     </>:<>
    <div className="ck-quick">
     {shortcut(scan,ScanLine)}{shortcut(byKey('material-stock'),Boxes)}
     {shortcut(byKey('floor-map'),MapPin,'نقشهٔ انبار')}{shortcut(byKey('materials'),ClipboardList)}
    </div>
    {!!found.length&&<section className="ck-matches"><h3>ابزارهای پیدا شده</h3>{found.map(t=><button type="button" className="btn" key={t.name} onClick={t.run}>{t.name}</button>)}</section>}
    {board}
    <div className="ck-quick">
     {shortcut(byKey('receipts'),PackageOpen,'دریافت کالا')}{shortcut(byKey('requests'),Factory)}
     {shortcut(byKey('dispatch'),Truck)}{shortcut(byKey('warehouse-supply'),ShoppingCart,'درخواست تأمین')}
    </div>
    {error&&<button type="button" className="btn" onClick={()=>show('locations')}>ابزارهای شناسنامه و محل کالا</button>}
    </>}
   </div>
  </div>;
 }
 return <section className="ck-desk" dir="rtl">
  {/* A role preview has no keeper queue and must never mount its data loader. */}
  {user.profileReview?layout(previewBoard()):<WarehouseDossier wid={warehouse.id} warehouse={warehouse.name} desk={catalog}/>}
  {!dispatch&&office}
 </section>;
}
