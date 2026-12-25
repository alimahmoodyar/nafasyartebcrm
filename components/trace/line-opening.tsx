'use client';
import {useEffect,useRef,useState} from 'react';
import {asciiDigits} from '@/lib/batch-number';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {MaterialName,MaterialThumbnail,materialIdForCode} from './material-thumbnail';
import {Check,Trash2} from 'lucide-react';

type Part={id:string;code:string;name:string;unit:string;kind?:string;revision?:number};
type Counted=Part&{quantity:string;held:string;nc:string};
type SemiBom={version?:number;lines:{materialId:string;name:string;unit:string;quantity:number}[]};
type SemiCount={itemId:string;name:string;unit:string;quantity:number;pending:number;readyCode?:string;holdCode?:string};
type Device={serial:string;name:string;model:string;productId:string;jobId:number;recordedAt:number;state?:string;verdict?:string;templateId?:string;received?:boolean;nonconforming?:boolean};
type Page={started:boolean;editable:boolean;posted:{itemId:string;name:string;code:string;serial:string;quantity:number;unit:string;held:number;nc:number;complete:boolean;blocked:boolean}[];semi?:SemiCount[];serials:Device[];more:boolean};
type Preview={serial:string;version:number;signature:string;materials:{batchId:string;partCode:string;code:string;quantity:number;unit:string;name:string}[]};
type Props={warehouse:{id:string;revision:number;name:string};workspace:string;reload:()=>Promise<void>};
const row={display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'} as const;
const divider={...row,paddingBlock:10,borderBottom:'1px solid #dce5ee'};
const count=(n:number)=>n.toLocaleString('fa-IR');
const small={fontSize:12,color:'#49627c'};
const badge={fontSize:12,color:'#126049',background:'#e3f6ee',padding:'4px 10px',borderRadius:18};
const btn={flex:'1 1 98px',whiteSpace:'normal',height:'auto',minHeight:44} as const;
const limit=1500;
async function read<T>(params:Record<string,string>,signal:AbortSignal){
 const response=await fetch('/api/warehouse/stock?'+new URLSearchParams(params),{signal,cache:'no-store'});
 const data=await response.json() as T&{error?:string};
 if(!response.ok)throw Error(data.error||'اطلاعات دریافت نشد.');
 return data;
}

const tabs=['کالا','نیمه‌آماده','محصول نهایی','نامنطبق‌ها'];
const card={display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:10,padding:12,border:'1px solid #d5e0e9',borderRadius:12,background:'white'};
function amounts(p:Counted){
 const parse=(v:string)=>{
  const raw=asciiDigits(v.trim()).replace('٫','.');
  if(!/^\d{1,9}(\.\d{1,3})?$/.test(raw)||p.unit==='عدد'&&!Number.isInteger(Number(raw)))return NaN;
  return Math.round(Number(raw)*1000);
 };
 const total=parse(p.quantity),nc=parse(p.nc.trim()||'0'),held=parse(p.held.trim()||'0'),ready=total-held-nc;
 const issue=!(total>0)?'کل شمارش را وارد کنید.':isNaN(ready)?'مقدار یا واحد شمارش معتبر نیست.':ready<0?'جمع نامنطبق و منتظر کیفیت بیشتر از کل است.':'';
 return {total,nc,held,ready,issue};
}
export function LineOpening({warehouse:w,workspace,reload}:Props){
 const [page,setPage]=useState<Page|null>(null),[busy,wait]=useState(false),[error,warn]=useState(''),[message,notify]=useState('');
 const [parts,store]=useState<Counted[]>([]),[query,search]=useState('');
 const [tab,go]=useState(2),[selected,select]=useState<string[]>([]),[blocked,block]=useState<string[]>([]);
 const [bom,setBom]=useState<(SemiBom&{id:string})|null>(null);
 const [review,setReview]=useState<string[]>([]);
 const semi=tab===1;
 const [results,list]=useState<Part[]|null>(null),[checked,choose]=useState<Record<string,boolean>>({});
 const [preview,show]=useState<Preview|null>(null),[version,refresh]=useState(0);
 const op=useRef({key:'',id:''});
 const previous=useRef(new Map<string,string>());
 const wid=w.id,term=asciiDigits(query.trim());
 useEffect(()=>{
  const controller=new AbortController();
  setPage(null);warn('');show(null);
  (async()=>{
   let after='',first:Page|undefined;
   const serials:Device[]=[];
   do{
    const next=await read<Page>({workspace,warehouse:wid,lineSession:'1',after},controller.signal);
    if(first&&first.started!==next.started)throw Error('وضعیت دوره تغییر کرد. تازه‌سازی کنید.');
    first??=next;
    serials.push(...next.serials);
    if(next.more&&(!next.serials.length||next.serials.at(-1)!.serial<=after))throw Error('فهرست سریال‌ها کامل دریافت نشد. دوباره تلاش کنید.');
    if(!next.more)break;
    after=next.serials.at(-1)!.serial;
   }while(!controller.signal.aborted);
   if(controller.signal.aborted)return;
   const prior=previous.current;
   const keys=new Map(serials.filter(r=>!r.state).map(r=>[r.serial,JSON.stringify([wid,r.productId,r.jobId,r.recordedAt])]));
   choose(old=>Object.fromEntries(Object.entries(old).filter(([serial])=>keys.has(serial)&&prior.get(serial)===keys.get(serial))));
   const valid=(serial:string)=>keys.has(serial)&&prior.get(serial)===keys.get(serial);
   const saved=new Set(first!.posted.map(p=>p.itemId));
   store(rows=>rows.filter(p=>!saved.has(p.id)));
   select(ids=>ids.filter(id=>id.startsWith('device:')?valid(id.slice(7)):!saved.has(id)));
   block(ids=>ids.filter(valid));
   setReview([]);
   previous.current=keys;
   setPage({...first!,serials});
  })().catch(e=>{if(!controller.signal.aborted)warn(e.message||'فهرست دریافت نشد.')});
  return ()=>controller.abort();
 },[wid,workspace,w.revision,version]);
 useEffect(()=>{
  if(term.length<2||tab>1||!page?.editable)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const data=await read<{items:Part[]}>({workspace,warehouse:wid,opening:'1',kind:'material',partType:semi?'semi':'raw',query:term},controller.signal);
    if(!controller.signal.aborted)list(data.items);
   }catch(e){if(!controller.signal.aborted)warn((e as Error).message)}
  },250);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[term,tab,page?.editable,wid,workspace,semi]);
 async function inspect(p:Part){
  if(bom?.id===p.id){setBom(null);return}
  wait(true);warn('');
  try{
   const data=await read<SemiBom>({workspace,warehouse:wid,opening:'1',kind:'material',semiBom:p.id},new AbortController().signal);
   setBom({...data,id:p.id});
  }catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 function reread(){setReview([]);refresh(i=>i+1)}
 async function post(data:Record<string,unknown>,result:string){
  if(busy)return;
  wait(true);warn('');notify('');
  const body={mode:'period_opening',warehouseId:wid,warehouseRevision:w.revision,confirmed:true,...data};
  const key=JSON.stringify(body);
  try{
   if(op.current.key!==key)op.current={key,id:crypto.randomUUID()};
   const payload=JSON.stringify({...body,id:op.current.id});
   if(new TextEncoder().encode(payload).length>180000){warn('حجم درخواست زیاد است. ردیف‌های کمتری انتخاب کنید. هیچ موردی ثبت نشد.');return}
   const r=await dailyFormFetch('/api/flow?'+new URLSearchParams({workspace}),{method:'POST',headers:{'Content-Type':'application/json'},body:payload});
   const d=await r.json() as {saved?:boolean;error?:string};
   if(!r.ok||!d.saved){warn(d.error||'ثبت تأیید نشد.');return}
   op.current={key:'',id:''};notify(result);reread();
  }catch{warn('پاسخ قطعی نرسید. برای پیگیری همین عملیات دوباره تأیید کنید.');return}
  finally{wait(false)}
  await reload();
 }
 async function calculate(serial:string){
  wait(true);show(null);warn('');notify('');
  try{
   const data=await read<Preview>({workspace,warehouse:wid,lineSession:'1',previewSerial:serial},new AbortController().signal);
   show({...data,serial});
  }catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 const devices=page?.serials||[],open=devices.filter(r=>!r.state),saved=page?.posted||[];
 const drafts=[...parts.map(p=>p.id),...open.map(r=>'device:'+r.serial)];
 const checking=review.length>0;
 const reviewingParts=parts.filter(p=>review.includes(p.id)),reviewingDevices=open.filter(r=>review.includes('device:'+r.serial));
 const valid=checking&&reviewingDevices.length<=limit&&review.length===reviewingParts.length+reviewingDevices.length&&reviewingParts.every(p=>!amounts(p).issue)&&reviewingDevices.every(r=>checked[r.serial]!==undefined);
 function start(){
  if(!valid)return;
  void post({lineAction:'post_rows',parts:reviewingParts.map(({id,quantity,nc,kind,revision,held})=>kind==='semi_finished'?{id,quantity,nc,revision,held:held.trim()||'0',semi:true}:{id,quantity,nc}),
   decisions:reviewingDevices.map(({serial,productId,jobId,recordedAt})=>({serial,productId,jobId,recordedAt,complete:checked[serial],blocked:blocked.includes(serial)}))},
   count(review.length)+' ردیف موجودی آغازین ثبت شد. بابت دستگاه‌ها قطعه‌ای کسر نشد.');
 }
 const toggle=(ids:string[],id:string)=>ids.includes(id)?ids.filter(i=>i!==id):[...ids,id];
 function mark(id:string,name:string){return <input type="checkbox" style={{width:20,height:20}} aria-label={'انتخاب '+name} checked={selected.includes(id)} onChange={()=>select(toggle(selected,id))}/> }
 function change(id:string,patch:Partial<Counted>){store(rows=>rows.map(p=>p.id===id?{...p,...patch}:p))}
 function begin(ids:string[]){warn('');notify('');setReview(ids);requestAnimationFrame(()=>head.current?.scrollIntoView({block:'center'}))}
 function removeFromReview(id:string){
  return review.length>1&&<button type="button" className="btn" onClick={()=>{setReview(review.filter(k=>k!==id));select(selected.filter(k=>k!==id))}}>حذف از انتخاب</button>;
 }
 const head=useRef<HTMLDivElement>(null);
 const ncParts=parts.filter(p=>amounts(p).nc>0);
 const ncDevices=open.filter(r=>blocked.includes(r.serial));
 const summary=(p:Counted)=>{
  const a=amounts(p);
  return a.issue||('قابل مصرف '+count(a.ready/1000)+' · منتظر کیفیت '+count(a.held/1000)+' · نامنطبق '+count(a.nc/1000)+' '+p.unit);
 };
 const effect=(r:Device)=>checked[r.serial]===undefined?'وضعیت تولید را انتخاب کنید.':checked[r.serial]? (blocked.includes(r.serial)?'کامل و نامنطبق · توقف تا تأیید کیفیت':'تولید کامل · بدون کسر مجدد'):'تولید نشده · کسر یک‌باره هنگام ثبت تولید';
 return <fieldset disabled={busy} className="flow-fieldset" style={{margin:'12px auto',padding:0,width:'100%',maxWidth:960,minWidth:0,display:'block',border:'1px solid #d5e0e9',borderRadius:15,overflowWrap:'anywhere'}}>
  <div style={{...row,padding:16,background:'linear-gradient(115deg,#31476d,#155b4c)',color:'white',borderRadius:'14px 14px 0 0'}}>
   <strong>شمارش آغازین خط</strong><span>{w.name}</span>
  </div>
  <div style={{padding:14,display:'grid',gap:12,gridTemplateColumns:'minmax(0,1fr)'}}>
   <div ref={head} style={row}>
    {error&&<p className="notice" role="alert">{error}</p>}
    {message&&<strong role="status" style={badge}>{message}</strong>}
    {!page&&!error&&<p>بررسی پروگرام‌های موفق تولیدی…</p>}
    {(page||error)&&<button type="button" className="btn" onClick={()=>{notify('');reread()}}>تازه‌سازی فهرست</button>}
    {saved.length>0&&<span style={small}>{count(saved.length)} ردیف ثبت‌شده</span>}
   </div>
   {page&&checking&&<div style={card}>
    <strong>مرور ثبت · {count(review.length)} ردیف</strong>
    {reviewingParts.map(p=><div style={divider} key={p.id}><MaterialName materialId={p.id} name={p.name}><b>{p.name} · {p.code}</b></MaterialName><span>{summary(p)}</span>{removeFromReview(p.id)}</div>)}
    {reviewingDevices.map(r=><div style={divider} key={r.serial}><MaterialName productId={r.productId} name={r.name}><b>{r.name} · {r.serial}</b></MaterialName><span>{effect(r)}</span>{removeFromReview('device:'+r.serial)}</div>)}
    {reviewingDevices.length>limit&&<p role="alert">در هر نوبت تا {count(limit)} سریال انتخاب کنید.</p>}
    <small style={small}>{valid?'فقط همین ردیف‌ها ثبت و قفل می‌شوند. ماندهٔ قبلی یکسان دوباره اضافه نمی‌شود. نامنطبق و منتظر کیفیت قابل مصرف نیستند.':'به فرم برگردید و موارد ناقص را تکمیل کنید یا از انتخاب بردارید.'}</small>
    <div style={row}><button type="button" className="btn" onClick={()=>setReview([])}>بازگشت به فرم</button>
     <button type="button" className="btn primary" disabled={!valid} onClick={start}>تأیید نهایی</button></div>
   </div>}
   {page&&!checking&&<>
    <div style={{display:'grid',gap:6,gridTemplateColumns:'repeat(auto-fit,minmax(min(126px,100%),1fr))'}}>
     {tabs.map((t,i)=><button type="button" key={t} className={'btn'+(tab===i?' primary':'')} style={btn} aria-pressed={tab===i}
      onClick={()=>{go(i);search('');list(null);warn('');show(null)}}>{t} · {count([parts.length-parts.filter(p=>p.kind==='semi_finished').length,parts.filter(p=>p.kind==='semi_finished').length,devices.length,ncParts.length+ncDevices.length][i])}</button>)}
    </div>
    {page.editable?<div style={{...row,padding:10,background:'#f1f6fc',borderRadius:10}}>
     <label style={{...row,justifyContent:'start'}}><input type="checkbox" style={{width:20,height:20}} disabled={!drafts.length} checked={!!drafts.length&&selected.length===drafts.length} onChange={e=>select(e.target.checked?drafts:[])}/>همهٔ ردیف‌های ثبت‌نشده در تمام بخش‌ها</label>
     <button type="button" className="btn primary" disabled={!selected.length} onClick={()=>begin(selected)}>مرور گروهی ({count(selected.length)})</button>
    </div>:<p>شمارش اولیه بسته است. پیگیری دستگاه‌های ثبت‌شده ادامه دارد.</p>}
    {tab<2&&page.editable&&<>
     <label>جست‌وجوی {semi?'نیمه‌آماده':'کالا'} با نام یا کد
      <input value={query} placeholder="حداقل دو حرف یا رقم" onChange={e=>{search(e.target.value);list(null)}}/></label>
     {results&&!results.length&&<small>موردی پیدا نشد.</small>}
     {results?.map(p=>{
      const done=saved.some(x=>x.itemId===p.id),added=parts.some(x=>x.id===p.id);
      return <div key={p.id} style={row}><MaterialThumbnail materialId={p.id} name={p.name}/><button type="button" style={{...btn,...row}} className="btn" disabled={done||added||parts.length>=500}
       onClick={()=>{store([{...p,quantity:'',held:'',nc:''},...parts]);list(null);search('')}}>
       <span>{p.name} · <bdi>{p.code}</bdi> · {p.unit}</span>{done?'ثبت شده':added?'در فرم':'افزودن'}</button></div>
     })}
     <small style={small}>کل شمارش شامل نامنطبق و منتظر کیفیت است. کادر خالی این دو مقدار صفر است.</small>
     {parts.filter(p=>(p.kind==='semi_finished')===semi).map(p=>{
      const a=amounts(p);
      return <div key={p.id} style={card}>
       <div style={row}><span style={{...row,justifyContent:'start',flexWrap:'nowrap',minWidth:0}}><MaterialThumbnail materialId={p.id} name={p.name}/><label style={{...row,justifyContent:'start',minWidth:0}}>{mark(p.id,p.name)}<span><b>{p.name}</b> · <bdi>{p.code}</bdi> · {p.unit}</span></label></span>
        {semi&&<button type="button" className="btn" onClick={()=>inspect(p)}>اجزای BOM</button>}
        <button type="button" className="btn" aria-label={'حذف '+p.name} onClick={()=>{store(parts.filter(x=>x.id!==p.id));select(selected.filter(id=>id!==p.id))}}><Trash2 size={16}/></button>
       </div>
       {semi&&bom?.id===p.id&&<div style={small}>{bom.lines.length?'اجزای هر واحد':'فهرست اجزا ثبت نشده است.'}{bom.lines.map((m,i)=><div key={i}><MaterialName materialId={m.materialId} name={m.name}/> · {count(m.quantity)} {m.unit}</div>)}</div>}
       <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(128px,100%),1fr))',gap:8}}>
        {(['quantity','held','nc'] as const).map(key=>key==='held'&&!semi?null:<label key={key} style={{minWidth:0}}>
         {{quantity:'کل شمارش',held:'منتظر کیفیت',nc:'نامنطبق'}[key]}
         <input dir="ltr" inputMode="decimal" style={{width:'100%'}} value={p[key]} placeholder={key==='quantity'?'':'۰'} onChange={e=>change(p.id,{[key]:e.target.value})}/></label>)}
       </div>
       <div style={row}><button type="button" className="btn" disabled={!(a.total>0)||a.held!==0} onClick={()=>change(p.id,{nc:p.quantity})}>همه نامنطبق</button>
        <b style={{color:a.issue?'#9a4716':'#126049'}}>{a.issue||'قابل مصرف · '+count(a.ready/1000)+' '+p.unit}</b>
        <button type="button" className="btn primary" disabled={!!a.issue} onClick={()=>begin([p.id])}>تأیید ردیف</button></div>
      </div>
     })}
    </>}
    {tab===3&&<>
     <strong>نامنطبق‌های در حال ثبت</strong>
     <small style={small}>تعداد را در ردیف اصلی ویرایش کنید. اقلام ثبت‌شده در سوابق پایین فرم می‌مانند.</small>
     {!ncParts.length&&!ncDevices.length&&<p>ردیف نامنطبق جدیدی ندارید.</p>}
     {ncParts.map(p=><div style={divider} key={p.id}><MaterialName materialId={p.id} name={p.name}><b>{p.name} · {p.code}</b></MaterialName>{summary(p)}<button className="btn" type="button" onClick={()=>begin([p.id])}>مرور ردیف</button></div>)}
     {ncDevices.map(r=><div style={divider} key={r.serial}><MaterialName productId={r.productId} name={r.name}/> · {r.serial}<button className="btn" type="button" onClick={()=>begin(['device:'+r.serial])}>مرور ردیف</button></div>)}
    </>}
    {tab===2&&<>
     <strong>سریال‌های با پروگرام موفق تولیدی · همهٔ مدل‌ها</strong>
     {!!open.length&&<small style={small}>فقط دستگاهی را کامل بزنید که همهٔ قطعاتش پیش از شمارش نصب شده‌اند. وضعیت دستگاه نیمه‌کاره را تا بررسی مصرف قبلی باز بگذارید.</small>}
     {!devices.length&&<p>سریال بازی برای این خط پیدا نشد.</p>}
     <div>{devices.map(r=><div key={r.serial} style={divider}>
      {!r.state&&mark('device:'+r.serial,r.serial)}
      <div style={{flex:'1 1 190px'}}><strong dir="ltr">{r.serial}</strong> · <MaterialName productId={r.productId} name={r.name}/> <bdi>{r.model}</bdi>
       {!r.state&&<div style={small}>{effect(r)}</div>}
       {!!r.nonconforming&&r.verdict!=='pass'&&<div style={{color:'#95451c'}}>نامنطبق · توقف تا تأیید کیفیت</div>}</div>
      {!r.state?<div style={{...row,flex:'2 1 330px'}}>{[true,false].map(flag=>{
      const active=checked[r.serial]===flag;
      return <button type="button" className="btn" key={String(flag)} aria-pressed={active} style={{...btn,...(active?{color:flag?'#106048':'#264688',background:flag?'#e4f6ef':'#eaf0ff',borderColor:'currentColor'}:{})}}
       onClick={()=>{block(blocked.filter(id=>id!==r.serial));choose(old=>{const next={...old};if(active)delete next[r.serial];else next[r.serial]=flag;return next})}}>
       {active&&<Check size={16}/>}{flag?'تولید کامل':'تولید نشده'}</button>
      })}
       {checked[r.serial]&&<label style={row}><input type="checkbox" style={{width:20,height:20}} checked={blocked.includes(r.serial)} onChange={()=>block(toggle(blocked,r.serial))}/>نامنطبق</label>}
       <button className="btn primary" type="button" disabled={checked[r.serial]===undefined} onClick={()=>begin(['device:'+r.serial])}>تأیید ردیف</button>
      </div>:r.state==='awaiting_line_assembly'?<button className="btn" type="button" onClick={()=>calculate(r.serial)}>بررسی مصرف و ثبت تولید</button>:
      !r.templateId?<button className="btn" type="button" onClick={()=>post({lineAction:'link_qc',serial:r.serial},'فرم کنترل کیفیت متصل شد.')}>اتصال فرم کنترل کیفیت</button>:
      <span>{r.received?'آمادهٔ ارسال از خط':r.verdict==='pass'?'بسته‌بندی و دریافت در خط':r.verdict==='fail'?'مردود · نیاز به بررسی':'در انتظار کنترل کیفیت'}</span>}
     {preview?.serial===r.serial&&<div style={{width:'100%',background:'#f3f7fa',borderRadius:10,padding:12}}>
      <strong>مصرف برای همین سریال · BOM نسخهٔ {count(preview.version)}</strong>
      {preview.materials.map(m=><div key={m.batchId} style={divider}><span><MaterialName materialId={materialIdForCode(m.partCode)} name={m.name}/> · <bdi>{m.code}</bdi></span><b>{count(m.quantity/1000)} {m.unit}</b></div>)}
      <small style={small}>فقط در صورت تطبیق با بچ‌های مصرفی تأیید کنید. این مقادیر یک بار از انبار خط کم می‌شوند.</small>
      <div style={row}><button className="btn" type="button" onClick={()=>show(null)}>انصراف</button>
       <button className="btn primary" type="button" onClick={()=>post({lineAction:'complete',serial:r.serial,signature:preview.signature},'مصرف ثبت و دستگاه به کنترل کیفیت ارجاع شد.')}>تأیید تولید و کسر قطعات</button></div>
     </div>}
    </div>)}</div>
    </>}
    {!!saved.length&&<details><summary>مشاهدهٔ ثبت‌شده‌ها ({count(saved.length)})</summary>
     {saved.map(r=><div key={r.serial||r.itemId} style={divider}><MaterialName productId={r.serial?r.itemId:undefined} materialId={r.itemId} name={r.name}><b>{r.name} · <bdi>{r.serial||r.code}</bdi></b></MaterialName>
      {r.serial?(r.complete?r.blocked?'کامل و نامنطبق':'تولید کامل':'تولید نشده'):<span>قابل مصرف {count(r.quantity/1000)} · منتظر کیفیت {count((r.held||0)/1000)} · نامنطبق {count((r.nc||0)/1000)} {r.unit}</span>}</div>)}
    </details>}
   {page?.started&&!!page.semi?.length&&<details><summary>نیمه‌آماده‌های ابتدای دوره</summary>{page.semi.map((r,i)=><div key={i} style={divider}><span><MaterialName materialId={r.itemId} name={r.name}/> · ثبت اولیه {count(r.quantity/1000)} {r.unit} آماده <bdi>{r.readyCode}</bdi></span><b>{count(r.pending/1000)} منتظر کیفیت <bdi>{r.holdCode}</bdi></b></div>)}</details>}
   </>}
  </div>
 </fieldset>;
}
