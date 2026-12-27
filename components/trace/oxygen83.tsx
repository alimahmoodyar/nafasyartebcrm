'use client';
import {useEffect,useRef,useState} from 'react';
import {probeSensor,type SensorLink} from './oxygen-connection';
import {OxygenStation} from './oxygen-station';
import './oxygen83.css';

type Role='admin'|'technical'|'board-operator';
type Channel='production'|'lab';
type TestResult={verdict:'pass'|'fail'|'review';by:string;at:string;uid:string;note:string};
type Version={test?:TestResult;id:string;name:string;version:string;hash:string;eligible?:boolean};
type Policy={revision:number;production:Version|null;lab:Version[]};
type Item={report?:TestResult;canReport?:boolean;hash:string;id:number;uid:string;version:string;channel:Channel;by:string;at:string;op:string;status:string;gain?:number;points?:number[];detail?:string};
type Catalog={items:Version[];policy:Policy;more:boolean};
const names={production:'تولید',lab:'آزمایشی'};
const actions:Record<string,string>={approve:'فعال‌سازی',revoke:'لغو مجوز',connect:'اتصال',program:'پروگرام',capture:'ثبت موقت',gain:'تغییر ضریب',finish:'ثبت نهایی'};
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
 return <details className="ox83" onToggle={e=>toggle(e.currentTarget.open)}><summary>سوابق سنسور اکسیژن</summary>
 <div className="ox-row"><input dir="ltr" aria-label="شناسه کامل سنسور" placeholder="شناسه کامل سنسور" value={query} onChange={e=>type(e.target.value)}/>
 <button className="btn" onClick={()=>{move(0);search(query.trim().toLowerCase());refresh(tick+1)}}>جست‌وجو و به‌روزرسانی</button></div>
 {error?<p role="alert">{error}</p>:!data?<p>در حال دریافت…</p>:<>
 {!data.items.length&&<p>سابقه‌ای پیدا نشد.</p>}
 {data.items.map(v=><article key={v.id}><div className="ox-row"><strong>{actions[v.op]} · {names[v.channel]} · <bdi>{v.version}</bdi></strong>
 <bdi>{v.uid}</bdi><span>{v.by} · {fmt.format(new Date(v.at))}</span></div>
 <div>{results[v.status]||v.status} {v.points&&<> · شاهدها <bdi>{v.points.map(n=>(n/100).toFixed(2)).join(' / ')}</bdi></>}
 {v.gain!=null&&<> · ضریب {(v.gain/10).toFixed(1)}</>}</div><small>{v.detail}</small>
 {v.report?<Result value={v.report}/>:v.canReport?<TestForm job={v} done={()=>refresh(tick+1)}/>:null}</article>)}
 <Pager page={page} move={move} more={data.more}/></>}</details>;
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
type Reply={uid:string;run:string;words:number[];uncertain?:boolean;status?:string;error?:string;detail?:string;sync?:string};
async function bridge(link:SensorLink,action:string,envelope?:string,signal?:AbortSignal){
 const res=await fetch('http://127.0.0.1:18746/hn/',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  signal:signal||AbortSignal.timeout(150000),headers:{'Content-Type':'application/json','X-HamNafas':'1'},
  body:JSON.stringify({run:link.run,action,protocol:'HN-O2-83',envelope})});
 if(!res.ok)throw Error('پاسخ ایستگاه تأیید نشد. اتصال و سوابق را بررسی کنید.');
 const r:Reply=await res.json();
 if(r.error)throw Error(r.error);
 if(r.uid!==link.chip||r.run!==link.run)throw Error('شناسهٔ سنسور یا نوبت تغییر کرد.');
 return r;
}
const normalize=(s:string)=>s.trim().replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)%16)).replace(/[٫،,]/g,'.');
const percent=(x?:number)=>x===undefined?'—':x.toFixed(1)+'٪';
const labels=['هوای محیط','نزدیک ۹۰٪','نزدیک ۹۵٪'];
type Frame={words:number[];at:number;pred?:number;chart:number[][]};
function Bench({policy,versions,channel,refresh,freeze}:{freeze:(x:boolean)=>void;policy:Policy;versions:Version[];channel:Channel;refresh:()=>void}){
 const [id,choose]=useState(versions[0].id),v=versions.find(x=>x.id===id)!;
 const [link,setLink]=useState<SensorLink>(),[busy,lock]=useState(false),[active,start]=useState(false);
 const [note,notify]=useState(''),[error,warn]=useState(''),[frame,set]=useState<Frame>();
 const [values,change]=useState(['','','']),[gain,type]=useState('100.0'),[ok,confirm]=useState(false);
 const monitor=useRef<Promise<void>|null>(null),writing=useRef(false),attempt=useRef(0);
 const b=frame?.words,pred=frame?.pred,manual=normalize(gain),g=/^\d{2,3}(\.\d)?$/.test(manual)?Math.round(Number(manual)*10):0;
 const valid=g>=900&&g<=1100;
 const pending=!!b&&ordered(b),saved=!!b&&model(b);
 const ready=!!b&&b[12]<=500&&!(b[9]&35)&&!b[58]&&b[61]===48;
 const matches=!!b&&values.every((x,j)=>!x.trim()||Number(normalize(x))===b[23+j*6]/100);
 const reason=!b?'در انتظار نمونهٔ زنده':b[6]===7&&!pending?
  (b[23]>=b[29]||b[29]>=b[35]?'شاهدها باید از هوا تا نقطهٔ بالا بیشتر شوند.':
  'سیگنال '+((b[25]|0)>=(b[31]|0)?'هوا و میانی':'میانی و بالا')+' به ترتیب خلوص افزایش نیافته. پس از پایداری، ردیف مربوط را دوباره ثبت کنید.'):
  !pending&&!saved?'سه نقطه را تکمیل کنید.':!matches?'ردیف ویرایش‌شده را ثبت یا پاک کنید.':
  !ready?'دما و ۴۸ نمونهٔ معتبر را بررسی کنید.':pred===undefined?'در حال محاسبهٔ پیش‌نمایش':
  !valid?'ضریب ۹۰ تا ۱۱۰ با یک رقم اعشار وارد کنید.':!(pending&&g===1000)&&(pred<=20.8||pred>=98)?'خلوص قبل از ضریب به کف یا سقف رسیده است.':'';
 function clear(){
  attempt.current++;setLink(undefined);start(false);set(undefined);warn('');notify('');change(['','','']);type('100.0');confirm(false);
 }
 async function scan(){
  if(writing.current)return;
  clear();lock(true);const n=attempt.current;
  try{
   const next=await probeSensor(AbortSignal.timeout(33000),true);
   if(!next.chip)throw Error(next.problem||'تراشه شناسایی نشد.');
   if(!next.managed83||!next.agent)throw Error('واسط ایستگاه ۱٫۰٫۱۴ یا جدیدتر را از تنظیمات ایستگاه نصب کنید.');
   if(n===attempt.current)setLink(next);
  }catch(e){warn(err(e))}finally{lock(false)}
 }
 useEffect(()=>{freeze(busy||!!b?.[6]);return ()=>freeze(false)},[busy,b?.[6],freeze]);
 const initialize=useRef(true);
 useEffect(()=>{
  if(!active||!link||busy)return;
  const simulation=new Preview(),chart:number[][]=[];
  let stopped=false,timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   try{
    const r=await bridge(link,'o83-live',undefined,AbortSignal.timeout(6000));
    if(stopped||writing.current)return;
    const w=r.words;
    if(r.uncertain||!Array.isArray(w)||w.length!==64||w[39]!==0x52323854)throw Error('وضعیت سنسور نیاز به بررسی دوباره دارد.');
    if(initialize.current&&model(w)){type(((w[38]&2047)/10).toFixed(1));initialize.current=false}
    const p=simulation.push(w);
    if(p!==undefined){chart.push([w[18]/10,p]);if(chart.length>170)chart.shift()}
    set({words:w,pred:p,at:Date.now(),chart:[...chart]});
    timer=setTimeout(()=>{monitor.current=poll()},90);
   }catch(e){if(!stopped&&!writing.current){set(undefined);start(false);confirm(false);notify('');setLink(undefined);warn(err(e))}}
  };
  monitor.current=poll();
  return ()=>{stopped=true;clearTimeout(timer)};
 },[link,active,busy]);
 async function act(op:string,index=0){
  if(writing.current||busy||!link)return;
  const begin=op==='program'||op==='connect',capture=op==='capture';
  if(!begin&&(!frame||Date.now()-frame.at>1300||!ready)){warn('نمونه تازه نیست. وضعیت اتصال را بررسی کنید.');return}
  if(!begin&&!capture&&reason)return;
  const raw=normalize(values[index]),reference=capture?Math.round(Number(raw)*100):0;
  if(capture&&(!/^\d{1,2}(\.\d{1,2})?$/.test(raw)||(index?reference<8000||reference>9800:reference<1800||reference>2300))){
   warn('هوای محیط ۱۸ تا ۲۳ و خلوص اکسیژن ۸۰ تا ۹۸ با حداکثر دو رقم اعشار وارد کنید.');return;
  }
  if(op==='gain'&&b&&(b[38]&2047)===g){warn('');notify('همین ضریب روی برد فعال است. نوشتن تکرار نشد.');return}
  const task={op,index,reference,gain:valid?g:1000,estimate:pred||0,generation:b?.[5]||0,checksum:b?(op==='gain'?b[38]&2047:b[38]):0,token:b?.[60]||0};
  writing.current=true;lock(true);warn('');notify(actions[op]+' و بازخوانی از سنسور در جریان است. کابل را جدا نکنید.');
  let dispatched=false;
  try{
   await monitor.current;
   const ticket=await api<{envelope:string}>('board-operator','',{action:'issue',revision:policy.revision,channel,id:v.id,hash:v.hash,
    uid:link.chip,agent:link.agent,run:link.run,confirm:true,task});
   dispatched=true;
   const result=await bridge(link,'o83-execute',ticket.envelope);
   set(undefined);
   if(result.status==='ok'){
    notify(result.detail||'بازخوانی انجام شد.');
    if(begin){initialize.current=true;confirm(false);start(true)}
    if(op==='finish'||op==='gain'){initialize.current=false;change(['','',''])}
    if(capture){initialize.current=false;change(values.map((s,i)=>i===index?(reference/100).toFixed(2):s));type('100.0')}
   }else{
    notify('');warn([result.detail,result.sync].filter(Boolean).join(' ')||'نتیجه تأیید نشد.');
    if(result.status==='partial'){initialize.current=false;change(['','',''])}
    if(begin)confirm(false);
    if(result.uncertain||result.status==='unknown'){start(false);setLink(undefined);confirm(false)}
   }
   if(result.sync&&result.status==='ok')warn(result.sync);
  }catch(e){
   notify('');warn(err(e)+(dispatched?' نتیجه قطعی نیست. قبل از تکرار، اتصال و سوابق را بررسی کنید.':''));
   if(dispatched){start(false);set(undefined);setLink(undefined);confirm(false)}
  }finally{writing.current=false;lock(false)}
 }
 const chart=frame?.chart||[],range=chart.flatMap(([y,p])=>[y,scaled(p,valid?g:1000)]);
 const lo=Math.min(...range)-.25,hi=Math.max(...range)+.25;
 return <>
 <div className="ox-row"><label>نسخهٔ مجاز <select disabled={busy||!!link} value={id} onChange={e=>choose(e.target.value)}>{versions.map(a=><option key={a.id} value={a.id}>{a.name} · {a.version}</option>)}</select></label>
 <button className="btn" disabled={busy||!!b?.[6]} onClick={refresh}>تازه‌سازی مجوزها</button>
 <button className="btn" disabled={busy||!!b?.[6]} onClick={scan}>{!link?'شناسایی سنسور':active?'سنسور بعدی':'بررسی دوبارهٔ اتصال'}</button></div>
 {link&&<div className="ox-row"><bdi>{link.chip}</bdi><span>ایستگاه {link.stationVersion}</span>
 {!active&&<button className="btn" disabled={busy} onClick={()=>act('connect')}>اتصال به نسخهٔ نصب‌شده</button>}</div>}
 {link&&!active&&<div className="ox-row"><label><input type="checkbox" style={{width:'auto',display:'inline-block',verticalAlign:'middle'}} checked={ok} disabled={busy} onChange={e=>confirm(e.target.checked)}/> سنسور روی میز و جدا از دستگاه و بیمار است. پروگرام {v.version} را تأیید می‌کنم.</label>
 <button className="btn primary" disabled={!ok||busy} onClick={()=>act('program')}>پروگرام با حفظ تنظیمات</button></div>}
 {note&&<p className="ox-note" role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
 {active&&b&&<>
 <div className="ox-read"><span>نمونه {b[8]}</span><span>لوله {(b[12]/10).toFixed(1)}°</span><span>محیط {(b[13]/10).toFixed(1)}°</span><span>خام {((b[17]|0)/100).toFixed(2)}٪</span><span>قبل از اصلاح {percent(((b[47]>>>16)&32767)/10)}</span><span>{b[61]} از ۴۸</span></div>
 <small>بعد از پایداری گاز، شاهد را وارد کنید و Enter بزنید. ثبت مجدد فقط همان ردیف را جایگزین می‌کند.</small>
 {labels.map((label,j)=><div className="ox-point" key={label}>
 <label htmlFor={'o83-'+j}>{label}</label>
 <input id={'o83-'+j} dir="ltr" inputMode="decimal" autoComplete="off" disabled={busy} value={values[j]} onChange={e=>change(values.map((s,i)=>i===j?e.target.value:s))}
 onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat)act('capture',j)}}}/>
 <button className="btn" disabled={busy||!ready} onClick={()=>act('capture',j)}>ثبت نقطه</button>
 <span>{b[6]&(1<<j)||!b[6]&&b[5]?<>{b[6]?'موقت':'ذخیره‌شده'} · {(b[23+j*6]/100).toFixed(2)}٪ · {(b[22+j*6]/10).toFixed(1)}° · سیگنال <bdi>{((b[25+6*j]|0)/256).toFixed(2)}</bdi></>:'منتظر ثبت'}</span>
 </div>)}
 <div className="ox-metrics">{['خلوص با ضریب ۱۰۰','پیش‌نمایش دستی','خروجی واقعی برد','ضریب روی برد'].map((s,i)=><div key={s}>{s}<strong dir="ltr">{[percent(pred),percent(pred!==undefined&&valid?scaled(pred,g):undefined),percent(b[18]/10),saved?((b[38]&2047)/10).toFixed(1):'—'][i]}</strong></div>)}</div>
 <fieldset disabled={busy||!pending&&!saved} className="ox-slide" dir="ltr">
 <legend dir="rtl">ضریب دستی · گام ۰٫۱</legend>
 <input aria-label="ضریب دستی" inputMode="decimal" value={gain} onChange={e=>type(e.target.value)}/>
 <button className="btn" onClick={()=>type((Math.max(900,g-1)/10).toFixed(1))}>−</button>
 <input type="range" min="900" max="1100" step="1" value={valid?g:1000} aria-label="تنظیم ضریب" onChange={e=>type((+e.target.value/10).toFixed(1))}/>
 <button className="btn" onClick={()=>type((Math.min(1100,g+1)/10).toFixed(1))}>+</button></fieldset>
 <div className="ox-row"><span>{reason||(pending?'پیش‌نمایش تخمینی است. تا تأیید نهایی برق را قطع نکنید.':'تغییر ضریب، سه نقطه را تغییر نمی‌دهد.')}</span>
 <button className="btn primary" disabled={busy||!!reason} onClick={()=>act(pending?'finish':'gain')}>{!saved?'تأیید نهایی سه نقطه و ضریب':'تأیید ضریب'} {valid?(g/10).toFixed(1):''}</button></div>
 {chart.length>1&&<svg role="img" aria-label="خروجی واقعی نارنجی و پیش‌نمایش سبز" viewBox="0 0 640 86" preserveAspectRatio="none">
 {[0,1].map(i=><polyline key={i} fill="none" stroke={i?'#007967':'#bb6708'} strokeWidth="2" strokeDasharray={i?'':'5 3'}
 points={chart.map(([y,p],j)=>[j*640/(chart.length-1),82-78*((i?scaled(p,valid?g:1000):y)-lo)/(hi-lo)].join(',')).join(' ')}/>)}</svg>}
 </>}
 </>;
}
export function OxygenDesk({preview}:{preview:boolean}){
 const [p,set]=useState<Policy>(),[channel,select]=useState<Channel>('production'),[legacy,old]=useState(false);
 const [error,warn]=useState(''),[tick,refresh]=useState(0),[locked,lock]=useState(false);
 useEffect(()=>{
  if(preview)return;
  let active=true;set(undefined);warn('');
  api<Catalog>('board-operator').then(x=>{if(active){set(x.policy);select(x.policy.production?'production':'lab')}}).catch(e=>{if(active)warn(err(e))});
  return ()=>{active=false};
 },[preview,tick]);
 if(preview)return <OxygenStation preview/>;
 const versions=channel==='production'?(p?.production?[p.production]:[]):p?.lab.filter(v=>v.version!=='R2.1')||[];
 return <><section className="ox83" dir="rtl">
 <div className="ox-row"><h3>پروگرام و کالیبراسیون سنسور اکسیژن</h3><bdi>STM32F030K6 · ۸٫۳</bdi></div>
 {error&&<p role="alert">{error}</p>}
 {p&&<div className="ox-row"><div className="tools">{(['production','lab'] as const).map(key=><button key={key} className={'btn '+(channel===key&&!legacy?'primary':'')} disabled={locked} onClick={()=>{select(key);old(false)}}>{names[key]} سنسور</button>)}
 <button className="btn" disabled={locked} onClick={()=>old(!legacy)}>{legacy?'بازگشت به پنل ۸٫۳':p.lab.some(a=>a.version==='R2.1')?'آزمون قدیمی R2.1 و تمرین':'تمرین بدون برد'}</button></div></div>}
 {legacy?<OxygenStation preview={!p?.lab.some(a=>a.version==='R2.1')}/>:versions.length&&p?
 <Bench key={channel+tick} policy={p} versions={versions} channel={channel} refresh={()=>refresh(tick+1)} freeze={lock}/>:<>
 {p&&<p>نسخهٔ {names[channel]} سازگار با پنل ۸٫۳ مجاز نشده است.</p>}
 <button className="btn" onClick={()=>refresh(tick+1)}>بررسی مجوزها</button></>}
 </section><OxygenHistory role="board-operator"/></>;
}
