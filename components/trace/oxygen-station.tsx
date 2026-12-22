'use client';
import {useEffect,useRef,useState} from 'react';
import {Activity,Check,Cpu,History,Monitor,RefreshCw,Usb,Wifi} from 'lucide-react';
import {latinDigits} from '@/lib/persian-date';
import {probeSensor,sensorPolicy,programSensor,type SensorLink} from './oxygen-connection';
import './oxygen-station.css';

const steps=['تطبیق تراشه','دریافت و بررسی فایل سنسور','پروگرام حافظه','تطبیق حافظه با فایل','ریست سنسور','بررسی پاسخ همان سنسور'];
const stages=['پروگرام سنسور','کالیبراسیون دستی','بازبینی و اعمال','بازخوانی'];
const targets=[['هوای مرجع',20.9],['خلوص میانی',75],['خلوص بالا',95]] as const;
const fa=(n:number)=>n.toLocaleString('fa-IR',{maximumFractionDigits:1});
const pct=(n:number)=>fa(n)+'٪';
type Pair={reference:number;reading:number;temp:number;flow:number};
type Receipt={id:string;points:Pair[];matched:boolean};
type Phase='setup'|'running'|'capture'|'saved'|'review'|'sent'|'end';
const samples=[20.4,73.3,92.4];

function Devices({link,server,pending}:{link?:SensorLink;server:boolean;pending:boolean}){
 const rows=[
  [Monitor,'واسط ویندوز',link?.bridge?'در حال اجرا':'در دسترس نیست',link?.bridge],
  [Usb,'ST-LINK / V2',link?.usb?'متصل':'اتصال تأیید نشد',link?.usb],
  [Cpu,link?.chip?'تراشهٔ سنسور · ۳۲KB':'تراشهٔ سنسور',link?.chip?.startsWith('O2-DEMO')?'نمونهٔ تمرینی':link?.chip?'شناسه ‌…'+link.chip.slice(-6):'شناسایی نشد',!!link?.chip],
  [Wifi,'هم‌نفس',server?'آنلاین':'ارتباط تأیید نشد',server]
 ] as const;
 return <div className="hn-devices" aria-live="polite">{rows.map(([Icon,title,detail,ok])=>
   <div key={title}><Icon size={21}/><div><strong><bdi>{title}</bdi></strong>
   <span data-ok={!!ok&&!pending}>{pending?'در حال بررسی…':<>{ok?'✓ ':'! '}<bdi>{detail}</bdi></>}</span></div></div>)}</div>;
}

function Route({stage}:{stage:number}){
 return <ol className="o2-route">{stages.map((name,i)=><li key={name} aria-current={stage===i?'step':undefined}><b>{stage>i?'✓':fa(i+1)}</b>{name}</li>)}</ol>;
}

function Checklist({step}:{step:number}){
 return <section className="hn-steps"><h3>مراحل پروگرام</h3><progress aria-label="مراحل پروگرام" max={6} value={step}/>
  {steps.map((title,i)=><div key={title} data-current={step===i}><b>{i<step?<Check size={16}/>:fa(i+1)}</b>{title}</div>)}
 </section>;
}

