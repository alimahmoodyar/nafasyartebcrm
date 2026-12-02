'use client';

import {Eye,FileText,Trash2,Upload} from 'lucide-react';
import type {ReactNode} from 'react';
import {catalogFileProblem,catalogSizeLabel,defaultExhibitionContact,type ExhibitionCatalog,type ExhibitionPublicSettings} from '@/lib/exhibition-contract';

type CatalogEntry=ExhibitionCatalog&{file?:File};
export type SettingsDraft=Omit<ExhibitionPublicSettings,'catalogs'>&{catalogs:CatalogEntry[]};
export function exhibitionSettingsDraft(value?:ExhibitionPublicSettings):SettingsDraft{
 return value?{...value,contact:{...value.contact,website:value.contact.website||defaultExhibitionContact.website},catalogs:[...value.catalogs]}:{enabled:false,contact:{...defaultExhibitionContact},catalogs:[]};
}
export async function uploadExhibitionSettings(event:string,draft:SettingsDraft,account:string){
 for(const catalog of draft.catalogs){
  if(!catalog.file)continue;
  const query=new URLSearchParams({event,id:catalog.id,title:catalog.title,filename:catalog.file.name,size:String(catalog.file.size)});
  const response=await fetch('/api/events/catalogs?'+query,{method:'POST',body:catalog.file,headers:{'Content-Type':'application/pdf','x-assistant-account':account}});
  if(!response.ok){
   const error=await response.json().catch(()=>({})) as {error?:string};
   throw Error(error.error||'بارگذاری کاتالوگ انجام نشد.');
  }
 }
 return {enabled:draft.enabled,contact:draft.contact,catalogIds:draft.catalogs.map(item=>item.id)};
}

export function ExhibitionSettingsFields({value,onChange,onError,onPreviewCatalog,previewActions}:{
 value:SettingsDraft;onChange:(value:SettingsDraft)=>void;onError:(message:string)=>void;onPreviewCatalog:(id:string)=>void;previewActions:ReactNode;
}){
 const contact=value.contact;
 function update(field:keyof SettingsDraft['contact'],next:string){
  onChange({...value,contact:{...contact,[field]:next}});
 }
 return <section className="flow-card exhibition-settings">
  <h3>کاتالوگ‌ها و اطلاعات تماس عمومی</h3>
  <label className="exhibition-checkbox"><input type="checkbox" checked={value.enabled} onChange={e=>onChange({...value,enabled:e.target.checked})}/> صفحهٔ بازدیدکننده و QR عمومی فعال شود</label>
  <div className="formgrid">
   <label className="field">نام مخاطب روی گوشی<input value={contact.name} onChange={e=>update('name',e.target.value)} maxLength={80}/></label>
   <label className="field">نام شرکت<input value={defaultExhibitionContact.name} readOnly/></label>
   <label className="field">موبایل شرکت<input dir="ltr" type="tel" value={contact.mobile} onChange={e=>update('mobile',e.target.value)} maxLength={30}/></label>
   <label className="field">تلفن ثابت شرکت<input dir="ltr" type="tel" value={contact.landline} onChange={e=>update('landline',e.target.value)} maxLength={30}/></label>
   <label className="field">ایمیل شرکت<input dir="ltr" type="email" value={contact.email} onChange={e=>update('email',e.target.value)} maxLength={120}/></label>
   <label className="field">وب‌سایت شرکت<input dir="ltr" type="url" value={contact.website} onChange={e=>update('website',e.target.value)} maxLength={160}/></label>
  </div>
  <h4>PDFهای رویداد</h4>
  <label className="field"><span><Upload size={15} aria-hidden="true"/> بارگذاری کاتالوگ PDF (هر فایل تا {catalogSizeLabel})</span>
   <input type="file" accept=".pdf,application/pdf" multiple onChange={e=>{
    const input=e.currentTarget,picked=Array.from(input.files||[]);
    input.value='';
    if(!picked.length)return;
    for(const file of picked){
     const problem=catalogFileProblem(file.name,file.size);
     if(problem){onError(file.name+' — '+problem);return;}
    }
    if(value.catalogs.length+picked.length>24){onError('حداکثر ۲۴ کاتالوگ برای رویداد انتخاب کنید.');return;}
    onError('');
    onChange({...value,catalogs:[...value.catalogs,...picked.map(file=>({id:'catalog-'+crypto.randomUUID(),title:file.name.replace(/\.pdf$/i,'').slice(0,160)||'کاتالوگ',filename:file.name,size:file.size,file}))]});
   }}/>
  </label>
  {value.catalogs.map(file=><div className="exhibition-file-row" key={file.id}>
   <FileText size={18} aria-hidden="true"/><span>{file.title}</span>
   <button className="btn" type="button" onClick={()=>onPreviewCatalog(file.id)} aria-label={'پیش‌نمایش '+file.title}><Eye size={15} aria-hidden="true"/> پیش‌نمایش</button>
   <button className="btn" type="button" onClick={()=>onChange({...value,catalogs:value.catalogs.filter(item=>item.id!==file.id)})} aria-label={'برداشتن '+file.title}><Trash2 size={15} aria-hidden="true"/> برداشتن</button>
  </div>)}
  {previewActions}
 </section>;
}
