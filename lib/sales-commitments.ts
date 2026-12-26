// The approved transfer order is the only order for its original quantity.
// Use the original row order when the same model has several agreements.
export type RequestedProduct={productId:string;quantity:number};
export function transferOrder(id:string,d:any){
 return !!d.openingId&&d.openingId==='cutover:'+d.agentId&&id.startsWith(d.openingId+':order:')
  &&d.state==='approved'&&d.invoiceOnDispatch===true&&!d.partnerAllocation&&!d.deliveryOnly&&d.deliveryMode==='sale';
}

export function commitmentSplit(buyerId:string,items:RequestedProduct[],cutovers:any[],orders:any[],reserved:Map<string,number>){
 const transfer=cutovers.find(c=>c.id==='cutover:'+buyerId&&c.data.agentId===buyerId&&c.data.state==='approved');
 const outstanding=items.map(i=>({...i}));
 const byId=new Map(transfer?orders.map(o=>[o.id,o]):[]);
 const commitments=[];
 let inconsistent=false;
 for(const [index,entry] of (transfer?.data.orders||[]).entries()){
  const item=outstanding.find(i=>i.productId===entry.productId);
  if(!item||!Number.isSafeInteger(item.quantity)||item.quantity<=0)continue;
  const orderId=transfer.id+':order:'+index;
  const order=byId.get(orderId),d=order?.data,line=d?.lines?.[0];
  if(!d||!transferOrder(orderId,d)||d.agentId!==buyerId||d.lines?.length!==1||!line||
    line.productId!==entry.productId||line.quantity!==entry.quantity||line.unitNet!==entry.unitPrice||
    line.unitPrice!==entry.unitPrice||d.termDays!==entry.termDays||!Number.isInteger(d.termDays)||!/^[1-9]\d{0,17}$/.test(entry.unitPrice)){
   inconsistent=true;
   continue;
  }
  const sent=d.invoicedQuantity,held=reserved.get(orderId)??0;
  const available=line.quantity-sent-held;
  if(!Number.isSafeInteger(sent)||sent<0||!Number.isSafeInteger(held)||held<0||!Number.isSafeInteger(available)||available<0){
   inconsistent=true;
   continue;
  }
  if(sent===line.quantity)continue;
  const quantity=Math.min(item.quantity,available);
  commitments.push({orderId,code:d.code,productId:item.productId,total:line.quantity,sent,held,available,quantity,
    unitPrice:line.unitNet,termDays:d.termDays,net:String(BigInt(quantity)*BigInt(line.unitNet))});
  item.quantity-=quantity;
 }
 return {commitments,current:outstanding.filter(i=>i.quantity>0),inconsistent};
}
