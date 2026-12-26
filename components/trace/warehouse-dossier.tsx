'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,ClipboardList,MapPin,Printer,Search,Clock3,CheckCircle2,Undo2,LockKeyhole,Tag,Info,Package} from 'lucide-react';
import {warehouseAddress} from '@/lib/central-keeper-view';
import {DeskPhoto} from './central-keeper-photo';
import {materialNameKey} from '@/lib/material-identity';
import {StorageAddressField} from './batch-placement';
import {OpeningLocationForm} from './opening-location-form';
import {validWarehouseLocation} from '@/lib/warehouse-floor';
import {prepareMaterialPhoto} from '@/lib/prepare-material-photo';

const api='/api/warehouse/helpers';
type Item={id:string;kind?:string;code:string;legacyCode?:string;name:string;unit:string;accountingCode:string|null;revision:number;location:string|null;photos:number;deskPhoto?:string|null;issuedBins?:string[];issued?:number;unlocated?:number;occupied?:string[]};
type Job={id:string;revision:number;materialId:string;materialRevision:number;byName?:string;description?:string;note?:string;location?:string;photoId?:string;canReview:boolean};
type Place={id:string;locations:string[]};
type List={returned?:string[];keeper:boolean;catalog:Item[];locations:string[];pending:Job[];opening:null|{enabled:boolean;items:Place[]}};
type Label={id:string;code:string;location?:string;manufacturerLot?:string};
type Detail={id:string;revision:number;description:string;note:string;location:string;photos:{id:string}[];labels:Label[];moreLabels?:boolean;
 occupied?:string[];placement?:{submittedBy?:string;approvedBy?:string;approvedAt?:string;savedAt?:string}};
