'use client';
import {useEffect,useState} from 'react';
import {ContactRound} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {identityFields,identityStates} from '@/lib/representative-identity-contract';
import {searchBuyers,type BuyerChoice} from '@/lib/buyer-search';
import {partnerKinds} from '@/lib/sales-network-contract';
import {SalesRepresentativeEnrollment} from './sales-representative-enrollment';
import './home-sales.css';

type Summary={id:string;state:string;canEdit:boolean;sales:Record<string,string>;approved:Record<string,string>|null};

function Details({agentId}:{agentId:string}){
 const [edit,setEdit]=useState(false),[saved,setSaved]=useState('');
 const [data,setData]=useState<Summary>(),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setError('');
  const params=new URLSearchParams({kind:'sales',view:'sales-card',agentId});
  fetch('/api/representative-identity?'+params,{cache:'no-store',signal:controller.signal}).then(async res=>{
   const value=await res.json() as Summary&{error?:string};
   if(!res.ok||value.id!==agentId||!value.sales)throw Error(value.error||'دریافت اطلاعات هویتی انجام نشد.');
   if(!controller.signal.aborted)setData(value);
  }).catch(e=>{if(!controller.signal.aborted)setError(e.message||'دریافت اطلاعات هویتی انجام نشد.')});
  return ()=>controller.abort();
 },[agentId,attempt]);
 if(error)return <div role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>retry(attempt+1)}>تلاش دوباره</button></div>;
 if(!data)return <p role="status">در حال دریافت اطلاعات هویتی…</p>;
 const {sales:d,approved}=data;
 if(edit)return <>
  <div><button className="btn" type="button" onClick={()=>setEdit(false)}>بازگشت به اطلاعات ثبت‌شده</button></div>
  <SalesRepresentativeEnrollment inlineEdit agentId={agentId} onSaved={async mode=>{
   setSaved(mode==='rep_enrollment_save'?'پیش‌نویس ذخیره شد.':'تغییرات برای تأیید مدیر فروش ارسال شد.');
   setEdit(false);
  }}/>
 </>;
 const company=d.partyType==='company';
 const fields=(rows:string[][])=><dl className="hs-identity-fields">{rows.map(([label,value])=>
  <div key={label}><dt>{label}</dt><dd><bdi>{value||'ثبت نشده'}</bdi></dd></div>)}</dl>;
 return <>
  <div className="tools"><strong>{d.name}</strong><span className="badge">{partnerKinds[d.kind]}</span>
   {data.canEdit&&<button type="button" className="btn primary" onClick={()=>setEdit(true)}>ویرایش اطلاعات خریدار</button>}
  </div>
  {saved&&<p role="status">{saved}</p>}
  {fields([['نوع شخص',company?'حقوقی':d.partyType==='person'?'حقیقی':''],
   [company?'شناسه ملی شرکت':d.partyType==='person'?'کد ملی صاحب نمایندگی':'شناسه صاحب پرونده',d.partyNumber],
   ['نام مسئول',d.contact],['کد ملی مسئول',d.nationalId],['موبایل مسئول',d.mobile],['تلفن ثابت',d.phone],
   ['استان',d.province],['شهر',d.city],['نشانی',d.address],['کد پستی',d.postalCode],['ایمیل',d.email],
   ['نام تجاری',d.tradeName],['سمت مسئول',d.contactRole],['تلفن جایگزین',d.alternatePhone],...(company?[['شماره ثبت شرکت',d.registrationNo]]:[])])}
  <div>وضعیت شناسنامه · {identityStates[data.state]||'نامشخص'}</div>
  {approved&&<details><summary>آخرین اطلاعات تأییدشدهٔ شناسنامه</summary>
   {fields(identityFields.filter(([k])=>approved.personType==='legal'?k!=='nationalId':k!=='companyId'&&k!=='registrationNo')
    .map(([k,label])=>[label,k==='personType'?(approved.personType==='legal'?'حقوقی':'حقیقی'):approved[k]]))}
  </details>}
 </>;
}

export function SalesIdentityCard({agentId,partners=[]}:{agentId?:string;partners?:BuyerChoice[]}){
 const [open,toggle]=useState(false),[selected,select]=useState(''),[query,search]=useState(''),[limit,more]=useState(10);
 const results=searchBuyers(partners,query);
 const current=agentId||selected;
 return <>
  <button type="button" className="btn hs-identity-button" onClick={()=>{select('');search('');more(10);toggle(true)}}><ContactRound size={20}/>اطلاعات هویتی</button>
  <Dialog open={open} onOpenChange={toggle}>
   <DialogContent dir="rtl" className="hs-identity-dialog max-h-[90dvh] overflow-y-auto sm:max-w-2xl" aria-describedby={undefined}>
    <DialogHeader><DialogTitle>اطلاعات هویتی</DialogTitle></DialogHeader>
    {open&&(current?<>{!agentId&&<div><button type="button" className="btn" onClick={()=>select('')}>انتخاب پرونده دیگر</button></div>}
     <Details key={current} agentId={current}/></>:<>
     <label className="field">انتخاب خریدار<input type="search" value={query} onChange={e=>{search(e.target.value);more(10)}} placeholder="نام، مسئول، شهر یا استان"/></label>
     {!results.length&&<p role="status">در نتایج جست‌وجوی شما پرونده‌ای پیدا نشد.</p>}
     {results.slice(0,limit).map(a=><button type="button" key={a.id} className="btn" onClick={()=>select(a.id)}>{a.name} · {a.detail}</button>)}
     {results.length>limit&&<button type="button" className="btn" onClick={()=>more(limit+10)}>نمایش بیشتر</button>}
    </>)}
   </DialogContent>
  </Dialog>
 </>;
}
