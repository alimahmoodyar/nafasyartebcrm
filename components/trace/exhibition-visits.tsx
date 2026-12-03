'use client';
import {useEffect,useRef,useState} from 'react';
import {Referral} from './event-controls';
import {SolarDate} from './solar-date';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {useWorkspaceBack} from './program-workspace';
import type {VisitData} from '@/lib/exhibition-visits';

const blank:VisitData={person:'',phone:'',city:'',company:'',position:'',specialty:'',roles:'',subject:'',note:'',action:'',assignee:'',due:''};
export type Visit={progress?:{owner:string;stage:string;next:string;due:string;order:string;state:string;invoice?:string;last?:string;history?:{at:string;name:string;notes:string}[]}|null;id:string;revision:number;created?:string;updated:string;data:VisitData&{draft:boolean;presented?:boolean;creator?:string;creatorName?:string;leadId?:string}};
type Member={id:string;name:string};
async function request<T>(query='',body?:unknown,managed=false,account=''){
 const r=await fetch((managed?'/api/events':'/api/sales/exhibitions')+query,body?{method:'POST',headers:{'Content-Type':'application/json',...(account?{'x-assistant-account':account}:{})},body:JSON.stringify(body)}:{cache:'no-store'});
 const data=await r.json() as T&{error?:string};if(!r.ok)throw Error(data.error||'ثبت بازدید انجام نشد.');return data;
}
type KnownContact=Pick<VisitData,'phone'|'person'|'company'|'city'>;
export function ExhibitionVisits({contacts=[],managed,onExit,beginVisit=false,editorOnly=false,initialVisit,onSaved,account=''}:{
 contacts?:KnownContact[];managed?:{id:string;name:string};onExit?:()=>void;beginVisit?:boolean;editorOnly?:boolean;initialVisit?:Visit;onSaved?:(draft:boolean)=>void;account?:string;
}){
 const [open,show]=useState(!!managed),[events,setEvents]=useState<string[]>([]),[event,setEvent]=useState(managed?.id||'');
 const [visits,setVisits]=useState<Visit[]>([]),[members,setMembers]=useState<Member[]>([]),[me,setMe]=useState('');
 const [creatorFilter,setCreatorFilter]=useState('');
 const filtered=visits.filter(v=>!creatorFilter||v.data.creator===creatorFilter);
 const [form,setForm]=useState<VisitData>(blank),[id,setId]=useState(''),[revision,setRevision]=useState(0),[step,setStep]=useState(0);
 const [supervise,setSupervise]=useState(false),[presented,setPresented]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[reload,refresh]=useState(0),[notice,setNotice]=useState('');
 const phoneInput=useRef<HTMLInputElement>(null);
 const backRef=useWorkspaceBack(()=>{if(!busy)setId('')},!!managed&&!!id&&!editorOnly,110);
 useEffect(()=>{if(!open||editorOnly)return;let active=true;setBusy(true);setError('');
 request<{supervise?:boolean;members:Member[];me:string;visits:Visit[];events:string[]}>(event?'?event='+encodeURIComponent(event):'',undefined,!!managed).then(r=>{if(!active)return;setSupervise(!!r.supervise);setMembers(r.members);setMe(r.me);if(event)setVisits(r.visits);else setEvents(r.events)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setBusy(false)});
 return ()=>{active=false};
 },[open,event,reload]);
 function openEvent(value:string){setVisits([]);setEvent(value.trim());setNotice('');setId('')}
 function edit(v?:Visit){setForm(v?{...v.data}:{...blank});setRevision(v?.revision||0);setId(v?.id||'visit-'+crypto.randomUUID());setPresented(!!v?.data.presented);setStep(0);setNotice('');setError('')}
 useEffect(()=>{if(beginVisit)edit(initialVisit);},[beginVisit,initialVisit]);
 function change(k:keyof VisitData,v:string){setForm(f=>({...f,[k]:v}))}
 async function save(draft=step<2){
  if(busy)return;
  if(managed&&presented&&!/^09[0-9]{9}$/.test(phone)){
   setStep(0);setError('برای ثبت پرزنت، شماره همراه بازدیدکننده را کامل وارد کنید.');
   requestAnimationFrame(()=>phoneInput.current?.focus());
   return;
  }
  setBusy(true);setError('');
  try{
   const result=await request<{draft:boolean}>('',{id,revision,event,fields:form,draft,...(managed?{mode:'visit',presented}:{})},!!managed,account);
   if(onSaved){onSaved(result.draft);return;}
   setId('');setNotice(result.draft?'بازدید ناقص ذخیره شد. از همین فهرست می‌توانید تکمیلش کنید.':'بازدید ذخیره شد.');refresh(n=>n+1);
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const digits=(v:string)=>(v||'').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\s()-]/g,'').replace(/^(?:\+98|0098)/,'0').replace(/^9(?=\d{9}$)/,'09');
 const phone=digits(form.phone);
 const previous=!revision&&/^09[0-9]{9}$/.test(phone)?[...visits.map(v=>v.data),...contacts].find(c=>digits(c.phone)===phone&&c.person):undefined;
 const field=(key:keyof VisitData,label:string)=><label className="field">{label}<input ref={key==='phone'?phoneInput:undefined} value={form[key]} maxLength={200} type={key==='phone'?'tel':'text'} onChange={e=>change(key,e.target.value)}/></label>;
 if(editorOnly&&!id)return null;
 if(!open)return <button type="button" className="btn" onClick={()=>show(true)}>بازدیدهای قبلی نمایشگاه</button>;
 return <section ref={backRef} className="flow-card" aria-label="غرفهٔ نمایشگاه"><h3>{managed?.name||event||'غرفهٔ نمایشگاه'}</h3>
 {notice&&<p role="status">{notice}</p>}{error&&!id&&<p role="alert">{error} {!id&&<button type="button" className="btn" onClick={()=>refresh(n=>n+1)}>تلاش دوباره</button>}</p>}
 {!event?<><div className="tools"><button type="button" className="btn" onClick={()=>show(false)}>بستن</button></div>{events.map(n=><button type="button" className="btn" key={n} onClick={()=>openEvent(n)}>{n}</button>)}</>
 :!id?<><div className="tools"><button type="button" className="btn primary" disabled={busy} onClick={()=>edit()}>ثبت بازدیدکننده</button><button type="button" className="btn" onClick={()=>managed?onExit?.():openEvent('')}>نمایشگاه‌ها</button></div>{busy?<p>در حال دریافت…</p>:!visits.length&&!error?<p>هنوز بازدیدی ثبت نشده است.</p>:null}
 {managed&&supervise&&visits.length>0&&<><label className="field">ثبت‌کنندهٔ بازدید<select value={creatorFilter} onChange={e=>setCreatorFilter(e.target.value)}><option value="">همهٔ اعضا</option>{Array.from(new Map(visits.map(v=>[v.data.creator,v.data.creatorName]))).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label><p>{filtered.length.toLocaleString('fa-IR')} بازدید · {filtered.filter(v=>v.progress).length.toLocaleString('fa-IR')} ارجاع · {filtered.filter(v=>v.progress?.invoice).length.toLocaleString('fa-IR')} فروش فاکتورشده</p></>}
 {filtered.map(v=><article className="flow-card" key={v.id}><strong>{v.data.person||v.data.company||'بازدید بدون نام'}</strong><p>{v.data.creatorName&&<>ثبت‌کنندهٔ اولیه: {v.data.creatorName} · </>}{v.data.draft?'نیاز به تکمیل':'ثبت‌شده'} · {formatDateTime(v.updated)}</p>{v.data.action&&<p>{[v.data.action,members.find(m=>m.id===v.data.assignee)?.name,v.data.due&&formatDate(v.data.due)].filter(Boolean).join(' · ')}</p>}<button type="button" className="btn" onClick={()=>edit(v)}>باز کردن بازدید</button>{managed&&v.progress?.last&&<p>آخرین پیگیری: {v.progress.last}</p>}{managed&&v.progress&&<p>کارشناس: {v.progress.owner} · {v.progress.stage} · {v.progress.order?'سفارش '+v.progress.order+' · '+({submitted:'ثبت‌شده',approved:'تأییدشده',cancelled:'لغوشده',rejected:'ردشده',sales_approved:'تأیید فروش'}[v.progress.state]||v.progress.state):v.progress.next+' · '+formatDate(v.progress.due)}</p>}{managed&&supervise&&!!v.progress?.history?.length&&<details><summary>سابقهٔ ارجاع و پیگیری</summary>{v.progress.history.map((h,i)=><p key={i}>{formatDateTime(h.at)} · {h.name} · {h.notes}</p>)}</details>}{managed&&supervise&&!v.progress?.order&&<Referral eventId={event} visit={v} done={msg=>{setNotice(msg);refresh(n=>n+1)}}/>}</article>)}</>
 :<fieldset data-daily-work-visit={id} disabled={busy} style={{border:0,padding:0,minWidth:0}}><legend>{['۱ از ۳ · مشخصات فرد','۲ از ۳ · مجموعه و فعالیت','۳ از ۳ · گفت‌وگو و پیگیری'][step]}</legend><div className="formgrid">
 {step===0&&<>{field('phone','شماره همراه')}{managed&&<label className="exhibition-checkbox"><input type="checkbox" checked={presented} onChange={e=>setPresented(e.target.checked)}/> پرزنت انجام شد</label>}{previous&&<button type="button" className="btn" onClick={()=>setForm(f=>({...f,person:f.person||previous.person,city:f.city||previous.city,company:f.company||previous.company,position:f.position||('position' in previous?String(previous.position):''),specialty:f.specialty||('specialty' in previous?String(previous.specialty):'')}))}>استفاده از مشخصات {previous.person}</button>}{field('person','نام و نام خانوادگی')}{field('city','شهر')}</>}
 {step===1&&<>{field('company','نام مجموعه یا محل فعالیت')}{field('position','سمت')}{field('specialty','حوزهٔ کاری')}{field('roles','نقش در خرید')}</>}
 {step===2&&<>{field('subject','محصول یا موضوع گفت‌وگو')}<label className="field">قدم بعدی<select value={form.action} onChange={e=>{const action=e.target.value;setForm(f=>({...f,action,assignee:action?f.assignee||me:'',due:action?f.due:''}))}}><option value="">بدون پیگیری</option>{['تماس تلفنی','ارسال کاتالوگ','هماهنگی دمو','ارسال پیش‌فاکتور'].map(a=><option key={a}>{a}</option>)}</select></label>{form.action&&!managed&&<><label className="field">مسئول پیگیری<select value={form.assignee} onChange={e=>change('assignee',e.target.value)}><option value="">بعداً انتخاب می‌کنم</option><option value={me}>خودم</option>{members.filter(m=>m.id!==me).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><SolarDate label="موعد پیگیری" required={false} value={form.due} onChange={v=>change('due',v)}/></>}<label className="field">یادداشت<textarea maxLength={2000} value={form.note} onChange={e=>change('note',e.target.value)}/></label></>}
 </div>{error&&<p className="notice error" role="alert">{error}</p>}<div className="tools" style={{position:'sticky',bottom:0,zIndex:2,background:'var(--card,Canvas)',padding:'10px 4px',borderTop:'1px solid var(--border,#ddd)'}}><button type="button" className="btn primary" onClick={()=>void save()}>{busy?'در حال ذخیره…':managed&&step<2?'ذخیرهٔ ناقص':'ذخیره و خروج'}</button>{managed&&step===2&&<button type="button" className="btn" onClick={()=>void save(true)}>ذخیرهٔ ناقص</button>}{editorOnly&&<button type="button" className="btn" onClick={onExit}>انصراف</button>}{step<2&&<button type="button" className="btn" onClick={()=>setStep(step+1)}>ادامه</button>}{step>0&&<button type="button" className="btn" onClick={()=>setStep(step-1)}>بازگشت</button>}</div></fieldset>}</section>;
}
