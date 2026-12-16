'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,Package,ArrowRight,Plus,Check,RefreshCw} from 'lucide-react';
import {conditions,labels,ownerOf,pledge,type CaseRow,type Seat} from '@/lib/service-custody-contract';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import './service-custody.css';

const url='/api/assets/service-custody';
type Props={seat:Seat;agency?:string;onBack:()=>void};
type Result={account:string;agency:string;agencyName:string;canSign:boolean;rows:CaseRow[];more:boolean};
const names={representative:'اموال امانی من',coordinator:'اموال امانی نمایندگی',custodian:'اموال امانی نمایندگان خدمات خانگی'};
export function ServiceCustody({seat,agency='',onBack}:Props){
 const [page,setPage]=useState(0),[result,setResult]=useState<Result>(),[selected,select]=useState<CaseRow|null>(),[error,fail]=useState(''),[notice,announce]=useState(''),[busy,lock]=useState(false);
 const seq=useRef(0);
 async function load(n:number){
  const key=++seq.current;lock(true);fail('');setResult(undefined);
  try{
   const r=await fetch(url+'?'+new URLSearchParams({seat,agency,page:String(n)}),{cache:'no-store'});
   const j=await r.json() as any;if(!r.ok)throw Error(j.error);
   if(key===seq.current){setResult(j);setPage(n)}
  }catch(e){if(key===seq.current)fail((e as Error).message)}
  finally{if(key===seq.current)lock(false)}
 }
 useEffect(()=>{select(undefined);announce('');void load(0);return()=>{seq.current++}},[seat,agency]);
 if(selected!==undefined&&result)return <CustodyForm seat={seat} result={result} row={selected} onBack={()=>select(undefined)}
  saved={s=>{select(undefined);announce(s);void load(0)}}/>;
 const canAdd=seat==='representative'||seat==='coordinator'&&agency;
 return <section className="sc-office" dir="rtl">
  <header><div><h2>{names[seat]}</h2><small>{result?.agencyName||'خدمات پس از فروش خانگی'}</small></div>
   <button type="button" onClick={onBack}><ArrowRight size={17}/>بازگشت</button></header>
  <div className="sc-actions">{canAdd&&result&&<button className="sc-primary" onClick={()=>select(null)}><Plus size={18}/>{seat==='representative'?'اعلام مال نزد من':'ثبت مال برای نماینده'}</button>}
   <button disabled={busy} onClick={()=>load(page)}><RefreshCw size={16}/>تازه‌سازی</button></div>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{busy&&<p>در حال دریافت…</p>}
  {result&&[true,false].map(active=>{
   const list=result.rows.filter(r=>(ownerOf(r.data.state)===seat)===active);
   return <article key={String(active)}><h3>{active?'نیازمند اقدام من':'پیگیری و سوابق'}</h3>
    {!list.length&&<small>در این صفحه موردی نیست.</small>}
    {list.map(r=><div className="sc-row" key={r.id}><Package size={23}/><div className="sc-grow"><strong>{r.data.name}</strong>
     <small>{r.data.agencyName} · {r.data.origin==='representative'?'اعلام نماینده':'ثبت مسئول'} · <bdi>{r.data.serial||r.data.code||'سایر اموال'}</bdi></small></div>
     <span>{labels[r.data.state]}</span><button className={active?'sc-primary':''} onClick={()=>select(r)}>{active?(seat==='representative'?'عکس و تأیید':'بررسی'):r.data.code?'مشاهده رسید':'جزئیات'}</button></div>)}
   </article>})}
  {(page>0||result?.more)&&<div className="sc-actions"><button disabled={busy||!page} onClick={()=>load(page-1)}>قبلی</button><button disabled={busy||!result?.more} onClick={()=>load(page+1)}>بعدی</button></div>}
 </section>
}

