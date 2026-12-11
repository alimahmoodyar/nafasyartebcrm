import {economicStatements} from './economic-events';

export async function saleDeliveryAccounting(db:D1Database,sale:any,deviceId:string,day:string,actor:string){
 const d=sale.data;
 if(d.deliveryMode==='consignment'||d.replacementReturnId||!d.salesOrderId)return [];
 const order:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='sales_order'").bind(d.salesOrderId).first();
 const orderData=order&&JSON.parse(order.data);
 const invoiceId=orderData?.invoiceId||d.invoiceId;
 if(!invoiceId)return [];
 const invoice:any=await db.prepare("SELECT id,revision,data FROM flow_entities WHERE id=? AND type='sales_invoice'").bind(invoiceId).first();
 if(!invoice)return [];
 const facts=JSON.parse(invoice.data),line=facts.lines?.find((row:any)=>row.productId===d.productId);
 if(facts.openingId)return [];
 const valid=facts.orderId===d.salesOrderId&&facts.agentId===(d.salesAgentId||d.partyId)&&line&&/^\d+$/.test(line.unitNet)&&BigInt(line.unitNet)>BigInt(0);
 return economicStatements(db,{kind:'sale_revenue',sourceId:invoice.id,sourceVersion:invoice.revision,
  operationId:invoice.id,part:deviceId,once:true,day,actor,payload:{currency:'IRR',amount:valid?line.unitNet:'0',partyId:facts.agentId,
   ...(!valid?{normalizationIssue:'فاکتور و مبلغ خالص این سریال باید با حواله تطبیق داده شوند.'}:{}),
   description:'درآمد فروش '+(facts.reference||invoice.id),
   dimensions:{invoice:invoice.id,salesOrder:d.salesOrderId,sale:sale.id,device:deviceId,product:d.productId,...(facts.province?{province:facts.province}:{})}}});
}

export async function saleReturnAccounting(db:D1Database,row:any,settlement:{offset:string;payable:string;allocations?:{invoiceId:string;installmentId:string;amount:string}[]},actor:string,day:string){
 const d=row.data,original='sale_revenue:'+d.invoiceId+':'+d.deviceIds[0];
 const basis:any=await db.prepare('SELECT payload FROM economic_events WHERE id=?').bind(original).first();
 // A credit for a pre-existing sale must be reconciled with its opening accounts.
 const facts=basis?JSON.parse(basis.payload):null;
 if(!facts)return [];
 return economicStatements(db,{kind:'sale_credit',sourceId:d.invoiceId,sourceVersion:row.revision+1,operationId:row.id,
  once:true,day,actor,payload:{currency:'IRR',amount:d.amount,partyId:d.agentId,offset:settlement.offset,payable:settlement.payable,allocations:settlement.allocations,
   dependsOn:[original],dimensions:{...facts.dimensions,salesReturn:row.id},
   ...(d.amount!==facts.amount?{normalizationIssue:'مبلغ اعتبار مرجوعی با مبلغ همان سریال تطبیق ندارد.'}:{}),
   description:'اعتبار فروش برگشتی'}});
}
