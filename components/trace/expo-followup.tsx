'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,ArrowLeft,RefreshCw,MapPin,UserRoundPlus,NotebookPen,PhoneCall} from 'lucide-react';
import {expoActions,expoKinds,expoLabels,expoResults,type BoothFields,type ExpoDesk,type ExpoRow} from '@/lib/expo-followup-contract';
import {iranProvinces} from '@/lib/iran-locations';
import {formatDate,formatDateTime} from '@/lib/persian-date';
import {ExhibitionPhoneInput} from './exhibition-phone-input';
import {SolarDate} from './solar-date';
import './expo-followup.css';
import type {SalesPath,PathPoint,ExpoMemo} from '@/lib/expo-followup-contract';

const url='/api/sales/expo-followup';
const fa=(n:number)=>n.toLocaleString('fa-IR');
const labels={all:'همه',first:'اولین پیگیری',today:'امروز',late:'عقب‌افتاده',active:'در پیگیری',won:'فروش موفق',lost:'از دست رفته'};
type Queue=keyof typeof labels;
const queues=Object.keys(labels) as Queue[];
const fields=Object.keys(expoLabels) as (keyof typeof expoLabels)[];
const status=(r:ExpoRow):Queue=>r.stage==='converted'?'won':r.stage==='lost'?'lost':r.last||r.stage!=='new'?'active':'first';
const matches=(r:ExpoRow,k:Queue,today:string)=>k==='all'||status(r)===k||(!r.locked&&!!r.due&&(k==='today'&&r.due===today||k==='late'&&r.due<today));
const norm=(s:string)=>s.toLowerCase().replace(/ك/g,'ک').replace(/[ىي]/g,'ی').replace(/[\s‌()-]/g,'');
const title=(r:ExpoRow)=>r.fields.person||r.fields.company||'مخاطب بدون نام';
const summary=(r:ExpoRow)=>r.last||r.fields.subject||r.fields.note||'توضیح ثبت نشده';
const next=(r:ExpoRow)=>r.locked?labels[status(r)]:r.conflict?'بررسی شمارهٔ مشترک':r.pending?'تعیین مسئول':r.next||(r.fields.phone?'اولین تماس':'تکمیل شمارهٔ تماس');
type Screen='home'|'list'|'detail'|'edit'|'transfer'|'return'|'follow'|'areas'|'resolve';
type Save=(b:Record<string,unknown>)=>void;

