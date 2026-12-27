'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Archive,ChevronLeft,Factory,FlaskConical,History,Settings,CheckCircle2,RefreshCw} from 'lucide-react';
import './board-management.css';
import {OxygenHistory,OxygenPolicy} from './oxygen83';

type Api=<T>(q:Record<string,string>,data?:Record<string,string>)=>Promise<T>;
type Model={hasPrograms?:boolean;productId:string;name:string;model:string;active?:string;activeVersion?:string;revision:number;trialCount?:number};
type FileInfo={id:string;name?:string;version?:string;hash?:string;digest?:string;board?:string;notes?:string};
type Trial=FileInfo&{available:boolean;selected:boolean;hash:string};
type Catalog={current?:Model;versions:FileInfo[];candidates?:FileInfo[];trials?:{items:Trial[];revision:number}};
type Decision={cursor:number;lab:boolean;by:string;at:string;previous:string[];next:string[]};
type Page<T>={items:T[];before?:number};
type Receipt={by:string;at:number;revision:number};
const verdicts={pass:'قابل قبول',fail:'دارای ایراد',review:'نیاز به بررسی'};
export type LabRecord={verdict:keyof typeof verdicts;note:string;by:string;at:number};
type Job={id:number;body:string;operatorName?:string;recorded_at?:number;issued_at:number;state:string;report?:LabRecord};
const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tehran'});
const count=(n:number)=>n.toLocaleString('fa-IR');
const title=(v:FileInfo)=>v.name||v.version||v.id.slice(-10);
const stamp=(at:string|number)=>date.format(new Date(at));
const modelName=(m:Model)=>[m.name,m.model].filter(Boolean).join(' · ');
const currentName=(m:Model)=>m.activeVersion==='fixed-5600-500-889db2e4'?'زمان ثابت ۵۶۰۰/۵۰۰ · 889db2e4':m.activeVersion||m.active?.slice(-10)||'تعیین نشده';
const admin={role:'admin'};

