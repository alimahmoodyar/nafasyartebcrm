'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowRight,RefreshCw} from 'lucide-react';
import {Bar,BarChart,CartesianGrid,LabelList,Legend,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {formatDate,formatMonth,solarMonths,solarParts} from '@/lib/persian-date';
import type {ActivationReport} from '@/lib/warranty-activation-report';

const number=(n:number)=>n.toLocaleString('fa-IR');
const shortDay=(iso:string)=>{
 const {day,month}=solarParts(iso);
 return number(day)+' '+solarMonths[month-1];
};
const monthName=(iso:string)=>solarMonths[solarParts(iso).month-1];
const percent=new Intl.NumberFormat('fa-IR',{style:'percent',maximumFractionDigits:1});

export function ActivationReportPanel({active,load,onBack}:{active:boolean;load:(signal:AbortSignal)=>Promise<ActivationReport>;onBack:()=>void}){
 const [data,setData]=useState<ActivationReport|null>(null);
 const [range,setRange]=useState(7);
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

 if(!active)return null;
 const days=data?.daily.slice(-range)||[];
 const showSite=source!=='staff',showStaff=source!=='site';
 const tally=(row:{site:number;staff:number})=>(showSite?row.site:0)+(showStaff?row.staff:0);
 const months=data?data.monthly.map(row=>({...row,selectedTotal:tally(row),reportedThrough:row.partial?data.today:row.end})):[];
 const completedMonths=months.filter(row=>!row.partial);
 const completed=completedMonths.at(-1),prior=completedMonths.at(-2),currentMonth=months.at(-1);
 const trend=completed&&prior&&prior.selectedTotal>0?(completed.selectedTotal-prior.selectedTotal)/prior.selectedTotal:null;
 return <section dir="rtl" className="panel inside activation-report" aria-label="گزارش فعال‌سازی">
  <header className="activation-report-heading">
   <h2>گزارش فعال‌سازی</h2>
   <button ref={back} className="btn" type="button" onClick={onBack}><ArrowRight size={17} aria-hidden="true"/>بازگشت به فعال‌سازی</button>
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
      <select value={range} onChange={e=>setRange(Number(e.target.value))}>
       <option value="7">۷ روز اخیر</option><option value="14">۱۴ روز اخیر</option><option value="30">۳۰ روز اخیر</option>
      </select>
     </label>
     <label className="field">روش فعال‌سازی
      <select value={source} onChange={e=>setSource(e.target.value)}>
       <option value="all">همه</option><option value="site">فعال‌سازی گارانتی از سایت</option><option value="staff">پروفایل کارشناسان</option>
      </select>
     </label>
    </div>
    <p className="activation-report-totals" aria-live="polite">
     <span><strong>{number(days.reduce((sum,row)=>sum+tally(row),0))}</strong> ثبت گارانتی در بازه</span>
     <span><strong>{number(days.at(-1)?tally(days.at(-1)!):0)}</strong> ثبت گارانتی امروز</span>
    </p>
    <div dir="ltr" className="activation-report-chart">
     <ResponsiveContainer width="100%" height="100%">
      <BarChart data={days} margin={{top:10,right:4,left:4,bottom:5}} accessibilityLayer>
       <CartesianGrid vertical={false} strokeDasharray="3 3"/>
       <XAxis dataKey="day" tickFormatter={shortDay} minTickGap={20} tick={{fontSize:12}}/>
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
       <tbody>{[...days].reverse().map(row=><tr key={row.day}><th scope="row">{formatDate(row.day)}</th>
        {showSite&&<td>{number(row.site)}</td>}{showStaff&&<td>{number(row.staff)}</td>}{source==='all'&&<td>{number(tally(row))}</td>}
       </tr>)}</tbody>
      </table>
     </div>
    </details>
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
