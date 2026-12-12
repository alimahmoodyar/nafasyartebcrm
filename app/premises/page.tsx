'use client';
import {useEffect,useState} from 'react';
import {Building2} from 'lucide-react';
import {NumberInput} from '@/components/trace/number-input';
import {SolarCalendarDate} from '@/components/trace/solar-calendar-date';
import {formatDate,formatDateTime,latinDigits} from '@/lib/persian-date';
import {matchesPremises,premisesOwnership,premisesUseKeys,premisesUses,type PremisesSearch} from '@/lib/premises-contract';
import '@/components/trace/line-manager-home.css';

const states={active:'فعال',inactive:'غیرفعال'};
type Form={title:string;address:string;usages:string[];deed:string;parcel:string;constructionYear:string;acquisitionDay:string;landArea:string;buildingArea:string;
 ownership:keyof typeof premisesOwnership;state:keyof typeof states;id?:string;revision?:number};
const categories={all:'همه املاک',owned:'ملکی',leased:'استیجاری',inactive:'غیرفعال'};
type Category=keyof typeof categories;
const linkStates:Record<string,string>={draft:'پیش‌نویس',review:'در انتظار تأیید مالی',active:'فعال',approved:'مصوب',terminated:'خاتمه‌یافته',closed:'بسته',rejected:'ردشده',cancelled:'متوقف',inactive:'غیرفعال'};
type Row={links:{type:string;title:string;state:string;reference:string;number:string;startDay:string;endDay:string}[];id:string;revision:number;data:Omit<Form,'usages'>&{usage?:string;usages?:string[]};documents:{id:string;filename:string}[]};
const inCategory=(r:Row,c:Category)=>c==='all'||(c==='inactive'?r.data.state==='inactive':r.data.ownership===c&&r.data.state==='active');
const empty=():Form=>({title:'',address:'',usages:[],ownership:'unknown',state:'active',deed:'',parcel:'',constructionYear:'',acquisitionDay:'',landArea:'',buildingArea:''});
const toForm=(row:Row):Form=>({...empty(),...row.data,usages:premisesUseKeys(row.data),id:row.id,revision:row.revision});
const emptyFilters:PremisesSearch={query:'',usage:'',ownership:'',state:'',documents:''};

