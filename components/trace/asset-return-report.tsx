'use client';
import {useEffect,useState} from 'react';
import {formatDateTime} from '@/lib/persian-date';
import {AssetDeclarationsPanel} from './asset-declarations-panel';
import {AssetListName} from './asset-list-name';

const states={
 returned:'در انتظار اصلاح شخص',
 draft:'پیش‌نویس نزد شخص',
 submitted:'ارسال مجدد برای بررسی',
 approved:'تأیید شده'
};
type Entry={id:string;person:string;items:string[];assetItems?:{name:string;photoUrl?:string}[];noAssets:boolean;state:keyof typeof states;returnedAt:string;reason:string;returnCount:number};

export function AssetReturnReport({accountId,onBack}:{accountId:string;onBack:()=>void}){
 const [records,setRecords]=useState<Entry[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [status,setStatus]=useState(''),[query,setQuery]=useState(''),[selected,setSelected]=useState(''),[revision,refresh]=useState(0);
 const [page,setPage]=useState(1),[hasMore,setHasMore]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   setLoading(true);
   setError('');
   try{
    const response=await fetch('/api/assets/declarations?'+new URLSearchParams({report:'myReturns',q:query.trim(),status,page:String(page)}),{cache:'no-store',signal:controller.signal,headers:{'x-asset-account':accountId}});
    const data=await response.json() as {records:Entry[];hasMore:boolean;error?:string};
    if(!response.ok)throw Error(data.error||'دریافت گزارش انجام نشد.');
    if(!controller.signal.aborted){setRecords(data.records);setHasMore(data.hasMore);}
   }catch(e){if(!controller.signal.aborted)setError((e as Error).message)}
   finally{if(!controller.signal.aborted)setLoading(false)}
  }
  void load();
  return ()=>controller.abort();
 },[accountId,revision,query,status,page]);
 if(selected)return <AssetDeclarationsPanel review initialId={selected} onBack={()=>{setSelected('');refresh(v=>v+1)}}/>;
 const visible=records.filter(row=>(!status||row.state===status)&&[row.person,...row.items].some(value=>value.includes(query.trim())));
 return <section className="panel" dir="rtl">
  <button className="btn" onClick={onBack}>بازگشت به اموال</button>
  <h2>پیگیری درخواست‌های برگشتی من</h2>
  <div className="tools">
   <label>نام شخص یا مال<input value={query} maxLength={150} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label>
   <label>وضعیت درخواست<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">همه وضعیت‌ها</option>{Object.entries(states).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
   <button className="btn" disabled={loading} onClick={()=>refresh(v=>v+1)}>تازه‌سازی</button>
  </div>
  {error?<p role="alert">{error}</p>:loading?<p role="status">در حال دریافت گزارش…</p>:<>
   <p role="status">{visible.length?visible.length.toLocaleString('fa-IR')+' درخواست در این صفحه':query||status?'درخواستی با این مشخصات پیدا نشد.':'درخواست برگشتی برای پیگیری ندارید.'}</p>
   {visible.map(row=><article className="flow-card" key={row.id}>
    <h3>{row.person} · {states[row.state]}</h3>
    {row.noAssets?<p>اعلام نداشتن مال</p>:row.assetItems?<ul className="asset-list-choices">{row.assetItems.map((item,index)=><li key={index}><AssetListName name={item.name} photoUrl={item.photoUrl}/></li>)}</ul>:<p>{row.items.join('، ')}</p>}
    <p>آخرین برگشت شما در {formatDateTime(row.returnedAt)} · {row.returnCount.toLocaleString('fa-IR')} بار برگشت</p>
    <p>دلیل برگشت: {row.reason}</p>
    <button className="btn" onClick={()=>setSelected(row.id)}>باز کردن درخواست</button>
   </article>)}
   {(page>1||hasMore)&&<div className="tools"><button className="btn" disabled={page===1} onClick={()=>setPage(page-1)}>قبلی</button><span>صفحه {page.toLocaleString('fa-IR')}</span><button className="btn" disabled={!hasMore} onClick={()=>setPage(page+1)}>بعدی</button></div>}
  </>}
 </section>;
}
