import {AccessError,requireAdmin} from './authorization';
import {digest} from './password-auth';
import {salesLock} from './sales';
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

// Exact JSON references catch later-stage records without treating a substring of a
// different order code as a link. Only the verified reservation rows are removable.
const relatedFlow=`
 SELECT f.id FROM flow_entities f
 WHERE f.id NOT IN (SELECT value FROM json_each(?))
 AND EXISTS (SELECT 1 FROM json_each(?) target
             WHERE instr(f.data,json_quote(target.value))>0
             AND EXISTS (SELECT 1 FROM json_tree(f.data) ref WHERE ref.atom=target.value))
`;
const relatedEconomic=`
 SELECT e.id FROM economic_events e
 WHERE e.source_id IN (SELECT value FROM json_each(?))
 OR EXISTS (SELECT 1 FROM json_each(?) target
            WHERE instr(e.payload,json_quote(target.value))>0
            AND EXISTS (SELECT 1 FROM json_tree(e.payload) ref WHERE ref.atom=target.value))
`;
const sourceTasks=`
 SELECT id,revision,template_id,data FROM duty_runs
 WHERE json_extract(data,'$.sourceId') IN (SELECT value FROM json_each(?))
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
 const tasks=(await db.prepare(sourceTasks).bind(JSON.stringify(orderIds.map(id=>'order:'+id))).all<Revision&{template_id:string;data:string}>()).results;
 if(tasks.some(task=>{
  const data=JSON.parse(task.data);
  return !task.template_id.startsWith('sales:')||!data.salesWorkflow||data.salesAgentId!==agentId;
 }))unavailable('کار وابسته‌ای خارج از کارتابل خودکار سفارش وجود دارد.');
 const taskIds=JSON.stringify(tasks.map(task=>task.id));
 const references=JSON.stringify([...orderIds,...sales.map(s=>s.id),...orderIds.map(id=>'order:'+id)]);
 const affected=JSON.stringify([...orderIds,...sales.map(s=>s.id),...deviceSales.keys()]);
 const warehouses=JSON.stringify([...warehouseIds]);
 const noChanges=[
  {query:relatedFlow,args:[affected,references],message:'سفارش به سند مالی، پرداخت، تولید، ارسال یا پروندهٔ دیگری وصل است.'},
  {query:relatedEconomic,args:[references,references],message:'رویداد حسابداری برای این سفارش ثبت شده است.'},
  {query:attachedTaskFiles,args:[taskIds],message:'به یکی از کارهای سفارش فایل مدرک پیوست شده است.'},
  {query:activeCounts,args:[warehouses],message:'انبار یکی از رزروها در حال انبارگردانی است.'},
 ];
 for(const check of noChanges){
  if(await db.prepare(check.query+' LIMIT 1').bind(...check.args).first())unavailable(check.message);
 }
 const noticeCount=await db.prepare("SELECT COUNT(*) AS count FROM duty_notices WHERE task_id IN ("+selectIds+")").bind(taskIds).first<{count:number}>();
 const audit={agent,orders:orders.map(presentOrder),tasks:tasks.length,notices:noticeCount?.count||0,reservations:builds.length,
  releasedCredit:String(orders.reduce((sum,row)=>sum+BigInt(JSON.parse(row.data).securedHold||0),BigInt(0)))};
 const token=await digest(JSON.stringify({snapshot:[agent,...revisions([...orders,...sales,...builds,...tasks])],audit}));
 return {audit,token,noChanges,agent,orders,sales,builds,deviceIds,tasks,taskIds};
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
 const snapshot=JSON.stringify(revisions([plan.agent,...plan.orders,...plan.sales,...plan.builds]));
 const guard=(match:string,...args:(string|number)[])=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+match+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id);
 const sameRows=(table:'flow_entities'|'duty_runs',rows:string)=>guard(`NOT EXISTS (
  SELECT 1 FROM json_each(?) expected LEFT JOIN ${table} live ON live.id=json_extract(expected.value,'$.id')
  WHERE live.id IS NULL OR live.revision<>json_extract(expected.value,'$.revision'))`,rows);
 const flowIds=JSON.stringify([...plan.orders,...plan.sales].map(row=>row.id));
 const taskSources=JSON.stringify(selection.orderIds.map(order=>'order:'+order));
 const ids=JSON.stringify(selection.orderIds);
 await db.batch([
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(id,action,JSON.stringify(selection),actor,now),
  ...checks,
  sameRows('flow_entities',snapshot),sameRows('duty_runs',JSON.stringify(revisions(plan.tasks))),
  ...plan.noChanges.map(check=>guard('NOT EXISTS ('+check.query+')',...check.args)),
  guard("NOT EXISTS (SELECT 1 FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId') IN ("+selectIds+") AND id NOT IN ("+selectIds+"))",ids,flowIds),
  guard("NOT EXISTS (SELECT 1 FROM json_each(?) d WHERE NOT EXISTS (SELECT 1 FROM inventory_balances b WHERE b.item_id=d.value AND b.warehouse='finished' AND b.quantity=1000))",plan.deviceIds),
  guard("NOT EXISTS (SELECT 1 FROM duty_runs WHERE json_extract(data,'$.sourceId') IN ("+selectIds+") AND id NOT IN ("+selectIds+"))",taskSources,plan.taskIds),
  guard("(SELECT COUNT(*) FROM duty_notices WHERE task_id IN ("+selectIds+"))=?",plan.taskIds,plan.audit.notices),
  db.prepare("UPDATE flow_entities SET data=json_set(data,'$.state','finished','$.saleId',NULL),revision=revision+1,updated=? WHERE id IN ("+selectIds+")").bind(now,plan.deviceIds),
  db.prepare("DELETE FROM duty_notices WHERE task_id IN ("+selectIds+")").bind(plan.taskIds),
  db.prepare("DELETE FROM duty_runs WHERE id IN ("+selectIds+")").bind(plan.taskIds),
  db.prepare("DELETE FROM flow_entities WHERE id IN ("+selectIds+")").bind(flowIds),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)')
   .bind(id,actor,selection.agentId,action,JSON.stringify({...plan.audit,token}),now),
 ]);
 return {removed:plan.orders.length,repeated:false};
}
