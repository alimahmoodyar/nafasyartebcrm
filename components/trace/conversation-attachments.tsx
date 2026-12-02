'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Download,FileText,Search,X} from 'lucide-react';
import {formatDate} from '@/lib/persian-date';

type Attachment={id:string;thread:string;filename:string;authorName:string|null;byteSize:number;created:string};
type Page={files:Attachment[];next:{before:string;beforeId:string}|null};
type Preview={kind:'pdf';url:string}|{kind:'table';rows:string[][]}|{kind:'text';lines:string[]};
const extension=(name:string)=>name.split('.').at(-1)?.toLowerCase()||'';
const photo=(file:Attachment)=>/\.(png|jpe?g)$/i.test(file.filename);
const normalized=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u064b-\u065f]/g,'').trim();

async function documentPreview(file:Attachment,url:string,signal:AbortSignal):Promise<Preview>{
 const response=await fetch(url,{signal,cache:'no-store'});
 if(!response.ok)throw Error('دریافت فایل انجام نشد.');
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength!==file.byteSize)throw Error('دریافت فایل کامل نشد.');
 switch(extension(file.filename)){
  case 'pdf':{
   if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-'))throw Error('محتوای PDF معتبر نیست.');
   return {kind:'pdf',url:URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))};
  }
  case 'xlsx':case 'xls':case 'csv':{
   const xlsx=await import('xlsx');
   const csv=extension(file.filename)==='csv';
   const book=xlsx.read(csv?new TextDecoder().decode(bytes):bytes,{type:csv?'string':'array',sheetRows:100,sheets:0});
   const sheet=book.Sheets[book.SheetNames[0]];
   if(!sheet)throw Error('برگه‌ای در فایل پیدا نشد.');
   const range=xlsx.utils.decode_range(sheet['!ref']||'A1');
   range.e.c=Math.min(range.e.c,range.s.c+19);
   range.e.r=Math.min(range.e.r,range.s.r+99);
   return {kind:'table',rows:xlsx.utils.sheet_to_json<string[]>(sheet,{header:1,raw:false,defval:'',range})};
  }
  case 'zip':case 'docx':{
   const {default:Zip}=await import('pizzip');
   const zip=new Zip(bytes);
   if(extension(file.filename)==='zip')return {kind:'text',lines:Object.keys(zip.files).slice(0,500)};
   const entry=zip.file('word/document.xml');
   if(!entry)throw Error('متن سند پیدا نشد.');
   const xml=new DOMParser().parseFromString(entry.asText(),'application/xml');
   if(xml.querySelector('parsererror'))throw Error('متن سند قابل خواندن نیست.');
   const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
   const lines=Array.from(xml.getElementsByTagNameNS(ns,'p')).slice(0,500).map(p=>Array.from(p.getElementsByTagNameNS(ns,'t'),node=>node.textContent||'').join(''));
   return {kind:'text',lines};
  }
  default:throw Error('برای باز کردن این قالب، فایل اصلی را دانلود کنید.');
 }
}

function FilePreview({file,url}:{file:Attachment;url:string}){
 const [view,setView]=useState<Preview|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(photo(file))return;
  const controller=new AbortController();let objectUrl='';
  documentPreview(file,url,controller.signal).then(result=>{
   if(result.kind==='pdf')objectUrl=result.url;
   if(controller.signal.aborted){if(objectUrl)URL.revokeObjectURL(objectUrl);return;}
   setView(result);
  }).catch(()=>{if(!controller.signal.aborted)setError('پیش‌نمایش فایل در دسترس نیست. می‌توانید فایل اصلی را دانلود کنید.');});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[file,url]);
 if(error)return <p role="alert">{error}</p>;
 if(photo(file))return <img className="conversation-file-image" src={url+'&view=image'} alt={file.filename} onError={()=>setError('نمایش عکس انجام نشد.')}/>;
 if(!view)return <p role="status">در حال باز کردن فایل…</p>;
 if(view.kind==='pdf')return <iframe className="conversation-file-pdf" title={file.filename} src={view.url}/>;
 if(view.kind==='table')return <><small>پیش‌نمایش برگهٔ اول · حداکثر ۱۰۰ ردیف و ۲۰ ستون</small><div className="conversation-file-sheet"><table><tbody>{view.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div></>;
 return <><small>{extension(file.filename)==='zip'?'محتویات فایل فشرده':'متن سند'} · حداکثر ۵۰۰ مورد</small>{view.lines.map((line,i)=><p key={i} dir="auto">{line}</p>)}</>;
}

