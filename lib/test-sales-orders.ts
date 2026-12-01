import {AccessError,requireAdmin} from './authorization';
import {digest} from './password-auth';
import {localDay} from './persian-date';
import {salesLock} from './sales';
import {salesLateOrderReportSummary,salesOrderReportSummary} from './sales-monitor-contract';
import {trainingContext} from './training-context';

const action='cleanup_test_sales_orders';
const openStates=['submitted','sales_approved','credit_review','approved'];
const states=JSON.stringify(openStates);
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=200;
const unavailable=(message:string):never=>{throw new AccessError(message,409);};
const representativeScope="type='sales_agent' AND COALESCE(NULLIF(json_extract(data,'$.kind'),''),'representative')='representative' AND json_extract(data,'$.profileTestOwner') IS NULL";
type FlowRow={id:string;type:string;data:string;revision:number;created:string};
type Revision={id:string;revision:number};
type Selection={agentId:string;orderIds:string[]};

export async function testOrderAdmin(){
 const user=await requireAdmin();
 if(user.profileReview||user.rolePreview||trainingContext.getStore())throw new AccessError('با حساب اصلی مدیر سامانه وارد شوید.',403);
 return user;
}

async function representative(db:D1Database,id:string){
 const row=await db.prepare("SELECT id,revision,json_extract(data,'$.name') AS name FROM flow_entities WHERE id=? AND "+representativeScope).bind(id).first<Revision&{name:string}>();
 if(!row)throw new AccessError('پروندهٔ نمایندهٔ فروش پیدا نشد.',404);
 return row;
}

function presentOrder(row:FlowRow){
 const order=JSON.parse(row.data);
 const lines=(order.lines||[]) as {name?:string;productId:string;quantity:number}[];
 return {id:row.id,code:order.code||row.id,created:row.created,state:order.state,amount:order.amount||'0',reference:order.customerReference||'',
  lines:lines.map(line=>({name:line.name||line.productId,quantity:line.quantity})),
  invoiced:!!order.invoiceId,channel:order.submission?.channel||''};
}

export async function testSalesOrders(db:D1Database,query:URLSearchParams){
 const id=query.get('agent')||'',term=(query.get('q')||'').trim();
 if(term.length>120||id&&!validId(id))throw new AccessError('نام یا شناسهٔ نماینده معتبر نیست.',400);
 if(!id){
  if(!term)return {agents:[]};
  const rows=await db.prepare("SELECT id,json_extract(data,'$.name') AS name,json_extract(data,'$.city') AS city FROM flow_entities WHERE "+representativeScope+
   " AND (instr(json_extract(data,'$.name'),?)>0 OR id=?) ORDER BY name,id LIMIT 30").bind(term,term).all<{id:string;name:string;city:string|null}>();
  return {agents:rows.results};
 }
 const agent=await representative(db,id);
 const orders=await db.prepare("SELECT * FROM flow_entities WHERE type='sales_order' AND json_extract(data,'$.agentId')=? AND json_extract(data,'$.state') IN (SELECT value FROM json_each(?)) ORDER BY created DESC,id").bind(id,states).all<FlowRow>();
 return {agent,orders:orders.results.map(presentOrder)};
}

export function testOrderSelection(body:Record<string,unknown>):Selection{
 const {agentId,orderIds}=body;
 if(!validId(agentId)||!Array.isArray(orderIds)||!orderIds.length||orderIds.length>20||
    orderIds.some(id=>!validId(id))||new Set(orderIds).size!==orderIds.length)
  throw new AccessError('نماینده و سفارش‌های مدنظر را انتخاب کنید.',400);
 return {agentId,orderIds:[...orderIds].sort()};
}

