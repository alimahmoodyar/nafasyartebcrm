'use client';
import {dailyWorkFormKey} from '@/lib/daily-work-contract';
import {formatDateTime} from '@/lib/persian-date';
import {partnerKinds} from '@/lib/sales-network-contract';
import {RepresentativePartyFields} from './representative-party-fields';
import {ProvinceCityFields} from './province-city-fields';
import {useEffect,useState} from 'react';

type Fields={partyType?:string;partyNumber?:string;kind:string;name:string;contact:string;nationalId:string;mobile:string;address:string;province?:string;city?:string};
export function BuyerIdentityWarning({fields,agentId=''}:{fields:{nationalId?:string;partyType?:string;partyNumber?:string};agentId?:string}){
 const {nationalId='',partyNumber='',partyType=''}=fields;
 const [message,setMessage]=useState('');
 useEffect(()=>{
  setMessage('');
  if(nationalId.trim().length!==10&&partyNumber.trim().length!==(partyType==='company'?11:10))return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const response=await fetch('/api/sales',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
     body:JSON.stringify({id:crypto.randomUUID(),mode:'check_buyer_identity',agentId,nationalId,partyType,partyNumber})});
    if(!response.ok)throw Error();
    const result=await response.json() as {conflict?:string};
    if(!controller.signal.aborted)setMessage(result.conflict||'');
   }catch{if(!controller.signal.aborted)setMessage('بررسی فوری انجام نشد. هنگام ثبت، شماره دوباره بررسی می‌شود.')}
  },350);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[agentId,nationalId,partyType,partyNumber]);
 return message?<p role="alert" className="notice error wide">{message}</p>:null;
}
type View={canCorrectId?:boolean;canResubmit?:boolean;changes?:{label:string;before:string;after:string}[];hasServiceDossier?:boolean;state:string;accountStatus?:string;previousAccount?:string|null;revision:number;canSubmit:boolean;canEditDetails:boolean;detailsOnly:boolean;canReview:boolean;reason:string;fields:Fields|null};
const captions:Record<Exclude<keyof Fields,'province'|'city'|'kind'|'partyType'|'partyNumber'>,string>={name:'نام خریدار یا مجموعه',contact:'نام مسئول تماس',nationalId:'کد ملی مسئول',mobile:'موبایل مسئول',address:'نشانی'};
const keys=Object.keys(captions) as (keyof typeof captions)[];
const empty:Fields={kind:'representative',name:'',contact:'',nationalId:'',mobile:'',address:''};

