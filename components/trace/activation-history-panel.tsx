'use client';

import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Search} from 'lucide-react';
import {formatActivationTime,type PhoneActivationHistoryGroup,type PhoneActivationHistoryRow} from '@/lib/phone-activation-contract';
import {ActivationResend} from './activation-resend';
import {ActivationDossier} from './activation-dossier';

type Filters={q:string;from:string;to:string;agency:string;kind:string};
type Agency={id:string;name:string};
const defaults:Filters={q:'',from:'',to:'',agency:'',kind:''};
const types={legacy:'ثبت در سیستم قبلی',first:'فعال‌سازی اولیه',board:'تعویض برد',code:'صدور کد مجدد','legacy-correction':'اصلاح سامانه قدیم','public-legacy-code':'صدور کد برای سریال قدیمی'};
const smsLabels={sent:'پذیرفته‌شده در پنل',pending:'در انتظار تأیید تحویل',unconfirmed:'ارسال تأیید نشد',shown:'کد در سایت نمایش داده شد',skipped:'ارسال درخواست نشده',delivered:'تحویل به گوشی تأیید شد'};
const channelLabel=(row:PhoneActivationHistoryRow)=>row.channel==='site'?'فرم عمومی سایت':row.channel==='staff'?'پروفایل کارشناس':row.kind==='legacy'?'سامانهٔ قبلی':'—';
const count=(number:number)=>number.toLocaleString('fa-IR');

