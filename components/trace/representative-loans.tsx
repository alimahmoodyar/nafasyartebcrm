'use client';
import {useEffect,useState} from 'react';
import {formatDate,localDay} from '@/lib/persian-date';
import {loanActions,loanModes,loanStates,type LoanEntry,type LoanAction,type LoanQueue} from '@/lib/representative-loan';
import {custodyKinds,custodyConditions} from '@/lib/sales-custody';
import {SolarDate} from './solar-date';
import './representative-loans.css';

type Props={agentId?:string;desk?:'sales'|'warehouse'|'audit';workspace?:string;onSaved:()=>void|Promise<void>};
const endpoint='/api/sales/custody';
const equipment={demo:'دستگاه سریال‌دار',equipment:'تجهیزات جانبی',other:'سایر اقلام'};
const itemLabel=(row:LoanEntry)=>equipment[row.kind as keyof typeof equipment]||custodyKinds[row.kind];
const when=(s:string)=>s?formatDate(s):'—';
export function LoanDeskToggle(props:Props){
 const [open,toggle]=useState(false);
 return <section className="loan-toggle"><button className="btn" type="button" aria-expanded={open} onClick={()=>toggle(!open)}>امانت‌های نمایندگان {open?'−':'+'}</button>
  {open&&<LoanDesk {...props}/>}</section>;
}
export function LoanDesk({desk='sales',agentId='',workspace='',onSaved}:Props){
 const [offset,page]=useState(0),[tick,refresh]=useState(0),[data,set]=useState<LoanQueue>(),[error,warn]=useState(''),[notice,show]=useState('');
 const [editing,edit]=useState<{mode:LoanAction;row?:LoanEntry}>(),[busy,wait]=useState(false);
 const query=new URLSearchParams({desk,offset:String(offset),...(agentId?{agentId}:{}),...(workspace?{workspace}:{})}).toString();
 useEffect(()=>{
  let active=true;const c=new AbortController();
  set(undefined);warn('');
  fetch(endpoint+'?'+query,{cache:'no-store',signal:c.signal}).then(async r=>{
   const d=await r.json() as LoanQueue&{error?:string};
   if(!r.ok||!Array.isArray(d.rows))throw Error(d.error||'فهرست امانت در دسترس نیست.');
   if(active)set(d);
  }).catch(e=>{if(active)warn(e.message)});
  return ()=>{active=false;c.abort()};
 },[query,tick]);
 function reload(){edit(undefined);refresh(n=>n+1)}
 async function save(fields:Record<string,unknown>){
  if(!editing||busy)return;
  wait(true);show('');warn('');
  const {mode,row}=editing;
  const body={...fields,mode,confirmed:true,...(desk==='sales'?{agentId:row?.agentId||agentId}:{}),...(row?{requestId:row.id,revision:row.revision}:{})};
  try{
   const r=await fetch(endpoint+(workspace?'?'+new URLSearchParams({workspace}):''),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const result=await r.json() as {saved?:boolean;state?:LoanEntry['state'];error?:string};
   if(!r.ok||!result.saved)throw Error(result.error||'نتیجه ثبت مشخص نیست. فهرست را تازه کنید.');
   show('ثبت شد'+(result.state?' · '+loanStates[result.state]:''));
   page(0);reload();
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   try{await onSaved()}catch{warn('ثبت شد. برای دیدن آخرین سوابق، صفحه را تازه کنید.')}
  }catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 const begin=(mode:LoanAction,row?:LoanEntry)=>{show('');warn('');edit({mode,row})};
 return <section className="loan-desk" aria-label="گردش امانت">
  <header><strong>{desk==='warehouse'?'تحویل و دریافت امانت':desk==='audit'?'سوابق گردش امانت':!agentId?'منتظر تصمیم مدیر فروش':'گردش امانت'}</strong>
   <div className="tools">{data?.canSubmit&&!editing&&<button type="button" className="btn primary" onClick={()=>begin('submit')}>درخواست امانت</button>}
    {!editing&&<button type="button" className="btn" onClick={()=>{show('');reload()}}>تازه‌سازی امانت‌ها</button>}</div></header>
  {notice&&<p role="status" className="loan-done">{notice}</p>}
  {error&&<p role="alert" className="notice error">{error}</p>}
  {!data&&!error&&<p role="status">دریافت درخواست‌ها…</p>}
  {data&&editing?<LoanForm {...editing} busy={busy} options={data.warehouses} cancel={()=>{warn('');edit(undefined)}} save={save}/>:data&&<>
   {!data.rows.length&&<p>{desk==='warehouse'?'تحویل یا دریافت باز ندارید.':!agentId?'درخواستی در صف نیست.':'درخواست جدیدی ثبت نشده است.'}</p>}
   {data.rows.map(r=><article key={r.id}>
    <header><strong>{r.buyer} · {r.name}</strong><span className={'loan-state '+r.state}>{loanStates[r.state]}</span></header>
    <p>{itemLabel(r)} · {r.serial?<>سریال <bdi dir="ltr">{r.serial}</bdi></>:r.quantity.toLocaleString('fa-IR')+' عدد'} · {loanModes[r.source]} {r.warehouse&&' · '+r.warehouse}</p>
    <p>{r.source==='new'?'درخواست':'تحویل'} {when(r.day)} · مرجع <bdi>{r.reference}</bdi>{r.submittedBy&&' · ثبت '+r.submittedBy}{r.decidedBy&&' · بررسی '+r.decidedBy}</p>
    {r.note&&<p className="notice">{r.note}</p>}
    {r.issuedDay&&<p>خروج {when(r.issuedDay)} · رسید <bdi>{r.receipt}</bdi></p>}
    {r.ackDay&&<p>تأیید نماینده {when(r.ackDay)}</p>}
    {r.returnedDay&&<p>دریافت {when(r.returnedDay)} · {custodyConditions[r.condition!]} · رسید <bdi>{r.returnReference}</bdi></p>}
    <div className="tools">{r.actions.map((m,i)=><button type="button" className={i?'btn':'btn primary'} key={m} onClick={()=>begin(m,r)}>{loanActions[m]}</button>)}</div>
   </article>)}
   {(data.more||offset>0)&&<div className="tools"><button type="button" className="btn" disabled={!offset} onClick={()=>page(offset-15)}>قبلی</button>
    <button className="btn" type="button" disabled={!data.more} onClick={()=>page(offset+15)}>بعدی</button></div>}
  </>}
 </section>;
}
function LoanForm({mode,row:r,options,cancel,save,busy}:{mode:LoanAction;row?:LoanEntry;options:LoanQueue['warehouses'];cancel:()=>void;save:(d:Record<string,unknown>)=>void;busy:boolean}){
 const entry=mode==='submit'||mode==='correct',hand=mode==='issue'||mode==='receive',reason=['revise','reject','release'].includes(mode);
 const [source,choose]=useState(r?.source||'new'),[kind,select]=useState(r?.kind||'demo'),[day,date]=useState(r?.day||localDay());
 const warehouse=entry&&source==='new'||mode==='collect'&&!r?.warehouseId;
 const [token]=useState(()=>crypto.randomUUID());
 const linked=source==='new'&&kind==='demo';
 return <form onSubmit={e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(e.currentTarget));
  save({...values,id:token,...(entry?{day,kind,source}:{}),...(hand?{physical:true}:{}),...(entry||hand?{quantity:Number(values.quantity)}:{})});
 }}>
  <h4>{loanActions[mode]}{r&&<> · {r.buyer} · {r.name} <bdi>{r.serial}</bdi> · {r.quantity.toLocaleString('fa-IR')} عدد</>}</h4>
  {(entry||hand||mode==='approve')&&<p className="loan-hint">{source==='historical'?'سابقهٔ تحویل قبلی است. موجودی انبار تغییر نمی‌کند.':!linked?'اقلام جانبی با مرجع تحویل ثبت می‌شوند. موجودی محصول نهایی تغییر نمی‌کند.':mode==='receive'?'پس از دریافت، دستگاه به قرنطینه منتقل می‌شود.':'فقط تحویل فیزیکی انبار یک دستگاه از موجودی محصول نهایی کم می‌کند.'}</p>}
  <div className="loan-fields">
   {entry&&<>
    <label>نوع تحویل<select value={source} onChange={e=>{choose(e.target.value as LoanEntry['source']);date(e.target.value==='new'?localDay():'')}}>
     <option value="new">{loanModes.new}</option><option value="historical">{loanModes.historical}</option></select></label>
    <label>نوع کالا<select value={kind} onChange={e=>select(e.target.value)}>{Object.entries(equipment).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
    <label>نام کالا<input name="name" required maxLength={140} defaultValue={r?.name}/></label>
    <label>مرجع تحویل یا درخواست<input name="reference" required maxLength={200} defaultValue={r?.reference}/></label>
    <SolarDate required label={source==='new'?'تاریخ درخواست':'تاریخ واقعی تحویل'} value={day} onChange={date}/>
   </>}
   {warehouse&&<label>انبار مرکزی<select required name="warehouseId" defaultValue={r?.warehouseId||(options.length===1?options[0].id:'')}>
    <option value="">انتخاب کنید</option>{options.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
   {(entry||hand&&r?.serial)&&<label>{hand?'کنترل سریال دستگاه':'شماره سریال'}<input name="serial" dir="ltr" required={hand||kind==='demo'} maxLength={100} defaultValue={entry?r?.serial:''}/></label>}
   {(entry||hand)&&<label>تعداد<input type="number" min={1} max={kind==='demo'?1:10000} key={kind} name="quantity" required readOnly={kind==='demo'} defaultValue={kind==='demo'?1:entry?r?.quantity||1:''}/></label>}
   {hand&&<label>شماره رسید<input name="receipt" required maxLength={120}/></label>}
   {mode==='receive'&&<label>وضعیت سلامت<select name="condition" required defaultValue=""><option value="">انتخاب کنید</option>{Object.entries(custodyConditions).map(([v,t])=><option value={v} key={v}>{t}</option>)}</select></label>}
   {reason&&<label>علت تصمیم<textarea name="note" maxLength={400} required/></label>}
  </div>
  {hand&&<label className="loan-check"><input type="checkbox" required/> {mode==='issue'?'کالا را تحویل دادم و رسید گرفتم':'کالا را در انبار تحویل گرفتم'}</label>}
  <div className="tools"><button className="btn primary" disabled={busy} type="submit">{busy?'در حال ثبت…':'ثبت نهایی · '+loanActions[mode]}</button>
  <button type="button" className="btn" disabled={busy} onClick={cancel}>انصراف</button></div>
 </form>
}
