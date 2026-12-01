'use client';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {useState,type FormEvent} from 'react';
import {Cylinder as OxygenIcon,Wind,Gauge} from 'lucide-react';
import {estimateCylinderOxygen,groupedOxygenSections,oxygenSections,type OxygenSection,type OxygenEstimate} from '@/lib/hospital-oxygen';

import {estimateHospitalNetwork,estimateSurgicalAir,hospitalNetworkRules,type HospitalNetwork} from '@/lib/hospital-air-vacuum';

import {normalizeSurvey,type SurveyAnswers,type HtmSurvey,type CylinderSurvey} from '@/lib/hospital-gas-survey-contract';

type Questionnaire=(answers:SurveyAnswers)=>Promise<void>;
const networkLabels={air:'هوای پزشکی ۴ بار',vacuum:'وکیوم پزشکی'};
const networkIcons={air:Wind,vacuum:Gauge};
const networks=['air','vacuum'] as const;
const format=(value:number)=>value.toLocaleString('fa-IR',{maximumFractionDigits:3});
const sections=Object.entries(oxygenSections) as [OxygenSection,(typeof oxygenSections)[OxygenSection]][];
const wardSections=[...groupedOxygenSections,"maternityWard"] as const;
const groups=[...new Set(sections.map(([,section])=>section.group))];
type Ward={id:string;kind:OxygenSection;count:string;department:string};
type Cylinder={volume:string;count:string};
const emptyCylinder=():Cylinder=>({volume:'',count:''});

export function HospitalOxygenCapacity({initial,onSubmit}:{initial?:SurveyAnswers;onSubmit?:Questionnaire}={}){
 const [method,setMethod]=useState<'htm'|'cylinder'>(initial?.method||'htm');
 return <section className="panel inside" dir="rtl">
  <h2>ظرفیت‌سنجی اولیه گازهای بیمارستانی</h2>
  <div className="tools" aria-label="روش ظرفیت‌سنجی">
   <button data-pair-open="hospital-oxygen-capacity:7d1868b9ad51" type="button" className={method==='htm'?'btn primary':'btn'} aria-pressed={method==='htm'} onClick={()=>setMethod('htm')}>روش HTM</button>
   <button data-pair-open="hospital-oxygen-capacity:2d38550f78a7" type="button" className={method==='cylinder'?'btn primary':'btn'} aria-pressed={method==='cylinder'} onClick={()=>setMethod('cylinder')}>تطبیق کپسولی اکسیژن</button>
  </div>
  <div hidden={method!=='htm'}><HtmForm initial={initial?.method==="htm"?initial:undefined} onSubmit={onSubmit}/></div>
  <div hidden={method!=='cylinder'}><CylinderForm initial={initial?.method==="cylinder"?initial:undefined} onSubmit={onSubmit}/></div>
  <p>انتخاب دستگاه به تأیید فنی اوج مصرف، فشار، خلوص، شرایط محل و منبع پشتیبان نیاز دارد.</p>
 </section>;
}

