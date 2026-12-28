'use client';
import {useEffect,useRef,useState} from 'react';
import {Activity} from 'lucide-react';
import {assess,GasTest,observation,sampleCount,SignalWindow,stagedResponse} from './oxygen-health';

const labels={
 wait:'در انتظار دادهٔ کافی',scatter:'آشفتگی شدید سیگنال',phase:'اختلاف لبه‌ها غیرعادی است',
 weak:'پاسخ به اکسیژن ضعیف یا معکوس است',return:'بازگشت به هوا ناقص است',settling:'منتظر پایداری گاز و دما',
 signal:'سیگنال پایدار است · پاسخ گاز بررسی نشده',clear:'در داده‌های بررسی‌شده مورد مشکوکی دیده نشد'
};
const steps={
 idle:'با هوای محیط پایدار شروع کنید. هنگام تغییر به اکسیژن شاهد ۹۰ تا ۹۸٪، دکمهٔ شروع را بزنید.',
 rise:'صبر کنید شاهد و سیگنال پایدار شوند. هم‌زمان با برگشت به هوای محیط دکمهٔ برگشت را بزنید.',
 fall:'وقتی شاهد دوباره هوای محیط را نشان داد و سیگنال پایدار شد، پایان را بزنید.',
 done:'آزمون رفت و برگشت تمام شد. زمان‌ها تقریبی‌اند و تأخیر مسیر گاز و میانگین‌گیری را هم شامل می‌شوند.',
 interrupted:'آزمون گاز به علت وقفه، تغییر وضعیت یا پایان مهلت متوقف شد. از هوای محیط دوباره شروع کنید.'
};
const sec=(v?:number)=>v===undefined?'نامشخص':v.toFixed(1)+' ثانیه';
export function OxygenHealthPanel({words,at,paused}:{words:number[];at:number;paused:boolean}){
 const signal=useRef(new SignalWindow()),gas=useRef(new GasTest());
 const [,render]=useState(0);
 useEffect(()=>{
  if(paused){signal.current.reset();gas.current.interrupt()}
  else{
   const p=observation(words,at),s=signal.current;
   const last=s.samples.at(-1);
   s.add(p);
   if(last&&s.samples.length===1)gas.current.interrupt();
   if(s.samples.length)gas.current.add(p);else gas.current.interrupt();
  }
  render(n=>n+1);
 },[words,at,paused]);
 const s=signal.current.stats(),g=gas.current,phase=g.phase;
 const live=signal.current.samples.at(-1)?.seq===words[8]&&!paused;
 const staged=stagedResponse(words),r=phase==='idle'?staged:g.result;
 const result=assess(live?s:undefined,r,g.poorReturn);
 const state=g.running&&result==='clear'?'settling':result;
 const canMark=live&&s?.stable&&!s.phase&&(phase==='idle'||g.ready);
 function next(){
  const time=Date.now();
  if(!canMark||!s||time-at>1300)return;
  if(phase==='idle')g.begin(s.x,time);else g.mark(s.x,time);
  render(n=>n+1);
 }
 const message=state==='scatter'||state==='phase'?'پس از پایداری گاز، تغذیه، اتصال و نصب فرستنده و گیرنده را بررسی کنید.':
  state==='weak'||state==='return'?'شاهد، دبی و اتصالات مسیر گاز را بررسی و آزمون را تکرار کنید.':'';
 return <section className="ox-screen" aria-label="بررسی سلامت سنسور" data-state={paused?'pause':state}>
 <div className="ox-screen-title"><strong><Activity size={17} aria-hidden="true"/>تست سلامت سخت‌افزاری</strong>
 <b role="status">{paused?'بررسی موقتاً متوقف است':labels[state]}</b></div>
 {live&&s?<div className="ox-signals">
 <span>اختلاف لبه‌ها <bdi>{s.edge.toFixed(1)}</bdi></span>
 <span>نوسان سیگنال <bdi>{s.span.toFixed(1)}</bdi></span>
 <span>تغییر دمای لوله <bdi>{s.drift.toFixed(1)} °C</bdi></span>
 <span>دریافت در ثانیه <bdi>{s.rate.toFixed(1)}</bdi></span>
 </div>:!paused&&<div>{words[61]!==48||words[9]&35?'منتظر تکمیل ۴۸ نمونهٔ معتبر سنسور':'خواندن تازه'} · {signal.current.samples.length} از {sampleCount}</div>}
 {message&&<div>{message}</div>}
 {r&&!paused&&<div>تغییر سیگنال هوا تا اکسیژن {g.result?'در تست دستی':'از نقاط موقت'} <bdi>{r.delta.toFixed(1)}</bdi>{r.weak?' · پاسخ کم یا معکوس':''}</div>}
 <small>غربالگری آزمایشی است. نشتی یا سلامت قطعی را مشخص نمی‌کند و مانع کالیبراسیون نمی‌شود.</small>
 <details><summary>آزمون اختیاری هوا و اکسیژن و جزئیات سیگنال</summary>
 {live&&s&&<div>در {sampleCount} خواندن اخیر، {s.outside} مورد خارج از بازهٔ آزمایشی ۸۵۰ تا ۱۰۰۰ و {s.jumps} پرش بزرگ دیده شد. اعداد لبه و نوسان بر حسب واحد داخلی سنسورند.</div>}
 <div>{steps[phase]}</div>
 {phase!=='done'&&phase!=='interrupted'&&!canMark&&<small>برای شروع یا ادامه، منتظر پایداری سیگنال و دما بمانید. هر مرحله حداقل ۴ ثانیه طول می‌کشد.</small>}
 {phase==='done'&&<div>زمان رسیدن به ۹۰٪ تغییر · رفت {sec(g.rise)} · برگشت {sec(g.fall)} · اختلاف با هوای اولیه <bdi>{g.residual?.toFixed(1)}</bdi></div>}
 <div className="ox-row">
 {phase!=='done'&&phase!=='interrupted'&&<button type="button" className="btn" disabled={!canMark} onClick={next}>
 {phase==='idle'?'شروع تغییر به اکسیژن':phase==='rise'?'برگشت به هوا':'پایان تست سلامت'}</button>}
 {phase!=='idle'&&<button type="button" className="btn" onClick={()=>{gas.current=new GasTest();render(n=>n+1)}}>از نو</button>}
 </div>
 <small>فقط روی میز تست جدا از بیمار و دستگاه. نتیجه در همین صفحه می‌ماند و روی برد نوشته نمی‌شود. هر مرحله تا ۳ دقیقه فرصت دارد.</small>
 </details></section>
}
