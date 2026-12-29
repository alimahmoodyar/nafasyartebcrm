'use client';
import {Trash2,RefreshCw,Activity} from 'lucide-react';
import {StationVersion,SwdStatus} from './station-version';
import {useEffect,useRef,useState} from 'react';
import {localDay,parseCalendarDay,persianDigits,solarDateText} from '@/lib/persian-date';
import {probeSensor,type SensorLink} from './oxygen-connection';
import './oxygen83.css';
import {OxygenHealthPanel} from './oxygen-health-panel';
import './oxygen-health.css';

type Role='admin'|'technical'|'board-operator';
type Channel='production'|'lab';
type TestResult={verdict:'pass'|'fail'|'review';by:string;at:string;uid:string;note:string};
type Version={test?:TestResult;id:string;name:string;version:string;hash:string;eligible?:boolean};
type Policy={revision:number;production:Version|null;lab:Version[]};
type Item={report?:TestResult;canReport?:boolean;hash:string;id:number;uid:string;version:string;channel:Channel;by:string;at:string;op:string;status:string;gain?:number;points?:number[];detail?:string};
type Catalog={items:Version[];policy:Policy;more:boolean};
const names={production:'تولید',lab:'آزمایشی'};
const actions:Record<string,string>={install213:'نصب روی تراشهٔ خام',auto213:'کالیبراسیون خودکار',redo213:'کالیبراسیون مجدد',erase213:'پاک‌سازی و نصب',approve:'فعال‌سازی',revoke:'لغو مجوز',connect:'اتصال',program:'پروگرام',reflash:'پاک‌کردن کامل و پروگرام مجدد',capture:'ثبت موقت',gain:'تغییر ضریب',finish:'ثبت نهایی'};
const results:Record<string,string>={ok:'موفق',failed:'ناموفق',partial:'فقط سه نقطه تأیید شد',unknown:'نیاز به بررسی'};
const fmt=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
const endpoint='/api/board-station/oxygen/managed';
const err=(e:unknown)=>e instanceof Error?e.message:'وضعیت را دوباره بررسی کنید.';
async function api<T>(role:Role,q='',payload?:object):Promise<T>{
 const res=await fetch(endpoint+'?role='+role+q,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(16000),
  ...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,role})}:{})});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data)throw Error((data as {error?:string}|null)?.error||'پاسخ هم‌نفس تأیید نشد. دوباره بررسی کنید.');
 return data as T;
}
function Pager({page,move,more}:{page:number;move:(p:number)=>void;more:boolean}){
 return more||page>0?<div className="ox-row"><button className="btn" disabled={!page} onClick={()=>move(page-1)}>قبلی</button>
 <span>صفحه {page+1}</span><button className="btn" disabled={!more} onClick={()=>move(page+1)}>بعدی</button></div>:null;
}
const verdicts={pass:'قبول',fail:'رد',review:'نیاز به بررسی'};
function Result({value}:{value:TestResult}){
 return <p>آزمون · <strong>{verdicts[value.verdict]}</strong> · {value.by} · {fmt.format(new Date(value.at))} · <bdi>{value.uid}</bdi> {value.note}</p>;
}
function TestForm({job,done}:{job:Item;done:()=>void}){
 const [note,type]=useState(''),[verdict,pick]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('');
 async function submit(){
  if(!verdict||busy)return;
  lock(true);warn('');
  try{
   await api('board-operator','',{action:'report',job:job.id,uid:job.uid,hash:job.hash,verdict,note});
   done();
  }catch(e){warn(err(e))}finally{lock(false)}
 }
 return <div className="ox-row"><select aria-label="نتیجهٔ آزمون سنسور" value={verdict} onChange={e=>pick(e.target.value)}>
 <option value="">نتیجهٔ آزمون را انتخاب کنید</option>
 {Object.entries(verdicts).map(([v,s])=><option key={v} value={v}>{s}</option>)}</select>
 <input placeholder="توضیح آزمون" aria-label="توضیح آزمون" maxLength={400} value={note} onChange={e=>type(e.target.value)}/>
 <button className="btn" disabled={busy||!verdict||verdict!=='pass'&&!note.trim()} onClick={submit}>ثبت نتیجهٔ آزمون</button>
 {error&&<p role="alert">{error}</p>}</div>;
}
const metrics=[['sensors','کل سنسورها'],['programmed','پروگرام موفق'],['failed','پروگرام ناموفق'],['calibrated','کالیبره‌شده'],['unfinished','نیمه‌کاره']] as const;
type Counts=Record<typeof metrics[number][0],number>;
type SummaryPage={items:(Counts&{day:string;name:string})[];totals?:Counts;more:boolean};
const faDay=new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeZone:'Asia/Tehran'});
function OxygenSummary(){
 const today=localDay(),initial=persianDigits(solarDateText(today));
 const [open,toggle]=useState(false),[from,start]=useState(initial),[to,end]=useState(initial),[operator,type]=useState('');
 const [query,apply]=useState({from:today,to:today,operator}),[page,move]=useState(0);
 const [data,set]=useState<SummaryPage>(),[error,warn]=useState('');
 useEffect(()=>{
  if(!open)return;
  let active=true;set(undefined);warn('');
  api<SummaryPage>('admin','&summary=1&'+new URLSearchParams({...query,offset:String(19*page)}))
   .then(x=>{if(active)set(x)}).catch(e=>{if(active)warn(err(e))});
  return ()=>{active=false};
 },[open,page,query]);
 return <details className="ox83 ox-production" onToggle={e=>toggle(e.currentTarget.open)}>
  <summary>گزارش تولید سنسور اکسیژن</summary>
  <form onSubmit={e=>{e.preventDefault();
   const a=parseCalendarDay(from),b=parseCalendarDay(to);
   if(!a||!b||a>b){warn('تاریخ شروع و پایان را به ترتیب وارد کنید. نمونه ۱۴۰۵/۱۰/۰۸');return}
   move(0);apply({from:a,to:b,operator:operator.trim()})}}>
   <label>از تاریخ شمسی<input placeholder="۱۴۰۵/۱۰/۰۱" dir="ltr" required value={from} onChange={e=>start(e.target.value)}/></label>
   <label>تا تاریخ شمسی<input placeholder="۱۴۰۵/۱۰/۰۸" dir="ltr" required value={to} onChange={e=>end(e.target.value)}/></label>
   <label>اپراتور<input placeholder="همهٔ اپراتورها" maxLength={120} value={operator} onChange={e=>type(e.target.value)}/></label>
   <button type="submit" className="btn primary">نمایش گزارش</button>
  </form>
  <p>{faDay.format(new Date(query.from))} تا {faDay.format(new Date(query.to))} · به وقت تهران · {query.operator||'همهٔ اپراتورها'}</p>
  {error?<p role="alert">{error}</p>:!data?<p role="status">در حال دریافت گزارش…</p>:<>
   {data.totals&&<div className="ox-counts">{metrics.map(([k,label])=><div key={k}><span>{label}</span><strong>{data.totals![k].toLocaleString('fa-IR')}</strong></div>)}</div>}
   {data.items.length?<table><thead><tr><th>روز و اپراتور</th>{metrics.map(([k,label])=><th key={k}>{label}</th>)}</tr></thead>
    <tbody>{data.items.map((row,i)=><tr key={i}><th scope="row">{row.name}<small>{faDay.format(new Date(row.day))}</small></th>
     {metrics.map(([k,label])=><td key={k}><span>{label}</span>{row[k].toLocaleString('fa-IR')}</td>)}</tr>)}</tbody></table>
    :<p>در این بازه سابقه‌ای با این مشخصات نرسیده است.</p>}
   <Pager page={page} move={move} more={data.more}/>
  </>}
  <small>هر شناسه در هر ستون یک بار شمرده می‌شود. نیمه‌کاره یعنی آخرین وضعیت در این بازه هنوز به تأیید کالیبراسیون نرسیده و شکست قطعی پروگرام هم ثبت نشده است.</small>
  <small>گزارش فقط شامل نتایج رسیده است. برای عملیات آفلاین زمان رایانهٔ ایستگاه و برای سوابق قبلی زمان ثبت سرور ملاک است. نصب‌های قدیمی بدون رسید جداگانه در آمار پروگرام نمی‌آیند.</small>
 </details>;
}
export function OxygenHistory({role}:{role:Role}){
 const [open,toggle]=useState(false),[query,type]=useState(''),[uid,search]=useState(''),[page,move]=useState(0),[tick,refresh]=useState(0);
 const [data,set]=useState<{items:Item[];more:boolean}>(),[error,warn]=useState('');
 useEffect(()=>{
  if(!open)return;
  let active=true;set(undefined);warn('');
  api<{items:Item[];more:boolean}>(role,'&history=1&uid='+encodeURIComponent(uid)+'&offset='+page*20)
   .then(x=>{if(active)set(x)}).catch(e=>{if(active)warn(err(e))});
  return ()=>{active=false};
 },[open,page,role,uid,tick]);
 return <>{role==='admin'&&<OxygenSummary/>}<details className="ox83" onToggle={e=>toggle(e.currentTarget.open)}><summary>سوابق سنسور اکسیژن</summary>
 <div className="ox-row"><input dir="ltr" aria-label="شناسه کامل سنسور" placeholder="شناسه کامل سنسور" value={query} onChange={e=>type(e.target.value)}/>
 <button className="btn" onClick={()=>{move(0);search(query.trim().toLowerCase());refresh(tick+1)}}>جست‌وجو و به‌روزرسانی</button></div>
 {error?<p role="alert">{error}</p>:!data?<p>در حال دریافت…</p>:<>
 {!data.items.length&&<p>سابقه‌ای پیدا نشد.</p>}
 {data.items.map(v=><article key={v.id}><div className="ox-row"><strong>{actions[v.op]} · {names[v.channel]} · <bdi>{v.version}</bdi></strong>
 <bdi>{v.uid}</bdi><span>{v.by} · {fmt.format(new Date(v.at))}</span></div>
 <div>{results[v.status]||v.status} {v.points&&<> · شاهدها <bdi>{v.points.map(n=>(n/100).toFixed(2)).join(' / ')}</bdi></>}
 {v.gain!=null&&<> · ضریب {(v.gain/10).toFixed(1)}</>}</div><small>{v.detail}</small>
 {v.report?<Result value={v.report}/>:v.canReport?<TestForm job={v} done={()=>refresh(tick+1)}/>:null}</article>)}
 <Pager page={page} move={move} more={data.more}/></>}</details></>;
}
export function OxygenPolicy({role,channel}:{role:'admin'|'technical';channel:Channel}){
 const [open,toggle]=useState(false),[page,move]=useState(0),[tick,refresh]=useState(0),[data,set]=useState<Catalog>();
 const [busy,lock]=useState(false),[error,warn]=useState(''),[note,notify]=useState('');
 useEffect(()=>{
  if(!open)return;
  let active=true;set(undefined);warn('');
  api<Catalog>(role,'&offset='+page*20).then(v=>{if(active)set(v)}).catch(e=>{if(active)warn(err(e))});
  return ()=>{active=false};
 },[role,channel,open,tick,page]);
 const picked=channel==='lab'?data?.policy.lab||[]:data?.policy.production?[data.policy.production]:[];
 async function choose(v:Version,active:boolean){
  if(!data||busy)return;
  const title=(active?'لغو مجوز ':'فعال‌سازی ')+names[channel]+' سنسور '+v.version;
  if(!window.confirm(title+'\n'+v.name+'\nSHA256  '+v.hash+(channel==='production'&&!active?'\nسازگاری و آزمون این نسخه را برای تولید تأیید می‌کنم. نسخهٔ قبلی جایگزین می‌شود.':'')))return;
  lock(true);warn('');notify('');
  try{
   await api(role,'',{action:active?'revoke':'approve',channel,id:v.id,hash:v.hash,revision:data.policy.revision,confirm:true});
   notify(title+' ثبت شد.');refresh(tick+1);
  }catch(e){warn(err(e))}finally{lock(false)}
 }
 return <details className="ox83" onToggle={e=>toggle(e.currentTarget.open)}><summary>سنسور اکسیژن · {names[channel]} · <bdi>O2-K6T6</bdi></summary>
 <p>در بانک برنامه‌ها مدل <bdi>O2-K6T6</bdi> و برد <bdi>STM32F030K6</bdi> را وارد کنید. {channel==='lab'?'چند نسخه می‌توانند مجوز آزمون داشته باشند.':'فقط یک نسخهٔ فعال برای تولید نگه داشته می‌شود.'}</p>
 {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
 <button type="button" className="btn" disabled={busy} onClick={()=>refresh(tick+1)}>تازه‌سازی سنسورها</button>
 {data&&<><p>فعال · {picked.map(v=>v.version).join('، ')||'هیچ نسخه‌ای فعال نیست'}</p>
 {[...picked,...data.items.filter(v=>!picked.some(a=>a.id===v.id&&a.hash===v.hash))].map(v=>{
  const active=picked.includes(v),test=data.items.find(x=>x.id===v.id&&x.hash===v.hash)?.test;
  return <article key={v.id+v.hash} className="ox-row"><div><strong><bdi>{v.version}</bdi> · {v.name}</strong>
   <small dir="ltr">{v.hash||'فایل HEX ندارد'}</small>
   {test?<><small>آخرین نتیجهٔ ثبت‌شده</small><Result value={test}/></>:channel==='production'&&v.eligible&&v.version!=='R2.1'&&<small>نتیجه را در سوابق سنسور بررسی کنید.</small>}</div>
   {active||v.eligible&&(channel==='lab'||v.version!=='R2.1')?<button className={'btn '+(active?'':'primary')} disabled={busy}
    onClick={()=>choose(v,active)}>{active?'لغو مجوز':channel==='lab'?'فعال‌سازی آزمایشی':'تأیید برای تولید'}</button>:<span>ناسازگار با این مسیر</span>}</article>
 })}<Pager page={page} move={move} more={data.more}/></>}
 </details>;
}
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(x:number)=>clamp(x)**2*(3-2*clamp(x));
function thermal(t:number){
 const c=Math.max(t,9.8),d=28.6-c;
 return (1-smooth((c-25)/2.9))*d*(.38998638555803977-.0076018680669473135*d+.1183*Math.max(0,c-21));
}
const ordered=(b:number[])=>b[6]===7&&b[23]<b[29]&&b[29]<b[35]&&(b[25]|0)<(b[31]|0)&&(b[31]|0)<(b[37]|0);
const model=(b:number[])=>b[5]>0&&!b[6]&&(b[47]>>>31)===1&&(b[38]&2047)>=900&&(b[38]&2047)<=1100;
const scaled=(x:number,g:number)=>Math.min(98,Math.round((20.8+(x-20.8)*g/1000)*10)/10);
const stamp=(b:number[])=>[...b.slice(2,8),...b.slice(20,38),b[6]===7?b[38]:b[38]&2047,...b.slice(43,46)].join(',');
class Preview {
 raw:number[]=[];seq=0;key='';est?:number;
 push(b:number[]){
  const key=stamp(b);
  if(this.key!==key||b[8]<=this.seq||b[8]-this.seq>4){this.est=undefined;this.raw=[]}
  this.key=key;this.seq=b[8];
  if(b[9]&35||!b[44]&&!b[45]){this.est=undefined;this.raw=[];return}
  if(model(b))return (b[38]>>>11)/1000;
  if(!ordered(b))return;
  const t=b[12]/10,edge=(b[10]*b[44]+(b[11]-800)*b[45])/(b[44]+b[45]);
  const x=(edge-1600000/(273+t)+5441)*256,l=x>(b[31]|0)?31:25;
  this.raw.push((b[l-2]+(x-(b[l]|0))*(b[l+4]-b[l-2])/((b[l+6]|0)-(b[l]|0)))/10);
  if(this.raw.length>3)this.raw.shift();
  if(this.raw.length<3)return;
  const m=[...this.raw].sort((a,b)=>a-b)[1];
  let base;
  if(m<208||m>980){this.est=undefined;base=m<208?208:980}
  else{
   const prev=this.est??m,d=m-prev;
   this.est=prev+d*(Math.abs(d)>20?.38:.12);base=Math.round(this.est);
  }
  const q=Math.max(b[23],Math.min(b[35],base*10)),r=q>b[29]?29:23;
  const t0=(b[r-1]+(q-b[r])*(b[r+5]-b[r-1])/(b[r+6]-b[r]))/10;
  return Math.max(20.8,Math.min(98,base/10+smooth((base/10-85)/(3-2*smooth((t-25)/2.9)))*(thermal(t)-thermal(t0))));
 }
}
class LinkFault extends Error{
 constructor(readonly kind:string,message:string){super(message)}
}
type Reply={liveKHz?:number;fault?:string;uid:string;run:string;words:number[];uncertain?:boolean;status?:string;error?:string;detail?:string;sync?:string};
async function bridge(link:SensorLink,action:string,envelope?:string,signal?:AbortSignal){
 const res=await fetch('http://127.0.0.1:18746/hn/',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  signal:signal||AbortSignal.timeout(150000),headers:{'Content-Type':'application/json','X-HamNafas':'1'},
  body:JSON.stringify({run:link.run,action,protocol:'HN-O2-83',envelope})});
 if(!res.ok)throw new LinkFault(res.status===409?'session':'station','پاسخ ایستگاه تأیید نشد. اتصال و سوابق را بررسی کنید.');
 const r:Reply=await res.json();
 if(r.error)throw new LinkFault(r.fault||'station',r.error);
 if(r.uid!==link.chip||r.run!==link.run)throw new LinkFault('identity','شناسهٔ سنسور یا نوبت تغییر کرد.');
 return r;
}
const normalize=(s:string)=>s.trim().replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)%16)).replace(/[٫،,]/g,'.');
const percent=(x?:number)=>x===undefined?'—':x.toFixed(1)+'٪';
const labels=['هوای محیط','نزدیک ۹۰٪','نزدیک ۹۵٪'];
const newMeter=()=>({times:[] as number[],errors:0,reads:0,recovered:0,consecutive:0,speed:0,seq:0,lastFault:''});
type Frame={words:number[];at:number;pred?:number;chart:number[][]};
function Bench({policy,refresh}:{policy:Policy;refresh:()=>void}){
 const channel='production',v=policy.production?.version==='R2.1'?null:policy.production;
 const [diagnostic,diagnose]=useState<SensorLink>(),[online,connect]=useState(true);
 useEffect(()=>{
  const update=()=>connect(navigator.onLine);
  update();window.addEventListener('online',update);window.addEventListener('offline',update);
  return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)};
 },[]);
 const [link,setLink]=useState<SensorLink>(),[busy,lock]=useState(false),[active,start]=useState(false);
 const [note,notify]=useState(''),[error,warn]=useState(''),[frame,set]=useState<Frame>();
 const [values,change]=useState(['','','']),[gain,type]=useState('100.0'),[ok,confirm]=useState(false);
 const monitor=useRef<Promise<void>|null>(null),writing=useRef(false),attempt=useRef(0);
 const [failure,fail]=useState(''),[review,hold]=useState(false),[waiting,awaitFresh]=useState(false);
 const [erase,askErase]=useState(false),[eraseOK,ackErase]=useState(false);
 const [now,tick]=useState(Date.now);
 const meter=useRef(newMeter()),preview=useRef(new Preview()),history=useRef<number[][]>([]);
 const interrupted=useRef<{index:number;reference:number;token:number;generation:number}|null>(null);
 const stats=meter.current,times=stats.times,age=frame?Math.max(0,now-frame.at):0;
 const stale=!!failure||waiting||review||age>1300||!active;
 const rate=times.length>1&&age<1500?((times.length-1)*1000/Math.max(1,times[times.length-1]-times[0])).toFixed(1):'—';
 useEffect(()=>{
  if(!link)return;
  const timer=setInterval(()=>tick(Date.now()),250);
  return ()=>clearInterval(timer);
 },[link]);
 const b=frame?.words,pred=frame?.pred,manual=normalize(gain),g=/^\d{2,3}(\.\d)?$/.test(manual)?Math.round(Number(manual)*10):0;
 const valid=g>=900&&g<=1100;
 const pending=!!b&&ordered(b),saved=!!b&&model(b);
 const ready=!stale&&!busy&&!!b&&b[12]<=500&&!(b[9]&35)&&!b[58]&&b[61]===48;
 const matches=!!b&&values.every((x,j)=>!x.trim()||Number(normalize(x))===b[23+j*6]/100);
 const reason=busy?'در حال بازخوانی از برد':stale?'ثبت تا دریافت نمونهٔ تازه متوقف است.':!b?'در انتظار نمونهٔ زنده':b[6]===7&&!pending?
  (b[23]>=b[29]||b[29]>=b[35]?'شاهدها باید از هوا تا نقطهٔ بالا بیشتر شوند.':
  'سیگنال '+((b[25]|0)>=(b[31]|0)?'هوا و میانی':'میانی و بالا')+' به ترتیب خلوص افزایش نیافته. پس از پایداری، ردیف مربوط را دوباره ثبت کنید.'):
  !pending&&!saved?'سه نقطه را تکمیل کنید.':!matches?'ردیف ویرایش‌شده را ثبت یا پاک کنید.':
  !ready?'دما و ۴۸ نمونهٔ معتبر را بررسی کنید.':pred===undefined?'در حال محاسبهٔ پیش‌نمایش':
  !valid?'ضریب ۹۰ تا ۱۱۰ با یک رقم اعشار وارد کنید.':!(pending&&g===1000)&&(pred<=20.8||pred>=98)?'خلوص قبل از ضریب به کف یا سقف رسیده است.':'';
 function resetLive(){
  meter.current=newMeter();preview.current=new Preview();history.current=[];
  fail('');hold(false);awaitFresh(false);interrupted.current=null;askErase(false);ackErase(false);
 }
 function clear(){
  resetLive();
  attempt.current++;diagnose(undefined);setLink(undefined);start(false);set(undefined);warn('');notify('');change(['','','']);type('100.0');confirm(false);
 }
 async function scan(){
  if(writing.current)return;
  clear();lock(true);const n=attempt.current;
  try{
   const next=await probeSensor(AbortSignal.timeout(33000),true);
   if(n!==attempt.current)return;
   diagnose(next);
   if(!next.chip)throw Error(next.problem||'تراشه شناسایی نشد.');
   if(!next.managed83||!next.agent)throw Error('واسط ایستگاه ۱٫۰٫۱۴ یا جدیدتر را از تنظیمات ایستگاه نصب کنید.');
   if(n===attempt.current)setLink(next);
  }catch(e){
   if(n===attempt.current){
    diagnose(prev=>prev??{bridge:false,usb:false});
    warn(e instanceof Error&&e.name==='Error'&&e.message?e.message:'واسط ویندوز پاسخ نداد. سرویس، درایور و دسترسی شبکهٔ محلی را بررسی کنید.');
   }
  }finally{lock(false)}
 }
 const initialize=useRef(true);
 useEffect(()=>{
  if(!active||!link||busy||review)return;
  let stopped=false,timer:ReturnType<typeof setTimeout>;
  const m=meter.current;
  const schedule=(delay:number)=>{timer=setTimeout(()=>{if(!stopped&&!writing.current)monitor.current=poll()},delay)};
  const poll=async()=>{
   const started=Date.now();
   try{
    const r=await bridge(link,'o83-live',undefined,AbortSignal.timeout(6000));
    if(stopped||writing.current)return;
    const w=r.words;
    if(r.uncertain)throw new LinkFault('session','نتیجهٔ ثبت قبلی قطعی نیست.');
    if(!Array.isArray(w)||w.length!==64||w[39]!==0x52323854||!w.every(Number.isSafeInteger)||!w[8])
     throw new LinkFault('sample','نمونهٔ دریافتی معتبر نیست.');
    if(m.seq&&w[8]<m.seq)throw new LinkFault('session','شمارندهٔ سنسور از ابتدا شروع شد.');
    if(w[8]===m.seq)throw new LinkFault('sample','شمارهٔ نمونه تغییر نکرد.');
    const at=Date.now(),gap=m.seq?w[8]-m.seq:1;
    if(m.consecutive){m.recovered++;m.consecutive=0;m.times=[]}
    m.seq=w[8];m.reads++;m.speed=r.liveKHz||0;
    m.times.push(at);while(m.times.length>1&&m.times[0]<at-4000)m.times.shift();
    if(initialize.current&&model(w)){type(((w[38]&2047)/10).toFixed(1));initialize.current=false}
    const check=interrupted.current;
    if(check){
     const valid=w[5]===check.generation&&w[60]!==check.token&&w[58]===0&&w[59]===0&&
      w[48]===1&&w[49]===check.index&&w[50]===check.reference&&
      (w[6]&(1<<check.index))!==0&&w[23+6*check.index]===check.reference;
     notify(valid?'نقطهٔ '+labels[check.index]+' روی همین سنسور بازخوانی و تأیید شد.':'');
     if(!valid)warn('ثبت نقطهٔ '+labels[check.index]+' تأیید نشد. فرمان تکرار نشد. ردیف را بررسی کنید.');
     interrupted.current=null;
    }
    const p=preview.current.push(w),chart=history.current;
    if(p!==undefined){chart.push([w[18]/10,p]);if(chart.length>170)chart.shift()}
    fail('');awaitFresh(false);tick(at);set({words:w,pred:p,at,chart:[...chart]});
    // One outstanding read. Account for the time spent waiting for the MCU.
    schedule(Math.max(20,(gap>1?55:100)-(at-started)));
   }catch(e){
    if(stopped||writing.current)return;
    const kind=e instanceof LinkFault?e.kind:'station';
    if(kind==='identity'){clear();warn(err(e));return}
    const message=e instanceof LinkFault?e.message:'واسط ویندوز پاسخ نداد. اجرای سرویس را بررسی کنید.';
    m.errors++;m.consecutive++;m.lastFault=message;
    fail(message);
    if(kind==='session'){hold(true);return}
    schedule(Math.min(3000,200*Math.pow(2,Math.min(m.consecutive-1,4))));
   }
  };
  monitor.current=poll();
  return ()=>{stopped=true;clearTimeout(timer)};
 },[link,active,busy,review]);
 async function act(op:string,index=0){
  if(writing.current||busy||!link||!v)return;
  const wipe=op==='reflash',begin=wipe||op==='program'||op==='connect',capture=op==='capture';
  if(wipe&&(active||!link.reflash83||!erase||!eraseOK||!link.chip))return;
  if(erase&&!wipe)return;
  if(wipe){askErase(false);ackErase(false)}
  if(!begin&&(!frame||Date.now()-frame.at>1300||!ready)){warn('نمونه تازه نیست. وضعیت اتصال را بررسی کنید.');return}
  if(!begin&&!capture&&reason)return;
  const raw=normalize(values[index]),reference=capture?Math.round(Number(raw)*100):0;
  if(capture&&(!/^\d{1,2}(\.\d{1,2})?$/.test(raw)||(index?reference<8000||reference>9800:reference<1800||reference>2300))){
   warn('هوای محیط ۱۸ تا ۲۳ و خلوص اکسیژن ۸۰ تا ۹۸ با حداکثر دو رقم اعشار وارد کنید.');return;
  }
  if(op==='gain'&&b&&(b[38]&2047)===g){warn('');notify('همین ضریب روی برد فعال است. نوشتن تکرار نشد.');return}
  const task={op,...(wipe?{eraseUid:link.chip}:{}),index,reference,gain:valid?g:1000,estimate:pred||0,generation:b?.[5]||0,checksum:b?(op==='gain'?b[38]&2047:b[38]):0,token:b?.[60]||0};
  writing.current=true;lock(true);warn('');notify(actions[op]+' و بازخوانی از سنسور در جریان است. کابل را جدا نکنید.');
  let dispatched=false,target=link;
  try{
   await monitor.current;
   if(begin&&(review||wipe||active)){
    const check=await probeSensor(AbortSignal.timeout(33000),true);
    if(!check.chip)throw Error(check.problem||'تراشه شناسایی نشد.');
    if(check.chip!==link.chip||check.agent!==link.agent||!check.managed83||wipe&&!check.reflash83)
     throw new LinkFault('identity','شناسهٔ سنسور یا ایستگاه تغییر کرد. هیچ فرمانی ارسال نشد.');
    target=check;setLink(check);
   }
   if(!begin&&(!frame||Date.now()-frame.at>1300))throw Error('نمونه تازه نیست. دوباره بررسی کنید.');
   const ticket=await api<{envelope:string}>('board-operator','',{action:'issue',revision:policy.revision,channel,id:v.id,hash:v.hash,
    uid:target.chip,agent:target.agent,run:target.run,confirm:true,task});
   if(!begin&&(!frame||Date.now()-frame.at>1300))throw Error('دریافت مجوز طول کشید. فرمانی به سنسور ارسال نشد.');
   dispatched=true;
   const result=await bridge(target,'o83-execute',ticket.envelope);
   if(result.status==='ok'){
    notify(result.detail||'بازخوانی انجام شد.');
    if(begin){
     if(wipe){resetLive();set(undefined);change(['','','']);type('100.0')}
     initialize.current=!frame||wipe;confirm(false);hold(false);fail('');start(true);
     meter.current.seq=0;meter.current.times=[];preview.current=new Preview();
    }
    if(op==='finish'||op==='gain'){initialize.current=false;change(['','',''])}
    if(capture){initialize.current=false;change(values.map((s,i)=>i===index?(reference/100).toFixed(2):s));type('100.0')}
   }else{
    notify('');warn([result.detail,result.sync].filter(Boolean).join(' ')||'نتیجه تأیید نشد.');
    if(result.status==='partial'){initialize.current=false;change(['','',''])}
    if(begin){confirm(false);if(active||wipe)hold(true)}
    if(result.uncertain||result.status==='unknown'){
     if(capture)interrupted.current={index,reference,token:task.token,generation:task.generation};
     hold(true);confirm(false);
    }
   }
   if(result.sync&&result.status==='ok')warn(result.sync);
  }catch(e){
   if(e instanceof LinkFault&&e.kind==='identity'){clear();warn(e.message);return}
   if(begin&&(active||wipe))hold(true);
   const why=e instanceof TypeError||e instanceof DOMException?
    dispatched?'پاسخ واسط ویندوز نرسید.':'ارتباط با ایستگاه یا هم‌نفس برقرار نشد. فرمان ارسال نشد.':err(e);
   notify('');warn(why+(dispatched?' نتیجه قطعی نیست. قبل از تکرار، اتصال و سوابق را بررسی کنید.':''));
   if(dispatched){
    if(capture)interrupted.current={index,reference,token:task.token,generation:task.generation};
    hold(true);confirm(false);
   }
  }finally{
   if(dispatched)awaitFresh(true);
   writing.current=false;lock(false);
  }
 }
 const chart=frame?.chart||[],range=chart.flatMap(([y,p])=>[y,scaled(p,valid?g:1000)]);
 const lo=Math.min(...range)-.25,hi=Math.max(...range)+.25;
 const device=link??diagnostic,scanning=busy&&!link;
 const state=!device?(scanning?'در حال بررسی…':'بررسی نشده'):null;
 const interruptedLink=active&&(!!failure||review||age>1300&&!busy);
 const devices=[
  ['برنامهٔ ویندوز',state??(device?.bridge?'در پس‌زمینه':'در دسترس نیست'),device?.bridge],
  ['ST-LINK',state??(interruptedLink?'نیاز به بررسی':device?.usb?'شناسایی شد':'در انتظار اتصال'),device?.usb&&!interruptedLink],
  ['تراشهٔ سنسور',state??(interruptedLink?'نیاز به بازخوانی':device?.chip?'…'+device.chip.slice(-6):'در انتظار اتصال'),!!device?.chip&&!interruptedLink],
  ['هم‌نفس',online?'مجوز دریافت شد':'آفلاین',online]
 ] as const;
 return <>
 <div className="hn-link" aria-label="وضعیت اتصال سنسور">
 <div className="hn-devices" aria-live="polite">{devices.map(([label,txt,up])=><div key={label}><strong>{label}</strong>
 <span data-ok={!!up}>{up?'✓ ':''}<bdi>{txt}</bdi></span></div>)}</div>
 <StationVersion kind="board" installed={device?.stationVersion} checking={scanning} connected={device?.bridge} hint={!device?'پس از شناسایی سنسور':undefined} locked={busy||active||erase}/>
 </div>
 <div className="ox-row">{v?<strong>نسخهٔ مجاز تولید · {v.name} · <bdi>{v.version}</bdi></strong>:<strong>هنوز نسخهٔ مجاز تولید سنسور تعیین نشده است. فقط بررسی اتصال در دسترس است.</strong>}
 <button className="btn" disabled={busy||erase||!!b?.[6]} onClick={refresh}>تازه‌سازی مجوزها</button>
 <button className="btn" disabled={busy||erase||!!b?.[6]} onClick={scan}>{!link?'شناسایی سنسور':active?'سنسور بعدی':'بررسی دوبارهٔ اتصال'}</button></div>
 {link&&<div className="ox-row"><bdi>{link.chip}</bdi><span>ایستگاه {link.stationVersion}</span><SwdStatus info={link} sensor/>
 {v&&!active&&!review&&<button className="btn" disabled={busy||erase} onClick={()=>act('connect')}>اتصال به نسخهٔ نصب‌شده</button>}</div>}
 {link?.swdKHz&&!active?<small>برای بازخوانی و کالیبراسیون زنده پس از پروگرام، از <bdi dir="ltr">ST-LINK/V2</bdi> استفاده کنید.</small>:null}
 {v&&link&&!active&&!erase&&!review&&<div className="ox-row"><label><input type="checkbox" style={{width:'auto',display:'inline-block',verticalAlign:'middle'}} checked={ok} disabled={busy} onChange={e=>confirm(e.target.checked)}/> سنسور روی میز و جدا از دستگاه و بیمار است. پروگرام {v.version} را تأیید می‌کنم.</label>
 <button className="btn primary" disabled={!ok||busy} onClick={()=>act('program')}>پروگرام با حفظ تنظیمات</button></div>}
 {v&&link&&link.reflash83&&!erase&&!active&&<div className="ox-recover">
 <button type="button" className="btn" disabled={busy} onClick={()=>{ackErase(false);askErase(true)}}><Trash2 size={18} aria-hidden="true"/>پاک‌کردن کامل و پروگرام مجدد</button>
 <small>برای بازیابی سنسوری که پروگرام آن نیمه‌کاره مانده است.</small></div>}
 {v&&link&&erase&&<div className="ox-danger" role="group" aria-label="تأیید پاک‌کردن کامل">
 <strong>پاک‌کردن کامل حافظهٔ سنسور <bdi>{link.chip}</bdi></strong>
 <p>تمام ۳۲ کیلوبایت حافظه، شامل برنامه، تنظیمات، سه نقطه و ضریب پاک می‌شود. بدون نسخهٔ پشتیبان امکان بازگردانی نیست. سپس نسخهٔ {v.version} در مسیر {names[channel]} نصب می‌شود و کالیبراسیون تازه لازم است.</p>
 <label><input type="checkbox" checked={eraseOK} onChange={e=>ackErase(e.target.checked)}/> شناسه را بررسی کردم. سنسور روی میز و جدا از دستگاه و بیمار است. حذف همهٔ تنظیمات را تأیید می‌کنم.</label>
 <div className="ox-row"><button type="button" className="btn" onClick={()=>{ackErase(false);askErase(false)}}>انصراف</button>
 <button type="button" className="btn ox-wipe" disabled={!eraseOK||busy} onClick={()=>act('reflash')}><Trash2 size={18} aria-hidden="true"/>تأیید پاک‌کردن و پروگرام همین سنسور</button></div></div>}
 {link&&(review||active&&failure)&&!erase&&<div className="ox-row ox-review">
 <strong>ثبت متوقف است. ابتدا وضعیت همین سنسور را بخوانید.</strong>
 <button className="btn" disabled={busy} onClick={()=>act('connect')}><RefreshCw size={17} aria-hidden="true"/>بازخوانی همین سنسور</button></div>}
 {note&&<p className="ox-note" role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
 {link&&active&&<div className="ox-health" data-stale={stale||busy}>
 <div className="ox-row"><strong><Activity size={17} aria-hidden="true"/>{busy?'خواندن زنده موقتاً متوقف است':review?'نیاز به بازخوانی':failure?'تلاش برای اتصال مجدد':waiting||!frame?'در انتظار نمونهٔ تازه':stale?'دریافت با تأخیر':'ارتباط پایدار'}</strong>
 <span>سرعت تنظیم‌شدهٔ زنده <bdi dir="ltr">{stats.speed?'SWD '+stats.speed+' kHz':'—'}</bdi></span>
 <span>دریافت <bdi>{rate}</bdi> نمونه/ثانیه</span>
 <span>آخرین نمونه {frame?(age<1000?age+' میلی‌ثانیه پیش':(age/1000).toFixed(1)+' ثانیه پیش'):'—'}</span>
 <span>خطای خواندن {stats.errors} از {stats.reads+stats.errors} ({stats.errors?(stats.errors*100/(stats.reads+stats.errors)).toFixed(1):0}٪)</span>
 <span>بازیابی {stats.recovered} بار</span></div>
 {failure&&<div>{failure}</div>}
 {!failure&&stats.lastFault&&<small>آخرین خطا · {stats.lastFault}</small>}
 {frame&&(stale||busy)&&<strong>اعداد زیر آخرین نمونهٔ قبلی‌اند. ثبت تا دریافت نمونهٔ تازه متوقف است.</strong>}
 </div>}
 {active&&b&&<div data-oxygen-readout="" data-stale={stale||busy}>
 <div className="ox-read"><span>نمونه {b[8]}</span><span>لوله {(b[12]/10).toFixed(1)}°</span><span>محیط {(b[13]/10).toFixed(1)}°</span><span>خام {((b[17]|0)/100).toFixed(2)}٪</span><span>قبل از اصلاح {percent(((b[47]>>>16)&32767)/10)}</span><span>{b[61]} از ۴۸</span></div>
 <OxygenHealthPanel key={link?.run} words={b} at={frame!.at} paused={stale||busy}/>
 <small>بعد از پایداری گاز، شاهد را وارد کنید و Enter بزنید. ثبت مجدد فقط همان ردیف را جایگزین می‌کند.</small>
 {labels.map((label,j)=><div className="ox-point" key={label}>
 <label htmlFor={'o83-'+j}>{label}</label>
 <input id={'o83-'+j} dir="ltr" inputMode="decimal" autoComplete="off" disabled={busy||erase||review} value={values[j]} onChange={e=>change(values.map((s,i)=>i===j?e.target.value:s))}
 onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat)act('capture',j)}}}/>
 <button className="btn" disabled={busy||erase||!ready} onClick={()=>act('capture',j)}>ثبت نقطه</button>
 <span>{review&&interrupted.current?.index===j?'نیاز به بازخوانی':b[6]&(1<<j)||!b[6]&&b[5]?<>{b[6]?'موقت':'ذخیره‌شده'} · {(b[23+j*6]/100).toFixed(2)}٪ · {(b[22+j*6]/10).toFixed(1)}° · سیگنال <bdi>{((b[25+6*j]|0)/256).toFixed(2)}</bdi></>:'منتظر ثبت'}</span>
 </div>)}
 <div className="ox-metrics">{['خلوص با ضریب ۱۰۰','پیش‌نمایش دستی','خروجی واقعی برد','ضریب روی برد'].map((s,i)=><div key={s}>{s}<strong dir="ltr">{[percent(pred),percent(pred!==undefined&&valid?scaled(pred,g):undefined),percent(b[18]/10),saved?((b[38]&2047)/10).toFixed(1):'—'][i]}</strong></div>)}</div>
 <fieldset disabled={busy||erase||stale||!pending&&!saved} className="ox-slide" dir="ltr">
 <legend dir="rtl">ضریب دستی · گام ۰٫۱</legend>
 <input aria-label="ضریب دستی" inputMode="decimal" value={gain} onChange={e=>type(e.target.value)}/>
 <button className="btn" onClick={()=>type((Math.max(900,g-1)/10).toFixed(1))}>−</button>
 <input type="range" min="900" max="1100" step="1" value={valid?g:1000} aria-label="تنظیم ضریب" onChange={e=>type((+e.target.value/10).toFixed(1))}/>
 <button className="btn" onClick={()=>type((Math.min(1100,g+1)/10).toFixed(1))}>+</button></fieldset>
 <div className="ox-row"><span>{reason||(pending?'پیش‌نمایش تخمینی است. تا تأیید نهایی برق را قطع نکنید.':'تغییر ضریب، سه نقطه را تغییر نمی‌دهد.')}</span>
 <button className="btn primary" disabled={busy||erase||!!reason} onClick={()=>act(pending?'finish':'gain')}>{!saved?'تأیید نهایی سه نقطه و ضریب':'تأیید ضریب'} {valid?(g/10).toFixed(1):''}</button></div>
 {chart.length>1&&<svg role="img" aria-label="خروجی واقعی نارنجی و پیش‌نمایش سبز" viewBox="0 0 640 86" preserveAspectRatio="none">
 {[0,1].map(i=><polyline key={i} fill="none" stroke={i?'#007967':'#bb6708'} strokeWidth="2" strokeDasharray={i?'':'5 3'}
 points={chart.map(([y,p],j)=>[j*640/(chart.length-1),82-78*((i?scaled(p,valid?g:1000):y)-lo)/(hi-lo)].join(',')).join(' ')}/>)}</svg>}
 </div>}
 </>;
}
type NativeState={multi213?:boolean;operatorName?:string;minutes?:number;phase:'opening'|'open'|'request'|'authorizing'|'working'|'closed';run:string;job:string;uid:string;op:string;agent:string;notice?:string;results:number;error?:string};
async function desktop(action:string,run:string,more:object={}){
 const res=await fetch('http://127.0.0.1:18746/hn/',{method:'POST',cache:'no-store',redirect:'error',
  headers:{'Content-Type':'application/json','X-HamNafas':'1'},signal:AbortSignal.timeout(5000),
  body:JSON.stringify({protocol:'HN-O2-213',action:'o213-'+action,run,...more})});
 if(!res.ok)throw Error('واسط ویندوز ۱٫۰٫۱۹ همراه پنل ۲.۱۳ را بررسی کنید.');
 const data:NativeState=await res.json();
 if(data.error)throw Error(data.error);
 if(data.run!==run)throw Error('جلسهٔ پنل تغییر کرده است.');
 return data;
}
function NativeDesk({version,revision}:{version:Version;revision:number}){
 const [active,setActive]=useState(false),[message,show]=useState(''),[error,warn]=useState('');
 const [state,set]=useState<NativeState>();
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[]);
 async function open(){
  if(active)return;
  const run=crypto.randomUUID();
  setActive(true);warn('');show('در حال اتصال به واسط ویندوز…');set(undefined);
  try{
   const initial=await desktop('open',run);
   if(!mounted.current||initial.phase!=='opening')return;
   show('در انتظار باز شدن پنجرهٔ ۲.۱۳ در ویندوز…');
   window.location.href='hn-o213://open/'+run;
   while(mounted.current){
    await new Promise(resolve=>setTimeout(resolve,750));
    if(!mounted.current)break;
    const s=await desktop('state',run);
    if(!mounted.current)break;
    set(s);
    if(s.phase==='closed'){show('پنجره بسته شد.');break}
    if(s.phase==='opening')continue;
    show(s.multi213&&(s.phase==='request'||s.phase==='authorizing')?'در انتظار مجوز اولیه و برنامهٔ سنسور…':
     s.phase==='working'?'عملیات در پنجرهٔ سنسور در حال انجام است.':'پنل ویندوز باز است. مراحل را در همان پنجره دنبال کنید.');
    if(s.phase==='request'){
     let envelope='';
     try{
      warn('');
      const task=s.op==='erase213'?{op:s.op,eraseUid:s.uid}:{op:s.op};
      const ticket=await api<{envelope:string}>('board-operator','',{action:s.multi213?'shift213':'issue',channel:'production',revision,
       id:version.id,hash:version.hash,confirm:true,agent:s.agent,run:s.job,...(s.multi213?{}:{uid:s.uid,task})});
      envelope=ticket.envelope;
     }catch(e){warn(err(e))}
     if(mounted.current)await desktop('grant',run,{body:s.job,envelope});
    }
   }
  }catch(e){show('');warn(e instanceof TypeError?'ارتباط با واسط ویندوز برقرار نشد. نصب واسط ایستگاه را بررسی کنید.':err(e))}
  finally{setActive(false)}
 }
 return <>
  <div className="ox-row"><strong>نسخهٔ مجاز تولید · <bdi>R2.13</bdi></strong>
   <button type="button" className="btn primary" disabled={active} onClick={open}>باز کردن پنل ۲.۱۳</button></div>
  {state?.multi213?<p>{state.minutes&&state.phase!=='closed'?
    <>{state.operatorName} · {state.minutes.toLocaleString('fa-IR')} دقیقه اعتبار باقی مانده است. تا پایان اعتبار و در همین پنجره، کار روی سنسورهای بعدی بدون اینترنت هم ادامه دارد. گزارش‌های در صف پس از اتصال ارسال می‌شوند.</>:
    'برای شروع شیفت به هم‌نفس وصل شوید. بستن پنجرهٔ ویندوز، اعتبار شیفت را پایان می‌دهد.'}</p>:
   <p>پنجرهٔ کالیبراسیون روی همین رایانه باز می‌شود. برای دریافت مجوز و ثبت نتیجه، این صفحه را باز نگه دارید.</p>}
  {message&&<p role="status">{message}</p>}
  {state?.notice&&<p role="status"><bdi>{state.uid}</bdi> · {state.notice}</p>}
  {error&&<p role="alert">{error}</p>}
 </>;
}
export function OxygenDesk({preview}:{preview:boolean}){
 const [p,set]=useState<Policy>();
 const [error,warn]=useState(''),[tick,refresh]=useState(0);
 useEffect(()=>{
  if(preview)return;
  let active=true;set(undefined);warn('');
  api<Catalog>('board-operator').then(x=>{if(active)set(x.policy)}).catch(e=>{if(active)warn(err(e))});
  return ()=>{active=false};
 },[preview,tick]);
 if(preview)return <p>پروگرام سنسور فقط در ایستگاه واقعی مسئول پروگرام در دسترس است.</p>;
 const native=p?.production?.version==='R2.13'?p.production:null;
 return <><section className="ox83" dir="rtl">
 <div className="ox-row"><h3>پروگرام و کالیبراسیون سنسور اکسیژن</h3><bdi>STM32F030K6 · {native?'۲.۱۳':'۸٫۳'}</bdi></div>
 {error&&<><p role="alert">{error}</p><button className="btn" onClick={()=>refresh(tick+1)}>بررسی مجوزها</button></>}
 {p&&(native?<NativeDesk version={native} revision={p.revision}/>:<Bench key={tick} policy={p} refresh={()=>refresh(tick+1)}/>)}
 </section><OxygenHistory role="board-operator"/></>;
}
