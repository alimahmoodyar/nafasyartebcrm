'use client';
import {useEffect,useState,useRef} from 'react';
import {Boxes,Camera,ClipboardCheck,ArrowDownToLine,ArrowUpFromLine,MapPin,ClipboardList,TriangleAlert,History,Users,PackageCheck} from 'lucide-react';
import {CameraCodeScanner} from './camera-code-scanner';
import {batchScanCode} from '@/lib/batch-qr';
import {floorLocations} from '@/lib/warehouse-floor';
import {prepareMaterialPhoto} from '@/lib/prepare-material-photo';
const url='/api/warehouse/helpers';
const tabs=[
 ['stock','موجودی و اسکن',Boxes],['opening_labels','بچ آغازین',ClipboardList],['receipt','ورود کالا',ArrowDownToLine],['send','آماده‌سازی خروج',ArrowUpFromLine],
 ['receive','دریافت انتقال',PackageCheck],['relocate','جانمایی',MapPin],['photo','عکس کالا',Camera],
 ['count','شمارش',ClipboardList],['discrepancy','گزارش مغایرت',TriangleAlert],['review','در انتظار تأیید',ClipboardCheck],
 ['history','سوابق من',History],['assign','تعیین مسئولیت',Users]
] as const;
const title=(k:string)=>tabs.find(t=>t[0]===k)?.[1];
const states:Record<string,string>={pending:'در انتظار بررسی',done:'ثبت شد',returned:'برگشت برای اصلاح',approved:'تأیید شد'};
const show=(s:string)=>s?new Date(s).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'';
const local=(s:string)=>s?new Date(Date.parse(s)+210*60000).toISOString().slice(0,16):'';
const iso=(s:string)=>s?new Date(s+':00+03:30').toISOString():'';
const label=(s:any)=>[s.itemCode,s.code,s.name,s.location?.split('|').pop(),s.quantity/1000,s.unit].filter(Boolean).join(' · ');
export function WarehouseHelpers({settings=false}:{settings?:boolean}){
 const [home,setHome]=useState<any>(),[wid,setWid]=useState(''),[data,setData]=useState<any>(),[tab,setTab]=useState(settings?'assign':'stock');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[query,setQuery]=useState(''),[member,setMember]=useState('');
 const [selected,setSelected]=useState(''),[printed,setPrinted]=useState<any[]>([]);
 const seq=useRef(0);
 async function load(id:string){
  const n=++seq.current;
  try{
   const r=await fetch(url+(id?'?warehouseId='+encodeURIComponent(id)+(tab==='assign'?'&view=assign':''):''),{cache:'no-store'}),d=await r.json() as any;
   if(n!==seq.current)return;
   if(!r.ok)throw Error(d.error);
   setHome(d);setError('');
   if(id)setData(d);
  }catch(e:any){if(n===seq.current){setError(e.message);setData(null)}}
 }
 useEffect(()=>{void load('');return ()=>{seq.current++}},[]);
 useEffect(()=>{if(!wid)return;void load(wid);const t=setInterval(()=>void load(wid),60000);return ()=>{clearInterval(t);seq.current++}},[wid,tab==='assign']);
 if(!home?.warehouses?.length)return settings&&error?<p role="alert">{error}</p>:null;
 const role=home.warehouses.find((w:any)=>w.id===wid);
 const grant=data?.grants.find((g:any)=>g.memberId===member);
 const rows=data?.items.filter((s:any)=>label(s).toLowerCase().includes(query.trim().toLowerCase()))||[];
 const jobs=data?.work.filter((j:any)=>tab==='review'?j.state==='pending':j.own||j.reviewer===data.accountId||role?.keeper)||[];
 const clear=()=>{setSelected('');setPrinted([]);setNotice('');setQuery('');setError('');setMember('')};
 async function send(body:any,file?:File){
  if(busy||!window.confirm((body.mode==='approve'?'تأیید نهایی این درخواست':body.mode==='assign'?'ثبت تغییر دسترسی':'ثبت '+title(tab))+' در '+role.name+'؟'))return;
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
   if(body.mode==='submit'||file)setTab('history');
   await load(wid);
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 return <details className="wh-help" dir="rtl" onToggle={e=>{if(e.currentTarget.open&&!wid)setWid(home.warehouses[0].id)}}>
 <summary>{settings?'کمک‌انبارداران و جانشینی موقت':'کارتابل کمک‌انباردار و تأیید انبار'}</summary>
 <fieldset disabled={busy}>
 <label>انبار<select value={wid} onChange={e=>{clear();setData(null);setWid(e.target.value)}}>
 {home.warehouses.map((w:any)=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
 <button type="button" className="btn" onClick={()=>load(wid)}>تازه‌سازی</button>
 {error&&<p role="alert" className="notice error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&role&&<>
 <p>{role.keeper?'مسئول بررسی':role.acting?'جانشین تا '+show(role.until):'کمک‌انباردار'} · انباردار اصلی {data.keepers.join('، ')||'تعیین نشده'}</p>
 <nav>{tabs.filter(([k])=>k!=='assign'||home.admin).map(([k,t,I])=><button type="button" aria-pressed={tab===k} key={k} onClick={()=>{clear();if((k==='assign')!==(tab==='assign'))setData(null);setTab(k)}}><I size={18}/>{t}{k==='opening_labels'&&data.opening?' ('+data.opening.items.length.toLocaleString('fa-IR')+')':k==='review'?' ('+data.work.filter((j:any)=>j.state==='pending').length+')':''}</button>)}</nav>
 {tab==='assign'&&home.admin&&<>
 <p>زمان‌ها به وقت تهران و تاریخ‌ها میلادی هستند. برای جانشینی در غیاب انباردار هر دو زمان و علت را وارد کنید. برای لغو جانشینی هر دو زمان را پاک کنید.</p>
 {data.grants.map((g:any)=><article key={g.memberId}>{data.staff.find((s:any)=>s.id===g.memberId)?.name||'عضو غیرفعال'} · {g.enabled?'فعال در دورهٔ تعیین‌شده':'غیرفعال'} {show(g.start)} {show(g.end)} {g.actingEnd&&' · جانشینی از '+show(g.actingStart)+' تا '+show(g.actingEnd)}
 <button className="btn" type="button" onClick={()=>setMember(g.memberId)}>ویرایش</button>
 {g.enabled&&<button type="button" className="btn" onClick={()=>send({mode:'assign',memberId:g.memberId,revision:g.revision,enabled:false})}>لغو مسئولیت و جانشینی</button>}</article>)}
 <label>همکار<select value={member} onChange={e=>setMember(e.target.value)}><option value="">انتخاب کنید</option>{data.staff.map((s:any)=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
 {member&&<form key={wid+member+grant?.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void send({mode:'assign',enabled:true,memberId:member,revision:grant?.revision||0,reason:f.get('reason'),...Object.fromEntries(['start','end','actingStart','actingEnd'].map(k=>[k,iso(String(f.get(k)||''))]))})}}>
 {Object.entries({start:'شروع مسئولیت (اختیاری)',end:'پایان مسئولیت (اختیاری)',actingStart:'شروع جانشینی',actingEnd:'پایان جانشینی'}).map(([k,t])=><label key={k}>{t}<input name={k} type="datetime-local" defaultValue={local(grant?.[k])}/></label>)}
 <label>علت جانشینی<input name="reason" maxLength={300} defaultValue={grant?.reason}/></label>
 <button className="btn primary">ذخیره و فعال‌سازی</button></form>}
 </>}
 {tab==='opening_labels'?<OpeningQueue key={wid} queue={data.opening} query={query} setQuery={setQuery} selected={selected} choose={setSelected} printed={printed} send={send}/>:['history','review'].includes(tab)?<>
 {jobs.length===0&&<p>موردی برای نمایش وجود ندارد.</p>}
 {jobs.map((j:any)=><article key={j.id}><strong>{title(j.kind)} · {states[j.state]}</strong><p>{j.title||j.materialId} {j.quantity} {j.unit} {j.sourceLocation?.split('|').pop()} {j.destination} {j.location} {j.notes}</p>
 {j.action?.day&&<p>ورود {j.action.day} · انقضا {j.action.expiry||'ندارد'}</p>}
 <small>ثبت {j.byName} · {show(j.at)} {j.reviewerName&&' / بررسی '+j.reviewerName+(j.acting?' (جانشین)':'')+' · '+show(j.reviewedAt)} {j.feedback}</small>
 {j.canReview&&<div><button type="button" className="btn primary" onClick={()=>send({mode:'approve',jobId:j.id,revision:j.revision})}>تأیید نهایی</button>
 <button type="button" className="btn" onClick={()=>{const feedback=window.prompt('علت برگشت برای اصلاح');if(feedback?.trim())void send({mode:'return',feedback,jobId:j.id,revision:j.revision})}}>برگشت برای اصلاح</button></div>}
 {j.state==='returned'&&j.own&&<button className="btn" type="button" onClick={()=>setTab(j.kind)}>ثبت مجدد با اصلاح</button>}</article>)}
 </>:tab!=='assign'&&<>
 <label>جست‌وجو با کد، نام یا بچ<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <CameraCodeScanner onScan={s=>setQuery(batchScanCode(s)||s)}/>
 {tab==='stock'?<><h4>موجودی قابل برداشت</h4>{rows.map((s:any)=><article key={s.key}>{label(s)}</article>)}{!rows.length&&<p>ردیف قابل برداشت یافت نشد.</p>}
 <h4>در انتظار تعیین تکلیف قرنطینه</h4>{data.pending.map((p:any)=>{const m=data.catalog.find((m:any)=>m.id===p.materialId);return <article key={p.id}>{m?.name} · {p.id} · {p.quantity/1000} {m?.unit}</article>})}</>:
 <form key={wid+tab} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),file=f.get('file');f.delete('file');void send({...Object.fromEntries(f),mode:'submit',kind:tab},file instanceof File?file:undefined)}}>
 {['receipt','photo'].includes(tab)?<label>شناسنامهٔ کالا<select name="materialId" required><option value="">انتخاب کنید</option>{data.catalog.filter((m:any)=>(m.code+' '+m.name).includes(query.trim())&&(tab!=='photo'||data.items.some((i:any)=>i.itemCode===m.code)||data.pending.some((i:any)=>i.materialId===m.id))).map((m:any)=><option key={m.id} value={m.id}>{m.code} · {m.name} ({m.unit})</option>)}</select></label>:
 tab==='receive'?<label>انتقال ورودی<select name="transferId" required><option value="">انتخاب کنید</option>{data.incoming.filter((i:any)=>(i.code+' '+i.name).includes(query)).map((i:any)=><option key={i.id} value={i.id}>{i.code} · {i.name} · {i.quantity/1000} {i.unit}</option>)}</select></label>:
 <label>ردیف موجودی<select name="key" required={tab!=='discrepancy'}><option value="">انتخاب کنید</option>{rows.map((s:any)=><option key={s.key} value={s.key}>{label(s)}</option>)}</select></label>}
 {tab==='photo'?<label>عکس کالا<input type="file" name="file" accept="image/*" required/></label>:<>
 {tab==='receipt'&&<><label>روز ورود (میلادی)<input type="date" name="day" required/></label><label>انقضا در صورت وجود<input type="date" name="expiry"/></label></>}
 {tab==='send'&&<label>انبار مقصد<select name="toWarehouseId" required><option value="">انتخاب کنید</option>{data.destinations.map((d:any)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
 {['relocate','receive'].includes(tab)&&<label>محل مقصد برای بچ<select name="location"><option value="">انتخاب کنید</option>{[...new Set([...data.locations,...floorLocations])].map((l:any)=><option key={l}>{l}</option>)}</select></label>}
 {['count','receipt','relocate','send'].includes(tab)&&<label>تعداد / مقدار<input name="quantity" inputMode="decimal" required/></label>}
 <label>توضیحات<input name="notes" maxLength={500} required={tab==='discrepancy'} placeholder={tab==='discrepancy'?'شرح کسری، خرابی یا مغایرت':''}/></label>
 {tab==='count'&&<small>شمارش برای بررسی انباردار ثبت می‌شود و موجودی را تغییر نمی‌دهد.</small>}</>}
 <button className="btn primary">{tab==='relocate'?'ثبت جابه‌جایی در انبار':tab==='photo'?'ثبت عکس':'ارسال برای بررسی'}</button>
 </form>}</>}
 </>}
 </fieldset></details>
}

type OpeningItem={id:string;code:string;name:string;locations:string[]};
type Label={id:string;code:string;name?:string;location:string};
function OpeningQueue({queue,query,setQuery,selected,choose,printed,send}:{
 queue:{items:OpeningItem[];enabled:boolean;recent:Label[]}|null;query:string;setQuery:(s:string)=>void;
 selected:string;choose:(s:string)=>void;printed:Label[];send:(body:unknown)=>Promise<void>;
}){
 if(!queue)return <p>این انبار برای دریافت مستقیم و لیبل آغازین فعال نیست.</p>;
 const normalize=(s:string)=>s.toLowerCase().replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
 const items=queue.items.filter(m=>normalize([m.code,m.name,...m.locations].join(' ')).includes(normalize(query)));
 const chosen=queue.items.find(m=>m.id===selected);
 const links=(rows:Label[])=>rows.map(b=><article key={b.id}>{b.name} · <bdi>{b.code}</bdi> · <bdi>{b.location}</bdi>
 <a className="btn primary" target="_blank" rel="noopener noreferrer" href={'/api/batch-labels?id='+encodeURIComponent(b.id)}>چاپ لیبل بچ</a></article>);
 return <>
 <h4>کالاهای عکس‌دار و جانمایی‌شده بدون بچ آغازین · {queue.items.length.toLocaleString('fa-IR')} کد</h4>
 {!queue.enabled&&<p role="status">ساخت لیبل آغازین بسته است. فهرست را می‌توانید ببینید.</p>}
 {links(printed)}
 <details><summary>چاپ دوبارهٔ لیبل‌های اخیر همین انبار</summary>{links(queue.recent)}</details>
 {chosen?<form key={JSON.stringify([chosen.id,chosen.locations])} onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  const locations=chosen.locations.flatMap((location,i)=>f.has('bin'+i)?[{location,manufacturerLot:String(f.get('lot'+i)||'').trim()}]:[]);
  if(!locations.length||locations.length>20){window.alert('یک تا بیست محل را انتخاب کنید.');return}
  void send({mode:'opening_labels',materialId:chosen.id,locations});
 }}>
 <h4>{chosen.code} · {chosen.name}</h4>
 <p>برای هر محل انتخابی یک لیبل ساخته می‌شود. بعد از ساخت، این کد از فهرست خارج می‌شود. تعداد موجودی در این مرحله ثبت نمی‌شود.</p>
 {chosen.locations.map((loc,i)=><article key={loc}><label style={{display:'flex'}}><input type="checkbox" style={{width:22,minHeight:22}} name={'bin'+i} defaultChecked={chosen.locations.length===1}/><bdi>{loc}</bdi></label>
 <label>لات سازنده (اختیاری)<input name={'lot'+i} maxLength={200}/></label></article>)}
 <button type="submit" className="btn primary" disabled={!queue.enabled}>ساخت بچ و آماده‌سازی لیبل</button>
 <button type="button" className="btn" onClick={()=>choose('')}>بازگشت به فهرست</button>
 </form>:<>
 <label>جست‌وجو در کد، نام یا محل<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {!items.length&&<p>{query?'نتیجه‌ای برای این جست‌وجو پیدا نشد.':'کالایی در صف ساخت لیبل نیست.'}</p>}
 {items.map(m=><article key={m.id}><strong><bdi>{m.code}</bdi> · {m.name}</strong> · <bdi>{m.locations.join('، ')}</bdi>
 <button type="button" className="btn" onClick={()=>choose(m.id)}>انتخاب کالا</button></article>)}
 </>}
 </>
}
