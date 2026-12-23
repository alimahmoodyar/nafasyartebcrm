'use client';
import {useMemo,useRef,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Check,ChevronLeft,ChevronRight,FileSpreadsheet,History,Search,Undo2} from 'lucide-react';
import {normalize,workbookHash,type Decision,type Material,type Evidence,type Proposal} from '@/lib/purchase-review';
import {openPurchases,proposals,type Book} from '@/lib/purchase-review-file';
import './purchase-review.css';

const titles=['پیشنهاد کد','اختلاف شرح','بدون پیشنهاد','تأمین‌کنندگان'];
const fa=(n:number)=>n.toLocaleString('fa-IR');
const endpoint='/api/purchase-review';
const fits=(text:string,q:string)=>q.trim().split(/\s+/).every(t=>normalize(text).includes(normalize(t)));
const label=(p:Proposal)=>p.group===3?'تأیید سابقهٔ خرید':p.group===1?'تأیید یکسان بودن کالا':p.material.account?'تأیید تغییر کد':'تأیید افزودن کد';
const code=(v:string)=><bdi dir="ltr">{v||'—'}</bdi>;
const itemName=(s:string)=>s.split(/([a-z0-9۰-۹]+(?:[./*×-][a-z0-9۰-۹]+)*)/gi).map((text,i)=>i%2?<bdi className="pr-spec" key={i} dir="ltr">{text}</bdi>:text);
type Desk={book:Book;materials:Material[];history:Map<string,Decision>;plan:Awaited<ReturnType<typeof proposals>>};
async function read<T>(page:string){
 const rows:T[]=[];let cursor='';
 do{
  const response=await fetch(endpoint+'?'+new URLSearchParams({page,cursor,limit:'400'}),{cache:'no-store'});
  const data=await response.json() as {items:T[];next:string;error?:string};
  if(!response.ok||!Array.isArray(data.items))throw Error(data.error||'دریافت اطلاعات کامل نشد.');
  rows.push(...data.items);if(rows.length>20000||data.next&&data.next<=cursor)throw Error('فهرست کامل دریافت نشد.');
  cursor=data.next;
 }while(cursor);
 return rows;
}
function outcome(d:Decision){
 if(d.action==='undo')return 'تصمیم قبلی بازگردانده شد.';
 if(d.action==='reject')return 'رد شد، شناسنامه تغییر نکرد.';
 if(d.kind==='supplier')return 'سابقهٔ خرید از '+d.source.supplier+' تأیید شد.';
 if(!d.changed)return 'یکسان بودن دو شرح تأیید شد. نام و کد حفظ شد.';
 return <>کد حسابداری از {d.material.account?code(d.material.account):'خالی'} به {code(d.source.account)} تغییر کرد.</>;
}
function Comparison({m,e,undo=false}:{m:Material;e:Evidence;undo?:boolean}){
 const link=!e.vendor&&e.account!==m.account;
 const keep=<span className="pr-kept">✓ بدون تغییر</span>;
 const before=m.account?code(m.account):'ثبت نشده';
 return <table aria-label="پیش‌نمایش نتیجه"><thead><tr><th>مشخصات</th><th>قبل از تأیید</th><th>بعد از تأیید</th></tr></thead>
 <tbody>
 {link?<tr className="pr-change"><th>کد حسابداری</th><td>{undo?code(e.account):before}</td><td>{undo?before:code(e.account)}</td></tr>:<>
 <tr className="pr-change"><th>{e.vendor?'سابقهٔ خرید':'تطبیق دو شرح'}</th><td>در انتظار بررسی</td><td>{e.vendor?'خرید از '+e.supplier+' تأیید می‌شود':'یک کالا با دو شرح'}</td></tr>
 <tr><th>کد حسابداری</th><td>{before}</td><td>{keep}</td></tr></>}
 <tr><th>کد هم‌نفس</th><td>{code(m.code)}</td><td>{keep}</td></tr>
 <tr><th>نام کالا</th><td>{itemName(m.name)}</td><td>{keep}</td></tr>
 <tr><th>جانمایی</th><td>محل فعلی</td><td>{keep}</td></tr>
 <tr><th>موجودی و سوابق</th><td>اطلاعات فعلی</td><td>{keep}</td></tr>
 <tr><th>بچ‌ها و لیبل‌ها</th><td>موارد قبلی</td><td>{keep}</td></tr>
 </tbody></table>;
}
export function PurchaseReview({onSaved}:{onSaved:()=>void}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[desk,setDesk]=useState<Desk>();
 const [group,setGroup]=useState(0),[pos,setPos]=useState(0),[q,setQ]=useState(''),[choice,setChoice]=useState(''),[lookup,setLookup]=useState('');
 const [history,setHistory]=useState(false),[page,setPage]=useState(0),[undo,setUndo]=useState<Decision>(),[receipt,setReceipt]=useState<Decision>();
 const [stale,setStale]=useState(false),lock=useRef(false),dirty=useRef(false),panel=useRef<HTMLDivElement>(null);
 const queues=useMemo(()=>desk?.plan.groups.map(g=>g.filter(p=>{const d=desk.history.get(p.key);return !d||d.action==='undo'}))||[[],[],[],[]],[desk]);
 const rows=useMemo(()=>queues[group].filter(p=>!q||fits([p.material.name,p.material.code,p.material.account,p.supplier?.supplier,p.supplier?.vendor,...p.choices.flatMap(c=>[c,desk?.book.goods.get(c)?.title])].join(' '),q)),[desk,q,queues,group]);
 const records=useMemo(()=>[...desk?.history.values()||[]].filter(d=>d.action!=='undo').sort((a,b)=>b.at.localeCompare(a.at)),[desk]);
 const active=Math.min(pos,Math.max(0,rows.length-1)),p=rows[active],m=p?.material;
 const k=choice||(p?.choices.length===1?p.choices[0]:'');
 const e=p?.supplier||desk?.book.goods.get(k);
 const conflict=desk?.plan.links.get(k)?.find(o=>o.id!==m?.id);
 const found=lookup.trim()?[...desk?.book.goods.values()||[]].filter(s=>fits(s.title+' '+s.account,lookup)).slice(0,8):[];
 function select(i:number){setPos(i);setChoice('');setLookup('');setReceipt(undefined);setError('');if(panel.current)panel.current.scrollTop=0}
 function change(g:number){setGroup(g);setQ('');select(0);setHistory(false);setUndo(undefined);setPage(0)}
 async function load(source:Book|File){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');setStale(false);change(0);setDesk(undefined);
  try{
   const book='goods' in source?source:await openPurchases(source);
   const materials=await read<Material>('materials');
   const decisions=await read<Decision>('decisions');
   setDesk({book,materials,history:new Map(decisions.map(d=>[d.key,d])),plan:await proposals(book,materials)});
  }catch(err){setError(err instanceof Error?err.message:'خواندن فایل یا شناسنامه‌ها کامل نشد.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function decide(action:Decision['action']){
  if(lock.current||!desk||stale)return;
  const reverting=action==='undo',prior=reverting?undo:desk.history.get(p.key);
  const target=reverting?desk.materials.find(t=>t.id===prior?.material.id):m,source=reverting?prior?.source:e;
  if(!target||!source||reverting&&(!prior||prior.revision!==target.revision)||action==='approve'&&conflict)return;
  const after=reverting?prior!.material.account:action==='approve'?source.account:target.account;
  lock.current=true;setBusy(true);setError('');
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    workbook:workbookHash,confirmed:true,token:crypto.randomUUID(),key:reverting?prior!.key:p.key,id:target.id,
    name:target.name,code:target.code,before:target.account,revision:target.revision,after,action,previous:prior?.token||'',
    ...(!reverting?{source,proof:desk.book.proof(source)}:{})
   })});
   const data=await response.json() as {decision?:Decision;error?:string};
   if(!response.ok||!data.decision)throw Error(data.error||'وضعیت ثبت مشخص نیست. فهرست را تازه کنید.');
   const d:Decision=data.decision;
   const materials=desk.materials.map(t=>t.id===target.id?{...t,account:after,revision:d.revision}:t);
   if(d.changed)dirty.current=true;
   const plan=d.changed?await proposals(desk.book,materials):desk.plan;
   setDesk({...desk,materials,plan,history:new Map(desk.history).set(d.key,d)});
   if(reverting){change(prior!.kind==='supplier'?3:prior!.kind==='description'?1:prior!.material.account&&desk.book.goods.has(prior!.material.account)?1:plan.groups[0].some(o=>o.key===prior!.key)?0:2);setQ(target.code)}
   else select(active);
   setReceipt(d);
  }catch(err){setError(err instanceof Error?err.message:'وضعیت ثبت مشخص نیست. فهرست را تازه کنید.');setStale(true)}
  finally{lock.current=false;setBusy(false)}
 }
 function close(){
  if(lock.current)return;
  setOpen(false);setDesk(undefined);change(0);setStale(false);
  if(dirty.current){dirty.current=false;onSaved()}
 }
 const showHistory=()=>{setHistory(true);setUndo(undefined);setPage(0);setReceipt(undefined)};
 const pageStart=Math.floor(active/5)*5;
 return <>
 <button className="btn" type="button" onClick={()=>setOpen(true)}><FileSpreadsheet size={17}/>تطبیق خرید حسابداری</button>
 <Dialog open={open} onOpenChange={v=>{if(!v)close()}}>
  <DialogContent dir="rtl" className="purchase-review" ref={panel} showCloseButton={false}>
   <div className="pr-heading"><div><DialogTitle>میز تطبیق حسابداری</DialogTitle><DialogDescription>مدیر سیستم · خریدهای ۱۴۰۴ و ۱۴۰۵</DialogDescription></div>
    <div className="pr-actions">{desk&&<button disabled={busy} onClick={history||undo?()=>{setHistory(false);setUndo(undefined)}:showHistory}><History size={16}/>{history||undo?'بازگشت به بررسی':'تصمیم‌ها ('+fa(records.length)+')'}</button>}
    <button onClick={close} disabled={busy}>بستن</button></div></div>
   {error&&<div role="alert" className="pr-warn">{error}</div>}
   {busy&&<div role="status">{desk?'در حال ثبت تصمیم…':'در حال بررسی فایل و دریافت شناسنامه‌ها…'}</div>}
   {!desk&&!busy&&<div className="pr-file"><FileSpreadsheet size={32}/><h3>فایل اصلی خرید سال ۱۴۰۴ و ۱۴۰۵ را انتخاب کنید</h3>
   <p>فایل روی همین دستگاه خوانده می‌شود. فقط با تأیید هر مورد، تغییر همان ردیف ثبت می‌شود.</p>
   <input type="file" accept=".xlsx" aria-label="انتخاب فایل خرید" onChange={ev=>{const f=ev.target.files?.[0];ev.target.value='';if(f)void load(f)}}/></div>}
   {desk&&<><div className="pr-row"><small>{fa(desk.book.goods.size)} کد خرید · {fa(desk.materials.length)} شناسنامه با احتساب بایگانی</small>
    <button disabled={busy} onClick={()=>load(desk.book)}>تازه‌سازی</button></div>
    {receipt&&<div className="pr-receipt pr-row" role="status"><div><b>{itemName(receipt.material.name)}</b> · {outcome(receipt)}</div>{receipt.action!=='undo'&&<button disabled={busy||stale} onClick={()=>{setUndo(receipt);setReceipt(undefined)}}><Undo2 size={16}/>بازگردانی</button>}</div>}
    {!stale&&<fieldset disabled={busy}>
    {undo?<section><h3>بازگردانی تصمیم · {itemName(undo.material.name)}</h3>
     {undo.changed?<Comparison m={undo.material} e={undo.source} undo/>:<p>تصمیم به صف بررسی برمی‌گردد و شناسنامه بدون تغییر می‌ماند.</p>}
     {desk.materials.find(t=>t.id===undo.material.id)?.revision!==undo.revision?<p className="pr-warn">شناسنامه تغییر کرده است. بازگردانی این تصمیم مجاز نیست.</p>:<button className="pr-approve" onClick={()=>decide('undo')}>تأیید بازگردانی</button>}
     <button onClick={()=>setUndo(undefined)}>انصراف</button></section>
    :history?<section><h3>تصمیم‌های ثبت‌شده</h3>{!records.length&&<p>هنوز تصمیمی ثبت نشده است.</p>}
     {records.slice(page*6,page*6+6).map(d=><div key={d.token} className="pr-row pr-record"><div><b>{itemName(d.material.name)}</b> · {code(d.material.code)}<div>{outcome(d)}</div>
     <small>{d.by} · {new Date(d.at).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})} · {code(d.source.account)} {d.source.supplier}</small></div>
     <button onClick={()=>setUndo(d)}>بازگردانی</button></div>)}
     {records.length>6&&<div className="pr-actions"><button disabled={!page} onClick={()=>setPage(page-1)}>قبلی</button>{fa(page+1)} از {fa(Math.ceil(records.length/6))}<button disabled={page*6+6>=records.length} onClick={()=>setPage(page+1)}>بعدی</button></div>}</section>
    :<>
     <div className="pr-tabs">{titles.map((t,i)=><button key={i} aria-pressed={group===i} onClick={()=>change(i)}>{t}<b>{fa(queues[i].length)}</b></button>)}</div>
     <div className="pr-grid"><aside><label><Search size={16}/> جست‌وجو در این فهرست<input value={q} placeholder="نام یا کد" onChange={ev=>{setQ(ev.target.value);select(0)}}/></label>
     <div className="pr-items">{rows.slice(pageStart,pageStart+5).map((r,i)=><button key={r.key} aria-current={r===p} onClick={()=>select(pageStart+i)}>{itemName(r.material.name)}<small>{r.supplier?.supplier||r.material.code}</small></button>)}</div>
     {rows.length>5&&<div className="pr-row pr-pages"><button disabled={!pageStart} onClick={()=>select(pageStart-5)}>قبلی</button>{fa(1+pageStart/5)} از {fa(Math.ceil(rows.length/5))}<button disabled={pageStart+5>=rows.length} onClick={()=>select(pageStart+5)}>بعدی</button></div>}</aside>
     <section>{!p?<p>{q?'موردی پیدا نشد.':'موردی برای بررسی در این فهرست نمانده است.'}</p>:<>
      <div className="pr-row"><strong>{group===3?'سابقهٔ خرید':group===1?'کد یکسان، شرح متفاوت':p.choices.length>1?'چند احتمال':m.account?'کد متفاوت':'کد ثبت نشده'}</strong>
      <div className="pr-actions"><button aria-label="مورد قبل" disabled={!active} onClick={()=>select(active-1)}><ChevronRight size={16}/></button>{fa(active+1)} از {fa(rows.length)}<button aria-label="مورد بعد" disabled={active+1===rows.length} onClick={()=>select(active+1)}><ChevronLeft size={16}/></button></div></div>
      <h3>{itemName(m.name)}</h3>
      {p.choices.length>1&&<select aria-label="انتخاب کد پیشنهادی" value={choice} onChange={ev=>setChoice(ev.target.value)}><option value="">انتخاب کد خرید</option>{p.choices.map(c=><option key={c} value={c}>{c} · {desk.book.goods.get(c)?.title}</option>)}</select>}
      {group===2&&<><input aria-label="جست‌وجوی کد خرید" value={lookup} placeholder="جست‌وجوی نام یا کد در فایل خرید" onChange={ev=>{setLookup(ev.target.value);setChoice('')}}/>
      {found.map(a=><button key={a.account} onClick={()=>{setChoice(a.account);setLookup('')}}>{itemName(a.title)} · {a.account}</button>)}{lookup&&!found.length&&<p>خریدی پیدا نشد.</p>}</>}
      {e?<><div>{e.vendor?'فروشنده · '+e.supplier+' · تفصیلی '+e.vendor+' · آخرین خرید مثبت '+e.date:<>شرح خرید در اکسل · {itemName(e.title)}</>} {m.unit&&' · واحد هم‌نفس '+m.unit}</div>
      <small>{e.refs}</small>
      {conflict?<div className="pr-warn">کد {code(k)} قبلاً به «{itemName(conflict.name)}» با کد {code(conflict.code)} وصل شده است. اتصال دوم مجاز نیست.</div>:
       <>{(group===1||group===2||group===0&&m.account||e.negative)&&<div className="pr-warn">{group===1?'مدل و مشخصات دو شرح را بررسی کنید. نام و کد عوض نمی‌شوند.':group===2?'کد دستی است. مشخصات و واحد را بررسی کنید.':e.negative?'این خرید ردیف منفی هم دارد. فقط سابقهٔ خرید مثبت بررسی می‌شود.':'پیش از جایگزینی کد، تفاوت مدل، ابعاد و ساخت داخل با خرید را بررسی کنید.'}</div>}
        <div className="pr-row pr-summary"><b>پیش‌نمایش نتیجه</b><span>{group===3?'فقط سابقهٔ خرید، بدون ایجاد فروشنده یا ورود کالا':group===1?'فقط تأیید تطبیق دو شرح':'فقط کد حسابداری تغییر می‌کند'}</span></div>
        <Comparison m={m} e={e}/></>}
       </>:<p>برای پیش‌نمایش نتیجه یک کد خرید انتخاب کنید.</p>}
      {(!e||conflict)&&<p>کد هم‌نفس {code(m.code)} · حسابداری {m.account||'ثبت نشده'}</p>}
      <div className="pr-actions"><button className="pr-approve" disabled={!e||!!conflict} onClick={ev=>{if(ev.detail<2)void decide('approve')}}><Check size={17}/>{label(p)}</button>
       <button className="pr-reject" disabled={!e} onClick={ev=>{if(ev.detail<2)void decide('reject')}}>رد پیشنهاد</button>
       <button disabled={rows.length<2} onClick={()=>select((active+1)%rows.length)}>بعداً بررسی می‌کنم</button></div>
     </>}</section></div></>}
    </fieldset>}</>}
  </DialogContent>
 </Dialog></>;
}
