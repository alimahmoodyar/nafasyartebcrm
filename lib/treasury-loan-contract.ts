import {AccessError} from './authorization';
import {moneyMicro,moneyText} from './costing';
import {isIsoDay} from './persian-date';

export type LoanCost={interest:string;fee:string;capitalizedInterest:string;capitalizedFee:string};
export type LoanInstallment=LoanCost&{id:string;due:string;accrualDay:string;principal:string};
export type LoanAllocation={principal:string;interest:string;fee:string};
export const loanParts=['principal','interest','fee'] as const;
export type LoanLink={id:string;kind:'draw'|'installment';installmentId?:string};

const zero=BigInt(0);
const amount=(value:unknown)=>moneyMicro(value||'0');
const fail=(message:string):never=>{throw new AccessError(message,400);};
const day=(value:unknown)=>isIsoDay(value)?value:fail('تاریخ تقویم تسهیلات معتبر نیست.');
const text=(value:unknown,max=200)=>typeof value==='string'&&value.trim()&&value.trim().length<=max
 ?value.trim():fail('عنوان، بانک، شماره یا توضیح تسهیلات را کامل کنید.');
const rial=(value:unknown)=>{
 try{return moneyText(amount(value));}
 catch{return fail('مبلغ ریالی تسهیلات معتبر نیست.');}
};
export const loanSum=(row:LoanAllocation)=>loanParts.reduce((sum,key)=>sum+amount(row[key]),zero);
export const loanCost=(row:LoanCost)=>amount(row.interest)+amount(row.fee);
export const loanCapital=(row:LoanCost)=>amount(row.capitalizedInterest)+amount(row.capitalizedFee);

export function loanTerms(b:any){
 const title=text(b.title),party=text(b.party),number=text(b.number),signed=day(b.signedDay),drawDue=day(b.drawDue);
 const principal=rial(b.principal),withheldFee=rial(b.withheldFee),purpose=text(b.purpose,500);
 const repaymentDestination=text(b.repaymentDestination);
 if(drawDue<signed||amount(principal)<=zero||amount(withheldFee)>=amount(principal))fail('موعد دریافت، اصل تسهیلات و کارمزد کسرشده را بررسی کنید.');
 if(!Array.isArray(b.installments)||b.installments.length===0||b.installments.length>120)fail('۱ تا ۱۲۰ ردیف مستند از برنامهٔ بانک لازم است.');
 const installments:LoanInstallment[]=b.installments.map((row:any,index:number)=>{
  const item:LoanInstallment={id:String(index+1),due:day(row?.due),accrualDay:day(row?.accrualDay||row?.due),
   principal:rial(row?.principal),interest:rial(row?.interest),fee:rial(row?.fee),
   capitalizedInterest:rial(row?.capitalizedInterest),capitalizedFee:rial(row?.capitalizedFee)};
  if(loanCost(item)>zero&&!row.accrualDay)fail('تاریخ شناسایی مخارج را از جدول مستند بانک وارد کنید.');
  if(item.due<signed||item.accrualDay<signed||item.accrualDay>item.due||loanSum(item)===zero)
   fail('تاریخ شناسایی مخارج باید بین قرارداد و سررسید باشد و مبلغ ردیف مثبت باشد.');
  if(amount(item.capitalizedInterest)>amount(item.interest)||amount(item.capitalizedFee)>amount(item.fee))
   fail('مبلغ قابل انتساب به دارایی نمی‌تواند از سود یا کارمزد همان ردیف بیشتر باشد.');
  return item;
 });
 if(installments.reduce((sum,row)=>sum+amount(row.principal),zero)!==amount(principal))fail('جمع اصل اقساط باید برابر اصل مصوب تسهیلات باشد.');
 const capitalizationBasis=installments.some(row=>loanCapital(row)>zero)?text(b.capitalizationBasis,700):'';
 return {title,party,number,signedDay:signed,drawDue,principal,withheldFee,purpose,repaymentDestination,installments,capitalizationBasis};
}

export function loanBalance(rows:any[],facility:any){
 const cash=rows.filter(row=>row.type==='treasury_movement'&&row.data.loan?.id===facility.id).map(row=>row.data);
 const receipts=cash.filter(row=>row.loan.kind==='draw');
 const firstDraw=receipts.map(row=>row.day as string).sort()[0]||null;
 const drawn=receipts.reduce((total,row)=>total+amount(row.loan.principal),zero);
 let paidPrincipal=zero,paidCosts=zero;
 const installments=(facility.data.installments as LoanInstallment[]).map(terms=>{
  const payments=cash.filter(row=>row.loan.kind==='installment'&&row.loan.installmentId===terms.id);
  const paid=Object.fromEntries(loanParts.map(key=>[key,payments.reduce((sum,row)=>sum+amount(row.loan[key]),zero)])) as Record<keyof LoanAllocation,bigint>;
  paidPrincipal+=paid.principal;
  paidCosts+=paid.interest+paid.fee;
  const remaining=Object.fromEntries(loanParts.map(key=>[key,moneyText(amount(terms[key])-paid[key])])) as LoanAllocation;
  const request=rows.find(row=>row.type==='treasury_request'&&row.data.loan?.id===facility.id
   &&row.data.loan.installmentId===terms.id&&!['rejected','cancelled'].includes(row.data.state));
  return {...terms,remaining,totalRemaining:moneyText(loanSum(remaining)),requestId:request?.id||''};
 });
 return {firstDraw,drawn:moneyText(drawn),paidPrincipal:moneyText(paidPrincipal),outstanding:moneyText(drawn-paidPrincipal),
  paidCosts:moneyText(paidCosts),installments};
}

export function loanPaymentAllocation(b:any,remainder:LoanAllocation,paid:string,outstanding:string){
 const provided=[b.loanPrincipal,b.loanInterest,b.loanFee].some(value=>value!==undefined&&value!=='');
 const split=!provided&&loanSum(remainder)===amount(paid)?remainder:{principal:rial(b.loanPrincipal),interest:rial(b.loanInterest),fee:rial(b.loanFee)};
 if(loanSum(split)!==amount(paid)||loanParts.some(key=>amount(split[key])>amount(remainder[key]))
  ||amount(split.principal)>amount(outstanding))fail('تفکیک اصل، سود و کارمزد باید با مبلغ پرداخت و ماندهٔ واقعی قابل پرداخت برابر و سازگار باشد.');
 return split;
}

export const loanAccrualId=(loanId:string,installmentId:string)=>'loan_cost:'+loanId+':'+installmentId;
