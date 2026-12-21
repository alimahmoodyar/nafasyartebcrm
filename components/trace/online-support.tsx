'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Headphones,Download,Monitor,RefreshCw,X} from 'lucide-react';
import {SupportPeer,bridge,type Mode,type Session,type Snapshot,type Person} from './support-peer';
import './online-support.css';

const modeText=(mode:Mode)=>mode==='view'?'مشاهدهٔ پنجره':'کنترل رایانه';
const managerTitle=(name:string)=>name==='مدیر سامانه'?name:name+' · مدیر سامانه';
const date=(t:number)=>new Date(t).toLocaleString('fa-IR',{timeZone:'Asia/Tehran',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const initial:Snapshot={current:null,people:[],history:[],queue:[],now:0};
const states:Record<string,string>={waiting:'در انتظار مدیر سامانه',invited:'در انتظار اجازهٔ همکار',joining:'در حال برقراری اتصال',active:'جلسه برقرار است',declined:'رد شد',ended:'پایان یافت',expired:'مهلت تمام شد'};
const problem='ارتباط با پشتیبانی برقرار نشد. دوباره تلاش کنید.';
const endpoint='/api/online-support';

export function OnlineSupport({account,manager}:{account:string;manager:boolean}){
 const [view,setView]=useState(initial),[open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [mode,setMode]=useState<Mode>('view'),[reason,setReason]=useState(''),[area,setArea]=useState('');
 const [search,setSearch]=useState(''),[chosen,choose]=useState<Person|null>(null),[tab,setTab]=useState('main');
 const [version,setVersion]=useState(''),[checked,setChecked]=useState(false),[error,setError]=useState(''),[info,setInfo]=useState('');
 const [video,setVideo]=useState<MediaStream|null>(null),[revision,reload]=useState(0);
 const client=useRef(''),peer=useRef<SupportPeer|null>(null),generation=useRef(0),query=useRef(''),dialog=useRef<HTMLDialogElement>(null);
 const current=view.current,queue=view.queue,agentFlag='support-agent-'+account;
 const api=useCallback(async(action:string,fields:Record<string,string>={})=>{
  if(!client.current)client.current=crypto.randomUUID();
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
   body:JSON.stringify({action,...fields,account,client:client.current}),signal:AbortSignal.timeout(9000),keepalive:action==='end'});
  const data=await response.json() as Snapshot&{error?:string};
  if(!response.ok)throw Error(data.error||problem);
  return data;
 },[account]);
 const refresh=useCallback(()=>reload(v=>v+1),[]);
 const detect=useCallback(async()=>{
  let found='';
  try{found=(await bridge('status')).version||'';}catch{}
  setChecked(true);setVersion(found);
  try{if(found)localStorage.setItem(agentFlag,'1');}catch{}
  return found;
 },[agentFlag]);
 const clear=useCallback(()=>{
  generation.current++;peer.current?.close();peer.current=null;setVideo(null);
 },[]);
 const stop=useCallback(async(id:string,why='',decline=false)=>{
  clear();setBusy(true);setError('');setInfo(why);
  try{await api(decline?'decline':'end',{id});}
  catch(e){setError((e as Error).message);}
  finally{setView(prev=>({...prev,current:null}));setBusy(false);refresh();}
 },[api,clear,refresh]);
 const connect=useCallback((session:Session)=>{
  try{
   const instance=new SupportPeer(session,manager,api,setVideo,(message,decline)=>{
    setOpen(true);void stop(session.id,message,decline);
   });
   peer.current=instance;
   if(!manager){setOpen(false);void instance.start();}
   refresh();
  }catch{void stop(session.id,'اتصال مستقیم در این مرورگر در دسترس نیست.');}
 },[manager,api,refresh,stop]);
 useEffect(()=>{
  const display=()=>{setOpen(true);setTab('main');refresh();};
  const resume=()=>{if(!document.hidden&&!peer.current)refresh();};
  const leave=()=>{const id=peer.current?.session.id;clear();if(id)void api('end',{id}).catch(()=>{});};
  window.addEventListener('hamnafas-support',display);window.addEventListener('pagehide',leave);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',resume);
  return()=>{window.removeEventListener('hamnafas-support',display);window.removeEventListener('pagehide',leave);window.removeEventListener('pageshow',refresh);document.removeEventListener('visibilitychange',resume);leave();};
 },[api,clear,refresh]);
 useEffect(()=>{
  if(!open)return;
  const d=dialog.current;d?.showModal();void detect();
  return()=>d?.close();
 },[open,detect]);
 useEffect(()=>{
  if(busy)return;
  let cancelled=false,timer=0;
  const seq=generation.current;
  const valid=()=>!cancelled&&seq===generation.current;
  async function poll(){
   if(document.hidden&&!peer.current&&!open&&!current?.id)return;
   let delay=manager?30000:45000;
   try{
    if(peer.current){
     const result=await peer.current.update();
     if(!valid()||!result)return;
     setView(prev=>({...prev,current:result}));delay=result.state==='active'?6000:1300;
    }else{
     let data:Snapshot;
     if(!manager&&(Date.now()-lastPresence>60000||version!==lastVersion||!open)){
      let tag=version;
      if(!open){try{if(localStorage.getItem(agentFlag))tag=await detect();}catch{}}
      if(!valid())return;
      data=await api('pulse',{version:tag});lastPresence=Date.now();lastVersion=tag;
      if(open&&valid())data=await api('panel');
     }else data=await api(open?'panel':'pulse',{search:query.current});
     if(!valid())return;
     setView(prev=>({...prev,...data}));setError('');
     const active=data.current;
     if(active?.here&&manager&&active.state==='joining'){connect(active);return;}
     if(active)delay=active.state==='waiting'?6000:2200;
     else if(open)delay=10000;
    }
   }catch(e){if(valid()&&open)setError((e as Error).message||problem);delay=45000;}
   if(valid())timer=window.setTimeout(poll,delay);
  }
  let lastPresence=0,lastVersion='';
  timer=window.setTimeout(poll,70);
  return()=>{cancelled=true;clearTimeout(timer);};
 },[api,open,manager,busy,version,agentFlag,detect,revision,connect,current?.id]);
 async function send(person?:Person,request?:Session){
  if(busy)return;
  generation.current++;setBusy(true);setError('');setInfo('');
  try{
   const {current}=await api(manager?'invite':'request',{member:request?.member||person?.account||account,mode:request?.mode||mode,area:request?.area||area,reason:request?.reason||reason,id:request?.id||''});
   setView(v=>({...v,current,queue:v.queue.filter(x=>x.id!==current?.id)}));setReason('');setArea('');choose(null);setTab('main');
  }catch(e){setInfo((e as Error).message||problem);}
  finally{setBusy(false);refresh();}
 }
 const title=manager?'مرکز پشتیبانی':'پشتیبانی آنلاین';
 const actionForm=(!manager||chosen)&&!current&&<form onSubmit={e=>{e.preventDefault();void send(chosen||undefined);}}>
  {chosen&&<div className="hs-row"><strong>دعوت از {chosen.label}</strong><button type="button" onClick={()=>choose(null)}>انصراف</button></div>}
  <label>بخش مربوط به مشکل<input maxLength={70} value={area} onChange={e=>setArea(e.target.value)} placeholder="مثلاً انبار یا ایستگاه پروگرام"/></label>
  <label>شرح درخواست<textarea required rows={2} maxLength={240} placeholder="مشکل را کوتاه بنویسید. رمز یا اطلاعات خصوصی وارد نکنید." value={reason} onChange={e=>setReason(e.target.value)}/></label>
  <div className="hs-row">{(['view','control'] as Mode[]).map(m=><button type="button" aria-pressed={mode===m} key={m} onClick={()=>setMode(m)}>{modeText(m)}</button>)}</div>
  <small>{mode==='view'?'فقط پنجره یا زبانه‌ای که همکار انتخاب می‌کند دیده می‌شود.':'کنترل ماوس و صفحه‌کلید و دیدن کل دسکتاپ به واسط ویندوز روی هر دو رایانه و اجازهٔ همکار نیاز دارد.'}</small>
  <button className="hs-go" disabled={busy||!reason.trim()||(mode==='control'&&!version)}>{manager?'ارسال دعوت':'ارسال درخواست به مدیر سامانه'}</button>
 </form>;
 const online=(p:Person)=>view.now-p.seen<130000;
 const badge=current?(current.state==='invited'&&!manager?'دعوت از طرف '+managerTitle(current.helper_name):states[current.state]+(current.state==='active'?' · '+(manager?current.member_name:current.helper_name):'')):queue.length?queue.length.toLocaleString('fa-IR')+' درخواست پشتیبانی':'';
 if(typeof document==='undefined'||(!open&&!badge))return null;
 return createPortal(<>
  {!open&&badge&&<div className="hs-support hs-badge" dir="rtl" role="status">
   <button className="hs-go" onClick={()=>{setOpen(true);setTab('main');}}><Headphones size={18}/>{badge}</button>
   {current&&(peer.current||current.state==='active')&&<button className="hs-stop" onClick={()=>void stop(current.id)}>قطع جلسه</button>}
  </div>}
  {open&&<dialog dir="rtl" className="hs-support" ref={dialog} onCancel={()=>setOpen(false)} aria-label={title}>
   <header className="hs-row"><Headphones/><strong>{title}</strong><button aria-label="تازه‌سازی" onClick={refresh}><RefreshCw size={17}/></button><button aria-label="بستن پنل" onClick={()=>setOpen(false)}><X size={18}/></button></header>
   <div className="hs-body">
    {error&&<p role="alert">{error}</p>}{info&&<p role="status">{info}</p>}
    {current&&<section className="hs-current">
     <strong>{manager?current.member_name:current.helper_name?managerTitle(current.helper_name):'درخواست شما'}</strong>
     <p>{modeText(current.mode)} · {states[current.state]}{!current.here&&' · در پنجرهٔ دیگر'}</p>
     <p>{current.area&&current.area+' · '}{current.reason}</p>
     {video&&<><video controls={false} autoPlay muted playsInline ref={el=>{if(el&&el.srcObject!==video)el.srcObject=video;}}/><button onClick={()=>void dialog.current?.querySelector('video')?.requestFullscreen?.().catch(()=>setInfo('نمایش تمام‌صفحه در دسترس نیست.'))}>نمایش تمام‌صفحه</button></>}
     {current.mode==='control'&&current.state==='active'&&<small>جلسه در پنجرهٔ مستقل ویندوز باز است.</small>}
     {!manager&&current.state==='invited'&&current.here&&!peer.current?<><p>{current.mode==='view'?'پنجرهٔ مورد نظر را در مرورگر انتخاب کنید. صدا و کنترل رایانه به اشتراک گذاشته نمی‌شود.':'مدیر تمام صفحه را می‌بیند و با ماوس و صفحه‌کلید کار می‌کند. اجازه را در پنجرهٔ ویندوز تأیید کنید.'}</p>
      <div className="hs-row"><button className="hs-go" disabled={busy||(current.mode==='control'&&!version)} onClick={()=>connect(current)}>{current.mode==='view'?'انتخاب پنجره':'بررسی در ویندوز'}</button>
      <button onClick={()=>void stop(current.id,'درخواست را رد کردید.',true)}>رد درخواست</button></div></>:
      <button className="hs-stop" disabled={busy} onClick={()=>void stop(current.id)}>{current.state==='waiting'||current.state==='invited'?'لغو درخواست':'قطع جلسه'}</button>}
    </section>}
    <nav className="hs-row">{[['main',manager?'درخواست‌ها':'درخواست من'],...(manager?[['people','همکاران']]:[]),['history','سوابق']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    {tab==='main'&&(manager?<section>
     {!queue.length&&<p>درخواستی در صف نیست.</p>}
     {queue.map(s=><article key={s.id}>
      <div className="hs-row"><strong>{s.member_name}</strong><small>{date(s.created)}</small></div>
      <p>{s.area&&s.area+' · '}{s.reason}</p>
      <div className="hs-row">{modeText(s.mode)}<button className="hs-go" disabled={busy||!!current||(s.mode==='control'&&!version)} onClick={()=>void send(undefined,s)}>رسیدگی و درخواست اجازه</button></div>
     </article>)}
    </section>:actionForm)}
    {manager&&tab==='people'&&(chosen?actionForm:<section>
     <form className="hs-row" onSubmit={e=>{e.preventDefault();query.current=search;refresh();}}><input aria-label="نام همکار" placeholder="نام همکار" maxLength={64} value={search} onChange={e=>setSearch(e.target.value)}/><button>جست‌وجو</button></form>
     <small>تا ۴۰ حساب اخیر · وضعیت واسط از آخرین بررسی رایانه گزارش می‌شود.</small>
     {view.people.map(p=><article key={p.account}>
      <div className="hs-row"><strong>{p.label}</strong><span>{online(p)?'آنلاین':date(p.seen)}</span>
       <button disabled={busy||!online(p)||!!current} onClick={()=>{choose(p);setMode('view');}}>دعوت</button></div>
      <small>{online(p)&&p.version?'واسط ویندوز '+p.version:'وضعیت واسط نامشخص'}</small>
      <details><summary>نقش‌ها و دسترسی‌ها</summary>
       <p>نقش‌های ثبت‌شده · {p.profile.roles.join('، ')||'اعلام نشده'}</p>
       <p>مشاهده · {p.profile.read.join('، ')||'—'}</p><p>ویرایش · {p.profile.write.join('، ')||'—'}</p>
      </details>
     </article>)}
    </section>)}
    {tab==='history'&&<section><small>۲۵ جلسهٔ اخیر · به وقت تهران · بدون ضبط تصویر و صدا</small>
     {!view.history.length&&<p>سابقه‌ای وجود ندارد.</p>}
     {view.history.map(s=><article key={s.id}><strong>{manager?s.member_name:s.helper_name||'درخواست من'} · {modeText(s.mode)}</strong>
      <p>{s.area} {states[s.state]} · {s.connected?'وصل شد':'بدون اتصال'}</p><small>{date(s.created)} تا {date(s.closed)}</small></article>)}
    </section>}
    <footer><div className="hs-row"><Monitor size={18}/><strong>واسط ویندوز</strong><span>{version?'نسخهٔ '+version:checked?'شناسایی نشد':'در حال بررسی'}</span></div>
     {!version&&<small>برای دیدن پنجره نیازی به نصب نیست. برای کنترل رایانه، واسط را روی هر دو سیستم اجرا کنید و دسترسی مرورگر به شبکهٔ محلی را بررسی کنید.</small>}
     <div className="hs-row">{!version&&<a href="/online-support/HamNafasSupport-1.0.0.exe" download><Download size={16}/> دریافت واسط ۶۴ بیتی</a>}<button onClick={()=>void detect()}>بررسی دوباره</button></div>
    </footer>
   </div>
  </dialog>}
 </>,document.body);
}
