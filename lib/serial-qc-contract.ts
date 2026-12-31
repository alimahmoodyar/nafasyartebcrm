export const connections={wire:'اتصال صحیح و محکم سیم‌ها',socket:'جا خوردن و محکم بودن سوکت‌ها',air:'نشتی اتصالات پنوماتیک'};
export const appearance={body:'ظاهر دستگاه',tankLabel:'وجود، سلامت و خوانایی لیبل داخلی روی مخزن زئولیت',frontLabel:'وجود، سلامت و خوانایی لیبل روی کاور جلو',wheels:'سلامت چرخ‌ها',lock:'عملکرد قفل چرخ‌ها',power:'عملکرد سنسور قطع برق',valve:'عملکرد سوپاپ لیوان',cup:'نشتی لیوان'};
export const senses={sound:'صدا · بررسی شنیداری',vibration:'لرزش · بررسی چشمی'};
export const measurements={panel:'خلوص پنل (%)',reference:'خلوص شاهد (%)',temperature:'دمای پنل (°C)',low:'کمینهٔ فشار پنل',high:'بیشینهٔ فشار پنل',fan:'دور فن (دور در دقیقه)'};
export const oxygen={outlet:'فشار خروجی اکسیژن (PSI)'};
export const gauge={min:'کمینهٔ فشار گیج نبولایزر',max:'بیشینهٔ فشار گیج نبولایزر'};
export const labels={backLabel:'لیبل پشت دستگاه',cartonLabel:'لیبل روی کارتن'};
export const packing={nasal:'شیلنگ نازال اکسیژن',cord:'سیم برق ورودی',glass:'لیوان اکسیژن',filters:'فیلترهای درِ بغل'};
export const leaks={nebulizer:'نشتی خروجی نبولایزر'};
export const titles:Record<string,string>={...connections,...appearance,...measurements,...oxygen,...leaks,...gauge,...senses,...packing,...labels,backCode:'سریال لیبل پشت دستگاه',cartonCode:'سریال لیبل کارتن',
 soundDetail:'تجهیز و نتیجهٔ آزمون صدا',vibrationDetail:'تجهیز و نتیجهٔ آزمون لرزش',soundResult:'آزمون مجدد صدا',vibrationResult:'آزمون مجدد لرزش'};
export const waitForPacking=5*60*1000;
export type Stage='device'|'pack';
export type Answers=Record<string,string>;
export const stepName={device:'پیش از بستن بدنه',pack:'پیش از بستن کارتن'};
export const digits=(s:string)=>s.replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)&15)).replace('٫','.').trim();
export type Stamp={stage:Stage;at:string;by:string;id:string;result:'pass'|'fail'|'pending'};
export type SerialRow={serial:string;model:string;stage:Stage|'done';revision:number;generation:string;buildRevision:number;first?:Stamp;last?:Stamp};
export type Check=Stamp&{answers:Answers;notes:string;flow:number;generation:string};
export type Detail={serverNow:string;row:SerialRow;history:Check[];inspector:string;more?:string};
export function inspect(stage:Stage,input:Answers,serial:string){
 const answers:Answers={},problems:string[]=[],missing:string[]=[];
 let pending=false;
 function take(k:string,options?:string[]){
  const raw=input[k],s=typeof raw==='string'?raw.trim():'';
  if(!s||s.length>500||options&&!options.includes(s)){missing.push(titles[k]);return ''}
  answers[k]=s;return s;
 }
 for(const k of Object.keys(stage==='pack'?packing:{...connections,...appearance,...leaks})){
  if(take(k,['pass','fail'])==='fail')problems.push(titles[k]);
 }
 if(stage==='pack'){
  for(const [key,code] of [['backLabel','backCode'],['cartonLabel','cartonCode']]){
   const v=take(key,['pass','fail']);
   if(v==='fail')problems.push(titles[key]+' نصب نشده است');
   if(v==='pass'){
    const s=digits(take(code));
    if(s){answers[code]=s;if(!/^\d{6}$/.test(s)||s!==serial)problems.push(titles[key]+' با سریال دستگاه تطبیق ندارد')}
   }
  }
 }
 if(stage==='device'){
  for(const k of Object.keys({...measurements,...oxygen,...gauge})){
   const raw=take(k);if(!raw)continue;
   const s=digits(raw);
   if(!/^-?\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s))){missing.push(titles[k]);continue}
   answers[k]=s;
  }
  if(+answers.low>+answers.high)missing.push('کمینه و بیشینهٔ فشار پنل جابه‌جا هستند');
  if(+answers.min>+answers.max)missing.push('کمینه و بیشینهٔ گیج نبولایزر جابه‌جا هستند');
  if(+answers.fan<1300)problems.push('دور فن کمتر از ۱٬۳۰۰ است');
  if(+answers.outlet<0.5||+answers.outlet>0.7)problems.push('فشار خروجی اکسیژن خارج از بازهٔ ۰٫۵ تا ۰٫۷ PSI است');
  for(const k of Object.keys(senses)){
   const v=take(k,['pass','fail','suspect']);
   if(v==='fail')problems.push(titles[k]);
   if(v==='suspect'){
    if(!input[k+'Result']&&!input[k+'Detail']){pending=true;continue}
    take(k+'Detail');if(take(k+'Result',['pass','fail'])==='fail')problems.push(titles[k+'Result']);
   }
  }
 }
 return {answers,problems,missing,pending};
}