export function ConversationAttachments({name,archiveUrl,fileBase,onClose}:{name:string;archiveUrl:string;fileBase:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),lastOpened=useRef<HTMLButtonElement|null>(null);
 const [files,setFiles]=useState<Attachment[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [kind,setKind]=useState<'file'|'photo'>('file'),[query,setQuery]=useState(''),[opened,setOpened]=useState<Attachment|null>(null);
 useEffect(()=>{const panel=dialog.current!;panel.showModal();return ()=>{if(panel.open)panel.close();};},[]);
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   setLoading(true);setError('');setFiles([]);
   let url=archiveUrl;
   for(;;){
    const response=await fetch(url,{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
    if(!response.ok)throw Error();
    const page:Page=await response.json();
    if(controller.signal.aborted)return;
    setFiles(previous=>previous.concat(page.files));
    if(!page.next)break;
    url=archiveUrl+'&'+new URLSearchParams(page.next);
   }
  }
  load().catch(()=>{if(!controller.signal.aborted)setError('دریافت سابقهٔ پیوست‌ها کامل نشد.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[archiveUrl,retry]);
 const link=(f:Attachment)=>fileBase+'&'+new URLSearchParams({thread:f.thread,id:f.id});
 const words=normalized(query).split(/\s+/).filter(Boolean);
 const matches=files.filter(f=>photo(f)===(kind==='photo')&&words.every(w=>normalized(f.filename+' '+(f.authorName||'')).includes(w)));
 function back(){setOpened(null);requestAnimationFrame(()=>dialog.current?.querySelector<HTMLButtonElement>('[data-file-id="'+CSS.escape(lastOpened.current?.dataset.fileId||'')+'"]')?.focus());}
 return <dialog ref={dialog} className="conversation-files" aria-label={'پیوست‌های گفت‌وگو با '+name} onCancel={e=>{if(opened){e.preventDefault();back();}}} onClose={()=>{if(!dialog.current?.open)onClose();}}>
  <header><div><small>گفت‌وگو با {name}</small><h3>{opened?opened.filename:'پیوست‌های گفت‌وگو'}</h3></div><button autoFocus type="button" className="btn" aria-label="بستن پیوست‌ها" onClick={()=>dialog.current?.close()}><X/></button></header>
  {opened?<><div className="tools"><button type="button" className="btn" onClick={back}><ArrowRight size={17}/>بازگشت به پیوست‌ها</button><a className="btn" href={link(opened)} download={opened.filename}><Download size={17}/>دانلود فایل اصلی</a></div><FilePreview key={opened.id} file={opened} url={link(opened)}/></>:<>
   <div className="tools">{(['file','photo'] as const).map(type=><button type="button" key={type} className={'btn '+(kind===type?'primary':'')} aria-pressed={kind===type} onClick={()=>setKind(type)}>{type==='file'?'فایل‌ها':'عکس‌ها'}</button>)}</div>
   <label className="conversation-file-search"><Search size={18}/><input aria-label="جست‌وجوی پیوست" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجو در نام، فرستنده یا پسوند"/></label>
   {loading&&<p role="status">در حال دریافت سابقه…</p>}{error&&<p role="alert">{error} <button type="button" className="btn" onClick={()=>setRetry(n=>n+1)}>تلاش دوباره</button></p>}
   {!loading&&!error&&!matches.length&&<p className="empty">{query?'پیوستی با این عبارت پیدا نشد.':kind==='photo'?'عکسی در این گفت‌وگو نیست.':'فایلی در این گفت‌وگو نیست.'}</p>}
   <div className={kind==='photo'?'conversation-file-gallery':''}>{matches.map(file=><article key={file.id} className="conversation-file-item">
    <button type="button" data-file-id={file.id} aria-label={'باز کردن '+file.filename} onClick={e=>{lastOpened.current=e.currentTarget;setOpened(file);}}>
     {photo(file)?<img src={link(file)+'&view=image'} alt="" loading="lazy"/>:<FileText size={22}/>}<span><strong dir="auto">{file.filename}</strong><small>{file.authorName} · {formatDate(file.created)}</small></span>
    </button><a className="btn" href={link(file)} download={file.filename} aria-label={'دانلود '+file.filename}><Download size={16}/>دانلود</a>
   </article>)}</div>
  </>}
 </dialog>;
}
