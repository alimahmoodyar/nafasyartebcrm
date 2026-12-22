'use client';
import {useEffect,useRef,useState} from 'react';
import {ReceiptText,Wallet,BarChart3,RefreshCw} from 'lucide-react';
import {categories, type Category, type CostSource} from '@/lib/fleet-cost-contract';
import {formatDate,formatDateTime,latinDigits,parseCalendarDay,solarDateText} from '@/lib/persian-date';
import './fleet-costs.css';

type View='mine'|'office'|'finance';
const phases:Record<string,string>={office:'بررسی مسئول دفتر',finance:'بررسی مدیر مالی',approved:'تأیید مالی',rejected:'رد شده'};
const payout:Record<string,string>={ceo_review:'منتظر مجوز مدیرعامل',approved:'منتظر پرداخت',partial:'پرداخت بخشی از طلب',paid:'تسویه شد',rejected:'پرداخت رد شد',cancelled:'پرداخت لغو شد'};
const num=(n:number)=>n.toLocaleString('fa-IR',{maximumFractionDigits:2});
const cash=(n:number)=>num(n)+' تومان';
const endpoint='/api/fleet/costs';
async function call(q:string,b?:unknown,signal?:AbortSignal){
 const r=await fetch(endpoint+q,{method:b?'POST':'GET',cache:'no-store',signal,...(b?{headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:{})});
 const d:any=await r.json();
 if(!r.ok)throw Error(d.error||'عملیات انجام نشد.');
 return d;
}
function useLoad(query:string,refresh:number){
 const [data,set]=useState<any>(),[error,fail]=useState('');
 useEffect(()=>{
   set(undefined);fail('');
   if(!query)return;
   const c=new AbortController();
   call(query,undefined,c.signal).then(r=>{if(!c.signal.aborted)set({query,result:r});}).catch(e=>{if(!c.signal.aborted)fail(e.message);});
   return ()=>c.abort();
 },[query,refresh]);
 return {data:data?.query===query?data.result:undefined,error};
}
function useSubmit(){
 const retry=useRef({key:'',id:''}),lock=useRef(false);
 const [busy,wait]=useState(false),[error,fail]=useState('');
 async function submit(build:()=>Promise<any>,after:()=>void){
   if(lock.current)return;
   lock.current=true;wait(true);fail('');
   try{
     const body=await build(),key=JSON.stringify(body);
     if(key!==retry.current.key)retry.current={key,id:crypto.randomUUID()};
     await call('',{...body,confirmed:true,id:retry.current.id});
     after();
   }catch(e){fail((e as Error).message);}
   finally{lock.current=false;wait(false);}
 }
 return {busy,error,submit};
}
export function CostEntry({car,source,manager,today,picture,close}:{car:any;source?:CostSource;manager:boolean;today:string;picture:(f:File)=>Promise<string>;close:(saved:boolean)=>void}){
 const ref=useRef<HTMLFormElement>(null);
 useEffect(()=>{ref.current?.scrollIntoView({block:'start'});},[]);
 const [total,amount]=useState(source?.amount?String(source.amount):''),[portion,split]=useState(''),[pay,choose]=useState('personal'),[category,kind]=useState(source?.category||'fuel'),[fund,pick]=useState('');
 const {data,error}=useLoad('?view=mine',0);
 const share=pay==='personal'?0:pay==='advance'?Number(total):Number(portion);
 const personal=Number(total)-share;
 const selected=data?.advances.find((a:any)=>a.id===fund);
 const action=useSubmit();
 return <form className="fc-box fc-entry" aria-label="ثبت هزینه خودرو" ref={ref} onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    void action.submit(async()=>{
      const raw=latinDigits(String(f.get('day'))).trim().replace(/^(\d{4})(\d\d)(\d\d)$/,'$1/$2/$3');
      const day=/^1[345]\d\d[/-]/.test(raw)&&parseCalendarDay(raw);
      if(!day||day>today)throw Error('تاریخ شمسی معتبر تا امروز لازم است.');
      if(pay==='mixed'&&!(share>0&&personal>0))throw Error('سهم هر دو روش باید مثبت باشد.');
      if(share>0&&(!selected||share>selected.available))throw Error('تنخواه یا مبلغ سهم آن را بررسی کنید.');
      const photo=f.get('photo') as File;
      return {view:manager?'office':'mine',action:'submit',vehicle:car.id,revision:car.revision,category,day,
        reference:f.get('reference'),amount:Number(total),advance:share,advanceId:share?fund:undefined,source:source?.id,
        km:Number(f.get('km')),litres:category==='fuel'?Number(f.get('litres')):undefined,note:f.get('note'),
        photo:photo?.size?await picture(photo):undefined};
    },()=>close(true));
 }}>
 <h3><ReceiptText size={20}/>ثبت هزینه خودرو · {car.name} · {car.plate}</h3>
 <p>{manager?'هزینه‌ای را که خودتان پرداخت کرده‌اید برای بررسی مستقل مالی بفرستید.':'هزینه برای بررسی مسئول دفتر فرستاده می‌شود.'}</p>
 <fieldset disabled={action.busy} className="fc-fields">
 <label>نوع هزینه{source?<strong>{categories[source.category]}</strong>:<select name="category" value={category} onChange={e=>kind(e.target.value as Category)}>
  {(['fuel','toll','parking','wash','travel','other'] as Category[]).map(k=><option key={k} value={k}>{categories[k]}</option>)}
 </select>}</label>
 <label>تاریخ هزینه (شمسی)<input name="day" dir="ltr" inputMode="numeric" defaultValue={solarDateText(source?.day||today)} required/></label>
 <label>کیلومتر خودرو<input type="number" min="0" name="km" defaultValue={source?.km??car.km} required/></label>
 {category==='fuel'&&<label>سوخت (لیتر)<input type="number" min="0.01" step="0.01" name="litres" required/></label>}
 <label>شماره رسید<input name="reference" defaultValue={source?.ref} required maxLength={120}/></label>
 <label>کل هزینه (تومان)<input name="amount" type="number" min="1" value={total} onChange={e=>amount(e.target.value)} readOnly={source?.amount!=null} required/></label>
 <label>روش پرداخت<select name="pay" value={pay} onChange={e=>choose(e.target.value)}>
   <option value="personal">از جیب خودم</option><option value="advance">تنخواه شرکت</option><option value="mixed">ترکیبی</option></select></label>
 {pay!=='personal'&&<label>تنخواه من<select required name="fund" value={fund} onChange={e=>pick(e.target.value)}><option value="">انتخاب تنخواه</option>
 {data?.advances.map((a:any)=><option value={a.id} key={a.id}>{a.title} · آزاد {cash(a.available)}</option>)}</select></label>}
 {pay==='mixed'&&<label>سهم تنخواه (تومان)<input name="portion" type="number" min="1" max={Number(total)-1} value={portion} onChange={e=>split(e.target.value)} required/></label>}
 <label>{source?.photo?'تصویر مدرک موجود است · جایگزین اختیاری':'تصویر رسید'}<input type="file" accept="image/*" name="photo" required={!source?.photo}/></label>
 <label>شرح هزینه<input name="note" maxLength={600} defaultValue={source?.description}/></label>
 </fieldset>
 {pay!=='personal'&&error&&<p role="alert">{error}</p>}
 {pay!=='personal'&&!data?.advances.length&&data&&<p role="alert">تنخواه ریالی با ماندهٔ آزاد به نام شما ثبت نشده است.</p>}
 {share>(selected?.available??Infinity)&&<p role="alert">سهم تنخواه از ماندهٔ آزاد بیشتر است.</p>}
 <div className="fc-split"><b>از تنخواه {cash(share)}</b><b>طلب شما پس از تأیید {cash(Math.max(0,personal))}</b></div>
 {action.error&&<p role="alert">{action.error}</p>}
 <div className="fc-buttons"><button className="btn primary" disabled={action.busy}>تأیید و ارسال هزینه</button>
 <button type="button" className="btn" disabled={action.busy} onClick={()=>close(false)}>انصراف</button></div>
 </form>;
}
function CostRow({row:r,view,done}:{row:any;view:View;done:()=>void}){
 const [photo,show]=useState(''),[error,fail]=useState(''),[mode,set]=useState('');
 const action=useSubmit();
 async function preview(){
   if(photo){show('');return;}
   try{fail('');show((await call('?view='+view+'&receipt='+encodeURIComponent(r.id))).image);}
   catch(e){fail((e as Error).message);}
 }
 return <article className="fc-row">
 <div className="fc-head"><strong>{categories[r.category as Category]} · {r.car} · {r.plate}</strong><b>{cash(r.amount)}</b></div>
 <span>{formatDate(r.day)} · {r.name} · رسید {r.reference} · {num(r.km)} کیلومتر {r.litres?' · '+num(r.litres)+' لیتر':''}</span>
 <div>{r.note} {r.mission&&' · مأموریت '+r.mission}</div>
 <div className="fc-split"><span>تنخواه {cash(r.advance)}</span><span>شخصی {cash(r.personal)}</span></div>
 <div><strong>{phases[r.state]}</strong> {r.paymentState&&' · '+payout[r.paymentState]+' · مانده طلب '+cash(Math.max(0,r.personal-r.paid))}</div>
 {r.office&&<small>دفتر · {r.office.name} · {formatDateTime(r.office.at)} {r.office.reason}</small>}
 {r.finance&&<small>مالی · {r.finance.name} · {formatDateTime(r.finance.at)} {r.finance.reason}</small>}
 <div className="fc-buttons"><button type="button" className="btn" onClick={()=>void preview()}>{photo?'بستن رسید':'مشاهده رسید'}</button>
 {r.canReview&&<><button type="button" className="btn primary" onClick={()=>set('approve')}>{view==='office'?'ارسال به مالی':'بررسی و تأیید مالی'}</button>
 <button type="button" className="btn" onClick={()=>set('reject')}>رد هزینه</button></>}
 </div>
 {photo&&<img src={photo} alt="رسید هزینه خودرو"/>}{error&&<p role="alert">{error}</p>}
 {mode&&<form key={mode} onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   void action.submit(async()=>({action:mode,view,cost:r.id,revision:r.revision,reason:f.get('reason')||undefined,destination:f.get('destination')||undefined}),done);
 }}>
 {mode==='reject'?<label>علت رد<input name="reason" maxLength={500} required/></label>:view==='finance'?<>
   {r.personal>0&&<label>مقصد تأییدشده برای بازپرداخت به {r.name}<input name="destination" maxLength={200} required/></label>}
   <p>{r.advance>0&&'تسویه از تنخواه '+cash(r.advance)+' · '}{r.personal>0&&'ارسال '+cash(r.personal)+' برای مجوز پرداخت مدیرعامل'}</p></>:<p>مدرک و مبلغ برای بررسی مدیر مالی فرستاده می‌شود.</p>}
 {action.error&&<p role="alert">{action.error}</p>}
 <div className="fc-buttons"><button className="btn primary" disabled={action.busy}>{mode==='reject'?'ثبت رد هزینه':'تأیید نهایی این مرحله'}</button>
 <button type="button" className="btn" disabled={action.busy} onClick={()=>set('')}>انصراف</button></div>
 </form>}
 </article>;
}

