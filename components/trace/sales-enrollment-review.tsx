'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,CircleAlert,CircleCheck,Undo2} from 'lucide-react';
import {formatDateTime} from '@/lib/persian-date';
import {partnerKinds} from '@/lib/sales-network-contract';

type Review={
 revision:number;sharedAccount?:boolean;accountStatus?:string;detailsOnly:boolean;previousAccount?:string;hasServiceDossier:boolean;
 fields:Record<string,string>;
 creditNotes?:{note:string;name:string;at:string}[];
 changes?:{label:string;before:string;after:string}[];review:{queue:string[];submittedBy:string;submittedAt:string;ownerId:string;returnTo:string;
  experts:{id:string;name:string}[];errors:string[];phone:string};
};
type Result={returned:boolean;waiting:boolean;queue?:string[];queueError?:boolean};
async function request<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{cache:'no-store',...options});
 const data=await response.json().catch(()=>null) as (T&{error?:string})|null;
 if(!response.ok||!data)throw Error(data?.error||'پاسخ سرور دریافت نشد. وضعیت پرونده را تازه کنید.');
 return data;
}
export function SalesEnrollmentReview({initialId,onBack}:{initialId:string;onBack:()=>void}){
 const [id,open]=useState(initialId);
 return <ReviewForm key={id} id={id} open={open} onBack={onBack}/>;
}
function ReviewForm({id,open,onBack}:{id:string;open:(id:string)=>void;onBack:()=>void}){
 const [data,setData]=useState<Review>(),[error,setError]=useState(''),[revision,refresh]=useState(0);
 const [creditNote,setCreditNote]=useState('');
 const [owner,setOwner]=useState(''),[returning,setReturning]=useState(false),[reason,setReason]=useState('');
 const [busy,setBusy]=useState(false),[result,setResult]=useState<Result>();
 const operation=useRef({key:'',id:''}),sending=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();
  request<Review>('/api/sales?enrollment='+encodeURIComponent(id),{signal:controller.signal}).then(d=>{
   if(controller.signal.aborted)return;
   if(!d.review)throw Error('این پرونده دیگر در انتظار تصمیم شما نیست.');
   setOwner(d.review.ownerId);setData(d);
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[id,revision]);
 const back=<button type="button" className="btn role-home-exit" disabled={busy} onClick={onBack}><ArrowRight size={17}/> بازگشت به کارتابل</button>;
 const failure=error&&<div role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>{setData(undefined);setError('');setReason('');setReturning(false);refresh(v=>v+1)}}>تازه‌سازی پرونده</button></div>;
 if(!data)return <section className="flow-card">{back}{failure||<p role="status">در حال دریافت پرونده…</p>}</section>;
 const {review:r,fields:f}=data,expert=r.experts.find(m=>m.id===owner);
 const kind=partnerKinds[f.kind]||'خریدار';
 const action=data.detailsOnly?'تأیید تغییرات':data.previousAccount?'تأیید و جایگزینی حساب':'تأیید و پایان فرایند';
 async function reloadQueue(){
  setResult(old=>old&&{...old,queueError:false});
  try{
   const {queue}=await request<{queue:string[]}>('/api/sales?reviewQueue=1');
   setResult(old=>old&&{...old,queue:queue.filter(k=>k!==id)});
  }catch{setResult(old=>old&&{...old,queueError:true})}
 }
 async function decide(){
  if(!data||sending.current||result||(returning?!reason.trim():!expert||r.errors.length))return;
  sending.current=true;setBusy(true);setError('');
  const body={mode:returning?'rep_enrollment_return':'rep_enrollment_approve',confirmed:true,agentId:id,revision:data.revision,...(returning?{notes:reason.trim()}:{ownerId:owner,creditNote:creditNote.trim()})};
  const key=JSON.stringify(body);
  if(operation.current.key!==key)operation.current={key,id:crypto.randomUUID()};
  try{
   const saved=await request<{saved:boolean;followupPending?:boolean}>('/api/sales',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:operation.current.id})});
   if(!saved.saved)throw Error('ثبت تصمیم تأیید نشد.');
   setResult({returned:returning,waiting:!!saved.followupPending});
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   void reloadQueue();
  }catch(e){setError(e instanceof Error?e.message:'نتیجهٔ ثبت را بررسی کنید.')}
  finally{sending.current=false;setBusy(false)}
 }
 const queue=result?.queue;
 const next=r.queue.slice(r.queue.indexOf(id)+1).find(k=>queue?.includes(k))||queue?.[0];
 const items=[['نوع همکاری',kind],['استان و شهر',[f.province,f.city].filter(Boolean).join(' / ')],['مسئول مجموعه',f.contact],['تلفن ثابت',f.phone??r.phone],['تلفن جایگزین',f.alternatePhone],['کد پستی',f.postalCode],['ایمیل',f.email],['نام تجاری',f.tradeName],['سمت مسئول',f.contactRole],...(f.partyType==='company'?[['شماره ثبت شرکت',f.registrationNo]]:[]),
  ['کد ملی مسئول',f.nationalId],['موبایل',f.mobile],
  ...(f.partyNumber?[[f.partyType==='company'?'شناسه ملی شرکت':'کد ملی مالک',f.partyNumber]]:[]),['نشانی',f.address]];
 return <section className="line-manager-home sales-review" dir="rtl">
  <header className="line-manager-hero"><div><p>کارتابل مدیر فروش</p><h1>{result?'نتیجهٔ بررسی':'بررسی و تأیید '+kind}</h1></div>{back}</header>
  {result?<section className="flow-card" role="status">
   <h2>{f.name}</h2>
   {result.returned?<><p>پرونده برای اصلاح به {r.returnTo} برگشت.</p><p>دلیل برگشت «{reason.trim()}»</p><p>پس از ارسال مجدد، پرونده به کارتابل شما برمی‌گردد.</p></>:<>
    <p><CircleCheck size={18}/> {data.detailsOnly?'تغییرات ثبت شد.':data.previousAccount?'حساب قبلی جایگزین شد.':'پرونده تأیید و حساب فعال شد.'} فرایند بررسی پایان یافت.</p>
    <p>کارشناس مسئول · {expert?.name}</p>
    {creditNote.trim()&&<p>یادداشت اعتبارسنجی در پرونده ذخیره شد.</p>}</>}
   {result.waiting&&<p className="notice">تصمیم ثبت شد. به‌روزرسانی کارتابل هنوز کامل نشده است.</p>}
   {result.queueError?<button className="btn" type="button" onClick={reloadQueue}>تلاش دوباره برای دریافت صف</button>:!queue?'در حال بررسی صف…':next?
    <div className="tools"><button type="button" className="btn primary" onClick={()=>open(next)}>بررسی پرونده بعدی <ArrowLeft size={17}/></button>{queue.length.toLocaleString('fa-IR')} پرونده باقی مانده</div>:<p>تمام پرونده‌های این نوبت بررسی شدند.</p>}
  </section>:<>
   <section className="flow-card"><div className="tools"><h2>{f.name}</h2><span className="badge">منتظر تصمیم شما</span></div>
    <p>ارسال از {r.submittedBy} · {formatDateTime(r.submittedAt)} · {r.queue.length.toLocaleString('fa-IR')} پرونده در صف</p></section>
   <div className="sales-review-grid">
    <section className="flow-card"><h2>مشخصات پرونده</h2>{data.detailsOnly&&data.accountStatus&&data.changes?.some(c=>['موبایل مسئول','کد ملی مسئول'].includes(c.label))&&<p className="notice">پس از تأیید مدیر فروش، اگر رمز اولیه هنوز تغییر نکرده باشد، کد ملی و موبایل مسئول جایگزین نام کاربری و رمز اولیه می‌شوند. ورود شخصی‌شده و شماره بازیابی تغییر نمی‌کنند.{data.sharedAccount&&' این تغییر روی ورود مشترک فروش و خدمات اعمال می‌شود.'}</p>}{!!data.changes?.length&&<div className="notice"><strong>موارد ویرایش‌شده برای تأیید مجدد</strong><ul>{data.changes.map(c=><li key={c.label}>{c.label} از «<bdi>{c.before}</bdi>» به «<bdi>{c.after}</bdi>» تغییر کرده است.</li>)}</ul></div>}<dl>{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd><bdi>{value||'—'}</bdi></dd></div>)}</dl></section>
    <section className="flow-card"><h2>بررسی خودکار هم‌نفس</h2>
     {r.errors.length?r.errors.map(msg=><p className="notice error" key={msg}><CircleAlert size={16}/> {msg}</p>):<>
      <p><CircleCheck size={16}/> اطلاعات ضروری کامل است.</p>
      {!data.detailsOnly&&<p><CircleCheck size={16}/> تداخل هویتی یا موبایل جدید پیدا نشد.</p>}</>}
     {data.hasServiceDossier&&<p>این نمایندگی پروندهٔ خدمات هم دارد.</p>}
     <label className="field">کارشناس مسئول پس از تأیید<select value={owner} disabled={busy||returning} onChange={e=>setOwner(e.target.value)}><option value="">انتخاب کارشناس</option>{r.experts.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
     {!r.experts.length&&<p>کارشناس فروش فعال پیدا نشد.</p>}
    </section>
   </div>
   <section className="flow-card">{failure}
    {returning?<><label className="field">علت برگشت به {r.returnTo} (الزامی)<textarea autoFocus maxLength={1000} rows={3} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/></label>
     <div className="tools"><button type="button" className="btn primary" disabled={busy||!reason.trim()} onClick={decide}>ارسال برای اصلاح</button><button type="button" className="btn" disabled={busy} onClick={()=>setReturning(false)}>انصراف</button></div></>:<>
     {!!data.creditNotes?.length&&<details><summary>سوابق اعتبارسنجی</summary>{data.creditNotes.map(d=><p key={d.at}>{d.name} · {formatDateTime(d.at)} · {d.note}</p>)}</details>}
     <label className="field">یادداشت اعتبارسنجی مدیر فروش (اختیاری)
      <textarea rows={2} maxLength={1000} value={creditNote} disabled={busy} onChange={e=>setCreditNote(e.target.value)} placeholder="مثلاً آقای احمدی از شرکت بهار طب، خوش‌حسابی و خوش‌نامی نماینده را تأیید کرد."/>
      <small>همراه تأیید با نام شما و تاریخ ثبت می‌شود. نماینده و کارشناس فروش این یادداشت را نمی‌بینند.</small>
     </label>
     {r.errors.length?<p role="alert">تأیید امکان‌پذیر نیست. {r.errors.join(' ')} پرونده را برای اصلاح برگردانید.</p>:<p>{data.previousAccount?'با تأیید، حساب قبلی «'+data.previousAccount+'» غیرفعال و حساب تازه جایگزین می‌شود.':data.detailsOnly?'تغییرات روی همان پرونده ثبت می‌شود و حساب ورود حفظ می‌شود.':'با تأیید، حساب فعال می‌شود و پرونده از صف بررسی خارج می‌شود.'}</p>}
     <div className="tools"><button type="button" className="btn primary" disabled={busy||!expert||!!r.errors.length} onClick={decide}><Check size={17}/> {action}</button><button type="button" className="btn" disabled={busy} onClick={()=>setReturning(true)}><Undo2 size={17}/> برگشت برای اصلاح</button></div>
    </>}
   </section>
  </>}
 </section>;
}
