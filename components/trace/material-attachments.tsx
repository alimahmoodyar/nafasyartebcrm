"use client";
import {forwardRef,useEffect,useImperativeHandle,useRef,useState,type ReactNode} from 'react';
import {ReceiptAttachment} from './receipt-attachment';
import {ReceiptPhotoEditor} from './receipt-photo-editor';
import {materialPhotosChanged} from './material-thumbnail';
import {MaterialPhotoGallery} from './material-photo-gallery';
import {prepareMaterialPhoto} from '@/lib/prepare-material-photo';
import {validateBatchFile} from '@/lib/batch-files';
export type MaterialAttachmentsHandle={upload:(materialId:string)=>Promise<void>};
type Pending={id:string;file:File;image?:Blob;thumb?:Blob;done:boolean};
export const materialCodeId=(code:unknown)=>'material:'+String(code||'').replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).trim();
function PendingPhoto({blob,name}:{blob:Blob;name:string}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next)},[blob]);
 return url?<img src={url} alt={name} width={72} height={64} style={{objectFit:'contain'}}/>:null;
}
export const MaterialAttachments=forwardRef<MaterialAttachmentsHandle,{materialId?:string;write:boolean;disabled?:boolean;autoUpload?:boolean;actions?:ReactNode;onBusyChange?:(busy:boolean)=>void}>(function MaterialAttachments({materialId='',write,disabled=false,autoUpload=false,actions,onBusyChange},ref){const [pending,setPending]=useState<Pending[]>([]),[files,setFiles]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[refresh,setRefresh]=useState(0);const previous=useRef(materialId),epoch=useRef(0),autoAttempt=useRef(false),inFlight=useRef(false),pendingRef=useRef<Pending[]>([]),preparation=useRef<Promise<void>|null>(null);
 const [photoQueue,setPhotoQueue]=useState<File[]>([]),[editingCapture,setEditingCapture]=useState(false);
 const [photoSession,setPhotoSession]=useState(0);
 const editingPhoto=editingCapture||photoQueue.length>0;
 function choosePhotos(photos:File[]){
  setError('');setMessage('');setPhotoSession(value=>value+1);setPhotoQueue(photos);
 }
 function preparePhotos(photos:File[]){
  preparation.current=select(photos);
 }
 function finishPhoto(photo?:File){
  setPhotoQueue(queue=>queue.slice(1));setPhotoSession(value=>value+1);
  if(photo)preparePhotos([photo]);
 }
 useEffect(()=>{onBusyChange?.(busy||editingPhoto);},[busy,editingPhoto,onBusyChange]);
 useEffect(()=>()=>{epoch.current++;onBusyChange?.(false)},[]);
 async function load(id=materialId){if(!id)return;const generation=epoch.current,r=await fetch('/api/material-files?materialId='+encodeURIComponent(id),{cache:'no-store'}),d:any=await r.json();if(!r.ok)throw Error(d.error);if(generation===epoch.current)setFiles(d.files);}
 useEffect(()=>{if(previous.current&&previous.current!==materialId){epoch.current++;pendingRef.current=[];setPending([]);setPhotoQueue([]);autoAttempt.current=false;}previous.current=materialId;setFiles([]);if(materialId)void load().catch(e=>setError(e.message));},[materialId,refresh]);
 async function select(selected:File[]){const generation=epoch.current;setBusy(true);setError('');setMessage('');try{const result:Pending[]=[];for(const file of selected){const image=['image/jpeg','image/png','image/webp'].includes(file.type);if(!image)validateBatchFile(file.name,file.size);result.push({id:crypto.randomUUID(),file,done:false,...(image?await prepareMaterialPhoto(file):{})});}if(generation===epoch.current){pendingRef.current=[...pendingRef.current,...result];setPending(pendingRef.current);}}catch(e:any){if(generation===epoch.current)setError(e.message);}finally{if(generation===epoch.current)setBusy(false);}}
 async function upload(target=materialId){if(editingPhoto)throw Error('ابتدا ویرایش عکس‌های انتخاب‌شده را تمام کنید.');if(preparation.current)await preparation.current;if(inFlight.current)throw Error('بارگذاری قبلی هنوز تمام نشده است.');if(!pendingRef.current.some(p=>!p.done))return;if(!target)throw Error('ابتدا ثبت کالا را تأیید کنید؛ فایل‌ها برای همان کالا نگه داشته شده‌اند.');inFlight.current=true;const generation=epoch.current;setBusy(true);setError('');try{for(const item of pendingRef.current.filter(p=>!p.done)){const form=new FormData();form.append('confirmed','true');form.append('file',item.image||item.file,item.image?item.file.name.replace(/\.[^.]+$/,'')+'.jpg':item.file.name);if(item.thumb)form.append('thumb',item.thumb,'preview.jpg');const r=await fetch((item.image?'/api/material-photos':'/api/material-files')+'?materialId='+encodeURIComponent(target)+'&requestId='+item.id,{method:'POST',body:form}),d:any=await r.json();if(!r.ok)throw Error(item.file.name+' — '+d.error);if(item.image)materialPhotosChanged(target);if(generation!==epoch.current)throw Error('فرم تغییر کرد؛ وضعیت پیوست‌ها را در کالای قبلی بررسی کنید.');pendingRef.current=pendingRef.current.map(v=>v.id===item.id?{...v,done:true}:v);setPending(pendingRef.current);}pendingRef.current=[];setPending([]);setRefresh(v=>v+1);setMessage('عکس‌ها و فایل‌ها به شناسنامه کالا پیوست شدند.');}catch(e:any){if(generation===epoch.current)setError(e.message+' فایل‌های موفق ذخیره شده‌اند؛ فایل‌های باقی‌مانده را دوباره بارگذاری کنید.');throw e;}finally{inFlight.current=false;if(generation===epoch.current)setBusy(false);}}
 useImperativeHandle(ref,()=>({upload}));
 useEffect(()=>{if(autoUpload&&materialId&&!autoAttempt.current){autoAttempt.current=true;void upload().catch(()=>{});}if(!autoUpload)autoAttempt.current=false;},[autoUpload,materialId]);
 async function remove(f:any){if(!window.confirm('این فایل از پیوست‌های فعال کالا حذف شود؟'))return;setBusy(true);setError('');try{const r=await fetch('/api/material-files',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),confirmed:true,materialId,fileId:f.id,revision:f.revision})}),d:any=await r.json();if(!r.ok)throw Error(d.error);await load();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 return <section className="wide material-attachments" style={{gridColumn:'1 / -1',border:'1px solid #cddbd4',borderRadius:12,padding:16,marginTop:16}} aria-label="عکس، نقشه فنی و فایل‌های کالا"><h3>عکس‌های کالا و مدارک</h3>{actions&&<div className="tools">{actions}</div>}<p className="subtle">پیوست‌ها متعلق به خود کالا هستند و بین همه بچ‌ها مشترک می‌مانند. عکس JPG/PNG/WebP وارد گالری مرجع می‌شود؛ PDF، نقشه CAD، فایل اکسل و سایر مدارک به‌صورت فایل دانلودی نگه داشته می‌شوند. هر مدرک تا ۱۰ مگابایت؛ حداکثر ۲۰ عکس و ۵۰ فایل فعال.</p>{write&&<>
 <ReceiptAttachment key={materialId} file={null} subject="کالا" framing cameraFilePrefix="material"
  cameraLabel="گرفتن عکس با دوربین" pickerLabel="انتخاب چند عکس" multiple disabled={busy||disabled||photoQueue.length>0}
  onChange={photo=>{if(photo)preparePhotos([photo])}} onFiles={choosePhotos} onEditingChange={setEditingCapture}/>
 {photoQueue[0]&&<ReceiptPhotoEditor key={photoSession} framing subject="کالا" source={photoQueue[0]} disabled={busy||disabled} onConfirm={finishPhoto} onCancel={()=>finishPhoto()}/>}
 <label className="field">انتخاب مدارک یا عکس بدون ویرایش<input type="file" multiple disabled={busy||disabled||editingPhoto} onChange={e=>{const selected=Array.from(e.target.files||[]);e.target.value='';preparePhotos(selected);}}/></label>{pending.length>0&&<><ul>{pending.map(p=><li data-pair-row={JSON.stringify(p.id)} key={p.id} style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>{p.thumb&&<PendingPhoto blob={p.thumb} name={p.file.name}/>}<bdi>{p.file.name}</bdi>{p.done?' · ذخیره شد':''}{!p.done&&<button data-pair-open="material-attachments:f9d0115276c6" data-pair-item={JSON.stringify([p.id])} type="button" className="link" disabled={busy||disabled} onClick={()=>{pendingRef.current=pendingRef.current.filter(v=>v.id!==p.id);setPending(pendingRef.current);}}>حذف از انتخاب</button>}</li>)}</ul>{!materialId&&<p className="notice">فایل‌ها انتخاب شده‌اند؛ پس از تأیید و ثبت کالا به همین شناسنامه بارگذاری می‌شوند.</p>}{materialId&&<button type="button" className="btn" disabled={busy||disabled||editingPhoto} onClick={()=>void upload().catch(()=>{})}>{busy?'در حال بارگذاری…':'تأیید و بارگذاری پیوست‌های انتخاب‌شده'}</button>}</>}</>}{error&&<p className="notice error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{materialId&&<><MaterialPhotoGallery key={materialId+':'+refresh} materialId={materialId} write={write&&!disabled&&!busy} hideUpload/><h4>نقشه‌های فنی و مدارک</h4>{files.map(f=><div data-pair-row={JSON.stringify(f.id)} className="recordline" key={f.id} style={{gap:12,flexWrap:'wrap'}}><a className="link" href={'/api/material-files?materialId='+encodeURIComponent(materialId)+'&id='+encodeURIComponent(f.id)}>{f.filename}</a><span>{(f.byteSize/1024).toLocaleString('fa-IR',{maximumFractionDigits:1})} کیلوبایت</span>{write&&<button type="button" className="btn" disabled={busy||disabled} onClick={()=>void remove(f)}>حذف فایل</button>}</div>)}{!files.length&&<p className="subtle">هنوز نقشه یا فایل تکمیلی ثبت نشده است.</p>}</>}</section>;
});
