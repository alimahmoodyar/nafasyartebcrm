import {arr,integer,salesFail,salesQuote,sreq} from './sales';
import {storage} from './storage';
import {sha256} from './firmware';
import {dayAt} from './duties';
import {isPartnerBuyer} from './partner-allocation';
import {commitmentSplit} from './sales-commitments';

// Only initial order entry consumes transferred commitments. Internal pricing,
// negotiation, and subsequent allocation operate solely on the new remainder.
export async function orderPreview(agent:any,b:any,rows:any[],negotiate:boolean){
 const transfer=isPartnerBuyer(agent)&&rows.find(r=>r.type==='sales_cutover'&&r.id==='cutover:'+agent.id&&r.data.state==='approved');
 const ordinary=async()=>{
  const current=await salesQuote(agent,b.items,rows,b,negotiate);
  return {current,preview:current,allocations:[] as ReturnType<typeof commitmentSplit>['commitments']};
 };
 if(!transfer)return ordinary();
 const items=arr(b.items,30).map(i=>({productId:sreq(i.productId),quantity:integer(i.quantity)}));
 if(new Set(items.map(l=>l.productId)).size!==items.length)salesFail('کالای تکراری را در یک ردیف ثبت کنید.');
 const ids=transfer.data.orders.flatMap((o:any,i:number)=>items.some(l=>l.productId===o.productId)?[transfer.id+':order:'+i]:[]);
 if(!ids.length)return ordinary();
 if(!agent.data.active||b.salesChannel==='home_consumer')salesFail('خریدار فعال و مسیر صحیح فروش را انتخاب کنید.');
 const used=await storage().prepare(`SELECT json_extract(data,'$.salesOrderId') oid,
 SUM(CASE WHEN json_extract(data,'$.state')='reserved' THEN json_extract(data,'$.count') ELSE 0 END) held,
 SUM(CASE WHEN json_extract(data,'$.state')<>'reserved' THEN json_extract(data,'$.count') ELSE 0 END) shipped
 FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId') IN (SELECT value FROM json_each(?))
 AND json_extract(data,'$.state')<>'cancelled' AND json_extract(data,'$.replacementReturnId') IS NULL GROUP BY 1`).bind(JSON.stringify(ids)).all<{oid:string;held:number;shipped:number}>();
 const orders=rows.filter(r=>r.type==='sales_order'&&r.data.agentId===agent.id&&ids.includes(r.id));
 const split=commitmentSplit(agent.id,items,[transfer],orders,new Map(used.results.map(x=>[x.oid,x.held])));
 if(split.inconsistent||orders.some(o=>(used.results.find(x=>x.oid===o.id)?.shipped??0)!==o.data.invoicedQuantity))
  salesFail('ماندهٔ تعهد با حواله‌ها یا شرایط ثبت‌شده تطبیق ندارد. پیش از سفارش با مالی فروش بررسی کنید.',409);
 const {commitments}=split;
 if(!commitments.length)return ordinary();
 const allocations=commitments.filter(l=>l.quantity>0);
 const current=split.current.length?await salesQuote(agent,split.current,rows,b,negotiate):null;
 const amount=commitments.reduce((n,l)=>n+BigInt(l.net),BigInt(current?.amount||0));
 if(amount>BigInt('999999999999999999'))salesFail('جمع سفارش از سقف مبلغ مجاز بیشتر است.');
 const {name,phone,address,province,city}=agent.data;
 const combined={...(current||{agentId:agent.id,agentRevision:agent.revision,day:dayAt(),deliveryMode:'sale',lines:[],discount:'0',recipient:{name,phone,address,province,city}}),
  commitments,currentAmount:current?.amount||'0',amount:String(amount)};
 const quoteHash=await sha256(new TextEncoder().encode(JSON.stringify(combined)).buffer);
 return {current,preview:{...combined,quoteHash},allocations};
}
