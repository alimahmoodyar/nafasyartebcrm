'use client';

import {useEffect,useRef,useState} from 'react';
import {Printer} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {companyContactName,companyExhibitionWebsite,exhibitionVCard,type ExhibitionContact} from '@/lib/exhibition-contract';
import {exhibitionQrImage} from '@/lib/exhibition-qr';

export type ExhibitionPrintSize='product'|'table';
export const exhibitionPrintSizes={
 product:{label:'روی محصول',dimensions:'۷ × ۱۰',copiesLabel:'۴ کارت در هر برگهٔ A4',width:70,height:100,copies:4,orientation:'portrait'},
 table:{label:'روی میز',dimensions:'۱۰ × ۱۵',copiesLabel:'۲ کارت در هر برگهٔ A4',width:100,height:150,copies:2,orientation:'landscape'},
} as const;

// The artwork is shared by the preview and the print sheet.
export const exhibitionPrintStyles=`
.expo-print-item{container-type:inline-size;color:#182b46;direction:rtl;font-family:Vazirmatn,Tahoma,sans-serif}
.expo-print-item *{box-sizing:border-box}
.expo-print-card{box-sizing:border-box;border:1px solid #8797a6;border-top:1.55cqi solid #177359;background:#fff;display:grid;grid-template-rows:auto auto 1fr auto;align-items:center;justify-items:center;gap:3.3cqi;text-align:center;padding:7cqi 6cqi 6cqi;min-height:0}
.expo-print-brand{display:flex;align-items:center;justify-content:center;gap:2.5cqi;font-size:6.2cqi;font-weight:720;line-height:1.3}
.expo-print-brand img{width:11cqi;height:12.2cqi;object-fit:contain}
.expo-print-heading{margin:0;color:#182b46;font-size:9.1cqi;line-height:1.3;font-weight:780}
.expo-print-code{display:grid;justify-items:center;gap:2cqi;margin:0;min-width:0;width:100%}
.expo-print-code img,.expo-print-code-placeholder{width:54cqi;height:54cqi;object-fit:contain;display:block;background:#fff}
.expo-print-code-placeholder{border:1px dashed #8797a6}
.expo-print-code figcaption{font-size:4.7cqi;line-height:1.4;font-weight:560;color:#35546a}
.expo-print-contacts{display:grid;gap:1.5cqi;width:100%;border-top:1px solid #cee2d9;padding-top:3cqi;color:#174e42}
.expo-print-name{font-size:4.5cqi;line-height:1.3;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.expo-print-phones{display:flex;flex-wrap:wrap;justify-content:center;gap:1cqi 4cqi;font-size:5.4cqi;font-weight:750;line-height:1.35}
.expo-print-phones bdi{direction:ltr;unicode-bidi:isolate}
`;

export function ExhibitionPrintArtwork({size,contact,image,sample=false,logo='/brand/nafasyar-icon.svg'}:{
 size:ExhibitionPrintSize;contact:ExhibitionContact;image:string;sample?:boolean;logo?:string;
}){
 const {width,height}=exhibitionPrintSizes[size];
 const normalizeName=(value:string)=>value.replace(/[\s\u200c]+/g,'');
 return <div className="expo-print-item" dir="rtl">
  <article className="expo-print-card" style={{aspectRatio:width+'/'+height}}>
   <span className="expo-print-brand"><img src={logo} alt=""/>{companyContactName}</span>
   <h2 className="expo-print-heading">کاتالوگ و تماس</h2>
   <figure className="expo-print-code">
    {image?<img src={image} alt={sample?'QR نمونهٔ وب‌سایت نفس‌یار طب':'QR صفحهٔ کاتالوگ‌ها و اطلاعات تماس'}/>:<div className="expo-print-code-placeholder" aria-hidden="true"/>}
    <figcaption>{sample?'QR نمونه · وب‌سایت نفس‌یار طب':'با دوربین گوشی اسکن کنید'}</figcaption>
   </figure>
   <div className="expo-print-contacts">
    {normalizeName(contact.name)!==normalizeName(companyContactName)&&<strong className="expo-print-name">{contact.name}</strong>}
    <div className="expo-print-phones">
     {contact.landline&&<bdi>{contact.landline}</bdi>}
     {contact.mobile&&<bdi>{contact.mobile}</bdi>}
     {!contact.landline&&!contact.mobile&&contact.email&&<bdi className="expo-print-name">{contact.email}</bdi>}
    </div>
   </div>
  </article>
 </div>;
}

