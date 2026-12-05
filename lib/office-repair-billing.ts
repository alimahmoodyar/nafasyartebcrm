export const repairPaymentMethods = {card:'کارت‌خوان', transfer:'واریز بانکی', cash:'نقدی'};

export function officeRepairCase(data:any) {
 return data.domain==='home'&&!data.agentId&&!!data.intake;
}

function lineTotal(unitRial:string,quantity:number) {
 return ((BigInt(unitRial)*BigInt(quantity)+BigInt(999))/BigInt(1000)).toString();
}

function billLines(data:any,actual:boolean) {
 const parts=(data.lines||[]).map((line:any)=>{
  const quantity=actual?(data.repairs||[]).filter((part:any)=>part.lineId===line.id).reduce((sum:number,part:any)=>sum+part.quantity,0):line.quantity;
  const coverage=line.coverage==='paid'?'بر عهده مشتری':line.coverage==='part_warranty'?'گارانتی قطعه':'گارانتی دستگاه';
  return {name:line.name||line.partCode,quantity:quantity/1000,unit:line.unit||'عدد',amountRial:lineTotal(line.customerUnitRial,quantity),coverage};
 }).filter((line:any)=>line.quantity>0);
 const labor=(data.laborLines||[]).map((line:any)=>({name:line.name,quantity:1,unit:'خدمت',amountRial:line.customerRial,coverage:line.covered?'بر عهده شرکت':'بر عهده مشتری'}));
 const lines=[...parts,...labor];
 return {lines, totalRial:lines.reduce((sum,line)=>sum+BigInt(line.amountRial),BigInt(0)).toString()};
}

export const repairEstimate=(data:any)=>billLines(data,false);

export function issueRepairInvoice(data:any,id:string,at:string,actor:string) {
 if(!data.repairedAt||!['tested','delivered','closed'].includes(data.state))
  throw new Error('برای صدور صورت‌حساب، تعمیر و قبولی آزمون نهایی را ثبت کنید.');
 if(data.repairInvoice) throw new Error('صورت‌حساب این تعمیر قبلاً صادر شده است.');
 const bill=billLines(data,true);
 if(!bill.lines.length||BigInt(bill.totalRial)!==BigInt(data.customerTotal))
  throw new Error('ریز کار انجام‌شده با مبلغ تأییدشدهٔ تعمیر تطبیق ندارد.');
 return {...bill,id,at,actor,estimateVersion:data.estimateVersion};
}

export function repairPaymentBalance(data:any) {
 const total=BigInt(data.repairInvoice?.totalRial||'0');
 const paid=(data.repairPayments||[]).reduce((sum:bigint,payment:any)=>sum+BigInt(payment.amountRial),BigInt(0));
 return {paidRial:paid.toString(),remainingRial:(total-paid).toString()};
}
