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
import {warehouseTarget,stockHistoryTarget} from '@/lib/warehouse-workspace';
import {materialNameKey} from '@/lib/material-identity';
import {WarehouseDossier,type DeskCatalog} from './warehouse-dossier';
import {openWorkflowScan} from './workflow-scan-button';
import {OfficeSales} from './office-sales';
import {CentralWarehouseMenu} from './central-warehouse-menu';
import './central-keeper-desk.css';
import {centralGroups,warehouseAddress,type CentralQueue,type CentralGroup} from '@/lib/central-keeper-view';
import {CentralWorkQueue,deskAreas,workLink} from './central-work-queue';
import {WarehouseStockPanel} from './warehouse-stock-panel';
import {WarehouseHistoryPanel} from './warehouse-history-panel';
import {MaterialFlow} from './material-flow';
import {DeskPhoto} from './central-keeper-photo';

type Props={
 workspace?:string;queue?:CentralQueue;taskError?:string;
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
const titles=['در انتظار تأیید','آمادهٔ ساخت بچ','بچ صادرشده','نیاز به تکمیل','جانمایی‌شده‌ها','همهٔ کالاها','برگشت برای اصلاح','بدون عکس','بدون محل پیش‌فرض','نیمه‌ساخته','محصول نهایی','داغی'];
const stages=[Clock3,Tag,Printer,TriangleAlert];
const fa=(n:number)=>n.toLocaleString('fa-IR');
const normalize=(value:unknown)=>materialNameKey(value).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const places=(m:Material)=>[...new Set([m.location,...m.occupied||[]].filter((l):l is string=>!!l))];

export function CentralKeeperDesk({user,warehouse,workspace,queue,taskError,menus,activeId,onSelect,onNavigate}:Props){
 const [drawer,setDrawer]=useState(false);
 const [mapOpen,setMapOpen]=useState(false);
 const [filter,setFilter]=useState(5),[page,setPage]=useState(0),[query,setQuery]=useState('');
 const term=normalize(query);
 function choose(n:number){
  setMapOpen(false);setPage(0);setFilter(n);setQuery('');setDrawer(false);if(!user.profileReview)onSelect('locations');
 }
 const show=(id:string)=>{setMapOpen(false);setDrawer(false);setFilter(5);setQuery('');setPage(0);onSelect(id)};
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
 const home=!activeId;
 const destination:Record<CentralGroup,string[]>={locations:['locations','stock','counts'],operations:['operations','production','returns'],supply:['supply'],dispatch:['dispatch']};
 const area=centralGroups.find(k=>destination[k].includes(activeId));
 const primary=area?groups.filter(g=>destination[area].includes(g.id)):[];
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
   (m:Material)=>returned.has(m.id),(m:Material)=>!m.photos,(m:Material)=>!m.location,(m:Material)=>m.kind==='semi_finished'
  ];
  const items=data?.catalog||[],current=term?5:filter;
  if(!term&&area==='locations'&&mapOpen)return layout(<RackBrowser configured={data?.locations||[]} items={items} open={select} onFloor={byKey('floor-map')?.run}/>);
  if(!term&&area==='locations'&&(current===10||current===11))return layout(
   <WarehouseStockPanel key={current} demo={false} workspace={workspace} user={user} finishedOnly={current===10} scrapOnly={current===11} openingMode="hidden"
    onOpen={row=>onNavigate('warehouse',warehouseTarget('flow',row.id,'receipts'))}
    onHistory={group=>onNavigate('warehouse',stockHistoryTarget(group))}/>);
  const rows=items.filter(m=>predicates[current]?.(m)&&(!term||
   [m.name,m.code,m.accountingCode,m.legacyCode,m.location,pending.get(m.id)?.location,...m.occupied||[],...m.issuedBins||[],...places(m).map(warehouseAddress)].some(s=>normalize(s).includes(term))));
  const size=10,pages=Math.ceil(rows.length/size),index=Math.max(0,Math.min(page,pages-1));
  const readyBins=rows.reduce((n,m)=>n+(ready.get(m.id)?.locations.length||0),0);
  const openRow=(m:Material,current=term?5:filter)=>{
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
    <div>{loc?.length?loc.flatMap(l=>[<small key={'address:'+l}>{warehouseAddress(l)}</small>,<bdi className="ck-bin" key={l}>{l}</bdi>]):'—'}
     <small>{current===0?job?.location?'پیشنهادی':'بدون تغییر محل':current===1?'بدون بچ آغازین':m.location?'محل ثبت‌شده':m.occupied?.length?'موجودی فیزیکی':'بدون محل ثبت‌شده'}</small>
     {!!m.issuedBins?.length&&<div className="ck-previous-bins">
      <small>محل‌های دارای بچ قبلی</small>
      {m.issuedBins.flatMap(bin=>[<small key={'address:'+bin}>{warehouseAddress(bin)}</small>,<bdi className="ck-bin" key={bin}>{bin}</bdi>])}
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
  if(home&&!term){
   const links=byKey('central-opening');
   const jobRows=(n:number)=>items.filter(predicates[n]).map(m=>({id:m.id,
    label:[m.name,m.code,m.accountingCode,m.legacyCode,pending.get(m.id)?.byName,...places(m)].join(' '),
    waiting:n===0&&!pending.get(m.id)?.canReview,render:()=>openRow(m,n)}));
   return layout(<>
    {error?<p role="alert" className="notice error">{error}</p>:!list?<p role="status">در حال دریافت اطلاعات انبار…</p>:!data?<p role="alert">مسئولیت انبار را دوباره بررسی کنید.</p>:null}
    <CentralWorkQueue workspace={workspace} queue={queue} error={taskError} preview={false}
     pending={jobRows(0)} ready={enabled?jobRows(1):[]} show={show} onNavigate={onNavigate}
     reload={()=>{reload();window.dispatchEvent(new Event('nafasyar-tasks-changed'))}}
     opening={enabled&&<div className="ck-launch"><strong>راه‌اندازی موجودی انبار</strong>
       {shortcut(links,ClipboardPlus)}<button type="button" onClick={()=>choose(3)}>تکمیل جانمایی</button>
       <button type="button" onClick={()=>choose(1)}>بچ‌های آماده صدور</button></div>}/>
   </>);
  }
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
       {rows.slice(index*size,(index+1)*size).map(m=>openRow(m))}</>:<p className="ck-empty">موردی در این فهرست نیست.</p>}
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
 function layout(board:React.ReactNode,_error=false){
  const input=<label className="ck-search"><Search/><input aria-label={user.profileReview?'جست‌وجوی ابزار':'جست‌وجوی کالا و ابزار'} type="search" value={query}
   placeholder={user.profileReview?'نام ابزار…':'نام، کد، نشانی، بچ یا سریال…'} onChange={e=>{setQuery(e.target.value);setPage(0);if(activeId&&area!=='locations')onSelect('')}}/></label>;
  const catalogMode=!!term||area==='locations'||(!area&&!all);
  return <div className="ck-layout">
   <nav aria-label="ابزارهای انبار مرکزی" className={'ck-side'+(drawer?' ck-open':'')}>
    <button type="button" aria-current={home?'page':undefined} onClick={()=>show('')}><House/>میز کار</button>
    {centralGroups.map(id=>{const Icon=icons[id];return <button type="button" key={id} aria-current={id===area?'page':undefined}
     onClick={()=>show(id)}><Icon/>{deskAreas[id]}</button>})}
   </nav>
   <div className="ck-body">
    <div className="ck-bar">
     <button type="button" className="btn ck-toggle" aria-expanded={drawer} onClick={()=>setDrawer(!drawer)}><LayoutGrid/>منو</button>
     <h2>{area?deskAreas[area]:all?'همهٔ ابزارها':'میز کار انبار مرکزی'}</h2>
     {input}
     {!home?<button type="button" className="btn" onClick={()=>show('')}><ArrowRight/>میز کار</button>:
      <button type="button" className="btn" onClick={()=>show('all')}><LayoutGrid/>همهٔ ابزارها</button>}
    </div>
    {term&&!user.profileReview&&byKey('batches')&&<div className="ck-bar"><button type="button" className="btn" onClick={()=>onNavigate('warehouse',warehouseTarget('batch','history:'+JSON.stringify({query:query.trim()}),'batches'))}><History/>جست‌وجوی «{query.trim()}» در بچ‌ها و سریال‌ها</button></div>}
    {!!found.length&&<section className="ck-matches"><h3>ابزارهای پیدا شده</h3>{found.map(t=><button type="button" className="btn" key={t.name} onClick={t.run}>{t.name}</button>)}</section>}
    {all?<div className="ck-directory">{groups.map(directory)}</div>:area==='locations'?<>
      <div className="ck-quick">{byKey('floor-map')&&<button type="button" aria-pressed={mapOpen} onClick={()=>setMapOpen(!mapOpen)}><MapPin/>{mapOpen?'بازگشت به کالاها':'نقشهٔ انبار'}</button>}{shortcut(byKey('central-opening'),ClipboardPlus)}
       {shortcut(byKey('material-stock'),Boxes)}{shortcut(byKey('batches'),History)}</div>
      <div className="ck-bar">
       {byKey('materials')&&<button type="button" onClick={()=>onNavigate('warehouse',warehouseTarget('flow','warehouse-menu:catalog-tools','materials'))}><ClipboardList/>تعریف کالا و ورود گروهی</button>}
       {primary.find(g=>g.id==='counts')?.tools.map(t=><button key={t.name} type="button" onClick={t.run}>{t.name}</button>)}
       <label>فیلتر شناسنامه <select value={filter} onChange={e=>choose(Number(e.target.value))}>{titles.map((t,i)=>(i<10||byKey('material-stock'))&&<option value={i} key={t}>{t}</option>)}</select></label>
      </div>
     </>:area?<><div className="ck-directory">{primary.map(directory)}</div>{area==='dispatch'&&office}</>:null}
    {catalogMode&&board}
   </div>
  </div>;
 }
 function caseView(item:Material,tab:number,reload:()=>void,setTab:(n:number)=>void){
  const target=(key:string)=>byKey(key)?.run;
  const related=queue?.rows.filter(r=>r.source.centralWork?.materialId===item.id||r.source.materialId===item.id||r.source.data?.materialId===item.id||r.source.sourceId===item.id);
  return <>
   {!!related?.length&&<div className="ck-case-tabs"><strong>کارهای باز این کالا</strong>{related.map(r=>
    <button key={r.id} type="button" className="btn" onClick={()=>onNavigate(...workLink(r))}>{r.title}</button>)}</div>}
   {tab===0&&target('materials')&&<MaterialFlow key={item.id} demo={false} embedded initialTab="materials" hideHeading workspace={workspace} centralItemId={item.id}
    onOpen={row=>onNavigate('warehouse',warehouseTarget('flow',row.id,'receipts'))}
    onWarehouseReceipt={mid=>onNavigate('warehouse',warehouseTarget('flow','new-receipt:'+mid,'receipts'))} onSaved={reload}/>}
   {tab===1&&target('material-stock')&&<>
    <div className="ck-case-tabs">{shortcut(byKey('floor-map'),MapPin)}{shortcut(byKey('central-opening'),ClipboardPlus)}
     {shortcut(byKey('move'),PackageOpen)}</div>
    <WarehouseStockPanel materialId={item.id} workspace={workspace} demo={false} user={user} openingMode="hidden"
     onOpen={row=>onNavigate('warehouse',warehouseTarget('flow',row.id,'receipts'))} onHistory={()=>setTab(2)}/>
   </>}
   {tab===2&&target('batches')&&<WarehouseHistoryPanel caseView demo={false} workspace={workspace} initial={{kind:'material',code:item.code}}/>}
  </>;
 }
 return <section className="ck-desk" dir="rtl">
  {/* A role preview has no keeper queue and must never mount its data loader. */}
  {user.profileReview?layout(previewBoard()):<WarehouseDossier wid={warehouse.id} warehouse={warehouse.name} desk={catalog} caseView={caseView}/>}
  {!dispatch&&office}
 </section>;
}

function RackBrowser({configured,items,open,onFloor}:{
 configured:string[];items:Material[];open:(id:string)=>void;onFloor?:()=>void;
}){
 const [aisle,setAisle]=useState(''),[rack,setRack]=useState(''),[picked,setPicked]=useState(''),[search,setSearch]=useState('');
 const bins=new Map<string,Material[]>();
 for(const address of configured)bins.set(address,[]);
 for(const item of items)for(const address of places(item)){
  if(!bins.has(address))bins.set(address,[]);
  bins.get(address)!.push(item);
 }
 const addresses=[...bins.keys()].filter(a=>a.split('-').length===4);
 const parts=addresses.map(a=>a.split('-'));
 const options=(values:string[])=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,'fa',{numeric:true}));
 const aisles=options(parts.map(p=>p[0])),a=aisles.includes(aisle)?aisle:aisles[0];
 const racks=options(parts.filter(p=>p[0]===a).map(p=>p[1])),b=racks.includes(rack)?rack:racks[0];
 const shelves=parts.filter(p=>p[0]===a&&p[1]===b);
 const matches=(m:Material)=>[m.name,m.code,m.legacyCode,m.accountingCode].some(s=>normalize(s).includes(normalize(search)));
 const visible=shelves.map(p=>p.join('-')).filter(l=>!search||bins.get(l)?.some(matches));
 const bin=visible.includes(picked)?picked:visible[0];
 return <section className="ck-board" aria-label="نقشهٔ قفسه‌ها">
  <div className="ck-bar"><h3>قفسه‌ها</h3><button type="button" className="btn" onClick={onFloor}>نقشهٔ کف سالن</button></div>
  {aisles.length?<><div className="ck-bar">
   <label>راهرو <select value={a} onChange={e=>{setAisle(e.target.value);setRack('');setPicked('')}}>{aisles.map(v=><option key={v}>{v}</option>)}</select></label>
   <label>قفسه <select value={b} onChange={e=>{setRack(e.target.value);setPicked('')}}>{racks.map(v=><option key={v}>{v}</option>)}</select></label>
   <input type="search" aria-label="جست‌وجو در قفسه" placeholder="نام یا کد در این قفسه" value={search} onChange={e=>setSearch(e.target.value)}/>
  </div>
  <small>عدد کنار هر خانه، تعداد پرونده‌های دارای محل پیش‌فرض یا موجودی فیزیکی است.</small>
  {options(shelves.map(p=>p[2])).reverse().map(level=>{
   const codes=options(visible.filter(l=>l.split('-')[2]===level));
   return codes.length?<div key={level} className="ck-case-tabs"><b>طبقه {level}</b>{codes.map(l=>
    <button type="button" className="btn" key={l} aria-pressed={l===bin} onClick={()=>setPicked(l)}>
     خانه {l.split('-')[3]} · {fa(bins.get(l)!.length)}
    </button>)}</div>:null;
  })}
  {bin?<div className="ck-bar"><strong>{warehouseAddress(bin)}</strong><bdi>{bin}</bdi>
   {!bins.get(bin)?.length&&<span>پرونده‌ای برای این خانه پیدا نشد.</span>}
   {bins.get(bin)?.filter(matches).map(m=><button type="button" key={m.id} onClick={()=>open(m.id)}>
    {m.name} · <bdi>{m.code}</bdi> · {m.occupied?.includes(bin)?'دارای موجودی فیزیکی':'محل پیش‌فرض'}
   </button>)}</div>:<p>کالایی با این مشخصات در قفسه پیدا نشد.</p>}</>:<p>نشانی قفسه‌ای در فهرست مجاز این انبار وجود ندارد.</p>}
 </section>;
}
