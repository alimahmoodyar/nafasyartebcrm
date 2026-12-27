'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FilePlus,Printer,Search,UserPlus,Trash2,Check} from 'lucide-react';
import {orderBuyerChoice,searchBuyers,buyerSearchText} from '@/lib/buyer-search';
import {defaultOfferDays,maxOfferDays} from '@/lib/price-offer-validity';
import {partnerKinds} from '@/lib/sales-network-contract';
import {ProvinceCityFields} from './province-city-fields';
import './price-offers.css';

const ep='/api/sales/offers';
const money=(s:string)=>BigInt(s).toLocaleString('fa-IR');
const date=(s:string)=>new Date(s+'T12:00Z').toLocaleDateString('fa-IR');
const empty=()=>({name:'',kind:'end_customer',partyType:'person',partyNumber:'',mobile:'',province:'',city:''});
const kinds=Object.entries(partnerKinds).filter(([id])=>id!=='referrer');
const filters={all:'همه',pending:'بررسی مدیر',issued:'منتظر پاسخ مشتری',history:'سوابق'};
const disclaimer='این پیش‌فاکتور صرفاً جهت اعلام قیمت صادر شده و تا زمان تأیید نهایی سفارش و شرایط مالی از سوی شرکت، تعهدی بابت تأمین یا تحویل کالا ایجاد نمی‌کند.';
type Row={productId:string;quantity:number};
type Proposal={agentId:string;kind:string;name:string;city?:string;phone?:string;day:string;until:string;amount:string;discount:string;terms:{cashBps:number;days:number}|null;productionTerms:string;approval:boolean;hash:string;lines:(Row&{name:string;model:string;unitNet:string;net:string;unitPrice:string;discountBps:number})[]};
type RecordRow={id:string;revision:number;buyerType:string;data:Proposal&{creator:string;code:string;seller:string;state:'pending'|'issued'|'converted'|'rejected'}};
function Summary({d}:{d:Proposal}){
 return <div className="po-summary">
  <div className="po-heading"><strong>{d.name} · {partnerKinds[d.kind]}</strong><span>از {date(d.day)} تا پایان {date(d.until)}</span></div>
  <div>{[d.city,d.phone].filter(Boolean).join(' · ')}</div>
  <div className="po-lines">{d.lines.map(l=><div key={l.productId}>
   <strong>{l.name}{l.model&&l.model!==l.name?' · '+l.model:''}</strong>
   <span>{l.quantity.toLocaleString('fa-IR')} عدد × {money(l.unitNet)} ریال</span>
   {l.discountBps>0&&<small>پایه {money(l.unitPrice)} · تخفیف {(l.discountBps/100).toLocaleString('fa-IR')}٪</small>}
   <b>{money(l.net)} ریال</b>
  </div>)}</div>
  <div className="po-total"><span>جمع قابل پرداخت</span><strong>{money(d.amount)} ریال</strong></div>
  {d.terms&&<div>نقدی {(d.terms.cashBps/100).toLocaleString('fa-IR')}٪ {d.terms.cashBps<10000?' · تسویه مانده طی '+d.terms.days.toLocaleString('fa-IR')+' روز':''}</div>}
  {d.productionTerms&&<div>برنامه پرداخت تولید · {d.productionTerms}</div>}
 </div>
}
function PrintCopy({row}:{row:RecordRow}){
 const d=row.data;
 const gross=BigInt(d.amount)+BigInt(d.discount);
 return createPortal(<article className="po-print" dir="rtl" lang="fa">
  <header>
   <img src="/brand/nafasyar-logo.png" width={1739} height={901} alt="نفس‌یار"/>
   <h1>پیش‌فاکتور پیشنهادی</h1>
   <dl>
    <dt>شماره پیشنهاد</dt><dd><bdi dir="ltr">{d.code}</bdi></dd>
    <dt>تاریخ صدور</dt><dd>{date(d.day)}</dd>
    <dt>اعتبار تا پایان</dt><dd>{date(d.until)}</dd>
   </dl>
  </header>
  <div className="po-parties">
   <div><span>فروشنده</span><strong>نفس‌یار طب</strong><span>کارشناس فروش</span><bdi>{d.seller}</bdi></div>
   <div><span>خریدار</span><strong>{d.name}</strong><span>نوع خریدار</span><bdi>{partnerKinds[d.kind]}</bdi></div>
   {(d.city||d.phone)&&<div><span>شهر خریدار</span><bdi>{d.city||'—'}</bdi><span>شماره تماس</span><bdi dir="ltr">{d.phone||'—'}</bdi></div>}
  </div>
  <div className="po-caption"><strong>مشخصات کالا</strong><span>همه مبالغ به ریال است</span></div>
  <table aria-label="اقلام پیشنهادی">
   <colgroup>{[6,28,8,14,14,14,16].map((w,i)=><col key={i} style={{width:w+'%'}}/>)}</colgroup>
   <thead><tr>{['ردیف','شرح کالا و مدل','تعداد','بهای واحد','مبلغ ناخالص','تخفیف','مبلغ خالص'].map(t=><th key={t} scope="col">{t}</th>)}</tr></thead>
   <tbody>{d.lines.map((l,i)=>{
    const total=BigInt(l.unitPrice)*BigInt(l.quantity);
    return <tr key={l.productId}>
     <td>{(i+1).toLocaleString('fa-IR')}</td>
     <td><strong>{l.name}</strong>{l.model&&l.model!==l.name&&<small><bdi>{l.model}</bdi></small>}</td>
     <td>{l.quantity.toLocaleString('fa-IR')}</td>
     <td>{money(l.unitPrice)}</td><td>{total.toLocaleString('fa-IR')}</td>
     <td>{(total-BigInt(l.net)).toLocaleString('fa-IR')}{l.discountBps>0&&<small>{(l.discountBps/100).toLocaleString('fa-IR')}٪</small>}</td>
     <td><strong>{money(l.net)}</strong></td>
    </tr>
   })}</tbody>
  </table>
  <div className="po-end">
   <div className="po-settlement">
    <div><strong>شرایط پیشنهاد</strong>
     <p>اعتبار قیمت تا پایان {date(d.until)}</p>
     {d.terms&&<p>پرداخت نقدی {(d.terms.cashBps/100).toLocaleString('fa-IR')}٪{d.terms.cashBps<10000?'، تسویه مانده طی '+d.terms.days.toLocaleString('fa-IR')+' روز':''}</p>}
     {d.productionTerms&&<p>{d.productionTerms}</p>}
    </div>
    <div className="po-sums">
     <div>جمع ناخالص<bdi>{gross.toLocaleString('fa-IR')}</bdi></div>
     <div>جمع تخفیف<bdi>{money(d.discount)}</bdi></div>
     <div>مبلغ کل پیشنهادی<bdi>{money(d.amount)}</bdi></div>
    </div>
   </div>
   <p className="po-disclaimer">{disclaimer}</p>
  </div>
 </article>,document.body)
}
type Props={data:any;initial:string;reload:()=>Promise<void>;send:(path:string,body:any)=>Promise<any>;navigate:(s:string,target:string)=>void;order:(r:RecordRow)=>void;refresh:number};
export function PriceOffers({data,initial,reload,send,navigate,order,refresh}:Props){
 const [buyer,choose]=useState(initial),[query,search]=useState(''),[adding,add]=useState(false),[person,edit]=useState(empty);
 const [items,setItems]=useState<Row[]>([{productId:'',quantity:1}]),[days,term]=useState(defaultOfferDays);
 const [preview,show]=useState<Proposal|null>(null),[busy,wait]=useState(false),[error,warn]=useState(''),[notice,tell]=useState('');
 const [tab,go]=useState<'new'|keyof typeof filters>('new'),[page,setPage]=useState(1),[tick,retry]=useState(0);
 const [result,list]=useState<{day:string;offers:RecordRow[];more:boolean}|null>(null),[paper,print]=useState<RecordRow|null>(null);
 const operation=useRef(''),register=useRef('');
 const buyers=[...data.agents.filter((a:any)=>a.canOperate!==false&&a.data.active&&a.data.kind!=='referrer'),...(data.applications||[]).filter((a:any)=>a.data.kind!=='referrer')];
 const selected=buyers.find(a=>a.id===buyer),manager=data.roles.manager;
 const options=buyers.map(a=>{const c=orderBuyerChoice(a);return {...c,detail:[c.detail,a.data.phone,partnerKinds[a.data.kind||'representative']].filter(Boolean).join(' · ')}});
 const number=buyerSearchText(query).replace(/[ -]/g,'');
 const [matched,found]=useState<{key:string;ids:string[];error?:boolean}>({key:'',ids:[]});
 const exact=/^[0-9]{10,11}$/.test(number);
 useEffect(()=>{
  if(!exact)return;
  const controller=new AbortController();
  const t=setTimeout(async()=>{
   try{
    const r=await fetch(ep,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'match',number}),signal:controller.signal});
    if(!r.ok)throw Error();
    const d=await r.json() as {ids:string[]};
    if(!controller.signal.aborted)found({key:number,ids:d.ids});
   }catch{if(!controller.signal.aborted)found({key:number,ids:[],error:true})}
  },200);
  return ()=>{clearTimeout(t);controller.abort()}
 },[exact,number]);
 const matches=exact?options.filter(c=>matched.key===number&&matched.ids.includes(c.id)):searchBuyers(options,query);
 const products=data.products.filter((p:any)=>p.status==='فعال'&&(selected?.data.kind!=='end_customer'||p.productionMode==='routine'));
 function reset(){show(null);warn('');tell('');operation.current=''}
 function pick(id:string){choose(id);search('');add(false);reset()}
 function move(t:typeof tab){go(t);setPage(1);list(null);retry(n=>n+1);warn('');tell('')}
 async function run(fn:()=>Promise<void>){
  if(busy)return;
  wait(true);warn('');tell('');
  try{await fn()}catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{
  if(tab==='new')return;
  const controller=new AbortController();list(null);
  fetch(ep+'?filter='+tab+'&page='+page,{cache:'no-store',signal:controller.signal}).then(async r=>{
   const d=await r.json() as {day:string;offers:RecordRow[];more:boolean;error?:string};if(!r.ok)throw Error(d.error||'فهرست دریافت نشد.');
   if(!controller.signal.aborted)list(d);
  }).catch(e=>{if(!controller.signal.aborted)warn(e.message)});
  return ()=>controller.abort()
 },[tab,page,tick,refresh]);
 useEffect(()=>{
  if(!paper)return;
  const done=()=>print(null);
  window.addEventListener('afterprint',done);
  let cancelled=false;
  async function prepare(){
   try{
    await Promise.all([document.fonts.ready,document.querySelector<HTMLImageElement>('.po-print img')?.decode()]);
    if(!cancelled)window.print();
   }catch{
    if(!cancelled)warn('آماده‌سازی لوگو یا چاپ پیشنهاد انجام نشد. دوباره تلاش کنید.');
   }finally{if(!cancelled)done()}
  }
  void prepare();
  return ()=>{cancelled=true;window.removeEventListener('afterprint',done)}
 },[paper]);
 function info(p:Partial<typeof person>){edit({...person,...p});register.current='';warn('')}
 function create(){return run(async()=>{
  const mobile=buyerSearchText(person.mobile).replace(/[ -]/g,'');
  if(!person.name.trim()||!person.city||!/^09[0-9]{9}$/.test(mobile))throw Error('نام، شهر و شماره همراه ۱۱ رقمی را کامل کنید.');
  if(options.some(c=>buyerSearchText(c.name)===buyerSearchText(person.name)))throw Error('این نام در فهرست هست. ابتدا پرونده موجود را بررسی کنید.');
  const id=register.current||=crypto.randomUUID();
  await send('/api/sales',{...person,mobile,partyNumber:buyerSearchText(person.partyNumber),mode:'rep_application_create',id,agentId:'',confirmed:true,submitForReview:false,deferAssignment:false});
  await reload();pick(id);edit(empty());register.current='';tell('پیش‌نویس خریدار ثبت شد. قبل از سفارش پرونده را تکمیل کنید.');
 })}
 function patch(i:number,v:Partial<Row>){setItems(items.map((l,n)=>i===n?{...l,...v}:l));reset()}
 function issue(){return run(async()=>{
  if(!preview)return;
  const r=await send(ep,{mode:'issue',confirmed:true,id:operation.current||=crypto.randomUUID(),agentId:buyer,items,days,hash:preview.hash});
  reset();setItems([{productId:'',quantity:1}]);term(defaultOfferDays);pick('');move('all');
  tell(r.repeated?'این پیشنهاد قبلاً ثبت شده است.':r.state==='pending'?'پیشنهاد برای بررسی مدیر فروش ثبت شد.':'پیشنهاد صادر شد. فایل را از «چاپ / PDF» دریافت کنید.');
 })}
 function review(row:RecordRow,ok:boolean){return run(async()=>{
  await send(ep,{mode:ok?'approve':'reject',id:crypto.randomUUID(),offerId:row.id,revision:row.revision,confirmed:true});
  move('all');tell(ok?'پیشنهاد تأیید و صادر شد.':'پیشنهاد رد شد.');
 })}
 return <section className="po" dir="rtl" aria-label="پیشنهاد قیمت">
  <div className="po-heading"><div><h2>پیشنهاد قیمت</h2><p>قیمت روز طبق طبقهٔ خریدار · بدون رزرو کالا، مصرف تعهد قبلی یا تغییر اعتبار</p></div>
   <button className="btn" type="button" disabled={busy} onClick={()=>move(tab==='new'?'all':'new')}>{tab==='new'?'فهرست پیشنهادها':'پیشنهاد جدید'}</button>
  </div>
  {notice&&<p role="status" className="po-note">{notice}</p>}
  {error&&<p role="alert" className="notice error">{error}</p>}
  {tab==='new'?<fieldset disabled={busy}>
   <section><div className="po-heading"><h3>۱ · انتخاب خریدار</h3>
    {data.roles.createConsumer&&!adding&&<button type="button" className="btn" onClick={()=>{pick('');add(true);edit({...empty(),name:exact?'':query.trim(),mobile:exact&&number.startsWith('09')?number:''});register.current=''}}><UserPlus size={17}/>تعریف مشتری جدید</button>}</div>
    {adding?<form onSubmit={e=>{e.preventDefault();void create()}}>
     <div className="po-grid">
      <label className="field">نام خریدار یا مجموعه<input required maxLength={200} value={person.name} onChange={e=>info({name:e.target.value})}/></label>
      <label className="field">نوع شخص<select value={person.partyType} onChange={e=>info({partyType:e.target.value,partyNumber:''})}><option value="person">حقیقی</option><option value="company">حقوقی</option></select></label>
      <label className="field">{person.partyType==='person'?'کد ملی':'شناسه ملی'} (اختیاری)<input inputMode="numeric" value={person.partyNumber} onChange={e=>info({partyNumber:e.target.value})}/></label>
      <label className="field">شماره همراه<input inputMode="tel" required value={person.mobile} onChange={e=>info({mobile:e.target.value})}/></label>
      <ProvinceCityFields required province={person.province} city={person.city} onChange={(province,city)=>info({province,city})}/>
      <label className="field">طبقهٔ مشتری<select value={person.kind} onChange={e=>info({kind:e.target.value})}>{kinds.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
     </div>
     <p>مشتری به‌صورت پیش‌نویس در «خریداران و نمایندگان» ثبت می‌شود. {person.kind!=='end_customer'?'صدور پیشنهاد با این طبقه به تأیید مدیر فروش نیاز دارد.':''}</p>
     <div className="tools"><button type="submit" className="btn primary">ثبت و انتخاب مشتری</button><button type="button" className="btn" onClick={()=>pick('')}>انصراف</button></div>
    </form>:selected?<div className="po-choice">
     <div><strong>{selected.data.name}</strong> · {partnerKinds[selected.data.kind||'representative']} {selected.type==='sales_rep_application'?' · مشتری بالقوه':''}</div>
     <button className="btn" type="button" onClick={()=>pick('')}>تغییر خریدار</button>
    </div>:<>
     <label className="field"><span><Search size={16}/> جست‌وجوی خریدار</span><input type="search" value={query} placeholder="نام، نام تجاری، شماره تماس کامل یا شناسه ملی" onChange={e=>search(e.target.value)}/></label>
     <div className="po-search">{matches.slice(0,12).map(c=><button type="button" key={c.id} onClick={()=>pick(c.id)}><b>{c.name}</b><small>{c.detail}</small></button>)}</div>
     {matches.length>12&&<small>۱۲ نتیجه اول از {matches.length.toLocaleString('fa-IR')} مورد · جست‌وجو را دقیق‌تر کنید.</small>}
     {exact&&matched.key!==number?<p>در حال جست‌وجو…</p>:exact&&matched.error?<p role="alert">جست‌وجو انجام نشد. دوباره تلاش کنید.</p>:!matches.length&&<p>در پرونده‌های قابل دسترسی شما موردی پیدا نشد.</p>}
    </>}
   </section>
   {!!selected&&!adding&&<section>
    <div className="po-heading"><h3>۲ · کالا و تعداد</h3>
     <label className="po-validity">اعتبار قیمت
      <select value={days} aria-label="اعتبار قیمت" onChange={e=>{term(Number(e.target.value));reset()}}>
       {Array.from({length:maxOfferDays},(_,i)=><option key={i+1} value={i+1}>{(i+1).toLocaleString('fa-IR')} روز</option>)}
      </select>
     </label></div>
    {items.map((l,i)=><div key={i} className="po-row"><label className="field">محصول {i+1}<select value={l.productId} onChange={e=>patch(i,{productId:e.target.value})}><option value="">انتخاب محصول</option>
     {products.map((p:any)=><option key={p.id} disabled={items.some(x=>x!==l&&x.productId===p.id)} value={p.id}>{p.name} {p.model!==p.name?p.model:''}</option>)}</select></label>
     <label className="field">تعداد<input type="number" value={l.quantity||''} min={1} max={10000} onChange={e=>patch(i,{quantity:Number(e.target.value)})}/></label>
     <button type="button" className="btn" aria-label="حذف ردیف" disabled={items.length===1} onClick={()=>{setItems(items.filter((_,k)=>k!==i));reset()}}><Trash2 size={16}/></button>
    </div>)}
    <div className="tools"><button className="btn" type="button" disabled={items.length>=30} onClick={()=>{setItems([...items,{productId:'',quantity:1}]);reset()}}>افزودن کالا</button>
     <button type="button" className="btn primary" disabled={!days||items.some(l=>!l.quantity||!products.some((p:any)=>p.id===l.productId))} onClick={()=>run(async()=>{show(null);show(await send(ep,{mode:'preview',agentId:buyer,items,days}));operation.current=''})}>محاسبه قیمت</button></div>
   </section>}
   {preview&&<section><h3>۳ · بررسی پیشنهاد</h3><Summary d={preview}/><p>{disclaimer}</p>
    <button type="button" className="btn primary" onClick={issue}><FilePlus size={17}/>{preview.approval?'ارسال برای تأیید مدیر فروش':'صدور پیشنهاد قیمت'}</button>
   </section>}
  </fieldset>:<>
   <div className="tools">{Object.entries(filters).map(([k,t])=><button type="button" className={'btn '+(tab===k?'primary':'')} disabled={busy} key={k} onClick={()=>move(k as keyof typeof filters)}>{t}</button>)}</div>
   {!result?!error&&<p>در حال دریافت…</p>:!result.offers.length?<p>پیشنهادی در این بخش نیست.</p>:result.offers.map(row=>{
    const d=row.data,expired=d.until<result.day,open=d.state==='issued'&&!expired;
    const label=d.state==='converted'?'تبدیل شده به سفارش':d.state==='rejected'?'رد شده':expired?'منقضی':d.state==='pending'?'منتظر مدیر فروش':'منتظر پاسخ مشتری';
    return <article key={row.id}><div className="po-heading"><bdi>{d.code}</bdi><span>{d.seller}</span><b>{label}</b></div>
     <Summary d={d}/>
     <div className="tools">
      {open&&<button type="button" className="btn" onClick={()=>print(row)}><Printer size={16}/>چاپ / PDF</button>}
      {open&&(row.buyerType!=='sales_agent'?<button className="btn" type="button" onClick={()=>navigate('sales','sales-view:profiles:'+d.agentId)}>تکمیل پرونده خریدار</button>:
        d.kind==='end_customer'&&data.officeConfigured?<button className="btn" type="button" onClick={()=>navigate('sales','sales-view:consumer_order')}>فروش مستقیم دفتر</button>:
        <button className="btn primary" type="button" onClick={()=>order(row)}>تبدیل به سفارش</button>)}
      {manager&&!expired&&d.state==='pending'&&d.creator!==data.me&&<>
       <button className="btn primary" type="button" disabled={busy} onClick={()=>review(row,true)}><Check size={16}/>تأیید و صدور پیشنهاد</button>
       <button className="btn" type="button" disabled={busy} onClick={()=>review(row,false)}>رد پیشنهاد</button>
      </>}
     </div>
    </article>
   })}
   <div className="tools"><button type="button" className="btn" disabled={page===1||busy} onClick={()=>setPage(page-1)}>قبلی</button>صفحه {page.toLocaleString('fa-IR')}<button type="button" className="btn" disabled={!result?.more||busy} onClick={()=>setPage(page+1)}>بعدی</button></div>
  </>}
  {paper&&<PrintCopy row={paper}/>}
 </section>
}
