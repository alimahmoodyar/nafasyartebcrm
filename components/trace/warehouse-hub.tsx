'use client';
import {materialNameKey} from '@/lib/material-identity';
import {WorkflowScanButton} from './workflow-scan-button';
import {WarehouseSupplyPanel} from './warehouse-supply-panel';
import {WarehouseDispatchPanel} from './warehouse-dispatch-panel';
import {WarehouseHistoryPanel} from './warehouse-history-panel';
import {WarehouseOperations} from './warehouse-operations';
import {useEffect,useState} from 'react';
import type {Session} from '@/lib/permissions';
import type {Row} from '@/lib/model';
import {warehouseNavigation} from '@/lib/navigation-access';
import {warehouseGroupTitles,warehouseTarget,parseWarehouseTarget,stockHistoryTarget,parseStockHistory,type WarehouseEntry} from '@/lib/warehouse-workspace';
import {ProgramWorkspace,SubprogramNavigation} from './program-workspace';
import {MaterialFlow} from './material-flow';
import {ProductionPanel} from './production-panel';
import {FulfillmentPanel} from './fulfillment-panel';
import {AfterSalesPanel} from './after-sales-panel';
import {WarehouseReturnsPanel} from './warehouse-returns-panel';
import {BuildProjectsPanel} from './build-projects-panel';
import {WarehouseStockPanel} from './warehouse-stock-panel';
import {WarehouseFloorPanel} from './warehouse-floor-map';

