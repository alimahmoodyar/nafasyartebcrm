'use client';
import {useEffect,useState} from 'react';
import type {BalanceRow} from '@/lib/representative-balances';

type Choice={id:string;name:string;type:string};
type Result={choices?:Choice[];more?:boolean;rows?:BalanceRow[];total?:string};
const titles={sales:'فروش',service:'خدمات'};
function amount(value:string){const n=BigInt(value);return (n<0?-n:n).toLocaleString('fa-IR')+' ریال'+(n>0?' بدهکار':n<0?' بستانکار':'');}
export function RepresentativeBalances(){
 const [query,setQuery]=useState(''),[offset,setOffset]=useState(0),[agent,setAgent]=useState(''),[role,setRole]=useState('all');
 const [result,setResult]=useState<Result>(),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setResult(undefined);setError('');
  const timer=setTimeout(async()=>{
   try{
    const p=new URLSearchParams({view:'representative-balances',q:query,offset:String(offset),agent});
    const response=await fetch('/api/accounting?'+p,{cache:'no-store',signal:controller.signal});
    const data=await response.json() as Result&{error?:string};if(!response.ok)throw Error(data.error||'گزارش دریافت نشد.');
    if(!controller.signal.aborted)setResult(data);
   }catch(e){if(!controller.signal.aborted)setError((e as Error).message);}
  },agent?0:180);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[query,offset,agent,revision]);
 return <section className="panel"><h3>مانده حساب نمایندگان</h3>
 {!agent?<><label className="field">نام شخص یا شرکت<input type="search" value={query} onChange={e=>{setOffset(0);setQuery(e.target.value)}}/></label>
 {result?.choices?.map(c=><button className="btn" type="button" key={c.id} onClick={()=>{setRole('all');setAgent(c.id)}}>{c.name} · {c.type==='sales_agent'?'فروش':'خدمات'}</button>)}
 {result?.choices?.length===0&&<p>پرونده‌ای پیدا نشد.</p>}
 {(offset>0||result?.more)&&<nav className="tools"><button className="btn" disabled={!offset} onClick={()=>setOffset(offset-30)}>قبلی</button><button className="btn" disabled={!result?.more} onClick={()=>setOffset(offset+30)}>بعدی</button></nav>}</>:
 <><button className="btn" onClick={()=>setAgent('')}>انتخاب نماینده دیگر</button>
 {result?.rows&&<><div className="tools"><label className="field">نمایش گزارش<select value={role} onChange={e=>setRole(e.target.value)}><option value="all">هر دو نقش و جمع مانده</option>{result.rows.map(r=><option key={r.role} value={r.role}>{titles[r.role]}</option>)}</select></label><button className="btn" onClick={()=>setRevision(v=>v+1)}>تازه‌سازی</button></div>
 <table><caption>مانده فعلی به ریال از دید شرکت</caption><thead><tr><th>نماینده</th><th>نقش</th><th>مانده</th></tr></thead><tbody>{result.rows.filter(r=>role==='all'||r.role===role).map(r=><tr key={r.role}><td>{r.name}</td><td>{titles[r.role]}</td><td>{amount(r.balance)}</td></tr>)}</tbody>{role==='all'&&<tfoot><tr><th colSpan={2}>جمع خالص پرونده‌های نمایش‌داده‌شده</th><td>{amount(result.total!)}</td></tr></tfoot>}</table>
 {result.rows.length===1&&<p>برای این پرونده فقط یک نقش مالی با هویت مشخص پیدا شد.</p>}</>}</>}
 {error?<p role="alert">{error} <button type="button" className="btn" onClick={()=>setRevision(v=>v+1)}>تلاش دوباره</button></p>:!result&&<p role="status">در حال دریافت…</p>}</section>;
}
