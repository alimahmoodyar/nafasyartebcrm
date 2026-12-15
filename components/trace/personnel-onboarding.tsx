'use client';
import {useEffect,useState} from 'react';
import './asset-declarations.css';
const provision:Record<string,string>={created:'حساب ساخته شد',linked:'حساب قبلی متصل است',needs_link:'نیازمند اتصال حساب توسط ادمین',needs_restore:'حساب حذف‌شده؛ نیازمند بازیابی ادمین'};
const claims:Record<string,string>={draft:'پیش‌نویس',submitted:'منتظر بررسی اموالدار',returned:'نیازمند اصلاح فرد',approved:'تأیید اموالدار'};
import {statusLabels,documentLabels,identityDocumentCategories,groupLabels} from '@/lib/personnel-documents';
import {personnelFileCategories} from '@/lib/personnel-contract';
function categories(p:any){
 const d=p.documents;
 return (Object.keys(statusLabels) as (keyof typeof statusLabels)[]).filter(k=>({complete:d.complete,unknown:d.familyUnknown,missing:d.missing.length>0,pending:d.pending>0,rejected:d.returned.length>0})[k]);
}
const eligible=(p:any)=>p.state==='active'&&p.canRemind&&!p.documents.familyUnknown&&p.documents.action.length>0;
export function PersonnelOnboarding(){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[msg,setMsg]=useState('');
 const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[active,setActive]=useState(true);
 const [selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false);
 async function load(){setError('');setSelected([]);try{
 const r=await fetch('/api/personnel/onboarding?view=desk',{cache:'no-store'}),j=await r.json() as any;
 if(!r.ok||!j.identityPolicy)throw Error(j.error||'فهرست به‌روز در دسترس نیست.');setData(j)
 }catch(e){setData(null);setError((e as Error).message)}}
 useEffect(()=>{void load()},[]);
 const norm=(s:string)=>s.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/ي/g,'ی').replace(/ك/g,'ک').trim();
 const people=(data?.people||[]).filter((p:any)=>(!active||p.state==='active')&&norm(p.name+' '+p.code).includes(norm(query)));
 const shown=people.filter((p:any)=>!filter||categories(p).some(k=>k===filter));
 const ids=shown.filter(eligible).map((p:any)=>p.id) as string[];
 const targets=ids.filter(id=>selected.includes(id));
 async function remind(){
  if(!targets.length||busy||!window.confirm('یادآوری تکمیل مدارک در کارتابل '+targets.length+' نفر انتخاب‌شده ثبت شود؟'))return;
  setBusy(true);setError('');setMsg('');
  try{
   const r=await fetch('/api/personnel/onboarding',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':data.accountId},body:JSON.stringify({confirmed:true,ids:targets})}),j=await r.json() as any;
   if(!r.ok)throw Error(j.error);
   setMsg('یادآوری ثبت‌شده '+j.sent+' نفر · تکراری امروز یا بدون شرایط '+j.skipped+' نفر');await load();
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 function download(){
  const rows=[['کد پرسنلی','نام','وضعیت هویت',...identityDocumentCategories.map(k=>personnelFileCategories[k])],...shown.map((p:any)=>[p.code,p.name,categories(p).map(k=>statusLabels[k]).join('، '),...identityDocumentCategories.map(k=>documentLabels[p.documents.states[k] as keyof typeof documentLabels])])];
  const quote=(v:unknown)=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  link.download='hr-identity-'+data.asOf.slice(0,10)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 }
 return <section className="panel inside"><div className="panelhead"><h3>پیگیری مدارک، حساب و اعلام اموال</h3><button className="btn" disabled={busy} onClick={()=>void load()}>تازه‌سازی</button></div>
 {error&&<p role="alert" className="notice error">{error}</p>}{msg&&<p role="status">{msg}</p>}
 {!data?!error&&<p>در حال دریافت…</p>:<>
 <div className="tools"><input type="search" placeholder="نام یا کد پرسنلی" value={query} onChange={e=>{setQuery(e.target.value);setSelected([])}}/>
 <label><input type="checkbox" checked={active} onChange={()=>{setActive(!active);setSelected([])}}/> فقط پرونده فعال</label>
 <button className="btn" disabled={!shown.length} onClick={download}>دریافت گزارش هویتی فیلترشده</button></div>
 <div className="tools">{Object.entries({'':'همه',...statusLabels}).map(([key,title])=><button key={key} className={'btn '+(filter===key?'primary':'')} aria-pressed={filter===key} onClick={()=>{setFilter(key);setSelected([])}}>{title} ({people.filter((p:any)=>!key||categories(p).some(k=>k===key)).length})</button>)}</div>
 <small>هر نفر ممکن است در چند دسته باشد. سایر بخش‌ها فقط وضعیت ثبت مدارک را نشان می‌دهند و در تکمیل هویت اثر ندارند.</small>
 <div className="tools"><button className="btn" disabled={!ids.length||busy} onClick={()=>setSelected(targets.length?[]:ids.slice(0,100))}>{targets.length?'لغو انتخاب':'انتخاب افراد قابل پیگیری (تا ۱۰۰ نفر)'}</button>
 <button className="btn" disabled={!targets.length||busy||targets.length>100} onClick={()=>void remind()}>یادآوری در کارتابل ({targets.length})</button></div>
 {!shown.length?<p>موردی پیدا نشد.</p>:<table className="asset-onboarding-list"><thead><tr>{['فرد','مدارک','حساب','ورود نخست','اعلام اموال'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{shown.map((p:any)=><tr key={p.id}><td><label>{eligible(p)&&<input type="checkbox" aria-label={'انتخاب '+p.name} checked={selected.includes(p.id)} onChange={()=>setSelected(old=>old.includes(p.id)?old.filter(x=>x!==p.id):[...old,p.id])}/>}<strong>{p.name}</strong></label><p>{p.code}</p></td><td data-label="مدارک"><strong>{categories(p).map(k=>statusLabels[k]).join(' · ')}</strong>
 {identityDocumentCategories.map(k=>{const state=p.documents.states[k] as keyof typeof documentLabels;return ['optional','approved','unknown'].includes(state)?null:<div key={k}>{personnelFileCategories[k]} · {documentLabels[state]}</div>})}
 <details><summary>وضعیت همهٔ بخش‌ها</summary>
 {identityDocumentCategories.map(k=><p key={k}>{personnelFileCategories[k]} · {documentLabels[p.documents.states[k] as keyof typeof documentLabels]}</p>)}
 {Object.entries(groupLabels).map(([k,label])=><p key={k}>{label} · {p.documents.groups[k]}</p>)}</details></td><td data-label="حساب">{provision[p.provisioning]||(!p.account?'پس از تأیید اداری':p.account.status==='active'?'فعال':'غیرفعال')}</td><td data-label="ورود نخست">{!p.account?'—':p.account.firstEntry==='pending'?'تغییر رمز اولیه انجام نشده':p.account.firstEntry==='completed'?'انجام شده':'اطلاعات ورود اولیه موجود نیست'}</td><td data-label="اعلام اموال">{!p.assets?'اعلام نشده':(p.assets.noAssets?'مالی نزد من نیست · ':p.assets.count.toLocaleString('fa-IR')+' مال · ')+claims[p.assets.state]}</td></tr>)}</tbody></table>}</>}</section>
}