function FormFields({r,save}:{r:ExpoRow;save:Save}){
 const [f,set]=useState(r.fields),phone=useRef<HTMLInputElement>(null);
 function change(k:keyof BoothFields,v:string|boolean){set(prev=>({...prev,[k]:v,...(k==='city'&&v!==prev.city?{province:''}:{})}))}
 const field=(k:keyof typeof expoLabels)=><label className="field" key={k}>{expoLabels[k]}<input maxLength={200} value={f[k]} onChange={e=>change(k,e.target.value)}/></label>;
 return <form className="ef-card ef-pad ef-stack" onSubmit={e=>{e.preventDefault();save({fields:f})}}>
 <h3>تکمیل فرم نمایشگاه</h3><div className="ef-grid">
 {field('person')}<ExhibitionPhoneInput phone={f.phone} country={f.phoneCountry} disabled={!!r.lead} inputRef={phone}
 onNumber={v=>change('phone',v)} onCountry={v=>change('phoneCountry',v)}/>
 {field('city')}<label className="field">استان<select value={f.province} onChange={e=>change('province',e.target.value)}><option value="">تشخیص از شهر</option>{iranProvinces.map(p=><option key={p}>{p}</option>)}</select></label>
 {field('company')}{field('position')}{field('specialty')}{field('roles')}{field('subject')}{field('products')}
 <label className="field">قدم بعدی غرفه<select value={f.action} onChange={e=>change('action',e.target.value)}><option value="">تعیین نشده</option>{[...new Set([...expoActions.slice(0,4),f.action])].filter(Boolean).map(a=><option key={a}>{a}</option>)}</select></label>
 <label className="ef-line"><input type="checkbox" checked={f.presented} onChange={e=>change('presented',e.target.checked)}/>پرزنت انجام شد</label>
 </div><label className="field">یادداشت غرفه<textarea rows={4} maxLength={2000} value={f.note} onChange={e=>change('note',e.target.value)}/></label>
 <small>این ویرایش فقط در پروندهٔ پیگیری ذخیره می‌شود. اصل فرم غرفه و مشخصات سرنخ متصل حفظ می‌شود.</small>
 <button className="btn primary">ذخیرهٔ فرم</button></form>
}
function Original({f}:{f:BoothFields}){
 return <details><summary>فرم اولیهٔ غرفه</summary><div className="ef-grid ef-muted">{fields.filter(k=>f[k]).map(k=><div key={k}><small>{expoLabels[k]}</small><bdi>{f[k]}</bdi></div>)}<p>پرزنت {f.presented?'شد':'ثبت نشده'}</p></div></details>
}
function Follow({r,today,save}:{r:ExpoRow;today:string;save:Save}){
 const [out,setOut]=useState('continue'),[due,setDue]=useState(today);
 const complete=!!(r.fields.person&&r.fields.phone&&r.fields.city&&(r.fields.subject||r.fields.note));
 function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();save({...Object.fromEntries(new FormData(e.currentTarget)),out,due})}
 return <form className="ef-card ef-pad ef-stack" onSubmit={submit}><h3>ثبت پیگیری</h3>
 <div className="ef-grid"><label className="field">نوع ارتباط<select name="kind">{Object.entries(expoKinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="field">نتیجه<select value={out} onChange={e=>setOut(e.target.value)}>{Object.entries(expoResults).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
 <label className="field">{out==='lost'?'دلیل از دست رفتن':'چه صحبتی شد؟'}<textarea rows={3} name="result" required={out!=='retry'} maxLength={2000}/></label>
 {out!=='lost'?<><div className="ef-grid"><label className="field">قدم بعدی<select name="next">{expoActions.map(a=><option key={a}>{a}</option>)}</select></label>
 <SolarDate label="موعد پیگیری" value={due} onChange={setDue}/></div>
 {!r.lead&&(complete?<label className="field">اتصال به فروش<select name="segment"><option value="">فعلاً فقط پیگیری نمایشگاه</option><option value="hospital">ساخت سرنخ بیمارستانی</option><option value="home">ساخت سرنخ خانگی</option></select></label>:<small>پیگیری ثبت می‌شود. برای اتصال به فروش، نام، شماره، شهر و موضوع یا یادداشت را تکمیل کنید.</small>)}</>:<p>با ثبت این نتیجه پرونده بسته می‌شود.</p>}
 <button className="btn primary">ثبت نتیجه</button></form>
}
function Areas({d,save}:{d:ExpoDesk;save:Save}){
 const [areas,setAreas]=useState(d.areas);
 return <form className="ef-card ef-pad ef-stack" onSubmit={e=>{e.preventDefault();save({areas,revision:d.areaRevision})}}>
 <h3>کارشناس پیشنهادی هر استان</h3><p>انتخاب استان مسئول فعلی هیچ پرونده‌ای را تغییر نمی‌دهد.</p>
 <div className="ef-grid">{iranProvinces.map(p=><label key={p} className="field">{p}
 <select value={areas[p]||''} onChange={e=>setAreas({...areas,[p]:e.target.value})}><option value="">بدون پیشنهاد</option>
 {areas[p]&&!d.people.some(m=>m.id===areas[p])&&<option value={areas[p]}>غیرفعال · دوباره انتخاب کنید</option>}
 {d.people.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>)}</div>
 <button className="btn primary">ذخیرهٔ منطقه‌بندی</button></form>
}

function Handoff({r,d,mode,save}:{r:ExpoRow;d:ExpoDesk;mode:Screen;save:Save}){
 const back=mode==='return',resolve=mode==='resolve';
 const peers=d.rows.filter(x=>r.matches.includes(x.id));
 const existing=resolve&&r.existing;
 const prefer=existing?r.existingOwner:r.suggestion&&(resolve||r.suggestion!==r.owner)?r.suggestion:resolve?r.owner:'';
 return <form className="ef-card ef-pad ef-stack" onSubmit={e=>{e.preventDefault();save({...Object.fromEntries(new FormData(e.currentTarget)),matches:r.matches.map(id=>[id,peers.find(y=>y.id===id)?.version]),existing:r.existing})}}>
 <h3>{back?'برگشت به مدیر فروش':resolve?'بررسی شمارهٔ مشترک':'ارجاع به کارشناس'}</h3>
 {resolve&&<><p>فرم مبنا همین پرونده است. فقط اگر همهٔ بازدیدها به یک پیگیری مربوط‌اند تأیید کنید. برای شمارهٔ اشتباه ابتدا فرم را اصلاح کنید.</p>
 {[r,...peers].map(y=><div key={y.id} className="ef-muted"><b>{title(y)} · {y.creator} · {y.event}</b><p>{y.fields.company} {y.fields.subject} {y.fields.note}</p></div>)}
 {!!existing&&<p>این شماره از قبل در فروش ثبت شده است. پیوند با پروندهٔ باز به مسئول فعلی آن نیاز دارد.</p>}</>}
 {!back&&<><label className="field">کارشناس مقصد<select name="owner" defaultValue={prefer} required><option value="">انتخاب کنید</option>{d.people.filter(p=>resolve||p.id!==r.owner).map(p=><option key={p.id} value={p.id}>{p.name}{p.id===r.suggestion?' · پیشنهاد '+r.province:''}</option>)}</select></label>
 {!r.suggestion?<small>کارشناس منطقه مشخص نیست. انتخاب دستی امکان‌پذیر است.</small>:null}</>}
 {!resolve&&<label className="field">توضیح برای {back?'مدیر فروش':'همکار'}<textarea name="reason" maxLength={600} rows={3} placeholder={back?'خارج از منطقهٔ من':'اختیاری'}/></label>}
 <button className="btn primary">{back?'ارسال به صف مدیر':resolve?'تأیید یک پیگیری مشترک':'تأیید ارجاع'}</button>
 </form>
}

type InlineVisit={desk:ExpoDesk;id:string;exit:()=>void};
export function ExpoFollowup({openLead,inline}:{openLead:(id:string)=>void;inline?:InlineVisit}){
 const [desk,setDesk]=useState<ExpoDesk|null>(inline?.desk||null),[screen,go]=useState<Screen>(inline?'detail':'home'),[id,select]=useState(inline?.id||''),[owner,who]=useState('*'),
 [filter,setFilter]=useState<string>('all'),[query,search]=useState(''),[page,jump]=useState(0),[busy,setBusy]=useState(false),
 [error,alert]=useState(''),[message,say]=useState('');
 const saving=useRef(false),seq=useRef(0);
 async function load(){
  const req=++seq.current;
  const response=await fetch(url,{cache:'no-store'}),data=await response.json() as ExpoDesk & {error?:string};
  if(!response.ok)throw Error(data.error||'خواندن اطلاعات ممکن نشد.');
  if(req===seq.current)setDesk(data);return data as ExpoDesk;
 }
 function refresh(){alert('');say('');void load().catch(e=>alert(e.message))}
 useEffect(()=>{if(!inline)refresh();return ()=>{seq.current++}},[]);
 useEffect(()=>{if(inline&&desk&&(screen==='list'||!desk.rows.some(x=>x.id===id)))inline.exit()},[screen,id,desk]);
 const [fromSearch,setFromSearch]=useState(false);
 const path=desk?.paths.find(x=>x.id===id);
 const r=desk?.rows.find(x=>x.id===id);
 function list(p='*',k='all'){who(p);setFilter(k);jump(0);search('');go('list');select('')}
 async function save(values:Record<string,unknown>){
  if(saving.current)return;
  saving.current=true;setBusy(true);alert('');say('');
  const mode=String(values.mode||screen);
  try{
   const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    mode,visitId:r?.id,version:r?.version,...values,id:crypto.randomUUID(),confirmed:true})});
   const result=await response.json() as {error?:string;pending?:boolean};
   if(!response.ok)throw Error(result.error||'ثبت انجام نشد.');
   let latest:ExpoDesk;
   try{latest=await load()}catch{setDesk(null);throw Error('ذخیره شد. برای دیدن نتیجه، فهرست را تازه‌سازی کنید.')}
   const updated=latest.rows.find(x=>x.id===id);
   if(mode==='memo'||mode==='finishMemo')go('detail');
   else if(mode==='areas'){go('home');select('')}
   else if(!updated||mode==='transfer'||mode==='return'){list();if(latest.manager)go('home')}
   else go('detail');
   say(result.pending?'اطلاعات ثبت شد. همگام‌سازی کارتابل در انتظار است.':mode==='return'?'پرونده به صف تعیین مسئول مدیر فروش رفت.':mode==='transfer'?'مسئول پیگیری تغییر کرد.':'ذخیره شد.');
  }catch(e){alert(e instanceof Error?e.message:'نتیجهٔ ثبت نامشخص است. تازه‌سازی و سابقه را بررسی کنید.')}
  finally{saving.current=false;setBusy(false)}
 }
 const retry=<button type="button" className="btn" onClick={refresh}><RefreshCw size={16}/> تازه‌سازی</button>;
 if(!desk)return <section className="panel" dir="rtl"><div className="inside">{error||'در حال دریافت سرنخ‌های نمایشگاه…'} {error&&retry}</div></section>;
 const d=desk,manager=d.manager,home=manager&&screen==='home',browse=!home&&(screen==='list'||screen==='home'||!r&&!path&&screen!=='areas');
 const person=(val:string)=>d.people.find(m=>m.id===val)?.name||'تعیین مسئول';
 const own=(x:ExpoRow)=>owner==='*'||x.owner===owner;
 const scoped=d.rows.filter(own);
 const match=(x:ExpoRow,k:string)=>k==='pending'?x.pending:k==='common'?x.conflict:matches(x,k as Queue,d.today);
 const shown=scoped.filter(x=>match(x,filter)&&norm([x.fields.person,x.fields.company,x.fields.city,x.fields.phone,x.fields.subject,x.fields.note,x.fields.products,x.event].join(' ')).includes(norm(query)));
 const rank=(x:ExpoRow)=>x.locked?8:x.conflict?6:x.pending?0:x.due&&x.due<=d.today?1:x.due?5:x.next?2:x.fields.phone?3:4;
 shown.sort((a,b)=>rank(a)-rank(b)||a.due.localeCompare(b.due));
 const start=Math.min(page,Math.max(0,Math.ceil(shown.length/12)-1))*12;
 function move(to:Screen){alert('');say('');go(to)}
 function show(x:ExpoRow){setFromSearch(false);select(x.id);move('detail')}
 const back=()=>{if(inline&&screen==='detail')return inline.exit();if(screen==='areas'||screen==='detail'&&fromSearch){select('');move('home')}else if(browse||!r){list();move('home')}else if(screen==='detail'){move('list');select('')}else move('detail')};
 const toolbar=<div className="ef-between"><div className="ef-line">{(!browse&&!home||browse&&manager)&&<button type="button" className="btn" onClick={back}><ArrowRight size={16}/> بازگشت</button>}
 <h2>{inline?'سرنخ‌ها':home||manager&&screen==='detail'?'مسیر فروش و پیگیری‌ها':manager?'سرنخ‌های نمایشگاه':'سرنخ‌های نمایشگاه من'}</h2></div>
 <div className="ef-line">{home&&<button type="button" className="btn" onClick={()=>move('areas')}><MapPin size={16}/>منطقه‌بندی</button>}{retry}</div></div>;
 function table(){
 const agents=d.people.filter(p=>d.rows.some(x=>x.owner===p.id));
 return <><div className="ef-line">
 <button className="btn primary" onClick={()=>list()}>همهٔ بازدیدها · {fa(d.rows.length)}</button>
 <button className="btn" onClick={()=>list('*','pending')}>نیاز به تعیین مسئول · {fa(d.rows.filter(x=>x.pending).length)}</button>
 <button className="btn" onClick={()=>list('*','common')}>شمارهٔ مشترک · {fa(d.rows.filter(x=>x.conflict).length)}</button></div>
 <div className="ef-card"><div className="ef-team ef-caption"><b>مسئول فعلی</b>{queues.map(k=><span key={k}>{labels[k]}</span>)}</div>
 {[...agents,{id:'*',name:'کل تیم'}].map(p=>{
 const group=d.rows.filter(x=>p.id==='*'||x.owner===p.id);
 return <div className="ef-team" key={p.id}><button className="btn" onClick={()=>list(p.id)}>{p.name}</button>
 {queues.map(k=><button className="btn" key={k} aria-label={p.name+' · '+labels[k]} onClick={()=>list(p.id,k)}><small>{labels[k]}</small>{fa(group.filter(x=>matches(x,k,d.today)).length)}</button>)}</div>})}
 <small className="ef-pad">جمع تیم شامل صف مدیر هم هست. امروز و عقب‌افتاده براساس موعد محاسبه می‌شوند.</small></div>
 <div className="ef-card ef-pad"><h3>آخرین پیگیری‌ها</h3>{d.rows.flatMap(x=>x.changes.slice(0,1).map(change=>({x,change}))).sort((a,b)=>b.change.at.localeCompare(a.change.at)).slice(0,6).map(({x,change})=><button className="btn ef-recent" key={x.id} onClick={()=>{who('*');setFilter('all');show(x)}}>{title(x)} · {change.by} · {change.title}<small>{formatDateTime(change.at)}</small></button>)}</div></>
 }
 function listing(){
 return <><div className="ef-between">{manager&&<select aria-label="مسئول" value={owner} onChange={e=>list(e.target.value)}><option value="*">همهٔ تیم</option>{d.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
 <input aria-label="جست‌وجوی سرنخ" type="search" value={query} onChange={e=>{search(e.target.value);jump(0)}} placeholder="نام، مرکز، محصول یا نمایشگاه…"/></div>
 <div className="ef-card"><div className="ef-tabs">{Object.entries({...labels,...(manager?{pending:'تعیین مسئول',common:'مشترک'}:{})}).map(([k,label])=><button className="btn" aria-pressed={filter===k} key={k} onClick={()=>{setFilter(k);jump(0)}}>{label} {fa(scoped.filter(x=>match(x,k)).length)}</button>)}</div>
 <div className="ef-item ef-caption"><span>مخاطب و مرکز</span><span>آخرین گفت‌وگو</span><span>قدم بعدی</span><span/></div>
 {shown.slice(start,start+12).map(x=><div key={x.id} className="ef-item">
 <div><b>{title(x)}</b><small>{[x.fields.company,x.fields.city].filter(Boolean).join(' · ')}</small><small>{x.event} · {x.creator}</small></div>
 <div className="ef-brief">{summary(x)}</div>
 <div><b>{next(x)}</b>{x.due&&<small className={x.due<d.today?'ef-late':''}>{formatDate(x.due)}</small>}<small>{manager?person(x.owner):''}{x.reason?' · '+x.reason:''}</small></div>
 <button className="btn" onClick={()=>show(x)}>پرونده <ArrowLeft size={16}/></button></div>)}
 {!shown.length&&<p className="ef-pad">برای این انتخاب پرونده‌ای پیدا نشد.</p>}
 {shown.length>12&&<div className="ef-pad ef-between"><button className="btn" disabled={!start} onClick={()=>jump(start/12-1)}>قبلی</button>
 {fa(start+1)} تا {fa(Math.min(start+12,shown.length))} از {fa(shown.length)}
 <button className="btn" disabled={start+12>=shown.length} onClick={()=>jump(start/12+1)}>بعدی</button></div>}</div></>
 }

 function file(x:ExpoRow){
 const recommended=d.people.find(m=>m.id===x.suggestion);
 return <><div className="ef-between"><div><h3>{title(x)}</h3>{inline&&<small>{/^نمایشگاه/.test(x.event)?x.event:'نمایشگاه '+x.event}</small>}<small>{[x.fields.company,x.fields.city,x.fields.phone].filter(Boolean).join(' · ')}</small></div>
 {screen==='detail'&&!x.locked&&<button className="btn" onClick={()=>move('edit')}><NotebookPen size={17}/>تکمیل فرم نمایشگاه</button>}</div>
 {screen==='edit'?<FormFields r={x} save={save}/>:screen==='follow'?<Follow r={x} today={d.today} save={save}/>:['transfer','return','resolve'].includes(screen)?<Handoff r={x} d={d} mode={screen} save={save}/>:<>
 <div className="ef-card ef-pad ef-stack">
 <div className="ef-between"><span>مسئول · <b>{person(x.owner)}</b></span><small>ثبت‌کنندهٔ غرفه · {x.creator}</small></div>
 {x.reason&&<p>{x.reason}</p>}
 <div><small>آخرین گفت‌وگو</small><p>{x.last||[x.fields.subject,x.fields.note].filter(Boolean).join(' · ')||'یادداشت ثبت نشده است.'}</p></div>
 <div className="ef-next ef-between"><div><small>{x.locked?'وضعیت':'قدم بعدی'}</small><b>{next(x)}</b> {x.due&&formatDate(x.due)}</div>
 {!x.locked&&!x.pending&&!x.conflict&&<button className="btn primary" onClick={()=>move('follow')}><PhoneCall size={16}/>ثبت پیگیری</button>}
 {manager&&x.conflict&&<button className="btn" onClick={()=>move('resolve')}>بررسی شمارهٔ مشترک</button>}
 {x.lead&&<button className="btn" onClick={()=>openLead(x.lead)}>پروندهٔ فروش</button>}</div>
 {!x.locked&&!x.conflict&&<div className="ef-between">
 <small>{recommended?'پیشنهاد '+x.province+' · '+recommended.name:x.province?'برای '+x.province+' مسئول منطقه تعیین نشده':'استان مشخص نیست'}</small>
 <div className="ef-line"><button className="btn" onClick={()=>move('transfer')}><UserRoundPlus size={16}/>ارجاع به همکار</button>
 {!manager&&<button className="btn" onClick={()=>move('return')}>برگشت به مدیر فروش</button>}</div></div>}
 </div>
 <Journey key={x.id+'-'+d.memos.length} d={d} p={path} r={x} save={save}/></>}
 </>
 }
 return <section className="ef-desk" dir="rtl" aria-label="پیگیری فروش نمایشگاه"><fieldset disabled={busy} className="ef-stack">{toolbar}
 {error&&<div role="alert" className="ef-late">{error}</div>}{message&&<div role="status" className="ef-next">{message}</div>}
 {manager&&<div hidden={!home}><PathSearch d={d} open={v=>{select(v);setFromSearch(true);move('detail')}}/></div>}
 {home?<><h3>پیگیری تیم نمایشگاه</h3>{table()}</>:browse?listing():screen==='areas'&&manager?<Areas d={d} save={save}/>:r?file(r):manager&&path?<><div className="ef-between"><div><h3>{path.company||path.title}</h3><p>{[...new Set([path.title,path.code,path.stage].filter(Boolean))].join(' · ')}</p>
 <small>{path.people} · {path.staff}</small></div>{path.lead&&<button className="btn" onClick={()=>openLead(path.lead)}>پروندهٔ فروش</button>}</div>
 <Journey key={path.id+'-'+d.memos.length} d={d} p={path} save={save}/></>:null}
 </fieldset></section>
}

function PathSearch({d,open}:{d:ExpoDesk;open:(id:string)=>void}){
 const [q,setQ]=useState(''),[company,setCompany]=useState(''),[staff,setStaff]=useState(''),[party,setParty]=useState(''),[all,setAll]=useState(false),[limit,more]=useState(12);
 const parties=new Map<string,string[]>();
 for(const m of d.memos){const names=parties.get(m.visitId)||[]; names.push(m.party);parties.set(m.visitId,names)}
 const matches=d.paths.filter(p=>{
  const contacts=[p.people,...(parties.get(p.id)||[])].join(' ');
  return norm([p.company,p.title,p.code,p.staff,contacts].join(' ')).includes(norm(q))&&norm(p.company).includes(norm(company))&&norm(p.staff).includes(norm(staff))&&norm(contacts).includes(norm(party))
 });
 const due=d.memos.filter(m=>m.due&&!m.done).sort((a,b)=>a.due.localeCompare(b.due));
 return <div className="ef-card ef-pad ef-stack">
 <div className="ef-between"><h3>جست‌وجوی مسیر فروش</h3><button className="btn" aria-expanded={all} onClick={()=>{if(all){setCompany('');setStaff('');setParty('')}setAll(!all)}}>{all?'بستن جست‌وجوی پیشرفته':'جست‌وجوی پیشرفته'}</button></div>
 <input aria-label="جست‌وجوی مسیر فروش" type="search" value={q} placeholder="مرکز، کارشناس، افراد دخیل یا کد سفارش…" onChange={e=>setQ(e.target.value)}/>
 {all&&<div className="ef-filters"><label>نام مرکز<input placeholder="نام مرکز" aria-label="نام مرکز" value={company} onChange={e=>setCompany(e.target.value)}/></label><label>نام کارشناس<input placeholder="نام کارشناس" aria-label="نام کارشناس" value={staff} onChange={e=>setStaff(e.target.value)}/></label><label>فرد مرتبط<input placeholder="فرد مرتبط" aria-label="فرد مرتبط" value={party} onChange={e=>setParty(e.target.value)}/></label></div>}
 {(q||all||company||staff||party)&&<div><div className="ef-between"><b>{fa(matches.length)} پرونده</b><button className="btn" onClick={()=>{setQ('');setCompany('');setStaff('');setParty('');setAll(false);more(12)}}>پاک کردن</button></div>
 {matches.slice(0,limit).map(p=><button type="button" className="btn ef-recent" key={p.id} onClick={()=>open(p.id)}>
 <span>{[...new Set([p.company||p.title||p.people,p.code||p.title])].filter(Boolean).join(' · ')}<small>{[p.people,p.staff].filter(Boolean).join(' · ')}</small></span><b>{p.stage} ←</b></button>)}
 {matches.length>limit&&<button className="btn" onClick={()=>more(limit+12)}>نمایش بیشتر</button>}</div>}
 {!!due.length&&<details open={due.some(m=>m.due<=d.today)}><summary>پیگیری‌های خودم · {fa(due.length)} مورد، {fa(due.filter(m=>m.due<=d.today).length)} مورد تا امروز</summary>
 {due.map(m=><button className="btn ef-recent" key={m.id} onClick={()=>open(m.visitId)}>{d.paths.find(p=>p.id===m.visitId)?.company} · {m.party} · {m.next}<b className={m.due<d.today?'ef-late':''}>{formatDate(m.due)}</b></button>)}</details>}
 </div>
}

function Journey({d,p,r,save}:{d:ExpoDesk;p?:SalesPath;r?:ExpoRow;save:Save}){
 const [extra,setExtra]=useState<PathPoint[]|null>(null),[err,setError]=useState(false),[retry,reload]=useState(0);
 const [memo,setMemo]=useState(false),[person,choose]=useState(''),[due,setDue]=useState(''),[action,setAction]=useState('');
 const remote=!!(p?.order||p?.lead)&&d.manager;
 useEffect(()=>{
  if(!remote||!p)return;
  let live=true;setError(false);setExtra(null);
  fetch(url+'?journey='+encodeURIComponent(p.id),{cache:'no-store'}).then(async res=>{if(!res.ok)throw Error();const v=await res.json() as PathPoint[];if(live)setExtra(v)}).catch(()=>{if(live)setError(true)});
  return ()=>{live=false}
 },[p?.id,remote,retry,d]);
 const events:(PathPoint&{memo?:ExpoMemo;form?:BoothFields})[]=[...(extra||[])];
 if(r){
  for(const c of r.changes)events.push({at:c.at,title:c.title+' · '+c.by,text:c.text});
  for(const o of [r,...r.other])events.push({at:o.day,title:'غرفهٔ '+o.event+' · '+o.creator,text:o.original.note||o.original.subject,form:o.original});
 }
 if(d.manager&&p)for(const m of d.memos.filter(m=>m.visitId===p.id))events.push({at:m.at,title:'مذاکره با '+m.party,text:m.notes,memo:m});
 events.sort((a,b)=>b.at.localeCompare(a.at));
 return <div className="ef-card ef-pad ef-stack">
 <div className="ef-between"><h3>سابقهٔ پرونده</h3>{d.manager&&p&&<button className="btn" onClick={()=>{setMemo(!memo);choose('');setDue('');setAction('')}}>{memo?'انصراف':'ثبت مذاکره و پیگیری برای خودم'}</button>}</div>
 {memo&&p&&<form className="ef-stack ef-muted" onSubmit={e=>{e.preventDefault();save({...Object.fromEntries(new FormData(e.currentTarget)),mode:'memo',visitId:p.id,personId:person,due})}}>
 <small>فقط برای خودم · مسئول و موعد کارشناس تغییر نمی‌کند.</small>
 <label className="field">طرف مذاکره<select value={person} onChange={e=>choose(e.target.value)}><option value="">فرد مرتبط با پروژه</option>{d.people.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 {!person&&<label className="field">نام و سمت<input name="party" required maxLength={200} list="expo-parties"/></label>}
 <datalist id="expo-parties">{p.people.split(' · ').filter(Boolean).map((v,i)=><option key={i} value={v}/>)}</datalist>
 <label className="field">نتیجهٔ مذاکره و قول‌وقرارها<textarea name="notes" rows={3} maxLength={4000} required/></label>
 <div className="ef-grid"><label className="field">اقدام خودم (اختیاری)<input name="next" value={action} onChange={e=>setAction(e.target.value)} maxLength={500} required={!!due}/></label>
 <SolarDate label="موعد خودم" value={due} onChange={setDue} required={!!action.trim()}/></div><button className="btn primary">ذخیره در همین پرونده</button></form>}
 {remote&&extra===null&&(err?<button className="btn" onClick={()=>reload(retry+1)}>بازیابی سوابق متصل ناموفق بود، تلاش دوباره</button>:<p>دریافت تاریخچهٔ فروش…</p>)}
 {events.map((c,i)=><div key={i} className={c.memo?'ef-event ef-private':'ef-event'}><small>{c.at.length===10?formatDate(c.at):formatDateTime(c.at)} {c.memo?' · فقط خودم':''}</small><b>{c.title}</b><p>{c.text}</p>
 {c.memo?.due&&<div className="ef-between"><span>{c.memo.next} · {formatDate(c.memo.due)}</span>{c.memo.done?<small>انجام شد · {formatDateTime(c.memo.done)}</small>:<button className="btn" onClick={()=>save({mode:'finishMemo',visitId:p?.id,memoId:c.memo!.id,revision:c.memo!.revision})}>انجام شد</button>}</div>}
 {c.form&&<Original f={c.form}/>}</div>)}
 </div>
}