// Exact JSON references distinguish operational links from report projections.
const relatedFlow=`
 SELECT f.id,f.type,f.revision,target.value AS reference,coalesce(ref.fullkey,'invalid-json') AS path
 FROM flow_entities f CROSS JOIN json_each(?) target
 LEFT JOIN json_tree(CASE WHEN instr(f.data,json_quote(target.value))>0 AND json_valid(f.data) THEN f.data ELSE '{}' END) ref
  ON ref.atom=target.value
 WHERE f.id NOT IN (SELECT value FROM json_each(?))
  AND (ref.atom IS NOT NULL OR (instr(f.data,json_quote(target.value))>0 AND NOT json_valid(f.data)))
`;
type Link=Revision&{type:string;reference:string;path:string};
const dependencyLabels:Record<string,string>={sales_invoice:'فاکتور فروش',sales_payment:'پرداخت',sales_proforma_document:'پیش‌فاکتور صادرشده',build_intake:'پروندهٔ تولید',sale:'ارسال یا تحویل',sales_alert:'هشدار فروش'};
const relatedEconomic=`
 SELECT e.id FROM economic_events e
 WHERE e.source_id IN (SELECT value FROM json_each(?))
 OR EXISTS (SELECT 1 FROM json_each(?) target
            WHERE instr(e.payload,json_quote(target.value))>0
            AND (NOT json_valid(e.payload) OR EXISTS (SELECT 1 FROM json_tree(CASE WHEN json_valid(e.payload) THEN e.payload ELSE '{}' END) ref WHERE ref.atom=target.value)))
`;
const taskSources=`(CASE WHEN json_valid(data) THEN json_extract(data,'$.sourceId') END IN (SELECT value FROM json_each(?))
 OR CASE WHEN json_valid(data) THEN json_extract(data,'$.salesAlertId') END IN (SELECT value FROM json_each(?)))`;
const sourceTasks=`
 SELECT id,revision,template_id,data FROM duty_runs
 WHERE ${taskSources}
 ORDER BY id
`;
const attachedTaskFiles="SELECT id FROM duty_files WHERE task_id IN (SELECT value FROM json_each(?))";
const activeCounts=`
 SELECT id FROM flow_entities WHERE type='inventory_count'
 AND json_extract(data,'$.kind')='annual'
 AND json_extract(data,'$.state') IN ('counting','review','awaiting_reopen')
 AND json_extract(data,'$.warehouseId') IN (SELECT value FROM json_each(?))
`;
const revisions=(rows:Revision[])=>rows.map(({id,revision})=>({id,revision})).sort((a,b)=>a.id.localeCompare(b.id));
const selectIds="SELECT value FROM json_each(?)";

type OrderTotals={newOrders:number;newOrderAmount:string;invoices:number};
type ReportData={
 start:string;end:string;previousStart:string;previousEnd:string;yearAgoStart?:string;yearAgoEnd?:string;
 current:OrderTotals;previous:OrderTotals;yearAgo?:OrderTotals|null;
 byAgent:(OrderTotals&{id:string})[];pipeline:{orderId:string;amount:string;late:boolean}[];
 summary:string[];totals:{overdue:string};priority?:{id:string}[];
};
function correctReport(row:FlowRow,orders:FlowRow[],agentId:string,alertIds:Set<string>){
 const report=JSON.parse(row.data) as ReportData;
 const oldSummary=Array.isArray(report.summary)?report.summary:[];
 if(!Array.isArray(report.pipeline)||!Array.isArray(report.byAgent)||!report.current||!report.previous)
  unavailable('ساختار گزارش قدیمی فروش برای اصلاح خودکار کافی نیست. شناسهٔ گزارش '+row.id);
 const remainingAlerts=Array.isArray(report.priority)?report.priority.filter(item=>!alertIds.has(item.id)):null;
 const prioritySummary=remainingAlerts&&remainingAlerts.length!==report.priority?.length
  ?remainingAlerts.length?remainingAlerts.length.toLocaleString('fa-IR')+' مورد اولویت‌دار برای پیگیری مدیر مشخص شده است.':'هشدار باز در داده‌های بررسی‌شده ثبت نشده است.'
  :null;
 const overdue=report.totals?.overdue;
 const lateSummary=typeof overdue==='string'?salesLateOrderReportSummary(overdue,report.pipeline.filter(entry=>entry.late&&!orders.some(order=>order.id===entry.orderId)).length):null;
 const projected=new Map(report.pipeline.map(entry=>[entry.orderId,entry.amount]));
 const removed=orders.flatMap(order=>projected.has(order.id)?[{id:order.id,day:localDay(order.created),amount:projected.get(order.id)!}]:[]);
 const subtract=(totals:OrderTotals,start:string,end:string)=>{
  if(!Number.isSafeInteger(totals.newOrders)||!/^\d+$/.test(totals.newOrderAmount)||removed.some(item=>!/^\d+$/.test(item.amount)))
   unavailable('مبلغ یا تعداد سفارش در گزارش فروش معتبر نیست. شناسهٔ گزارش '+row.id);
  for(const entry of removed.filter(item=>item.day>=start&&item.day<=end)){
   totals.newOrders--;
   totals.newOrderAmount=String(BigInt(totals.newOrderAmount)-BigInt(entry.amount));
  }
  if(totals.newOrders<0||BigInt(totals.newOrderAmount)<0)unavailable('شمار سفارش‌های گزارش فروش با ردیف‌های آن تطبیق ندارد. شناسهٔ گزارش '+row.id);
 };
 subtract(report.current,report.start,report.end);
 subtract(report.previous,report.previousStart,report.previousEnd);
 if(report.yearAgo&&report.yearAgoStart&&report.yearAgoEnd)subtract(report.yearAgo,report.yearAgoStart,report.yearAgoEnd);
 const agent=report.byAgent.find(item=>item.id===agentId);
 if(agent)subtract(agent,report.start,report.end);
 const summary=[...oldSummary];
 const orderSummary=salesOrderReportSummary(report.start,report.end,report.current.newOrders,report.current.invoices);
 if(summary.length>0)summary[0]=orderSummary;
 if(summary.length>2&&lateSummary!==null)summary[2]=lateSummary;
 if(summary.length>3&&prioritySummary!==null)summary[3]=prioritySummary;
 const counts=({newOrders,newOrderAmount}:OrderTotals)=>({newOrders,newOrderAmount});
 return {id:row.id,revision:row.revision,totals:{current:counts(report.current),previous:counts(report.previous),...(report.yearAgo?{yearAgo:counts(report.yearAgo)}:{})},
  agent:agent?{id:agent.id,...counts(agent)}:null,oldOrderSummary:oldSummary[0]||null,oldLateSummary:oldSummary[2]||null,oldPrioritySummary:oldSummary[3]||null,prioritySummary,
  summary,orderSummary,lateSummary};
}