function ResultText({report}:{report:LabRecord}){
 return <span className="bm-report">کارکرد · <strong>{verdicts[report.verdict]}</strong>{report.note&&' · '+report.note} <small>{report.by} · {stamp(report.at)}</small></span>;
}
export function LabResult({api,job,body,report,operator}:{api:Api;job:number;body:string;report?:LabRecord|null;operator:boolean}){
 const [saved,setSaved]=useState<LabRecord>(),[verdict,setVerdict]=useState(''),[note,setNote]=useState('');
 const [busy,lock]=useState(false),[error,fail]=useState('');
 const result=report||saved;
 if(result)return <ResultText report={result}/>;
 if(!operator)return <span>نتیجهٔ کارکرد ثبت نشده</span>;
 async function submit(){
  if(!verdict||busy)return;
  lock(true);fail('');
  try{setSaved(await api<LabRecord>({role:'board-operator'},{action:'lab-result',job:String(job),body,verdict,note:note.trim()}))}
  catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 return <details className="bm-result"><summary>ثبت نتیجهٔ کارکرد برد</summary>
 <p>پس از آزمون واقعی، نتیجهٔ سریال <bdi>{body}</bdi> را یک بار ثبت کنید. این گزارش مجوز تولید نیست.</p>
 <div className="hn-board-grid"><label className="field">نتیجهٔ کارکرد<select disabled={busy} value={verdict} onChange={e=>setVerdict(e.target.value)}>
 <option value="">انتخاب نتیجه</option>{Object.entries(verdicts).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
 <label className="field">شرح آزمون {verdict==='pass'?'(اختیاری)':'و علت'}<textarea rows={2} maxLength={400} disabled={busy} value={note} onChange={e=>setNote(e.target.value)}/></label>
 <button type="button" className="btn primary" disabled={!verdict||busy||verdict!=='pass'&&!note.trim()} onClick={()=>void submit()}>ثبت نهایی نتیجه</button></div>
 {error&&<p role="alert">{error}</p>}</details>;
}

const sections=[
 ['bank','بانک برنامه‌ها',Archive],['lab','مجوزهای آزمایشی',FlaskConical],['prod','برنامه‌های تولید',Factory],
 ['logs','سوابق و نتایج',History],['station','مدیریت ایستگاه',Settings]
] as const;
type Section=typeof sections[number][0];
type Props={api:Api;bank?:()=>void;history:ReactNode;station:ReactNode};
export function BoardManagement({api,bank,history,station}:Props){
 const [section,go]=useState<Section>('lab'),[models,list]=useState<Model[]>([]),[model,pick]=useState<Model>();
 const [generation,reload]=useState(0),[saving,lock]=useState(false),[loading,load]=useState(true),[error,fail]=useState('');
 const [decisions,showDecisions]=useState(false);
 useEffect(()=>{
  let live=true;
  load(true);fail('');
  void (async()=>{
   let after='';const rows:Model[]=[];
   do{
    const page:{models:Model[];after?:string}=await api({...admin,view:'models',overview:'1',after});
    if(!live)return;
    rows.push(...page.models);after=page.after||'';
   }while(after);
   list(rows);
  })().catch(e=>{if(live)fail(e.message)}).finally(()=>{if(live)load(false)});
  return ()=>{live=false};
 },[generation,api]);
 const lab=section==='lab',logs=section==='logs';
 function update(next:Model){
  pick(next);list(rows=>rows.map(m=>m.productId===next.productId?next:m));
 }
 const active=models.filter(m=>m.active||m.trialCount||m.hasPrograms);
 return <div className="bm">
 <nav aria-label="مدیریت پروگرام" className="bm-nav">{sections.map(([key,label,Icon])=>
 <button type="button" className="btn" key={key} aria-pressed={section===key} disabled={saving||key==='bank'&&!bank}
 onClick={()=>{if(key==='bank')bank?.();else{go(key);showDecisions(false)}}}><Icon size={18}/>{label}</button>)}</nav>
 {section==='station'?station:<>
 {logs?<OxygenHistory role="admin"/>:<OxygenPolicy key={section} role="admin" channel={lab?'lab':'production'}/>}
 {logs&&<div className="tools">{[false,true].map(d=><button type="button" key={String(d)} className={'btn '+(decisions===d?'primary':'')} onClick={()=>showDecisions(d)}>{d?'تاریخچهٔ مجوزها':'نتایج پروگرام'}</button>)}</div>}
 {logs&&!decisions?history:<>
 <div className="bm-head"><div><h3>{logs?'تاریخچهٔ مجوزهای هر مدل':lab?'کدام برنامه‌ها برای آزمایش در دسترس باشند؟':'برنامهٔ اصلی هر مدل'}</h3>
 <p>{logs?'تغییرات ثبت‌شدهٔ آزمایشی و تولید را برای یک مدل ببینید.':lab?'کارشناس می‌تواند چند برنامه را در بخش آزمایشی ببیند. برنامهٔ تولید ثابت می‌ماند.':'هر مدل فقط یک برنامهٔ تولید دارد. تغییر آن روی سفارش‌های جدید اثر می‌گذارد.'}</p></div>
 <button className="btn" type="button" disabled={loading||saving} onClick={()=>{pick(undefined);reload(generation+1)}}><RefreshCw size={16}/>تازه‌سازی</button></div>
 {loading?<p role="status">دریافت مدل‌ها…</p>:error?<p role="alert">{error}</p>:<>
 <label className="field"><span>مدل دستگاه</span><select value={model?.productId||''} disabled={saving} onChange={e=>pick(models.find(m=>m.productId===e.target.value))}>
 <option value="">همهٔ مدل‌ها · انتخاب برای بررسی</option>
 {models.map(m=><option value={m.productId} key={m.productId}>{modelName(m)}</option>)}</select></label>
 {!model?<><h3>مدل‌های دارای برنامه</h3>
 {active.length===0&&<p>برنامه‌ای پیدا نشد. برای دیدن فایل‌های ثبت‌شده، مدل را از فهرست بالا انتخاب کنید.</p>}
 {active.map(m=><article key={m.productId} className="bm-row"><strong>{modelName(m)}</strong><span>تولید · <bdi>{currentName(m)}</bdi></span>
 <span>آزمایشی · {count(m.trialCount||0)} فعال</span><button type="button" className="btn" onClick={()=>pick(m)}>{logs?'مشاهده':'مدیریت'}<ChevronLeft size={16}/></button></article>)}</>:
 <ModelDesk key={section+':'+model.productId} api={api} model={model} lab={lab} logs={logs} update={update} saving={saving} lock={lock}/>}
 </>}
 </>}
 </>}
 </div>;
}

function ModelDesk({api,model,lab,logs,update,saving,lock}:{api:Api;model:Model;lab:boolean;logs:boolean;update:(m:Model)=>void;saving:boolean;lock:(b:boolean)=>void}){
 const product=model.productId;
 const [data,set]=useState<Catalog>(),[pending,review]=useState<FileInfo>(),[error,fail]=useState('');
 const [receipt,notify]=useState<ReactNode>(),[checked,check]=useState(false),[loaded,ready]=useState(false);
 const [generation,reload]=useState(0);
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let live=true;
  set(undefined);review(undefined);fail('');check(false);ready(false);
  api<Catalog>({...admin,view:'versions',product}).then(d=>{
   if(!live)return;
   set(d);
   update({...model,...d.current,trialCount:d.trials?.items.filter(t=>t.selected).length||0});
  }).catch(e=>{if(live)fail(e.message)});
  return ()=>{live=false};
 },[product,generation]);
 useEffect(()=>{if(pending||receipt||error)box.current?.scrollIntoView({block:'start'})},[pending,receipt,error]);
 const trials=data?.trials?.items||[],versions=[...(data?.versions||[]),...(data?.candidates||[])];
 const options=lab?trials:versions;
 const trial=(id:string)=>trials.find(v=>v.id===id);
 const describe=(id:string)=>{
  const version=versions.find(v=>v.id===id),v=trial(id)||version;
  if(!v)return id.slice(-12);
  const versionName=version?.version||v.version;
  return title(v)+(versionName&&!title(v).includes(versionName)?' · '+versionName:'');
 };
 const selected=trials.filter(v=>v.selected).map(v=>v.id);
 const revoke=!!pending&&!!trial(pending.id)?.selected;
 const next=!pending?selected:revoke?selected.filter(id=>id!==pending.id):[...selected,pending.id];
 const group=(ids:string[])=>ids.map(describe).join('، ')||'هیچ برنامه‌ای';
 const action=lab?revoke?'لغو مجوز آزمایشی':'فعال‌سازی آزمایشی':'انتقال به تولید';
 function cancel(){review(undefined);check(false);ready(false);fail('')}
 async function save(){
  if(!data||!pending||saving||(!lab&&(!checked||!loaded)))return;
  lock(true);fail('');
  try{
   const result=lab?await api<Receipt>(admin,{action:'set-trials',product,ids:next.join(','),revision:String(data.trials!.revision),labHashes:next.map(id=>trial(id)!.hash).join(',')}):
    await api<Receipt>(admin,{action:'approve',product,firmware:pending.id,revision:String(model.revision),...(pending.hash?{productionHash:pending.hash}:{})});
   if(!result.by||!result.at)throw Error('رسید کامل دریافت نشد. پیش از تکرار، تاریخچه را بررسی کنید.');
   if(lab){
    set({...data,trials:{revision:result.revision,items:trials.map(v=>({...v,selected:next.includes(v.id)}))}});
    update({...model,trialCount:next.length});
   }else update({...model,active:pending.id,activeVersion:pending.version,revision:result.revision});
   notify(<div><strong>{action} انجام شد</strong>
    <p>{modelName(model)} · <bdi>{title(trial(pending.id)||pending)}</bdi></p>
    <p>ثبت‌کننده · {result.by} · {stamp(result.at)}</p>
    <p>{lab?'تولید تغییر نکرد.':'مجوزهای آزمایشی تغییر نکردند.'}</p></div>);
   cancel();
  }catch(e){cancel();fail((e as Error).message)}finally{lock(false)}
 }
 return <div className="bm">
 <div ref={box} className="bm">
 {receipt&&<div className="bm-success" role="status"><CheckCircle2 size={20}/>{receipt}</div>}
 {error&&<div className="notice error" role="alert">{error} <button type="button" className="btn" onClick={()=>reload(generation+1)}>بازخوانی مدل</button></div>}
 </div>
 {!data?!error&&<p>در حال بررسی نسخه‌ها…</p>:<>
 <div className="bm-summary"><strong>{modelName(model)}</strong><span>تولید فعلی · <bdi>{currentName(model)}</bdi></span><span>{count(selected.length)} برنامهٔ آزمایشی فعال</span></div>
 {logs?<Decisions api={api} product={product} group={group}/>:pending?
 <article className={'bm-preview '+(lab?'':'bm-production')}>
 <h3>پیش‌نمایش {action}</h3><strong>{describe(pending.id)}</strong>
 <small dir="ltr">{pending.board||versions.find(v=>v.id===pending.id)?.board} · {(pending.hash||pending.digest)?.slice(0,12)}</small>
 <div className="bm-diff"><div>اکنون<strong>{lab?group(selected):currentName(model)}</strong></div><div>پس از تأیید<strong>{lab?group(next):describe(pending.id)}</strong></div></div>
 <p>{lab?'برای همهٔ مسئولان مجاز پروگرام برد، در بخش آزمایشی با سریال آزمایشی. برنامهٔ تولید تغییر نمی‌کند.':'برنامهٔ سفارش‌های جدید تولید جایگزین می‌شود. سوابق قبلی و مجوزهای آزمایش محفوظ می‌مانند.'}</p>
 {!lab&&<><Evidence api={api} product={product} firmware={pending.id} ready={ready}/>
 <label className="hn-trial"><input type="checkbox" disabled={!loaded||saving} checked={checked} onChange={e=>check(e.target.checked)}/>
 <span>آزمون این فایل روی برد و سازگاری آن{pending.hash?' با HN-SWD-2':''} را بررسی کردم و انتخاب آن برای تولید را تأیید می‌کنم.</span></label></>}
 <div className="tools"><button type="button" className="btn primary" disabled={saving||!lab&&(!checked||!loaded)} onClick={()=>void save()}>{saving?'در حال ثبت…':'تأیید و '+action}</button>
 <button type="button" className="btn" disabled={saving} onClick={cancel}>انصراف</button></div>
 </article>:<>
 {!options.length&&<p className="notice">برای این مدل فایل سازگار {lab?'آزمایشی':'تولید'} پیدا نشد. مدل دستگاه و مشخصات فایل را در بانک برنامه‌ها بررسی کنید.</p>}
 {options.map(v=>{
  const active=lab?trial(v.id)?.selected:v.id===model.active;
  const available=!lab||trial(v.id)?.available;
  const digest=v.hash||v.digest;
  const file=versions.find(f=>f.id===v.id);
  return <article className="bm-card" key={v.id}>
  <div className="bm-head"><strong>{trial(v.id)?.name||title(v)}</strong><span className={'bm-tag '+(active?'is-active':'')}>{!available?'فایل منطبق موجود نیست':active?lab?'فعال برای آزمایش':'نسخهٔ فعلی تولید':lab?'غیرفعال':'گزینهٔ جایگزین'}</span></div>
  <small dir="ltr">{[file?.version||v.version,file?.board,digest?.slice(0,12)].filter(Boolean).join(' · ')}</small>
  <p>{v.notes||'توضیحی برای این نسخه ثبت نشده است.'}</p>
  {(lab||!active)&&<button type="button" className={'btn '+(lab&&!active?'primary':'')} disabled={saving||!!error||!available}
   onClick={()=>{notify('');review(v)}}>{lab?active?'لغو مجوز آزمایشی':'فعال‌سازی آزمایشی':'انتقال به تولید'}</button>}
  </article>
 })}
 </>}
 </>}
 </div>;
}

