'use client';
import {useEffect,useState} from 'react';
import {formatDate,latinDigits,localDay} from '@/lib/persian-date';
import {formatAccountingAmount} from '@/lib/accounting-contract';
import {NumberInput} from './number-input';
import {SolarDate} from './solar-date';

type Data={
 canPurchase:boolean; next:{start:string;end:string;label:string}|null;
 purchases:{id:string;data:{day:string;reference:string;units:string;unitRial:string;amount:string}}[];
 periods:{id:string;data:{start:string;end:string;count:number;units:string;amount:string}}[];
};
const blank=()=>({id:crypto.randomUUID(),day:localDay(),reference:'',units:'',unitRial:''});
const route='/api/treasury/sms-accounting';
export function TreasurySmsAccounting(){
 const [data,setData]=useState<Data|null>(null),[draft,setDraft]=useState<ReturnType<typeof blank>|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function load(){
  const response=await fetch(route,{cache:'no-store'}),value=await response.json() as Data&{error?:string};
  if(!response.ok)throw Error(value.error);
  setData(value);
 }
 useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
 async function save(mode:'purchase'|'close'){
  setBusy(true);setError('');setMessage('');
  try{
   const response=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({mode,confirmed:true,...(mode==='purchase'?draft:{})})});
   const result=await response.json() as {error?:string;skipped?:boolean};
   if(!response.ok)throw Error(result.error);
   setDraft(null);
   await load();
   setMessage(result.skipped?'دوره قابل دریافت وجود ندارد.':mode==='purchase'?'خرید اعتبار ثبت شد.':'مصرف دوره از پنل دریافت شد.');
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 return <div className="panel inside">
  <h4>خرید و مصرف اعتبار پیامک</h4>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {!data?<p>در حال دریافت سوابق پیامک…</p>:<>
   {data.canPurchase&&<button type="button" className="btn" disabled={busy} onClick={()=>setDraft(blank())}>ثبت خرید اعتبار</button>}
   {draft&&<form className="form-grid" onSubmit={e=>{e.preventDefault();void save('purchase');}}>
    <SolarDate label="تاریخ رسید خرید" value={draft.day} onChange={day=>setDraft({...draft,day})}/>
    <label className="field">شماره رسید <input required value={draft.reference} onChange={e=>setDraft({...draft,reference:e.target.value})}/></label>
    <label className="field">تعداد اعتبار <NumberInput required inputMode="decimal" value={draft.units} onChange={e=>setDraft({...draft,units:latinDigits(e.target.value)})}/></label>
    <label className="field">فی هر واحد اعتبار (ریال) <NumberInput required inputMode="decimal" value={draft.unitRial} onChange={e=>setDraft({...draft,unitRial:latinDigits(e.target.value)})}/></label>
    <button className="btn primary" disabled={busy}>ذخیره خرید</button>
    <button className="btn" type="button" disabled={busy} onClick={()=>setDraft(null)}>انصراف</button>
   </form>}
   {data.next&&<div><p>{formatDate(data.next.start)} تا {formatDate(data.next.end)}</p>
    <button type="button" className="btn" disabled={busy} onClick={()=>void save('close')}>دریافت و ثبت مصرف دوره از پنل</button></div>}
   {data.purchases.length>0&&<details><summary>خریدهای ثبت‌شده</summary>
    {data.purchases.map(({id,data:row})=><p key={id}>{formatDate(row.day)} · {row.reference} · {formatAccountingAmount(row.units)} اعتبار · {formatAccountingAmount(row.amount)} ریال</p>)}
   </details>}
   {data.periods.length>0&&<details open><summary>مصرف دوره‌ها</summary>
    {data.periods.map(({id,data:row})=><p key={id}>{formatDate(row.start)} تا {formatDate(row.end)} · {formatAccountingAmount(row.units)} اعتبار · {formatAccountingAmount(row.amount)} ریال</p>)}
   </details>}
  </>}
 </div>;
}
