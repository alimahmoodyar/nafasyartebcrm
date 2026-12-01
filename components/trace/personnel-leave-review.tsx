"use client";

import {dailyFormFetch} from '@/lib/daily-form-request';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {personnelStates} from '@/lib/personnel-contract';

const leaveTypes:Record<string,string>={annual:'استحقاقی',sick:'استعلاجی',unpaid:'بدون حقوق',special:'خاص'};
const decisionLabels:Record<string,string>={request:'ثبت درخواست',approve:'تأیید',reject:'رد',withdraw:'انصراف',personnel_manager:'انتقال به مدیر جدید'};
const number=new Intl.NumberFormat('fa-IR');

type LeaveReviewProps={
 record:{id:string;revision:number;data:{
  state:string;leaveType:string;hourly?:boolean;start:string;end:string;
  startTime?:string;endTime?:string;minutes?:number;description?:string;
  history?:{at:string;name:string;mode:string;notes?:string}[];
 }};
 name:string;
 accountId:string;
 canReview:boolean;
 attachments:{id:string;data:{filename:string}}[];
 onSaved:()=>Promise<void>;
 onBack?:()=>void;
 backLabel:string;
};

export function PersonnelLeaveReview({record,name,accountId,canReview,attachments,onSaved,onBack,backLabel}:LeaveReviewProps){
 const {data}=record;
 const [notes,setNotes]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const flight=useRef(false),retry=useRef({signature:'',id:''}),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus()},[]);

 async function decide(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const mode=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value;
  if(!canReview||message||flight.current||(mode!=='approve'&&mode!=='reject'))return;
  const note=notes.trim();
  if(!note){setError(mode==='reject'?'دلیل رد درخواست را وارد کنید.':'توضیح تأیید را وارد کنید.');return;}
  const payload={mode,recordId:record.id,revision:record.revision,confirmed:true,notes:note};
  const signature=JSON.stringify(payload);
  if(retry.current.signature!==signature)retry.current={signature,id:crypto.randomUUID()};
  flight.current=true;
  setBusy(true);
  setError('');
  try{
   const response=await dailyFormFetch('/api/personnel',{
    method:'POST',
    headers:{'Content-Type':'application/json','x-assistant-account':accountId},
    body:JSON.stringify({...payload,id:retry.current.id}),
   });
   const result=await response.json() as {error?:string;followupPending?:boolean};
   if(!response.ok)throw Error(result.error||'ثبت تصمیم انجام نشد.');
   setMessage(mode==='reject'?'رد درخواست ثبت شد.':data.state==='manager'?'تأیید ثبت شد و درخواست برای بررسی اداری رفت.':data.state==='substitute'?'تأیید ثبت شد و درخواست برای مدیر مستقیم رفت.':'تأیید مرخصی ثبت شد.');
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   try{await onSaved()}catch{setError('تصمیم ثبت شد. برای دیدن وضعیت تازه، کارتابل را دوباره باز کنید.');}
  }catch(e){setError((e as Error).message);}
  finally{flight.current=false;setBusy(false);}
 }

 return <section className="panel leave-review" dir="rtl" aria-labelledby="leave-review-title">
  <header className="leave-review-heading">
   <div><h2 id="leave-review-title" tabIndex={-1} ref={heading}>درخواست مرخصی</h2><p>{name}</p></div>
   {onBack&&<button type="button" className="btn" onClick={onBack} disabled={busy}>{backLabel}</button>}
  </header>
  <dl className="leave-review-facts">
   <div><dt>نوع مرخصی</dt><dd>{leaveTypes[data.leaveType]||'مرخصی'} · {data.hourly?'ساعتی':'روزانه'}</dd></div>
   <div><dt>تاریخ</dt><dd>{formatDate(data.start)}{data.end&&data.end!==data.start?' تا '+formatDate(data.end):''}</dd></div>
   {data.hourly&&data.startTime&&data.endTime&&<div><dt>ساعت</dt><dd>از <bdi>{data.startTime}</bdi> تا <bdi>{data.endTime}</bdi></dd></div>}
   {typeof data.minutes==='number'&&<div><dt>مدت مرخصی</dt><dd>{number.format(data.minutes)} دقیقه</dd></div>}
   <div><dt>وضعیت</dt><dd>{personnelStates[data.state]||data.state}</dd></div>
  </dl>
  {data.description&&<div className="leave-review-reason"><h3>توضیح کارمند</h3><p>{data.description}</p></div>}
  {canReview&&!message&&<form className="leave-review-form" onSubmit={decide}>
   <label className="field">توضیح تصمیم <textarea required maxLength={4000} rows={2} disabled={busy} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
   <div className="leave-review-actions">
    <button type="submit" value="approve" className="btn primary" disabled={busy}>تأیید مرخصی</button>
    <button type="submit" value="reject" className="btn" disabled={busy}>رد درخواست</button>
   </div>
  </form>}
  {message&&<p role="status" className="notice">{message}</p>}
  {error&&<p role="alert" className="notice error">{error}</p>}
  {attachments.length>0&&<details><summary>پیوست‌ها</summary><ul>{attachments.map(file=><li key={file.id}><a href={'/api/personnel/files?id='+encodeURIComponent(file.id)}>{file.data.filename}</a></li>)}</ul></details>}
  {!!data.history?.length&&<details><summary>سوابق درخواست</summary><ul>{data.history.map((item,i)=><li key={i}><p>{formatDateTime(item.at)} · {item.name} · {decisionLabels[item.mode]||item.mode}</p>{item.notes&&<p className="leave-review-note">{item.notes}</p>}</li>)}</ul></details>}
 </section>;
}