export function ExhibitionPrint({path,contact,onClose}:{path:string;contact:ExhibitionContact;onClose:()=>void}){
 const [size,setSize]=useState<ExhibitionPrintSize>('product');
 const [result,setResult]=useState<{key:string;image?:string;error?:string}>();
 const [printError,setPrintError]=useState(''),[busy,setBusy]=useState(false);
 const artwork=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement|null>(null);
 const format=exhibitionPrintSizes[size];
 const expectedContact=path?exhibitionVCard(contact):'';
 const key=path+'\n'+expectedContact;
 const {image='',error=''}=result?.key===key?result:{};
 const canPrint=!!path&&!!image;
 useEffect(()=>{
  const stop=new AbortController();
  async function prepare(){
   const destination=path?new URL(path,window.location.origin):new URL(companyExhibitionWebsite);
   if(path){
    const response=await fetch(destination.pathname+'/asset?contact=1',{cache:'no-store',signal:stop.signal});
    if(!response.ok)throw Error('صفحهٔ عمومی رویداد در دسترس نیست. تنظیمات رویداد را بررسی کنید.');
    if(await response.text()!==expectedContact)throw Error('اطلاعات تماس تغییر کرده است. رویداد را تازه‌سازی کنید.');
   }
   const image=await exhibitionQrImage(destination.href,'page');
   if(!stop.signal.aborted)setResult({key,image});
  }
  void prepare().catch(e=>{if(!stop.signal.aborted)setResult({key,error:e.message||'آماده‌سازی QR انجام نشد.'})});
  return ()=>{stop.abort();frame.current?.remove()};
 },[expectedContact,key,path]);
 function print(){
  const content=artwork.current?.innerHTML;
  if(!content||!canPrint||busy)return;
  setBusy(true);setPrintError('');frame.current?.remove();
  const sheet=document.createElement('iframe');
  frame.current=sheet;
  sheet.title='برگهٔ چاپ رویداد';
  sheet.setAttribute('aria-hidden','true');
  sheet.style.cssText='position:fixed;left:-10000px;top:0;width:297mm;height:210mm;border:0';
  if(format.orientation==='portrait'){
   sheet.style.width='210mm';
   sheet.style.height='297mm';
  }
  sheet.onload=async()=>{
   try{
    const target=sheet.contentWindow,doc=sheet.contentDocument;
    if(!target||!doc)throw Error();
    await doc.fonts.ready;
    await Promise.all(Array.from(doc.images,img=>img.decode()));
    if(!sheet.isConnected)return;
    target.print();
   }catch{if(sheet.isConnected)setPrintError('آماده‌سازی برگهٔ چاپ انجام نشد. دوباره تلاش کنید.')}
   finally{if(sheet.isConnected)setBusy(false)}
  };
  const sheetStyles=`
   @font-face{font-family:Vazirmatn;src:url('/fonts/Vazirmatn.woff2') format('woff2');font-weight:100 900;font-display:swap}
   @page{size:A4 ${format.orientation};margin:10mm}
   body{margin:0;background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}
   .expo-print-sheet{display:grid;justify-content:center;grid-template-columns:repeat(2,${format.width}mm);gap:5mm}
   .expo-print-sheet .expo-print-item{break-inside:avoid}
   .expo-print-sheet .expo-print-card{height:${format.height}mm}
  `;
  sheet.srcdoc='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>چاپ رویداد</title><style>'+
   exhibitionPrintStyles+sheetStyles+'</style><body><main class="expo-print-sheet">'+
   content.repeat(format.copies)+'</main></body></html>';
  document.body.appendChild(sheet);
 }
 return <Dialog open onOpenChange={open=>{if(!open)onClose()}}>
  <DialogContent dir="rtl" style={{width:'min(94vw,560px)',maxHeight:'90vh',overflowY:'auto'}}>
   <DialogTitle style={{paddingInlineStart:24}}>پیش‌نمایش کارت کاتالوگ و تماس</DialogTitle>
   <DialogDescription>{path?'با اسکن کد، صفحهٔ عمومی همین رویداد باز می‌شود.':'کد نمونه وب‌سایت نفس‌یار طب را باز می‌کند. برای QR قابل چاپِ رویداد، تنظیمات را با صفحهٔ بازدیدکنندهٔ فعال ذخیره کنید.'}</DialogDescription>
   <style>{exhibitionPrintStyles}</style>
   <div className="tools" role="group" aria-label="اندازهٔ کارت">
    {(['product','table'] as const).map(option=><button key={option} type="button" className={'btn'+(size===option?' primary':'')}
     aria-pressed={size===option} disabled={busy} onClick={()=>setSize(option)}>{exhibitionPrintSizes[option].label}</button>)}
   </div>
   <p className="subtle" aria-live="polite"><bdi dir="ltr">{format.dimensions}</bdi> سانتی‌متر · {format.copiesLabel}</p>
   <div ref={artwork} style={{width:'100%',maxWidth:size==='product'?235:295,marginInline:'auto'}}>
    <ExhibitionPrintArtwork size={size} contact={contact} image={image} sample={!path}/>
   </div>
   {!image&&!error&&<p role="status">در حال آماده‌سازی QR…</p>}
   {(error||printError)&&<p role="alert" className="notice error">{error||printError}</p>}
   <div className="tools">
    <button className="btn primary" type="button" disabled={!canPrint||busy} onClick={print}><Printer size={18}/>{busy?'در حال آماده‌سازی…':'چاپ / ذخیره PDF'}</button>
    <button className="btn" type="button" onClick={onClose}>بستن</button>
   </div>
  </DialogContent>
 </Dialog>;
}
