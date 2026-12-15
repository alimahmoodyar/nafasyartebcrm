'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowRight,RefreshCw} from 'lucide-react';
import {Bar,BarChart,CartesianGrid,LabelList,Legend,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {formatDate,formatMonth,solarMonths,solarParts} from '@/lib/persian-date';
import {ActivationDossier} from './activation-dossier';
import type {ActivationDayDetails,ActivationReport} from '@/lib/warranty-activation-report';

const number=(n:number)=>n.toLocaleString('fa-IR');
const shortDay=(iso:string)=>{
 const {day,month}=solarParts(iso);
 return number(day)+' '+solarMonths[month-1];
};
const monthName=(iso:string)=>solarMonths[solarParts(iso).month-1];
const percent=new Intl.NumberFormat('fa-IR',{style:'percent',maximumFractionDigits:1});

export function ActivationReportPanel({active,load,loadDay,onBack,embedded=false}:{active:boolean;embedded?:boolean;load:(signal:AbortSignal)=>Promise<ActivationReport>;
 loadDay:(day:string,source:string,page:number,signal:AbortSignal)=>Promise<ActivationDayDetails>;onBack:()=>void}){
 const [selectedDay,setSelectedDay]=useState(''),[page,setPage]=useState(1);
 const [detail,setDetail]=useState<ActivationDayDetails|null>(null),[detailError,setDetailError]=useState('');
 const [data,setData]=useState<ActivationReport|null>(null);
 const [range,setRange]=useState('month');
 const [source,setSource]=useState('all');
 const [refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const back=useRef<HTMLButtonElement>(null);

 useEffect(()=>{
  if(!active)return;
  back.current?.focus();
 },[active]);
 useEffect(()=>{
  if(!active)return;
  const controller=new AbortController();
  let pending=false;
  async function read(){
   if(pending||controller.signal.aborted)return;
   pending=true;
   setLoading(true);
   setError('');
   try{
    const next=await load(controller.signal);
    if(!controller.signal.aborted)setData(next);
   }catch(error){
    if(!controller.signal.aborted){
     setData(null);
     setError(error instanceof Error?error.message:'دریافت گزارش انجام نشد.');
    }
   }finally{
    pending=false;
    if(!controller.signal.aborted)setLoading(false);
   }
  }
  void read();
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void read();},60000);
  return ()=>{controller.abort();clearInterval(timer);};
 },[active,load,refresh]);

 useEffect(()=>{
  if(!active||!selectedDay)return;
  const controller=new AbortController();
  setDetail(null);setDetailError('');
  loadDay(selectedDay,source,page,controller.signal).then(result=>{
   if(!controller.signal.aborted)setDetail(result);
  }).catch(error=>{
   if(!controller.signal.aborted)setDetailError((error as Error).message);
  });
  return ()=>controller.abort();
 },[active,selectedDay,source,page,loadDay,refresh]);
 function selectDay(day:string){
  if(day&&data&&day<=data.today){setSelectedDay(day);setPage(1);}
 }

 if(!active)return null;
 const days=data?(range==='month'?data.monthDays:data.daily.slice(-Number(range))):[];
 const showSite=source!=='staff',showStaff=source!=='site';
 const tally=(row:{site:number|null;staff:number|null})=>(showSite?row.site||0:0)+(showStaff?row.staff||0:0);
 const todayRow=days.find(row=>row.day===data?.today);
 const months=data?data.monthly.map(row=>({...row,selectedTotal:tally(row),reportedThrough:row.partial?data.today:row.end})):[];
 const completedMonths=months.filter(row=>!row.partial);
 const completed=completedMonths.at(-1),prior=completedMonths.at(-2),currentMonth=months.at(-1);
 const trend=completed&&prior&&prior.selectedTotal>0?(completed.selectedTotal-prior.selectedTotal)/prior.selectedTotal:null;
 return <section dir="rtl" className="panel inside activation-report" aria-label="گزارش فعال‌سازی">
  <header className="activation-report-heading">
   <h2>گزارش فعال‌سازی</h2>
   {!embedded&&<button ref={back} className="btn" type="button" onClick={onBack}><ArrowRight size={17} aria-hidden="true"/>بازگشت به فعال‌سازی</button>}
  </header>
  <div className="activation-report-actions">
   <button className="btn" type="button" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>
    <RefreshCw size={16} aria-hidden="true"/> {loading?'در حال به‌روزرسانی…':'به‌روزرسانی'}
   </button>
   {data&&<span className="subtle">آمار تا {formatDate(data.today)}</span>}
  </div>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {!data&&loading&&<p role="status">در حال دریافت گزارش…</p>}
  {data&&<>
   <section aria-labelledby="activation-report-daily" className="activation-report-section">
    <h3 id="activation-report-daily">فعال‌سازی گارانتی روزانه</h3>
    <div className="activation-report-filters">
     <label className="field">بازهٔ گزارش
      <select value={range} onChange={e=>{setRange(e.target.value);setSelectedDay('');setPage(1);}}>
       <option value="month">ماه شمسی جاری</option><option value="7">۷ روز اخیر</option><option value="14">۱۴ روز اخیر</option><option value="30">۳۰ روز اخیر</option>
      </select>
     </label>
     <label className="field">روش فعال‌سازی
      <select value={source} onChange={e=>{setSource(e.target.value);setPage(1);}}>
       <option value="all">همه</option><option value="site">فعال‌سازی گارانتی از سایت</option><option value="staff">پروفایل کارشناسان</option>
      </select>
     </label>
    </div>
    <p className="activation-report-totals" aria-live="polite">
     <span><strong>{number(days.reduce((sum,row)=>sum+tally(row),0))}</strong> ثبت گارانتی در بازه</span>
     <span><strong>{number(todayRow?tally(todayRow):0)}</strong> ثبت گارانتی امروز</span>
    </p>
    <div dir="ltr" className="activation-report-chart">
     <ResponsiveContainer width="100%" height="100%">
      <BarChart data={days} onClick={point=>{
       if(typeof point.activeLabel==='string')selectDay(point.activeLabel);
      }} margin={{top:10,right:4,left:4,bottom:5}} accessibilityLayer>
       <CartesianGrid vertical={false} strokeDasharray="3 3"/>
       <XAxis dataKey="day" tickFormatter={range==='month'?day=>number(solarParts(day).day):shortDay} interval={range==='month'?1:'preserveEnd'} minTickGap={10} tick={{fontSize:12}}/>
       <YAxis orientation="right" width={42} allowDecimals={false} tickFormatter={number}/>
       <Tooltip contentStyle={{direction:'rtl'}} labelFormatter={day=>formatDate(String(day))} formatter={value=>number(Number(value))}/>
       <Legend/>
       {showSite&&<Bar name="گارانتی از سایت" dataKey="site" stackId="activation" fill="var(--activation-site)"/>}
       {showStaff&&<Bar name="گارانتی از پروفایل کارشناس" dataKey="staff" stackId="activation" fill="var(--activation-staff)"/>}
      </BarChart>
     </ResponsiveContainer>
    </div>
    <details>
     <summary>جدول فعال‌سازی گارانتی به تفکیک روز</summary>
     <div className="activation-report-table">
      <table>
       <thead><tr><th scope="col">روز</th>{showSite&&<th scope="col">گارانتی از سایت</th>}{showStaff&&<th scope="col">گارانتی توسط کارشناس</th>}{source==='all'&&<th scope="col">جمع گارانتی</th>}</tr></thead>
       <tbody>{[...days].reverse().map(row=><tr key={row.day}><th scope="row">{row.site===null?formatDate(row.day):<button className="btn" type="button" onClick={()=>selectDay(row.day)}>{formatDate(row.day)}</button>}</th>
        {showSite&&<td>{row.site===null?'—':number(row.site)}</td>}{showStaff&&<td>{row.staff===null?'—':number(row.staff)}</td>}{source==='all'&&<td>{row.site===null?'—':number(tally(row))}</td>}
       </tr>)}</tbody>
      </table>
     </div>
    </details>
    {selectedDay&&<section aria-label="دستگاه‌های فعال‌شدهٔ روز">
     <h4>دستگاه‌های فعال‌شده در {formatDate(selectedDay)}</h4>
     {detailError?<p role="alert">{detailError}</p>:!detail?<p role="status">در حال دریافت دستگاه‌ها…</p>
      :detail.rows.length===0?<p>در این روز فعال‌سازی ثبت نشده است.</p>:detail.rows.map(row=>
       <details key={row.id}><summary><bdi>{row.serial}</bdi> · {row.customer.name||'نام مشتری ثبت نشده'}</summary>
        <ActivationDossier record={row} today={data.today}/>
       </details>)}
     {detail&&<div className="tools">
      {page>1&&<button className="btn" type="button" onClick={()=>setPage(value=>value-1)}>قبلی</button>}
      {detail.more&&<button className="btn" type="button" onClick={()=>setPage(value=>value+1)}>بعدی</button>}
     </div>}
    </section>}
   </section>
   <section className="activation-report-section" aria-labelledby="activation-report-monthly">
    <h3 id="activation-report-monthly">مجموع ثبت گارانتی ماه‌ها</h3>
    {currentMonth&&<>
     <p className="activation-report-totals" aria-live="polite">
      <span><strong>{number(currentMonth.selectedTotal)}</strong> ثبت گارانتی در {formatMonth(currentMonth.start)}</span>
     </p>
     <p className="subtle">از {formatDate(currentMonth.start)} تا {formatDate(currentMonth.reportedThrough)}{currentMonth.partial&&' · ماه جاری تا امروز'}</p>
    </>}
    {trend!==null&&completed&&prior&&<p className="subtle">{formatMonth(completed.start)} نسبت به {formatMonth(prior.start)} · {trend===0?'بدون تغییر':percent.format(Math.abs(trend))+(trend>0?' افزایش':' کاهش')}</p>}
    <div dir="ltr" className="activation-report-chart">
     <ResponsiveContainer width="100%" height="100%">
      <LineChart data={months} margin={{top:28,right:4,left:4,bottom:5}} accessibilityLayer>
       <CartesianGrid vertical={false} strokeDasharray="3 3"/>
       <XAxis dataKey="start" tickFormatter={monthName} minTickGap={7} tick={{fontSize:12}}/>
       <YAxis orientation="right" width={42} allowDecimals={false} tickFormatter={number}/>
       <Tooltip contentStyle={{direction:'rtl'}} labelFormatter={day=>{
        const row=months.find(item=>item.start===day);
        return row?formatMonth(row.start)+' · '+formatDate(row.start)+' تا '+formatDate(row.reportedThrough):formatMonth(String(day));
       }} formatter={value=>number(Number(value))}/>
       <Line name="تعداد ثبت گارانتی" dataKey="selectedTotal" stroke="var(--activation-site)" strokeWidth={3} dot={{r:4}}>
        <LabelList dataKey="selectedTotal" position="top" formatter={value=>number(Number(value))}/>
       </Line>
      </LineChart>
     </ResponsiveContainer>
    </div>
    <details>
     <summary>جدول فعال‌سازی گارانتی به تفکیک ماه</summary>
     <div className="activation-report-table">
      <table>
       <thead><tr><th scope="col">ماه شمسی</th><th scope="col">بازهٔ شمارش</th><th scope="col">تعداد ثبت گارانتی</th></tr></thead>
       <tbody>{[...months].reverse().map(row=><tr key={row.start}><th scope="row">{formatMonth(row.start)}</th>
        <td>{formatDate(row.start)} تا {formatDate(row.reportedThrough)}</td><td>{number(row.selectedTotal)}</td>
       </tr>)}</tbody>
      </table>
     </div>
    </details>
   </section>
  </>}
 </section>;
}
