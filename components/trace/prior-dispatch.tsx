'use client';
import {useEffect,useRef,useState} from 'react';
import {formatDate,solarDateText} from '@/lib/persian-date';
import './prior-dispatch.css';

const url='/api/fulfillment';
async function call(body?:any){
 const r=await fetch(body?url:url+'?view=prior_dispatch',body?{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:crypto.randomUUID()})
 }:{cache:'no-store'});
 const data:any=await r.json();
 if(!r.ok)throw Error(data.error||'وضعیت سفارش را تازه‌سازی کنید.');
 return data;
}
function useAction(){
 const lock=useRef(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function run(fn:()=>Promise<void>){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{await fn()}catch(e){setError((e as Error).message)}finally{lock.current=false;setBusy(false)}
 }
 return {busy,run,notice:error?<p className="notice error" role="alert">{error}</p>:busy?<p role="status">در حال بررسی…</p>:null};
}
function Impact({view,admin=false}:{view:any;admin?:boolean}){
 const {summary:s,input:i}=view;
 return <div className="prior-impact">
  <strong>{s.product} · {s.buyer} · <bdi>{s.code}</bdi></strong>
  <p>ارسال {formatDate(i.day)} از {s.warehouse} به {i.recipient} · مدرک <bdi>{i.reference}</bdi></p>
  {s.items.map((x:any)=><p key={x.serial}><bdi>{x.serial}</bdi> · {x.source==='stock'?'یک عدد از موجودی کم می‌شود':'پیش از شمارش · بدون تغییر موجودی'}
   {(x.activation||x.codeDay)&&((x.activation||x.codeDay)<i.day)&&<strong> · تاریخ سابقه قبل از ارسال است؛ مدرک را بررسی کنید</strong>}
   {x.activation?' · حفظ گارانتی از '+formatDate(x.activation):x.codeDay?' · سابقهٔ کد از '+formatDate(x.codeDay)+(admin?' · تکمیل گارانتی '+x.months+' ماهه':''):' · بدون فعال‌سازی ثبت‌شده'}</p>)}
  <p>کسر از انبار {s.items.length-s.before} دستگاه · باقی‌ماندهٔ رزرو {s.remaining} دستگاه</p>
  {s.before>0&&<p>شمارش اولیه {formatDate(s.openingDay)} · برای {s.before} دستگاه قدیمی شناسنامه ثبت می‌شود.</p>}
  {admin&&<p>مبلغ محموله {BigInt(s.amount).toLocaleString('fa-IR')} ریال {s.overlap&&' · نیازمند تطبیق مانده تا '+formatDate(s.asOf)}</p>}
  <p>تا تأیید دریافت نماینده، مبلغ جدیدی به حساب او اضافه نمی‌شود.</p>
 </div>;
}

export function PriorRequest({sale,onSaved}:{sale:any;onSaved:()=>void}){
 const [open,show]=useState(false),[done,finish]=useState(false),[view,preview]=useState<any>(null);
 const [serials,change]=useState(''),[day,date]=useState(''),[recipient,name]=useState(sale.data.recipient?.name||'');
 const [reference,refNo]=useState(''),[reason,note]=useState(''),[confirmed,confirm]=useState(false);
 const {busy,run,notice}=useAction();
 if(done)return <p role="status">درخواست ثبت شد و در انتظار بررسی مدیر است. این محموله را دوباره ارسال نکنید.</p>;
 if(!open)return <button type="button" className="btn" onClick={()=>show(true)}>ثبت خروج قبلی</button>;
 const input={saleId:sale.id,serials:serials.trim().split(/[\s,،]+/).filter(Boolean),day,recipient,reference,reason};
 return <fieldset disabled={busy} className="prior-form">
  <legend>ثبت خروج قبلی</legend>
  {!view?<><label>سریال‌های ارسال‌شده · هر سطر یک سریال، تا {sale.data.count} دستگاه
   <textarea dir="ltr" rows={3} value={serials} onChange={e=>change(e.target.value)}/></label>
   <label>تاریخ واقعی خروج<input dir="ltr" placeholder="۱۴۰۵/۱۰/۰۱" value={day} onChange={e=>date(e.target.value)}/></label>
   <label>گیرنده<input value={recipient} onChange={e=>name(e.target.value)}/></label>
   <label>شماره بارنامه یا مرجع مدرک خروج<input value={reference} onChange={e=>refNo(e.target.value)}/></label>
   <label>علت ثبت با تأخیر<textarea value={reason} onChange={e=>note(e.target.value)}/></label>
   <div className="tools"><button type="button" className="btn primary" onClick={()=>run(async()=>preview(await call({...input,mode:'prior_preview'})))}>بررسی سریال‌ها</button>
    <button type="button" className="btn" onClick={()=>show(false)}>انصراف</button></div></>:
   <><Impact view={view}/>
    <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>سریال‌ها را با مدرک خروج تطبیق دادم.{view.summary.before>0&&' دستگاه‌های بدون شناسنامه پیش از شمارش ارسال شده‌اند.'}</label>
    <div className="tools"><button type="button" className="btn primary" disabled={!confirmed} onClick={()=>run(async()=>{
     await call({...input,confirmed,snapshot:JSON.stringify(view),mode:'prior_request'});finish(true);onSaved();
    })}>ارسال برای بررسی مدیر</button>
    <button type="button" className="btn" onClick={()=>{preview(null);confirm(false)}}>ویرایش</button></div></>}
  {notice}
 </fieldset>;
}

function Decision({row,saved}:{row:any;saved:(message:string)=>void}){
 const [confirmed,confirm]=useState(false),[coverage,select]=useState(''),[reconciliation,doc]=useState('');
 const [warrantyConfirmed,warranty]=useState(false),[reason,note]=useState('');
 const {busy,run,notice}=useAction(),hasCode=row.summary.items.some((x:any)=>x.codeDay);
 const submit=(approve:boolean)=>run(async()=>{
  await call({mode:approve?'prior_approve':'prior_reject',requestId:row.id,revision:row.revision,
   confirmed,coverage,reconciliation,warrantyConfirmed,reason});
  saved(approve?'خروج ثبت شد. در انتظار تأیید دریافت نماینده.':'درخواست برگشت داده شد.');
 });
 return <fieldset disabled={busy} className="prior-form">
  <legend>{row.requestedBy} · {formatDate(row.requestedAt)}</legend>
  <Impact view={row} admin/>
  <p>علت ثبت با تأخیر · {row.input.reason}</p>
  {row.summary.overlap&&<><label>تطبیق با ماندهٔ حساب<select value={coverage} onChange={e=>select(e.target.value)}>
   <option value="">انتخاب کنید</option><option value="included">قبلاً منظور شده، بدون بدهی مجدد</option>
   <option value="excluded">منظور نشده، ثبت مبلغ پس از تأیید نماینده</option></select></label>
   <label>مرجع تطبیق مالی<input value={reconciliation} onChange={e=>doc(e.target.value)}/></label></>}
  {hasCode&&<label><input type="checkbox" checked={warrantyConfirmed} onChange={e=>warranty(e.target.checked)}/>تطبیق دستگاه و مشتری با سابقهٔ کد را بررسی کردم. گارانتی از تاریخ همان کد تکمیل شود.</label>}
  <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>مدرک خروج، سریال‌ها و اثر ثبت روی انبار را بررسی کردم.</label>
  <button type="button" className="btn primary" disabled={!confirmed||hasCode&&!warrantyConfirmed||row.summary.overlap&&(!coverage||!reconciliation.trim())} onClick={()=>submit(true)}>تأیید خروج و ارجاع به نماینده</button>
  <details><summary>برگشت برای اصلاح</summary><label>علت برگشت<input value={reason} onChange={e=>note(e.target.value)}/></label>
   <button type="button" className="btn" disabled={!reason.trim()} onClick={()=>submit(false)}>برگشت به انبار</button></details>
  {notice}
 </fieldset>;
}
export function PriorQueue({onSaved}:{onSaved:()=>void}){
 const [rows,setRows]=useState<any[]>([]),[message,report]=useState('');
 const {busy,run,notice}=useAction();
 const refresh=()=>run(async()=>setRows((await call()).rows));
 useEffect(()=>{void refresh()},[]);
 return <section>
  <div className="tools"><strong>ثبت خروج قبلی · {rows.length}{rows.length===30?' یا بیشتر':''}</strong>
   <button type="button" className="btn" disabled={busy} onClick={refresh}>تازه‌سازی</button></div>
  {message&&<p role="status">{message}</p>}{notice}
  {rows.map(row=><Decision key={row.id} row={row} saved={msg=>{report(msg);void refresh();onSaved()}}/>)}
 </section>;
}

export function PriorReceipt({shipment:s,representative,today,onSaved}:{shipment:any;representative:boolean;today:string;onSaved:()=>Promise<void>}){
 const [chosen,select]=useState<string[]>([]),[day,date]=useState(solarDateText(today)),[confirmed,confirm]=useState(false);
 const [done,finish]=useState(false),{busy,run,notice}=useAction();
 if(s.state==='delivered'||done)return <p role="status">دریافت خروج قبلی تأیید شد. {s.coveredByOpening?'در ماندهٔ قبلی منظور شده است.':'مبلغ در حساب ثبت شد.'}</p>;
 if(!representative||s.state!=='in_transit')return <p>خروج قبلی · در انتظار تأیید نمایندهٔ مقصد</p>;
 const ready=chosen.length===s.devices.length&&chosen.length>0;
 return <fieldset className="prior-form" disabled={busy}>
  <legend>تأیید دریافت خروج قبلی</legend>
  <p>تاریخ خروج {formatDate(s.actualDispatchDay)} · مرجع <bdi>{s.receiptReference}</bdi></p>
  <p>مبلغ محموله {BigInt(s.priorAmount).toLocaleString('fa-IR')} ریال · {s.coveredByOpening?'قبلاً در مانده منظور شده':'ثبت در حساب پس از تأیید'}</p>
  {s.devices.map((v:any)=><label key={v.id}><input type="checkbox" checked={chosen.includes(v.id)} onChange={e=>{
   confirm(false);select(e.target.checked?[...chosen,v.id]:chosen.filter(key=>key!==v.id));
  }}/><bdi>{v.serial}</bdi></label>)}
  <label>تاریخ واقعی دریافت<input dir="ltr" value={day} onChange={e=>{confirm(false);date(e.target.value)}}/></label>
  {!ready?<p>در صورت کسری یا مغایرت، تأیید نکنید و به فروش اطلاع دهید.</p>:
   <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>همهٔ سریال‌ها را دریافت کردم. {s.coveredByOpening?'مبلغ قبلاً در مانده محاسبه شده است.':'با تأیید، مبلغ این محموله در حساب من ثبت می‌شود.'}</label>}
  <button type="button" className="btn primary" disabled={!ready||!confirmed||!day} onClick={()=>run(async()=>{
   await call({mode:'prior_receipt',saleId:s.id,revision:s.revision,deviceIds:chosen,day,confirmed});finish(true);await onSaved();
  })}>تأیید دریافت سریال‌ها</button>
  {notice}
 </fieldset>;
}
