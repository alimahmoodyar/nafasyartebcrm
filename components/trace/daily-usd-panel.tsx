'use client';
import {useEffect,useState} from 'react';
import {CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {formatDate,persianDigits,solarDateText} from '@/lib/persian-date';
import {averageUsdRate,dailyUsdHistory,dailyUsdSeries,type DailyUsdRow} from '@/lib/daily-usd';
import {NumberInput} from './number-input';
import {RefreshButton} from './refresh-button';
import {SolarCalendarDate} from './solar-calendar-date';

const historyPageSize=10;
const number=new Intl.NumberFormat('fa-IR');
type Rates={today:string;rates:DailyUsdRow[]};
type ImportRow={day:string;rate:string};
type PreviewRow=ImportRow&{row:number;state:'new'|'existing'|'duplicate'|'error';error:string};
const previewStates={new:'قابل ثبت',existing:'قبلاً ثبت شده',duplicate:'تکراری',error:'نامعتبر'};

export function DailyUsdPanel(){
 const [data,setData]=useState<Rates|null>(null);
 const [rate,setRate]=useState('');
 const [page,setPage]=useState(0);
 const [historyDay,setHistoryDay]=useState('');
 const [historySearch,setHistorySearch]=useState('');
 const [chartDays,setChartDays]=useState(30);
 const [rangeInput,setRangeInput]=useState('30');
 const [rows,setRows]=useState<ImportRow[]>([]);
 const [preview,setPreview]=useState<PreviewRow[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');

 async function load(){
  const response=await fetch('/api/daily-usd',{cache:'no-store'});
  const result=await response.json() as Rates&{error?:string};
  if(!response.ok)throw Error(result.error||'دریافت نرخ‌های دلار انجام نشد.');
  setData(result);
  setRate(result.rates.find((row:DailyUsdRow)=>row.data.day===result.today)?.data.rate||'');
 }
 const reload=()=>load().then(()=>setError('')).catch(e=>setError(e.message));
 useEffect(()=>{void reload();},[]);

 async function action(mode:'today'|'preview'|'import',extra:object={}){
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{
   const response=await dailyFormFetch('/api/daily-usd',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({mode,id:crypto.randomUUID(),confirmed:true,...extra}),
   });
   const result=await response.json() as {error?:string;rows?:PreviewRow[]};
   if(!response.ok)throw Error(result.error||'ثبت نرخ دلار انجام نشد.');
   if(mode==='preview'){setPreview(result.rows||[]);return;}
   await load();
   if(mode==='import'){setRows([]);setPreview([]);}
   setPage(0);
   setMessage(mode==='today'?'نرخ امروز ثبت شد.':'نرخ تاریخ‌های خالی ثبت شد.');
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 async function template(){
  try{
   const X=await import('xlsx'),w=X.utils.book_new();
   X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['تاریخ','نرخ دلار به ریال']]),'نرخ‌ها');
   X.utils.book_append_sheet(w,X.utils.aoa_to_sheet([['راهنما'],['هر ردیف یک تاریخ شمسی یا میلادی و نرخ ریالی یک دلار.'],['فقط تاریخ‌های فاقد نرخ درج می‌شوند؛ تاریخ آینده مجاز نیست.'],['نمونه — در برگه اول کپی و ویرایش کنید:'],['1405/08/20','1000000']]),'راهنما');
   X.writeFile(w,'nafasyar-usd-template.xlsx');
  }catch(e){setError((e as Error).message);}
 }
 async function upload(file:File){
  setError('');setPreview([]);setRows([]);
  try{
   if(file.size>2_000_000)throw Error('حجم فایل حداکثر ۲ مگابایت باشد.');
   const X=await import('xlsx'),w=X.read(await file.arrayBuffer(),{type:'array',cellDates:false});
   const grid=X.utils.sheet_to_json<string[]>(w.Sheets[w.SheetNames[0]],{header:1,raw:false,defval:''});
   if(grid[0]?.[0]!=='تاریخ'||grid[0]?.[1]!=='نرخ دلار به ریال')throw Error('از قالب قابل دانلود و دو ستون مشخص‌شده استفاده کنید.');
   const input=grid.slice(1).filter(row=>row.some(value=>value!=='')).map(row=>({day:String(row[0]||''),rate:String(row[1]||'')}));
   setRows(input);
   await action('preview',{rows:input});
  }catch(e){setError((e as Error).message);}
 }

 const rates=data?.rates||[];
 const history=dailyUsdHistory(rates,historyDay,historySearch);
 const visiblePage=Math.min(page,Math.max(0,Math.ceil(history.length/historyPageSize)-1));
 const points=data?dailyUsdSeries(rates,data.today,chartDays):[];
 const average=averageUsdRate(points);
 const axisWidth=points.reduce((width,{rate:value})=>Math.max(width,number.format(value).length*8+18),82);
 const revision=rates.find(row=>row.data.day===data?.today)?.revision||0;
 return <section className="review-workspace" dir="rtl">
  <header className="panelhead"><h2>نرخ روز دلار</h2><RefreshButton retry={!!error} className="btn" disabled={busy} onRefresh={reload}/></header>
  {error&&<p role="alert" className="error">{error}</p>}
  {message&&<p role="status">{message}</p>}
  {!data&&!error&&<p role="status">در حال دریافت نرخ‌ها…</p>}
  {data&&<>
   <form className="review-card" onSubmit={event=>{event.preventDefault();void action('today',{rate,revision,day:data.today});}}>
    <h3>امروز <time dateTime={data.today}>{formatDate(data.today)}</time></h3>
    <div className="review-grid">
     <label className="field">نرخ یک دلار به ریال<NumberInput type="number" inputMode="numeric" min={1} maxLength={15} required value={rate} onChange={event=>setRate(event.target.value)}/></label>
    </div>
    <button className="btn primary" disabled={busy}>{revision?'به‌روزرسانی نرخ امروز':'ثبت نرخ امروز'}</button>
   </form>
   <section className="review-card">
    <h3>سوابق نرخ دلار</h3>
    <div className="review-grid">
     <label className="field">جست‌وجوی نرخ<input type="search" inputMode="numeric" placeholder="نرخ به ریال" value={historySearch} onChange={event=>{setHistorySearch(event.target.value);setPage(0);}}/></label>
     <SolarCalendarDate label="تاریخ سابقه" value={historyDay} required={false} onChange={day=>{setHistoryDay(day);if(day)setHistorySearch('');setPage(0);}}/>
    </div>
    {history.length?<><div className="review-table"><table style={{minWidth:0}}>
     <thead><tr><th scope="col">تاریخ</th><th scope="col">نرخ یک دلار (ریال)</th></tr></thead>
     <tbody>{history.slice(visiblePage*historyPageSize,(visiblePage+1)*historyPageSize).map(row=><tr key={row.id}><td><time dateTime={row.data.day}>{formatDate(row.data.day)}</time></td><td>{number.format(BigInt(row.data.rate))}</td></tr>)}</tbody>
    </table></div>
    {history.length>historyPageSize&&<div className="tools">
     <button type="button" className="btn" disabled={visiblePage===0} onClick={()=>setPage(visiblePage-1)}>تاریخ‌های جدیدتر</button>
     <button type="button" className="btn" disabled={(visiblePage+1)*historyPageSize>=history.length} onClick={()=>setPage(visiblePage+1)}>تاریخ‌های قدیمی‌تر</button>
    </div>}</>:<p role="status">{historyDay||historySearch?'سابقه‌ای پیدا نشد.':'هنوز نرخی ثبت نشده است.'}</p>}
   </section>
   <section className="review-card">
    <h3>نمودار نرخ دلار در {number.format(chartDays)} روز اخیر</h3>
    <form className="tools" onSubmit={event=>{
     event.preventDefault();
     const days=Number(rangeInput);
     if(Number.isSafeInteger(days)&&days>0)setChartDays(days);
    }}>
     <label className="field">تعداد روزهای اخیر<NumberInput type="number" min={1} step={1} required value={rangeInput} onChange={event=>setRangeInput(event.target.value)}/></label>
     <button className="btn">نمایش بازه</button>
    </form>
    {points.length?<><p dir="rtl" style={{textAlign:'left'}}>قیمت (ریال)</p><div style={{direction:'ltr',height:280,minWidth:0}} aria-label="نمودار نرخ یک دلار به ریال">
     <ResponsiveContainer width="100%" height="100%">
      <LineChart data={points} margin={{top:16,right:24,left:6,bottom:8}} accessibilityLayer>
       <CartesianGrid stroke="#dbe3f1" vertical={false}/>
       <XAxis type="number" dataKey="time" domain={['dataMin','dataMax']} ticks={points.length===1?[points[0].time]:undefined} tickCount={5} minTickGap={30} tickFormatter={value=>persianDigits(solarDateText(new Date(value).toISOString().slice(0,10)).slice(5))}/>
       <YAxis width={axisWidth} domain={['auto','auto']} allowDecimals={false} tickFormatter={value=>number.format(value)}/>
       <Tooltip labelFormatter={value=>formatDate(new Date(Number(value)))} formatter={value=>[number.format(Number(value))+' ریال','نرخ یک دلار']}/>
       <Line type="linear" dataKey="rate" stroke="#14664d" strokeWidth={2} dot={{r:points.length>62?0:3}} activeDot={{r:5}} isAnimationActive={false}/>
      </LineChart>
     </ResponsiveContainer>
    </div></>:<p>در این بازه نرخی ثبت نشده است.</p>}
    <p role="status">میانگین نرخ‌های بازه <strong>{average===null?'—':number.format(average)+' ریال'}</strong></p>
   </section>
   <details className="review-card">
    <summary>تکمیل سوابق با اکسل</summary>
    <div className="tools">
     <button type="button" className="btn" onClick={()=>void template()}>دانلود قالب اکسل</button>
     <label className="field">اکسل نرخ دلار<input type="file" accept=".xlsx" disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file);event.target.value='';}}/></label>
    </div>
    {preview.length>0&&<>
     <div className="review-table"><table><thead><tr><th>ردیف</th><th>تاریخ</th><th>نرخ</th><th>نتیجه بررسی</th></tr></thead>
     <tbody>{preview.map(row=><tr key={row.row}><td>{number.format(row.row)}</td><td>{row.day?formatDate(row.day):'—'}</td><td>{row.rate}</td><td>{row.error||previewStates[row.state]}</td></tr>)}</tbody></table></div>
     <button type="button" className="btn primary" disabled={busy||!preview.some(row=>row.state==='new')} onClick={()=>void action('import',{rows})}>ثبت ردیف‌های معتبر جدید</button>
    </>}
   </details>
  </>}
 </section>;
}
