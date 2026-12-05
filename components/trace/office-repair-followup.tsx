'use client';
import {useState} from 'react';
import {MaterialThumbnail,materialIdForCode} from './material-thumbnail';
import {repairEstimate,repairLineTotal} from '@/lib/office-repair-billing';
import {repairCallbackNumber,repairCallbackExtension,repairCallbackMessage,repairContacts} from '@/lib/service-repair-contact';

const rial=(amount:string)=>BigInt(amount).toLocaleString('fa-IR')+' ریال';

export function OfficeRepairFollowup({row,accountId,disabled,onSending}:{row:any;accountId:string;disabled:boolean;onSending:(sending:boolean)=>void}){
 const d=row.data,estimate=repairEstimate(d),contacts=repairContacts(d);
 const [missed,setMissed]=useState(false),[recipient,setRecipient]=useState(''),[smsResult,setSmsResult]=useState(''),[smsError,setSmsError]=useState(''),[sending,setSending]=useState(false);
 const [sent,setSent]=useState<string[]>([]);
 async function send(){
  const selected=contacts.find(c=>c.key===recipient);
  if(disabled||sending||!selected?.mobile||sent.includes(selected.mobile))return;
  setSending(true);onSending(true);setSmsResult('');setSmsError('');
  try{
   const response=await fetch('/api/after-sales/office/followup-sms',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},body:JSON.stringify({caseId:row.id,revision:row.revision,recipient,confirmed:true})});
   const result=await response.json() as {sent?:boolean;repeated?:boolean;error?:string}|null;
   if(!response.ok||!result?.sent)throw Error(result?.error||'ارسال پیامک انجام نشد.');
   setSent(previous=>[...previous,selected.mobile]);setSmsResult(result.repeated?'پیامک پیگیری قبلاً به این شماره ارسال شده است.':'پیامک پیگیری به '+selected.label+' ارسال شد.');
  }catch(error){setSmsError(error instanceof Error?error.message:'ارسال پیامک انجام نشد.');}
  finally{onSending(false);setSending(false);}
 }
 return <section className="wide as-office-followup" aria-label="اعلام برآورد به مشتری">
  <div className="as-estimate-lines">
   {d.lines.map((part:any)=><div key={part.id}><span><MaterialThumbnail materialId={materialIdForCode(part.partCode)} name={part.name} scope="service-office"/>{part.name}</span><bdi>{rial(repairLineTotal(part.customerUnitRial,part.quantity))}</bdi></div>)}
   {d.laborLines.map((work:any)=><div key={work.tariffId}><span>{work.name}</span><bdi>{rial(work.customerRial)}</bdi></div>)}
  </div>
  <dl className="as-estimate-totals">
   <div><dt>جمع هزینهٔ قطعات</dt><dd>{rial(estimate.partsRial)}</dd></div>
   <div><dt>جمع اجرت</dt><dd>{rial(estimate.laborRial)}</dd></div>
   <div><dt>مبلغ کل قابل پرداخت</dt><dd><strong>{rial(estimate.totalRial)}</strong></dd></div>
  </dl>
  {contacts.length>0&&<div className="as-followup-contacts" aria-label="شماره‌های تماس">{contacts.map(contact=><a key={contact.key} className="btn" href={'tel:'+contact.phone}>{contact.label}<bdi dir="ltr">{contact.phone}</bdi></a>)}</div>}
  <button type="button" className="btn" disabled={disabled||sending} aria-expanded={missed} onClick={()=>setMissed(!missed)}>تماس بی‌پاسخ · پیامک پیگیری</button>
  {missed&&<fieldset className="as-rows">
   <legend>گیرندهٔ پیامک</legend>
   <label className="field">شمارهٔ دریافت پیامک<select value={recipient} disabled={disabled||sending} onChange={e=>setRecipient(e.target.value)}>
    <option value="">انتخاب کنید</option>{contacts.map(c=><option key={c.key} value={c.key} disabled={!c.mobile||sent.includes(c.mobile)}>{c.label} · {c.phone}{!c.mobile?' (فقط تماس)':sent.includes(c.mobile)?' (ارسال شد)':''}</option>)}
   </select></label>
   <p className="notice">{repairCallbackMessage.split('\n')[0]}<br/><a href={'tel:'+repairCallbackNumber} dir="ltr">{repairCallbackNumber}</a><br/>داخلی {repairCallbackExtension}</p>
   <button type="button" className="btn primary" disabled={disabled||sending||!contacts.some(c=>c.key===recipient&&c.mobile&&!sent.includes(c.mobile))} onClick={()=>void send()}>{sending?'در حال ارسال…':'ارسال پیامک پیگیری'}</button>
  </fieldset>}
  {smsResult&&<p role="status">{smsResult}</p>}
  {smsError&&<p role="alert" className="notice error">{smsError}</p>}
 </section>;
}
