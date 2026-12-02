'use client';

import {useEffect,useRef,useState} from 'react';
import {Printer} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {companyContactName,exhibitionVCard,type ExhibitionContact} from '@/lib/exhibition-contract';
import {exhibitionQrSvg} from '@/lib/exhibition-qr';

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
.expo-print-code-symbol,.expo-print-code-placeholder{width:54cqi;height:54cqi;display:block;background:#fff}
.expo-print-code-symbol svg{display:block;width:100%;height:100%}
.expo-print-code-placeholder{border:1px dashed #8797a6}
.expo-print-code figcaption{font-size:4.7cqi;line-height:1.4;font-weight:560;color:#35546a}
.expo-print-contacts{display:grid;gap:1.5cqi;width:100%;border-top:1px solid #cee2d9;padding-top:3cqi;color:#174e42}
.expo-print-name{font-size:4.5cqi;line-height:1.3;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.expo-print-phones{display:flex;flex-wrap:wrap;justify-content:center;gap:1cqi 4cqi;font-size:5.4cqi;font-weight:750;line-height:1.35}
.expo-print-phones bdi{direction:ltr;unicode-bidi:isolate}
`;

function ExhibitionPrintArtwork({size,contact,symbol,logo='/brand/nafasyar-icon.svg'}:{
 size:ExhibitionPrintSize;contact:ExhibitionContact;symbol:string;logo?:string;
}){
 const {width,height}=exhibitionPrintSizes[size];
 const normalizeName=(value:string)=>value.replace(/[\s\u200c]+/g,'');
 return <div className="expo-print-item" dir="rtl">
  <article className="expo-print-card" style={{aspectRatio:width+'/'+height}}>
   <span className="expo-print-brand"><img src={logo} alt=""/>{companyContactName}</span>
   <h2 className="expo-print-heading">کاتالوگ و تماس</h2>
   <figure className="expo-print-code">
    {symbol?<span className="expo-print-code-symbol" role="img" aria-label="QR صفحهٔ کاتالوگ‌ها و اطلاعات تماس" dangerouslySetInnerHTML={{__html:symbol}}/>:<div className="expo-print-code-placeholder" aria-hidden="true"/>}
    {symbol&&<figcaption>با دوربین گوشی اسکن کنید</figcaption>}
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

export function ExhibitionPrint({path,editing,contact,onClose}:{path:string;editing:boolean;contact:ExhibitionContact;onClose:()=>void}){
 const [size,setSize]=useState<ExhibitionPrintSize>('product');
 const [art,setArt]=useState<{path:string;symbol?:string;error?:string}>();
 const [verification,setVerification]=useState<{key:string;verified?:boolean;error?:string}>();
 const [printError,setPrintError]=useState(''),[busy,setBusy]=useState(false);
 const artwork=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement|null>(null);
 const format=exhibitionPrintSizes[size];
 const expectedContact=path?exhibitionVCard(contact):'';
 const key=path+'\n'+expectedContact;
 const {symbol='',error:artError=''}=art?.path===path?art:{};
 const {verified=false,error:linkError=''}=verification?.key===key?verification:{};
 const canPrint=!editing&&!!path&&!!symbol&&verified;
 useEffect(()=>{
  if(!path)return;
  try{
   const destination=new URL(path,window.location.origin);
   // The renderer encodes the destination as QR geometry in an inline SVG.
   setArt({path,symbol:exhibitionQrSvg(destination.href,'page')});
  }catch{setArt({path,error:'آماده‌سازی QR انجام نشد.'});}
 },[path]);
 useEffect(()=>{
  if(!path||editing)return;
  const stop=new AbortController();
  const normalize=(card:string)=>card.replace(/\r\n/g,'\n').trim();
  async function verify(){
   try{
    const response=await fetch(path+'/asset?contact=1',{cache:'no-store',signal:stop.signal});
    const contactMatches=response.ok&&normalize(await response.text())===normalize(expectedContact);
    if(!stop.signal.aborted)setVerification(contactMatches?{key,verified:true}:{key,error:response.ok
     ?'اطلاعات تماس صفحهٔ عمومی با کارت یکسان نیست. رویداد را تازه‌سازی کنید.'
     :response.status===404?'لینک عمومی این کارت پیدا نشد (۴۰۴). رویداد را تازه‌سازی کنید. اگر مشکل ادامه داشت، «ویرایش کاتالوگ‌ها و اطلاعات تماس» را باز کنید و تنظیمات انتشار را ذخیره کنید.'
     :'بررسی صفحهٔ عمومی با خطا روبه‌رو شد ('+response.status.toLocaleString('fa-IR')+'). پیش‌نمایش را دوباره باز کنید.'});
   }catch{
    if(!stop.signal.aborted)setVerification({key,error:'ارتباط با صفحهٔ عمومی برقرار نشد. پیش‌نمایش را دوباره باز کنید.'});
   }
  }
  void verify();
  return ()=>stop.abort();
 },[expectedContact,key,path,editing]);
 useEffect(()=>()=>{frame.current?.remove()},[]);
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
   <DialogDescription>{!path?'برای ساخت QR، «صفحهٔ بازدیدکننده و QR عمومی» را فعال کنید و رویداد را ذخیره کنید.':editing?'این کد صفحهٔ منتشرشدهٔ همین رویداد را باز می‌کند. برای نمایش تغییرات و چاپ کارت، تنظیمات رویداد را ذخیره کنید.':'با اسکن کد، کاتالوگ‌ها و اطلاعات تماس همین رویداد باز می‌شود.'}</DialogDescription>
   <style>{exhibitionPrintStyles}</style>
   <div className="tools" role="group" aria-label="اندازهٔ کارت">
    {(['product','table'] as const).map(option=><button key={option} type="button" className={'btn'+(size===option?' primary':'')}
     aria-pressed={size===option} disabled={busy} onClick={()=>setSize(option)}>{exhibitionPrintSizes[option].label}</button>)}
   </div>
   <p className="subtle" aria-live="polite"><bdi dir="ltr">{format.dimensions}</bdi> سانتی‌متر · {format.copiesLabel}</p>
   <div ref={artwork} style={{width:'100%',maxWidth:size==='product'?235:295,marginInline:'auto'}}>
    <ExhibitionPrintArtwork size={size} contact={contact} symbol={symbol}/>
   </div>
   {path&&<a href={path} className="btn" target="_blank" rel="noopener noreferrer">باز کردن لینک کاتالوگ‌های همین کارت</a>}
   {!!path&&!symbol&&!artError&&<p role="status">در حال آماده‌سازی QR…</p>}
   {!!path&&!editing&&!!symbol&&!verified&&!linkError&&<p role="status">در حال بررسی صفحهٔ عمومی برای چاپ…</p>}
   {(artError||linkError||printError)&&<p role="alert" className="notice error">{artError||linkError||printError}</p>}
   <div className="tools">
    <button className="btn primary" type="button" disabled={!canPrint||busy} onClick={print}><Printer size={18}/>{busy?'در حال آماده‌سازی…':'چاپ / ذخیره PDF'}</button>
    <button className="btn" type="button" onClick={onClose}>بستن</button>
   </div>
  </DialogContent>
 </Dialog>;
}