function CostReport({data}:{data:any}){
 return <><small>از {formatDate(data.start)} تا {formatDate(data.today)} · هزینه‌های تأییدشده</small>
 {data.vehicles.map((v:any)=>{
   const sum=(key:string)=>v.items.reduce((n:number,i:any)=>n+Number(i[key]||0),0);
   return <article className="fc-row" key={v.id}>
    <div className="fc-head"><b>{v.name} · {v.plate}</b><b>{cash(sum('amount'))}</b></div>
    {v.items.map((x:any)=><div key={x.category}>{categories[x.category as Category]} · {cash(x.amount)}</div>)}
    <div>مانده بازپرداخت · {cash(sum('due'))}</div>
    {v.km>0?<div>مسافت ثبت‌شده {num(v.km)} کیلومتر · هر کیلومتر {cash(sum('amount')/v.km)}
      {sum('litres')>0&&' · '+num(sum('litres')*100/v.km)+' لیتر خرید سوخت در صد کیلومتر'}</div>:<small>برای محاسبهٔ نرخ به دو قرائت متفاوت کیلومتر در دوره نیاز است.</small>}
   </article>;
 })}
 <small>مسافت بر اساس کمترین و بیشترین قرائت دوره است. سوخت بر اساس خرید ثبت‌شده برآورد می‌شود.</small></>;
}
export function FleetCosts({view,vehicle,onSaved}:{view:View;vehicle?:string;onSaved?:()=>void}){
 const [page,go]=useState(0),[filter,set]=useState('all'),[period,range]=useState(''),[refresh,reload]=useState(0),[notice,message]=useState('');
 const {data,error}=useLoad('?view='+view+'&page='+page+(period?'&report=1&period='+period:'&state='+filter+(vehicle?'&vehicle='+vehicle:'')),refresh);
 function done(){message('نتیجهٔ بررسی ثبت شد.');go(0);reload(n=>n+1);onSaved?.();}
 return <section className="fc-box" dir="rtl" aria-label="هزینه‌های خودرو">
  <div className="fc-head"><h3><Wallet size={19}/>{view==='mine'?'هزینه‌ها و مطالبات من':view==='office'?'هزینه‌های خودروها':'بررسی مالی هزینه‌های خودرو'}</h3>
   <button type="button" className="btn" aria-label="تازه‌سازی هزینه‌ها" onClick={()=>reload(n=>n+1)}><RefreshCw size={17}/></button></div>
  {data?.mine&&<div className="fc-stats">{[
    ['ماندهٔ آزاد تنخواه',data.advances.reduce((n:number,a:any)=>n+a.available,0)],['طلب تأییدشده',data.mine.due],
    ['هزینه در انتظار تأیید',data.mine.pending],['بازپرداخت این ماه',data.mine.paid]
  ].map(([label,value])=><div key={label}><small>{label}</small><b>{cash(value)}</b></div>)}</div>}
  <div className="fc-buttons">
   {!period&&<label>وضعیت هزینه<select value={filter} onChange={e=>{set(e.target.value);go(0);}}>
    <option value="all">همه</option>{Object.entries(phases).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>}
   {view==='office'&&!vehicle&&<>{['month','year'].map(key=><button type="button" key={key} className={'btn'+(key===period?' primary':'')} onClick={()=>{range(key);go(0);}}><BarChart3 size={16}/>{key==='month'?'گزارش این ماه':'گزارش امسال'}</button>)}
   {period&&<button type="button" className="btn" onClick={()=>{range('');go(0);}}>فهرست هزینه‌ها</button>}</>}
  </div>
  {notice&&<p role="status">{notice}</p>}
  {error?<p role="alert">{error}</p>:!data?<p>در حال دریافت…</p>:period?<CostReport data={data}/>:data.rows.length?
   data.rows.map((r:any)=><CostRow key={r.id+':'+r.revision} row={r} view={view} done={done}/>):<p>هزینه‌ای با این وضعیت پیدا نشد.</p>}
  <div className="fc-buttons">
   {page>0&&<button type="button" className="btn" onClick={()=>go(page-1)}>قبلی</button>}
   {data?.more&&<button type="button" className="btn" onClick={()=>go(page+1)}>بعدی</button>}
  </div>
 </section>;
}
