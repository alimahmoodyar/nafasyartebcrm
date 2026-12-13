import {MICRO} from './costing';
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
 return deliveryFromInvoice(db,sale,deviceId,day,actor,{...invoice,data:JSON.parse(invoice.data)});
}
export function deliveryFromInvoice(db:D1Database,sale:any,deviceId:string,day:string,actor:string,invoice:any){
 const d=sale.data,facts=invoice.data,line=facts.lines?.find((row:any)=>row.productId===d.productId);
 if(facts.openingId)return [];
 const valid=facts.orderId===d.salesOrderId&&facts.agentId===(d.salesAgentId||d.partyId)&&line&&/^\d+$/.test(line.unitNet)&&BigInt(line.unitNet)>BigInt(0);
 return economicStatements(db,{kind:'sale_revenue',sourceId:invoice.id,sourceVersion:invoice.revision,
  operationId:invoice.id,part:deviceId,once:true,day,actor,payload:{currency:'IRR',amount:valid?line.unitNet:'0',partyId:facts.agentId,
   ...(!valid?{normalizationIssue:'فاکتور و مبلغ خالص این سریال باید با حواله تطبیق داده شوند.'}:{}),
   description:'درآمد فروش '+(facts.reference||invoice.id),
   dimensions:{...(d.officeId?{warehouse:d.officeId,channel:'home_consumer',salesOwner:d.owner}:{}),invoice:invoice.id,salesOrder:d.salesOrderId,sale:sale.id,device:deviceId,product:d.productId,...(facts.province?{province:facts.province}:{})}}});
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

// Build the outbox from the final image of the writes, in the same batch as the sale.
export function buyerEvents(db:D1Database,writes:any[],rows:any[],actor:string,today:string){
 const statements:D1PreparedStatement[]=[];
 const index=new Map(rows.map(r=>[r.id,r]));
 const emit=(kind:import('./accounting-contract').AccountingKind,r:any,day:string,description:string,extra:any={})=>{
  const d=r.data;
  if(!d.amount||BigInt(d.amount)<=BigInt(0)||d.serviceDomain||d.profileTestOwner)return;
  const buyer=index.get(d.agentId);
  const office=d.officeId||(d.creditId&&index.get(d.creditId)?.data.officeId);
  const dimensions={...(office?{warehouse:office,salesOrder:d.officeOrder||index.get(d.creditId)?.data.officeOrder}:{}),...(buyer?.data.kind?{channel:buyer.data.kind}:{}),...(buyer?.data.ownerId?{salesOwner:buyer.data.ownerId}:{}),
   ...(d.openingId?{opening:d.openingId}:{}),...(d.invoiceId?{invoice:d.invoiceId,installment:d.installmentId}:{}),
   ...(d.bankRowId?{bankRow:d.bankRowId}:{}),...(d.method?{method:d.method}:{}),payment:d.creditId||r.id};
  statements.push(...economicStatements(db,{kind,operationId:r.id,part:'buyer',once:true,sourceId:r.id,sourceVersion:r.revision||1,actor,day,
   payload:{amount:d.amount,currency:'IRR',partyId:d.agentId,description,dimensions,...extra}}));
 };
 for(const r of writes){
  const d=r.data;
  if(r.type==='sales_invoice'&&d.openingId&&!r.old)emit('sale_opening',r,d.day,'مانده بدهکار انتقالی',{side:'debt'});
  if(r.type==='sales_payment'){
   const prior=r.old?.data.state;
   if(d.state==='cleared'&&prior!=='cleared'){
    if(d.method==='opening')emit('sale_opening',r,d.day,'مانده بستانکار انتقالی',{side:'credit'});
    else emit('sale_receipt',r,d.bankSettlementDay||(d.method==='check'?today:d.day),'دریافت فروش '+(d.reference||''),{method:d.method,bankId:d.bankRowId?d.receivingAccountId:null});
   }
   if(prior==='cleared'&&d.state!=='cleared'){
    emit('sale_unreceive',r,today,'برگشت وصول فروش',{method:d.method,bankId:d.bankRowId?d.receivingAccountId:null});
    for(const a of rows.filter(x=>x.type==='sales_allocation'&&x.data.creditId===r.id))emit('sale_unapply',a,today,'برگشت تخصیص وصول');
   }
  }
  if(r.type==='sales_allocation'&&!r.old){
   const credit=index.get(d.creditId);
   if(credit?.type==='sales_payment'&&!credit.data.serviceDomain){
    const bill=index.get(d.invoiceId);
    const day=[bill?.data.day,credit.data.bankSettlementDay||(credit.data.method==='check'?today:credit.data.day)].filter(Boolean).sort().at(-1)||today;
    emit('sale_apply',r,day,'تخصیص به فاکتور '+(bill?.data.reference||''));
   }
  }
 }
 return statements;
}

export async function reconcileBuyers(db:D1Database,accounts:any[],rows:any[]){
 if(!accounts.length)return;
 const ids=JSON.stringify(accounts.map(a=>a.agentId));
 const lines=(await db.prepare(`SELECT json_extract(e.payload,'$.partyId') buyer,e.id,e.state,j.state journal,l.account_id account,l.debit,l.credit
 FROM economic_events e LEFT JOIN accounting_journals j ON j.event_id=e.id AND j.state!='cancelled'
 LEFT JOIN accounting_lines l ON l.journal_id=j.id
 WHERE e.kind GLOB 'sale_*' AND e.state NOT IN ('cancelled','superseded','no_effect')
 AND json_extract(e.payload,'$.partyId') IN (SELECT value FROM json_each(?))`).bind(ids).all()).results as any[];
 for(const a of accounts){
  const events=lines.filter(l=>l.buyer===a.agentId);
  const external=rows.filter(r=>r.type==='sales_bank_row'&&r.data.agentId===a.agentId&&r.data.status==='matched');
  const receipts=a.payments.filter((p:any)=>p.data.bankRowId&&p.data.state==='cleared');
  const total=(list:any[])=>list.reduce((v,r)=>v+BigInt(r.data.amount),BigInt(0));
  const balance=(codes:string[])=>events.filter(l=>l.journal==='posted'&&codes.includes(l.account)).reduce((v,l)=>v+BigInt(l.debit)-BigInt(l.credit),BigInt(0))/MICRO;
  const bank=total(external),received=total(receipts),book=balance(['account:1901','account:2406']),bankBook=balance(['account:1101']);
  const mismatches=external.filter(row=>!receipts.some((p:any)=>p.id===row.data.paymentId&&p.data.bankRowId===row.id&&p.data.amount===row.data.amount&&p.data.receivingAccountId===row.data.accountId)).length+
   receipts.filter((p:any)=>!external.some(r=>r.id===p.data.bankRowId&&r.data.paymentId===p.id)).length;
  a.reconciliation={bank:String(bank),received:String(received),book:String(book),bankBook:String(bankBook),mismatches,
   gap:String(BigInt(a.balance)-book),bankGap:String(bank-bankBook),pending:new Set(events.filter(l=>l.journal!=='posted').map(l=>l.id)).size,
   exceptions:new Set(events.filter(l=>l.state==='exception').map(l=>l.id)).size};
 }
}
