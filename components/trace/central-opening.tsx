'use client';
import {useEffect,useRef,useState} from 'react';
import {Trash2} from 'lucide-react';
import {asciiDigits} from '@/lib/batch-number';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {openingChange,faQty,type CentralPart,type CentralDraft} from '@/lib/central-opening-count';
import {floorLocations} from '@/lib/warehouse-floor';
import {MaterialName,MaterialThumbnail} from './material-thumbnail';
import {FinishedOpening} from './finished-opening';

type Props={warehouse:{id:string;name:string;revision:number;finishedOpening?:boolean};workspace:string;reload:()=>Promise<void>};
type Recent={itemId:string;name:string;code:string;quantity:number;unit:string;scrap:number;stockId:string;scrapId:string;location:string};
const row={display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'} as const;
const box={display:'grid',gap:12,border:'1px solid #d6e1ec',borderRadius:14,padding:12,minWidth:0,overflowWrap:'anywhere'} as const;
const btn={minHeight:44,height:'auto',whiteSpace:'normal'} as const;
const check={width:20,height:20};
const tabNames={raw:'کالا',semi:'نیمه‌آماده',product:'محصول نهایی',scrap:'داغی'};
type Tab=keyof typeof tabNames;
const count=(n:number)=>n.toLocaleString('fa-IR');
function Summary({p}:{p:CentralDraft}){
 const c=openingChange(p);
 return <div style={{display:'grid',gap:5}}>
  {!!(p.ready+p.scrap)&&<small>ماندهٔ قبلی · {faQty(p.ready)} سالم و {faQty(p.scrap)} داغی · <bdi>{p.lots.join('، ')}</bdi></small>}
  {c.error?<small style={{color:'#a23710'}}>{c.error}</small>:<>
   <b style={{color:'#0a6755'}}>پس از ثبت · {faQty(c.ready)} سالم و {faQty(c.scrap)} داغی</b>
   <span>افزایش جدید · {faQty(c.add)} سالم و {faQty(c.loss)} داغی · {p.unit}</span>
  </>}
 </div>;
}
export function CentralOpening({warehouse:w,workspace,reload}:Props){
 const [tab,go]=useState<Tab>('raw'),[query,search]=useState(''),[results,list]=useState<CentralPart[]|null>(null);
 const [parts,store]=useState<CentralDraft[]>([]),[recent,history]=useState<Recent[]>([]);
 const [picked,select]=useState<string[]>([]),[review,show]=useState<string[]>([]);
 const [busy,wait]=useState(false),[version,refresh]=useState(0),[error,warn]=useState(''),[message,notify]=useState('');
 const op=useRef({key:'',id:''}),semi=tab==='semi',scrap=tab==='scrap';
 useEffect(()=>{
  if(tab==='product')return;
  const controller=new AbortController(),term=asciiDigits(query.trim());
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({opening:'1',central:'1',kind:'material',partType:tab,warehouse:w.id,workspace,query:term});
    const r=await fetch('/api/warehouse/stock?'+params,{signal:controller.signal,cache:'no-store'});
    const data=await r.json() as {items:CentralPart[];recent?:Recent[];error?:string};
    if(controller.signal.aborted)return;
    if(!r.ok||!Array.isArray(data.items))throw new Error(data.error||'دریافت کالاها ممکن نشد.');
    list(term.length>=2?data.items:null);history(data.recent||[]);
   }catch(e){if(!controller.signal.aborted)warn((e as Error).message)}
  },term?250:0);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[tab,query,workspace,w.id,version]);
 function clear(){search('');list(null);warn('');notify('')}
 function patch(id:string,values:Partial<CentralDraft>){store(all=>all.map(p=>p.id===id?{...p,...values}:p));warn('');notify('')}
 function drop(ids:string[],id:string){return ids.filter(x=>x!==id)}
 function valid(p:CentralDraft){const c=openingChange(p);return !c.error&&(!c.add||!!p.place.trim())}
 const reviewing=parts.filter(p=>review.includes(p.id)),bad=reviewing.some(p=>!valid(p));
 const rows=parts.filter(p=>scrap?openingChange(p).scrap>0:(p.kind==='semi_finished')===semi);
 function begin(ids:string[]){clear();show(ids)}
 async function save(){
  if(!reviewing.length||bad||busy)return;
  wait(true);warn('');
  const body={mode:'period_opening',kind:'material',confirmed:true,centralOpening:true,warehouseId:w.id,warehouseRevision:w.revision,
   parts:reviewing.map(({id,revision,total,damaged,ready,scrap,place})=>({id,revision,total,damaged,ready,scrap,place:asciiDigits(place.trim())}))};
  const key=JSON.stringify(body);
  if(op.current.key!==key)op.current={key,id:crypto.randomUUID()};
  try{
   const r=await dailyFormFetch('/api/flow?'+new URLSearchParams({workspace}),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:op.current.id})});
   const data=await r.json() as {saved?:boolean;error?:string};
   if(!r.ok||!data.saved){warn(data.error||'ثبت تأیید نشد.');return}
   store(parts.filter(p=>!review.includes(p.id)));select(picked.filter(id=>!review.includes(id)));
   notify(count(review.length)+' ردیف در موجودی آغازین انبار مرکزی ثبت شد.');show([]);refresh(v=>v+1);
   op.current={key:'',id:''};
  }catch{warn('پاسخ قطعی نرسید. ابتدا گردش کالا را بررسی کنید.');return}
  finally{wait(false)}
  await reload();
 }
 return <div dir="rtl" style={{...box,maxWidth:960,margin:'12px auto'}}>
  <div style={{...row,padding:16,background:'linear-gradient(110deg,#30446b,#175e52)',color:'white',borderRadius:10}}>
   <strong>شمارش آغازین انبار مرکزی</strong><span>{w.name}</span>
  </div>
  {error&&<div role="alert" style={{color:'#92291c'}}>{error}</div>}
  {message&&<strong role="status" style={{color:'#116451'}}>{message}</strong>}
  {reviewing.length?<div style={box}>
   <b>مرور ثبت · {count(reviewing.length)} ردیف</b>
   {bad&&<span role="alert">برای تکمیل مقدار یا محل بچ جدید به فرم برگردید.</span>}
   {reviewing.map(p=><div key={p.id} style={{...row,paddingBlock:10,borderBottom:'1px solid #dae3ef'}}>
    <MaterialName materialId={p.id} name={p.name}><b>{p.name} · <bdi>{p.code}</bdi></b></MaterialName>
    <div><Summary p={p}/>{openingChange(p).add>0&&<small>محل بچ جدید · <bdi>{p.place||'انتخاب نشده'}</bdi></small>}</div>
    <button className="btn" type="button" disabled={busy} onClick={()=>show(drop(review,p.id))}>حذف از انتخاب</button>
   </div>)}
   <small>فقط ردیف‌های بالا بدون کنترل کیفیت مجدد ثبت می‌شوند. داغی در همین انبار جدا می‌ماند و قابل مصرف نیست. بچ‌ها و محل‌های قبلی تغییر نمی‌کنند.</small>
   <div style={row}><button type="button" disabled={busy} className="btn" onClick={()=>{warn('');show([])}}>بازگشت به فرم</button>
    <button type="button" className="btn primary" disabled={busy||bad} onClick={()=>void save()}>{busy?'در حال ثبت…':'تأیید نهایی'}</button></div>
  </div>:<>
   <div style={row}>{(Object.keys(tabNames) as Tab[]).filter(t=>t!=='product'||w.finishedOpening).map(t=>
    <button key={t} type="button" style={{...btn,flex:'1 1 152px'}} className={'btn'+(tab===t?' primary':'')} aria-pressed={tab===t} onClick={()=>{go(t);clear()}}>{tabNames[t]}</button>)}</div>
   {tab==='product'?<FinishedOpening warehouse={w} workspace={workspace} reload={reload}/>:<>
    <div style={{...row,background:'#f0f6fb',padding:12,borderRadius:10}}>
     <label style={row}><input type="checkbox" style={check} disabled={!parts.length} checked={!!parts.length&&picked.length===parts.length}
      onChange={e=>select(e.target.checked?parts.map(p=>p.id):[])}/>همهٔ ردیف‌های ثبت‌نشدهٔ کالا و نیمه‌آماده</label>
     <button type="button" className="btn primary" disabled={!picked.length} onClick={()=>begin(picked)}>مرور گروهی · {count(picked.length)}</button>
    </div>
    {scrap?<strong>داغی انبار مرکزی · خارج از موجودی قابل مصرف</strong>:<>
     <label className="field">جست‌وجوی {tabNames[tab]} با نام یا کد
      <input type="search" maxLength={200} value={query} placeholder="حداقل دو حرف یا رقم" onChange={e=>{list(null);search(e.target.value);warn('');notify('')}}/></label>
     {results&&!results.length&&<small>موردی پیدا نشد.</small>}
     {results?.map(p=>{
      const reason=p.posted?'ثبت شده':p.blocked?'نیاز به بررسی مانده':parts.some(x=>x.id===p.id)?'در فرم':parts.length>=50?'ابتدا ردیف‌ها را ثبت کنید':'';
      return <div key={p.id} style={row}><MaterialThumbnail materialId={p.id} name={p.name}/>
       <button type="button" style={{...btn,...row,flex:1}} className="btn" disabled={!!reason} onClick={()=>{store([{...p,total:'',damaged:'',place:p.location},...parts]);clear()}}>
        <span>{p.name} · <bdi>{p.code}</bdi> · {p.unit}</span>{reason||'افزودن'}</button></div>
     })}
     <small>کل شمارش شامل سالم و داغی است. داغی خالی صفر است. ثبت مستقیم و بدون کنترل کیفیت مجدد انجام می‌شود.</small>
    </>}
    {rows.map(p=>{
     const c=openingChange(p);
     return <div style={box} key={p.id}>
      <div style={row}><span style={{...row,justifyContent:'start',flexWrap:'nowrap',minWidth:0}}>
       <MaterialThumbnail materialId={p.id} name={p.name}/>
       <label style={{...row,justifyContent:'start',minWidth:0}}><input style={check} type="checkbox" aria-label={'انتخاب '+p.name} checked={picked.includes(p.id)} onChange={e=>select(e.target.checked?[...picked,p.id]:drop(picked,p.id))}/>
        <span><b>{p.name}</b> · <bdi>{p.code}</bdi> · {p.unit}</span></label></span>
       <button type="button" className="btn" aria-label={'حذف '+p.name} onClick={()=>{store(parts.filter(x=>x.id!==p.id));select(drop(picked,p.id))}}><Trash2 size={16}/></button>
      </div>
      <div style={row}>{(['total','damaged'] as const).map(f=><label key={f} style={{flex:'1 1 130px'}} className="field">{f==='total'?'کل شمارش':'داغی'}
       <input inputMode="decimal" maxLength={13} placeholder="۰" value={p[f]} onChange={e=>patch(p.id,{[f]:e.target.value})}/></label>)}
       <button type="button" style={btn} className="btn" onClick={()=>patch(p.id,{damaged:p.total})}>همه داغی</button>
      </div>
      {!c.error&&c.add>0&&<label className="field">محل بچ جدیدِ سالم<input dir="ltr" maxLength={100} value={p.place} placeholder="نشانی قفسه یا کف سالن" list={'places-'+p.id} onChange={e=>patch(p.id,{place:e.target.value})}/>
       <datalist id={'places-'+p.id}>{[...new Set([p.location,...floorLocations].filter(Boolean))].map(l=><option key={l} value={l}/>)}</datalist></label>}
      <div style={row}><Summary p={p}/><button type="button" className="btn primary" disabled={!valid(p)} onClick={()=>begin([p.id])}>تأیید ردیف</button></div>
     </div>
    })}
    {!!recent.length&&<details open={scrap}><summary>تازه‌ترین ثبت‌های آغازین</summary>
     {recent.filter(r=>!scrap||r.scrap>0).map(r=><div key={r.itemId} style={{...row,paddingBlock:8}}>
      <MaterialName materialId={r.itemId} name={r.name}/><span>افزایش · {faQty(r.quantity)} سالم و {faQty(r.scrap)} داغی · {r.unit}</span>
      <bdi>{[r.stockId,r.scrapId].filter(Boolean).map(s=>s.replace(/^batch:/,'')).join('، ')}</bdi>
     </div>)}</details>}
    {scrap&&<small>داغی را در ردیف هر کالا وارد کنید. برای دیدن کل مانده از «موجودی کالا» استفاده کنید.</small>}
   </>}
  </>}
 </div>;
}