export default function PremisesPage(){
 const [rows,setRows]=useState<Row[]|null>(null),[form,setForm]=useState<Form|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [files,setFiles]=useState<File[]>([]);
 const [filters,setFilters]=useState(emptyFilters);
 const [advanced,setAdvanced]=useState(false);
 const [part,setPart]=useState('مشخصات');
 const [category,setCategory]=useState<Category>('all'),[selected,setSelected]=useState('');
 const [finance,setFinance]=useState(false),[hub,setHub]=useState(false),[editable,setEditable]=useState(false);
 const results=rows?.filter(row=>inCategory(row,category)&&matchesPremises(row,filters));
 const current=rows?.find(row=>row.id===selected);
 const canEdit=editable&&!finance;
 const home=finance?'/?workspace=finance-director':'/?workspace=custodian';
 const load=async()=>{
  const response=await fetch('/api/premises',{cache:'no-store'});
  const data=await response.json() as {rows?:Row[];error?:string;canEdit:boolean};
  if(!response.ok||!Array.isArray(data.rows))throw Error(data.error||'دریافت شناسنامهٔ محل‌ها ممکن نشد.');
  setEditable(data.canEdit===true);
  if(!data.canEdit)setFinance(true);
  setRows(data.rows);
 };
 useEffect(()=>{
  if(new URLSearchParams(location.search).get('from')==='finance-director'){setFinance(true);setHub(true);}
  void load().catch(error=>setError(error.message));},[]);
 async function save(input:Form,documents:File[]=[]){
  if(busy||!canEdit)return;
  if(!input.usages.length){setError('حداقل یک کاربری ملک را انتخاب کنید.');return;}
  setBusy(true);setError('');setStatus('');
  try{
   const response=await fetch('/api/premises',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   const data=await response.json() as {id?:string;error?:string};
   if(!response.ok||!data.id)throw Error(data.error||'ذخیرهٔ شناسنامه انجام نشد.');
   const failed:string[]=[];
   for(const file of input.ownership==='leased'?[]:documents){
    try{
     const query=new URLSearchParams({place:data.id,name:file.name});
     const upload=await fetch('/api/premises/documents?'+query,{method:'POST',body:file});
     if(!upload.ok)failed.push(file.name);
    }catch{failed.push(file.name);}
   }
   setPart('مشخصات');setSelected(data.id);setForm(null);setFiles([]);setStatus('شناسنامهٔ محل ذخیره شد.');
   if(failed.length)setError('این مدارک بارگذاری نشدند. از ویرایش شناسنامه دوباره اقدام کنید. '+failed.join('، '));
   await load();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <main dir="rtl" style={{maxWidth:1040,margin:'0 auto',padding:'20px 16px'}}>
  <div className="panelhead">
   <span className="role-brand-lockup"><img src="/brand/nafasyar-icon.svg" width="32" height="36" alt="نفس‌یار طب"/> هم‌نفس</span>
   {current&&!form?<button className="btn" onClick={()=>{setSelected('');setStatus('')}}>بازگشت به فهرست املاک</button>:
    finance&&!hub?<button className="btn" onClick={()=>setHub(true)}>بازگشت به دارایی</button>:<a className="btn" href={home}>بازگشت به خانهٔ نقش</a>}
  </div>
  <header style={{background:'linear-gradient(115deg,#303f65,#25415a 54%,#255245)',borderRadius:16,padding:24,color:'white',marginBlock:16}}>
   <span>{finance?'مدیر مالی'+(hub?'':' · دارایی'):'اموال‌دار'}</span>
   <h1 style={{color:'inherit'}}>{hub?'دارایی':form?form.id?'ویرایش ملک':'ثبت ملک':current?.data.title||'املاک'}</h1>
  </header>
  {hub&&<button type="button" className="line-manager-tile" onClick={()=>setHub(false)}>
   <span className="line-manager-icon"><Building2 size={22}/></span><strong>املاک</strong><small>شناسنامهٔ املاک ملکی و استیجاری</small>
  </button>}
  {error&&<p className="error" role="alert">{error}</p>}
  {status&&<p role="status">{status}</p>}
  {!rows&&!error&&<p role="status">در حال دریافت محل‌ها…</p>}
  {!hub&&<>
  {canEdit&&rows&&!form&&!current&&<button type="button" className="btn primary" onClick={()=>{setStatus('');setError('');setFiles([]);setForm(empty());}}>ثبت ملک</button>}
  {rows?.length===0&&!form&&<p>هنوز محلی ثبت نشده است.</p>}
  {canEdit&&form&&<form className="panel" onSubmit={event=>{event.preventDefault();void save(form,files);}}>
   <fieldset disabled={busy}>
    <legend>{form.id?'ویرایش شناسنامهٔ ملک':'ثبت ملک'}</legend>
    <div className="grid">
     <label className="field">عنوان محل<input required maxLength={200} value={form.title} onChange={event=>setForm({...form,title:event.target.value})}/></label>
     <label className="field">نشانی<textarea required maxLength={500} value={form.address||''} onChange={event=>setForm({...form,address:event.target.value})}/></label>
     <label className="field">مالکیت<select value={form.ownership} onChange={event=>{
      const ownership=event.target.value as Form['ownership'];
      if(ownership==='leased')setFiles([]);
      setForm({...form,ownership});
     }}>
      {Object.entries(premisesOwnership).map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
    </div>
    <fieldset className="field" style={{marginBlock:'12px'}}>
     <legend>کاربری محل</legend>
     <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(125px,1fr))',gap:8}}>
      {Object.entries(premisesUses).map(([id,title])=><label key={id} style={{display:'flex',alignItems:'center',gap:7,minHeight:40}}>
       <input type="checkbox" checked={form.usages.includes(id)} onChange={event=>setForm({...form,usages:event.target.checked?
        [...form.usages,id]:form.usages.filter(usage=>usage!==id)})}/> {title}
      </label>)}
     </div>
    </fieldset>
    <h2>مشخصات ملک</h2>
    <div className="grid">
     <label className="field">مساحت زمین (مترمربع)<NumberInput groupNumber inputMode="decimal" min={0} step="0.01" value={form.landArea} onChange={event=>setForm({...form,landArea:event.target.value})}/></label>
     <label className="field">زیربنا (مترمربع)<NumberInput groupNumber inputMode="decimal" min={0} step="0.01" value={form.buildingArea} onChange={event=>setForm({...form,buildingArea:event.target.value})}/></label>
    </div>
    {form.ownership!=='leased'&&<>
     <details><summary>جزئیات اختیاری سند</summary>
     <div className="grid">
      <label className="field">شماره سند<input maxLength={100} value={form.deed} onChange={event=>setForm({...form,deed:event.target.value})}/></label>
      <label className="field">پلاک ثبتی<input maxLength={100} value={form.parcel} onChange={event=>setForm({...form,parcel:event.target.value})}/></label>
      <label className="field">سال ساخت (شمسی)<input dir="ltr" maxLength={4} inputMode="numeric" value={form.constructionYear} onChange={event=>setForm({...form,constructionYear:latinDigits(event.target.value)})}/></label>
      <SolarCalendarDate label="تاریخ تملک" required={false} value={form.acquisitionDay} onChange={acquisitionDay=>setForm({...form,acquisitionDay})}/>
     </div></details><div>
      <label className="field">اسناد مالکیت<input type="file" accept=".pdf,.jpg,.jpeg,.png" multiple onChange={event=>setFiles(Array.from(event.target.files||[]))}/>
       <small>PDF، JPG یا PNG تا ۱۰ مگابایت برای هر فایل</small></label>
     </div>
    </>}
    <button className="btn primary" type="submit">{busy?'در حال ثبت…':'ذخیره شناسنامه'}</button>{' '}
    <button className="btn" type="button" onClick={()=>setForm(null)}>انصراف</button>
   </fieldset>
  </form>}
  {!!rows?.length&&!form&&!current&&<section aria-label="جست‌وجوی املاک" className="panel" style={{marginTop:16}}>
   <div className="tools" role="group" aria-label="دسته‌بندی املاک">
    {(Object.keys(categories) as Category[]).map(c=><button type="button" key={c} className={'btn'+(category===c?' primary':'')} aria-pressed={category===c}
     onClick={()=>{setCategory(c);setFilters({...filters,state:'',ownership:''})}}>
     {categories[c]} ({rows.filter(row=>inCategory(row,c)).length.toLocaleString('fa-IR')})
    </button>)}
   </div>
   <label className="field">عنوان، نشانی، پلاک یا شماره سند<input type="search" value={filters.query} onChange={event=>setFilters({...filters,query:event.target.value})}/></label>
   <details open={advanced} onToggle={event=>setAdvanced(event.currentTarget.open)}>
    <summary>جست‌وجوی پیشرفته</summary>
    <div className="grid">
     <label className="field">کاربرد<select value={filters.usage} onChange={event=>setFilters({...filters,usage:event.target.value})}>
      <option value="">همه</option>{Object.entries(premisesUses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">مالکیت<select value={filters.ownership} onChange={event=>{setCategory('all');setFilters({...filters,ownership:event.target.value})}}>
      <option value="">همه</option>{Object.entries(premisesOwnership).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">وضعیت<select value={filters.state} onChange={event=>{setCategory('all');setFilters({...filters,state:event.target.value})}}>
      <option value="">همه</option>{Object.entries(states).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">اسناد مالکیت<select value={filters.documents} onChange={event=>setFilters({...filters,documents:event.target.value as PremisesSearch['documents']})}>
      <option value="">همه</option><option value="with">دارای پیوست</option><option value="without">بدون پیوست</option></select></label>
    </div>
    <button className="btn" type="button" onClick={()=>{setCategory('all');setFilters(emptyFilters)}}>پاک کردن فیلترها</button>
   </details>
   <p role="status">{(results?.length||0).toLocaleString('fa-IR')} ملک</p>
   {results?.length===0&&<p>ملکی با این شرایط پیدا نشد.</p>}
  </section>}
  {results&&!form&&<div className={current?"":"grid"} style={{marginTop:16}}>
   {(current?[current]:results).map(row=><article className="card" key={row.id}>
    <strong>{row.data.title}</strong>
    <p>{[...premisesUseKeys(row.data).map(usage=>premisesUses[usage as keyof typeof premisesUses]),premisesOwnership[row.data.ownership],states[row.data.state]].filter(Boolean).join(' · ')}</p>
    {row.data.address&&<p>{row.data.address}</p>}
    {!current?<button type="button" className="btn" onClick={()=>{setPart('مشخصات');setSelected(row.id);setStatus('')}}>مشاهدهٔ شناسنامه</button>:<>
    <div className="tools" role="group" aria-label="بخش‌های شناسنامه" style={{marginBlock:16}}>
     {['مشخصات','اسناد','اجاره‌نامه‌ها','قبوض','اموال مستقر','تغییرات'].map(label=>
      <button key={label} type="button" className={'btn'+(part===label?' primary':'')} aria-pressed={part===label} onClick={()=>setPart(label)}>{label}</button>)}
    </div>
    {part==='مشخصات'&&<>
    {row.data.landArea&&<p>مساحت زمین {row.data.landArea} مترمربع</p>}
    {row.data.buildingArea&&<p>زیربنا {row.data.buildingArea} مترمربع</p>}
    {row.data.ownership!=='leased'&&<>
     {row.data.deed&&<p>شماره سند <bdi>{row.data.deed}</bdi></p>}
     {row.data.parcel&&<p>پلاک ثبتی <bdi>{row.data.parcel}</bdi></p>}
     {row.data.constructionYear&&<p>سال ساخت {Number(row.data.constructionYear).toLocaleString('fa-IR',{useGrouping:false})}</p>}
     {row.data.acquisitionDay&&<p>تاریخ تملک {formatDate(row.data.acquisitionDay)}</p>}
    </>}
    </>}
    {part==='اسناد'&&!row.documents.length&&<p>سند مالکیتی پیوست نشده است.</p>}
    {part==='اسناد'&&row.documents.length>0&&<ul>{row.documents.map(doc=><li key={doc.id}><a href={'/api/premises/documents?id='+encodeURIComponent(doc.id)}>{doc.filename}</a></li>)}</ul>}
    {(['treasury_rent','treasury_subscription'] as const).map(kind=>{
     if(part!==(kind==='treasury_rent'?'اجاره‌نامه‌ها':'قبوض'))return null;
     const items=row.links.filter(link=>link.type===kind);
     return <section key={kind} style={{marginBlock:16}}>
      <h3>{kind==='treasury_rent'?'قراردادهای اجاره':'اشتراک‌های قبض'}</h3>
      {!items.length&&<p>سابقه‌ای ثبت نشده است.</p>}
      {items.map((link,index)=><p key={index}>{kind==='treasury_rent'?
       [link.reference,link.startDay&&formatDate(link.startDay),link.endDay&&formatDate(link.endDay)].filter(Boolean).join(' · '):
       [link.title,link.number].filter(Boolean).join(' · ')} · {linkStates[link.state]||'نامشخص'}</p>)}
     </section>
    })}
    {(part==='اموال مستقر'||part==='تغییرات')&&<PropertyDetails key={row.id} row={row} history={part==='تغییرات'} editable={canEdit}/>}
    {canEdit&&part==='مشخصات'&&<>
    <button type="button" className="btn" disabled={busy} onClick={()=>{
     setError('');setStatus('');setFiles([]);setForm(toForm(row));
    }}>ویرایش شناسنامه</button>{' '}
    <button type="button" className="btn" disabled={busy||!!form} onClick={()=>{if(window.confirm('وضعیت این ملک تغییر کند؟'))void save({...toForm(row),
     state:row.data.state==='active'?'inactive':'active'})}}>{row.data.state==='active'?'غیرفعال کردن':'فعال کردن'}</button>
    </>}</>}
   </article>)}
  </div>}
  </>}
 </main>;
}

type Details={assets:{code:string;name:string}[];history:{at:string;action:string;filename:string;code:string;title:string;ownership:Form['ownership'];state:Form['state']}[]};
function PropertyDetails({row,history,editable}:{row:Row;history:boolean;editable:boolean}){
 const [details,setDetails]=useState<Details>(),[code,setCode]=useState(''),[error,setError]=useState('');
 const [saving,setSaving]=useState(false),[version,refresh]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setDetails(undefined);setError('');
  fetch('/api/premises?place='+encodeURIComponent(row.id),{signal:controller.signal,cache:'no-store'})
   .then(async response=>{
    const data=await response.json() as Details&{error?:string};
    if(!response.ok||!Array.isArray(data.assets)||!Array.isArray(data.history))throw Error(data.error||'دریافت اطلاعات انجام نشد.');
    if(!controller.signal.aborted)setDetails(data);
   }).catch(e=>{if(!controller.signal.aborted)setError(e.message)});
  return ()=>controller.abort();
 },[row.id,version]);
 async function link(mode:'attach'|'detach',value:string){
  if(saving||!editable||!value.trim())return;
  if(mode==='detach'&&!window.confirm('اتصال این مال به ملک برداشته شود؟'))return;
  setSaving(true);setError('');
  try{
   const response=await fetch('/api/premises',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({mode,code:value.trim(),place:row.id})});
   const data=await response.json() as {id?:string;error?:string};
   if(!response.ok||data.id!==row.id)throw Error(data.error||'تغییر محل تأیید نشد.');
   setCode('');refresh(n=>n+1);
  }catch(e){setError((e as Error).message)}finally{setSaving(false)}
 }
 return <section>
  {error&&<p role="alert">{error} <button type="button" className="btn" onClick={()=>refresh(n=>n+1)}>بررسی دوباره</button></p>}
  {!error&&!details&&<p role="status">در حال دریافت اطلاعات…</p>}
  {details&&(history?<ol>{details.history.map((item,i)=><li key={i}>
    {formatDateTime(item.at)} · {item.action==='premises'?[item.title,premisesOwnership[item.ownership],states[item.state]].join(' · '):
     item.filename?'بارگذاری سند '+item.filename:(item.action==='premises_attach'?'ثبت استقرار مال ':'برداشتن ارتباط مال ')+item.code}
   </li>)}</ol>:<>
   {editable&&row.data.state==='active'&&<form className="tools" onSubmit={event=>{event.preventDefault();void link('attach',code)}}>
    <label className="field">کد اموال<input required maxLength={80} value={code} onChange={event=>setCode(latinDigits(event.target.value))}/></label>
    <button className="btn primary" disabled={saving||!code.trim()}>ثبت استقرار</button>
   </form>}
   {!details.assets.length&&<p>هنوز مالی به این ملک متصل نشده است.</p>}
   {details.assets.map(asset=><div className="tools" key={asset.code}>
    <strong>{asset.name}</strong><bdi>{asset.code}</bdi>
    {editable&&<button type="button" className="btn" disabled={saving} onClick={()=>void link('detach',asset.code)}>برداشتن ارتباط</button>}
   </div>)}
  </>)}
 </section>;
}
