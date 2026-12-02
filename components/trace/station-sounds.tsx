'use client';
import {useEffect,useState} from 'react';
type Kind='in'|'out'|'pending';
type Clip={name:string;id?:string};
type Sounds=Record<Kind,Clip|null>&{lists?:Partial<Record<Kind,Clip[]>>};
const titles={in:'صدای خوش‌آمدگویی',out:'صدای خروج',pending:'صدای ثبت در صف ارسال'};
const endpoint='/api/personnel/stations/audio';
export function StationSounds(){
 const [sounds,setSounds]=useState<Sounds|null>(null),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 async function load(){
  const r=await fetch(endpoint,{cache:'no-store'});if(!r.ok)throw Error('دریافت تنظیمات صدا ممکن نشد.');
  setSounds(await r.json() as Sounds);
 }
 useEffect(()=>{void load().catch(e=>setError(e.message))},[]);
 async function change(kind:Kind,files:File[],id?:string){
  setMessage('');setError('');
  if(files.some(file=>file.size>2097152)){setError('حداکثر اندازهٔ هر فایل ۲ مگابایت است.');return}
  if(!files.length&&!window.confirm('این فایل حذف شود؟'))return;
  setBusy(true);
  try{
   if(files.length){
    for(const file of files){
     const form=new FormData();form.append('kind',kind);form.append('file',file);
     if(kind!=='pending')form.append('id',crypto.randomUUID());
     const r=await fetch(endpoint,{method:'PUT',body:form});
     if(!r.ok)throw Error(((await r.json()) as {error?:string}).error||'ذخیرهٔ فایل انجام نشد.');
    }
   }else{
    const r=await fetch(endpoint,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id})});
    if(!r.ok)throw Error(((await r.json()) as {error?:string}).error||'حذف فایل انجام نشد.');
   }
   setMessage(files.length?'فایل‌ها ذخیره شدند.':'فایل حذف شد.');
  }catch(e){setError((e as Error).message)}finally{
   try{await load();setRevision(v=>v+1)}catch{setError('تازه‌سازی فهرست صداها انجام نشد.')}
   setBusy(false);
  }
 }
 return <section className="panel inside"><h3>صداهای ورود و خروج</h3><p>فایل MP3 یا WAV تا ۲ مگابایت. صداهای ورود و خروج به ترتیب فهرست برای هر فرد روی هر ایستگاه پخش می‌شوند.</p>
 <div className="flow-grid">{(['in','out','pending'] as const).map(kind=>{
  const first=sounds?.[kind],clips=[...(first?[first]:[]),...(sounds?.lists?.[kind]||[])];
  return <article className="flow-card" key={kind}><h4>{titles[kind]}</h4>
   {kind==='pending'&&<p>وقتی تردد روی ایستگاه ذخیره شود و تا سه ثانیه تأیید سرور نرسد، این صدا پخش می‌شود. در حالت آفلاین بلافاصله پخش می‌شود.</p>}
   {clips.length?<ol>{clips.map(clip=><li key={clip.id||'default'}>{clip.name}
    <audio key={revision} controls preload="none" src={endpoint+'/sound?kind='+kind+(clip.id?'&id='+clip.id:'')+'&v='+revision}/>
    <button className="btn" disabled={busy} onClick={()=>void change(kind,[],clip.id)}>حذف فایل</button>
   </li>)}</ol>:<p>فایلی انتخاب نشده است.</p>}
   <label className="field">{kind==='pending'&&first?'جایگزینی فایل':'افزودن فایل'}<input type="file" multiple={kind!=='pending'} aria-label={titles[kind]} accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={busy} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length)void change(kind,files)}}/></label>
  </article>
 })}</div>
 {busy&&<p role="status">در حال ذخیره…</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}</section>
}
