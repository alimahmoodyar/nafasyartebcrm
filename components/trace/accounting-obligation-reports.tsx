'use client';
import {useState} from 'react';
import {formatAccountingAmount} from '@/lib/accounting-contract';
import {formatDate,localDay,solarParts,solarToIso} from '@/lib/persian-date';
import {SolarDate} from './solar-date';

const groups={category:'نوع هزینه',center:'مرکز هزینه',location:'محل',party:'طرف حساب',month:'ماه هزینه'};
const states:Record<string,string>={posted:'سند قطعی',draft:'پیش‌نویس سند',exception:'نیازمند رسیدگی مالی',pending:'در صف سند'};
const amount=formatAccountingAmount;
type ExpenseReport={total:string;posted:string;unposted:string;count:number;groups:{labels:string[];amount:string;posted:string;count:number}[];
 lines:{id:string;day:string;title:string;party:string;location:string;center:string;reference:string;amount:string;state:string;journalId:string|null}[]};
type JournalReport={count:number;debit:string;credit:string;rows:{id:string;number:number;day:string;accountCode:string;accountTitle:string;description:string;
 debit:string;credit:string;journalId:string}[]};

export function AccountingObligationReports({onOpenJournal}:{onOpenJournal:(id:string)=>void}){
 const today=localDay(),{year,month}=solarParts(today);
 const [filters,setFilters]=useState({from:solarToIso(year,month,1),to:today,kind:'',group:'category',second:'center'});
 const [result,setResult]=useState<{expense:ExpenseReport;journal:JournalReport;exportUrl:string}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[journalVisible,setJournalVisible]=useState(false);
 const change=(key:keyof typeof filters,value:string)=>{
  setFilters(current=>({...current,[key]:value,...(key==='group'&&value===current.second?{second:''}:{})}));
  setResult(null);setError('');
 };
 async function load(){
  const {group,second,...range}=filters,base='/api/accounting?';
  const expenseParams=new URLSearchParams({...filters,view:'obligation-expenses'});
  const journalParams=new URLSearchParams({...range,view:'obligation-journal'});
  setError('');setBusy(true);
  try{
   const [expenseResponse,journalResponse]=await Promise.all([fetch(base+expenseParams,{cache:'no-store'}),fetch(base+journalParams,{cache:'no-store'})]);
   const [expense,journal]=await Promise.all([expenseResponse.json(),journalResponse.json()]) as [ExpenseReport&{error?:string},JournalReport&{error?:string}];
   if(!expenseResponse.ok||!journalResponse.ok)throw Error(expense.error||journal.error||'خواندن گزارش ممکن نشد.');
   journalParams.set('format','csv');
   setResult({expense,journal,exportUrl:base+journalParams});
  }catch(e){setError((e as Error).message);setResult(null);}finally{setBusy(false);}
 }
 return <section className="panel inside" aria-label="گزارش قبوض و اجاره">
  <h3>هزینهٔ قبوض و اجاره</h3>
  <form onSubmit={e=>{e.preventDefault();void load();}}>
   <fieldset disabled={busy}>
    <legend>بازه و گروه‌بندی</legend>
    <div className="grid">
     <SolarDate label="از تاریخ" value={filters.from} onChange={value=>change('from',value)}/>
     <SolarDate label="تا تاریخ" value={filters.to} onChange={value=>change('to',value)}/>
     <label className="field">دامنه هزینه<select value={filters.kind} onChange={e=>change('kind',e.target.value)}>
      <option value="">قبوض و اجاره</option><option value="bill">قبوض</option><option value="rent">اجاره</option>
     </select></label>
     <label className="field">گروه‌بندی بر اساس<select value={filters.group} onChange={e=>change('group',e.target.value)}>
      {Object.entries(groups).map(([id,label])=><option key={id} value={id}>{label}</option>)}
     </select></label>
     <label className="field">تفکیک دوم<select value={filters.second} onChange={e=>change('second',e.target.value)}>
      <option value="">بدون تفکیک دوم</option>{Object.entries(groups).filter(([id])=>id!==filters.group).map(([id,label])=><option key={id} value={id}>{label}</option>)}
     </select></label>
    </div>
    <button className="btn primary" type="submit">{busy?'در حال دریافت…':'نمایش گزارش'}</button>
   </fieldset>
  </form>
  {error&&<p role="alert" className="error">{error}</p>}
  {result&&<>
   <p role="status">هزینهٔ دوره {amount(result.expense.total)} ریال · سند قطعی {amount(result.expense.posted)} ریال · در انتظار سند قطعی {amount(result.expense.unposted)} ریال</p>
   {result.expense.groups.length>0&&<div style={{overflowX:'auto'}}>
    <table><thead><tr><th>گروه هزینه</th><th>جمع (ریال)</th><th>دارای سند قطعی (ریال)</th></tr></thead><tbody>
     {result.expense.groups.map(group=><tr key={JSON.stringify(group.labels)}><th scope="row">{group.labels.join(' · ')}</th>
      <td>{amount(group.amount)}</td><td>{amount(group.posted)}</td></tr>)}
    </tbody></table>
   </div>}
   {result.expense.lines.length>0&&<details><summary>جزئیات هزینه‌ها</summary>
    {result.expense.count>result.expense.lines.length&&<p>۱۰۰ ردیف اول نمایش داده می‌شود. برای بررسی بقیه، بازه را کوتاه‌تر کنید.</p>}
    {result.expense.lines.map(line=><div key={line.id} className="notice">
     <strong>{line.title}</strong><p>{formatDate(line.day)} · {line.party} · {line.location} · {line.reference}</p>
     <p>{amount(line.amount)} ریال · {states[line.state]}</p>
     {line.journalId&&<button type="button" className="btn" onClick={()=>onOpenJournal(line.journalId!)}>باز کردن سند</button>}
    </div>)}
   </details>}
   <h4>دفتر روزنامهٔ قبوض و اجاره</h4>
   <p>گزارش هزینه بر مبنای دورهٔ هزینه است. این خروجی ردیف‌های قطعی دفتر را بر اساس تاریخ اثر سند می‌آورد.</p>
   <div className="tools">
    <button className="btn" type="button" aria-expanded={journalVisible} onClick={()=>setJournalVisible(value=>!value)}>
     {journalVisible?'جمع کردن پیش‌نمایش':'نمایش ردیف‌های دفتر'}
    </button>
    {result.journal.count>0&&<a className="btn" href={result.exportUrl} download>دریافت CSV دفتر روزنامه</a>}
   </div>
   {journalVisible&&<>
    <p>جمع بدهکار {amount(result.journal.debit)} · جمع بستانکار {amount(result.journal.credit)} ریال</p>
    {result.journal.count>result.journal.rows.length&&<p>۱۰۰ ردیف اول در پیش‌نمایش دیده می‌شود. فایل، همهٔ ردیف‌های بازه را دارد.</p>}
    {result.journal.count===0?<p>در این بازه سند قطعی برای نمایش وجود ندارد.</p>:<div style={{overflowX:'auto'}}>
     <table><thead><tr><th>ردیف و تاریخ</th><th>حساب معین</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th></tr></thead>
      <tbody>{result.journal.rows.map(row=><tr key={row.id}>
       <td><button className="btn" type="button" onClick={()=>onOpenJournal(row.journalId)}>{row.number.toLocaleString('fa-IR')} · {formatDate(row.day)}</button></td>
       <td>{row.accountCode} · {row.accountTitle}</td><td>{row.description}</td><td>{amount(row.debit)}</td><td>{amount(row.credit)}</td>
      </tr>)}</tbody>
     </table>
    </div>}
   </>}
  </>}
 </section>;
}
