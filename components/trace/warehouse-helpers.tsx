'use client';
import {useEffect,useState,useRef} from 'react';
import {OpeningLocationForm} from './opening-location-form';
import {WarehouseDossier} from './warehouse-dossier';
import {Boxes,ClipboardCheck,ArrowDownToLine,ArrowUpFromLine,MapPin,ClipboardList,TriangleAlert,History,PackageCheck} from 'lucide-react';
import type {ScanAction} from '@/lib/workflow-scan-contract';
import {WorkflowScanButton} from './workflow-scan-button';
import {CameraCodeScanner} from './camera-code-scanner';
import {batchScanCode} from '@/lib/batch-qr';
import {floorLocations} from '@/lib/warehouse-floor';
import {prepareMaterialPhoto} from '@/lib/prepare-material-photo';
const url='/api/warehouse/helpers';
const tabs=[
 ['stock','موجودی و اسکن',Boxes],['dossier','شناسنامهٔ کالا',ClipboardList],['receipt','ورود کالا',ArrowDownToLine],['send','آماده‌سازی خروج',ArrowUpFromLine],
 ['receive','دریافت انتقال',PackageCheck],['relocate','جابه‌جایی موجودی بچ',MapPin],
 ['count','شمارش',ClipboardList],['discrepancy','گزارش مغایرت',TriangleAlert],['review','در انتظار تأیید',ClipboardCheck],
 ['history','سوابق من',History]
] as const;
const title=(k:string)=>tabs.find(t=>t[0]===k)?.[1];
const states:Record<string,string>={pending:'در انتظار بررسی',done:'ثبت شد',returned:'برگشت برای اصلاح',approved:'تأیید شد'};
const show=(s:string)=>s?new Date(s).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'';
const label=(s:any)=>[s.itemCode,s.code,s.name,s.location?.split('|').pop(),s.quantity/1000,s.unit].filter(Boolean).join(' · ');
const previewHome={warehouses:[{id:'preview',name:'انبار مرکزی',helper:true,keeper:false}],catalog:[],pending:[],incoming:[],destinations:[],locations:[],items:[],work:[],keepers:[],opening:undefined};
type HelperFocus={action:ScanAction;batchCode:string};
export function WarehouseHelpers({central=false,preview=false,focus}:{central?:boolean;preview?:boolean;focus?:HelperFocus}){
 const transfer=focus?.action.section==='receive';
 const initial=preview?previewHome:undefined;
 const [home,setHome]=useState<any>(initial),[wid,setWid]=useState(preview?'preview':focus?.action.warehouseId||''),[data,setData]=useState<any>(initial),[tab,setTab]=useState(focus?(transfer?'receive':'history'):'stock');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[query,setQuery]=useState('');
 const [selected,setSelected]=useState(''),[printed,setPrinted]=useState<any[]>([]);
 const [reviewItem,setReviewItem]=useState('');
 const [group,setGroup]=useState(focus?'گردش کالا':'خانه');
 const groups:Record<string,string[]>={'شناسنامهٔ کالا':['dossier'],'گردش کالا':['receipt','send','receive','relocate'],'کنترل موجودی':['stock','count','discrepancy'],'پیگیری کارها':['history','review']};
 const seq=useRef(0);
 async function load(id:string){
  if(preview)return;
  const n=++seq.current;
  try{
   const r=await fetch(url+(id?'?warehouseId='+encodeURIComponent(id):''),{cache:'no-store'}),d=await r.json() as any;
   if(n!==seq.current)return;
   if(!r.ok)throw Error(d.error);
   d.warehouses=d.warehouses.filter((w:any)=>central?w.helper:w.keeper);
   if(central&&!d.warehouses.length)throw Error('دسترسی فعال به انبار مرکزی پیدا نشد.');
   if(central&&!id)setWid(d.warehouses[0].id);
   setHome(d);setError('');
   if(id)setData(d);
  }catch(e:any){if(n===seq.current){setError(e.message);setData(null)}}
 }
 useEffect(()=>{if(!focus)void load('');return ()=>{seq.current++}},[]);
 useEffect(()=>{if(preview||!wid)return;void load(wid);const t=setInterval(()=>void load(wid),60000);return ()=>{clearInterval(t);seq.current++}},[wid]);
 if(!home?.warehouses?.length)return central&&error?<p role="alert">{error}</p>:focus?<p role="status">در حال دریافت کار…</p>:null;
 const role=home.warehouses.find((w:any)=>w.id===wid);
 const job=focus&&!transfer?data?.work.find((j:any)=>j.own&&j.id===focus.action.target):undefined;
 const transferId=transfer?focus?.action.target:job?.action?.transferId;
 const incoming=data?.incoming?.filter((i:any)=>!focus||i.id===transferId&&i.code===focus.batchCode)||[];
 const rows=data?.items.filter((s:any)=>focus?s.itemId===focus.action.sourceId&&s.code===focus.batchCode:label(s).toLowerCase().includes(query.trim().toLowerCase()))||[];
 const jobs=focus?(job?[job]:[]):data?.work.filter((j:any)=>tab==='review'?j.state==='pending':j.own||j.reviewer===data.accountId||role?.keeper)||[];
 const clear=()=>{setReviewItem('');setSelected('');setPrinted([]);setNotice('');setQuery('');setError('')};
 async function send(body:any,file?:File){
  if(preview||busy||!window.confirm((body.mode==='approve'?'تأیید نهایی این درخواست':body.mode==='opening_labels'?'ساخت لیبل آغازین':'ثبت '+title(tab))+' در '+role.name+'؟'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const id=crypto.randomUUID();let r:Response;
   if(file){
    const p=await prepareMaterialPhoto(file),form=new FormData();
    form.append('file',p.image,'material.jpg');form.append('thumb',p.thumb,'thumb.jpg');form.append('confirmed','true');
    r=await fetch(url+'?'+new URLSearchParams({photo:'1',warehouseId:wid,requestId:id,materialId:body.materialId}),{method:'POST',body:form});
   }else r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,warehouseId:wid,confirmed:true,id})});
   const result=await r.json() as {error?:string;batches?:any[]};if(!r.ok)throw Error(result.error||'ثبت انجام نشد');
   setNotice(body.mode==='submit'&&body.kind!=='relocate'?'برای بررسی انباردار ثبت شد.':'ثبت شد.');
   if(body.mode==='opening_labels'){
    setPrinted(result.batches||[]);setSelected('');setQuery('');setNotice('بچ آغازین آمادهٔ چاپ است. موجودی تغییر نکرد.');
   }
   if(!focus&&(body.mode==='submit'||file))setTab('history');
   await load(wid);
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 if(focus&&notice)return <p role="status">{notice}</p>;
 if(focus&&(!role||!data||(!transfer&&!job)||tab==='receive'&&!incoming.length))return <p role="alert">{error||'این کار دیگر در دسترس نیست. لیبل را دوباره اسکن کنید.'}</p>;
 return <details open={central||undefined} className={central?'wh-help wh-help-central':'wh-help'} dir="rtl" onToggle={e=>{if(e.currentTarget.open&&!wid)setWid(home.warehouses[0].id)}}>
 <summary>{focus?focus.action.title:<>{central&&<svg aria-hidden="true" viewBox="0 0 200 140" width="82" height="58" fill="none" stroke="#baf8df" strokeWidth="3" strokeLinejoin="round"><path d="M10 56L100 10 190 56V128H10Z M32 128V63H168V128 M32 76H168 M32 88H168"/><path fill="#22876d" d="M48 98h32v30H48zM80 98h32v30H80zM112 98h32v30h-32zM80 68h32v30H80z"/><path d="M64 98v10m32-10v10m32-10v10M96 68v10"/></svg>}{central?'کمک‌انباردار انبار مرکزی':'بررسی و تأیید کارهای انبار'}{central&&<small>ثبت و آماده‌سازی · تأیید نهایی با انباردار</small>}</>}</summary>
 <fieldset disabled={busy}>
 <label hidden={central&&home.warehouses.length===1}>انبار<select value={wid} onChange={e=>{clear();setData(null);setWid(e.target.value)}}>
 {home.warehouses.map((w:any)=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
 {central&&!focus&&group==='خانه'&&<div className="helper-home-scan">
 <WorkflowScanButton title="اسکن لیبل بچ"/>
 <small>{preview?'مشاهدهٔ شناسنامه و عکس کالا':'مشاهدهٔ کارهای باز من، شناسنامه و عکس کالا'}</small>
 </div>}
 {!preview&&!focus&&<button type="button" className="btn" onClick={()=>load(wid)}>تازه‌سازی</button>}
 {error&&<p role="alert" className="notice error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&role&&<>
 {!preview&&!focus&&<p>{role.keeper?'مسئول بررسی':'کمک‌انباردار'} · انباردار اصلی {data.keepers.join('، ')||'تعیین نشده'}</p>}
  {central&&group==='خانه'?<nav className="helper-groups">{Object.entries(groups).map(([name,keys],index)=>{
 const Icon=[PackageCheck,ArrowDownToLine,Boxes,History][index];
 return <button key={name} type="button" onClick={()=>{clear();setGroup(name);setTab(keys[0])}}><Icon size={24}/><span>{name}<small>{name==='شناسنامهٔ کالا'?'اطلاعات، عکس، محل و چاپ لیبل':keys.filter(k=>k!=='review'||role.keeper).map(k=>tabs.find(t=>t[0]===k)?.[1]).join(' · ')}</small></span></button>
 })}</nav>:<>
 {central&&!focus&&<div className="tools"><button type="button" className="btn" onClick={()=>{clear();setGroup('خانه')}}>بازگشت به خانهٔ نقش</button><strong>{group}</strong></div>}
 {!focus&&(!central||group!=='شناسنامهٔ کالا')&&<nav>{tabs.filter(([k])=>!central||groups[group]?.includes(k)).filter(([k])=>k!=='review'||role.keeper).map(([k,t,I])=><button type="button" aria-pressed={tab===k} key={k} onClick={()=>{clear();setTab(k)}}><I size={18}/>{t}{k==='review'?' ('+data.work.filter((j:any)=>j.state==='pending').length+')':''}</button>)}</nav>}
 {tab==='dossier'?<>
 <WarehouseDossier initialItem={reviewItem} key={wid} wid={wid} warehouse={role.name} preview={preview} onSaved={()=>void load(wid)}/>
 {!preview&&!focus&&<details><summary>چاپ چندمحلی و لیبل‌های اخیر</summary><OpeningQueue preview={false} key={wid} queue={data.opening} query={query} setQuery={setQuery} selected={selected} choose={setSelected} printed={printed} send={send}/></details>}
 </>:['history','review'].includes(tab)?<>
 {jobs.length===0&&<p>موردی برای نمایش وجود ندارد.</p>}
 {jobs.map((j:any)=><article key={j.id}><strong>{title(j.kind)} · {states[j.state]}</strong><p>{j.title||j.materialId} {j.quantity} {j.unit} {j.sourceLocation?.split('|').pop()} {j.destination} {j.location} {j.notes}</p>
 {j.action?.day&&<p>ورود {j.action.day} · انقضا {j.action.expiry||'ندارد'}</p>}
 <small>ثبت {j.byName} · {show(j.at)} {j.reviewerName&&' / بررسی '+j.reviewerName+(j.acting?' (جانشین)':'')+' · '+show(j.reviewedAt)} {j.feedback}</small>
 {j.kind==='dossier'&&j.canReview&&<button type="button" className="btn" onClick={()=>{clear();setReviewItem(j.materialId);if(central)setGroup('شناسنامهٔ کالا');setTab('dossier')}}>بررسی پیشنهاد در شناسنامه</button>}
 {!focus&&j.canReview&&j.kind!=='dossier'&&<div><button type="button" className="btn primary" onClick={()=>send({mode:'approve',jobId:j.id,revision:j.revision})}>تأیید نهایی</button>
 <button type="button" className="btn" onClick={()=>{const feedback=window.prompt('علت برگشت برای اصلاح');if(feedback?.trim())void send({mode:'return',feedback,jobId:j.id,revision:j.revision})}}>برگشت برای اصلاح</button></div>}
 {j.state==='returned'&&j.own&&<button className="btn" type="button" onClick={()=>{clear();if(j.kind==='dossier'){setReviewItem(j.materialId);if(central)setGroup('شناسنامهٔ کالا')}setTab(j.kind)}}>ثبت مجدد با اصلاح</button>}</article>)}
 </>:<>
 {!focus&&<><label>جست‌وجو با کد، نام یا بچ<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {!preview&&(central&&tab==='stock'?<WorkflowScanButton title="اسکن لیبل"/>:<CameraCodeScanner onScan={s=>setQuery(batchScanCode(s)||s)}/>)}</>}
 {tab==='stock'?<><h4>موجودی قابل برداشت</h4>{rows.map((s:any)=><article key={s.key}>{label(s)}</article>)}{!rows.length&&<p>ردیف قابل برداشت یافت نشد.</p>}
 <h4>در انتظار تعیین تکلیف قرنطینه</h4>{data.pending.map((p:any)=>{const m=data.catalog.find((m:any)=>m.id===p.materialId);return <article key={p.id}>{m?.name} · {p.id} · {p.quantity/1000} {m?.unit}</article>})}</>:
 <form key={wid+tab} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),file=f.get('file');f.delete('file');void send({...Object.fromEntries(f),mode:'submit',kind:tab},file instanceof File?file:undefined)}}>
 {['receipt','photo'].includes(tab)?<label>شناسنامهٔ کالا<select name="materialId" required><option value="">انتخاب کنید</option>{data.catalog.filter((m:any)=>(m.code+' '+m.name).includes(query.trim())&&(tab!=='photo'||data.items.some((i:any)=>i.itemCode===m.code)||data.pending.some((i:any)=>i.materialId===m.id))).map((m:any)=><option key={m.id} value={m.id}>{m.code} · {m.name} ({m.unit})</option>)}</select></label>:
 tab==='receive'?<label>انتقال ورودی<select name="transferId" required defaultValue={transferId}><option value="">انتخاب کنید</option>{incoming.filter((i:any)=>(i.code+' '+i.name).includes(query)).map((i:any)=><option key={i.id} value={i.id}>{i.code} · {i.name} · {i.quantity/1000} {i.unit}</option>)}</select></label>:
 <label>ردیف موجودی<select name="key" defaultValue={focus?rows.find((s:any)=>s.location===job?.sourceLocation)?.key:undefined} required={tab!=='discrepancy'}><option value="">انتخاب کنید</option>{rows.map((s:any)=><option key={s.key} value={s.key}>{label(s)}</option>)}</select></label>}
 {tab==='photo'?<label>عکس کالا<input disabled={preview} type="file" name="file" accept="image/*" required/></label>:<>
 {tab==='receipt'&&<><label>روز ورود (میلادی)<input type="date" name="day" required/></label><label>انقضا در صورت وجود<input type="date" name="expiry"/></label></>}
 {tab==='send'&&<label>انبار مقصد<select name="toWarehouseId" required><option value="">انتخاب کنید</option>{data.destinations.map((d:any)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
 {['relocate','receive'].includes(tab)&&<label>محل مقصد برای بچ<select name="location"><option value="">انتخاب کنید</option>{[...new Set([...data.locations,...floorLocations])].map((l:any)=><option key={l}>{l}</option>)}</select></label>}
 {['count','receipt','relocate','send'].includes(tab)&&<label>تعداد / مقدار<input name="quantity" inputMode="decimal" required/></label>}
 <label>توضیحات<input name="notes" maxLength={500} required={tab==='discrepancy'} placeholder={tab==='discrepancy'?'شرح کسری، خرابی یا مغایرت':''}/></label>
 {tab==='count'&&<small>شمارش برای بررسی انباردار ثبت می‌شود و موجودی را تغییر نمی‌دهد.</small>}</>}
 <button disabled={preview} className="btn primary">{tab==='relocate'?'ثبت جابه‌جایی در انبار':tab==='photo'?'ثبت عکس':'ارسال برای بررسی'}</button>
 </form>}</>}
 </>}
 </>}
 </fieldset></details>
}

type OpeningItem={id:string;code:string;name:string;locations:string[]};
type Label={id:string;code:string;name?:string;location:string;manufacturerLot?:string};
function OpeningQueue({preview,queue,query,setQuery,selected,choose,printed,send}:{
 preview:boolean;queue:{items:OpeningItem[];enabled:boolean;recent:Label[]}|null;query:string;setQuery:(s:string)=>void;
 selected:string;choose:(s:string)=>void;printed:Label[];send:(body:unknown)=>Promise<void>;
}){
 if(!queue)return <p>این انبار برای دریافت مستقیم و لیبل آغازین فعال نیست.</p>;
 const normalize=(s:string)=>s.toLowerCase().replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
 const items=queue.items.filter(m=>normalize([m.code,m.name,...m.locations].join(' ')).includes(normalize(query)));
 const chosen=queue.items.find(m=>m.id===selected);
 const links=(rows:Label[])=>rows.map(b=><article key={b.id}>{b.name} · <bdi>{b.code}</bdi> · <bdi>{b.location||'محل ثبت نشده'}</bdi>{b.manufacturerLot&&<bdi> · لات {b.manufacturerLot}</bdi>}
 <a className="btn primary" target="_blank" rel="noopener noreferrer" href={'/api/batch-labels?id='+encodeURIComponent(b.id)}>چاپ لیبل بچ</a></article>);
 return <>
 <h4>کالاهای عکس‌دار با حداقل یک محل بدون بچ آغازین · {queue.items.length.toLocaleString('fa-IR')} کد</h4>
 {!preview&&!queue.enabled&&<p role="status">ساخت لیبل آغازین بسته است. فهرست را می‌توانید ببینید.</p>}
 {links(printed)}
 {!preview&&<details><summary>چاپ دوبارهٔ لیبل‌های اخیر همین انبار</summary>{links(queue.recent)}</details>}
 {chosen&&!preview?<OpeningLocationForm chosen={chosen} enabled={queue.enabled} issue={locations=>send({mode:'opening_labels',materialId:chosen.id,locations})} back={()=>choose('')}/>:<>
 <label>جست‌وجو در کد، نام یا محل<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {!items.length&&<p>{query?'نتیجه‌ای برای این جست‌وجو پیدا نشد.':'کالایی در صف ساخت لیبل نیست.'}</p>}
 {items.map(m=><article className="helper-opening-row" key={m.id}><strong><bdi>{m.code}</bdi> · {m.name}</strong><bdi>{m.locations.join('، ')}</bdi>
  {!preview&&<button type="button" className="btn" onClick={()=>choose(m.id)}>انتخاب برای ساخت و چاپ لیبل</button>}</article>)}
 </>}
 </>
}