export function OxygenStation({preview}:{preview:boolean}){
 const [demo,setDemo]=useState(preview);
 const [refresh,recheck]=useState(0);
 const [link,setLink]=useState<SensorLink>();
 const [server,setServer]=useState(false);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const [released,setReleased]=useState(false);
 const [checked,setChecked]=useState(false);
 const [running,setRunning]=useState(false);
 const [step,setStep]=useState(0);
 const [report,setReport]=useState('');
 const job=useRef<AbortController|null>(null);
 useEffect(()=>()=>job.current?.abort(),[]);
 const canStart=server&&released&&!!link?.agent&&checked&&!pending&&!running&&!report&&!error;
 async function start(){
  if(!canStart||!link||job.current)return;
  const ctl=new AbortController();
  job.current=ctl;setRunning(true);setChecked(false);
  try{
   await programSensor(link,ctl.signal,setStep);
   if(!ctl.signal.aborted)setReport('پروگرام آزمایشی و پاسخ سنسور پس از ریست تأیید شد. دقت سنجش و کالیبراسیون بررسی نشده‌اند.');
  }catch(e){
   if(!ctl.signal.aborted)setReport(e instanceof Error&&e.name==='Error'?e.message:'مجوز آزمون دریافت نشد. ارتباط با هم‌نفس را بررسی کنید.');
  }finally{
   if(!ctl.signal.aborted)setRunning(false);
  }
 }
 useEffect(()=>{
  if(preview||demo)return;
  const ctl=new AbortController(),{signal}=ctl;
  job.current=null;setChecked(false);setReleased(false);setReport('');setStep(0);
  setPending(true);setServer(false);setLink(undefined);setError('');
  const offline=()=>{ctl.abort();setServer(false);setPending(false);if(!job.current)setError('ارتباط با هم‌نفس قطع شد. اتصال را دوباره بررسی کنید.')};
  window.addEventListener('offline',offline);
  void (async()=>{
   try{
    const available=await sensorPolicy(signal);
    if(signal.aborted)return;
    setReleased(available);setServer(true);
    try{
     const result=await probeSensor(signal);
     if(!signal.aborted)setLink(result);
    }catch{if(!signal.aborted)setError('واسط ویندوز پاسخ نداد. نصب، اجرای سرویس و اجازهٔ شبکهٔ محلی را بررسی کنید.')}
   }catch(e){if(!signal.aborted)setError(e instanceof Error&&e.name==='Error'?e.message:'پاسخ هم‌نفس دریافت نشد. اتصال را دوباره بررسی کنید.')}
   finally{if(!signal.aborted)setPending(false)}
  })();
  return ()=>{ctl.abort();window.removeEventListener('offline',offline)};
 },[preview,demo,refresh]);
 return <section className="hn-oxygen" aria-label="ایستگاه سنسور اکسیژن">
  <header><h3><Activity size={20}/> پروگرام و کالیبراسیون سنسور اکسیژن</h3>
   {!preview&&<button type="button" className="btn" disabled={running} onClick={()=>setDemo(v=>!v)}>{demo?'بازگشت به اتصال واقعی':'تمرین بدون برد'}</button>}</header>
  {demo?<Practice/>:<>
   <Devices link={link} server={server} pending={pending}/>
   <Route stage={0}/>
   <div className="o2-row"><span role="status">{pending?'در حال بررسی اتصال…':error||link?.problem||(link?.chip?'تراشهٔ ۳۲ کیلوبایتی شناسایی شد.':'')}</span>
    <button type="button" className="btn" disabled={pending||running} onClick={()=>recheck(x=>x+1)}><RefreshCw size={16}/>بررسی دوبارهٔ اتصال</button>
   </div>
   <div className="hn-board-split"><div className="hn-order">
    <h3>سنسور اکسیژن · <bdi>STM32F030K6</bdi></h3>
    {released?<><strong>نسخهٔ آزمایشی <bdi>R2.1</bdi> · فقط برای تست روی میز</strong>
     <div>۲۴ کیلوبایت اول برای برنامه است. حفظ ۸ کیلوبایت پایانی پیش از ریست بررسی می‌شود. کالیبراسیون سه‌نقطه‌ای فعلاً تمرینی است.</div>
     {link?.chip&&!link.agent&&<div className="hn-station-busy">برای پروگرام سنسور، واسط ویندوز ۱٫۰٫۸ را از تنظیمات ایستگاه نصب کنید.</div>}
     {link?.agent&&!running&&!report&&<label className="o2-confirm"><input type="checkbox" checked={checked} disabled={!server} onChange={e=>setChecked(e.target.checked)}/> تأیید می‌کنم سنسور اکسیژن K6 روی میز آزمون و جدا از دستگاه و بیمار است و برنامهٔ فعلی جایگزین شود.</label>}
    </>:<div className="hn-station-busy">{server?'فایل آزمایشی سازگار در دسترس نیست.':'برای بررسی نسخهٔ سنسور، اتصال هم‌نفس لازم است.'}</div>}
    {running&&<div role="status">پروگرام در حال انجام است. اتصال و تغذیه را تا اعلام نتیجه حفظ کنید.</div>}
    {report&&<div role={step===6?'status':'alert'} className={step===6?'notice':'notice error'}>{report}</div>}
    <button type="button" className="btn primary" disabled={!canStart} onClick={start}>شروع پروگرام سنسور</button>
   </div><Checklist step={step}/></div>
  </>}
 </section>;
}

function Summary({points,edit}:{points:Pair[];edit?:(i:number)=>void}){
 return <div className="o2-table"><table><thead><tr><th>هدف</th><th>شاهد</th><th>سنسور</th><th>اختلاف</th>{edit&&<th>بازبینی</th>}</tr></thead>
 <tbody>{points.map((p,i)=><tr key={i}><td>{pct(targets[i][1])}</td><td>{pct(p.reference)}</td><td>{pct(p.reading)}</td>
 <td><bdi dir="ltr">{fa(p.reading-p.reference)}</bdi></td>
 {edit&&<td><button type="button" className="btn" onClick={()=>edit(i)}>اصلاح</button></td>}</tr>)}</tbody></table><small>اختلاف به واحد درصد، پیش از تنظیم</small></div>;
}

