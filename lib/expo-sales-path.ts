import {storage} from './storage';
import {salesFail} from './sales';
import {salesStates,salesAccounts} from './sales-contract';
import {leadStages} from './sales-leads';
import type {ExpoRow,SalesPath,PathPoint} from './expo-followup-contract';

type Item={id:string;type:string;created:string;data:any};
const clean=(items:unknown[])=>[...new Set(items.filter((s):s is string=>typeof s==='string'&&!!s))].join(' · ');
const portfolio="json_extract(data,'$.profileTestOwner') IS NULL AND coalesce(json_extract(data,'$.agentId'),'') NOT LIKE 'role-bank-buyer:%'";
// Manager-only search index. Do not fetch files, costs, or a full account ledger.
export async function paths(rows:ExpoRow[],members:any[]){
 const db=storage();
 const names=new Map<string,string>();
 for(const m of members){names.set(m.id,m.name);if(m.subject)names.set(m.subject,m.name);names.set('local:'+m.id,m.name)}
 const {results}=await db.prepare(`SELECT id,type,created,
 json_extract(data,'$.name') name,json_extract(data,'$.leadId') leadId,json_extract(data,'$.orderId') orderId,
 json_extract(data,'$.agentId') agentId,json_extract(data,'$.title') title,json_extract(data,'$.contact') contact,
 json_extract(data,'$.contactName') contactName,json_extract(data,'$.decisionMaker') decisionMaker,
 json_extract(data,'$.company') company,json_extract(data,'$.ownerId') ownerId,json_extract(data,'$.createdBy') createdBy,
 json_extract(data,'$.code') code,json_extract(data,'$.stage') stage,json_extract(data,'$.state') state,
 json_extract(data,'$.actorName') actorName,json_extract(data,'$.customer') customer,
 json_extract(data,'$.recipient.name') recipient,json_extract(data,'$.submission.contactName') submittedBy,
 CASE WHEN type='sales_lead' THEN (SELECT json_group_array(json_extract(h.value,'$.previous.ownerId'))
 FROM json_each(flow_entities.data,'$.history') h WHERE json_extract(h.value,'$.previous.ownerId') IS NOT NULL) END previousOwners
 FROM flow_entities WHERE type IN ('sales_lead','sales_agent','sales_order','sales_contact','build_intake')
 AND ${portfolio} ORDER BY created DESC,id`).all<any>();
 const all=new Map(results.map(x=>[x.id,x]));
 const out:SalesPath[]=[],byLead=new Map<string,SalesPath>(),byOrder=new Map<string,SalesPath>();
 const init=(id:string):SalesPath=>({id,lead:'',order:'',company:'',staff:'',people:'',title:'',stage:'',code:'',aliases:[id]});
 for(const r of rows){
  const p=init(r.id);
  p.company=clean([r.fields.company,r.original.company,...r.other.flatMap(o=>[o.fields.company,o.original.company])]);p.people=clean([r.fields.person,r.original.person,r.fields.roles,...r.other.flatMap(o=>[o.fields.person,o.original.person])]);
  p.staff=clean([r.creator,names.get(r.owner),...r.other.map(o=>o.creator),...r.changes.map(c=>c.by)]);
  p.title=r.fields.subject||r.event;p.stage=leadStages[r.stage]||r.stage;p.lead=r.lead;
  if(r.lead)byLead.set(r.lead,p);out.push(p);
 }
 for(const x of results)if(x.type==='sales_lead'){
  const p=byLead.get(x.id)||init('lead/'+x.id),agent=all.get(x.agentId);
  if(!byLead.has(x.id))out.push(p);byLead.set(x.id,p);
  p.lead=x.id;p.company=clean([p.company,x.company,agent?.name]);p.people=clean([p.people,x.contactName,x.decisionMaker,agent?.contact]);
  p.staff=clean([p.staff,names.get(x.ownerId),names.get(x.createdBy),...JSON.parse(x.previousOwners||'[]').map((id:string)=>names.get(id))]);
  p.title=x.title||p.title;p.stage=leadStages[x.stage]||x.stage;p.aliases.push('lead/'+x.id);
  if(x.orderId)byOrder.set(x.orderId,p);
 }
 for(const x of results)if(x.type==='sales_order'){
  const p=byOrder.get(x.id)||byLead.get(x.leadId)||init('order/'+x.id),a=all.get(x.agentId);
  if(!p.lead)out.push(p);
  p.order=x.id;p.code=x.code;p.stage=salesStates[x.state]||'سفارش';
  p.company=clean([p.company,a?.name,x.recipient]);p.people=clean([p.people,a?.contact,x.submittedBy]);p.title=p.title||x.code;
  p.staff=clean([p.staff,names.get(x.createdBy),names.get(a?.ownerId)]);p.aliases.push('order/'+x.id);byOrder.set(x.id,p);
 }
 for(const x of results)if(x.type==='sales_contact'||x.type==='build_intake'){
  const p=byLead.get(x.leadId)||byOrder.get(x.orderId);if(!p)continue;
  p.people=clean([p.people,x.name,x.contactName]);p.staff=clean([p.staff,x.actorName]);p.company=clean([p.company,x.customer]);
 }
 return out;
}