function localTime(value?:string){
 if(!value||!Number.isFinite(Date.parse(value)))return 'نامشخص';
 return new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(value));
}
// Display only. The server queue continues to determine eligible bins.
const states={
 waiting:[Clock3,'در انتظار تأیید','amber'],returned:[Undo2,'برگشت برای اصلاح','purple'],
 partial:[Tag,'بعضی محل‌ها بدون بچ‌اند','amber'],issued:[Tag,'بچ صادر شده','blue'],closed:[LockKeyhole,'صدور بسته است','gray'],
 inactive:[Info,'انبار غیرفعال برای صدور','gray'],missing:[MapPin,'بدون عکس و محل پیش‌فرض','red'],
 photo:[Camera,'بدون عکس فعال','amber'],place:[MapPin,'بدون محل مجاز','red'],
 ready:[CheckCircle2,'آمادهٔ ساخت بچ','green'],check:[Info,'نیاز به بررسی صف','gray'],
 preview:[Info,'پیش‌نمایش','gray']
} as const;
function Badge({state,remaining}:{state:keyof typeof states;remaining?:number}){
 const [Icon,label,color]=states[state];
 const text=remaining!==undefined&&state==='partial'?'بچ قبلی دارد · '+remaining.toLocaleString('fa-IR')+' محل باقی‌مانده':
  remaining!==undefined&&state==='ready'?'اولین بچ این کالا':label;
 return <span className={'wd-badge wd-'+color}><Icon aria-hidden="true"/>{text}</span>;
}
const filters=['همهٔ کالاها','بچ آغازین','بدون عکس','بدون محل پیش‌فرض','در انتظار بررسی','برگشت برای اصلاح','بچ صادر شده'];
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
export type DeskCatalog={
 list?:List;error:string;reload:()=>void;select:(id:string)=>void;
 pending:Map<string,Job>;ready:Map<string,Place>;returned:Set<string>;
 readyHere:(item:Item)=>boolean;badge:(item:Item)=>React.ReactNode;
};
export function WarehouseDossier({wid,warehouse,preview=false,onSaved,initialItem='',desk,caseView}:{caseView?:(item:Item,tab:number,reload:()=>void,setTab:(n:number)=>void)=>React.ReactNode;desk?:(props:DeskCatalog)=>React.ReactNode;initialItem?:string;wid:string;warehouse:string;preview?:boolean;onSaved?:()=>void}){
 const [caseTab,setCaseTab]=useState(0);
 const [list,setList]=useState<List>(),[detail,setDetail]=useState<Detail>(),[picked,setPicked]=useState(initialItem);
 const [filter,setFilter]=useState(0),[search,setSearch]=useState(''),[page,setPage]=useState(0);
 const [refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [editing,setEditing]=useState(false),[printed,setPrinted]=useState<Label[]>([]);
 const [location,setLocation]=useState('');
 const file=useRef<HTMLInputElement>(null),lock=useRef(false);
 const scope=()=>preview?new URLSearchParams({previewOpening:'1'}):new URLSearchParams({warehouseId:wid});
 useEffect(()=>{
  const c=new AbortController(),q=scope();q.set('view','dossier');
  if(desk)q.set('desk','1');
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
 function select(id:string){setCaseTab(0);setPicked(id);setDetail(undefined);setError('');setNotice('');setPrinted([]);setEditing(false)}
 const ready=new Map(list?.opening?.items.map(r=>[r.id,r]));
 const pending=new Map(list?.pending.map(j=>[j.materialId,j]));
 const returned=new Set(list?.returned);
 const readyHere=(m:Item)=>!!m.photos&&!!ready.get(m.id)?.locations.length&&!pending.has(m.id);
 function status(m:Item):keyof typeof states{
  if(pending.has(m.id))return 'waiting';
  if(m.issued)return readyHere(m)?'partial':'issued';
  if(returned.has(m.id))return 'returned';
  if(!list?.opening)return 'inactive';
  if(!m.photos)return m.location?'photo':'missing';
  if(!readyHere(m))return m.location?'check':'place';
  return preview?'preview':list.opening.enabled?'ready':'closed';
 }
 const query=materialNameKey(search);
 const rows=desk?[]:list?.catalog.filter(m=>[true,readyHere(m),!m.photos,!m.location,pending.has(m.id),returned.has(m.id),!!m.issued][filter]&&
  [m.code,m.legacyCode,m.name,m.accountingCode,m.location,...(ready.get(m.id)?.locations||[])].some(v=>materialNameKey(v).includes(query)))||[];
 const job=pending.get(picked),eligible=ready.get(picked);
 // Refresh the selected proposal after review on another computer.
 // Do not interrupt a draft, poll hidden tabs or refetch the full catalog on a timer.
 useEffect(()=>{
  if(preview||editing||busy||!job||typeof document==='undefined')return;
  const controller=new AbortController(),signal=controller.signal;
  let checking=false,last=0;
  async function check(){
   if(signal.aborted||document.hidden||checking||lock.current||Date.now()-last<3000)return;
   checking=true;last=Date.now();
   try{
    const q=scope();q.set('view','review');q.set('jobId',proposal.id);
    const current=await get<{revision:number|null}>(q,signal);
    if(signal.aborted||lock.current||current.revision===proposal.revision)return;
    setNotice('');setRefresh(n=>n+1);
   }catch(e){if(!signal.aborted)setError((e as Error).message)}
   finally{checking=false}
  }
  const proposal=job;
  const timer=window.setInterval(check,20000);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  return ()=>{
   controller.abort();window.clearInterval(timer);
   window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);
  };
 },[wid,job,editing,busy,preview,picked]);
 async function olderLabels(){
  if(!detail?.moreLabels||lock.current)return;
  const q=scope();q.set('view','passport');q.set('materialId',detail.id);q.set('labelOffset',String(detail.labels.length));
  lock.current=true;setBusy(true);setError('');
  try{
   const older=await get<Detail>(q,new AbortController().signal);
   if(older.id!==detail.id||older.revision!==detail.revision)throw Error('شناسنامه تغییر کرد. فهرست را تازه کنید.');
   setDetail(current=>current===detail?{...current,labels:[...current.labels,...older.labels],moreLabels:older.moreLabels}:current);
  }catch(e){setError((e as Error).message)}finally{setBusy(false);lock.current=false}
 }
 const thumb=(id:string)=>{const q=scope();q.set('view','passport');q.set('materialId',picked);q.set('thumb',id);return api+'?'+q};
 async function send(change:Record<string,unknown>,image?:File){
  if(preview||lock.current||!item||!detail||!list)return;
  const action=change.additionalLot?'بررسی لات و ساخت بچ فقط برای لات جدید':change.mode==='approve'?'تأیید پیشنهاد':change.mode==='return'?'برگشت برای اصلاح':change.mode==='opening_labels'?'ساخت بچ آغازین بدون تغییر موجودی':list.keeper?'ذخیره در شناسنامه':'ارسال برای تأیید انباردار';
 const summary=desk&&change.mode==='opening_labels'&&Array.isArray(change.locations)?
  change.locations.map(l=>l.location+(l.manufacturerLot?' · لات '+l.manufacturerLot:'')).join('، '):'';
 if(!window.confirm(action+' · '+item.name+' · '+item.code+' · '+warehouse+(summary?' · '+summary:'')+'؟'))return;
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
   setPrinted(result.batches||[]);setNotice(change.mode==='approve'&&job?.location
    ?'جانمایی در '+warehouse+' تأیید شد. محل ثبت‌شده را در شناسنامه ببینید.'
    :change.mode==='approve'?'تغییرات تأیید شد. محل پیش‌فرض تغییری نکرد.':change.additionalLot?'لیبل لات درخواستی آماده است. برای لات تکراری همان بچ قبلی نمایش داده می‌شود.':action+' انجام شد.');setRefresh(n=>n+1);onSaved?.();
  }catch(e){setError((e as Error).message)}finally{setBusy(false);lock.current=false}
 }
 const labels=[...new Map([...printed,...(detail?.labels||[])].map(b=>[b.id,b])).values()];
 const registered=new Set([detail?.location,...(detail?.occupied||[])].filter(Boolean));
 const issuedHere=new Set(labels.map(b=>b.location).filter((loc):loc is string=>!!loc&&registered.has(loc)));
 if(desk&&!picked)return <><style>{styles}</style>{desk({list,error,reload:()=>setRefresh(n=>n+1),select,pending,ready,returned,readyHere,badge:m=><Badge state={status(m)} remaining={ready.get(m.id)?.locations.length}/>})}</>;
 const canChoose=!job&&!item?.unlocated&&!!detail?.photos.length&&!!eligible?.locations.length&&!!list?.opening?.enabled;
 const step=job?0:printed.length?2:canChoose?1:labels.length?2:0;
 return <fieldset className="wh-dossier" dir="rtl" disabled={busy}>
 <style>{styles}</style>
 <div className="wd-bar"><strong><ClipboardList/> شناسنامهٔ کالا · {warehouse}</strong>
 {picked&&<button className="btn" type="button" onClick={()=>select('')}>بازگشت به فهرست</button>}{!editing&&<button className="btn" type="button" onClick={()=>{setNotice('');setRefresh(n=>n+1)}}>تازه‌سازی</button>}</div>
 {error&&<p className="notice error" role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>تازه‌سازی</button></p>}
 {notice&&<p className="notice" role="status">{notice}</p>}
 {preview&&<small>پیش‌نمایش فقط‌خواندنی</small>}
 {(!list||item&&!detail)&&!error&&<p role="status">در حال دریافت شناسنامه…</p>}
 {list&&!picked&&<>
 <label className="wd-search"><Search/><input placeholder="جست‌وجو در نام، کد یا محل" aria-label="جست‌وجوی کالا" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
 <div className="wd-filters">{filters.map((name,i)=>preview&&(i===4||i===5)?null:<button type="button" key={name} aria-pressed={i===filter} onClick={()=>{setFilter(i);setPage(0)}}>{name} {i===1?list.catalog.filter(readyHere).length:i===4?pending.size:''}</button>)}</div>
 {filter===1&&<p role="status">{!list.opening?'این انبار برای لیبل آغازین فعال نیست.':!preview&&!list.opening.enabled?'صدور لیبل آغازین فعلاً بسته است.':'کالاهای عکس‌دار با حداقل یک محل بدون بچ آغازین'}</p>}
 <small>{rows.length.toLocaleString('fa-IR')} کالا</small>
 {rows.slice(page*20,page*20+20).map(m=><div className="wd-row" key={m.id}>
 <div><strong>{m.name}</strong><small>هم‌نفس <bdi>{m.code}</bdi> · حسابداری <bdi>{m.accountingCode||'ندارد'}</bdi></small></div>
 <span><Camera/>{m.photos?'عکس دارد':'بدون عکس'}</span><span><MapPin/><bdi>{(filter===1?ready.get(m.id)?.locations.join('، '):m.location)||'بدون محل پیش‌فرض'}</bdi></span>
 <div className="wd-status"><Badge state={status(m)}/>
 {returned.has(m.id)&&!!m.issued&&<Badge state="returned"/>}</div>
 <button type="button" className="btn" onClick={()=>select(m.id)}>{filter===1&&(preview||list.opening?.enabled)?'انتخاب برای ساخت و چاپ لیبل':'باز کردن شناسنامه'}</button></div>)}
 {!rows.length&&<p>کالایی با این شرایط پیدا نشد.</p>}
 {rows.length>20&&<div className="wd-bar"><button type="button" disabled={!page} onClick={()=>setPage(page-1)}>قبلی</button><span>{page+1} از {Math.ceil(rows.length/20)}</span><button type="button" disabled={(page+1)*20>=rows.length} onClick={()=>setPage(page+1)}>بعدی</button></div>}
 </>}
 {list&&picked&&!item&&<p>کالا دیگر در این انبار در دسترس نیست.</p>}
 {list&&item&&detail&&<>
 {caseView&&!editing&&<>
 <div className="ck-case-head">
  <div><h3>{item.name}</h3><span>کد هم‌نفس <bdi>{item.code}</bdi> · کد حسابداری <bdi>{item.accountingCode||'ندارد'}</bdi> · واحد {item.unit}</span></div>
  <div className="ck-case-tabs" role="group" aria-label="پرونده جامع کالا">
   {['شناسنامه','موجودی','گردش'].map((name,i)=><button type="button" className={'btn'+(caseTab===i?' primary':'')} key={name} aria-pressed={caseTab===i} onClick={()=>setCaseTab(i)}>{name}</button>)}
  </div>
 </div>
 {caseView(item,caseTab,()=>setRefresh(n=>n+1),setCaseTab)}
 </>}
 {(!caseView||caseTab===0)&&<>
 {desk&&!editing&&<div className="ck-steps" aria-label="مراحل جانمایی و لیبل">
  {['بررسی جانمایی','انتخاب محل و ساخت بچ','چاپ لیبل'].map((name,i)=><button key={name} type="button" aria-current={i===step?'step':undefined}
    disabled={i===1?!canChoose:i===2&&!labels.length} onClick={e=>{
     const target=i===0?(job?'.ck-review':'.wd-grid'):i===1?'.helper-opening-form':'.wd-bar a';
     e.currentTarget.closest('fieldset')?.querySelector(target)?.scrollIntoView({block:'center'});
    }}>{(i+1).toLocaleString('fa-IR')} · {name}</button>)}
 </div>}
 <div className="wd-card">
 <div className="wd-bar"><h3>{caseView&&!editing?'جانمایی و عکس':item.name}</h3>
 {!preview&&!editing&&!job&&<button type="button" className="btn" onClick={()=>{setLocation(detail.location);setEditing(true)}}>ویرایش، عکس و جانمایی</button>}</div>
 {(!caseView||editing)&&<p>کد هم‌نفس <bdi>{item.code}</bdi> · کد حسابداری <bdi>{item.accountingCode||'ندارد'}</bdi> · واحد {item.unit}</p>}
 <div className="wd-status"><Badge state={status(item)} remaining={desk?eligible?.locations.length:undefined}/>
 {!!labels.length&&(job||!!eligible?.locations.length)&&<Badge state="issued"/>}
 {returned.has(item.id)&&<span>آخرین پیشنهاد برای اصلاح برگشت خورد. دلیل در سوابق کار است.</span>}</div>
 <div className="wd-grid">
 <div><h4><Camera/> عکس شناسنامه</h4>
 {detail.photos.length?detail.photos.map(p=>caseView?<DeskPhoto key={p.id} wid={wid} mid={item.id} photo={p.id} name={item.name} proposal={false}/>:<img key={p.id} loading="lazy" src={thumb(p.id)} alt={item.name}/>):'هنوز عکسی ثبت نشده'}</div>
 <div><h4><MapPin/> محل پیش‌فرض شناسنامه</h4>{desk&&warehouseAddress(detail.location)} <bdi>{detail.location||'تعیین نشده'}</bdi><p>{detail.note}</p>
 {detail.location&&!preview&&<div className="wd-log">
 <small>ثبت‌کننده · {detail.placement?.submittedBy||'نامشخص'}</small>
 {detail.placement?.savedAt?<small>ثبت مستقیم · {localTime(detail.placement.savedAt)}</small>:<>
 <small>تأییدکننده · {detail.placement?.approvedBy||'نامشخص'}</small>
 <small>زمان تأیید · {localTime(detail.placement?.approvedAt)}</small></>}
 </div>}
 <h4><Package/> محل موجودی فیزیکی</h4>
 {detail.occupied?.length?detail.occupied.map(bin=><span key={bin}>{desk&&warehouseAddress(bin)} <bdi className="wd-bin">{bin}</bdi></span>):<small>موجودی دارای نشانی در این انبار گزارش نشده است.</small>}
 <h4>توضیحات کالا در این انبار</h4><p>{detail.description||'—'}</p></div></div>
 </div>
 {editing&&!preview&&!job&&<form className="wd-card" noValidate={!location} onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),photo=file.current?.files?.[0];
  const description=String(f.get('description')||'').trim(),note=String(f.get('note')||'').trim();
  const change:Record<string,unknown>={mode:'dossier',materialId:item.id,revision:detail.revision};
  if(location!==detail.location||note!==detail.note){
   if(!location||!validWarehouseLocation(location,list.locations)){setError('یک محل معتبر انتخاب کنید.');return}
   Object.assign(change,{location,note});
  }
  if(description!==detail.description)change.description=description;
  if(!photo&&!('location' in change)&&!('description' in change)){setError('تغییری وارد نشده است.');return}
  void send(change,photo);
 }}>
 <label>توضیحات انبار<textarea name="description" maxLength={500} defaultValue={detail.description}/></label>
 <h4>جانمایی در {warehouse}</h4>
 <StorageAddressField warehouseId={wid} mapOnly={!list.keeper} options={list.locations} value={location} onChange={setLocation}/>
 <label>راهنمای محل پیش‌فرض (اختیاری)<textarea name="note" maxLength={500} defaultValue={detail.note}/></label>
 <label>افزودن عکس با دوربین یا فایل<input type="file" accept="image/*" ref={file}/></label>
 <small>عکس‌های قبلی حفظ می‌شوند. تغییر محل پیش‌فرض موجودی را جابه‌جا نمی‌کند.</small>
 <div className="wd-filters"><button type="submit" className="btn primary">{list.keeper?'ذخیره در شناسنامه':'ارسال برای تأیید مسئول انبار'}</button>
 <button type="button" onClick={()=>{setEditing(false);setError('')}}>انصراف</button></div>
 </form>}
 {job&&<div className={desk?'wd-card ck-review':'wd-card'}><h4>پیشنهاد در انتظار تأیید مسئول انبار</h4>
 {job.byName&&<small>ثبت‌کنندهٔ پیشنهاد · {job.byName}</small>}
 {!job.location&&<p>این پیشنهاد تغییری در محل پیش‌فرض نمی‌دهد.</p>}
 {job.description!==undefined&&<p>توضیحات پیشنهادی · {job.description||'حذف توضیحات'}</p>}
 {job.location&&<p>محل پیشنهادی · {desk&&warehouseAddress(job.location)} <bdi>{job.location}</bdi> {job.note}</p>}
 {job.photoId&&<img alt="عکس پیشنهادی" src={thumb(job.photoId)}/>}
 {job.materialRevision!==detail.revision&&<p role="alert">شناسنامه تغییر کرده است. پیشنهاد باید برای اصلاح برگردد.</p>}
 {job.canReview&&!preview&&<div className="wd-filters">
 <button className="btn primary" type="button" disabled={job.materialRevision!==detail.revision} onClick={()=>send({mode:'approve',jobId:job.id,revision:job.revision})}>{desk&&job.location?'تأیید جانمایی و ثبت تغییرات':'تأیید و ثبت تغییرات'}</button>
 <button className="btn" type="button" onClick={()=>{const feedback=window.prompt('علت برگشت برای اصلاح');if(feedback?.trim())void send({mode:'return',feedback,jobId:job.id,revision:job.revision})}}>برگشت برای اصلاح</button>
 </div>}</div>}
 {!editing&&<div className="wd-card">
 <h4><Printer/> بچ آغازین و چاپ لیبل</h4>
 {!preview&&list.opening&&!list.opening.enabled&&<p role="status">صدور لیبل آغازین در حال حاضر بسته است.</p>}
 {!!labels.length&&<small>محل کنار کد بچ مربوط به زمان صدور لیبل است.</small>}
 {labels.map(b=><div key={b.id} className="wd-bar">{desk&&warehouseAddress(b.location)} <bdi>{b.code} · {b.location||'محل ثبت نشده'}{b.manufacturerLot&&' · لات '+b.manufacturerLot}</bdi>
 {!preview&&<a target="_blank" rel="noopener noreferrer" className="btn primary" href={'/api/batch-labels?id='+encodeURIComponent(b.id)}>{printed.some(v=>v.id===b.id)?'چاپ لیبل بچ':'چاپ مجدد لیبل'}</a>}</div>)}
 {detail.moreLabels&&<button type="button" className="btn" onClick={olderLabels}>لیبل‌های قدیمی‌تر</button>}
 {item.unlocated?<p role="status">لیبل قدیمی بدون نشانی دارد. فقط چاپ مجدد در دسترس است.</p>:
 job?<p>در انتظار بررسی تغییرات شناسنامه</p>:
 !list.opening?<p>این انبار برای لیبل آغازین فعال نیست.</p>:
 !detail.photos.length?<div role="status">
 {detail.location?<p>محل <bdi>{detail.location}</bdi> ثبت شده است.</p>:!detail.occupied?.length&&<p>برای این کالا در این انبار محلی ثبت نشده است.</p>}
 <p>عکس فعال کالا برای ساخت بچ لازم است. از «ویرایش، عکس و جانمایی» عکس اضافه کنید.</p></div>:
 !eligible?.locations.length?labels.length?null:<p role="status">{detail.location||detail.occupied?.length
 ?'محل ثبت شده است، اما کالا در صف صدور نیست. شناسنامه را تازه کنید.'
 :'برای ساخت بچ، محل این کالا را در همین انبار ثبت کنید.'}</p>:
 <OpeningLocationForm chosen={{...item,locations:eligible.locations}} enabled={!preview&&list.opening.enabled}
  issue={locations=>send({mode:'opening_labels',materialId:item.id,locations})} back={()=>select('')}/>}
 {!preview&&!job&&!item.unlocated&&!!detail.photos.length&&list.opening?.enabled&&Array.from(issuedHere).map(bin=>
  <details key={bin}><summary>لات دیگر در محل <bdi>{bin}</bdi></summary>
   <form className="helper-opening-form" onSubmit={e=>{
    e.preventDefault();
    const manufacturerLot=String(new FormData(e.currentTarget).get('manufacturerLot')||'').trim();
    if(manufacturerLot)void send({mode:'opening_labels',materialId:item.id,additionalLot:true,locations:[{location:bin,manufacturerLot}]});
   }}>
    <label>لات سازنده<input required name="manufacturerLot" maxLength={200} pattern=".*\S.*"/></label>
    <button className="btn primary" type="submit">آماده‌سازی لیبل این لات</button>
   </form>
  </details>)}
 </div>}
 </>}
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
.wh-dossier button:not(.warehouse-floor-slot),.wh-dossier a{width:auto;border:1px solid #bed8d5;border-radius:12px;padding:10px 15px;background:#fff;color:#155947;cursor:pointer}
.wh-dossier .wd-filters [aria-pressed=true],.wh-dossier .btn.primary{background:#09695a;color:#fff}
.wh-dossier :disabled{opacity:.6;cursor:default}
.wh-dossier input,.wh-dossier select,.wh-dossier textarea{width:100%;padding:10px;border:1px solid #ccdae4;border-radius:10px;box-sizing:border-box}
.wh-dossier .wd-status{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.wh-dossier .wd-badge,.wh-dossier .wd-bin{display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:10px;background:#eff4f8;color:#374b5e;font-size:13px;line-height:1.9}
.wh-dossier .wd-badge svg{color:inherit;flex-shrink:0;margin:0;width:16px}
.wh-dossier .wd-green{background:#e1f6ec;color:#096348}
.wh-dossier .wd-amber{background:#fff4da;color:#805000}
.wh-dossier .wd-red{background:#ffeded;color:#9b3333}
.wh-dossier .wd-blue{background:#e9f2ff;color:#174e97}
.wh-dossier .wd-purple{background:#f3ebff;color:#674098}
.wh-dossier .helper-opening-form input[type=checkbox]{margin-inline-end:8px}
.wh-dossier .wd-log{padding:6px 0 12px}
.wh-dossier .wd-bin{margin:4px;direction:ltr}
.wh-dossier .wd-card,.wh-dossier .wd-grid>div,.wh-dossier .wd-row>*{min-width:0;overflow-wrap:anywhere}
@media(max-width:850px){.wh-dossier .wd-row{grid-template-columns:1fr 1fr}.wh-dossier .wd-row>div,.wh-dossier .wd-row>button{grid-column:1/-1}.wh-dossier .wd-grid{grid-template-columns:1fr}.wh-dossier .wd-card{padding:10px}}
`;
