'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {reviewKey,type Destination,type ImportDevice,type ReviewCenter,type ReviewList} from '@/lib/hospital-import-review';
import './hospital-import-review.css';

type Editor={group:ReviewCenter;device?:ImportDevice};
const fa=(n:number)=>n.toLocaleString('fa-IR');
const complete=(c:ReviewCenter)=>c.approved&&c.devices.every(d=>d.approved);
function includesTerm(c:ReviewCenter,term:string){
 const values=[c.source.id,c.source.name,c.source.city,c.destination.name,c.destination.city,c.destination.id];
 for(const d of [...c.devices,...c.source.devices])values.push(d.id,d.name,d.kind,d.plate);
 return values.some(v=>reviewKey(String(v)).includes(term));
}
export function HospitalImportReview({accountId}:{accountId:string}){
 const [data,setData]=useState<ReviewList|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(0);
 const [editor,setEditor]=useState<Editor|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
 const lock=useRef(false),read=useRef<AbortController|null>(null);
 const load=useCallback(async()=>{
  read.current?.abort();const controller=new AbortController();read.current=controller;setLoading(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/hospital/import-review',{cache:'no-store',signal:controller.signal,headers:{'x-assistant-account':accountId}});
   const list=await r.json() as ReviewList & {error?:string};if(!r.ok||list.accountId!==accountId)throw Error(list.error||'فهرست بررسی در دسترس نیست.');
   if(!controller.signal.aborted)setData(list);
  }catch(e){if(!controller.signal.aborted){setData(null);setError((e as Error).message);}}
  finally{if(!controller.signal.aborted)setLoading(false);}
 },[accountId]);
 useEffect(()=>{void load();return ()=>read.current?.abort();},[load]);
 async function importWorkbook(file?:File){
  if(!file||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   if(file.size>5*1024*1024)throw Error('فایل اکسل بزرگ‌تر از ۵ مگابایت است.');
   const {centersFromWorkbook}=await import('@/lib/hospital-review-workbook');
   const centers=centersFromWorkbook(await file.arrayBuffer());
   const response=await fetch('/api/hospital/import-review',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},body:JSON.stringify({action:'initialize',centers})});
   if(!response.ok){const result=await response.json() as {error?:string};throw Error(result.error||'بارگذاری انجام نشد.');}
   await load();
  }catch(e){setError((e as Error).message);}
  finally{lock.current=false;setBusy(false);}
 }
 async function save(group:ReviewCenter,action:'edit'|'approve',device?:ImportDevice,destination=group.destination){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/hospital/import-review',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':accountId},
    body:JSON.stringify({action,centerId:group.source.id,revision:group.revision,...(device?{deviceId:device.id,device}:{destination})})});
   const next=await r.json() as {accountId:string;center:ReviewCenter;error?:string};if(!r.ok||next.accountId!==accountId)throw Error(next.error||'ذخیرهٔ بررسی ممکن نشد.');
   setData(prev=>prev&&({...prev,centers:prev.centers.map(c=>c.source.id===group.source.id?next.center:c)}));
   setEditor(null);setNotice(action==='edit'?'ویرایش ذخیره شد.':device?'دستگاه برای این مرکز تأیید شد.':'مقصد مرکز تأیید شد.');
  }catch(e){setError((e as Error).message);}
  finally{lock.current=false;setBusy(false);}
 }
 const centers=data?.centers||[],term=reviewKey(query),results=centers.filter(c=>(filter==='all'||complete(c)===(filter==='done'))&&includesTerm(c,term));
 const size=5,current=Math.min(page,Math.max(0,Math.ceil(results.length/size)-1)),first=current*size;
 const count=centers.reduce((sum,c)=>sum+c.devices.length,0),approved=centers.reduce((sum,c)=>sum+c.devices.filter(d=>d.approved).length,0);
 function actions(c:ReviewCenter,d?:ReviewCenter['devices'][number]){
  return <div className="tools">{(d?d.approved:c.approved)?<strong className="review-approved">✓ تأیید شد</strong>:
   <button className="btn" type="button" disabled={busy||loading} onClick={()=>void save(c,'approve',d)}>{d?'تأیید دستگاه':'تأیید مقصد'}</button>}
   <button className="btn" type="button" disabled={busy||loading} onClick={()=>{setError('');setEditor({group:c,device:d});}}>ویرایش</button></div>;
 }
 const err=error&&<p className="notice error" role="alert">{error} <button type="button" className="link" disabled={busy||loading} onClick={()=>{setEditor(null);void load();}}>تازه‌سازی فهرست</button></p>;
 return <section className="panel inside hospital-import-review" dir="rtl">
  <h2>تطبیق مراکز و دستگاه‌های اکسل</h2>
  {loading&&<p role="status">در حال دریافت فهرست…</p>}{!editor&&err}
  {data&&!centers.length&&<label className="field">بارگذاری اکسل قدیمی مراکز و تجهیزات
   <input type="file" accept=".xlsx" disabled={busy||loading} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void importWorkbook(file);}}/>
  </label>}
  {data&&centers.length>0&&<>
   <div className="review-summary"><strong>{fa(centers.length)} مرکز · {fa(count)} دستگاه</strong>
    <span>تأییدشده‌: {fa(centers.filter(c=>c.approved).length)} مرکز و {fa(approved)} دستگاه</span></div>
   <div className="formgrid"><label className="field">جست‌وجو<input type="search" value={query} placeholder="نام یا شناسهٔ مرکز، دستگاه یا پلاک" onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
    <label className="field">وضعیت بررسی<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
     <option value="all">همهٔ مراکز</option><option value="pending">دارای مورد در انتظار</option><option value="done">بررسی کامل</option></select></label></div>
   <p className="subtle">تأیید مقصد برای همهٔ دستگاه‌های همان شناسه است. نتیجه در فهرست تطبیق ذخیره می‌شود. برای مرکزی که پرونده ندارد، مقصد به‌صورت پیشنهاد ثبت می‌شود.</p>
   {results.slice(first,first+size).map(c=><article className="review-group" key={c.source.id}>
    <div className="review-center"><small>مرکز اکسل {fa(c.source.id)} · {fa(c.devices.length)} دستگاه</small><h3>{c.source.name}</h3>
     <p>{c.destination.id?'پروندهٔ مقصد':'مرکز پیشنهادی'}: {c.destination.name}</p><small>شهر: {c.destination.city||'—'}</small>{actions(c)}</div>
    <div>{c.devices.length===0&&<p className="review-device subtle">برای این مرکز دستگاهی در اکسل ثبت نشده است.</p>}
     {c.devices.map(d=><div key={d.id} className="review-device"><small>تجهیز اکسل {fa(d.id)}</small><strong>{d.name}</strong>
      <small>نوع تجهیز: {d.kind||'—'}</small><div>پلاک / سریال: <bdi>{d.plate||'—'}</bdi></div>{actions(c,d)}</div>)}</div>
   </article>)}
   {!results.length&&<p>مرکزی با این مشخصات پیدا نشد.</p>}
   <div className="review-summary"><span>{results.length?'مرکز '+fa(first+1)+' تا '+fa(Math.min(results.length,first+size))+' از '+fa(results.length):'۰ مرکز'}</span><div className="tools">
    <button className="btn" disabled={!current} onClick={()=>setPage(current-1)}>قبلی</button><button className="btn" disabled={first+size>=results.length} onClick={()=>setPage(current+1)}>بعدی</button></div></div>
  </>}
  <span role="status">{notice}</span>
  {editor&&data&&<ReviewEditor editor={editor} destinations={data.destinations} busy={busy} error={err} onCancel={()=>{if(!busy)setEditor(null);}} onSave={(device,destination)=>void save(editor.group,'edit',device,destination)}/>}
 </section>;
}
function ReviewEditor({editor,destinations,busy,error,onCancel,onSave}:{editor:Editor;destinations:Destination[];busy:boolean;error:React.ReactNode;onCancel:()=>void;onSave:(d:ImportDevice|undefined,t:Destination)=>void}){
 const {group}=editor;
 const [device,setDevice]=useState(editor.device),[target,setTarget]=useState(group.destination);
 function submit(e:FormEvent){e.preventDefault();onSave(device,target);}
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onCancel();}}><DialogContent className="modal sm:max-w-xl">
  <DialogTitle>{device?'ویرایش دستگاه':'ویرایش مقصد مرکز'}</DialogTitle><DialogDescription>{group.source.name} · شناسهٔ قدیمی {fa(group.source.id)}</DialogDescription>
  <form onSubmit={submit}><fieldset disabled={busy} className="formgrid">{device?<>
   <label className="field wide">نام دستگاه<input required maxLength={500} value={device.name} onChange={e=>setDevice({...device,name:e.target.value})}/></label>
   <label className="field wide">نوع تجهیز<input maxLength={500} value={device.kind} onChange={e=>setDevice({...device,kind:e.target.value})}/></label>
   <label className="field wide">پلاک یا سریال<textarea maxLength={2000} value={device.plate} onChange={e=>setDevice({...device,plate:e.target.value})}/></label>
  </>:<>
   <label className="field wide">پروندهٔ مقصد در هم‌نفس<select value={target.id} onChange={e=>setTarget(destinations.find(t=>t.id===e.target.value)||{id:'',name:group.source.name,city:group.source.city})}>
    <option value="">مرکز پیشنهادی از اکسل</option>{target.id&&!destinations.some(t=>t.id===target.id)&&<option disabled value={target.id}>{target.name} (غیرفعال)</option>}
    {destinations.map(t=><option key={t.id} value={t.id}>{t.name} · {t.city} · {t.id}</option>)}</select></label>
   <label className="field wide">نام مقصد<input required maxLength={250} readOnly={!!target.id} value={target.name} onChange={e=>setTarget({...target,name:e.target.value})}/></label>
   <label className="field wide">شهر مقصد<input maxLength={200} readOnly={!!target.id} value={target.city} onChange={e=>setTarget({...target,city:e.target.value})}/></label>
   <p className="subtle wide">با تغییر مقصد، مرکز و دستگاه‌هایش دوباره در انتظار تأیید قرار می‌گیرند.</p>
  </>}</fieldset>{error}<div className="tools"><button className="btn primary" disabled={busy}>ذخیرهٔ ویرایش</button><button type="button" className="btn" disabled={busy} onClick={onCancel}>انصراف</button></div></form>
 </DialogContent></Dialog>;
}