export function ActivationHistoryPanel({accountId,agencyKey=''}:{accountId:string;agencyKey?:string}){
 const [draft,setDraft]=useState({...defaults,agency:agencyKey}),[advanced,setAdvanced]=useState(true);
 const [active,setActive]=useState(defaults),[page,setPage]=useState(1),[more,setMore]=useState(false);
 const [groups,setGroups]=useState<PhoneActivationHistoryGroup[]>([]),[selected,setSelected]=useState('');
 const [attempts,setAttempts]=useState<PhoneActivationHistoryRow[]>([]),[attemptPage,setAttemptPage]=useState(1);
 const [attemptMore,setAttemptMore]=useState(false),[attemptError,setAttemptError]=useState(''),[attemptBusy,setAttemptBusy]=useState(false);
 const [historic,setHistoric]=useState<PhoneActivationHistoryRow|null>(null);
 const [retry,setRetry]=useState(0);
 const top=useRef<HTMLButtonElement>(null);
 const origin=useRef('');
 const resultButtons=useRef(new Map<string,HTMLButtonElement>());
 const [agencies,setAgencies]=useState<Agency[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const requestId=useRef(0);
 const group=groups.find(row=>row.key===selected);
 const dossier=historic||group?.latest;
 useEffect(()=>{
  if(selected)top.current?.focus();
  else if(origin.current){resultButtons.current.get(origin.current)?.focus();origin.current='';}
 },[selected,historic]);
 const request=useCallback(async<T,>(params:URLSearchParams,signal?:AbortSignal)=>{
  const response=await fetch('/api/phone-activation?'+params,{cache:'no-store',headers:{'x-assistant-account':accountId},signal});
  const data=await response.json().catch(()=>null) as (T&{error?:string;accountId:string})|null;
  if(!data)throw Error('پاسخ معتبر دریافت نشد. دوباره تلاش کنید.');
  if(!response.ok||data.accountId!==accountId)throw Error(data.error||'دریافت سوابق انجام نشد.');
  return data;
 },[accountId]);
 const load=useCallback(async(filters:Filters,next:number,signal?:AbortSignal)=>{
  const current=++requestId.current;
  setBusy(true);setError('');setSelected('');setAttemptPage(1);
  try{
   const data=await request<{groups:PhoneActivationHistoryGroup[];more:boolean}>(new URLSearchParams({view:'history',grouped:'1',page:String(next),...filters}),signal);
   if(current!==requestId.current||signal?.aborted)return;
   setActive(filters);setPage(next);setGroups(data.groups);setMore(data.more);
  }catch(error){
   if(current===requestId.current&&!signal?.aborted){setGroups([]);setMore(false);setError((error as Error).message);}
  }finally{if(current===requestId.current&&!signal?.aborted)setBusy(false);}
 },[request]);
 useEffect(()=>{
  setAttempts([]);setAttemptError('');setAttemptMore(false);
  if(!selected)return;
  const controller=new AbortController();
  setAttemptBusy(true);
  request<{rows:PhoneActivationHistoryRow[];more:boolean}>(new URLSearchParams({view:'history',device:selected,page:String(attemptPage),...active}),controller.signal)
   .then(data=>{if(!controller.signal.aborted){setAttempts(data.rows);setAttemptMore(data.more);}})
   .catch(error=>{if(!controller.signal.aborted)setAttemptError(error.message);})
   .finally(()=>{if(!controller.signal.aborted)setAttemptBusy(false);});
  return()=>controller.abort();
 },[active,attemptPage,request,selected,retry]);
 const [directoryError,setDirectoryError]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  void load({...defaults,agency:agencyKey},1,controller.signal);
  if(agencyKey)return()=>controller.abort();
  request<{agencies:Agency[]}>(new URLSearchParams({view:'history-agencies'}),controller.signal)
   .then(data=>setAgencies(data.agencies))
   .catch(()=>{if(!controller.signal.aborted)setDirectoryError(true);});
  return()=>controller.abort();
 },[load,request,agencyKey]);
 const change=(key:keyof Filters,value:string)=>setDraft(current=>({...current,[key]:value}));
 function search(event:FormEvent){
  event.preventDefault();
  void load(advanced?draft:{...active,q:draft.q},1);
 }

 if(group&&dossier)return <section className="panel inside" dir="rtl" aria-label="شناسنامهٔ دستگاه">
  <div className="tools">
   <button ref={top} type="button" className="btn" onClick={()=>{setSelected('');setHistoric(null)}}>بازگشت به نتایج جست‌وجو</button>
   {historic&&<button type="button" className="btn" onClick={()=>setHistoric(null)}>بازگشت به شناسنامهٔ دستگاه</button>}
  </div>
  {historic&&<p role="status">{types[historic.kind]} · {formatActivationTime(historic.at,historic.kind==='legacy')}</p>}
  {historic&&<p>ارسال مجدد برای شمارهٔ ثبت‌شدهٔ فعلی دستگاه انجام می‌شود.</p>}
  {group.latest.serial&&<ActivationResend key={group.key} serial={group.latest.serial} accountId={accountId}/>}
  <ActivationDossier key={dossier.id} record={dossier}/>
  <h3>نوبت‌های صدور کد</h3>
    {attemptBusy&&<p role="status">در حال دریافت نوبت‌های صدور…</p>}
    {attemptError&&<p role="alert">{attemptError} <button type="button" className="btn" onClick={()=>setRetry(n=>n+1)}>تلاش دوباره</button></p>}
    {!attemptBusy&&!attemptError&&!attempts.length&&<p>نوبتی برای نمایش پیدا نشد.</p>}
    {!!attempts.length&&<div className="as-table"><table aria-label="نوبت‌های صدور کد">
     <thead><tr><th>تاریخ</th><th>رویداد</th><th>مسیر ثبت</th><th>وضعیت پیامک کد</th><th>پرونده</th></tr></thead>
     <tbody>{attempts.map(row=><tr key={row.id}>
      <td>{formatActivationTime(row.at,row.kind==='legacy')}</td><td>{types[row.kind]}</td><td>{channelLabel(row)}</td>
      <td>{row.smsStatus?smsLabels[row.smsStatus]:'وضعیت ثبت نشده'}</td>
      <td><button className="btn" type="button" aria-pressed={row.id===dossier.id} onClick={()=>setHistoric(row.id===group.latest.id?null:row)}>{row.id===dossier.id?'در حال نمایش':'مشاهدهٔ این نوبت'}</button></td>
     </tr>)}</tbody>
    </table></div>}
    {(attemptMore||attemptPage>1)&&<div className="tools">
     <button className="btn" type="button" disabled={attemptBusy||attemptPage===1} onClick={()=>setAttemptPage(page=>page-1)}>نوبت‌های قبلی</button>
     <button className="btn" type="button" disabled={attemptBusy||!attemptMore} onClick={()=>setAttemptPage(page=>page+1)}>نوبت‌های بعدی</button>
    </div>}
 </section>;

 return <section dir="rtl" className="panel inside" aria-label="سوابق فعال‌سازی">
  <h2>سوابق فعال‌سازی</h2>
  <form onSubmit={search}>
   <div className="tools">
    <label className="field">سریال دستگاه، نام، کد ملی یا تلفن مشتری<input type="search" autoComplete="off" value={draft.q} maxLength={160} onChange={event=>change('q',event.target.value)}/></label>
    <button className="btn" type="button" aria-expanded={advanced} aria-controls="activation-history-filters" onClick={()=>setAdvanced(value=>!value)}>جست‌وجوی پیشرفته</button>
   </div>
   {advanced&&<div className="formgrid" id="activation-history-filters">
    <label className="field">از تاریخ شمسی<input dir="ltr" placeholder="۱۴۰۵/۰۸/۱۲" maxLength={12} value={draft.from} onChange={event=>change('from',event.target.value)}/></label>
    <label className="field">تا تاریخ شمسی<input dir="ltr" placeholder="۱۴۰۵/۰۸/۳۰" maxLength={12} value={draft.to} onChange={event=>change('to',event.target.value)}/></label>
    {!agencyKey&&<label className="field">نمایندگی<select value={draft.agency} onChange={event=>change('agency',event.target.value)}>
     <option value="">همهٔ نمایندگی‌ها</option>{agencies.map(agency=><option key={agency.id} value={agency.id}>{agency.name}</option>)}
    </select></label>}
    <label className="field">نوع رویداد<select value={draft.kind} onChange={event=>change('kind',event.target.value)}>
     <option value="">همهٔ رویدادها</option>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    {directoryError&&<p role="status">فهرست نمایندگی‌ها بارگیری نشد. برای بارگیری دوباره، صفحه را تازه کنید.</p>}
   </div>}
   <div className="tools"><button className="btn primary" type="submit" disabled={busy}><Search size={17} aria-hidden="true"/>{advanced?'جست‌وجو با این فیلترها':'جست‌وجو'}</button></div>
  </form>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {busy&&<p role="status">در حال جست‌وجوی سوابق…</p>}
  {!busy&&!error&&!groups.length&&<p role="status">سابقه‌ای با این جست‌وجو پیدا نشد.</p>}
  {!!groups.length&&<div className="as-table"><table>
   <thead><tr><th>سریال دستگاه</th><th>مشتری</th><th>آخرین رویداد</th><th>تعداد و مسیر ثبت</th></tr></thead>
   <tbody>{groups.map(({key,latest,count:total,siteCount,staffCount,legacyCount})=><tr key={key}>
    <td><button className="btn" type="button" disabled={busy} ref={button=>{if(button)resultButtons.current.set(key,button);else resultButtons.current.delete(key)}} onClick={()=>{
     origin.current=key;setHistoric(null);setAttemptPage(1);setSelected(key);
    }}><bdi>{latest.serial||'مشاهدهٔ سابقه'}</bdi></button></td>
    <td>{latest.customer.name||'—'}</td><td>{formatActivationTime(latest.at,latest.kind==='legacy')}</td>
    <td>{count(total)} نوبت{siteCount>0&&' · '+count(siteCount)+' سایت'}{staffCount>0&&' · '+count(staffCount)+' کارشناس'}{legacyCount>0&&' · '+count(legacyCount)+' سامانهٔ قبلی'}</td>
   </tr>)}</tbody>
  </table></div>}
  {(more||page>1)&&<div className="tools">
   <button className="btn" type="button" disabled={busy||page===1} onClick={()=>void load(active,page-1)}>صفحهٔ قبل</button>
   <button className="btn" type="button" disabled={busy||!more} onClick={()=>void load(active,page+1)}>صفحهٔ بعد</button>
  </div>}
 </section>;
}
