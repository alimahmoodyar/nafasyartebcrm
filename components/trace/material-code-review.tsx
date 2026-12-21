'use client';
import {useRef,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';

type Preview={snapshot:string;items:{oldCode:string;code:string;accountingCode:string;name:string}[]};
export function MaterialCodeReview({onSaved}:{onSaved:()=>void}){
 const lock=useRef(false);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [preview,setPreview]=useState<Preview|null>(null);
 async function request(commit=false){
  if(lock.current||commit&&!preview)return;
  lock.current=true;setBusy(true);setOpen(true);setError('');
  if(!commit)setPreview(null);
  try{
   const response=await fetch('/api/material-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    catalog:'public-codes',...(commit?{mode:'commit',snapshot:preview!.snapshot,confirmed:true}:{mode:'preview'})
   })});
   const data=await response.json() as Partial<Preview>&{saved?:boolean;count?:number;error?:string};
   if(!response.ok)throw Error(data.error||'وضعیت ثبت مشخص نیست. پیش‌نمایش را دوباره بررسی کنید.');
   if(data.saved===true&&data.count===81){setOpen(false);onSaved();return}
   if(!data.snapshot||data.items?.length!==81)throw Error('فهرست کامل نیست. پیش‌نمایش را دوباره بررسی کنید.');
   setPreview({snapshot:data.snapshot,items:data.items});
  }catch(e){setPreview(null);setError(e instanceof Error&&/[آ-ی]/.test(e.message)?e.message:'پاسخ قطعی دریافت نشد. پیش‌نمایش را دوباره بررسی کنید.')}
  finally{lock.current=false;setBusy(false)}
 }
 return <>
  <button type="button" className="btn" disabled={busy} onClick={()=>request()}>بررسی کدهای یکسان</button>
  <Dialog open={open} onOpenChange={v=>{if(!lock.current)setOpen(v)}}>
   <DialogContent dir="rtl" style={{width:'min(94vw,780px)',maxWidth:'94vw',maxHeight:'90dvh',overflowY:'auto',gap:12}}>
    <DialogTitle style={{paddingInlineStart:30}}>اصلاح کد هم‌نفس</DialogTitle>
    <DialogDescription>کد حسابداری ثابت می‌ماند. هر دو کد قبلی و جدید برای جست‌وجو معتبرند. شمارهٔ بچ و لیبل‌های قبلی تغییری نمی‌کنند.</DialogDescription>
    {busy&&<p role="status">در حال بررسی…</p>}
    {error&&<p role="alert">{error}</p>}
    {preview&&<div style={{overflowY:'auto',maxHeight:'48dvh',borderBlock:'1px solid #dae3eb'}} aria-label="فهرست ۸۱ کالا" tabIndex={0}>
     {preview.items.map(m=><div key={m.oldCode} style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:'6px 16px',paddingBlock:12,borderBottom:'1px solid #dae3eb',fontSize:14}}>
      <strong style={{flex:'1 0 100%',overflowWrap:'anywhere'}}>{m.name}</strong>
      <span>قبلی <bdi>{m.oldCode}</bdi></span>
      <span>جدید <bdi style={{color:'#116442',fontWeight:700}}>{m.code}</bdi></span>
      <span>حسابداری <bdi>{m.accountingCode}</bdi></span>
     </div>)}
    </div>}
    <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
     {preview?<button type="button" className="btn primary" disabled={busy} onClick={()=>request(true)}>تأیید و ثبت ۸۱ کد جدید</button>:error&&<button type="button" className="btn" disabled={busy} onClick={()=>request()}>بررسی دوباره</button>}
     <button type="button" className="btn" disabled={busy} onClick={()=>setOpen(false)}>انصراف</button>
    </div>
   </DialogContent>
  </Dialog>
 </>;
}
