'use client';

import {useEffect,useState} from 'react';
import {Activity,Clock3,RefreshCw,Users} from 'lucide-react';
import {DailyWorkNotice,useDailyWorkTracker} from '@/components/trace/daily-work-tracker';
import {SolarDate} from '@/components/trace/solar-date';
import {type DailyWorkReport} from '@/lib/daily-work-contract';
import {calendarTimeZone,formatDate,localDay} from '@/lib/persian-date';

const nf=new Intl.NumberFormat('fa-IR');
const time=new Intl.DateTimeFormat('fa-IR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:calendarTimeZone});
function duration(seconds:number){
 const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),remainder=seconds%60;
 return [hours&&nf.format(hours)+' ساعت',minutes&&nf.format(minutes)+' دقیقه',remainder&&nf.format(remainder)+' ثانیه'].filter(Boolean).join(' و ')||'کمتر از ۳۰ ثانیه';
}

export function DailyWorkPanel({accountId}:{accountId:string}){
 useDailyWorkTracker(accountId);
 const [date,setDate]=useState('');
 const [today,setToday]=useState(localDay);
 const [name,setName]=useState(''),[search,setSearch]=useState('');
 const [page,setPage]=useState(1),[changed,refresh]=useState(0);
 const [result,setResult]=useState<DailyWorkReport|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const selectedDay=date||today;
 useEffect(()=>{
  const controller=new AbortController();
  let running=false;
  async function load(){
   if(running||controller.signal.aborted)return;
   running=true;
   setError('');
   const query=new URLSearchParams({day:selectedDay,page:String(page),name:search});
   try{
    const response=await fetch('/api/admin/daily-work?'+query,{cache:'no-store',signal:controller.signal});
    const next=await response.json() as DailyWorkReport&{error?:string};
    if(!response.ok)throw Error(next.error||'دریافت گزارش انجام نشد.');
    if(!controller.signal.aborted)setResult(next);
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'دریافت گزارش انجام نشد.')}
   finally{running=false;if(!controller.signal.aborted)setLoading(false)}
  }
  setLoading(true);
  setResult(null);
  void load();
  const timer=setInterval(()=>{
   if(document.visibilityState!=='visible')return;
   const now=localDay();
   setToday(now);
   if(!date&&now!==selectedDay){setPage(1);return}
   if(selectedDay===now)void load();
  },60_000);
  return ()=>{controller.abort();clearInterval(timer)};
 },[date,selectedDay,page,search,changed]);
 return <>
  <DailyWorkNotice/>
  <form className="flow-card daily-work-filters" onSubmit={event=>{event.preventDefault();setSearch(name.trim());setPage(1);refresh(n=>n+1)}}>
   <SolarDate label="روز گزارش" value={selectedDay} onChange={value=>{setDate(value);setPage(1)}}/>
   <label className="field">نام همکار<input value={name} maxLength={100} onChange={event=>setName(event.target.value)} placeholder="جست‌وجو با نام"/></label>
   <button type="submit" className="btn primary">نمایش گزارش</button>
   <button type="button" className="btn" onClick={()=>{setDate('');setToday(localDay());setPage(1);refresh(n=>n+1)}}>امروز</button>
  </form>
  {error&&<p className="notice error" role="alert">{error} <button className="link" onClick={()=>refresh(n=>n+1)}>تلاش دوباره</button></p>}
  {loading&&<p role="status">در حال دریافت گزارش…</p>}
  {result&&!error&&<>
   <div className="flow-card daily-work-summary"><div><Users size={19} aria-hidden="true"/> <strong>{nf.format(result.total)} حساب با فعالیت ثبت‌شده</strong><span>{formatDate(result.day)}</span></div>
    <button type="button" className="btn" onClick={()=>refresh(n=>n+1)}><RefreshCw size={16} aria-hidden="true"/> تازه‌سازی</button>
   </div>
   {!result.total?<p className="flow-card">{search?'برای این نام در روز انتخاب‌شده فعالیتی ثبت نشده است.':'برای این روز فعالیتی ثبت نشده است.'}</p>:
    <div className="daily-work-people">
     {result.people.map(person=><details className="flow-card daily-work-person" key={person.key}>
      <summary>
       <strong>{person.name}</strong>
       <span><Activity size={16} aria-hidden="true"/> {person.seconds?duration(person.seconds)+' فعال':'زمان فعال ثبت نشده'}</span>
       <span>{nf.format(person.allForms.completed)} فرم ثبت‌شده{person.allForms.drafts>0?' · '+nf.format(person.allForms.drafts)+' پیش‌نویس':''}</span>
       <span>{person.allForms.meanSeconds===null?'زمان تکمیل اندازه‌گیری نشده':('میانگین '+nf.format(person.allForms.measuredCompleted)+' فرم زمان‌دار · '+duration(person.allForms.meanSeconds))}</span>
       <small className="daily-work-breakdown">{[
        ...person.formRows.map(row=>{
         const count=row.source==='audit'?row.completed:row.totals.completed+row.totals.drafts;
         return count?row.label+' ('+nf.format(count)+')':row.label+' (فعالیت روی فرم)';
        }),
        ...person.activities.filter(action=>!action.forms).map(action=>action.label+' ('+nf.format(action.count)+')')
       ].join('، ')||'برای این حساب در این روز، فرم یا اقدام ثبت‌شده‌ای در گزارش پیدا نشد.'}</small>
      </summary>
      <div className="daily-work-detail">
       <p><Clock3 size={16} aria-hidden="true"/> اولین فعالیت {time.format(new Date(person.firstAt))} · آخرین فعالیت {time.format(new Date(person.lastAt))}</p>
       {person.activities.some(action=>!action.forms)&&<section><h2>کارهای ثبت‌شده</h2><ul>{person.activities.filter(action=>!action.forms).map(action=><li key={action.action}>{action.label} · {nf.format(action.count)} بار · آخرین ثبت {time.format(new Date(action.lastAt))}</li>)}</ul></section>}
       {person.formRows.map(row=>{
        if(row.source==='audit')return <section key={row.action} className="daily-work-form">
         <h2>{row.label}</h2><div className="daily-work-values">
          <span>فرم ثبت‌شده <strong>{nf.format(row.completed)}</strong></span>
          <span>میانگین زمان تکمیل <strong>{row.measured?duration(Math.round(row.seconds/row.measured)):'اندازه‌گیری نشده'}</strong>{row.measured>0&&<small>از {nf.format(row.measured)} فرم دارای اندازه‌گیری</small>}</span>
          <span>دفعات ثبت <strong>{nf.format(row.saves)}</strong></span>
          <span>آخرین ثبت <strong>{time.format(new Date(row.lastAt))}</strong></span>
         </div>
        </section>;
        const totals=row.totals;
        return <section key={row.kind} className="daily-work-form">
         <h2>{row.label}</h2>
         <div className="daily-work-values">
          <span>زمان فعال روی فرم <strong>{totals.seconds?duration(totals.seconds):'ثبت نشده'}</strong></span>
          <span>ثبت نهایی <strong>{nf.format(totals.completed)}</strong></span>
          <span>پیش‌نویس <strong>{nf.format(totals.drafts)}</strong></span>
          <span>میانگین زمان تکمیل <strong>{totals.meanSeconds===null?'ثبت نشده':duration(totals.meanSeconds)}</strong>{totals.measuredCompleted>0&&<small>از {nf.format(totals.measuredCompleted)} فرم دارای اندازه‌گیری</small>}</span>
         </div>
        </section>;
       })}
      </div>
     </details>)}
    </div>}
   {result.pages>1&&<nav className="tools" aria-label="صفحه‌های گزارش"><button type="button" className="btn" disabled={page<=1} onClick={()=>setPage(page-1)}>صفحهٔ قبل</button><span>{nf.format(page)} از {nf.format(result.pages)}</span><button type="button" className="btn" disabled={page>=result.pages} onClick={()=>setPage(page+1)}>صفحهٔ بعد</button></nav>}
   <p className="subtle">روزها به وقت تهران‌اند. ثبت تکراری همان فرم از یک نوع برای همان همکار در همان روز یک بار در تعداد فرم‌ها حساب می‌شود. میانگین زمان تکمیل از فرم‌های دارای زمان اندازه‌گیری‌شده محاسبه می‌شود.</p>
  </>}
 </>;
}