async function cleanupPlan(db:D1Database,selection:Selection){
 const {agentId,orderIds}=selection, ids=JSON.stringify(orderIds);
 const agent=await representative(db,agentId);
 const orders=(await db.prepare("SELECT * FROM flow_entities WHERE type='sales_order' AND id IN ("+selectIds+") ORDER BY id").bind(ids).all<FlowRow>()).results;
 if(orders.length!==orderIds.length)unavailable('حداقل یکی از سفارش‌ها تغییر کرده یا پاک شده است. فهرست را تازه کنید.');
 for(const row of orders){
  const order=JSON.parse(row.data);
  if(order.agentId!==agentId)unavailable('همهٔ سفارش‌ها باید متعلق به نمایندهٔ انتخاب‌شده باشند.');
  if(!openStates.includes(order.state)||order.invoiceId||order.leadId)
   unavailable('سفارش '+(order.code||row.id)+' به مرحلهٔ دیگری رسیده یا فاکتور یا سرنخ متصل دارد. ابتدا همان پرونده را تعیین تکلیف کنید.');
 }
 const sales=(await db.prepare("SELECT * FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId') IN ("+selectIds+") ORDER BY id").bind(ids).all<FlowRow>()).results;
 const deviceSales=new Map<string,string>();
 for(const sale of sales){
  const data=JSON.parse(sale.data);
  if(!sale.id.startsWith(data.salesOrderId+':secured:')||data.salesAgentId!==agentId||
     data.state!=='reserved'||data.invoiceId||data.transportId||data.replacementReturnId||data.handedOverDeviceIds?.length||
     !Array.isArray(data.deviceIds)||data.deviceIds.length!==data.count)
   unavailable('یکی از سفارش‌ها به ارسال، تحویل یا گردش دیگری وصل شده است.');
  for(const id of data.deviceIds){
   if(!validId(id)||deviceSales.has(id))unavailable('رزرو سریال‌ها با سفارش تطبیق ندارد.');
   deviceSales.set(id,sale.id);
  }
 }
 const deviceIds=JSON.stringify([...deviceSales.keys()]);
 const builds=(await db.prepare("SELECT f.* FROM flow_entities f JOIN inventory_balances b ON b.item_id=f.id WHERE f.type='build' AND f.id IN ("+selectIds+") AND b.warehouse='finished' AND b.quantity=1000 ORDER BY f.id").bind(deviceIds).all<FlowRow>()).results;
 if(builds.length!==deviceSales.size)unavailable('موجودی یا وضعیت یکی از سریال‌های رزروشده تغییر کرده است.');
 const warehouseIds=new Set<string>();
 for(const row of builds){
  const build=JSON.parse(row.data);
  if(build.state!=='reserved'||build.saleId!==deviceSales.get(row.id))unavailable('یکی از سریال‌ها دیگر در رزرو همین سفارش نیست.');
  if(build.warehouseId)warehouseIds.add(build.warehouseId);
 }
 const orderSet=new Set(orderIds);
 const alertIds=JSON.stringify(orderIds.map(id=>'sales-alert:late_delivery:'+id));
 const alerts=(await db.prepare("SELECT * FROM flow_entities WHERE type='sales_alert' AND id IN ("+selectIds+") ORDER BY id").bind(alertIds).all<FlowRow>()).results;
 for(const alert of alerts){
  const data=JSON.parse(alert.data);
  if(data.kind!=='late_delivery'||!orderSet.has(data.sourceId)||data.agentId!==agentId||alert.id!=='sales-alert:late_delivery:'+data.sourceId)
   unavailable('هشدار فروش با سفارش انتخابی تطبیق ندارد. شناسهٔ هشدار '+alert.id);
 }
 const removedAlerts=JSON.stringify(alerts.map(alert=>alert.id)), alertSet=new Set(alerts.map(alert=>alert.id));
 const taskSourceArgs=[JSON.stringify(orderIds.map(id=>'order:'+id)),removedAlerts];
 const tasks=(await db.prepare(sourceTasks).bind(...taskSourceArgs).all<Revision&{template_id:string;data:string}>()).results;
 if(tasks.some(task=>{
  const data=JSON.parse(task.data);
  if(!data.salesWorkflow||data.salesAgentId!==agentId)return true;
  if(alertSet.has(data.salesAlertId))return !data.salesMonitorWorkflow||task.template_id!=='sales-watch:'+data.salesAlertId;
  return !task.template_id.startsWith('sales:');
 }))unavailable('کار وابسته‌ای خارج از کارتابل خودکار سفارش وجود دارد.');
 const taskIds=JSON.stringify(tasks.map(task=>task.id));
 const references=JSON.stringify([...orderIds,...sales.map(s=>s.id),...alertSet,...orderIds.map(id=>'order:'+id)]);
 const affected=[...orderIds,...sales.map(s=>s.id),...deviceSales.keys(),...alertSet];
 const warehouses=JSON.stringify([...warehouseIds]);
 const affectedIds=JSON.stringify(affected);
 const links=(await db.prepare(relatedFlow).bind(references,affectedIds).all<Link>()).results;
 const reportIds=new Map<string,number>();
 for(const link of links){
  if(link.type==='sales_report'&&(
    orderSet.has(link.reference)&&/^\$\.pipeline\[\d+\]\.orderId$/.test(link.path)
    ||alertSet.has(link.reference)&&/^\$\.(?:priority|pastAlerts)\[\d+\]\.id$/.test(link.path))){
   reportIds.set(link.id,link.revision);
   continue;
  }
  const order=orders.find(row=>link.reference===row.id||link.reference==='order:'+row.id||link.reference.startsWith(row.id+':secured:')||link.reference==='sales-alert:late_delivery:'+row.id);
  unavailable('پاک‌سازی سفارش '+(order?presentOrder(order).code:link.reference)+' به‌دلیل اتصال به '+(dependencyLabels[link.type]||link.type)+' متوقف شد. شناسهٔ پروندهٔ وابسته '+link.id);
 }
 const reportRows=(await db.prepare("SELECT * FROM flow_entities WHERE type='sales_report' AND id IN ("+selectIds+") ORDER BY id").bind(JSON.stringify([...reportIds.keys()])).all<FlowRow>()).results;
 if(reportRows.length!==reportIds.size||reportRows.some(row=>row.revision!==reportIds.get(row.id)))unavailable('گزارش فروش تغییر کرده است. پیش‌نمایش را دوباره بگیرید.');
 const reports=reportRows.map(report=>correctReport(report,orders,agentId,alertSet));
 const guardedIds=JSON.stringify([...affected,...reportIds.keys()]);
 const flowGuardArgs=[references,guardedIds];
 const accounting=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('economic_events','accounting_journals')").all<{name:string}>()).results;
 const economicEventsInstalled=accounting.some(table=>table.name==='economic_events');
 if(accounting.length&&!economicEventsInstalled)unavailable('جدول رویدادهای حسابداری آماده نیست. مسئول سرور باید مهاجرت 0027_accounting_core را بررسی کند.');
 const noChanges=[
  economicEventsInstalled
   ?{query:relatedEconomic,args:[references,references],message:'رویداد حسابداری برای این سفارش ثبت شده است.'}
   :{query:"SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('economic_events','accounting_journals')",args:[],message:'ساختار حسابداری تغییر کرده است. پیش‌نمایش را دوباره بگیرید.'},
  {query:`SELECT id FROM duty_runs WHERE NOT json_valid(data) AND EXISTS
    (SELECT 1 FROM json_each(?) target WHERE instr(data,json_quote(target.value))>0)`,
   args:[references],message:'اطلاعات یکی از کارهای وابسته ناقص است. مسئول فنی باید آن کار را بررسی کند.'},
  {query:attachedTaskFiles,args:[taskIds],message:'به یکی از کارهای سفارش فایل مدرک پیوست شده است.'},
  {query:activeCounts,args:[warehouses],message:'انبار یکی از رزروها در حال انبارگردانی است.'},
 ];
 for(const check of noChanges){
  if(await db.prepare(check.query+' LIMIT 1').bind(...check.args).first())unavailable(check.message);
 }
 const noticeCount=await db.prepare("SELECT COUNT(*) AS count FROM duty_notices WHERE task_id IN ("+selectIds+")").bind(taskIds).first<{count:number}>();
 const audit={agent,orders:orders.map(presentOrder),tasks:tasks.length,notices:noticeCount?.count||0,reservations:builds.length,reports:reports.length,
  alerts:alerts.length,releasedCredit:String(orders.reduce((sum,row)=>sum+BigInt(JSON.parse(row.data).securedHold||0),BigInt(0)))};
 const token=await digest(JSON.stringify({snapshot:[agent,...revisions([...orders,...sales,...builds,...tasks,...reports,...alerts])],audit}));
 return {audit,token,noChanges,flowGuardArgs,agent,orders,sales,builds,deviceIds,tasks,taskIds,reports,alerts,removedAlerts,taskSourceArgs};
}

