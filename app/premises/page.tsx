'use client';
import {useEffect,useState} from 'react';
import {Building2} from 'lucide-react';
import {NumberInput} from '@/components/trace/number-input';
import {SolarCalendarDate} from '@/components/trace/solar-calendar-date';
import {formatDate,latinDigits} from '@/lib/persian-date';
import {matchesPremises,premisesOwnership,premisesUseKeys,premisesUses,type PremisesSearch} from '@/lib/premises-contract';
import '@/components/trace/line-manager-home.css';

const states={active:'فعال',inactive:'غیرفعال'};
type Form={title:string;address:string;usages:string[];deed:string;constructionYear:string;acquisitionDay:string;landArea:string;buildingArea:string;
 ownership:keyof typeof premisesOwnership;state:keyof typeof states;id?:string;revision?:number};
type Row={id:string;revision:number;data:Omit<Form,'usages'>&{usage?:string;usages?:string[]};documents:{id:string;filename:string}[]};
const empty=():Form=>({title:'',address:'',usages:[],ownership:'unknown',state:'active',deed:'',constructionYear:'',acquisitionDay:'',landArea:'',buildingArea:''});
const toForm=(row:Row):Form=>({...empty(),...row.data,usages:premisesUseKeys(row.data),id:row.id,revision:row.revision});
const emptyFilters:PremisesSearch={query:'',usage:'',ownership:'',state:'',documents:''};

