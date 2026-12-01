'use client';
import {useEffect,useState} from 'react';
import {ServiceFields,seedServiceFields} from './service-fields';
import {serviceContractActions,serviceContractForms} from '@/lib/service-contracts-contract';
import {ServiceContractPrint} from './service-contract-print';
import {formatDate} from '@/lib/persian-date';
const labels:Record<string,string>={awaiting_signature:'در انتظار دریافت نسخه امضاشده',active:'معتبر',expired:'منقضی؛ نیازمند تعیین تکلیف',not_started:'شروع اعتبار در آینده',renewed:'تمدید ثبت شده',terminated:'قطع همکاری ثبت شده'};
export function ServiceContractsPanel({target='',agencyId=''}:{target?:string;agencyId?:string}){
 const [printCopy,setPrintCopy]=useState<any>(null);
 const [data,setData]=useState<any>(null),[draft,setDraft]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[file,setFile]=useState<File|null>(null);
 async function refresh(){const r=await fetch('/api/after-sales/contracts'+(agencyId?'?agency='+encodeURIComponent(agencyId):''),{cache:'no-store'}),d=await r.json() as any;if(!r.ok)throw Error(d.error);setData(d);return d;}
 useEffect(()=>{void refresh().catch(e=>setError(e.message));},[agencyId]);
 function start(mode:string,c?:any){setFile(null);const a=data.agents.find((a:any)=>a.id===(c?.data.agentId||agencyId));setDraft({...seedServiceFields(serviceContractForms[mode]),id:crypto.randomUUID(),confirmed:true,domain:'home',mode,...(a?{agentId:a.id,agentRevision:a.revision}:{}),...(c?{contractId:c.id,revision:c.revision}:{}),...(mode==='register'?{paperKind:''}:{}),...(mode==='renew'?{paperKind:'new',terms:c.data.terms||''}: {})});setError('');setMessage('');}
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{const a=data.agents.find((a:any)=>a.id===draft.agentId),payload=JSON.stringify({...draft,agentRevision:draft.agentRevision??a?.revision});
 const multipart=file&&(draft.mode==='receive'||draft.paperKind==='legacy')?new FormData():null;
 if(file&&multipart){multipart.set('metadata',payload);multipart.set('file',file);}
 const r=await fetch('/api/after-sales/contracts',{method:'POST',...(multipart?{body:multipart}:{headers:{'Content-Type':'application/json'},body:payload})}),d=await r.json() as any;if(!r.ok)throw Error(d.error);setDraft(null);const updated=await refresh();const saved=updated.contracts.find((c:any)=>c.id===d.id);setMessage('ثبت شد'+(saved?' · شماره قرارداد '+saved.data.number:''));window.dispatchEvent(new Event('nafasyar-tasks-changed'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 if(!data)return <section className="panel"><h2>قرارداد نمایندگی خدمات خانگی</h2><p role="status">{error||'در حال دریافت…'}</p><button className="btn" onClick={()=>void refresh().catch(e=>setError(e.message))}>تلاش دوباره</button></section>;
 const attachmentLink=(c:any)=>c.data.attachment&&<a className="btn" href={'/api/after-sales/contracts?file='+encodeURIComponent(c.id)} download>{c.data.attachment.filename}</a>;
 function paperActions(c:any){
  const p=c.data, current=p.state==='active';
  return <div className="tools">
   {p.paperState==='issued'&&<span>آماده چاپ، امضا و ارسال پستی</span>}
   {p.paperState==='posted'&&<span>ارسال پستی ثبت شد · در انتظار دریافت شرکت</span>}
   {p.tracking&&<span>رهگیری پستی <bdi>{p.tracking}</bdi></span>}
   {p.paperState==='received'&&<span>نسخهٔ امضاشده دریافت و ثبت شد</span>}
   {p.terms&&<button type="button" className="btn" onClick={()=>setPrintCopy(p)}>نسخهٔ چاپی قرارداد</button>}
   {current&&data.rights.ownAgent===p.agentId&&p.paperState==='issued'&&<button className="btn" onClick={()=>start('dispatch',c)}>امضا کردم و پست کردم</button>}
   {current&&data.rights.manage&&!p.attachment&&p.paperState!=='received'&&<button className="btn" onClick={()=>start('receive',c)}>تأیید دریافت و بارگذاری نسخهٔ امضاشده</button>}
  </div>;
 }
 const selected=target.replace(/^service-contract:/,''),agents=[...data.agents].sort((a:any,b:any)=>Number(b.currentContractId===selected)-Number(a.currentContractId===selected));
 return <section className="panel"><h2>{data.rights.ownAgent?'قرارداد نمایندگی من':'قرارداد نمایندگان خدمات خانگی'}</h2>
  <div className="tools">{data.rights.manage&&!agencyId&&<button className="btn" onClick={()=>start('register')}>ثبت قرارداد نمایندگی</button>}<button className="btn" disabled={busy} onClick={()=>void refresh().catch(e=>setError(e.message))}>تازه‌سازی</button></div>
  {error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
  {printCopy&&<ServiceContractPrint contract={printCopy} onClose={()=>setPrintCopy(null)}/>}
  {draft&&<form data-work-operation={draft?.id} className="panel" onSubmit={submit}><h3>{serviceContractActions[draft.mode]}</h3>{['register','renew'].includes(draft.mode)&&<p>شماره هنگام ثبت صادر می‌شود.{draft.paperKind==='legacy'?' آن را روی قرارداد کاغذی بنویسید.':draft.paperKind==='new'?' نماینده نسخهٔ شماره‌دار را از پروفایل خود چاپ می‌کند.':''}</p>}{draft.mode==='terminate'&&<p className="notice">قطع همکاری ثبت و نمایندگی خدمات غیرفعال می‌شود؛ سوابق قرارداد، مالی و قطعات حفظ می‌شوند.</p>}<div className="formgrid"><ServiceFields fields={serviceContractForms[draft.mode].filter(f=>(!agencyId||f.key!=='agentId')&&(f.key!=='terms'||draft.paperKind==='new'))} value={draft} onChange={setDraft} options={s=>s==='agents'?data.agents.filter((a:any)=>a.active).map((a:any)=>[a.id,a.name]):[]} disabled={busy}/>{(draft.mode==='receive'||['register','renew'].includes(draft.mode)&&draft.paperKind==='legacy')&&<label className="field">{draft.mode==='receive'?'نسخه امضاشده دریافت‌شده':'نسخه امضاشده قرارداد قبلی (اختیاری)'}<input type="file" required={draft.mode==='receive'} accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp" disabled={busy} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}</div><div className="tools"><button className="btn primary" disabled={busy} type="submit">{busy?'در حال ثبت…':'ثبت نهایی'}</button><button data-pair-open="service-contracts-panel:ba6f9bbd6722" className="btn" type="button" disabled={busy} onClick={()=>setDraft(null)}>انصراف</button></div></form>}
  {!agents.length&&<p>نماینده‌ای در دسترس نیست.</p>}{agents.map((a:any)=>{const c=data.contracts.find((c:any)=>c.id===a.currentContractId),history=data.contracts.filter((c:any)=>c.data.agentId===a.id&&c.id!==a.currentContractId);return <article data-pair-row={JSON.stringify(a.id)} className="flow-card" key={a.id} aria-current={c?.id===selected?'true':undefined}>{!agencyId&&<h3>{a.name}</h3>}{agencyId&&data.rights.manage&&a.active&&(!c||c.data.state!=='active')&&<button className="btn primary" onClick={()=>start('register')}>ثبت و تمدید قرارداد</button>}{!c?<p>قرارداد نمایندگی ثبت نشده است.</p>:<><p>شماره قرارداد: <strong>{c.data.number}</strong></p><p>اعتبار از {formatDate(c.data.startsOn)} تا {formatDate(c.data.endsOn)}</p><p>{labels[c.status.state]}{['active','expired','not_started'].includes(c.status.state)?' · '+c.status.remainingText:''}</p>{c.status.warning&&<p className="notice">پیگیری تمدید باز است؛ کارشناس خدمات خانگی باید نتیجه را در همین پرونده ثبت کند.</p>}{paperActions(c)}{attachmentLink(c)}{c.data.resolution&&<p>نتیجه: {c.data.resolution.notes}</p>}{data.rights.manage&&a.active&&c.data.state==='active'&&<div className="tools">{!['issued','posted'].includes(c.data.paperState)&&<button className="btn" onClick={()=>start('renew',c)}>{agencyId?'ثبت و تمدید قرارداد':'ثبت تمدید قرارداد'}</button>}<button className="btn" onClick={()=>start('terminate',c)}>تعیین تکلیف قطع همکاری</button></div>}</>}{!!history.length&&<details><summary>سوابق قراردادها و تمدید</summary>{history.map((c:any)=><div key={c.id}>{c.data.number} · {formatDate(c.data.startsOn)} تا {formatDate(c.data.endsOn)} · {labels[c.status.state]} {attachmentLink(c)}{paperActions(c)}</div>)}</details>}</article>;})}
 </section>;
}
