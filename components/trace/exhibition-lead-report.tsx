'use client';

import {Fragment,useEffect,useId,useState} from 'react';
import {Search} from 'lucide-react';
import {buyerSearchText} from '@/lib/buyer-search';
import type {BoothLeadReport,BoothLeadStatus} from '@/lib/exhibition-report';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {eventApi} from './event-controls';
import {ExhibitionVisits,type Visit} from './exhibition-visits';
import {exhibitionCountryName} from './exhibition-phone-input';
import {useWorkspaceBack} from './program-workspace';

const statuses:Record<BoothLeadStatus,string>={
 draft:'نیاز به تکمیل',saved:'ثبت‌شده',assigned:'ارجاع‌شده',follow:'در حال پیگیری',
 ordered:'تبدیل به سفارش',invoiced:'فاکتورشده',closed:'مختومه',
};
const numbers=new Intl.NumberFormat('fa-IR');
const pageSize=20;
const includes=(haystack:string,query:string)=>buyerSearchText(query).split(' ').every(word=>haystack.includes(word));

function ExhibitionLeadDetails({eventId,visitId,account,registrar,assignees}:{
 eventId:string;visitId:string;account:string;registrar:string;assignees:Map<string,string>;
}){
 const [visit,setVisit]=useState<Visit>(),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const query=new URLSearchParams({event:eventId,visit:visitId});
  eventApi<{visits:Visit[]}>('?'+query,undefined,controller.signal,account)
   .then(({visits})=>{
    if(controller.signal.aborted)return;
    const selected=visits.find(row=>row.id===visitId);
    if(selected)setVisit(selected);
    else setError('پروندهٔ بازدید در دسترس نیست.');
   })
   .catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[eventId,visitId,account,retry]);
 if(error)return <p className="notice error" role="alert">{error}{' '}
  <button className="btn" type="button" onClick={()=>{setError('');setRetry(n=>n+1)}}>تلاش دوباره</button>
 </p>;
 if(!visit)return <p role="status">در حال دریافت جزئیات بازدید…</p>;
 const {data,progress}=visit;
 const due=progress?.due||data.due;
 const groups=[
  {title:'مشخصات بازدیدکننده',fields:[
   ['نام و نام خانوادگی',data.person],['شمارهٔ همراه',data.phone&&<bdi dir="ltr">{data.phone}</bdi>],
   ['کشور شمارهٔ همراه',data.phoneCountry&&exhibitionCountryName(data.phoneCountry)],['شهر',data.city],
   ['نام شرکت یا مجموعه',data.company],['سمت',data.position],['حوزهٔ کاری',data.specialty],['نقش در خرید',data.roles],
  ]},
  {title:'ثبت بازدید و پیگیری',fields:[
   ['ثبت‌کننده',registrar||data.creatorName],['زمان ثبت',formatDateTime(visit.created||visit.updated)],
   ['وضعیت ثبت',data.draft?'نیاز به تکمیل':'ثبت‌شده'],['پرزنت',data.presented?'انجام شد':'ثبت نشده'],
   ['محصول یا موضوع گفت‌وگو',data.subject],['یادداشت بازدید',data.note],
   ['کارشناس پیگیری',progress?.owner||assignees.get(data.assignee)],['اقدام بعدی',progress?.next||data.action],
   ['موعد پیگیری',due&&formatDate(due)],['مرحلهٔ فروش',progress?.stage],['سفارش',progress?.order],
   ['وضعیت فاکتور',progress?.invoice?'فاکتورشده':undefined],['آخرین پیگیری',progress?.last],
  ]},
 ];
 return <div className="exhibition-lead-detail-panel">
  {groups.map(group=><section key={group.title}>
   <h4>{group.title}</h4>
   <dl className="exhibition-lead-details">{group.fields.map(([label,value])=><div key={String(label)}>
    <dt className="subtle">{label}</dt><dd>{value||'—'}</dd>
   </div>)}</dl>
  </section>)}
  {!!progress?.history?.length&&<details>
   <summary>سابقهٔ ارجاع و پیگیری</summary>
   <ul>{progress.history.map((entry,index)=><li key={entry.at+':'+index}>
    <span className="subtle">{formatDateTime(entry.at)} · {entry.name}</span>
    {entry.notes&&<p>{entry.notes}</p>}
   </li>)}</ul>
  </details>}
 </div>;
}

