'use client';

import {useEffect,useRef,useState} from 'react';
import {catalogPdfProblem,type ExhibitionCatalog} from '@/lib/exhibition-contract';

type RenderTask={promise:Promise<unknown>;cancel:()=>void};
type Pdf={numPages:number;getPage:(number:number)=>Promise<{getViewport:(options:{scale:number})=>{width:number;height:number};render:(options:unknown)=>RenderTask}>};
const pdfScript='/label-pdf/pdfjs-6.5.438/pdf.min.mjs';
const nf=new Intl.NumberFormat('fa-IR');
const sizeFormat=new Intl.NumberFormat('fa-IR',{maximumFractionDigits:1});

type CatalogEntry=ExhibitionCatalog&{file?:File};
export function ExhibitionCatalogs({catalogs,asset,initialCatalogId,listUrl}:{catalogs:CatalogEntry[];asset:string;initialCatalogId?:string;listUrl?:string}){
 const [selectedId,setSelectedId]=useState(initialCatalogId);
 const [attempt,setAttempt]=useState(0);
 const selected=catalogs.find(catalog=>catalog.id===selectedId);
 const positions=useRef<Record<string,number>>({});
 const separator=asset.includes('?')?'&':'?';
 if(!catalogs.length)return null;
 return <section className="flow-card exhibition-catalogs" aria-label="کاتالوگ‌های رویداد">
  {selected?<CatalogReader key={selected.id+':'+attempt} catalog={selected} assetUrl={asset+separator+'catalog='+encodeURIComponent(selected.id)}
   initialPage={positions.current[selected.id]||1} onPage={page=>{positions.current[selected.id]=page}}
   onRetry={()=>setAttempt(n=>n+1)} onBack={()=>{if(listUrl)window.location.assign(listUrl);else setSelectedId(undefined)}}/>:
   <><h2>کاتالوگ‌ها</h2>{catalogs.map(file=><div className="exhibition-catalog-row" key={file.id}>
     <button type="button" className="btn" onClick={()=>setSelectedId(file.id)}>{file.title}</button>
    </div>)}</>}
 </section>;
}