function CustodyForm({seat,result,row,onBack,saved}:{seat:Seat;result:Result;row:CaseRow|null;onBack:()=>void;saved:(s:string)=>void}){
 const d=row?.data,active=!d||ownerOf(d.state)===seat,rep=active&&seat==='representative',edit=!d||d.state==='correction'||rep&&d.origin===seat;
 const [v,set]=useState({name:d?.name||'',device:d?.device??true,opening:d?.opening??true,day:d?.day?formatDate(d.day):'',location:d?.location||'',condition:d?.condition||'good',serial:d?.serial||'',hours:String(d?.hours??'')});
 const [accepted,agree]=useState(false),[issue,setIssue]=useState(false),[reason,note]=useState(''),[error,fail]=useState(''),[busy,lock]=useState(false);
 const [file,attach]=useState<File>(),[preview,show]=useState(''),op=useRef(''),flight=useRef(false);
 useEffect(()=>{if(!file){show('');return}const link=URL.createObjectURL(file);show(link);return()=>URL.revokeObjectURL(link)},[file]);
 const photo=preview||(d?.photoId?url+'?'+new URLSearchParams({seat,agency:d.agency,photo:row!.id,v:String(row!.revision)}):'');
 const change=(x:Partial<typeof v>)=>{agree(false);set({...v,...x});fail('')};
 const field=(k:'name'|'day'|'serial'|'location'|'hours',title:string,required=true)=><label>{title}<input value={v[k]} required={required} maxLength={k==='day'?10:160} inputMode={k==='hours'?'decimal':'text'} placeholder={k==='day'?'۱۴۰۳/۰۶/۱۱':undefined} onChange={e=>change({[k]:e.target.value})}/></label>;
 async function submit(e:React.FormEvent){
  e.preventDefault();if(flight.current)return;
  if(!issue&&rep&&!file&&!d?.photoId){fail('عکس فعلی مال را اضافه کنید.');return}
  flight.current=true;lock(true);fail('');
  try{
   if(!op.current)op.current=crypto.randomUUID();
   const form=new FormData();
   form.set('meta',JSON.stringify({...v,seat,account:result.account,agency:result.agency,record:row?.id,revision:row?.revision,id:op.current,action:issue?'return':'submit',reason,accepted,version:pledge.version}));
   if(rep&&file&&!issue)form.set('photo',file);
   const r=await dailyFormFetch(url,{method:'POST',body:form}),j=await r.json() as any;
   if(!r.ok)throw Error(j.error||'ثبت انجام نشد.');
   saved(j.code?'رسید ثبت شد · '+j.code:'ثبت شد · '+labels[j.state as keyof typeof labels]);
  }catch(err){fail((err as Error).message)}finally{flight.current=false;lock(false)}
 }
 const terms=d?.signed||pledge;
 return <section dir="rtl" className="sc-office"><header><div><h2>{d?.name||'ثبت مال امانی'}</h2><small>{d?.agencyName||result.agencyName} · {d?labels[d.state]:names[seat]}</small></div>
  <button type="button" disabled={busy} onClick={onBack}><ArrowRight size={17}/>فهرست اموال</button></header>
  <form onSubmit={submit}><fieldset disabled={busy}>
   {d?.reason&&<p role="status">علت برگشت · {d.reason}</p>}
   {issue?<label>علت مغایرت یا درخواست اصلاح<textarea required maxLength={500} value={reason} onChange={e=>note(e.target.value)}/></label>:<>
    {edit&&active?<div className="sc-grid">
     <label>نوع مال<select value={Number(v.device)} onChange={e=>change({device:e.target.value==='1',hours:'',serial:''})}><option value="1">دستگاه امانی</option><option value="0">سایر اموال</option></select></label>
     {field('name','نام و مدل مال')}
     <label>وضعیت تحویل<select value={Number(v.opening)} onChange={e=>change({opening:e.target.value==='1'})}><option value="1">از قبل نزد نماینده</option><option value="0">تحویل جدید</option></select></label>
     {field('day','تاریخ واقعی تحویل (شمسی، اختیاری)',false)}
    </div>:<div>{v.device?'دستگاه امانی':'سایر اموال'} · {v.opening?'از قبل نزد نماینده':'تحویل جدید'} · {v.day||'تاریخ تحویل نامشخص'}</div>}
    {active&&(edit||rep)?<div className="sc-grid">
     {field('location','محل استقرار')}
     <label>وضعیت مال<select value={v.condition} onChange={e=>change({condition:e.target.value as typeof v.condition})}>{Object.entries(conditions).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
     {v.device&&<>{rep&&d?.origin==='coordinator'&&d.serial?<label>سریال ثبت‌شده · در صورت اختلاف اعلام مغایرت کنید<input readOnly value={v.serial}/></label>:field('serial',rep?'سریال روی دستگاه':'سریال در صورت اطلاع',rep)}
      {rep&&field('hours','ساعت کارکرد فعلی')}</>}
    </div>:<div>{v.location} · {conditions[v.condition]}{v.device&&<div>سریال <bdi>{v.serial||'—'}</bdi> · کارکرد {v.hours?Number(v.hours).toLocaleString('fa-IR')+' ساعت':'ثبت نشده'}</div>}</div>}
    {active&&edit&&!rep&&<p role="status">نماینده عکس فعلی مال{v.device?'، سریال و ساعت کارکرد دستگاه':''} را تکمیل می‌کند.</p>}
    {(rep||photo)&&<div className="sc-photo">{photo&&<a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="عکس مال نزد نماینده"/></a>}
     {rep&&<div className="sc-grow"><strong>عکس فعلی مال · الزامی</strong><div className="sc-actions">{[true,false].map(camera=><label key={String(camera)} className="sc-pick"><Camera size={16}/>{camera?'دوربین':'انتخاب فایل'}<input type="file" capture={camera?'environment':undefined} accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f){agree(false);attach(f);fail('')}}}/></label>)}</div><small>JPEG، PNG یا WebP تا ۱۰ مگابایت</small></div>}
    </div>}
    {(rep||d?.signed)&&<div className="sc-terms"><h3>تعهدنامه امانت {terms.sample&&'· متن نمونه'}</h3>
     <strong>{v.name} · {d?.agencyName||result.agencyName} {v.serial&&<bdi> · {v.serial}</bdi>}</strong>
     <p>{terms.text}</p>
     {rep?result.canSign?<label className="sc-agree"><input type="checkbox" required checked={accepted} onChange={e=>agree(e.target.checked)}/>مشخصات و تعهدنامه این مال را می‌پذیرم.</label>:<p role="status">پذیرش تا ابلاغ متن نهایی غیرفعال است.</p>:<small>پذیرش نماینده · {formatDateTime(d?.signed?.at)} · {terms.version}</small>}
    </div>}
    {d?.code&&<p role="status">رسید تحویل · کد اموال <bdi>{d.code}</bdi> · تأیید اموال‌دار {formatDateTime(d.approvedAt)}</p>}
   </>}
   {error&&<p role="alert">{error}</p>}
   {active&&<div className="sc-actions"><button className="sc-primary" type="submit" disabled={!issue&&rep&&!result.canSign}><Check size={17}/>{busy?'در حال ثبت…':issue?rep?'ارسال به مسئول نمایندگی‌ها':'بازگشت به نماینده':rep?d?.origin==='coordinator'?'پذیرش و ارسال به اموال‌دار':'پذیرش و ارسال به مسئول':edit?'ارسال برای نماینده':seat==='custodian'?'تأیید نهایی و صدور رسید':'تأیید و ارجاع به اموال‌دار'}</button>
    {d&&d.state!=='correction'&&<button type="button" onClick={()=>{fail('');setIssue(!issue)}}>{issue?'انصراف':rep?'اعلام مغایرت':'برگشت برای اصلاح'}</button>}</div>}
  </fieldset></form>
 </section>
}