export function SalesRepresentativeEnrollment({agentId,onSaved}:{agentId:string;onSaved:()=>Promise<void>}){
 const [view,setView]=useState<(View&{creditNotes?:{name:string;at:string;note:string}[]})|null>(null),[fields,setFields]=useState<Fields>(empty),[editing,setEditing]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[hidden,setHidden]=useState(false);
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
   if(mode==='rep_enrollment_submit')setEditing(false);setReload(r=>r+1);await onSaved();
  }catch(e){setError(e instanceof Error?e.message:'وضعیت پرونده را تازه‌سازی کنید.')}finally{setBusy(false)}
 }
 if(hidden)return null;
 return <section className="flow-card" aria-label="حساب ورود نماینده فروش"><h4>حساب ورود نماینده فروش</h4>
  {error&&<p role="alert" className="notice error">{error} <button type="button" className="btn" onClick={()=>setReload(r=>r+1)}>تازه‌سازی پرونده</button></p>}
  {!view&&!error&&<p role="status">در حال دریافت وضعیت حساب…</p>}
  {!!view?.creditNotes?.length&&<details><summary>سوابق اعتبارسنجی مدیر فروش</summary>{view.creditNotes.map(d=><p key={d.at}>{d.name} · {formatDateTime(d.at)} · {d.note}</p>)}</details>}
  {view?.hasServiceDossier&&<p>این نمایندگی پروندهٔ خدمات هم دارد.</p>}{view?.previousAccount?<p>حساب قبلی «{view.previousAccount}» به همین نمایندگی متصل است. با تأیید مدیر، حساب قبلی غیرفعال و حساب تازه جایگزین می‌شود.</p>:view?.state==='linked'&&<p>{view.accountStatus==='active'?'حساب نماینده به همین پرونده متصل است.':'حساب نماینده غیرفعال است.'}</p>}
  {view?.state==='pending'&&<p>در انتظار تأیید مدیر فروش{view.canResubmit&&' · با ارسال مجدد، مدیر آخرین ویرایش را بررسی می‌کند.'}</p>}
  {view?.state==='returned'&&<p>برای اصلاح برگشت داده شد · {view.reason}</p>}
  {(view?.canResubmit||view?.canSubmit||view?.canEditDetails)&&!editing&&<button type="button" className="btn" onClick={()=>setEditing(true)}>{view.previousAccount?'تکمیل پرونده برای جایگزینی پروفایل':'ویرایش اطلاعات خریدار'}</button>}
  {(view?.canResubmit||view?.canSubmit||view?.canEditDetails)&&editing&&<form data-daily-work-form={dailyWorkFormKey('buyer',agentId)} onSubmit={e=>{e.preventDefault();void apply('rep_enrollment_submit')}}><div className="formgrid"><RepresentativePartyFields value={fields} disabled={view.detailsOnly} allowNumberEdit={view.canCorrectId} optional={view.detailsOnly} onChange={(partyType,partyNumber)=>setFields({...fields,partyType,partyNumber})}/><label className="field">نوع خریدار<select value={fields.kind} onChange={e=>setFields({...fields,kind:e.target.value})}>{Object.entries(partnerKinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>{keys.filter(k=>!view.detailsOnly||k!=='mobile'&&(k!=='nationalId'||view.canCorrectId)).map(k=><label key={k} className="field">{captions[k]}<input required={k!=='address'} maxLength={k==='nationalId'?10:undefined} dir={k==='nationalId'?'ltr':undefined} inputMode={k==='mobile'||k==='nationalId'?'numeric':'text'} value={fields[k]} onChange={e=>setFields({...fields,[k]:e.target.value})}/></label>)}{view.canCorrectId&&<p className="notice wide">اصلاح کد ملی با تأیید مدیر فروش ثبت می‌شود. فقط نام کاربری اولیهٔ مبتنی بر کد ملی مسئول، در صورت تغییر نکردن رمز، به‌روز می‌شود. رمز تغییر نمی‌کند.</p>}{(!view.detailsOnly||view.canCorrectId)&&<BuyerIdentityWarning fields={fields} agentId={agentId}/>}<ProvinceCityFields required={false} cityRequired={false} province={fields.province} city={fields.city} onChange={(province,city)=>setFields({...fields,province,city})}/></div>{!view.canResubmit&&<button type="button" className="btn" disabled={busy||!fields.name.trim()} onClick={()=>void apply('rep_enrollment_save')}>ذخیره پیش‌نویس</button>}<button disabled={busy} className="btn primary">{view.canResubmit||view.detailsOnly?"ارسال مجدد به مدیر فروش":"ارسال به مدیر فروش"}</button></form>}
  {view?.canReview&&view.fields&&<>{!!view.changes?.length&&<div className="notice"><strong>موارد ویرایش‌شده برای تأیید مجدد</strong><ul>{view.changes.map(c=><li key={c.label}>{c.label} از «<bdi>{c.before}</bdi>» به «<bdi>{c.after}</bdi>» تغییر کرده است.</li>)}</ul></div>}<dl>{view.fields.partyType&&<div><dt>{view.fields.partyType==='company'?'شناسه ملی شرکت':'کد ملی صاحب نمایندگی'}</dt><dd>{view.fields.partyNumber}</dd></div>}<div><dt>نوع خریدار</dt><dd>{partnerKinds[view.fields.kind]}</dd></div>{keys.filter(k=>!view.detailsOnly||k!=='mobile'&&k!=='nationalId').map(k=><div key={k}><dt>{captions[k]}</dt><dd>{view.fields?.[k]||'—'}</dd></div>)}<div><dt>استان و شهر</dt><dd>{[view.fields.province,view.fields.city].filter(Boolean).join(' / ')||'—'}</dd></div></dl>{!view.detailsOnly&&<p>نام کاربری نماینده کد ملی و رمز اولیه موبایل اوست. در اولین ورود باید رمز تازه انتخاب کند.</p>}<button type="button" className="btn primary" disabled={busy} onClick={()=>void apply('rep_enrollment_approve')}>{view.detailsOnly?'تأیید تغییرات پرونده':view.previousAccount?'تأیید و جایگزینی پروفایل':'تأیید و ساخت پروفایل'}</button>
  <label className="field">علت برگشت برای اصلاح<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" className="btn" disabled={busy||!reason.trim()} onClick={()=>void apply('rep_enrollment_return')}>برگشت به کارشناس</button></>}
 </section>;
}
