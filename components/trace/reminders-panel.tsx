"use client";
import {documentKinds,type FleetAlert} from '@/lib/fleet-documents';
import {formatDate} from '@/lib/persian-date';
import {RefreshButton} from './refresh-button';
import {NumberInput} from '@/components/trace/number-input';
import {useCallback,useEffect,useRef,useState} from 'react';
import {inboxStates} from '@/lib/inbox-contract';
import {SolarDate} from './solar-date';
import {reminderTriggers,reminderLinks,reminderConditions,reminderFields,reminderHelp,reminderDelegationKinds} from '@/lib/reminder-contract';
const display=(s:string)=>s?new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(s)):'بدون موعد پیگیری';
const blank=()=>({title:'',notes:'',trigger:'time',linkType:'none',linkId:'',eventField:'updated',eventCondition:'changed',eventValue:'',day:'',time:'09:00',delivery:'self',recipientId:'',delegationKind:'request',completionHours:24});
class ReminderRequestError extends Error {
 constructor(message:string,readonly status:number,readonly accountChanged=false){super(message);}
}
async function request(accountId:string,path:string,body?:any,signal?:AbortSignal){
 const r=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-assistant-account':accountId},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal});
 let d:any;try{d=await r.json()}catch{throw new ReminderRequestError('پاسخ یادآورها معتبر نیست؛ دوباره تلاش کنید.',r.ok?502:r.status)}
 if(!r.ok)throw new ReminderRequestError(d.error||'ارتباط برقرار نشد.',r.status);
 if(d.accountId!==accountId)throw new ReminderRequestError('حساب تغییر کرده؛ صفحه را تازه کنید.',409,true);
 return d;
}
const fleetStorage=(user:string,a:FleetAlert)=>'fleet-seen:'+user+':'+a.vehicle+':'+a.kind;
function seenFleet(user:string,a:FleetAlert){
 try{return localStorage.getItem(fleetStorage(user,a))===a.key;}catch{return false;}
}
function VehicleReminders({accountId,data}:{accountId:string;data:any}){
 const [page,set]=useState(0),[list,show]=useState(data),[error,fail]=useState('');
 const [,redraw]=useState(0);
 useEffect(()=>{
   if(!page){show(data);fail('');return;}
   const c=new AbortController();
   request(accountId,'/api/reminders?fleetPage='+page,undefined,c.signal)
    .then(d=>{if(!c.signal.aborted){show(d);fail('');}})
    .catch(e=>{if(!c.signal.aborted)fail(e.message);});
   return ()=>c.abort();
 },[accountId,page,data]);
 if(!page&&!list?.fleetAlerts?.length)return null;
 return <section aria-label="سررسید خودروها" style={{marginBlock:'1rem'}}>
  <style>{'body:has(.fleet-reminders-open):not(:has([hidden] .fleet-reminders-open)) .fleet-notifier{display:none}'}</style>
  <h3 className="fleet-reminders-open">سررسید خودروها</h3>
  {error&&<p role="alert">{error}</p>}
  {list?.fleetAlerts.map((a:FleetAlert)=><div className="notice" key={a.key} style={{display:'flex',flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:10,marginBlock:8,overflowWrap:'anywhere'}}>
   <div style={{flex:'1 1 240px'}}><strong>{documentKinds[a.kind]} · {a.name} · {a.plate}</strong>
    <div style={{color:a.gap||a.days<=1?'#a22d36':'#884608'}}>پایان اعتبار {formatDate(a.end)} · {a.label}</div></div>
   <a className="btn" href={'/fleet?from=office-manager&vehicle='+encodeURIComponent(a.vehicle)+'&doc='+a.kind}>پرونده خودرو</a>
   {!seenFleet(accountId,a)&&<button type="button" className="btn" onClick={()=>{
     try{localStorage.setItem(fleetStorage(accountId,a),a.key);redraw(n=>n+1);window.dispatchEvent(new Event('nafasyar-reminders-changed'));}
     catch{fail('ثبت مشاهده روی این دستگاه ممکن نیست.');}
   }}>دیدم</button>}
  </div>)}
  {page>0&&<button type="button" className="btn" onClick={()=>set(page-1)}>قبلی</button>}
  {list?.fleetMore&&<button type="button" className="btn" onClick={()=>set(page+1)}>بعدی</button>}
 </section>;
}
export function RemindersPanel({accountId,demo=false,onOpenThread}:{accountId:string;demo?:boolean;onOpenThread?:(id:string)=>void}){
 const [fleet,showFleet]=useState<any>();
 useEffect(()=>{
   const receive=(e:Event)=>{const d=(e as CustomEvent).detail;if(d.accountId===accountId)showFleet(d);};
   window.addEventListener('fleet-alerts',receive);
   return ()=>window.removeEventListener('fleet-alerts',receive);
 },[accountId]);
 const [people,setPeople]=useState<any[]>([]),[canDelegate,setCanDelegate]=useState(false);
 const [rows,setRows]=useState<any[]>([]),[draft,setDraft]=useState(blank),[editing,setEditing]=useState<any>(null),[links,setLinks]=useState<any[]>([]),[query,setQuery]=useState(''),[limited,setLimited]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[showClosed,setShowClosed]=useState(false);const retry=useRef<{key:string;id:string}|null>(null);
 const load=useCallback(async()=>{if(demo)return;setError('');try{const d=await request(accountId,'/api/reminders');setRows(d.reminders);showFleet(d);setCanDelegate(d.canDelegate);}catch(e){setError((e as Error).message);}},[accountId,demo]);
 async function refresh(){setError('');try{await request(accountId,'/api/reminders/check',{});await load();window.dispatchEvent(new Event('nafasyar-reminders-changed'));}catch(e){setError((e as Error).message)}}
 useEffect(()=>{void load();const f=()=>void load();window.addEventListener('nafasyar-reminders-changed',f);return()=>window.removeEventListener('nafasyar-reminders-changed',f);},[load]);
 useEffect(()=>{setLinks([]);if(demo||draft.linkType==='none')return;const c=new AbortController();const timer=setTimeout(()=>{void request(accountId,'/api/reminders?view=links&kind='+encodeURIComponent(draft.linkType)+'&query='+encodeURIComponent(query),undefined,c.signal).then(d=>{setLinks(d.links);setLimited(d.limited);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});},250);return()=>{clearTimeout(timer);c.abort();};},[accountId,demo,draft.linkType,query]);
 useEffect(()=>{if(demo||draft.delivery!=='other')return;const c=new AbortController();void request(accountId,'/api/reminders?view=recipients',undefined,c.signal).then(d=>setPeople(d.people)).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort();},[accountId,demo,draft.delivery]);
 const selected=links.find(r=>r.id===draft.linkId),field=selected?.fields[draft.eventField];
 function change(key:string,value:string){setDraft(d=>({...d,[key]:value}));}
 async function apply(body:any){if(busy||demo)return;setBusy(true);setError('');setMessage('');const key=JSON.stringify(body);if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()};try{await request(accountId,'/api/reminders',{...body,id:retry.current.id,confirmed:true});retry.current=null;setMessage('یادآور ذخیره شد.');if(body.mode==='save'){setEditing(null);setDraft(blank());}await load();window.dispatchEvent(new Event('nafasyar-reminders-changed'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function edit(r:any){const d=r.data;let day='',time='09:00';if(d.dueAt){const local=new Date(Date.parse(d.dueAt)+210*60000).toISOString();day=local.slice(0,10);time=local.slice(11,16);}setEditing(r);setQuery('');setDraft({...blank(),...d,day,time,delivery:d.delegation?'other':'self',recipientId:d.delegation?.recipientId||'',delegationKind:d.delegation?.kind||'request',completionHours:d.delegation?.hours||24});}
 if(demo)return <p className="notice">یادآور شخصی در محیط اطلاعات شرکت در دسترس است.</p>;
 return <section dir="rtl" className="panel"><h2>یادآورهای من</h2><VehicleReminders key={accountId} accountId={accountId} data={fleet}/><p className="subtle">{reminderHelp}</p>{error&&<p role="alert" className="notice">{error}</p>}{message&&<p role="status">{message}</p>}
 <form onSubmit={e=>{e.preventDefault();void apply({mode:'save',reminderId:editing?.id,revision:editing?.revision||0,title:draft.title,notes:draft.notes,recipientId:draft.delivery==='other'?draft.recipientId:'',delegationKind:draft.delegationKind,completionHours:Number(draft.completionHours),trigger:draft.trigger,linkType:draft.linkType,linkId:draft.linkId,eventField:draft.eventField,eventCondition:draft.eventCondition,eventValue:draft.eventValue,dueAt:draft.day?new Date(draft.day+'T'+draft.time+':00+03:30').toISOString():''});}}>
 <fieldset disabled={busy} style={{border:0,padding:0,display:'grid',gap:14}}><legend>{editing?'ویرایش یادآور':'یادآور جدید'}</legend>
 {canDelegate&&<label className="field">این یادآور برای چه کسی است؟<select value={draft.delivery} onChange={e=>change('delivery',e.target.value)}><option value="self">فقط برای خودم</option><option value="other">ارجاع به همکار پس از زمان یا رویداد</option></select></label>}
 {draft.delivery==='other'&&<><label className="field">مسئول انجام / گیرنده<select required value={draft.recipientId} onChange={e=>change('recipientId',e.target.value)}><option value="">انتخاب همکار</option>{people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.unit}</option>)}</select></label><label className="field">نوع ارجاع<select value={draft.delegationKind} onChange={e=>change('delegationKind',e.target.value)}>{Object.entries(reminderDelegationKinds).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>{draft.delegationKind==='request'&&<label className="field">مهلت انجام پس از فعال‌شدن ارجاع (ساعت)<NumberInput fieldKey={"completionHours"} type="number" min={1} max={720} required value={draft.completionHours} onChange={e=>setDraft(d=>({...d,completionHours:Number(e.target.value)}))}/></label>}<p className="notice">عنوان و توضیحات زیر، بعد از فعال‌شدن شرط برای این همکار ارسال می‌شود. اعلام انجام کار باید با گزارش نتیجه باشد و تأیید نهایی با شماست. تاریخ پیگیری اختیاری رویداد، کار را زودتر ارجاع نمی‌دهد.</p></>}
 <label className="field">عنوان یادآور<NumberInput fieldKey={"title"} required maxLength={draft.delivery==='other'?180:200} value={draft.title} onChange={e=>change('title',e.target.value)}/></label>
 <label className="field">توضیحات و کاری که باید پیگیری کنم<textarea required={draft.delivery==='other'} maxLength={4000} value={draft.notes} onChange={e=>change('notes',e.target.value)} placeholder="مثلاً اسناد داخل جعبهٔ مشخص را از انباردار بخواهم"/></label>
 <label className="field">نوع یادآوری<select value={draft.trigger} onChange={e=>change('trigger',e.target.value)}>{Object.entries(reminderTriggers).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
 <label className="field">فرایند مرتبط {draft.trigger==='time'?'(اختیاری)':'(الزامی)'}<select required value={draft.linkType} onChange={e=>setDraft(d=>({...d,linkType:e.target.value,linkId:'',eventField:'updated',eventCondition:'changed',eventValue:''}))}>{Object.entries(reminderLinks).filter(([k])=>draft.trigger==='time'||k!=='none').map(([v,t])=><option key={v} value={v}>{t}</option>)}{draft.trigger==='event'&&draft.linkType==='none'&&<option value="none">فرایند را انتخاب کنید</option>}</select></label>
 {draft.linkType!=='none'&&<><label className="field">جست‌وجوی پرونده یا پروژه<NumberInput fieldKey={"query"} value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="field">پرونده یا پروژهٔ موردنظر<select required value={draft.linkId} onChange={e=>setDraft(d=>({...d,linkId:e.target.value,eventField:'updated',eventCondition:'changed',eventValue:''}))}><option value="">انتخاب کنید</option>{links.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>{limited&&<p>فهرست محدود است؛ جست‌وجو را دقیق‌تر کنید.</p>}{!links.length&&<p>پرونده‌ای با دسترسی شما و این عبارت پیدا نشد.</p>}</>}
 {draft.trigger==='event'&&selected&&<><label className="field">نقطهٔ موردنظر در فرایند<select value={draft.eventField} onChange={e=>setDraft(d=>({...d,eventField:e.target.value,eventCondition:'changed',eventValue:''}))}>{Object.entries(selected.fields).map(([v,f]:any)=><option key={v} value={v}>{f.label}</option>)}</select></label><label className="field">شرط رخداد<select value={draft.eventCondition} onChange={e=>change('eventCondition',e.target.value)}>{Object.entries(reminderConditions).filter(([k])=>k==='changed'||draft.eventField!=='updated'&&!draft.eventField.endsWith('At')).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>{draft.eventCondition==='equals'&&<label className="field">مرحلهٔ مقصد<select required value={draft.eventValue} onChange={e=>change('eventValue',e.target.value)}><option value="">انتخاب کنید</option>{Object.entries(field?.options||{}).map(([v,t]:any)=><option key={v} value={v}>{t}</option>)}</select></label>}<p>این شرط برای تغییرات بعد از ذخیره است. اگر پرونده هم‌اکنون در مرحلهٔ مقصد باشد، صرف ذخیره اعلان ایجاد نمی‌کند.</p></>}
 <SolarDate label={draft.trigger==='time'?'تاریخ یادآوری':'اگر رویداد اتفاق نیفتاد، تاریخ پیگیری'} required={draft.trigger==='time'} value={draft.day} onChange={v=>change('day',v)}/><label className="field">ساعت به وقت ایران<input type="time" required={!!draft.day||draft.trigger==='time'} value={draft.time} onChange={e=>change('time',e.target.value)}/></label>{draft.trigger==='event'&&draft.day&&<button data-pair-open="reminders-panel:962f955d944d" type="button" onClick={()=>change('day','')}>حذف موعد پیگیری</button>}
 <button type="submit" disabled={draft.delivery==='other'&&!draft.recipientId||draft.trigger==='event'&&(!selected||!field)}>{busy?'در حال ثبت…':editing?'ذخیره تغییرات':draft.delivery==='other'?'تأیید و ثبت ارجاع مشروط':'ثبت یادآور'}</button>{editing&&<button data-pair-open="reminders-panel:9149d804a09e" type="button" onClick={()=>{setEditing(null);setDraft(blank());}}>انصراف از ویرایش</button>}</fieldset></form>
 <hr/><label><input type="checkbox" checked={showClosed} onChange={e=>setShowClosed(e.target.checked)}/> نمایش انجام‌شده‌ها و لغوشده‌ها</label><RefreshButton retry={!!error} type="button" onRefresh={refresh} />
 {rows.filter(r=>showClosed||r.data.state==='active'||r.data.alerts.some((a:any)=>!a.readAt)).map(r=><article data-pair-row={JSON.stringify(r.id)} key={r.id} className="panel" style={{marginTop:12}}><h3>{r.data.title}</h3><p style={{whiteSpace:'pre-wrap'}}>{r.data.notes}</p><p>{reminderTriggers[r.data.trigger]} · {display(r.data.dueAt)}</p>{r.data.linkType!=='none'&&<p>{reminderLinks[r.data.linkType]} · {r.data.linkAvailable?r.data.linkLabel:'دسترسی به پرونده مرتبط اکنون در دسترس نیست'}</p>}{r.data.trigger==='event'&&<p>{reminderFields[r.data.eventField]} · {reminderConditions[r.data.eventCondition]}{r.data.eventCondition==='equals'?': '+r.data.eventValueLabel:''}</p>}{r.data.alerts.map((a:any)=><p key={a.key} role={a.readAt?undefined:'status'}>{a.kind==='result'?'وضعیت کار ارجاع‌شده: '+(inboxStates[a.state]||a.state):a.kind==='delegation_blocked'?'ارجاع متوقف است؛ وضعیت مسئول و دسترسی را بررسی کنید.':a.kind==='event'?'رویداد موردنظر ثبت شد؛ اکنون پیگیری کنید.':a.kind==='followup'?'موعد پیگیری رسیده؛ وقوع رویداد هنوز تأیید نشده است.':'زمان یادآوری رسیده است.'} {display(a.at)}{a.readAt?' — خوانده‌شده':''}</p>)}{r.data.delegation&&<div className="notice"><p>مسئول: {r.data.delegation.recipientName} · {reminderDelegationKinds[r.data.delegation.kind]}</p><p>{r.data.delegation.threadId?'ارجاع شد · '+(inboxStates[r.data.delegation.state]||'در صندوق کاری'):r.data.state!=='active'?'این ارجاع پیش از ارسال بسته شد':r.data.delegation.blockedReason||'منتظر زمان یا رویداد؛ هنوز ارسال نشده است'}</p>{r.data.delegation.kind==='request'&&<p>مهلت انجام: {r.data.delegation.hours} ساعت پس از ارجاع</p>}{r.data.delegation.threadId&&onOpenThread&&<button type="button" onClick={()=>onOpenThread(r.data.delegation.threadId)}>گفت‌وگو و پیگیری نتیجه</button>}</div>}<p>{r.data.state==='done' ?'انجام‌شده':r.data.state==='cancelled'?'لغوشده':'فعال'}</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{r.data.alerts.some((a:any)=>!a.readAt)&&<button disabled={busy} onClick={()=>void apply({mode:'seen',reminderId:r.id,revision:r.revision})}>خواندم</button>}{r.data.state==='active'&&!r.data.delegation?.threadId&&<><button disabled={busy} onClick={()=>edit(r)}>ویرایش / تغییر زمان</button><button disabled={busy} onClick={()=>void apply({mode:'done',reminderId:r.id,revision:r.revision})}>انجام شد</button><button disabled={busy} onClick={()=>void apply({mode:'cancel',reminderId:r.id,revision:r.revision})}>لغو یادآور</button></>}</div></article>)}{!rows.length&&<p>هنوز یادآوری ثبت نکرده‌اید.</p>}</section>;
}
export function ReminderNotifier({accountId,onOpen}:{accountId:string;onOpen:()=>void}){
 const [count,setCount]=useState(0);
 useEffect(()=>{
  let alive=true,running=false,blocked=false,nextCheck=0;
  const c=new AbortController();setCount(0);
  async function check(){
   if(!alive||running||blocked||document.hidden||Date.now()<nextCheck)return;
   running=true;nextCheck=Date.now()+60000;
   try{
    await request(accountId,'/api/reminders/check',{},c.signal);
    if(!alive)return;
    const d=await request(accountId,'/api/reminders',undefined,c.signal);
    if(alive){
        if(d.fleetAlerts)window.dispatchEvent(new CustomEvent('fleet-alerts',{detail:{accountId,fleetAlerts:d.fleetAlerts||[],fleetMore:d.fleetMore}}));
        const count=(d.fleetAlerts||[]).filter((a:FleetAlert)=>!seenFleet(accountId,a)).length;
        setCount(d.reminders.reduce((n:number,r:any)=>n+(r.data.alerts||[]).filter((a:any)=>!a.readAt).length,count));
      }
   }catch(e){
    if(alive&&e instanceof ReminderRequestError&&([401,403].includes(e.status)||e.accountChanged)){blocked=true;setCount(0);}
    // A background failure is not a reminder. The reminder page owns error/retry UI.
   }finally{running=false;}
  }
  const changed=()=>{blocked=false;nextCheck=0;void check();};
  void check();const timer=setInterval(check,60000);
  window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);window.addEventListener('nafasyar-reminders-changed',changed);
  return()=>{alive=false;c.abort();clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);window.removeEventListener('nafasyar-reminders-changed',changed);};
 },[accountId]);
 return count>0?<button type="button" onClick={onOpen} className="notice fleet-notifier" style={{position:'fixed',top:90,left:16,zIndex:40}}>{count.toLocaleString('fa-IR')+' یادآوری برای شما'}</button>:null;
}
