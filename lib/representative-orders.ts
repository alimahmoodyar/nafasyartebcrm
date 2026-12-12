import {rial} from './sales-contract';

type Order = {id:string;data:{agentId:string;state:string;invoiceId?:string;invoiceIds?:string[];deliveryMode?:string;deliveryOnly?:boolean;lines:{productId:string;quantity:number}[]}};
type Invoice = {id:string;data:{amount:string;day:string};remaining:string;installments:{remaining:string;due?:string;dispatchDay?:string;days:number}[]};
type Shipment = {orderId:string;productId:string;state:string;count:number;deviceIds?:string[];transport?:{receivedDeviceIds?:string[]}|null};

// Delivery and settlement are independent. Only allocations accepted by salesAccount
// affect invoice.remaining. Never subtract an unconfirmed receipt or a buyer-wide balance.
export function representativeOrders(orders:Order[],accounts:{agentId:string;invoices:Invoice[]}[],deliveries:Shipment[],product:string){
 const invoices=new Map(accounts.map(a=>[a.agentId,new Map(a.invoices.map(i=>[i.id,i]))]));
 const received=new Map<string,Map<string,number>>();
 for(const s of deliveries){
  if(s.state==='cancelled')continue;
  const ids=new Set(s.transport?.receivedDeviceIds||[]);
  const count=['delivered','consignment_received'].includes(s.state)?s.count:(s.deviceIds||[]).filter(id=>ids.has(id)).length;
  if(!count)continue;
  const lines=received.get(s.orderId)??new Map<string,number>();
  lines.set(s.productId,(lines.get(s.productId)||0)+count);
  received.set(s.orderId,lines);
 }
 const byId=new Map<string,ReturnType<typeof summarize>>();
 function summarize(o:Order){
  const d=o.data,index=invoices.get(d.agentId);
  const parts=(d.invoiceIds||[]).map(id=>index?.get(id)).filter((v):v is Invoice=>!!v);
  const invoice=parts.length&&parts.length===d.invoiceIds?.length?{
   ...parts[0],data:{...parts[0].data,amount:String(parts.reduce((v,p)=>v+rial(p.data.amount),BigInt(0)))},
   remaining:String(parts.reduce((v,p)=>v+rial(p.remaining),BigInt(0))),installments:parts.flatMap(p=>p.installments)
  }:index?.get(d.invoiceId||'');
  const stopped=['cancelled','rejected'].includes(d.state);
  const lines=d.lines.map(l=>({...l,delivered:Math.min(l.quantity,received.get(o.id)?.get(l.productId)||0)}));
  const quantity=lines.reduce((s,l)=>s+l.quantity,0),delivered=lines.reduce((s,l)=>s+l.delivered,0);
  const outstanding=invoice?.remaining==null?null:rial(invoice.remaining);
  const amount=rial(invoice?.data.amount);
  const remaining=stopped?0:quantity-delivered;
  const settled=outstanding===null?!!d.deliveryOnly||d.deliveryMode==='consignment'&&!d.invoiceId:outstanding<=BigInt(0);
  const closed=stopped||(quantity>0&&remaining===0&&settled);
  const paid=outstanding===null||outstanding>=amount?BigInt(0):outstanding<0?amount:amount-outstanding;
  const percent=amount>0?Number(paid*BigInt(10000)/amount)/100:0;
  const due=invoice?.installments.filter(i=>i.due&&rial(i.remaining)>0).sort((a,b)=>a.due!.localeCompare(b.due!))[0];
  const term=due?Math.max(1,Math.round((Date.parse(due.due!)-Date.parse(due.dispatchDay||invoice!.data.day))/86400000)||1):1;
  const elapsed=due?Math.max(0,Math.min(term,term-due.days)):0;
  return {closed,remaining,quantity,delivered,lines,outstanding,paid,amount,percent,due,term,elapsed,invoice};
 }
 const open:Order[]=[],history:Order[]=[];
 let balance=BigInt(0),remaining=0;
 for(const order of orders){
  const value=summarize(order);
  byId.set(order.id,value);
  if(product&&!order.data.lines.some(l=>l.productId===product))continue;
  if(value.closed){history.push(order);continue}
  open.push(order);
  remaining+=value.remaining;
  if(value.outstanding!==null&&value.outstanding>0)balance+=value.outstanding;
 }
 function priority(o:Order){
  const item=byId.get(o.id)!;
  return (item.outstanding??0)>0?(item.remaining===0?0:1):2;
 }
 open.sort((a,b)=>priority(a)-priority(b)||(byId.get(a.id)?.due?.days??Infinity)-(byId.get(b.id)?.due?.days??Infinity));
 return {open,history,byId,balance,remaining};
}