function Decisions({api,product,group}:{api:Api;product:string;group:(ids:string[])=>string}){
 const [data,set]=useState<Page<Decision>>(),[error,fail]=useState(''),[busy,lock]=useState(false);
 async function load(before?:number){
  lock(true);fail('');
  try{
   const page=await api<Page<Decision>>({...admin,view:'decisions',product,...(before?{before:String(before)}:{})});
   set({items:[...(data?.items||[]),...page.items],before:page.before});
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{void load()},[product]);
 return <><p className="subtle">تاریخچهٔ تغییر تولید از نسخهٔ ۲۷۵ ثبت می‌شود. مجوزهای آزمایشی قبلی با سوابق موجود نمایش داده می‌شوند.</p>
 {error&&<p role="alert">{error}</p>}
 {data&&!data.items.length&&<p>تغییری در سوابق موجود ثبت نشده است.</p>}
 {data?.items.map(d=><div className="bm-card" key={d.cursor}><strong>{d.lab?'آزمایشی':'تولید'} · {d.by} · {stamp(d.at)}</strong>
 <p>قبل · {group(d.previous)}</p><p>بعد · {group(d.next)}</p></div>)}
 {busy?<p>در حال دریافت…</p>:(data?.before||error)&&<button type="button" className="btn" onClick={()=>void load(data?.before)}>دریافت سوابق</button>}</>;
}
function Evidence({api,product,firmware,ready}:{api:Api;product:string;firmware:string;ready:(v:boolean)=>void}){
 const [items,set]=useState<Job[]>([]),[before,more]=useState<number>(),[error,fail]=useState(''),[busy,lock]=useState(true);
 const live=useRef(true);
 async function load(){
  lock(true);fail('');ready(false);
  try{
   const page=await api<{jobs:Job[];before?:number}>({...admin,view:'history',lab:'1',product,firmware,...(before?{before:String(before)}:{})});
   if(!live.current)return;
   set([...items,...page.jobs]);more(page.before);ready(true);
  }catch(e){if(live.current)fail((e as Error).message)}finally{lock(false)}
 }
 useEffect(()=>{live.current=true;void load();return ()=>{live.current=false}},[]);
 const done=items.filter(j=>j.state==='done');
 return <div className="bm-evidence"><strong>آزمون‌های همین فایل</strong>
 {items.length>0&&<p>{count(done.length)} پروگرام موفق از {count(items.length)} مورد {before?'نمایش‌داده‌شده':''} · {count(done.filter(j=>j.report).length)} گزارش کارکرد</p>}
 {items.length===0&&!busy&&!error&&<p>سابقهٔ آزمایشی برای این فایل ثبت نشده است.</p>}
 {items.map(j=><div key={j.id}><bdi>{j.body}</bdi> · {j.operatorName} · {stamp(j.recorded_at||j.issued_at)} · {j.state==='done'?'پروگرام موفق':j.state==='failed'?'پروگرام ناموفق':j.state==='expired'?'مهلت تمام شده':'در انتظار نتیجه'}
 {j.report?<ResultText report={j.report}/>:j.state==='done'&&<span> · کارکرد ثبت نشده</span>}</div>)}
 {busy&&<p>دریافت سوابق…</p>}{error&&<p role="alert">{error}</p>}
 {!busy&&(before||error)&&<button className="btn" type="button" onClick={()=>void load()}>{error?'تلاش مجدد':'سوابق بیشتر'}</button>}
 </div>;
}