function MonitorPanel({reading,reference,temp,flow,live}:{reading:number;reference?:number;temp:number;flow:number;live:boolean}){
 const [tick,setTick]=useState(0);
 useEffect(()=>{if(!live)return;const id=setInterval(()=>setTick(n=>n+1),1000);return ()=>clearInterval(id)},[live]);
 const low=Math.min(reference??reading,reading)-0.5,high=Math.max(reference??reading,reading)+0.5;
 const y=(v:number)=>120*(high-v)/(high-low);
 return <section className="o2-box"><h3><Activity size={18}/>پایش خلوص · نمونهٔ نمایشی</h3>
  <div className="o2-numbers">
   <div>سنسور<b>{pct(reading)}</b></div><div>شاهد دستی<b>{reference===undefined?'—':pct(reference)}</b></div>
   <div>اختلاف<b dir="ltr">{reference===undefined?'—':fa(reading-reference)}</b></div>
  </div>
  <svg className="o2-chart" viewBox="0 0 300 120" preserveAspectRatio="none" aria-label="روند شبیه‌سازی‌شدهٔ سنسور و خط‌چین شاهد" role="img">
   {[20,60,100].map(v=><path key={v} d={'M0 '+v+' H300'} stroke="#dce4ee" strokeDasharray="3 3"/>)}
   <polyline stroke="#435eb4" fill="none" strokeWidth="2" points={Array.from({length:31},(_,j)=>j*10+','+y(reading+0.04*Math.sin(tick+j))).join(' ')}/>
   {reference!==undefined&&<path d={'M0 '+y(reference)+' H300'} stroke="#107b54" strokeWidth="2" strokeDasharray="6 3"/>}
  </svg>
  <div className="o2-row"><small>دمای گاز ‌<bdi>{fa(temp)} °C</bdi></small><small>دبی ‌<bdi>{fa(flow)} L/min</bdi></small></div>
 </section>;
}

