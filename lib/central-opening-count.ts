import {asciiDigits} from './batch-number';

export type CentralPart={id:string;code:string;name:string;unit:string;kind?:string;revision:number;location:string;
 ready:number;scrap:number;posted:boolean;lots:string[];blocked:boolean};
export type CentralDraft=CentralPart&{total:string;damaged:string;place:string};
export const faQty=(n:number)=>(n/1000).toLocaleString('fa-IR');
export function openingChange(p:Pick<CentralDraft,'total'|'damaged'|'unit'|'ready'|'scrap'>){
 function read(value:string){
  const v=asciiDigits(value.trim()).replace('٫','.');
  return /^\d{1,9}(\.\d{1,3})?$/.test(v)?Math.round(Number(v)*1000):NaN;
 }
 const total=read(p.total),scrap=read(p.damaged.trim()||'0'),ready=total-scrap,add=ready-p.ready,loss=scrap-p.scrap;
 const error=!Number.isFinite(total+scrap)||!total?'کل شمارش را مثبت و مقادیر را با حداکثر سه رقم اعشار وارد کنید.':
  p.unit==='عدد'&&(total%1000||scrap%1000)?'تعداد باید صحیح باشد.':scrap>total?'داغی بیشتر از کل شمارش است.':
  add<0||loss<0?'شمارش از ماندهٔ قبلی کمتر است. ابتدا مغایرت را بررسی کنید.':
  !add&&!loss?'مانده از قبل ثبت شده است. افزایشی برای ثبت ندارید.':'';
 return {total,scrap,ready,add,loss,error};
}
