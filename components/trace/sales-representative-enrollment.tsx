'use client';
import {ProvinceCityFields} from './province-city-fields';
import {useEffect,useState} from 'react';

type Fields={name:string;contact:string;nationalId:string;mobile:string;address:string;province?:string;city?:string};
type View={state:string;accountStatus?:string;previousAccount?:string|null;revision:number;canSubmit:boolean;canReview:boolean;reason:string;fields:Fields|null};
const captions:Record<Exclude<keyof Fields,'province'|'city'>,string>={name:'نام نمایندگی',contact:'نام مسئول نمایندگی',nationalId:'کد ملی مسئول',mobile:'موبایل مسئول',address:'نشانی'};
const keys=Object.keys(captions) as (keyof typeof captions)[];
const empty:Fields={name:'',contact:'',nationalId:'',mobile:'',address:''};

export function SalesRepresentativeEnrollment({agentId,onSaved}:{agentId:string;onSaved:()=>Promise<void>}){
 const [view,setView]=useState<View|null>(null),[fields,setFields]=useState<Fields>(empty),[editing,setEditing]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[hidden,setHidden]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();setView(null);setHidden(false);setError('');setEditing(false);setReason('');
  async function read(){
   const response=await fetch('/api/sales?'+new URLSearchParams({enrollment:agentId}),{cache:'no-store',signal:controller.signal});
   if(response.status===403){setHidden(true);return}
   const data=await response.json() as View&{error?:string};if(!response.ok)throw Error(data.error||'پرونده دریافت نشد.');
   setView(data);setFields(data.fields||empty);
  }
  void read().catch(e=>{if(!controller.signal.aborted)setError(e.message)});return ()=>controller.abort();
 },[agentId,reload]);
 async function apply(mode:string){
  if(!view||busy)return;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/sales',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),mode,agentId,revision:view.revision,confirmed:true,...(['rep_enrollment_submit','rep_enrollment_save'].includes(mode)?fields:mode==='rep_enrollment_return'?{notes:reason}:{})})});
   const result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error||'ثبت انجام نشد.');
   setReload(r=>r+1);await onSaved();
  }catch(e){setError(e instanceof Error?e.message:'وضعیت پرونده را تازه‌سازی کنید.')}finally{setBusy(false)}
 }
 if(hidden)return null;
 return <section className="flow-card" aria-label="حساب ورود نماینده فروش"><h4>حساب ورود نماینده فروش</h4>
  {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>setReload(r=>r+1)}>تازه‌سازی پرونده</button></p>}
  {!view&&!error&&<p role="status">در حال دریافت وضعیت حساب…</p>}
  {view?.previousAccount?<p>حساب قبلی «{view.previousAccount}» به همین نمایندگی متصل است. با تأیید مدیر، حساب قبلی غیرفعال و حساب تازه جایگزین می‌شود.</p>:view?.state==='linked'&&<p>{view.accountStatus==='active'?'حساب نماینده به همین پرونده متصل است.':'حساب نماینده غیرفعال است.'}</p>}
  {view?.state==='pending'&&<p>در انتظار تأیید مدیر فروش</p>}
  {view?.state==='returned'&&<p>برای اصلاح برگشت داده شد · {view.reason}</p>}
  {view?.canSubmit&&!editing&&<button type="button" className="btn" onClick={()=>setEditing(true)}>{view.previousAccount?'تکمیل پرونده برای جایگزینی پروفایل':'ویرایش و تکمیل برای ساخت پروفایل'}</button>}
  {view?.canSubmit&&editing&&<form onSubmit={e=>{e.preventDefault();void apply('rep_enrollment_submit')}}><div className="formgrid">{keys.map(k=><label key={k} className="field">{captions[k]}<input required={k!=='address'} inputMode={k==='mobile'||k==='nationalId'?'numeric':'text'} value={fields[k]} onChange={e=>setFields({...fields,[k]:e.target.value})}/></label>)}<ProvinceCityFields required={false} cityRequired={false} province={fields.province} city={fields.city} onChange={(province,city)=>setFields({...fields,province,city})}/></div><button type="button" className="btn" disabled={busy||!fields.name.trim()} onClick={()=>void apply('rep_enrollment_save')}>ذخیره پیش‌نویس</button><button disabled={busy} className="btn primary">ارسال به مدیر فروش</button></form>}
  {view?.canReview&&view.fields&&<><dl>{keys.map(k=><div key={k}><dt>{captions[k]}</dt><dd>{view.fields?.[k]||'—'}</dd></div>)}<div><dt>استان و شهر</dt><dd>{[view.fields.province,view.fields.city].filter(Boolean).join(' / ')||'—'}</dd></div></dl><p>نام کاربری نماینده کد ملی و رمز اولیه موبایل اوست. در اولین ورود باید رمز تازه انتخاب کند.</p><button type="button" className="btn primary" disabled={busy} onClick={()=>void apply('rep_enrollment_approve')}>{view.previousAccount?'تأیید و جایگزینی پروفایل':'تأیید و ساخت پروفایل'}</button>
  <label className="field">علت برگشت برای اصلاح<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="btn" disabled={busy||!reason.trim()} onClick={()=>void apply('rep_enrollment_return')}>برگشت به کارشناس</button></>}
 </section>;
}
