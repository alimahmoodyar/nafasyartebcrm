'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ImageOff,Minus,Plus,X} from 'lucide-react';
import './central-keeper-photo.css';

type Props={wid:string;mid:string;photo:string;name:string;proposal:boolean};
export function DeskPhoto({wid,mid,photo,name,proposal}:Props){
 const [open,setOpen]=useState(false),[missing,setMissing]=useState(false);
 const url='/api/warehouse/helpers?'+new URLSearchParams({warehouseId:wid,view:'passport',materialId:mid,thumb:photo});
 const title=(proposal?'عکس پیشنهادی ':'عکس ')+name;
 return <>
  <button type="button" className="ck-thumbnail" aria-label={'بزرگ‌نمایی '+title} title={title} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
   {missing?<ImageOff/>:<img src={url} alt="" width={50} height={50} loading="lazy" decoding="async" onError={()=>setMissing(true)}/>}
   {proposal&&<small>پیشنهادی</small>}
  </button>
  {open&&createPortal(<PhotoViewer title={title} url={url+'&full=1'} dismiss={()=>setOpen(false)}/>,document.body)}
 </>;
}

function PhotoViewer({url,title,dismiss}:{url:string;title:string;dismiss:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),pane=useRef<HTMLDivElement>(null);
 const [zoom,setZoom]=useState(1),[status,setStatus]=useState('loading');
 useEffect(()=>{
   const el=dialog.current!;
   el.showModal();
   return ()=>{el.close();};
 },[]);
 function resize(next:number){
   const el=pane.current;
   if(!el||status!=='ready')return;
   const ratio=next/zoom;
   const x=(el.scrollLeft+el.clientWidth/2)*ratio-el.clientWidth/2;
   const y=(el.scrollTop+el.clientHeight/2)*ratio-el.clientHeight/2;
   setZoom(next);
   requestAnimationFrame(()=>el.scrollTo(x,y));
 }
 return <dialog ref={dialog} className="ck-viewer" aria-label={title} dir="rtl"
   onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===e.currentTarget)dismiss();}}>
   <header><strong>{title}</strong><button type="button" aria-label="بستن عکس" onClick={dismiss}><X/></button></header>
   <div className="ck-photo-pane" ref={pane} dir="ltr" tabIndex={0}>
    {status!=='ready'&&<p role="status" dir="rtl">{status==='loading'?'در حال دریافت عکس…':'عکس در دسترس نیست. فهرست را تازه‌سازی کنید.'}</p>}
    {status!=='error'&&<img src={url} alt={title} style={{width:zoom*100+'%',height:zoom*100+'%',cursor:zoom===1?'zoom-in':'zoom-out'}}
      onLoad={()=>setStatus('ready')} onError={()=>setStatus('error')} onClick={()=>resize(zoom===1?2:1)}/>}
   </div>
   <footer>
    <button type="button" aria-label="کوچک‌تر" disabled={zoom===1||status!=='ready'} onClick={()=>resize(zoom-1)}><Minus/></button>
    <button type="button" title="اندازهٔ اولیه" onClick={()=>resize(1)}>{(zoom*100).toLocaleString('fa-IR')}٪</button>
    <button type="button" aria-label="بزرگ‌تر" disabled={zoom===4||status!=='ready'} onClick={()=>resize(zoom+1)}><Plus/></button>
   </footer>
 </dialog>;
}
