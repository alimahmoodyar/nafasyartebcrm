"use client";

import {useEffect,useState} from 'react';
import {formatDate} from '@/lib/persian-date';

type Person={id:string;name:string;location?:string};
type Settings={
 revision:number;managerId:string;source:'manual'|'role'|'';roleId:string;
 suggestions:{id:string;title:string;superiorTitle:string;candidates:Person[]}[];
 people:Person[];
 pending:{id:string;revision:number;title:string;start?:string;end?:string}[];
};

export function PersonnelManagerPanel({employee,accountId,currentName,busy,onSave}:{
 employee:{id:string;revision:number};
 accountId:string;currentName:string;busy:boolean;
 onSave:(body:unknown)=>Promise<unknown>;
}){
 const [settings,setSettings]=useState<Settings|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [source,setSource]=useState<'manual'|'role'|''>(''),[basis,setBasis]=useState(''),[manual,setManual]=useState(''),[choice,setChoice]=useState('');
 const [reason,setReason]=useState(''),[transfer,setTransfer]=useState(false);
 useEffect(()=>{
  const stop=new AbortController();
  setSettings(null);setError('');
  fetch('/api/personnel?managerFor='+encodeURIComponent(employee.id),{
   cache:'no-store',headers:{'x-assistant-account':accountId},signal:stop.signal,
  }).then(async response=>{
   const value=await response.json() as Settings & {error?:string};
   if(!response.ok)throw Error(value.error||'تنظیم مدیر در دسترس نیست.');
   if(stop.signal.aborted)return;
   setSettings(value);setSource('');setBasis(value.roleId);setManual(value.managerId);setChoice('');
   setReason('');setTransfer(false);
  }).catch(e=>{if(!stop.signal.aborted)setError(e.message);});
  return ()=>stop.abort();
 },[employee.id,employee.revision,accountId,reload]);
 const suggestion=settings?.suggestions.find(role=>role.id===basis);
 const candidates=suggestion?.candidates||[];
 const manager=source==='manual'?manual:choice||(candidates.length===1?candidates[0].id:'');
 const affected=settings&&manager!==settings.managerId?settings.pending:[];
 const roleReady=!!suggestion?.superiorTitle&&(candidates.length>0?!!manager:!settings?.managerId);
 const canSave=source==='manual'?(!affected.length||!!manager):roleReady&&(!affected.length||!!manager);

 return <section className="panel inside hr-manager-settings" aria-label="مدیر مستقیم">
  <div className="panelhead"><h3>مدیر مستقیم</h3><button type="button" className="btn" disabled={busy} onClick={()=>setReload(n=>n+1)}>تازه‌سازی پیشنهاد مدیر</button></div>
  <p>مدیر فعلی · {currentName||(settings?.managerId?'مدیر ثبت‌شده در دسترس نیست':'تعیین نشده')} {settings?.source&&currentName?'('+ (settings.source==='role'?'سیستمی':'دستی') +')':''}</p>
  {error&&<p role="alert">{error}</p>}
  {!settings&&!error&&<p role="status">در حال دریافت گزینه‌های مدیر…</p>}
  {settings&&<>
   {!!settings.suggestions.length&&<label className="field">نقش مبنای تعیین مدیر
    <select value={basis} disabled={busy} onChange={event=>{setBasis(event.target.value);setChoice('');setTransfer(false);}}>
     <option value="">انتخاب نقش</option>{settings.suggestions.map(role=><option key={role.id} value={role.id}>{role.title}</option>)}
    </select>
   </label>}
   {suggestion?.superiorTitle?<p>نقش بالادست · {suggestion.superiorTitle}{candidates.length===1?' · '+candidates[0].name:candidates.length?' · چند گزینهٔ فعال':' · در انتظار تخصیص نقش به مدیر فعال'}</p>:
    <p className="muted">{settings.suggestions.length>1&&!basis?'نقش مبنای مدیر مستقیم را انتخاب کنید.':'برای نقش انتخاب‌شده، مدیر بالادست تعریف نشده است.'}</p>}
   <div className="tools">
    <button type="button" className="btn" disabled={busy} onClick={()=>{setSource('manual');setTransfer(false);}}>تعیین دستی مدیر</button>
    <button type="button" className="btn" disabled={busy||!suggestion?.superiorTitle||(!candidates.length&&!!settings.managerId)}
     onClick={()=>{setSource('role');setChoice(candidates.some(person=>person.id===settings.managerId)?settings.managerId:'');setTransfer(false);}}>
     {settings.managerId?'استفاده از مدیر سیستمی':'ثبت نقش مبنا'}
    </button>
   </div>
   {source&&<form className="hr-manager-form" onSubmit={event=>{
    event.preventDefault();
    if(!canSave||!reason.trim()||affected.length&&!transfer)return;
    void onSave({mode:'personnel_manager',recordId:employee.id,revision:settings.revision,managerSource:source,
     managerBasisRole:source==='role'?basis:'',managerId:manager,notes:reason.trim(),
     managerTransfers:affected.map(({id,revision})=>({id,revision}))});
   }}>
    {source==='manual'&&<label className="field">مدیر دستی
     <select value={manual} disabled={busy} onChange={event=>{setManual(event.target.value);setTransfer(false);}}>
      <option value="">انتخاب مدیر</option>{settings.people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
     </select>
    </label>}
    {source==='role'&&candidates.length>1&&<label className="field">مدیر سیستمی
     <select value={choice} required disabled={busy} onChange={event=>{setChoice(event.target.value);setTransfer(false);}}>
      <option value="">انتخاب از مدیران فعال</option>{candidates.map(person=><option key={person.id} value={person.id}>{person.name}{person.location?' · '+person.location:''}</option>)}
     </select>
    </label>}
    {!!affected.length&&<fieldset>
     <legend>درخواست‌های منتظر بررسی مدیر</legend>
     <ul>{affected.map(request=><li key={request.id}>{request.title||'درخواست پرسنلی'}{request.start?' · '+formatDate(request.start):''}{request.end&&request.end!==request.start?' تا '+formatDate(request.end):''}</li>)}</ul>
     <label><input type="checkbox" required checked={transfer} disabled={busy||!manager} onChange={event=>setTransfer(event.target.checked)}/> انتقال این درخواست‌ها به کارتابل مدیر جدید را تأیید می‌کنم.</label>
    </fieldset>}
    <label className="field">دلیل تغییر<textarea value={reason} required maxLength={4000} rows={2} disabled={busy} onChange={event=>setReason(event.target.value)}/></label>
    <div className="tools"><button type="submit" className="btn primary" disabled={busy||!canSave||!!affected.length&&!transfer}>ثبت مدیر مستقیم</button>
     <button type="button" className="btn" disabled={busy} onClick={()=>setSource('')}>انصراف</button></div>
   </form>}
  </>}
 </section>;
}
