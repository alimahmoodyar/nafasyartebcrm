export const repairPaymentMethods = {card:'کارت‌خوان', transfer:'واریز بانکی', cash:'نقدی'};

export function officeRepairCase(data:any) {
 return data.domain==='home'&&!data.agentId&&!!data.intake;
}

export function officeRepairProgress(data:any){
 switch(data.state){
  case 'received':return data.repairReview?.pending?'بازبینی برآورد بر اساس مصرف واقعی':'عیب‌یابی و برآورد هزینه';
  case 'diagnosed':return data.repairReview&&data.consent?.approved===false?'برآورد اصلاحی تأیید نشد · در انتظار پیگیری':data.consent?.approved?'تأیید مشتری · در انتظار بررسی گارانتی':'منتظر تأیید تعمیر توسط مشتری';
  case 'approved':return data.consent?.approved?'تأیید شروع تعمیر دستگاه':'تأمین قطعه و انجام تعمیر';
  case 'repaired':return 'ثبت آزمون پس از تعمیر';
  case 'tested':return 'منتظر تحویل دستگاه به مشتری';
  case 'declined':return 'منتظر تحویل دستگاه بدون تعمیر';
  case 'delivered':return 'دستگاه تحویل داده شده است';
  default:return 'اقدام فنی بازی برای این پرونده وجود ندارد';
 }
}

export function repairLineTotal(unitRial:string,quantity:number) {
 return ((BigInt(unitRial)*BigInt(quantity)+BigInt(999))/BigInt(1000)).toString();
}

function billGroups(data:any,actual:boolean) {
 const parts=(data.lines||[]).map((line:any)=>{
  const quantity=actual?(data.repairs||[]).filter((part:any)=>part.lineId===line.id).reduce((sum:number,part:any)=>sum+part.quantity,0):line.quantity;
  const coverage=line.coverage==='paid'?'بر عهده مشتری':line.coverage==='part_warranty'?'گارانتی قطعه':'گارانتی دستگاه';
  return {name:line.name||line.partCode,quantity:quantity/1000,unit:line.unit||'عدد',amountRial:repairLineTotal(line.customerUnitRial,quantity),coverage,...(line.withoutLabor?{withoutLabor:true}:{})};
 }).filter((line:any)=>line.quantity>0);
 const labor=(data.laborLines||[]).map((line:any)=>({name:line.name,quantity:1,unit:'خدمت',amountRial:line.customerRial,coverage:line.covered?'بر عهده شرکت':'بر عهده مشتری'}));
 return {parts,labor};
}

const totalOf=(lines:{amountRial:string}[])=>lines.reduce((sum,line)=>sum+BigInt(line.amountRial),BigInt(0));
export function repairEstimate(data:any){
 const {parts,labor}=billGroups(data,false);
 const partsRial=totalOf(parts),laborRial=totalOf(labor);
 return {lines:[...parts,...labor],partsRial:partsRial.toString(),laborRial:laborRial.toString(),totalRial:(partsRial+laborRial).toString()};
}

export function issueRepairInvoice(data:any,id:string,at:string,actor:string) {
 if(!data.repairedAt||!['tested','delivered','closed'].includes(data.state))
  throw new Error('برای صدور صورت‌حساب، تعمیر و قبولی آزمون نهایی را ثبت کنید.');
 if(data.repairInvoice) throw new Error('صورت‌حساب این تعمیر قبلاً صادر شده است.');
 const {parts,labor}=billGroups(data,true),lines=[...parts,...labor];
 const bill={lines,totalRial:totalOf(lines).toString(),partsRial:totalOf(parts).toString(),laborRial:totalOf(labor).toString()};
 if(!bill.lines.length||BigInt(bill.totalRial)!==BigInt(data.customerTotal))
  throw new Error('ریز کار انجام‌شده با مبلغ تأییدشدهٔ تعمیر تطبیق ندارد.');
 return {...bill,id,at,actor,estimateVersion:data.estimateVersion};
}

export function repairPaymentBalance(data:any) {
 const total=BigInt(data.repairInvoice?.totalRial||'0');
 const paid=(data.repairPayments||[]).reduce((sum:bigint,payment:any)=>sum+BigInt(payment.amountRial),BigInt(0));
 return {paidRial:paid.toString(),remainingRial:(total-paid).toString()};
}