// Explicitly isolated training session. No fetch, HAL, tickets, serials or production records.
function Practice(){
 const [phase,setPhase]=useState<Phase>('setup'),[step,setStep]=useState(0);
 const [points,setPoints]=useState<Pair[]>([]),[index,setIndex]=useState(0);
 const [draft,enter]=useState(''),[stable,confirmStable]=useState(false);
 const [history,setHistory]=useState<Receipt[]>([]),[show,toggle]=useState(false);
 const [scenario,choose]=useState('normal');
 const id='O2-DEMO-'+String(history.length+(phase==='end'?0:1)).padStart(3,'0');
 const stage=phase==='setup'||phase==='running'?0:phase==='capture'||phase==='saved'?1:phase==='review'?2:3;
 const blocked=phase==='capture'&&['unstable','saturated','source'].includes(scenario);
 const normalized=latinDigits(draft.trim()).replace(/[٫,]/g,'.');
 const value=/^[0-9]{1,3}([.][0-9])?$/.test(normalized)?Number(normalized):NaN;
 const valid=Number.isFinite(value)&&value>=0&&value<=100;
 const ordered=valid&&points.every((p,i)=>i===index||(i<index?p.reference<value:p.reference>value));
 const point=targets[index],saved=phase==='saved';
 const reading=saved?points[index].reading:scenario==='saturated'?97.9:samples[index];
 const temp=[24.8,25.1,25.3][index],flow=2;
 const ready=ordered&&stable&&!blocked;
 useEffect(()=>{
  if(phase!=='running')return;
  const timer=setInterval(()=>setStep(n=>Math.min(n+1,6)),500);
  return ()=>clearInterval(timer);
 },[phase]);
 useEffect(()=>{if(phase==='running'&&step===6)setPhase('capture')},[phase,step]);
 function edit(i:number){
  setIndex(i);enter(points[i]?.reference.toString()??'');confirmStable(false);setPhase('capture');choose('normal');
 }
 function record(){
  if(!ready||phase!=='capture')return;
  const next=points.slice();next[index]={reading,reference:value,temp,flow};
  setPoints(next);setPhase('saved');
 }
 function reset(){
  setPoints([]);setIndex(0);enter('');choose('normal');confirmStable(false);setPhase('setup');setStep(0);
 }
 return <>
  <div className="o2-row hn-station-busy"><strong>تمرین بدون اتصال به برد · داده‌ها ساختگی و موقت‌اند</strong>
   <button type="button" className="btn" disabled={phase==='running'} onClick={()=>toggle(!show)}><History size={16}/>{show?'بازگشت':'سوابق تمرین'}</button></div>
  {show?<div>{!history.length&&<p>هنوز تمرینی تکمیل نشده است.</p>}{history.map(h=><details key={h.id}><summary><bdi>{h.id}</bdi> · {h.matched?'تطبیق نمایشی':'عدم تطابق'}</summary><Summary points={h.points}/></details>)}</div>:<>
   <Devices server link={{bridge:true,usb:true,chip:id}} pending={false}/>
   <Route stage={stage}/>
   <div className="o2-row"><bdi>{id}</bdi><strong role="status">{stage>0?'پروگرام و ریست نمایشی انجام شد':phase==='running'?steps[step]:'آمادهٔ تمرین'}</strong></div>
   {stage===0&&<div className="hn-board-split"><div className="hn-order">
    <h3><Cpu size={18}/>سنسور اکسیژن · <bdi>O2-K6 DEMO</bdi></h3>
    <div className="o2-box">پس از پروگرام و ریست، کالیبراسیون دستی سه‌نقطه‌ای همین سنسور باز می‌شود.</div>
    <button type="button" className="btn primary" disabled={phase==='running'} onClick={()=>setPhase('running')}>شروع پروگرام نمایشی</button>
   </div><Checklist step={step}/></div>}
   {stage===1&&<>
    <div className="o2-points">{targets.map(([name,goal],i)=><div key={name} aria-current={index===i?'step':undefined}>{name}<strong>{pct(goal)}</strong><small>{points[i]?'✓ ثبت شد':index===i?'ورود دستی':'در انتظار'}</small></div>)}</div>
    <div className="hn-board-split"><div className="o2-box">
     <h3>نقطهٔ {fa(index+1)} · {point[0]}</h3>
     {saved?<><p>شاهد {pct(points[index].reference)} در فرم تمرین ثبت شد.</p>
      <button type="button" className="btn primary" onClick={()=>points.length===3?setPhase('review'):edit(points.length)}>{points.length===3?'بازبینی سه نقطه':'رفتن به نقطهٔ بعدی'}</button>
      <button type="button" className="btn" onClick={()=>edit(index)}>اصلاح این نقطه</button></>:<>
      <p>{index===0?'هوای مرجع':'گاز آزمون PSA'} · هدف تقریبی {pct(point[1])}. پس از پایداری، عدد واقعی شاهد را وارد کنید.</p>
      <label className="field">عدد شاهد (٪)<input dir="ltr" inputMode="decimal" autoComplete="off" maxLength={6} value={draft} onChange={e=>{enter(e.target.value);confirmStable(false)}}/></label>
      {draft&&!ordered&&<small role="alert">{valid?'سه مقدار باید صعودی باشند.':'درصد بین ۰ و ۱۰۰ با حداکثر یک رقم اعشار وارد کنید.'}</small>}
      {ordered&&Math.abs(value-point[1])>1.00001&&<small>با هدف تمرینی فاصله دارد. عدد و منبع را بررسی کنید.</small>}
      <label className="o2-confirm"><input type="checkbox" checked={stable} disabled={blocked} onChange={e=>confirmStable(e.target.checked)}/>پایداری شاهد و سنسور را بررسی کردم.</label>
      {blocked&&<p className="hn-station-busy" role="alert">{scenario==='unstable'?'گاز ناپایدار است.':scenario==='source'?'منبع اکسیژن مایع با تمرین PSA همخوان نیست.':'خوانش روی ۹۷٫۹٪ مانده است.'}</p>}
      <button type="button" className="btn primary" disabled={!ready} onClick={record}>ثبت دستی نقطه</button>
      {points[index]&&<button type="button" className="btn" onClick={()=>setPhase('saved')}>انصراف از اصلاح</button>}
     </>}
    </div><MonitorPanel reading={reading} reference={saved?points[index].reference:valid?value:undefined} temp={temp} flow={flow} live={!saved}/></div>
   </>}
   {stage>=2&&<>
    <Summary points={points} edit={phase==='review'?edit:undefined}/>
    {phase==='review'&&<button type="button" className="btn primary" onClick={()=>setPhase('sent')}>شبیه‌سازی اعمال سه نقطه و ریست</button>}
    {phase==='sent'&&<button type="button" className="btn primary" onClick={()=>{setHistory([{id,points,matched:scenario!=='mismatch'},...history]);setPhase('end')}}>بازخوانی و تطبیق نمایشی</button>}
    {phase==='end'&&<><p role="status" className={history[0].matched?'hn-board-receipt':'hn-station-busy'}>{history[0].matched?'بازخوانی نمایشی مطابق است. دقت واقعی سنسور بررسی نشده است.':'مقادیر بازخوانی‌شده متفاوت‌اند. نتیجه نیاز به بررسی دارد.'}</p>
     <button type="button" className="btn primary" onClick={reset}>سنسور بعدی</button></>}
   </>}
   {(phase==='capture'||phase==='review')&&<label className="o2-row">سناریوی تمرین<select value={scenario} onChange={e=>{choose(e.target.value);confirmStable(false)}}>
    <option value="normal">روند عادی</option>{phase==='capture'?<><option value="unstable">گاز ناپایدار</option><option value="saturated">ماندن روی ۹۷٫۹٪</option><option value="source">منبع اکسیژن مایع</option></>:<option value="mismatch">عدم تطابق بعد از ریست</option>}
   </select></label>}
  </>}
 </>;
}