function initialRows(initial?:HtmSurvey){
 const base:Partial<Record<OxygenSection,Ward>>={},wards:Ward[]=[];
 const coverage:Record<string,Partial<Record<HospitalNetwork,string>>>={};
 for(const [index,row] of (initial?.rows||[]).entries()){
  const id=base[row.kind]?String(index):row.kind;
  const unit={id,kind:row.kind,count:String(row.count),department:row.department||''};
  if(base[row.kind])wards.push(unit);else base[row.kind]=unit;
  coverage[id]={air:row.air===undefined?'':String(row.air),vacuum:row.vacuum===undefined?'':String(row.vacuum)};
 }
 return {base,wards,coverage};
}
function HtmForm({initial,onSubmit}:{initial?:HtmSurvey;onSubmit?:Questionnaire}){
 const [seed]=useState(()=>initialRows(initial));
 const [selected,setSelected]=useState({air:initial?.air??false,vacuum:initial?.vacuum??false});
 const [coverage,setCoverage]=useState<Record<string,Partial<Record<HospitalNetwork,string>>>>(seed.coverage);
 const [surgical,setSurgical]=useState(initial?.surgicalRooms!==undefined),[surgicalRooms,setSurgicalRooms]=useState(initial?.surgicalRooms?.toString()||'');
 const [otherSurgical,setOtherSurgical]=useState(initial?.otherSurgical??false),[dentalSurgical,setDentalSurgical]=useState(initial?.dentalSurgical?.toString()||''),[dentalAir,setDentalAir]=useState(initial?.dentalAir?.toString()||'');
 const [counts,setCounts]=useState<Partial<Record<OxygenSection,string>>>(Object.fromEntries(Object.entries(seed.base).map(([kind,row])=>[kind,row.count])));
 const [wardGroups,setWardGroups]=useState<Partial<Record<OxygenSection,string>>>(Object.fromEntries(Object.entries(seed.base).map(([kind,row])=>[kind,row.department])));
 const [wards,setWards]=useState<Ward[]>(seed.wards);
 const [specialUse,setSpecialUse]=useState(initial?.specialUse||'unknown'),[extra,setExtra]=useState(initial?.extraPeakLpm?.toString()||'');
 const [result,setResult]=useState<OxygenEstimate|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 function clear(){setResult(null);setError('');}
 const activeRows=[...sections.map(([kind])=>({id:kind,kind,count:counts[kind]||'',department:wardGroups[kind]||''})),...wards].filter(row=>Number(row.count)>0);
 function coverageInput(id:string,kind:OxygenSection,count:string){
  if(!Number(count))return null;
  return networks.filter(network=>selected[network]&&hospitalNetworkRules[network][kind]?.[0]).map(network=>{
   const input=coverage[id]?.[network]??'';
   const update=(value:string)=>{setCoverage(current=>({...current,[id]:{...current[id],[network]:value}}));clear();};
   return <div key={network} className="tools">
    <label className="field">{networkLabels[network]} · تعداد {kind==='theatre'||kind==='maternityTheatre'?'مجموعهٔ عمل':oxygenSections[kind].unit}<input type="number" min="0" max={count} step="1" value={input==='all'?count:input} onChange={e=>update(e.target.value)}/></label>
    <button data-pair-open="hospital-oxygen-capacity:3177ec4821fa" type="button" className="btn" aria-pressed={input==='all'} onClick={()=>update('all')}>همهٔ این ردیف</button>
   </div>;
  });
 }
 function networkResult(network:HospitalNetwork){
  const rows=activeRows.flatMap(row=>{
   if(!hospitalNetworkRules[network][row.kind]?.[0])return [];
   const value=coverage[row.id]?.[network];
   return [{kind:row.kind,count:value==='all'?Number(row.count):value===''||value===undefined?null:Number(value),department:row.department}];
  });
  return estimateHospitalNetwork(network,network==='air'?[...rows,{kind:'airDental',count:Number(dentalAir)}]:rows);
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;clear();setBusy(true);
  try{

   if(onSubmit){
    const rows=activeRows.map(row=>{
     const item:{kind:OxygenSection;count:number;department?:string;air?:number;vacuum?:number}={kind:row.kind,count:Number(row.count),...(row.department.trim()?{department:row.department}:{})};
     for(const network of networks){
      if(!selected[network]||!hospitalNetworkRules[network][row.kind]?.[0])continue;
      const value=coverage[row.id]?.[network];
      if(value!==undefined&&value!=='')item[network]=value==='all'?item.count:Number(value);
     }
     return item;
    });
    await onSubmit(normalizeSurvey({method:'htm',rows,...selected,specialUse,...(specialUse==='assessed'?{extraPeakLpm:Number(extra)}:{}),...(selected.air&&dentalAir?{dentalAir:Number(dentalAir)}:{}),...(surgical?{surgicalRooms:Number(surgicalRooms),otherSurgical,dentalSurgical:Number(dentalSurgical)}:{})}));
    return;
   }
   const rows=activeRows.map(row=>({kind:row.kind,count:Number(row.count),...(row.kind!=="maternityWard"&&row.department.trim()?{department:row.department}:{})}));
   const response=await dailyFormFetch('/api/build-intake/oxygen-capacity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rows,specialUse,...(specialUse==='assessed'?{extraPeakLpm:Number(extra)}:{})})});
   const data=await response.json() as OxygenEstimate&{error?:string};
   if(!response.ok)throw Error(data.error||'محاسبه انجام نشد.');
   setResult(data);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <form onSubmit={submit}>
  <fieldset disabled={busy} className="space-y-4">
   <legend>روش HTM</legend>
   <p>تعداد تخت، اتاق یا جایگاه را در ردیف بخش مربوط وارد کنید. بخش‌های بدون مصرف را خالی بگذارید.</p>
   <div className="hospital-network-options" role="group" aria-label="خروجی‌های ظرفیت‌سنجی">
    <div className="hospital-network-option is-active"><OxygenIcon aria-hidden="true"/><strong>اکسیژن</strong><small>خروجی پایه</small></div>
    {networks.map(network=>{
     const Icon=networkIcons[network];
     return <button data-pair-open="hospital-oxygen-capacity:4ba01db5b7c1" data-pair-item={JSON.stringify([network])} type="button" key={network} className="hospital-network-option" aria-pressed={selected[network]} onClick={()=>{setSelected(current=>({...current,[network]:!current[network]}));clear();}}>
      <Icon aria-hidden="true"/><strong>{networkLabels[network]}</strong><small>{selected[network]?'فعال':'افزودن خروجی'}</small>
     </button>;
    })}
   </div>
   {(selected.air||selected.vacuum)&&<p>خانهٔ خالی یعنی پوشش هنوز مشخص نیست. برای بخش بدون نیاز، صفر وارد کنید. مصرف‌های خارج از ردیف‌های جدول به بررسی فنی نیاز دارند.</p>}
   {groups.map(group=><fieldset key={group} className="flow-card">
    <legend>{group}</legend>
    <div className="form-grid">{sections.filter(([,section])=>section.group===group).map(([kind,section])=><div key={kind}><label className="field">
     {section.label} · تعداد {section.unit}
     <input type="number" min="0" max="10000" step="1" value={counts[kind]||''} onChange={e=>{setCounts({...counts,[kind]:e.target.value});clear();}}/>
    </label>{coverageInput(kind,kind,counts[kind]||'')}</div>)}</div>
   </fieldset>)}
   <details open={wards.length>0||undefined}>
    <summary>تفکیک چند واحد بستری در یک دپارتمان</summary>
    <p>تعداد تخت هر واحد را جدا وارد کنید و برای واحدهای یک دپارتمان نام گروه یکسان بنویسید.</p>
    {wardSections.map(kind=><label key={kind} className="field">نام گروه ردیف اصلی {oxygenSections[kind].label}<input maxLength={80} value={wardGroups[kind]||''} onChange={e=>{setWardGroups({...wardGroups,[kind]:e.target.value});clear();}}/></label>)}
    {wards.map((row,index)=><div data-pair-row={JSON.stringify(row.id)} className="form-grid" key={row.id}>
     <label className="field">نوع واحد<select value={row.kind} onChange={e=>{setWards(wards.map((r,i)=>i===index?{...r,kind:e.target.value as OxygenSection}:r));clear();}}>{wardSections.map(kind=><option key={kind} value={kind}>{oxygenSections[kind].label}</option>)}</select></label>
     <label className="field">تعداد تخت<input type="number" min="1" max="10000" step="1" required value={row.count} onChange={e=>{setWards(wards.map((r,i)=>i===index?{...r,count:e.target.value}:r));clear();}}/></label>
     <label className="field">نام گروه<input maxLength={80} value={row.department} onChange={e=>{setWards(wards.map((r,i)=>i===index?{...r,department:e.target.value}:r));clear();}}/></label>
     {coverageInput(row.id,row.kind,row.count)}<button data-pair-open="hospital-oxygen-capacity:046f81dec577" type="button" className="btn" onClick={()=>{setWards(wards.filter((_,i)=>i!==index));clear();}}>حذف واحد</button>
    </div>)}
    <button data-pair-open="hospital-oxygen-capacity:35ce77095289" type="button" className="btn" disabled={wards.length+sections.length>=100} onClick={()=>{setWards([...wards,{id:crypto.randomUUID(),kind:'ward',count:'',department:''}]);clear();}}>افزودن واحد بستری</button>
   </details>
   {selected.air&&<label className="field">اتاق‌های جراحی عمدهٔ دهان دارای هوای پزشکی (اختیاری)<input type="number" min="0" max="10000" step="1" value={dentalAir} onChange={e=>{setDentalAir(e.target.value);clear();}}/></label>}
   <label className="hospital-network-check"><input type="checkbox" checked={surgical} onChange={e=>{setSurgical(e.target.checked);clear();}}/> ابزار جراحی پنوماتیک متصل به شبکهٔ ۷ بار دارید؟</label>
   {surgical&&<fieldset className="flow-card">
    <legend>هوای جراحی ۷ بار</legend>
    <label className="field">تعداد اتاق‌های عمل ارتوپدی یا جراحی اعصابِ متصل<input type="number" min="0" max="10000" step="1" value={surgicalRooms} required onChange={e=>{setSurgicalRooms(e.target.value);clear();}}/></label>
    <label className="hospital-network-check"><input type="checkbox" checked={otherSurgical} onChange={e=>{setOtherSurgical(e.target.checked);clear();}}/> کارگاه تجهیزات یا کلینیک شکستگی به همین شبکه وصل است</label>
    <label className="field">دبی طراحی ابزارهای دندان‌پزشکی متصل، در صورت وجود (لیتر بر دقیقه)<input type="number" min="0" max="100000" step="any" value={dentalSurgical} onChange={e=>{setDentalSurgical(e.target.value);clear();}}/></label>
   </fieldset>}
   <label className="field">مصرف ویژهٔ اکسیژن خارج از ردیف‌ها، مثل اکسیژن پُردبی<select value={specialUse} onChange={e=>{setSpecialUse(e.target.value as HtmSurvey["specialUse"]);clear();}}><option value="unknown">هنوز بررسی نشده</option><option value="none">مصرف اضافه ندارد</option><option value="assessed">دبی افزوده مشخص است</option></select></label>
   {specialUse==='assessed'&&<label className="field">دبی افزودهٔ اوج پس از حذف هم‌پوشانی (لیتر بر دقیقه)<input type="number" min="0" max="100000" step="any" value={extra} required onChange={e=>{setExtra(e.target.value);clear();}}/></label>}
   <button type="submit" className="btn primary">{busy?'در حال پردازش…':onSubmit?'ارسال پاسخ':'محاسبه ظرفیت اولیه'}</button>
  </fieldset>
  {error&&<p className="notice error" role="alert">{error}</p>}
  {result&&<div className="notice space-y-2" aria-live="polite">
   <h3>اکسیژن</h3><p><strong>دبی پایهٔ شبکه</strong> · {format(result.subtotalLpm)} لیتر بر دقیقه</p>
   {result.designLpm===null?<p>جمع دبی طراحی پس از تعیین مصرف ویژه مشخص می‌شود.</p>:<p><strong>دبی طراحی در سناریوی واردشده</strong> · {format(result.designLpm)} لیتر بر دقیقه، معادل {format(result.designM3h!)} مترمکعب بر ساعت</p>}
  </div>}
  {result&&networks.filter(network=>selected[network]).map(network=><FlowResult key={network} title={networkLabels[network]} flow={networkResult(network)} pending="تعداد جایگاه‌های تحت پوشش را در ردیف‌های مربوط مشخص کنید."/>)}
  {result&&surgical&&<FlowResult title="هوای جراحی ۷ بار" flow={estimateSurgicalAir(Number(surgicalRooms),otherSurgical,Number(dentalSurgical))} pending="جدول ۲۰ برای دقیقاً چهار اتاق قاعدهٔ صریح ندارد. دبی این حالت نیاز به بررسی فنی دارد."/>}
 </form>;
}

function FlowResult({title,flow,pending}:{title:string;flow:number|null;pending:string}){
 return <section className="notice" aria-live="polite"><h3>{title}</h3>{flow===null?<p>{pending}</p>:<p>دبی طراحی · {format(flow)} لیتر بر دقیقه، معادل {format(flow*0.06)} مترمکعب بر ساعت</p>}</section>;
}

function CylinderForm({initial,onSubmit}:{initial?:CylinderSurvey;onSubmit?:Questionnaire}){
 const [rows,setRows]=useState<Cylinder[]>(initial?.rows.map(row=>({volume:String(row.volume),count:String(row.count)}))||[emptyCylinder()]);
 const [pressure,setPressure]=useState(initial?.pressure.toString()||'120'),[hours,setHours]=useState(initial?.peakHours.toString()||'');
 const [result,setResult]=useState<ReturnType<typeof estimateCylinderOxygen>|null>(null);
 function change(index:number,field:keyof Cylinder,value:string){setRows(rows.map((row,i)=>i===index?{...row,[field]:value}:row));setResult(null);}
 const [sending,setSending]=useState(false),[error,setError]=useState('');
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(sending)return;
  setError('');
  const entries=rows.map(row=>({volume:Number(row.volume),count:Number(row.count)}));
  if(!onSubmit){setResult(estimateCylinderOxygen(entries,Number(pressure),Number(hours)));return;}
  setSending(true);
  try{await onSubmit(normalizeSurvey({method:'cylinder',rows:entries,pressure:Number(pressure),peakHours:Number(hours)}));}
  catch(error){setError((error as Error).message);}finally{setSending(false);}
 }
 return <form onSubmit={submit}>
  <fieldset className="space-y-4" disabled={sending}>
   <legend>تطبیق کپسولی اکسیژن</legend>
   <p>برای هر اندازهٔ کپسول، حجم اسمی و مصرف روزانه را وارد کنید. برآورد اوج فرض می‌کند کل حجم روزانه در ساعت‌های اوج مصرف شود.</p>
   {rows.map((row,index)=><div className="form-grid" key={index}>
    <label className="field">حجم اسمی کپسول (لیتر)<input type="number" min="0.1" max="1000" step="any" required value={row.volume} onChange={e=>change(index,'volume',e.target.value)}/></label>
    <label className="field">تعداد کپسول مصرفی در روز<input type="number" min="0.001" max="100000" step="any" required value={row.count} onChange={e=>change(index,'count',e.target.value)}/></label>
    {rows.length>1&&<button data-pair-open="hospital-oxygen-capacity:445734f07547" type="button" className="btn" onClick={()=>{setRows(rows.filter((_,i)=>i!==index));setResult(null);}}>حذف اندازه</button>}
   </div>)}
   <button data-pair-open="hospital-oxygen-capacity:294223ff87a1" type="button" className="btn" onClick={()=>{setRows([...rows,emptyCylinder()]);setResult(null);}}>افزودن اندازهٔ کپسول</button>
   <div className="form-grid">
    <label className="field">فشار پرشدن کپسول (بار)<input type="number" min="1" max="400" step="any" value={pressure} required onChange={e=>{setPressure(e.target.value);setResult(null);}}/></label>
    <label className="field">چند ساعت در روز اوج مصرف دارید؟<input type="number" min="0.01" max="24" step="any" value={hours} required onChange={e=>{setHours(e.target.value);setResult(null);}}/></label>
   </div>
   <button type="submit" className="btn primary">{sending?"در حال ارسال…":onSubmit?"ارسال پاسخ":"محاسبه ظرفیت اولیه"}</button>
  </fieldset>
  {result&&<div className="notice space-y-2" aria-live="polite">
   <p>حجم تقریبی روزانه · {format(result.volume)} لیتر</p>
   <p>میانگین شبانه‌روز · {format(result.average)} لیتر بر دقیقه</p>
   <p><strong>برآورد دبی در ساعت‌های اوج</strong> · {format(result.peak)} لیتر بر دقیقه، معادل {format(result.peak*0.06)} مترمکعب بر ساعت</p>
   <p>اختلاف اوج برآوردی با میانگین شبانه‌روز · {format(result.peak-result.average)} لیتر بر دقیقه</p>
  </div>}
 </form>;
}
