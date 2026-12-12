import {parseCalendarDay,latinDigits} from './persian-date';
export type DailyUsdRow={id:string;revision:number;data:{day:string;rate:string}};
export function dailyUsdHistory(rows:DailyUsdRow[],day:string,search:string){
 const terms=latinDigits(search).replace(/[,٬\s]/g,'');
 return rows.filter(row=>(!day||row.data.day===day)&&row.data.rate.includes(terms))
  .sort((a,b)=>b.data.day.localeCompare(a.data.day));
}
export function averageUsdRate(points:{rate:number}[]){
 if(!points.length)return null;
 const count=BigInt(points.length);
 const sum=points.reduce((total,point)=>total+BigInt(point.rate),BigInt(0));
 return (sum+count/BigInt(2))/count;
}
export function dailyUsdSeries(rows:DailyUsdRow[],today:string,days:number){
 const end=Date.parse(today+'T12:00:00Z');
 const start=end-(days-1)*86400000;
 return rows.flatMap(({data})=>{
  const time=Date.parse(data.day+'T12:00:00Z');
  return time>=start&&time<=end?[{time,rate:Number(data.rate)}]:[];
 }).sort((a,b)=>a.time-b.time);
}
export function usdRate(value:unknown){const s=latinDigits(String(value??'')).replace(/[,٬\s]/g,'');if(!/^[1-9]\d{0,14}$/.test(s))throw Error('نرخ دلار باید ریال صحیح مثبت باشد.');return BigInt(s).toString();}
export function previewUsdRows(input:unknown,existing:any[],today:string){
 if(!Array.isArray(input)||input.length>1000)throw Error('فایل حداکثر ۱۰۰۰ ردیف داشته باشد.');const parsed=input.map((r:any,i:number)=>{try{const day=parseCalendarDay(r.day);if(!day||day>today)throw Error('تاریخ نامعتبر یا آینده است.');return {row:i+2,day,rate:usdRate(r.rate),error:''};}catch(e){return {row:i+2,day:'',rate:'',error:(e as Error).message};}}),counts=new Map<string,Set<string>>();for(const r of parsed)if(!r.error){const set=counts.get(r.day)||new Set();set.add(r.rate);counts.set(r.day,set);}
 const seen=new Set<string>();return parsed.map(r=>{if(r.error)return {...r,state:'error'};if(counts.get(r.day)!.size>1)return {...r,state:'error',error:'نرخ‌های متفاوت برای یک تاریخ در فایل ثبت شده است.'};const old=existing.find(x=>x.data.day===r.day);if(old)return {...r,state:'existing',rate:old.data.rate};if(seen.has(r.day))return {...r,state:'duplicate'};seen.add(r.day);return {...r,state:'new'};});
}
