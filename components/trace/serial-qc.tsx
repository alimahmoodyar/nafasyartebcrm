'use client';
import {listenTransfer} from './transfer-scan';
import {useEffect,useRef,useState} from 'react';
import {labels,connections,appearance,leaks,measurements,oxygen,gauge,senses,packing,titles,stepName,digits,inspect,waitForPacking,type Check,type SerialRow,type Detail,type Answers,type Stamp} from '@/lib/serial-qc-contract';
import './serial-qc.css';

const endpoint='/api/quality/reports';
const format=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const time=(at:string)=>format.format(new Date(at));
const model=(m:string)=>m==='SA10'?10:5;
const status=(v:string)=>v==='pass'?'تأیید':v==='fail'?'مردود':v==='suspect'?'مشکوک':'نیازمند بررسی با تجهیز';
const remaining=(r:SerialRow,now:number)=>r.stage==='pack'&&r.first?Math.max(0,Math.ceil((Date.parse(r.first.at)+waitForPacking-now)/1000)):0;
function countdown(n:number){
 return [Math.floor(n/60),n%60].map(i=>i.toLocaleString('fa-IR',{minimumIntegerDigits:2})).join(':');
}
type HistoryPage={history:Check[];more?:string};
type QueuePage={rows:SerialRow[];after:string;serverNow:string};
async function request<T>(query:string,body?:object){
 const response=await fetch(endpoint+query,{cache:'no-store',...body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}});
 const data=await response.json() as T & {error?:string};
 if(!response.ok)throw Error(data.error||'بررسی وضعیت انجام نشد. دوباره تلاش کنید.');
 return data;
}
function useTime(serverNow:string){
 const [clock,setClock]=useState(()=>Date.parse(serverNow));
 useEffect(()=>{
  const base=Date.parse(serverNow),start=performance.now();
  setClock(base);const timer=setInterval(()=>setClock(base+performance.now()-start),1000);
  return ()=>clearInterval(timer);
 },[serverNow]);
 return clock;
}
function Mark({entry}:{entry?:Stamp}){
 return <small>{entry?<>{entry.by} · {time(entry.at)} · {status(entry.result)}</>:'هنوز ثبت نشده'}</small>;
}
export function SerialHistory({history,more,serial,fromQueue=false}:{history:Check[];more?:string;serial:string;fromQueue?:boolean}){
 const [extra,setExtra]=useState<Check[]>([]),[cursor,setCursor]=useState(more),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const rows=[...history,...extra];
 async function older(){
  setBusy(true);setError('');
  try{
   const tail=serial+'&before='+encodeURIComponent(cursor||'');
   const next=fromQueue?await request<HistoryPage>('?serialQc=detail&serial='+tail):
    (await request<{serialQc:HistoryPage}>('?device=device:'+tail)).serialQc;
   setExtra(old=>[...old,...next.history]);setCursor(next.more);
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <div className="sqc-history">{!rows.length&&<p>هنوز بررسی ثبت نشده است.</p>}
 {rows.map(t=><details key={t.id}><summary>{stepName[t.stage]} · {status(t.result)} · {t.by} · {time(t.at)}</summary>
  {t.stage==='device'&&<p>فلوی آزمون {t.flow} لیتر در دقیقه</p>}
  {Object.entries(t.answers).map(([k,v])=><p key={k}>{titles[k]} ‌ {['pass','fail','suspect'].includes(v)?status(v):v}</p>)}
  {t.notes&&<p>توضیح بازرس · {t.notes}</p>}</details>)}
 {cursor&&<button type="button" className="btn" disabled={busy} onClick={older}>سوابق بیشتر</button>}{error&&<p role="alert">{error}</p>}</div>
}
function Inspection({detail,back,saved}:{detail:Detail;back:()=>void;saved:(msg:string)=>void}){
 const {row,history,inspector}=detail,{serial,stage,revision,generation,buildRevision}=row;
 const clock=useTime(detail.serverNow),seconds=remaining(row,clock);
 const draft=row.last?.result==='pending'?history.find(h=>h.id===row.last?.id):null;
 const [answers,set]=useState<Answers>(draft?.answers||{}),[notes,note]=useState(draft?.notes||'');
 const [busy,lock]=useState(false),[error,warn]=useState('');
 const attempt=useRef({key:'',id:''}),posting=useRef(false);
 const pack=stage==='pack',flow=model(row.model);
 if(stage==='done')return <p>کنترل کیفیت این سریال تکمیل شده است.</p>;
 const {problems,missing,pending}=inspect(stage,answers,serial);
 function change(k:string,v:string){
  warn('');set(old=>{const next={...old,[k]:v};if(k in labels&&v!=='pass')delete next[k==='backLabel'?'backCode':'cartonCode'];if(k in senses&&v!=='suspect'){delete next[k+'Detail'];delete next[k+'Result']}return next});
 }
 function pick(k:string,options=['سالم','ایراد دارد']){
  return <div key={k} className="sqc-choice" role="group" aria-label={titles[k]}><span>{titles[k]}</span><div>{options.map((t,i)=>{
   const v=i===0?'pass':i===1?'fail':'suspect';
   return <button type="button" key={t} className={'btn '+(i?'negative':'')} aria-pressed={answers[k]===v} onClick={()=>change(k,v)}>{t}</button>
  })}</div></div>
 }
 function fields(group:Record<string,string>){
  return <div className="sqc-fields">{Object.entries(group).map(([k,title])=><label key={k}>{title}<input dir="ltr" inputMode="decimal" autoComplete="off" maxLength={14} value={answers[k]||''} onChange={e=>change(k,digits(e.target.value))}/></label>)}</div>
 }
 async function submit(result:string){
  if(posting.current||seconds)return;
  if(missing.length){warn('تکمیل یا اصلاح کنید · '+missing.join('، '));return}
  if(result==='fail'&&!notes.trim()){warn('علت مردودی را بنویسید.');return}
  const data={mode:'serial_qc',serial,stage,generation,revision,buildRevision,answers,notes,result},key=JSON.stringify(data);
  if(attempt.current.key!==key)attempt.current={key,id:crypto.randomUUID()};
  posting.current=true;lock(true);warn('');
  try{
   const res=await request<{stage:SerialRow['stage']}>('',{...data,requestId:attempt.current.id});
   saved('سریال '+serial+' · '+(res.stage==='done'?'هر دو مرحله تأیید شد و سریال از صف خارج شد.':result==='fail'?'مردودی ثبت شد. پس از اصلاح، همین سریال را دوباره بررسی کنید.':result==='pending'?'در انتظار بررسی با تجهیز است.':'بدنه تأیید شد. برای بستن بدنه، کنترل کارتن پنج دقیقه بعد فعال می‌شود. در این فاصله دستگاه بعدی را بررسی کنید.'));
  }catch(e){warn((e as Error).message)}finally{lock(false);posting.current=false}
 }
 return <article className="sqc">
  <div className="sqc-id"><img src={'/serial-qc/model'+flow+'.webp'} alt={'سوشیا '+flow+' لیتری'}/><div>سوشیا {flow} لیتری · سریال دستگاه<strong dir="ltr">{serial}</strong></div>
   <button type="button" disabled={busy} className="btn" onClick={back}>بازگشت به صف</button>
  </div>
  <details><summary>شناسنامهٔ دستگاه و سوابق کنترل کیفیت</summary><SerialHistory fromQueue serial={serial} history={history} more={detail.more}/></details>
  <div className="sqc-steps">{(['device','pack'] as const).map(s=><div key={s} className={stage===s?'current':''}>{stepName[s]}<Mark entry={s==='device'?row.first||(row.last?.stage==='device'?row.last:undefined):row.last?.stage==='pack'?row.last:undefined}/></div>)}</div>
  <p>بازرس این مرحله · {inspector} ‌ | ‌ تاریخ و ساعت تهران هنگام ثبت درج می‌شود.</p>
  {seconds>0?<div className="sqc-wait"><strong>بدنه تأیید شده است. زمان لازم برای بستن بدنه و آماده‌سازی کارتن ۵ دقیقه است.</strong>
    <p>کنترل کارتن ساعت {time(new Date(Date.parse(row.first!.at)+waitForPacking).toISOString())} خودکار فعال می‌شود.</p>
    <p>زمان باقی‌مانده ‌ <bdi dir="ltr">{countdown(seconds)}</bdi> ‌ · در این فاصله می‌توانید از صف، دستگاه بعدی را بررسی کنید.</p>
   </div>:<fieldset disabled={busy}>
   {pack?<section><h3>لیبل دستگاه و کارتن</h3>
    <p>وجود هر دو لیبل را بررسی کنید و سریال شش‌رقمی هر کدام را جدا بخوانید.</p>
    {Object.keys(labels).map(k=>{
     const code=k==='backLabel'?'backCode':'cartonCode';
     return <div key={k}>{pick(k,['نصب شده','وجود ندارد'])}
      {answers[k]==='pass'&&<label>{titles[code]}<input inputMode="numeric" dir="ltr" autoComplete="off" maxLength={6} value={answers[code]||''} onChange={e=>change(code,digits(e.target.value))}/></label>}</div>
    })}
    <h3>لوازم همراه داخل کارتن</h3><p>پیش از بستن کارتن هر چهار مورد را با محتویات همین بسته تطبیق دهید.</p>
    {Object.keys(packing).map(k=>pick(k,['موجود','کسری']))}</section>:<>
    <section><h3>اتصالات داخلی</h3>{Object.keys(connections).map(k=>pick(k,k==='air'?['بدون نشتی','نشتی دارد']:undefined))}</section>
    <section><h3>ظاهر و عملکرد</h3>{Object.keys(appearance).map(k=>pick(k,k==='cup'?['بدون نشتی','نشتی دارد']:undefined))}</section>
    <section><h3>اندازه‌گیری در حداکثر فلو · {flow} لیتر در دقیقه</h3><p>خلوص پنل و شاهد را هم‌زمان بخوانید. حداقل دور فن ۱٬۳۰۰ دور در دقیقه است.</p>
     {fields(measurements)}{answers.panel&&answers.reference&&Number.isFinite(+answers.panel- +answers.reference)&&<p>اختلاف مطلق پنل و شاهد ‌ {Math.abs(+answers.panel- +answers.reference).toLocaleString('fa-IR')} واحد درصد</p>}</section>
    <section><h3>فشار خروجی اکسیژن · ۰٫۵ تا ۰٫۷ PSI</h3>{fields(oxygen)}</section>
    <section><h3>خروجی نبولایزر</h3>{pick('nebulizer',['بدون نشتی','نشتی دارد'])}<p>هر دو فشار را از روی گیج متصل به خروجی نبولایزر بخوانید.</p>{fields(gauge)}</section>
    <section><h3>صدا و لرزش</h3>{Object.keys(senses).map(k=><div key={k}>{pick(k,['عادی','ایراد دارد','مشکوک'])}
     {answers[k]==='suspect'&&<><label>{titles[k+'Detail']}<input value={answers[k+'Detail']||''} maxLength={500} onChange={e=>change(k+'Detail',e.target.value)}/></label>{pick(k+'Result',['تأیید','رد'])}</>}</div>)}</section>
   </>}
   <label>توضیح بازرس یا علت مردودی<textarea maxLength={2000} value={notes} onChange={e=>{note(e.target.value);warn('')}}/></label>
   {!!problems.length&&<p className="notice error">نیازمند اصلاح · {problems.join('، ')}</p>}
   {pending&&<p>برای تأیید، نتیجهٔ آزمون مجدد با تجهیز لازم است.</p>}
   {error&&<p className="notice error" role="alert">{error}</p>}
   <div className="tools">{!problems.length&&<button type="button" className="btn primary" onClick={()=>submit(pending?'pending':'pass')}>{pending?'ارجاع برای آزمون با تجهیز':pack?'تأیید لوازم و پایان کنترل کیفیت':'تأیید کنترل بدنه'}</button>}
   <button type="button" className="btn" onClick={()=>submit('fail')}>ثبت مردودی و بازآزمایی</button></div>
  </fieldset>}
 </article>
}
export function SerialQueue({target,onSaved,legacy}:{target:string;onSaved:()=>void;legacy:(s:string)=>boolean}){
 const [page,show]=useState<{rows:SerialRow[];after:string;serverNow:string}|null>(null),[detail,open]=useState<Detail|null>(null);
 const [busy,lock]=useState(false),[error,warn]=useState(''),[msg,notify]=useState(''),[code,setCode]=useState('');
 const seq=useRef(0),clock=useTime(page?.serverNow||'');
 async function load(serial='',after=''){
  const n=++seq.current;
  lock(true);warn('');
  try{
   if(serial){
    notify('');
    const data=await request<Detail>('?serialQc=detail&serial='+encodeURIComponent(serial));
    if(n===seq.current){open(data);setCode('')}
   }else{
    const data=await request<QueuePage>('?serialQc=queue&after='+encodeURIComponent(after));
    if(n===seq.current)show(data)
   }
  }catch(e){if(n===seq.current)warn((e as Error).message)}finally{if(n===seq.current)lock(false)}
 }
 useEffect(()=>{open(null);show(null);notify('');void load(target);return ()=>{seq.current++}},[target]);
 function close(message=''){
  open(null);notify(message);void load();if(message)onSaved()
 }
 useEffect(()=>listenTransfer((id,serial)=>{
  if(id!=='final-qc'||!detail||detail.row.serial!==serial)return false;
  document.querySelector('.sqc')?.scrollIntoView({block:'start'});return true;
 }),[detail]);
 if(detail)return <Inspection key={detail.row.serial} detail={detail} back={()=>close()} saved={close}/>;
 return <article className="sqc"><div className="tools"><h3>در انتظار کنترل کیفیت دستگاه</h3>
  <button type="button" className="btn" disabled={busy} onClick={()=>load()}>تازه‌سازی صف</button></div>
  <form className="tools" onSubmit={e=>{e.preventDefault();const s=digits(code);if(!s)return;if(!legacy(s))void load(s)}}>
   <label>اسکن یا ورود سریال دستگاه<input dir="ltr" required autoComplete="off" maxLength={160} value={code} onChange={e=>setCode(e.target.value)}/></label>
   <button className="btn" disabled={busy}>باز کردن فرم کنترل کیفیت</button></form>
  {msg&&<p role="status" className="notice">{msg}</p>}
  {busy&&<p>در حال بررسی سریال‌ها…</p>}{error&&<p role="alert" className="notice error">{error}</p>}
  {page&&!page.rows.length&&!busy&&<p>سریال بازی از ایستگاه پروگرام در این صفحه نیست.</p>}
  {page?.rows.map(r=>{
   const seconds=remaining(r,clock);
   return <div key={r.serial} className="sqc-choice">
    <div><strong dir="ltr">{r.serial}</strong> · سوشیا {model(r.model)} لیتری
     <small>{r.last?.result==='fail'?'بازآزمایی · ':r.last?.result==='pending'?'نیازمند تجهیز · ':''}{r.stage==='pack'?'کنترل لوازم همراه':'کنترل بدنه'}</small>
     {seconds>0&&<small>برای بستن بدنه ۵ دقیقه فاصله لازم است. فعال‌سازی خودکار تا ‌ <bdi dir="ltr">{countdown(seconds)}</bdi> ‌ دیگر</small>}
    </div><button type="button" className="btn" disabled={busy} onClick={()=>load(r.serial)}>{seconds?'مشاهدهٔ زمان':'بررسی'}</button>
   </div>
  })}
  {page?.after&&<button type="button" className="btn" disabled={busy} onClick={()=>load('',page.after)}>سریال‌های بعدی</button>}
 </article>
}