export async function previewTestSalesOrders(db:D1Database,selection:Selection){
 const {audit,token}=await cleanupPlan(db,selection);
 return {...audit,token};
}

export async function removeTestSalesOrders(db:D1Database,actor:string,selection:Selection,id:string,token:string){
 const prior=await db.prepare('SELECT actor,target,action,after FROM access_audit WHERE id=?').bind(id).first<{actor:string;target:string;action:string;after:string}>();
 if(prior){
  const previous=JSON.parse(prior.after);
  if(prior.actor!==actor||prior.target!==selection.agentId||prior.action!==action||previous.token!==token||
     JSON.stringify(previous.orders.map((order:{id:string})=>order.id))!==JSON.stringify(selection.orderIds))
   unavailable('شناسهٔ عملیات قبلاً برای درخواست دیگری استفاده شده است.');
  return {removed:previous.orders.length,repeated:true};
 }
 const checks=await salesLock(db,id);
 const plan=await cleanupPlan(db,selection);
 if(plan.token!==token)unavailable('سفارش‌ها یا اثرهای وابسته تغییر کرده‌اند. پیش‌نمایش را دوباره بگیرید.');
 const now=new Date().toISOString();
 const snapshot=JSON.stringify(revisions([plan.agent,...plan.orders,...plan.sales,...plan.builds,...plan.reports,...plan.alerts]));
 const guard=(match:string,...args:(string|number)[])=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+match+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id);
 const sameRows=(table:'flow_entities'|'duty_runs',rows:string)=>guard(`NOT EXISTS (
  SELECT 1 FROM json_each(?) expected LEFT JOIN ${table} live ON live.id=json_extract(expected.value,'$.id')
  WHERE live.id IS NULL OR live.revision<>json_extract(expected.value,'$.revision'))`,rows);
 const flowIds=JSON.stringify([...plan.orders,...plan.sales].map(row=>row.id));
 const deletedFlowIds=JSON.stringify([...plan.orders,...plan.sales,...plan.alerts].map(row=>row.id));
 const ids=JSON.stringify(selection.orderIds);
 const reportChanges=JSON.stringify(plan.reports);
 const correctedReports="WITH correction AS (SELECT value->>'$.id' AS id,value AS patch FROM json_each(?)) ";
 await db.batch([
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(id,action,JSON.stringify(selection),actor,now),
  ...checks,
  sameRows('flow_entities',snapshot),sameRows('duty_runs',JSON.stringify(revisions(plan.tasks))),
  guard('NOT EXISTS ('+relatedFlow+')',...plan.flowGuardArgs),
  ...plan.noChanges.map(check=>guard('NOT EXISTS ('+check.query+')',...check.args)),
  guard("NOT EXISTS (SELECT 1 FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId') IN ("+selectIds+") AND id NOT IN ("+selectIds+"))",ids,flowIds),
  guard("NOT EXISTS (SELECT 1 FROM json_each(?) d WHERE NOT EXISTS (SELECT 1 FROM inventory_balances b WHERE b.item_id=d.value AND b.warehouse='finished' AND b.quantity=1000))",plan.deviceIds),
  guard("NOT EXISTS (SELECT 1 FROM duty_runs WHERE "+taskSources+" AND id NOT IN ("+selectIds+"))",...plan.taskSourceArgs,plan.taskIds),
  guard("(SELECT COUNT(*) FROM duty_notices WHERE task_id IN ("+selectIds+"))=?",plan.taskIds,plan.audit.notices),
  db.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','finished','$.saleId',NULL),revision=revision+1,updated=? WHERE id IN ("+selectIds+")").bind(now,plan.deviceIds),
  db.prepare("DELETE FROM duty_notices WHERE task_id IN ("+selectIds+")").bind(plan.taskIds),
  db.prepare("DELETE FROM duty_runs WHERE id IN ("+selectIds+")").bind(plan.taskIds),
  ...(plan.reports.length?[
   db.prepare(correctedReports+`UPDATE flow_entities AS report SET
    data=json_set(json_patch(report.data,patch->'$.totals'),
      '$.pipeline',json((SELECT json_group_array(json(value)) FROM json_each(report.data,'$.pipeline')
                         WHERE value->>'$.orderId' NOT IN (${selectIds}))),
      '$.byAgent',json((SELECT json_group_array(json(CASE WHEN value->>'$.id'=patch->>'$.agent.id'
                         THEN json_patch(value,patch->'$.agent') ELSE value END)) FROM json_each(report.data,'$.byAgent'))),
      '$.priority',json((SELECT json_group_array(json(value)) FROM json_each(report.data,'$.priority')
                         WHERE value->>'$.id' NOT IN (${selectIds}))),
      '$.pastAlerts',json((SELECT json_group_array(json(value)) FROM json_each(report.data,'$.pastAlerts')
                         WHERE value->>'$.id' NOT IN (${selectIds}))),
      '$.summary',json(patch->'$.summary')),
    updated=?,revision=report.revision+1
    FROM correction WHERE report.id=correction.id`).bind(reportChanges,ids,plan.removedAlerts,plan.removedAlerts,now),
   db.prepare(correctedReports+`UPDATE duty_runs AS task SET
    data=json_set(task.data,'$.instructions',replace(replace(replace(json_extract(task.data,'$.instructions'),
     coalesce(patch->>'$.oldOrderSummary',''),coalesce(patch->>'$.orderSummary','')),coalesce(patch->>'$.oldLateSummary',''),coalesce(patch->>'$.lateSummary',patch->>'$.oldLateSummary','')),
     CASE WHEN patch->>'$.prioritySummary' IS NULL THEN '' ELSE coalesce(patch->>'$.oldPrioritySummary','') END,coalesce(patch->>'$.prioritySummary',''))),
    updated=?,revision=task.revision+1
    FROM correction
    WHERE json_extract(task.data,'$.salesReport')=1 AND json_extract(task.data,'$.salesReportId')=correction.id
    AND json_type(task.data,'$.instructions')='text'`).bind(reportChanges,now),
  ]:[]),
  db.prepare("DELETE FROM flow_entities WHERE id IN ("+selectIds+")").bind(deletedFlowIds),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)')
   .bind(id,actor,selection.agentId,action,JSON.stringify({...plan.audit,token}),now),
 ]);
 return {removed:plan.orders.length,repeated:false};
}
