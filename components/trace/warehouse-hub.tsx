'use client';
import {KeeperDossier} from './warehouse-dossier';
import {DuplicateCleanup} from './duplicate-cleanup';
import {WorkflowScanButton} from './workflow-scan-button';
import {WarehouseSupplyPanel} from './warehouse-supply-panel';
import {ProductExits} from './product-exits';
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

export function WarehouseHub({user,records,demo,onSaved,onOpen,onNavigate,targetId='',scanInHeader=false,lineOnly=false,workspace=''}:{workspace?:string;user:Session;records:Row[];demo:boolean;onSaved:()=>void;onOpen:(row:Row)=>void;onNavigate:(section:string,target?:string)=>void;targetId?:string;scanInHeader?:boolean;lineOnly?:boolean}){
 const groups=warehouseNavigation(user),[group,setGroup]=useState(''),[leaf,setLeaf]=useState(''),[focus,setFocus]=useState('');
 const available=Object.entries(groups).filter(([,items])=>items.length);
 useEffect(()=>{
  const target=parseWarehouseTarget(targetId);setLegacyOpen(false);setFocus('');if(target?.source==='flow'&&target.view==='shelving')target.view='receipts';if(target?.source==='sourcing'&&target.view==='supply')target.view='warehouse-supply';
  if(!target){setGroup('');setLeaf('');return;}
  const entries=available.flatMap(([group,items])=>items.map(item=>({group,item})));
  const preferred=target.view==='dispatch'&&['fulfillment','warehouse'].includes(target.source)?'dispatch':target.source==='inventory'&&['material-stock','report','stock'].includes(target.view)?'material-stock':target.source==='after-sales'&&['home:stock','hospital:stock'].includes(target.view)?'material-stock':!target.view&&(target.source==='flow'&&target.target?(records.some(r=>r.id===target.target&&r.kind==='device')?'production':'receipts'):target.source==='inventory'?'material-stock':target.source==='fulfillment'?'dispatch':'');
  const match=(preferred?entries.find(({item})=>item.key===preferred):undefined)||entries.find(({group,item})=>(!target.view.startsWith('operation:')||group==='operations')&&item.source===target.source&&(!target.view||item.view===target.view.replace(/^operation:/,'')));
  if(match){setGroup(match.group);setLeaf(match.item.key);setFocus(target.target);if(target.source==='batch'&&target.target){const row=records.find(row=>row.id===target.target&&row.kind==='batch');if(row)onOpen(row);}}else{setGroup('');setLeaf('');}
 },[targetId]);
 const [legacyOpen,setLegacyOpen]=useState(false);
 const central=!!(user.profileReview?.centralDesk||user.assignedWorkspaces?.some(w=>w.id===workspace&&w.centralDesk));
 const choices=groups[group]||[],active=choices.find(item=>item.key===leaf),taskOverview=group==='tasks'&&!leaf;
 useEffect(()=>{
  if(!user.isAdmin||active?.key!=='warehouses'||window.location.hash&&window.location.hash!=='#warehouse-settings')return;
  window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search+'#warehouse-settings');
  return ()=>{if(window.location.hash==='#warehouse-settings')window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);};
 },[active?.key,user.isAdmin]);
 const allowCleanup=!demo&&user.isAdmin&&!user.rolePreview&&!user.profileReview;
 const menuItems:[string,string][]=available.map(([key])=>[key,warehouseGroupTitles[key]]);
 if(allowCleanup)menuItems.push(['duplicate-cleanup','حذف شناسنامه‌های تکراری']);
 const openGroup=(key:string)=>{if(key==='duplicate-cleanup'&&allowCleanup){setGroup(key);setFocus('');setLeaf('');return;}if(!groups[key]?.length)return false;setGroup(key);setFocus('');setLeaf(key!=='tasks'&&groups[key].length===1?groups[key][0].key:'');};
 function render(item:WarehouseEntry,receiptLaunch?:number){
  const key=item.key+focus;
  if(item.source==='warehouse'&&item.view==='floor-map')return <WarehouseFloorPanel key={workspace} workspace={workspace}/>;
  if(item.source==='sourcing')return <WarehouseSupplyPanel key={key} demo={demo} initialId={focus.startsWith('warehouse-menu:')?'':focus} initialView={focus==='warehouse-menu:direct'?'direct':focus==='warehouse-menu:history'?'history':'open'} onNavigate={onNavigate}/>;
  if((item.source==='flow'||item.source==='warehouse')&&item.view==='stock')return <WarehouseStockPanel key={key+String(lineOnly)+workspace} workspace={workspace} openingMode={central?(focus==='warehouse-menu:central-opening'?'only':'hidden'):'inline'} lineOnly={lineOnly} user={user} demo={demo} onOpen={onOpen} onHistory={g=>onNavigate('warehouse',stockHistoryTarget(g))}/>;
  if(item.source==='flow'){
   const tools=<MaterialFlow key={key+workspace} workspace={workspace} lineRequests={lineOnly&&item.view==='requests'} hideHeading={!lineOnly||item.view!=='requests'} receiptLaunch={receiptLaunch} initialTab={item.view==='nonconforming'?'requests':item.view} initialAction={item.view==='nonconforming'?'reject':undefined} embedded catalogLocationsOnly={focus==='warehouse-menu:locations'} initialReceiptFilter={focus==='warehouse-menu:shelving'?'awaiting_warehouse':undefined} onWarehouseReceipt={item.view==='materials'?(mid=>onNavigate('warehouse',warehouseTarget('flow','new-receipt:'+mid,'receipts'))):undefined} targetId={focus.startsWith('warehouse-menu:')?'':focus} demo={demo} onSaved={onSaved} onOpen={onOpen}/>;
   if(item.view==='materials'&&!focus&&!demo&&!user.isAdmin&&!user.rolePreview&&!user.profileReview&&
    (workspace||user.permissions.warehouseResponsibilities?.some(r=>r.role==='inventory'))){
    return <><KeeperDossier/><details className="panel"><summary>تعریف کالا، ویرایش اطلاعات پایه و ورود گروهی</summary>{tools}</details></>;
   }
   return tools;
  }
  if(item.source==='inventory')return <ProductionPanel key={key} embedded stockMode={item.view as 'report'|'transfer'|'opening'} view="stock" records={records} user={user} demo={demo} onSaved={onSaved}/>;
  if(central&&item.source==='fulfillment'&&item.view==='sales'&&focus.startsWith('device-passport:'))
   return <WarehouseStockPanel key={workspace+focus} deviceId={focus.slice('device-passport:'.length)} workspace={workspace} finishedOnly openingMode="hidden" user={user} demo={demo} onOpen={onOpen}/>;
  if(workspace&&item.source==='fulfillment'&&item.view==='sales'&&!focus)return <WarehouseStockPanel key={key+workspace} workspace={workspace} finishedOnly openingMode={central?'hidden':'inline'} user={user} demo={demo} onOpen={onOpen}/>;
  if(item.source==='fulfillment')return <FulfillmentPanel key={key+workspace} workspace={workspace} embedded initialTab={item.view} handoffId={item.view==='handoff-receive'&&!focus.startsWith('device-handoff:')?focus:''} handoffDeviceId={item.view==='handoff-receive'&&focus.startsWith('device-handoff:')?focus.slice('device-handoff:'.length):''} demo={demo} onSaved={onSaved}/>;
  if(item.source==='batch')return <WarehouseHistoryPanel key={key+workspace} workspace={workspace} demo={demo} initial={parseStockHistory(focus)}/>;
  if(item.source==='sales')return <WarehouseReturnsPanel key={key} demo={demo} onSaved={onSaved}/>;
  if(item.source==='after-sales'){const [domain,tab]=item.view.split(':');return <AfterSalesPanel key={key} embedded initialTab={tab} demo={demo} user={user} domain={domain} onNavigate={onNavigate}/>;}
  if(item.source==='build-projects')return <BuildProjectsPanel key={key} warehouseOnly initialTab="materials" onNavigate={onNavigate} demo={demo} targetId={focus}/>;
  return null;
 }
 // One destination for the central count. Keep the separately authorized quarantine workflow available.
 if(central&&active&&['material-stock','batches','finished-stock'].includes(active.key)){
  const opening=active.key==='material-stock'&&focus==='warehouse-menu:central-opening';
  const legacy=opening&&groups.settings?.find(item=>item.key==='opening');
  const title=opening?'ثبت موجودی آغازین':active.key==='batches'?'گردش کالا':'موجودی انبار';
  return <ProgramWorkspace programId="warehouse" direct title={title}>
   <h2>{title}</h2>
   {render(active)}
   {legacy&&<details className="panel inside" key={workspace} onToggle={e=>{if(e.currentTarget.open)setLegacyOpen(true)}}>
    <summary>ورود به قرنطینه و اصلاح سوابق قبلی</summary>
    {legacyOpen&&render(legacy)}
   </details>}
  </ProgramWorkspace>;
 }
 // Keep the line keeper in the selected process, including its workspace and stock history.
 if(lineOnly && active?.source==='flow' && ['requests','stock'].includes(active.view)){
  const target=parseWarehouseTarget(targetId);
  if(target?.source===active.source && target.view===active.view && target.target===focus)
   return <ProgramWorkspace programId="warehouse" direct title="انبار خط تولید">{render(active)}</ProgramWorkspace>;
 }
 if(active?.source==='flow'&&active.view==='requests'&&focus&&parseWarehouseTarget(targetId)?.target===focus){
  return <ProgramWorkspace programId="warehouse" title="انبار" direct>
   <MaterialFlow key={'request:'+focus+workspace} workspace={workspace} initialTab="requests" embedded targetId={focus} demo={demo} onSaved={onSaved} onOpen={onOpen}/>
  </ProgramWorkspace>;
 }
 return <ProgramWorkspace programId="warehouse" title="انبار" direct={!!active&&!!targetId}>
  {allowCleanup&&group==='duplicate-cleanup'&&<DuplicateCleanup/>}
  {!demo&&!group&&!scanInHeader&&<WorkflowScanButton/>}<SubprogramNavigation showLabel={false} items={menuItems} value={group} onChange={openGroup}/>
  {group&&group!=='duplicate-cleanup'&&<ProgramWorkspace key={group+(active||taskOverview?'leaf':'menu')} programId={'warehouse-'+group} title={warehouseGroupTitles[group]} direct={group==='operations'||!!active||taskOverview}>
   {group!=='operations'&&group!=='dispatch'&&!taskOverview&&<SubprogramNavigation showLabel={false} items={choices.map(item=>[item.key,item.title])} value={leaf} onChange={key=>{if(!choices.some(item=>item.key===key))return false;setLeaf(key);setFocus('');}}/>}
   <nav className="warehouse-page-path" aria-label="مسیر صفحه انبار" dir="rtl"><ol>{['انبار',warehouseGroupTitles[group],...(active&&active.title!==warehouseGroupTitles[group]?[active.title]:[])].map((title,index,path)=><li key={index}>{index>0&&<span className="warehouse-page-path__separator" aria-hidden="true">←</span>}<span aria-current={index===path.length-1?'page':undefined}>{title}</span></li>)}</ol></nav>
   {group==='tasks'&&!demo&&<div className="tools">
    <button data-pair-open="warehouse-hub:98e4e07f015b" type="button" className="btn" onClick={()=>onNavigate('tasks','inbox')}>پیام‌های مستقیم کاربران</button>
   </div>}
   {taskOverview&&<>{choices.map(item=><div data-pair-row={JSON.stringify(item.key)} key={item.key}>{render(item)}</div>)}</>}
   {group==='operations'&&<WarehouseOperations key={leaf+focus+workspace} workspace={workspace} entries={choices} initial={active} renderSource={render} demo={demo} onSaved={onSaved}/>}
   {group==='dispatch'&&<WarehouseDispatchPanel central={central} key={focus+workspace} workspace={workspace} targetId={focus} demo={demo} user={user} onSaved={onSaved} onNavigate={onNavigate}/>}
   {!demo&&user.isAdmin&&active?.key==='warehouses'&&<ProductExits user={user} onSaved={onSaved}/>}
   {group!=='operations'&&group!=='dispatch'&&active&&render(active)}
  </ProgramWorkspace>}
  {!available.length&&<p className="notice">برای این حساب کار مجازی در انبار تعریف نشده است.</p>}
 </ProgramWorkspace>;
}
