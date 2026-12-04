'use client';
import {useEffect,useState} from 'react';
import {MaterialPhotoButton} from './material-thumbnail';
export function MaterialReferencePhoto({materialId,name,code}:{materialId:string;name:string;code:string}){
 const [loaded,setLoaded]=useState<{materialId:string;photoId:string;error:string}|null>(null);
 useEffect(()=>{if(!materialId){setLoaded(null);return;}let active=true;setLoaded(null);void(async()=>{try{const r=await fetch('/api/material-photos?materialId='+encodeURIComponent(materialId),{cache:'no-store'}),d:any=await r.json();if(!r.ok)throw Error(d.error||'دریافت تصویر انجام نشد.');if(active)setLoaded({materialId,photoId:d.files?.[0]?.id||'',error:''});}catch(e:any){if(active)setLoaded({materialId,photoId:'',error:e.message})}})();return()=>{active=false}},[materialId]);
 if(!materialId)return null;
 const current=loaded?.materialId===materialId?loaded:null,base='/api/material-photos?materialId='+encodeURIComponent(materialId)+'&id='+encodeURIComponent(current?.photoId||'');
 return <section className="wide notice" aria-label="تصویر مرجع کالای انتخاب‌شده" style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}><div><strong>{name} · <bdi>{code}</bdi></strong><p>تصویر مرجع شناسنامه؛ ظاهر و کد را با کالای تحویلی تطبیق دهید.</p>{!current?<p role="status">در حال دریافت تصویر کالا…</p>:current.error?<p role="status">دریافت تصویر کالا انجام نشد: {current.error}</p>:!current.photoId?<p role="status">برای این کالا تصویر مرجع ثبت نشده است.</p>:<small>برای بزرگ‌نمایی روی عکس بزنید.</small>}</div>{current?.photoId&&<MaterialPhotoButton thumbnail={base+'&thumb=1'} original={base} name={name} large/>}</section>;
}