function CatalogReader({catalog,assetUrl,initialPage,onPage,onRetry,onBack}:{catalog:CatalogEntry;assetUrl:string;initialPage:number;onPage:(page:number)=>void;onRetry:()=>void;onBack:()=>void}){
 const [doc,setDoc]=useState<Pdf>(),[page,setPage]=useState(initialPage),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [status,setStatus]=useState(catalog.file?'در حال خواندن فایل انتخاب‌شده…':'در حال دریافت کاتالوگ…');
 const [zoom,setZoom]=useState(1);
 const [localUrl,setLocalUrl]=useState('');
 const url=catalog.file?localUrl:assetUrl;
 const pageSurface=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const swipe=useRef<{id:number;x:number;y:number}|null>(null);
 useEffect(()=>{
  if(!catalog.file)return;
  const objectUrl=URL.createObjectURL(catalog.file);
  setLocalUrl(objectUrl);
  return ()=>URL.revokeObjectURL(objectUrl);
 },[catalog.file]);
 useEffect(()=>{
  const controller=new AbortController();
  const downloadTimer=catalog.file?undefined:setTimeout(()=>controller.abort(),90000);
  let live=true,task:{destroy:()=>Promise<unknown>}|undefined;
  async function load(){
   let failure='دریافت فایل کاتالوگ ممکن نشد. صفحه را دوباره باز کنید.';
   try{
    const file=catalog.file;
    let data:Uint8Array;
    if(file)data=new Uint8Array(await file.arrayBuffer());
    else{
     const response=await fetch(assetUrl,{signal:controller.signal,cache:'no-store'});
     if(!response.ok)throw Error();
     data=new Uint8Array(await response.arrayBuffer());
    }
    if(!live)return;
    clearTimeout(downloadTimer);
    const problem=catalogPdfProblem(data);
    if(problem){setError(problem);setBusy(false);return;}
    failure='نمایشگر PDF باز نشد. دریافت فایل PDF را امتحان کنید.';
    setStatus('در حال آماده‌سازی کتابچه…');
    const module=await import(/* @vite-ignore */ pdfScript);
    if(!live)return;
    module.GlobalWorkerOptions.workerSrc='/label-pdf/pdfjs-6.5.438/pdf.worker.min.mjs';
    failure='نمایش محتوای PDF ممکن نشد. فایل را با «ذخیرهٔ PDF» بررسی کنید.';
    const reading=module.getDocument({data,useWasm:false,isEvalSupported:false,enableXfa:false});
    task=reading;
    const pdf=await reading.promise as Pdf;
    if(live){setPage(n=>Math.min(pdf.numPages,n));setDoc(pdf);}
   }catch(e){if(live){setError(e instanceof Error&&e.name==='PasswordException'?'این کاتالوگ رمز دارد. برای نمایش عمومی، نسخهٔ بدون رمز را انتخاب کنید.':failure);setBusy(false);}}
   finally{clearTimeout(downloadTimer);}
  }
  void load();
  return ()=>{live=false;clearTimeout(downloadTimer);controller.abort();void task?.destroy().catch(()=>{});};
 },[catalog.file,assetUrl]);
 useEffect(()=>{
  if(!doc)return;
  let live=true,task:RenderTask|undefined;
  setError('');setBusy(true);
  async function render(pdf:Pdf){
   const sheet=await pdf.getPage(page),target=canvas.current;
   if(!live||!target)return;
   const viewport=sheet.getViewport({scale:1}),width=pageSurface.current?.clientWidth||320;
   const scale=Math.min(width*zoom*2/viewport.width,6,Math.sqrt(4500000/(viewport.width*viewport.height)));
   const rendered=sheet.getViewport({scale});
   target.width=Math.ceil(rendered.width);target.height=Math.ceil(rendered.height);
   task=sheet.render({canvas:target,viewport:rendered});
   await task.promise;
  }
  render(doc).catch(()=>{if(live)setError('نمایش این صفحه ممکن نشد.');}).finally(()=>{if(live)setBusy(false);});
  return ()=>{live=false;task?.cancel();};
 },[doc,page,zoom]);

 function turn(delta:number){
  if(!doc||busy)return;
  const next=Math.min(doc.numPages,Math.max(1,page+delta));
  if(next!==page){setPage(next);onPage(next);}
 }
 return <div className="exhibition-reader" onKeyDown={event=>{
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();turn(event.key==='ArrowRight'?1:-1);}
 }}>
  <h2>{catalog.title}</h2>
  {catalog.size>0&&<p className="subtle exhibition-file-details"><bdi>{catalog.filename}</bdi> · {catalog.size>=1024*1024?sizeFormat.format(catalog.size/(1024*1024))+' مگابایت':nf.format(Math.ceil(catalog.size/1024))+' کیلوبایت'}</p>}
  <div className="exhibition-reader-actions">
   <button className="btn" type="button" onClick={onBack}>بازگشت به کاتالوگ‌ها</button>
   {url&&<a className="btn primary" href={url} download={catalog.filename}>ذخیرهٔ PDF</a>}
  </div>
  {error&&<div className="notice error"><p role="alert">{error}</p><button className="btn" type="button" onClick={onRetry}>تلاش دوباره</button></div>}
  {busy&&<p role="status">{doc?'در حال باز کردن صفحه…':status}</p>}
  {doc&&<div className="exhibition-reader-actions" role="group" aria-label="بزرگ‌نمایی صفحه">
   <button type="button" className="btn" aria-label="کوچک‌تر" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z-.5))}>−</button>
   <button type="button" className="btn" title="بازگشت به اندازهٔ اولیه" onClick={()=>setZoom(1)}>{nf.format(zoom*100)}٪</button>
   <button type="button" className="btn" aria-label="بزرگ‌تر" disabled={zoom>=3} onClick={()=>setZoom(z=>Math.min(3,z+.5))}>+</button>
  </div>}
  <div className="exhibition-pdf-sheet" data-zoomed={zoom>1} ref={pageSurface}
   onPointerDown={event=>{if(zoom===1&&event.pointerType==='touch'){swipe.current={id:event.pointerId,x:event.clientX,y:event.clientY};event.currentTarget.setPointerCapture(event.pointerId);}}}
   onPointerCancel={()=>{swipe.current=null;}}
   onPointerUp={event=>{
    const start=swipe.current;swipe.current=null;
    if(!start||start.id!==event.pointerId)return;
    const x=event.clientX-start.x,y=event.clientY-start.y;
    if(Math.abs(x)>45&&Math.abs(x)>Math.abs(y)*1.4)turn(x>0?1:-1);
   }}>
   <canvas style={zoom>1?{width:zoom*100+'%',maxWidth:'none',maxHeight:'none'}:undefined} ref={canvas} hidden={!doc||!!error} aria-label={'صفحهٔ '+nf.format(page)+' کاتالوگ '+catalog.title} role="img"/>
  </div>
  {doc&&doc.numPages>1&&<nav className="exhibition-page-controls" aria-label="ورق زدن کاتالوگ">
   <button className="btn" type="button" disabled={busy||page<=1} onClick={()=>turn(-1)}>قبلی</button>
   <output aria-live="polite">{nf.format(page)} از {nf.format(doc.numPages)}</output>
   <button className="btn" type="button" disabled={busy||page>=doc.numPages} onClick={()=>turn(1)}>بعدی</button>
  </nav>}
 </div>;
}
