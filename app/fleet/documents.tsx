import {useEffect, useState} from 'react';
import type {CostSource} from '@/lib/fleet-cost-contract';
import {localDay} from '@/lib/persian-date';
import {CalendarClock, CircleCheck, CircleAlert, History, ShieldCheck, ClipboardCheck} from 'lucide-react';
import {formatDate,formatDateTime,latinDigits,parseCalendarDay,persianDigits} from '@/lib/persian-date';
import {documentKinds,documentState,kinds,daysBetween,type DocumentKind,type FleetDocument,type VehicleBrief} from '@/lib/fleet-documents';

const groups = [
  ['valid','معتبر', CircleCheck],
  ['near','نزدیک سررسید', CalendarClock],
  ['expired','منقضی‌شده', CircleAlert],
] as const;
type Focus=(id:string,kind:DocumentKind)=>void;
export function FleetSummary({vehicles,today,focus}:{vehicles:VehicleBrief[];today:string;focus:Focus}){
  const [filter,set]=useState(''), [limit,show]=useState(6);
  const docs=vehicles.flatMap(v=>kinds.map(kind=>{
    const d=v.documents?.[kind];
    return {v,kind,d,state:d?documentState(d,today):null};
  }));
  const counts:Record<string,number>={};
  for(const doc of docs){const key=doc.state?.group||'missing';counts[key]=(counts[key]||0)+1;}
  const rows=filter?docs.filter(x=>(x.state?.group||'missing')===filter).sort((a,b)=>(a.d?.end||'').localeCompare(b.d?.end||'')):[];
  function choose(key:string){set(filter===key?'':key);show(6);}
  return <section className="fleet-summary" aria-label="سررسید مدارک">
    <div className="fd-title"><h2>بیمه و معاینه فنی</h2><small>تعداد مدارک · {formatDate(today)}</small></div>
    <div className="fd-counts">{groups.map(([key,title,Icon])=>
      <button type="button" className={'fd-count fd-'+key} aria-pressed={filter===key} key={key} onClick={()=>choose(key)}>
        <Icon size={20} aria-hidden/><strong>{persianDigits(String(counts[key]||0))}</strong><span>{title}</span>
      </button>)}</div>
    <div className="fd-links">
      {counts.missing>0&&<button type="button" onClick={()=>choose('missing')} aria-pressed={filter==='missing'}>{persianDigits(String(counts.missing))} مدرک ثبت‌نشده</button>}
      {counts.future>0&&<button type="button" onClick={()=>choose('future')} aria-pressed={filter==='future'}>{persianDigits(String(counts.future))} در انتظار شروع اعتبار</button>}
      {filter&&<button type="button" onClick={()=>choose('')}>بستن فهرست</button>}
    </div>
    {filter&&<div>{!rows.length&&<p>مدرکی با این وضعیت وجود ندارد.</p>}
      {rows.slice(0,limit).map(({v,kind,state,d})=><button type="button" className="fd-result" key={v.id+kind} onClick={()=>focus(v.id,kind)}>
        <strong>{v.name} · {v.plate}</strong><span>{documentKinds[kind]}</span><span>{d?formatDate(d.end)+' · '+state?.label:'ثبت اولیه'}</span>
      </button>)}
      {rows.length>limit&&<button type="button" className="btn" onClick={()=>show(n=>n+6)}>نمایش بیشتر</button>}
    </div>}
  </section>;
}
type Api=(q:string)=>Promise<any>;
type Entry={id:string;document:FleetDocument;actor:string;at:string;photos?:boolean;previous?:string};
function DocumentHistory({fileCost,api,vehicle,kind}:{fileCost:(value:CostSource)=>void;api:Api;vehicle:string;kind:DocumentKind}){
  const [page,go]=useState(0),[list,save]=useState<Entry[]>([]),[more,next]=useState(false),[error,fail]=useState(''),[busy,lock]=useState(true);
  const [image,view]=useState({key:'',src:''});
  useEffect(()=>{
    let live=true;
    lock(true);fail('');view({key:'',src:''});
    api('?vehicle='+encodeURIComponent(vehicle)+'&documentKind='+kind+'&page='+page)
      .then(r=>{if(live){save(r.history);next(r.more);}})
      .catch(e=>{if(live)fail(e.message);}).finally(()=>{if(live)lock(false);});
    return ()=>{live=false;};
  },[vehicle,kind,page]);
  async function photo(key:string){
    if(image.key===key){view({key:'',src:''});return;}
    try{const r=await api('?evidence='+encodeURIComponent(key));view({key,src:r.photos.document});}
    catch(e){fail((e as Error).message);}
  }
  return <div className="fd-history">
    <strong>سوابق {documentKinds[kind]}</strong>
    {error&&<p role="alert">{error}</p>}
    {busy?<p>در حال دریافت…</p>:list.map(({id,document:d,at,actor,photos,previous})=>
      <article key={id}><b>{previous?'تمدید':'ثبت اولیه'} · {d.issuer} · شماره {d.ref}</b>
        <div>از {formatDate(d.start)} تا {formatDate(d.end)}</div>
        {d.amount!=null&&<span>{d.amount.toLocaleString('fa-IR')} تومان</span>}
        {d.discount!=null&&<span> · تخفیف {d.discount.toLocaleString('fa-IR')}٪</span>}
        <small>{actor} · {formatDateTime(at)}</small>
        {d.amount!==0&&<button type="button" className="btn" onClick={()=>fileCost({id,category:kind,amount:d.amount,ref:d.ref,photo:!!photos,day:localDay(at)})}>ثبت هزینه این مدرک</button>}
        {photos&&<button type="button" className="btn" onClick={()=>void photo(id)}>{image.key===id?'بستن تصویر':'تصویر مدرک'}</button>}
        {image.key===id&&<img alt="تصویر مدرک خودرو" src={image.src}/>}
      </article>)}
    {page>0&&<button type="button" className="btn" disabled={busy} onClick={()=>go(page-1)}>جدیدتر</button>}
    {more&&<button type="button" className="btn" disabled={busy} onClick={()=>go(page+1)}>قدیمی‌تر</button>}
  </div>;
}
export function VehicleDocs({fileCost,v,today,api,edit,selected}:{fileCost:(value:CostSource)=>void;v:VehicleBrief;today:string;api:Api;edit:(kind:DocumentKind)=>void;selected:string}){
 const [history,toggle]=useState('');
 return <section className="fd-docs" aria-label="مدارک خودرو">
  <h3>بیمه و معاینه فنی</h3>
  {kinds.map(kind=>{
    const doc=v.documents?.[kind],state=doc&&documentState(doc,today),Icon=kind==='inspection'?ClipboardCheck:ShieldCheck;
    return <div key={kind} id={'fleet-'+kind} className={'fd-row'+(selected===kind?' fd-selected':'')}>
      <div className="fd-line"><div><strong><Icon size={18} aria-hidden/>{documentKinds[kind]}</strong>
        <small>{doc?doc.issuer+' · '+doc.ref:'هنوز ثبت نشده'}</small></div>
        {doc&&state&&<div>تا {formatDate(doc.end)}<small className={'fd-'+state.group}>{state.label}</small></div>}
        <div className="fd-actions">
          {doc&&<button type="button" className="btn" aria-expanded={history===kind} aria-label={'سوابق '+documentKinds[kind]} onClick={()=>toggle(history===kind?'':kind)}><History size={16}/>سوابق</button>}
          <button type="button" className="btn" aria-label={(doc?'تمدید ':'ثبت اولیه ')+documentKinds[kind]} onClick={()=>edit(kind)}>{doc?'تمدید':'ثبت اولیه'}</button>
        </div>
      </div>
      {doc&&history===kind&&<DocumentHistory fileCost={fileCost} key={doc.id} api={api} vehicle={v.id} kind={kind}/>}
    </div>;
  })}
 </section>;
}
function solar(raw:string){
  const s=latinDigits(raw.trim()).replace(/[\u200e\u200f]/g,'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1/$2/$3');
  return /^(13|14|15)\d\d[/-]/.test(s)?parseCalendarDay(s):'';
}
export function DocumentFields({kind,v}:{kind:DocumentKind;v:VehicleBrief}){
  const old=v.documents?.[kind],inspection=kind==='inspection';
  const [start,from]=useState(''),[end,to]=useState('');
  function dateInput(title:string,name:string,value:string,set:(s:string)=>void){
    const iso=solar(value);
    return <label className="field">{title} (شمسی)
      <input dir="ltr" inputMode="numeric" placeholder="۱۴۰۵/۰۱/۱۵" required maxLength={10} value={value}
        onChange={e=>set(e.target.value)} onBlur={()=>{if(iso)set(formatDate(iso));}}/>
      <input type="hidden" name={name} value={iso}/>
      {value.length>=8&&!iso&&<small role="alert">تاریخ شمسی معتبر وارد کنید.</small>}
    </label>;
  }
  return <>
    <p className="fd-note">{v.name} · {v.plate} · {documentKinds[kind]}<br/>
      {old?'مدرک قبلی با شماره '+old.ref+' تا '+formatDate(old.end)+' در سوابق می‌ماند.':'مشخصات مدرک فعلی را وارد کنید.'}
    </p>
    <input type="hidden" name="documentKind" value={kind}/>
    {old&&<input type="hidden" name="item" value={old.id}/>}
    <label className="field">{inspection?'مرکز معاینه فنی':'شرکت بیمه'}<input name="issuer" required maxLength={160} defaultValue={old?.issuer}/></label>
    <label className="field">{inspection?'شماره گواهی':'شماره بیمه‌نامه'}<input name="ref" required maxLength={80}/></label>
    {dateInput('شروع اعتبار','start',start,from)}
    {dateInput('پایان اعتبار','end',end,to)}
    <label className="field">مبلغ به تومان (اختیاری)<input type="number" min={0} max={1e12} name="amount"/></label>
    {!inspection&&<label className="field">درصد تخفیف (اختیاری)<input type="number" min={0} max={100} step="any" name="discount"/></label>}
    <label className="field">تصویر مدرک (اختیاری)<input type="file" accept="image/*" name="photo"/></label>
    {old&&solar(start)&&daysBetween(solar(start),old.end)>1&&<p className="fd-note" role="alert">بین دو دوره فاصله می‌افتد. تاریخ‌ها را بررسی کنید.</p>}
    <small className="fd-note">یادآوری در ۳۰، ۱۵، ۷ و ۱ روز مانده، روز سررسید و پس از انقضا هر روز در «یادآورهای من» نمایش داده می‌شود.</small>
  </>;
}
