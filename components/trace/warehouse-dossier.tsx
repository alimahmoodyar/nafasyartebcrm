'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,ClipboardList,MapPin,Printer,Search} from 'lucide-react';
import {materialNameKey} from '@/lib/material-identity';
import {floorLocations,validWarehouseLocation} from '@/lib/warehouse-floor';
import {prepareMaterialPhoto} from '@/lib/prepare-material-photo';

const api='/api/warehouse/helpers';
type Item={id:string;code:string;name:string;unit:string;accountingCode:string|null;revision:number;location:string|null;photos:number};
type Job={id:string;revision:number;materialId:string;materialRevision:number;description?:string;note?:string;location?:string;photoId?:string;canReview:boolean};
type Place={id:string;locations:string[]};
type List={keeper:boolean;catalog:Item[];locations:string[];pending:Job[];opening:null|{enabled:boolean;items:Place[]}};
type Label={id:string;code:string;location?:string};
type Detail={id:string;revision:number;description:string;note:string;location:string;photos:{id:string}[];labels:Label[]};
const filters=['همهٔ کالاها','آمادهٔ بچ','بدون عکس','بدون محل','در انتظار بررسی'];
async function get<T>(params:URLSearchParams,signal:AbortSignal){
 const r=await fetch(api+'?'+params,{signal,cache:'no-store'});
 const value=await r.json() as T&{error?:string};
 if(!r.ok)throw Error(value.error||'دریافت اطلاعات ممکن نشد.');
 return value;
}
export function KeeperDossier(){
 const [warehouses,setWarehouses]=useState<{id:string;name:string}[]>([]),[wid,setWid]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  const signal=new AbortController();
  void get<{warehouses:{id:string;name:string;keeper:boolean}[]}>(new URLSearchParams(),signal.signal).then(result=>{
   const list=result.warehouses.filter(w=>w.keeper);
   if(!list.length)throw Error('انبار فعالی برای این حساب تعیین نشده است.');
   setWarehouses(list);if(list.length===1)setWid(list[0].id);
  }).catch(e=>{if(!signal.signal.aborted)setError(e.message)});
  return ()=>signal.abort();
 },[]);
 return <>{error&&<p role="alert">{error}</p>}
 {warehouses.length>1&&<label>انبار<select value={wid} onChange={e=>setWid(e.target.value)}><option value="" disabled>انتخاب انبار</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
 {wid&&<WarehouseDossier key={wid} wid={wid} warehouse={warehouses.find(w=>w.id===wid)!.name}/>}</>;
}
export function WarehouseDossier({wid,warehouse,preview=false,onSaved,initialItem=''}:{initialItem?:string;wid:string;warehouse:string;preview?:boolean;onSaved?:()=>void}){
 const [list,setList]=useState<List>(),[detail,setDetail]=useState<Detail>(),[picked,setPicked]=useState(initialItem);
 const [filter,setFilter]=useState(0),[search,setSearch]=useState(''),[page,setPage]=useState(0);
 const [refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [editing,setEditing]=useState(false),[printed,setPrinted]=useState<Label[]>([]);
 const file=useRef<HTMLInputElement>(null),lock=useRef(false);
 const scope=()=>preview?new URLSearchParams({previewOpening:'1'}):new URLSearchParams({warehouseId:wid});
 useEffect(()=>{
  const c=new AbortController(),q=scope();q.set('view','dossier');
  setPage(0);setList(undefined);setError('');setDetail(undefined);
  void get<List>(q,c.signal).then(d=>{if(!c.signal.aborted)setList({...d,pending:d.pending||[],locations:d.locations||[]})}).catch(e=>{if(!c.signal.aborted)setError(e.message)});
  return ()=>c.abort();
 },[wid,preview,refresh]);
 const item=list?.catalog.find(m=>m.id===picked);
 useEffect(()=>{
  setDetail(undefined);setEditing(false);
  if(!item)return;
  const c=new AbortController(),q=scope();q.set('view','passport');q.set('materialId',item.id);
  void get<Detail>(q,c.signal).then(d=>{
   if(c.signal.aborted)return;
   if(d.id!==item.id||d.revision!==item.revision)throw Error('شناسنامه تغییر کرد. فهرست را تازه کنید.');
   setDetail(d);
  }).catch(e=>{if(!c.signal.aborted)setError(e.message)});
  return ()=>c.abort();
 },[item,wid,preview]);
 function select(id:string){setPicked(id);setDetail(undefined);setError('');setNotice('');setPrinted([]);setEditing(false)}
 const ready=new Map(list?.opening?.items.map(r=>[r.id,r]));
 const pending=new Map(list?.pending.map(j=>[j.materialId,j]));
 const readyHere=(m:Item)=>!!m.photos&&!!m.location&&!!ready.get(m.id)?.locations.includes(m.location)&&!pending.has(m.id);
 const query=materialNameKey(search);
 const rows=list?.catalog.filter(m=>[true,readyHere(m),!m.photos,!m.location,pending.has(m.id)][filter]&&
  [m.code,m.name,m.accountingCode,m.location].some(v=>materialNameKey(v).includes(query)))||[];
 const job=pending.get(picked),eligible=ready.get(picked);
 const thumb=(id:string)=>{const q=scope();q.set('view','passport');q.set('materialId',picked);q.set('thumb',id);return api+'?'+q};
 async function send(change:Record<string,unknown>,image?:File){
  if(preview||lock.current||!item||!detail||!list)return;
  const action=change.mode==='approve'?'تأیید پیشنهاد':change.mode==='return'?'برگشت برای اصلاح':change.mode==='opening_labels'?'ساخت بچ آغازین بدون تغییر موجودی':list.keeper?'ذخیره در شناسنامه':'ارسال برای تأیید انباردار';
  if(!window.confirm(action+' · '+item.name+' · '+item.code+' · '+warehouse+'؟'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const body=JSON.stringify({...change,warehouseId:wid,id:crypto.randomUUID(),confirmed:true});
   let r:Response;
   if(image){
    const prepared=await prepareMaterialPhoto(image),form=new FormData();
    form.set('change',body);form.set('file',prepared.image,'material.jpg');form.set('thumb',prepared.thumb,'thumb.jpg');form.set('confirmed','true');
    r=await fetch(api+'?photo=1&dossier=1',{method:'POST',body:form});
   }else r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body});
   const result=await r.json() as {error?:string;batches?:Label[]};
   if(!r.ok)throw Error(result.error||'ثبت انجام نشد.');
   setPrinted(result.batches||[]);setNotice(action+' انجام شد.');setRefresh(n=>n+1);onSaved?.();
  }catch(e){setError((e as Error).message)}finally{setBusy(false);lock.current=false}
 }
 const bins=[...new Set([...(list?.locations||[]).filter(l=>validWarehouseLocation(l,list?.locations||[])),...floorLocations])];
 const labels=[...new Map([...printed,...(detail?.labels||[])].map(b=>[b.id,b])).values()];
 return <fieldset className="wh-dossier" dir="rtl" disabled={busy}>
 <style>{styles}</style>
 <div className="wd-bar"><strong><ClipboardList/> شناسنامهٔ کالا · {warehouse}</strong>
 {picked?<button className="btn" type="button" onClick={()=>select('')}>بازگشت به فهرست</button>:<button className="btn" type="button" onClick={()=>setRefresh(n=>n+1)}>تازه‌سازی</button>}</div>
 {error&&<p className="notice error" role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>تازه‌سازی</button></p>}
 {notice&&<p className="notice" role="status">{notice}</p>}
 {preview&&<small>پیش‌نمایش فقط‌خواندنی</small>}
 {(!list||item&&!detail)&&!error&&<p role="status">در حال دریافت شناسنامه…</p>}
 {list&&!picked&&<>
 <label className="wd-search"><Search/><input placeholder="جست‌وجو در نام، کد یا محل" aria-label="جست‌وجوی کالا" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
 <div className="wd-filters">{filters.map((name,i)=>preview&&i===4?null:<button type="button" key={name} aria-pressed={i===filter} onClick={()=>{setFilter(i);setPage(0)}}>{name} {i===1?list.catalog.filter(readyHere).length:i===4?pending.size:''}</button>)}</div>
 <small>{rows.length.toLocaleString('fa-IR')} کالا</small>
 {rows.slice(page*20,page*20+20).map(m=><div className="wd-row" key={m.id}>
 <div><strong>{m.name}</strong><small>هم‌نفس <bdi>{m.code}</bdi> · حسابداری <bdi>{m.accountingCode||'ندارد'}</bdi></small></div>
 <span><Camera/>{m.photos?'عکس دارد':'بدون عکس'}</span><span><MapPin/><bdi>{m.location||'بدون محل'}</bdi></span>
 <span>{pending.has(m.id)?'در انتظار بررسی':readyHere(m)?'آمادهٔ بچ':''}</span>
 <button type="button" className="btn" onClick={()=>select(m.id)}>باز کردن شناسنامه</button></div>)}
 {!rows.length&&<p>کالایی با این شرایط پیدا نشد.</p>}
 {rows.length>20&&<div className="wd-bar"><button type="button" disabled={!page} onClick={()=>setPage(page-1)}>قبلی</button><span>{page+1} از {Math.ceil(rows.length/20)}</span><button type="button" disabled={(page+1)*20>=rows.length} onClick={()=>setPage(page+1)}>بعدی</button></div>}
 </>}
 {list&&picked&&!item&&<p>کالا دیگر در این انبار در دسترس نیست.</p>}
 {list&&item&&detail&&<>
 <div className="wd-card">
 <div className="wd-bar"><h3>{item.name}</h3>
 {!preview&&!editing&&!job&&<button type="button" className="btn" onClick={()=>setEditing(true)}>ویرایش، عکس و جانمایی</button>}</div>
 <p>کد هم‌نفس <bdi>{item.code}</bdi> · کد حسابداری <bdi>{item.accountingCode||'ندارد'}</bdi> · واحد {item.unit}</p>
 <div className="wd-grid">
 <div><h4><Camera/> عکس شناسنامه</h4>
 {detail.photos.length?detail.photos.map(p=><img key={p.id} loading="lazy" src={thumb(p.id)} alt={item.name}/>):'هنوز عکسی ثبت نشده'}</div>
 <div><h4><MapPin/> محل پیش‌فرض شناسنامه</h4><bdi>{detail.location||'تعیین نشده'}</bdi><p>{detail.note}</p>
 <h4>توضیحات کالا در این انبار</h4><p>{detail.description||'—'}</p></div></div>
 </div>
 {editing&&!preview&&!job&&<form className="wd-card" onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),photo=file.current?.files?.[0];
  const description=String(f.get('description')||'').trim(),location=String(f.get('location')||''),note=String(f.get('note')||'').trim();
  const change:Record<string,unknown>={mode:'dossier',materialId:item.id,revision:detail.revision};
  if(location!==detail.location||note!==detail.note){
   if(!location||!bins.includes(location)){setError('یک محل معتبر انتخاب کنید.');return}
   Object.assign(change,{location,note});
  }
  if(description!==detail.description)change.description=description;
  if(!photo&&!('location' in change)&&!('description' in change)){setError('تغییری وارد نشده است.');return}
  void send(change,photo);
 }}>
 <label>توضیحات انبار<textarea name="description" maxLength={500} defaultValue={detail.description}/></label>
 <div className="wd-grid"><label>محل پیش‌فرض در {warehouse}<select name="location" defaultValue={detail.location}>
 <option value="" disabled>انتخاب محل</option>{detail.location&&!bins.includes(detail.location)&&<option disabled value={detail.location}>{detail.location} (قبلی)</option>}
 {bins.map(bin=><option key={bin} value={bin}>{bin}</option>)}</select></label>
 <label>راهنمای محل<input name="note" maxLength={500} defaultValue={detail.note}/></label></div>
 <label>افزودن عکس با دوربین یا فایل<input type="file" accept="image/*" ref={file}/></label>
 <small>عکس‌های قبلی حفظ می‌شوند. تغییر محل پیش‌فرض موجودی را جابه‌جا نمی‌کند.</small>
 <div className="wd-filters"><button type="submit" className="btn primary">{list.keeper?'ذخیره در شناسنامه':'ارسال برای تأیید مسئول انبار'}</button>
 <button type="button" onClick={()=>{setEditing(false);setError('')}}>انصراف</button></div>
 </form>}
 {job&&<div className="wd-card"><h4>پیشنهاد در انتظار تأیید مسئول انبار</h4>
 {job.description!==undefined&&<p>توضیحات پیشنهادی · {job.description||'حذف توضیحات'}</p>}
 {job.location&&<p>محل پیشنهادی · <bdi>{job.location}</bdi> {job.note}</p>}
 {job.photoId&&<img alt="عکس پیشنهادی" src={thumb(job.photoId)}/>}
 {job.materialRevision!==detail.revision&&<p role="alert">شناسنامه تغییر کرده است. پیشنهاد باید برای اصلاح برگردد.</p>}
 {job.canReview&&!preview&&<div className="wd-filters">
 <button className="btn primary" type="button" disabled={job.materialRevision!==detail.revision} onClick={()=>send({mode:'approve',jobId:job.id,revision:job.revision})}>تأیید و ثبت تغییرات</button>
 <button className="btn" type="button" onClick={()=>{const feedback=window.prompt('علت برگشت برای اصلاح');if(feedback?.trim())void send({mode:'return',feedback,jobId:job.id,revision:job.revision})}}>برگشت برای اصلاح</button>
 </div>}</div>}
 {!editing&&<div className="wd-card">
 <h4><Printer/> بچ آغازین و چاپ لیبل</h4>
 {labels.length?labels.map(b=><div key={b.id} className="wd-bar"><bdi>{b.code} · {b.location}</bdi>
 {!preview&&<a target="_blank" rel="noopener noreferrer" className="btn primary" href={'/api/batch-labels?id='+encodeURIComponent(b.id)}>{printed.some(v=>v.id===b.id)?'چاپ لیبل بچ':'چاپ مجدد لیبل'}</a>}</div>):
 job?<p>در انتظار بررسی تغییرات شناسنامه</p>:
 !detail.photos.length||!detail.location?<p>برای ساخت بچ، عکس و محل پیش‌فرض کالا را تکمیل کنید.</p>:
 !eligible?.locations.includes(detail.location)?<p>این شناسنامه فعلاً در صف مجاز ساخت بچ نیست.</p>:
 <form onSubmit={e=>{e.preventDefault();if(!list.opening?.enabled)return;
  void send({mode:'opening_labels',materialId:item.id,locations:[{location:detail.location,manufacturerLot:String(new FormData(e.currentTarget).get('lot')||'').trim()}]});
 }}>
 <p>یک لیبل برای <bdi>{detail.location}</bdi> · بدون تغییر موجودی</p>
 {eligible.locations.some(l=>l!==detail.location)&&<small>محل‌های موجودی دیگر برای چاپ انتخاب نشده‌اند.</small>}
 <label>لات سازنده (اختیاری)<input name="lot" maxLength={200} disabled={preview}/></label>
 <button type="submit" className="btn primary" disabled={preview||!list.opening?.enabled}>ساخت بچ و آماده‌سازی لیبل</button>
 {!preview&&!list.opening?.enabled&&<p>صدور لیبل آغازین در حال حاضر بسته است.</p>}
 </form>}
 </div>}
 </>}
 </fieldset>
}
const styles=`
.wh-dossier{direction:rtl;width:100%;min-width:0;box-sizing:border-box;display:grid;gap:14px;padding:12px;border:0;color:#16344b}
.wh-dossier .wd-bar,.wh-dossier .wd-filters,.wh-dossier .wd-search{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
.wh-dossier .wd-filters{justify-content:flex-start}
.wh-dossier .wd-search input{flex:1;min-width:140px}
.wh-dossier .wd-row{display:grid;grid-template-columns:2fr 1fr 1fr 1fr auto;align-items:center;gap:12px;padding:15px;border-bottom:1px solid #dfe9ec}
.wh-dossier .wd-card{display:grid;gap:12px;background:white;padding:18px;border:1px solid #cfe2df;border-radius:16px}
fieldset.wh-dossier form{display:grid;grid-template-columns:minmax(0,1fr);align-items:stretch;gap:12px}
.wh-dossier .wd-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.wh-dossier svg{display:inline-block;width:19px;height:19px;vertical-align:middle;margin-left:6px;color:#11735e}
.wh-dossier small{display:block;color:#546a7a;line-height:2}
.wh-dossier img{border-radius:12px;width:126px;height:110px;object-fit:contain;background:#f3f7f8;margin:5px}
.wh-dossier button,.wh-dossier a{width:auto;border:1px solid #bed8d5;border-radius:12px;padding:10px 15px;background:#fff;color:#155947;cursor:pointer}
.wh-dossier [aria-pressed=true],.wh-dossier .btn.primary{background:#09695a;color:#fff}
.wh-dossier :disabled{opacity:.6;cursor:default}
.wh-dossier input,.wh-dossier select,.wh-dossier textarea{width:100%;padding:10px;border:1px solid #ccdae4;border-radius:10px;box-sizing:border-box}
@media(max-width:850px){.wh-dossier .wd-row{grid-template-columns:1fr 1fr}.wh-dossier .wd-row>div,.wh-dossier .wd-row>button{grid-column:1/-1}.wh-dossier .wd-grid{grid-template-columns:1fr}.wh-dossier .wd-card{padding:10px}}
`;
