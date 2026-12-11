import {economicStatements} from './economic-events';
import {localDay} from './persian-date';

type Payment={id:string;day:string;method:string;reference:string;amountRial:string};
export function repairAccounting(db:D1Database,caseId:string,revision:number,data:any,actor:string,payment?:Payment){
 const invoice=data.repairInvoice;
 if(!invoice||invoice.totalRial==='0')return [];
 const day=localDay(invoice.at);
 const dimensions={serviceCase:caseId,invoice:invoice.id,serial:data.serial,category:'home_repair'};
 const subtotal=(service:boolean)=>(invoice.lines||[]).filter((line:any)=>(line.unit==='خدمت')===service)
  .reduce((sum:bigint,line:any)=>sum+BigInt(line.amountRial),BigInt(0)).toString();
 const invoiceStatements=economicStatements(db,{kind:'repair_revenue',sourceId:caseId,sourceVersion:revision,
  operationId:invoice.id,once:true,day,actor:invoice.actor||actor,payload:{currency:'IRR',amount:invoice.totalRial,
   parts:invoice.partsRial??subtotal(false),labor:invoice.laborRial??subtotal(true),
   dimensions,description:'صورت‌حساب تعمیرات'}});
 if(!payment)return invoiceStatements;
 return [...invoiceStatements,...economicStatements(db,{kind:'repair_receipt',sourceId:caseId,sourceVersion:revision,
  operationId:payment.id,once:true,day:payment.day,actor,payload:{currency:'IRR',amount:payment.amountRial,
   dependsOn:['repair_revenue:'+invoice.id+':'+caseId],description:'دریافت وجه تعمیرات',
   ...(payment.day<day?{normalizationIssue:'دریافت پیش از تاریخ صورت‌حساب به بررسی پیش‌دریافت نیاز دارد.'}:{}),
   dimensions:{...dimensions,payment:payment.id,paymentMethod:payment.method,paymentReference:payment.reference}}})];
}
