'use client';
import {ProductThumbnail,MaterialName} from './material-thumbnail';
import {useEffect,useRef,useState} from 'react';
import {Box,CheckCircle2,ChevronDown,Plus,Trash2,Warehouse} from 'lucide-react';
import {asciiDigits} from '@/lib/batch-number';
import {dailyFormFetch} from '@/lib/daily-form-request';

type Model={id:string;code:string;name:string;model:string};
type Issue={sn:string;reason:'issued'|'existing'};
type Props={warehouse:{id:string;name:string;revision:number};workspace:string;reload:()=>Promise<void>};
const count=(n:number)=>n.toLocaleString('fa-IR');
const row={display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',justifyContent:'space-between'} as const;
const badge={borderRadius:18,padding:'4px 12px',fontSize:13,background:'#e3f6ef',color:'#105747'};
const input={minWidth:0,width:'100%',padding:'9px 12px',border:'1px solid #ccdbea',borderRadius:10,background:'#f6f9fc',color:'#162f49'};
function clean(s:string){return asciiDigits(s).trim().toUpperCase()}

export function FinishedOpening({warehouse:w,workspace,reload}:Props){
 const [item,pick]=useState<Model|null>(null),[open,expand]=useState(false);
 const [query,search]=useState(''),[offset,page]=useState(0),[catalog,list]=useState<{items:Model[];more:boolean}|null>(null);
 const [values,set]=useState(['']),[issues,mark]=useState<Issue[]>([]),[error,warn]=useState('');
 const [phase,stage]=useState<'edit'|'review'|'saved'>('edit'),[busy,wait]=useState(false),[round,advance]=useState(1);
 const fields=useRef<(HTMLInputElement|null)[]>([]),operation=useRef({key:'',id:''});
 const serials=values.map(clean).filter(Boolean);
 const base=new URLSearchParams({opening:'1',warehouse:w.id,workspace,kind:'product'}).toString();
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({query,offset:String(offset)});
    const r=await fetch('/api/warehouse/stock?'+base+'&'+params,{cache:'no-store',signal:controller.signal});
    if(!r.ok)throw Error();
    const data=await r.json() as {items:Model[];more:boolean};
    if(!controller.signal.aborted)list(data);
   }catch{if(!controller.signal.aborted){expand(false);warn('فهرست مدل‌ها دریافت نشد. دوباره مدل محصول را باز کنید.')}}
  },query?250:0);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[open,base,query,offset]);
 function update(next:string[],focus?:number){
  set(next);warn('');mark([]);
  if(focus!==undefined)requestAnimationFrame(()=>fields.current[focus]?.focus());
 }
 function add(i:number){
  if(i+1<values.length)fields.current[i+1]?.focus();
  else if(values.length<20)update([...values,''],values.length);
 }
 function problem(s:string){
  if(!s)return '';
  if(!/^[A-Z0-9][A-Z0-9._/-]{0,99}$/.test(s))return 'قالب سریال معتبر نیست.';
  if(serials.indexOf(s)!==serials.lastIndexOf(s))return 'سریال در این نوبت تکراری است.';
  const conflict=issues.find(x=>x.sn===s);
  return !conflict?'':conflict.reason==='issued'?'این سریال را هم‌نفس صادر کرده است.':'این سریال قبلاً ثبت شده است.';
 }
 const valid=serials.length>0&&!serials.some(problem);
 async function review(){
  if(!item||!valid||busy)return;
  wait(true);warn('');
  try{
   const r=await fetch('/api/warehouse/stock?'+base+'&'+new URLSearchParams({serials:serials.join(',')}),{cache:'no-store'});
   const d=await r.json() as {issues:Issue[];error?:string};
   if(!r.ok||!Array.isArray(d.issues)){warn(d.error||'بررسی سریال‌ها انجام نشد.');return}
   mark(d.issues);
   if(!d.issues.length)stage('review');
  }catch{warn('بررسی سریال‌ها انجام نشد. دوباره بررسی کنید.')}finally{wait(false)}
 }
 async function save(){
  if(!item||phase!=='review'||!valid||busy)return;
  wait(true);warn('');
  const body={mode:'period_opening',warehouseId:w.id,warehouseRevision:w.revision,kind:'product',itemId:item.id,finishedOpening:true,serials,confirmed:true};
  const key=JSON.stringify(body);
  try{
   if(operation.current.key!==key)operation.current={key,id:crypto.randomUUID()};
   const r=await dailyFormFetch('/api/flow?'+new URLSearchParams({workspace}),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:operation.current.id})});
   const d=await r.json() as {saved?:boolean;error?:string};
   if(!r.ok||!d.saved){warn(d.error||'ثبت تأیید نشد.');return}
   operation.current={key:'',id:''};stage('saved');
  }catch{warn('پاسخ قطعی نرسید. برای بررسی همان ثبت دوباره تأیید کنید.');return}
  finally{wait(false)}
  await reload();
 }
 function filter(q:string,n=0){search(q);page(n);list(null)}
 return <fieldset className="flow-fieldset" disabled={busy} style={{width:'100%',maxWidth:730,minWidth:0,margin:'12px auto',padding:0,display:'block',border:'1px solid #d6e1ea',borderRadius:16,overflowWrap:'anywhere'}}>
  <div style={{...row,padding:16,background:'linear-gradient(105deg,#304567,#105947)',color:'white',borderRadius:'15px 15px 0 0'}}>
   <strong style={{display:'flex',gap:8,alignItems:'center'}}><Warehouse size={18}/>{w.name} · محصول نهایی</strong>
   <span style={{...badge,color:'white',background:'#ffffff1f'}}>نوبت {count(round)} در این صفحه</span>
  </div>
  <div style={{padding:16,display:'grid',gap:12,gridTemplateColumns:'minmax(0,1fr)'}}>
   <div style={row}><strong>{phase==='edit'?'مدل محصول':phase==='review'?'پیش‌نمایش ثبت':'رسید ثبت'}</strong><bdi dir="ltr">{item?.code}</bdi></div>
   {phase==='edit'?<>
    <div style={row}>{item&&<ProductThumbnail productId={item.id} name={item.name}/>}<button type="button" className="btn" aria-expanded={open} aria-label="مدل محصول" style={{...row,flex:1,minHeight:50,height:'auto',whiteSpace:'normal'}} onClick={()=>{filter('');expand(!open);warn('')}}>
     <Box size={18}/><span style={{flex:1,textAlign:'right'}}>{item?item.name:'انتخاب مدل محصول'}</span><ChevronDown size={18}/>
    </button></div>
    {open&&<div style={{display:'grid',gap:6,minWidth:0}} onKeyDown={e=>{if(e.key==='Escape')expand(false)}}>
     <input style={input} type="search" autoFocus aria-label="جست‌وجوی مدل" placeholder="جست‌وجوی مدل محصول" maxLength={200} value={query} onChange={e=>filter(e.target.value)}/>
     {!catalog?'در حال دریافت مدل‌ها…':!catalog.items.length?'مدلی پیدا نشد.':<div style={{maxHeight:290,overflowY:'auto'}}>
      {catalog.items.map(m=><div key={m.id} style={row}><ProductThumbnail productId={m.id} name={m.name}/><button type="button" className="btn" style={{...row,flex:1,height:'auto',minHeight:48,whiteSpace:'normal',marginBlock:2,background:item?.id===m.id?'#e4f6ef':'white',color:'#15354d'}} onClick={()=>{pick(m);expand(false);update(values,0)}}>
       <strong>{m.name}</strong><small><bdi>{[m.model,m.code].filter(Boolean).join(' · ')}</bdi></small>
      </button></div>)}
     </div>}
     {catalog&&(offset>0||catalog.more)&&<div style={row}>
      <button type="button" className="btn" disabled={!offset} onClick={()=>filter(query,offset-25)}>قبلی</button>
      <button type="button" className="btn" disabled={!catalog.more} onClick={()=>filter(query,offset+25)}>بعدی</button>
     </div>}
    </div>}
    {item&&!open&&<>
     <div style={{...row,borderTop:'1px solid #d6e1ea',paddingTop:14}}><strong>سریال قدیمی روی بدنه</strong><span style={badge}>{count(new Set(serials).size)} سریال واردشده</span></div>
     {values.map((v,i)=>{
      const label='سریال '+count(i+1),message=problem(clean(v));
      return <div key={i}>
       <div style={{display:'grid',gridTemplateColumns:'24px minmax(0,1fr) 36px',gap:6,alignItems:'center'}}>
        <small style={{textAlign:'center'}}>{count(i+1)}</small>
        <input ref={el=>{fields.current[i]=el}} dir="ltr" aria-label={label} aria-invalid={!!message} autoComplete="off" spellCheck={false} style={{...input,borderColor:message?'#c22842':'#ccdbea'}} value={v}
         onChange={e=>update(values.map((x,j)=>j===i?e.target.value:x))}
         onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(clean(v)&&!message)add(i)}}}
         onPaste={e=>{
          const pasted=e.clipboardData.getData('text').split(/[,،;؛\r\n\t]+/).map(clean).filter(Boolean);
          if(pasted.length<2)return;
          e.preventDefault();
          const next=[...values.slice(0,i),...pasted,...values.slice(i+1)];
          if(next.length>20){warn('جای کافی نیست. در هر نوبت حداکثر ۲۰ کادر دارید.');return}
          update(next,i+pasted.length-1);
         }}/>
        <button type="button" aria-label={'حذف '+label} style={{padding:8,color:'#506682',cursor:'pointer'}} onClick={()=>update(values.length===1?['']:values.filter((_,j)=>j!==i),Math.max(0,i-1))}><Trash2 size={18}/></button>
       </div>
       {message&&<small role="alert" style={{color:'#a31935'}}>{message}</small>}
      </div>
     })}
     <button className="btn" type="button" style={{background:'#e4f6ef',color:'#105747',border:'1px dashed #17765b'}} disabled={values.length>=20} onClick={()=>add(values.length-1)}><Plus size={16}/>افزودن سریال</button>
     <small>با Enter کادر بعدی باز می‌شود. در هر نوبت تا ۲۰ سریال از یک مدل وارد کنید.</small>
     <button type="button" className="btn primary" disabled={!valid} onClick={review}>{busy?'در حال بررسی…':'بررسی ثبت'}</button>
    </>}
   </>:item&&<>
    <MaterialName productId={item.id} name={item.name}><strong>{item.name} · {count(serials.length)} دستگاه</strong></MaterialName>
    <div style={{...row,justifyContent:'start'}}>{serials.map(s=><bdi key={s} dir="ltr" style={{...badge,maxWidth:'100%'}}>{s}</bdi>)}</div>
    {phase==='review'?<>
     <p>این دستگاه‌ها به موجودی محصول نهایی {w.name} اضافه می‌شوند. رزرو و ارسال طبق ضوابط جاری انجام می‌شود.</p>
     <small>سریال و لیبل قبلی حفظ می‌شوند. مرجع مدارک کیفیت، بایگانی قبلی شرکت است.</small>
     <div style={row}>
      <button type="button" className="btn" onClick={()=>{stage('edit');warn('')}}>ویرایش</button>
      <button type="button" className="btn primary" onClick={save}>{busy?'در حال ثبت…':'تأیید و ثبت نهایی'}</button>
     </div>
    </>:<>
     <p role="status" style={{...row,justifyContent:'start',color:'#116a54'}}><CheckCircle2 size={20}/>{count(serials.length)} دستگاه در {w.name} ثبت شد.</p>
     <button type="button" className="btn primary" onClick={()=>{stage('edit');update(['']);pick(null);filter('');advance(n=>n+1)}}>ثبت نوبت بعدی</button>
    </>}
   </>}
   {error&&<p role="alert" className="notice">{error}</p>}
  </div>
 </fieldset>;
}