function MaterialAudit(){
 const [report,setReport]=useState<import('@/lib/material-duplicate-report').MaterialAuditResult|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState('');
 const [page,setPage]=useState(0),[filter,setFilter]=useState('');
 async function read(){
  setPage(0);setFilter('');
  if(busy)return;
  setBusy(true);setError('');setReport(null);setQuery('');
  try{
   const res=await fetch('/api/material-import?audit=duplicates',{cache:'no-store'});
   const value=await res.json() as import('@/lib/material-duplicate-report').MaterialAuditResult&{error?:string};
   if(!res.ok||value.schema!=='hamnafas-material-audit-v1')throw Error(value.error||'گزارش آماده نشد.');
   setReport(value);
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 function download(){
  if(!report)return;
  const href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json;charset=utf-8'}));
  const link=document.createElement('a');link.download='hamnafas-material-audit-'+report.asOf.slice(0,10)+'.json';link.href=href;link.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
 }
 const key=materialNameKey(query);
 const sources:Record<string,string>={material_import:'اکسل کالا',material_accounting_import:'اکسل حسابداری',service_part_import:'قطعات خدمات',import_unspecified:'ورود گروهی با منشأ نامشخص'};
 const categories=['نام و حسابداری مشترک','کد حسابداری مشترک','نام مشترک','کد داخلی مشترک'];
 const lookup=new Map(report?.materials.map(row=>[row.id,row] as const));
 const groups=report?[report.byBoth,report.byAccounting,report.byName,report.byCode].flatMap((list,index)=>
  filter&&filter!==categories[index]?[]:list.map(g=>({label:categories[index],rows:g.ids.map(id=>lookup.get(id)!)}))
 ).filter(g=>g.rows.some(row=>[row.name,row.code,row.accountingCode].some(value=>materialNameKey(value).includes(key)))):[];
 return <details className="panel" dir="rtl">
  <summary>گزارش کالاهای تکراری</summary>
  <p>نام یکسان، کد حسابداری مشترک یا کد داخلی مشترک در شناسنامه‌های فعال و بایگانی بررسی می‌شود. هیچ کالایی تغییر نمی‌کند.</p>
  <div className="tools"><button type="button" className="btn primary" disabled={busy} onClick={read}>{busy?'در حال بررسی…':report?'تازه‌سازی گزارش':'تهیه گزارش'}</button>
  {report&&<button type="button" className="btn" onClick={download}>دانلود گزارش برای بررسی (JSON)</button>}</div>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {report&&<>
   <p role="status">از {report.total} شناسنامه، {report.affected} مورد نیازمند بررسی است. تعداد گروه‌ها بر اساس نام {report.groupCounts.name}، کد حسابداری {report.groupCounts.accounting} و کد داخلی {report.groupCounts.internal} است.</p>
   <p>{report.missingAccounting} شناسنامه کد حسابداری ندارد. کد خالی تکراری محسوب نمی‌شود.</p>
   <p>در {report.groupCounts.both} گروه، نام و کد حسابداری هر دو مشترک‌اند. گروه‌ها هم‌پوشانی دارند. تعداد شناسنامه‌های مشکوک بدون تکرار محاسبه شده است.</p>
   <div className="tools">
    <label>نوع شباهت<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}><option value="">همهٔ گروه‌ها</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>جست‌وجو در گروه‌ها با نام یا کد<input value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
   </div>
   <p>{groups.length} گروه · خروجی دانلودی شامل تمام گروه‌هاست. یکسان بودن نام به‌تنهایی دلیل ادغام نیست.</p>
   {groups.slice(page*10,page*10+10).map(g=><details key={g.label+g.rows[0].id} className="flow-card">
    <summary>{g.label} · {g.rows[0].name} · {g.rows.length} شناسنامه</summary>
    {g.rows.map(row=><article key={row.id} className="flow-card">
     <strong>{row.name} {row.archived?'(بایگانی)':''}</strong>
     <p>کد هم‌نفس <bdi>{row.code}</bdi> · حسابداری <bdi>{row.accountingCode||'ندارد'}</bdi> · {row.unit}</p>
     <p>{sources[row.origin]||'منشأ نامشخص'} · ثبت {new Date(row.created).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</p>
     <small>عکس {row.photos} · محل ثبت‌شده {row.locations} · بچ {row.batches} · اتصال تأمین‌کننده {row.supplierLinks} · نسخه‌های فهرست مواد {row.bomVersions}</small>
    </article>)}
   </details>)}
   {groups.length>10&&<div className="tools">
    <button className="btn" type="button" disabled={!page} onClick={()=>setPage(page-1)}>قبلی</button>
    <span>صفحه {page+1} از {Math.ceil(groups.length/10)}</span>
    <button className="btn" type="button" disabled={(page+1)*10>=groups.length} onClick={()=>setPage(page+1)}>بعدی</button>
   </div>}
  </>}
 </details>;
}
export function WarehouseHub({user,records,demo,onSaved,onOpen,onNavigate,targetId='',scanInHeader=false,lineOnly=false,workspace=''}:{workspace?:string;user:Session;records:Row[];demo:boolean;onSaved:()=>void;onOpen:(row:Row)=>void;onNavigate:(section:string,target?:string)=>void;targetId?:string;scanInHeader?:boolean;lineOnly?:boolean}){
 const groups=warehouseNavigation(user),[group,setGroup]=useState(''),[leaf,setLeaf]=useState(''),[focus,setFocus]=useState('');
 const available=Object.entries(groups).filter(([,items])=>items.length);
 useEffect(()=>{
  const target=parseWarehouseTarget(targetId);setFocus('');if(target?.source==='flow'&&target.view==='shelving')target.view='receipts';if(target?.source==='sourcing'&&target.view==='supply')target.view='warehouse-supply';
  if(!target){setGroup('');setLeaf('');return;}
  const entries=available.flatMap(([group,items])=>items.map(item=>({group,item})));
  const preferred=target.source==='inventory'&&['material-stock','report','stock'].includes(target.view)?'material-stock':target.source==='after-sales'&&['home:stock','hospital:stock'].includes(target.view)?'material-stock':!target.view&&(target.source==='flow'&&target.target?(records.some(r=>r.id===target.target&&r.kind==='device')?'production':'receipts'):target.source==='inventory'?'material-stock':target.source==='fulfillment'?'dispatch':'');
  const match=(preferred?entries.find(({item})=>item.key===preferred):undefined)||entries.find(({group,item})=>(!target.view.startsWith('operation:')||group==='operations')&&item.source===target.source&&(!target.view||item.view===target.view.replace(/^operation:/,'')));
  if(match){setGroup(match.group);setLeaf(match.item.key);setFocus(target.target);if(target.source==='batch'&&target.target){const row=records.find(row=>row.id===target.target&&row.kind==='batch');if(row)onOpen(row);}}else{setGroup('');setLeaf('');}
 },[targetId]);
 const choices=groups[group]||[],active=choices.find(item=>item.key===leaf),taskOverview=group==='tasks'&&!leaf;
 useEffect(()=>{
  if(!user.isAdmin||active?.key!=='warehouses'||window.location.hash&&window.location.hash!=='#warehouse-settings')return;
  window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search+'#warehouse-settings');
  return ()=>{if(window.location.hash==='#warehouse-settings')window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);};
 },[active?.key,user.isAdmin]);
 const openGroup=(key:string)=>{if(!groups[key]?.length)return false;setGroup(key);setFocus('');setLeaf(key!=='tasks'&&groups[key].length===1?groups[key][0].key:'');};
 function render(item:WarehouseEntry,receiptLaunch?:number){
  const key=item.key+focus;
  if(item.source==='warehouse'&&item.view==='floor-map')return <WarehouseFloorPanel key={workspace} workspace={workspace}/>;
  if(item.source==='sourcing')return <WarehouseSupplyPanel key={key} demo={demo} initialId={focus.startsWith('warehouse-menu:')?'':focus} initialView={focus==='warehouse-menu:direct'?'direct':focus==='warehouse-menu:history'?'history':'open'} onNavigate={onNavigate}/>;
  if((item.source==='flow'||item.source==='warehouse')&&item.view==='stock')return <WarehouseStockPanel key={key+String(lineOnly)+workspace} workspace={workspace} lineOnly={lineOnly} user={user} demo={demo} onOpen={onOpen} onHistory={g=>onNavigate('warehouse',stockHistoryTarget(g))}/>;
  if(item.source==='flow')return <MaterialFlow key={key+workspace} workspace={workspace} hideHeading receiptLaunch={receiptLaunch} initialTab={item.view==='nonconforming'?'requests':item.view} initialAction={item.view==='nonconforming'?'reject':undefined} embedded catalogLocationsOnly={focus==='warehouse-menu:locations'} initialReceiptFilter={focus==='warehouse-menu:shelving'?'awaiting_warehouse':undefined} onWarehouseReceipt={item.view==='materials'?(mid=>onNavigate('warehouse',warehouseTarget('flow','new-receipt:'+mid,'receipts'))):undefined} targetId={focus.startsWith('warehouse-menu:')?'':focus} demo={demo} onSaved={onSaved} onOpen={onOpen}/>;
  if(item.source==='inventory')return <ProductionPanel key={key} embedded stockMode={item.view as 'report'|'transfer'|'opening'} view="stock" records={records} user={user} demo={demo} onSaved={onSaved}/>;
  if(workspace&&item.source==='fulfillment'&&item.view==='sales'&&!focus)return <WarehouseStockPanel key={key+workspace} workspace={workspace} finishedOnly user={user} demo={demo} onOpen={onOpen}/>;
  if(item.source==='fulfillment')return <FulfillmentPanel key={key+workspace} workspace={workspace} embedded initialTab={item.view} handoffId={item.view==='handoff-receive'&&!focus.startsWith('device-handoff:')?focus:''} handoffDeviceId={item.view==='handoff-receive'&&focus.startsWith('device-handoff:')?focus.slice('device-handoff:'.length):''} demo={demo} onSaved={onSaved}/>;
  if(item.source==='batch')return <WarehouseHistoryPanel key={key+workspace} workspace={workspace} demo={demo} initial={parseStockHistory(focus)}/>;
  if(item.source==='sales')return <WarehouseReturnsPanel key={key} demo={demo} onSaved={onSaved}/>;
  if(item.source==='after-sales'){const [domain,tab]=item.view.split(':');return <AfterSalesPanel key={key} embedded initialTab={tab} demo={demo} user={user} domain={domain} onNavigate={onNavigate}/>;}
  if(item.source==='build-projects')return <BuildProjectsPanel key={key} warehouseOnly initialTab="materials" onNavigate={onNavigate} demo={demo} targetId={focus}/>;
  return null;
 }
 if(active?.source==='flow'&&active.view==='requests'&&focus&&parseWarehouseTarget(targetId)?.target===focus){
  return <ProgramWorkspace programId="warehouse" title="انبار" direct>
   <MaterialFlow key={'request:'+focus+workspace} workspace={workspace} initialTab="requests" embedded targetId={focus} demo={demo} onSaved={onSaved} onOpen={onOpen}/>
  </ProgramWorkspace>;
 }
 return <ProgramWorkspace programId="warehouse" title="انبار" direct={!!active&&!!targetId}>
  {!demo&&!group&&user.isAdmin&&!user.rolePreview&&!user.profileReview&&<MaterialAudit/>}
  {!demo&&!group&&!scanInHeader&&<WorkflowScanButton/>}<SubprogramNavigation showLabel={false} items={available.map(([key])=>[key,warehouseGroupTitles[key]])} value={group} onChange={openGroup}/>
  {group&&<ProgramWorkspace key={group+(active||taskOverview?'leaf':'menu')} programId={'warehouse-'+group} title={warehouseGroupTitles[group]} direct={group==='operations'||!!active||taskOverview}>
   {group!=='operations'&&group!=='dispatch'&&!taskOverview&&<SubprogramNavigation showLabel={false} items={choices.map(item=>[item.key,item.title])} value={leaf} onChange={key=>{if(!choices.some(item=>item.key===key))return false;setLeaf(key);setFocus('');}}/>}
   <nav className="warehouse-page-path" aria-label="مسیر صفحه انبار" dir="rtl"><ol>{['انبار',warehouseGroupTitles[group],...(active&&active.title!==warehouseGroupTitles[group]?[active.title]:[])].map((title,index,path)=><li key={index}>{index>0&&<span className="warehouse-page-path__separator" aria-hidden="true">←</span>}<span aria-current={index===path.length-1?'page':undefined}>{title}</span></li>)}</ol></nav>
   {group==='tasks'&&!demo&&<div className="tools">
    <button data-pair-open="warehouse-hub:98e4e07f015b" type="button" className="btn" onClick={()=>onNavigate('tasks','inbox')}>پیام‌های مستقیم کاربران</button>
   </div>}
   {taskOverview&&<>{choices.map(item=><div data-pair-row={JSON.stringify(item.key)} key={item.key}>{render(item)}</div>)}</>}
   {group==='operations'&&<WarehouseOperations key={leaf+focus+workspace} workspace={workspace} entries={choices} initial={active} renderSource={render} demo={demo} onSaved={onSaved}/>}
   {group==='dispatch'&&<WarehouseDispatchPanel key={focus+workspace} workspace={workspace} targetId={focus} demo={demo} user={user} onSaved={onSaved} onNavigate={onNavigate}/>}
   {group!=='operations'&&group!=='dispatch'&&active&&render(active)}
  </ProgramWorkspace>}
  {!available.length&&<p className="notice">برای این حساب کار مجازی در انبار تعریف نشده است.</p>}
 </ProgramWorkspace>;
}