export function ExhibitionLeadReport({event,events,account,onEvent,onBack,embedded=false}:{
 event:{id:string;name:string};events?:{id:string;name:string}[];account:string;
 onEvent?:(id:string)=>void;onBack?:()=>void;embedded?:boolean;
}){
 const heading=useId();
 const [data,setData]=useState<BoothLeadReport>(),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const [person,setPerson]=useState(''),[staffSearch,setStaffSearch]=useState(''),[status,setStatus]=useState('');
 const [staffId,setStaffId]=useState<string|null>(null),[expanded,setExpanded]=useState<string>(),[page,setPage]=useState(1);
 const [operation,setOperation]=useState<{visitId?:string}>();
 const operationBack=useWorkspaceBack(()=>setOperation(undefined),!!operation,100);
 useEffect(()=>{
  const controller=new AbortController();
  eventApi<BoothLeadReport>('?' + new URLSearchParams({event:event.id,leadReport:'1'}),undefined,controller.signal,account)
   .then(value=>{if(!controller.signal.aborted)setData(value)})
   .catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[event.id,account,refresh]);
 const roster=data?.staff||[];
 const names=new Map(roster.map(member=>[member.id,member.name]));
 const visibleStaff=roster.filter(member=>includes(buyerSearchText(member.name),staffSearch));
 const staffMatches=new Set(visibleStaff.map(member=>member.id));
 const personMatches=(data?.leads||[]).filter(row=>(!status||row.status===status)&&includes(buyerSearchText(row.person+' '+row.company),person));
 const counts=new Map<string,number>();
 for(const row of personMatches)counts.set(row.creator,(counts.get(row.creator)||0)+1);
 const leads=personMatches.filter(row=>staffMatches.has(row.creator)&&(staffId===null||staffId===row.creator));
 const pages=Math.max(1,Math.ceil(leads.length/pageSize));
 const stats=[
  ['کل سرنخ‌ها',leads.length],
  ['نیاز به تکمیل',leads.filter(row=>row.status==='draft').length],
  ['دارای ارجاع فروش',leads.filter(row=>row.referred).length],
  ['فروش فاکتورشده',leads.filter(row=>row.invoiced).length],
 ] as const;
 function resetPage(){setPage(1);setExpanded(undefined)}
 function refreshReport(){setError('');setRefresh(n=>n+1)}
 return <>
 <section hidden={!!operation} className="exhibition-lead-report" aria-labelledby={heading}>
  <header className={embedded?'exhibition-lead-report-header':'exhibition-booth-hero exhibition-lead-report-header'}>
   <div>{!embedded&&<p>{event.name}</p>}<h2 id={heading}>گزارش سرنخ‌های نمایشگاه</h2></div>
   <div className="tools">
    {data&&<button type="button" className="btn" onClick={()=>setOperation({})}>ثبت بازدیدکننده</button>}
    {onBack&&<button type="button" className="btn" onClick={onBack}>بازگشت به رویداد</button>}
   </div>
  </header>
  {error&&<p role="alert" className="notice error">{error} <button className="btn" type="button" onClick={refreshReport}>تلاش دوباره</button></p>}
  {!data&&!error&&<p role="status">در حال دریافت سرنخ‌ها…</p>}
  <div className="formgrid exhibition-lead-report-filters" role="search" aria-label="فیلتر گزارش سرنخ‌ها">
   {onEvent&&events&&events.length>1&&<label className="field">رویداد
    <select value={event.id} onChange={e=>onEvent(e.target.value)}>{events.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select>
   </label>}
   <label className="field">شخص یا شرکت
    <span className="exhibition-lead-search"><Search size={16} aria-hidden="true"/>
     <input type="search" maxLength={100} placeholder="نام بازدیدکننده یا شرکت" value={person} onChange={e=>{setPerson(e.target.value);resetPage()}}/>
    </span>
   </label>
   <label className="field">غرفه‌دار
    <span className="exhibition-lead-search"><Search size={16} aria-hidden="true"/>
     <input type="search" maxLength={100} placeholder="نام ثبت‌کننده" value={staffSearch} onChange={e=>{setStaffSearch(e.target.value);setStaffId(null);resetPage()}}/>
    </span>
   </label>
   <label className="field">وضعیت سرنخ
    <select value={status} onChange={e=>{setStatus(e.target.value);resetPage()}}>
     <option value="">همهٔ وضعیت‌ها</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select>
   </label>
  </div>
  {data&&<>
   <dl className="exhibition-report-counts exhibition-lead-report-counts" aria-label="تعدادهای گزارش">
    {stats.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{numbers.format(value)}</dd></div>)}
   </dl>
   <div className="exhibition-lead-report-body">
    <aside className="flow-card exhibition-lead-roster" aria-label="ثبت هر غرفه‌دار">
     <div className="exhibition-title"><h3>ثبت هر غرفه‌دار</h3>
      <button className="btn" type="button" onClick={()=>{setStaffId(null);setStaffSearch('');resetPage()}}>همه</button>
     </div>
     <div className="exhibition-lead-roster-list">
      {visibleStaff.map(member=><button key={member.id} className="btn" aria-pressed={staffId===member.id} type="button"
       onClick={()=>{setStaffId(member.id);resetPage()}}><span>{member.name}</span><strong>{numbers.format(counts.get(member.id)||0)}</strong></button>)}
      {!visibleStaff.length&&<p className="subtle">غرفه‌داری پیدا نشد.</p>}
     </div>
    </aside>
    <section className="flow-card exhibition-lead-results" aria-label="سرنخ‌ها">
     <div className="exhibition-title"><h3>سرنخ‌ها</h3><span className="subtle" role="status">{numbers.format(leads.length)} سرنخ</span></div>
     {leads.length>0?<table className="exhibition-lead-table">
      <thead><tr><th scope="col">بازدیدکننده و موضوع</th><th scope="col">ثبت‌کننده</th><th scope="col">وضعیت</th><th scope="col">جزئیات</th></tr></thead>
      <tbody>{leads.slice((page-1)*pageSize,page*pageSize).map(row=>{
       const name=row.person||row.company||'بازدید بدون نام',open=expanded===row.id;
       return <Fragment key={row.id}>
        <tr>
         <td><strong>{name}</strong><small>{[row.person&&row.company,row.topic].filter(Boolean).join(' · ')}</small></td>
         <td>{names.get(row.creator)}</td><td><span className="badge exhibition-lead-status" data-status={row.status}>{statuses[row.status]}</span></td>
         <td><button className="btn" type="button" aria-expanded={open} aria-label={(open?'بستن جزئیات ':'مشاهدهٔ جزئیات ')+name}
          onClick={()=>setExpanded(open?undefined:row.id)}>{open?'بستن':'مشاهده'}</button></td>
        </tr>
        {open&&<tr><td colSpan={4}>
         <ExhibitionLeadDetails key={refresh} eventId={event.id} visitId={row.id} account={account}
          registrar={names.get(row.creator)||''} assignees={names}/>
         <button className="btn" type="button" onClick={()=>setOperation({visitId:row.id})}>باز کردن پروندهٔ بازدید</button>
        </td></tr>}
       </Fragment>;
      })}</tbody>
     </table>:<p>سرنخی با این جست‌وجو پیدا نشد.</p>}
     {pages>1&&<div className="tools">
      <button className="btn" type="button" disabled={page<=1} onClick={()=>{setPage(page-1);setExpanded(undefined)}}>صفحهٔ قبل</button>
      <span>{numbers.format(page)} از {numbers.format(pages)}</span>
      <button className="btn" type="button" disabled={page>=pages} onClick={()=>{setPage(page+1);setExpanded(undefined)}}>صفحهٔ بعد</button>
     </div>}
    </section>
   </div>
  </>}
 </section>
 {operation&&<div ref={operationBack}>{operation.visitId
  ?<ExhibitionVisits key={operation.visitId} managed={event} account={account} visitId={operation.visitId}
    onChanged={refreshReport} onExit={()=>setOperation(undefined)}/>
  :<ExhibitionVisits managed={event} account={account} beginVisit editorOnly onExit={()=>setOperation(undefined)}
    onSaved={()=>{setOperation(undefined);resetPage();refreshReport()}}/>}</div>}
 </>;
}