export default function PremisesPage(){
 const [rows,setRows]=useState<Row[]|null>(null),[form,setForm]=useState<Form|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [files,setFiles]=useState<File[]>([]);
 const [filters,setFilters]=useState(emptyFilters);
 const results=rows?.filter(row=>matchesPremises(row,filters));
 const load=async()=>{
  const response=await fetch('/api/premises',{cache:'no-store'});
  const data=await response.json() as {rows?:Row[];error?:string};
  if(!response.ok||!Array.isArray(data.rows))throw Error(data.error||'دریافت شناسنامهٔ محل‌ها ممکن نشد.');
  setRows(data.rows);
 };
 useEffect(()=>{void load().catch(error=>setError(error.message));},[]);
 async function save(input:Form,documents:File[]=[]){
  if(busy)return;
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
   setForm(null);setFiles([]);setStatus('شناسنامهٔ محل ذخیره شد.');
   if(failed.length)setError('این مدارک بارگذاری نشدند. از ویرایش شناسنامه دوباره اقدام کنید. '+failed.join('، '));
   await load();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <main dir="rtl" style={{maxWidth:1040,margin:'0 auto',padding:'20px 16px'}}>
  <div className="panelhead"><h1><Building2 size={26} aria-hidden="true"/> املاک</h1><a className="btn" href="/?workspace=custodian">بازگشت به خانهٔ نقش</a></div>
  {error&&<p className="error" role="alert">{error}</p>}
  {status&&<p role="status">{status}</p>}
  {!rows&&!error&&<p role="status">در حال دریافت محل‌ها…</p>}
  {rows&&!form&&<button type="button" className="btn primary" onClick={()=>{setStatus('');setError('');setFiles([]);setForm(empty());}}>ثبت ملک</button>}
  {rows?.length===0&&!form&&<p>هنوز محلی ثبت نشده است.</p>}
  {form&&<form className="panel" onSubmit={event=>{event.preventDefault();void save(form,files);}}>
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
     <h2>مشخصات مالکیت</h2>
     <div className="grid">
      <label className="field">شماره سند یا پلاک ثبتی<input maxLength={100} value={form.deed} onChange={event=>setForm({...form,deed:event.target.value})}/></label>
      <label className="field">سال ساخت (شمسی)<input dir="ltr" maxLength={4} inputMode="numeric" value={form.constructionYear} onChange={event=>setForm({...form,constructionYear:latinDigits(event.target.value)})}/></label>
      <SolarCalendarDate label="تاریخ تملک" required={false} value={form.acquisitionDay} onChange={acquisitionDay=>setForm({...form,acquisitionDay})}/>
      <label className="field">اسناد مالکیت<input type="file" accept=".pdf,.jpg,.jpeg,.png" multiple onChange={event=>setFiles(Array.from(event.target.files||[]))}/>
       <small>PDF، JPG یا PNG تا ۱۰ مگابایت برای هر فایل</small></label>
     </div>
    </>}
    <button className="btn primary" type="submit">{busy?'در حال ثبت…':'ذخیره شناسنامه'}</button>{' '}
    <button className="btn" type="button" onClick={()=>setForm(null)}>انصراف</button>
   </fieldset>
  </form>}
  {!!rows?.length&&!form&&<section aria-label="جست‌وجوی املاک" className="panel" style={{marginTop:16}}>
   <label className="field">عنوان، نشانی، پلاک یا شماره سند<input type="search" value={filters.query} onChange={event=>setFilters({...filters,query:event.target.value})}/></label>
   <details>
    <summary>جست‌وجوی پیشرفته</summary>
    <div className="grid">
     <label className="field">کاربرد<select value={filters.usage} onChange={event=>setFilters({...filters,usage:event.target.value})}>
      <option value="">همه</option>{Object.entries(premisesUses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">مالکیت<select value={filters.ownership} onChange={event=>setFilters({...filters,ownership:event.target.value})}>
      <option value="">همه</option>{Object.entries(premisesOwnership).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">وضعیت<select value={filters.state} onChange={event=>setFilters({...filters,state:event.target.value})}>
      <option value="">همه</option>{Object.entries(states).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
     <label className="field">اسناد مالکیت<select value={filters.documents} onChange={event=>setFilters({...filters,documents:event.target.value as PremisesSearch['documents']})}>
      <option value="">همه</option><option value="with">دارای پیوست</option><option value="without">بدون پیوست</option></select></label>
    </div>
    <button className="btn" type="button" onClick={()=>setFilters(emptyFilters)}>پاک کردن فیلترها</button>
   </details>
   <p role="status">{(results?.length||0).toLocaleString('fa-IR')} ملک</p>
   {results?.length===0&&<p>ملکی با این شرایط پیدا نشد.</p>}
  </section>}
  {results&&!form&&<div className="grid" style={{marginTop:16}}>
   {results.map(row=><article className="card" key={row.id}>
    <strong>{row.data.title}</strong>
    <p>{[...premisesUseKeys(row.data).map(usage=>premisesUses[usage as keyof typeof premisesUses]),premisesOwnership[row.data.ownership],states[row.data.state]].filter(Boolean).join(' · ')}</p>
    {row.data.address&&<p>{row.data.address}</p>}
    {row.data.ownership!=='leased'&&<>
     {row.data.deed&&<p>سند یا پلاک <bdi>{row.data.deed}</bdi></p>}
     {row.data.constructionYear&&<p>سال ساخت {Number(row.data.constructionYear).toLocaleString('fa-IR',{useGrouping:false})}</p>}
     {row.data.acquisitionDay&&<p>تاریخ تملک {formatDate(row.data.acquisitionDay)}</p>}
    </>}
    {row.documents.length>0&&<ul>{row.documents.map(doc=><li key={doc.id}><a href={'/api/premises/documents?id='+encodeURIComponent(doc.id)}>{doc.filename}</a></li>)}</ul>}
    <button type="button" className="btn" disabled={busy} onClick={()=>{
     setError('');setStatus('');setFiles([]);setForm(toForm(row));
    }}>ویرایش شناسنامه</button>{' '}
    <button type="button" className="btn" disabled={busy||!!form} onClick={()=>void save({...toForm(row),
     state:row.data.state==='active'?'inactive':'active'})}>{row.data.state==='active'?'غیرفعال کردن':'فعال کردن'}</button>
   </article>)}
  </div>}
 </main>;
}