export async function pathHistory(p:SalesPath,today:string){
 const db=storage(),points:PathPoint[]=[];
 const push=(at:string,title:string,text:string)=>{if(at)points.push({at,title,text})};
 async function read(key:string,types:string[],ids:string[]){
  if(!ids.length)return [] as Item[];
  const result=await db.prepare(`SELECT id,type,created,data FROM flow_entities WHERE type IN (SELECT value FROM json_each(?))
   AND ${key==='id'?'id':"json_extract(data,'$."+key+"')"} IN (SELECT value FROM json_each(?)) AND ${portfolio}`)
   .bind(JSON.stringify(types),JSON.stringify(ids)).all<{id:string;type:string;created:string;data:string}>();
  return result.results.map(x=>({...x,data:JSON.parse(x.data)})) as Item[];
 }
 if(p.lead){
  const [l]=await read('id',['sales_lead'],[p.lead]);
  if(l){
   push(l.created,'ثبت سرنخ',clean([l.data.title,l.data.interest]));
   for(const h of l.data.history||[])if(!h.expoChange)push(h.at,'سابقهٔ فروش',clean([h.name,h.notes]));
   for(const x of await read('leadId',['sales_contact'],[p.lead]))push(x.created,'تماس',clean([x.data.actorName,x.data.name,x.data.notes]));
  }
 }
 if(!p.order)return points;
 const [order]=await read('id',['sales_order'],[p.order]);
 if(!order)return salesFail('سفارش یافت نشد.',404);
 push(order.created,'ثبت سفارش',clean([p.code,salesStates[order.data.state],order.data.notes]));
 const actions:Record<string,string>={order_review:'بررسی فروش',order_finance_review:'بررسی مالی',order_cancel:'لغو سفارش',invoice:'تأیید سفارش و فاکتور'};
 for(const h of order.data.history||[])if(h.mode!=='order')push(h.at,actions[h.mode]||'پیگیری سفارش',clean([h.actorName,h.notes,h.submission?.contactName]));
 const related=await read('orderId',['sales_proforma_document','build_intake','sales_invoice','sales_return'],[p.order]);
 const invoices=related.filter(x=>x.type==='sales_invoice'&&x.data.agentId===order.data.agentId);
 for(const x of related){
  if(x.type==='sales_proforma_document')push(x.created,'صدور پیش‌فاکتور',p.code);
  if(x.type==='build_intake')push(x.created,'درخواست ساخت',clean([x.data.title,x.data.contractNumber]));
  if(x.type==='sales_return')push(x.created,'برگشت کالا',salesStates[x.data.state]||'');
 }
 const builds=await read('salesOrderId',['build_project','sale'],[p.order]);
 for(const x of builds){
  if(x.type==='build_project')push(x.created,'پروژهٔ ساخت',clean([x.data.title,x.data.contractNumber]));
  else if(!x.data.replacementReturnId){
   push(x.created,'آماده‌سازی تحویل',p.code);push(x.data.dispatchedAt,'ارسال',p.code);push(x.data.deliveredAt,'تحویل',p.code);
  }
 }
 for(const x of await read('projectId',['hospital_asset'],builds.filter(x=>x.type==='build_project').map(x=>x.id)))
  push(x.data.installedOn||x.created,x.data.installedOn?'نصب دستگاه':'ثبت دستگاه',p.code);
 if(invoices.length){
  const allocations=await read('invoiceId',['sales_allocation'],invoices.map(x=>x.id));
  const sources=await read('id',['sales_payment','sales_return','sales_reward'],allocations.map(x=>x.data.creditId));
  const account=salesAccounts([...invoices,...allocations,...sources],order.data.agentId,today);
  const rial=(amount:string)=>BigInt(amount).toLocaleString('fa-IR')+' ریال';
  for(const x of account.invoices)push(x.created,'صدور فاکتور','ماندهٔ فعلی '+rial(x.remaining));
  for(const a of account.allocations){
   const src=account.credits.find(x=>x.id===a.data.creditId);
   if(src)push(a.created,src.type==='sales_payment'?'تخصیص دریافت تأییدشده':'تخصیص اعتبار',rial(a.data.amount));
  }
 }
 return points.sort((a,b)=>b.at.localeCompare(a.at));
}
