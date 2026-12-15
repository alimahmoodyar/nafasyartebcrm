'use client';
import {ProductSelect} from './material-select';
import {ProductThumbnail} from './material-thumbnail';
import {useEffect,useRef,useState} from 'react';
import {ShoppingBag,Truck,Warehouse,RefreshCw} from 'lucide-react';
import {asciiDigits} from '@/lib/batch-number';
import {formatDate} from '@/lib/persian-date';
import './office-sales.css';

type Props={view:'sell'|'manage'|'finance'|'store'|'postal';consumers?:any[];catalog?:any[];refresh?:()=>Promise<void>};
const endpoint='/api/sales/office';
const money=(value:any)=>BigInt(value||0).toLocaleString('fa-IR')+' ریال';
const percent=(value:number)=>(value/100).toLocaleString('fa-IR')+'٪';
const decode=async(r:Response)=>{const d=await r.json() as any;if(!r.ok)throw Error(d.error||'درخواست انجام نشد.');return d};
const initial={full:0,part:0,min:10000,max:30};
type Run=(body:any)=>Promise<void>;

function Scans({count,submit,button}:{count:number;submit:(v:string[])=>void;button:string}){
 const [codes,set]=useState<string[]>([]),[text,input]=useState(''),[error,warn]=useState('');
 const add=()=>{const v=text.trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
 if(!v||codes.includes(v)){warn('سریال خالی یا تکراری است.');return}
 if(codes.length<count)set([...codes,v]);input('');warn('')};
 return <div><div className="tools">{codes.map(c=><button type="button" className="btn" key={c} onClick={()=>set(codes.filter(x=>x!==c))}>{c} ×</button>)}</div>
 {codes.length<count&&<div className="tools"><input placeholder="اسکن یا ورود سریال" aria-label="سریال دستگاه" dir="ltr" value={text} onChange={e=>input(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><button type="button" className="btn" onClick={add}>ثبت سریال</button></div>}
 {error&&<p role="alert">{error}</p>}
 <button type="button" className="btn primary" disabled={codes.length!==count} onClick={()=>submit(codes)}>{button} · {codes.length} از {count}</button></div>
}

function channelName(d:any){
 return d.channel==='online'?'آنلاین · '+d.onlineRef:d.channel==='phone'?'تلفنی':d.channel==='in_person'?'حضوری':'';
}
function PostalDispatch({d,run}:{d:any;run:Run}){
 const [tracking,track]=useState('');
 return <article className="flow-card">
  <h3>{d.code} · {channelName(d)} · <ProductThumbnail productId={d.productId} name={d.product}/>{d.product} × {d.codes.length}</h3>
  <p>{d.name} · <bdi>{d.phone}</bdi> · {d.address}</p>
  <p>سریال‌های رزروشده · {d.codes.join('، ')}</p>
  <label className="field">کد رهگیری پست<input dir="ltr" value={tracking} onChange={e=>track(e.target.value)}/></label>
  <fieldset disabled={!tracking.trim()}><Scans count={d.codes.length} button="ثبت خروج و ارسال پستی" submit={codes=>run({mode:'post',orderId:d.id,codes,tracking:tracking.trim()})}/></fieldset>
 </article>
}
function Order({o,data,run,finance}:{o:any;data:any;run:Run;finance:boolean}){
 const d=o.data,[account,bank]=useState(''),[ref,reference]=useState(''),[tracking,track]=useState(''),[evidence,note]=useState('');
 const act=(mode:string,extra={})=>run({mode,orderId:o.id,...extra});
 const reserved=d.state==='office_reserved',send=d.delivery==='send',credit=!!d.termDays&&!d.creditBy;
 const amount=reserved?BigInt(d.officeCash)-BigInt(o.received):BigInt(o.remaining||0);
 return <article className="flow-card">
 <h3>{d.code} · {d.recipient.name} · <ProductThumbnail productId={d.lines[0].productId} name={d.lines[0].name}/>{d.lines[0].name} × {d.lines[0].quantity}</h3>
 <p>{send?'ارسال به '+d.recipient.address:'تحویل حضوری'} · {d.recipient.phone}</p>
 <p>مبلغ نهایی {money(d.amount)} · تخفیف {money(d.discount)} · وصول {money(o.received)}</p>
 <p>سهم نقد {money(d.officeCash)} {d.termDays>0&&<>· مانده توافقی {money(BigInt(d.amount)-BigInt(d.officeCash))} · {d.termDays} روز از خروج</>}</p>
 {finance?<><label className="field">نتیجه بررسی اعتبار و مشخصات تضمین<input value={evidence} onChange={e=>note(e.target.value)}/></label>
 <button type="button" className="btn primary" disabled={!evidence.trim()} onClick={()=>act('approve',{evidence})}>تأیید مالی مانده</button></>:<>
 {!reserved&&<p>فاکتور INV-{d.code} · {d.officeDelivered?'تحویل شد':'در راه مشتری'} · مانده {money(o.remaining)} {amount>0&&<>· سررسید {formatDate(d.due)}</>}</p>}
 {o.pending?<p className="notice">در انتظار تطبیق با گردش بانک</p>:amount>0&&<div className="formgrid">
 <label className="field">حساب مقصد شرکت<select value={account} onChange={e=>bank(e.target.value)}><option value="">انتخاب حساب</option>{data.accounts.map((x:any)=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
 <label className="field">شماره پیگیری واریز امروز<input value={ref} dir="ltr" onChange={e=>reference(e.target.value)}/></label>
 <button type="button" className="btn primary" disabled={!account||!ref.trim()} onClick={()=>act('payment',{reference:ref,accountId:account})}>اعلام واریز {money(amount)}</button></div>}
 {reserved&&!o.pending&&!o.ready&&<button type="button" className="btn" onClick={()=>act('cancel')}>لغو و آزادسازی رزرو</button>}
 {channelName(d)&&<p>{channelName(d)}</p>}{d.tracking&&<p>رهگیری ارسال · <bdi>{d.tracking}</bdi></p>}
 {reserved&&o.ready&&(credit?<p className="notice">در انتظار بررسی مانده و تضمین توسط مالی فروش</p>:data.postalSales?<p>در انتظار ارسال پستی توسط انباردار {data.office}</p>:<>
 <p className="notice">مجوز خروج · سریال‌های رزرو شده {d.officeDevices.map((x:any)=>x.code).join('، ')}</p>
 {send&&<label className="field">شماره بارنامه یا رسید ارسال<input value={tracking} onChange={e=>track(e.target.value)}/></label>}
 <Scans count={d.officeDevices.length} button={send?'خروج و ارسال':'خروج و تحویل حضوری'} submit={codes=>act('exit',{codes,tracking})}/></>)}
 {d.state==='office_transit'&&<button type="button" className="btn primary" onClick={()=>act('deliver')}>تأیید دریافت مشتری</button>}
 </>}
 </article>
}

const normalizePhone=(value:string)=>asciiDigits(value).replace(/[\s()-]/g,'').replace(/^(\+98|0098)/,'0');
export function OfficeSales({view,consumers=[],catalog=[],refresh}:Props){
 const [mobile,setMobile]=useState(''),[name,setName]=useState('');
 const [national,setNational]=useState('');
 const nationalId=asciiDigits(national);
 const validId=/^\d{10}$/.test(nationalId)&&! /^(\d)\1{9}$/.test(nationalId);
 const phone=normalizePhone(mobile);
 const buyer=view==='sell'&&/^09\d{9}$/.test(phone)?consumers.find(c=>[c.data.mobile,c.data.phone].some(v=>v&&normalizePhone(v)===phone)):undefined;
 const customerFields=<div className="formgrid">
  <label className="field">موبایل مشتری<input dir="ltr" type="tel" value={mobile} onChange={e=>{setMobile(e.target.value);if(phone.length===11){setNational('');setName('')}}}/></label>
  <label className="field">نام و نام خانوادگی<input value={buyer?.data.name||name} readOnly={!!buyer} onChange={e=>setName(e.target.value)}/>{buyer&&<small>مشتری قبلاً ثبت شده است</small>}</label>
  <label className="field">کد ملی مشتری<input dir="ltr" inputMode="numeric" autoComplete="off" maxLength={10} value={national} onChange={e=>setNational(e.target.value)}/>{national&&!validId&&<small>کد ملی ۱۰ رقمی وارد کنید.</small>}</label>
 </div>;
 const [data,set]=useState<any>(),[busy,wait]=useState(false),[error,warn]=useState(''),[ok,message]=useState('');
 const [tab,go]=useState('sell'),[product,pick]=useState(''),[qty,quantity]=useState(1),[need,request]=useState(1);
 const [rule,edit]=useState(initial),[pct,cash]=useState(10000),[days,term]=useState(1),[off,discount]=useState(0);
 const [channel,setChannel]=useState(''),[onlineRef,setOnlineRef]=useState('');
 const origin=channel||(data?.postalSales?'phone':'in_person');
 const [chosenDelivery,method]=useState('pickup'),[address,location]=useState('');
 const retry=useRef({key:'',id:''}),seq=useRef(0);
 const delivery=data?.postalSales?'send':chosenDelivery;
 const [officeId,chooseOffice]=useState('');
 const load=async()=>{
  const n=++seq.current,query=new URLSearchParams({view});
  if(officeId)query.set('officeId',officeId);
  if(view==='sell'&&buyer?.id)query.set('buyer',buyer.id);
  const d=await decode(await fetch(endpoint+'?'+query,{cache:'no-store'}));
  if(n===seq.current)set(d);
 };
 useEffect(()=>{void load().catch(e=>warn(e.message));return()=>{seq.current++}},[buyer?.id,officeId,view]);
 useEffect(()=>location(buyer?.data.address||''),[buyer?.id]);
 const p=data?.items?.find((x:any)=>x.id===product)||data?.items?.[0],r=p?.rule;
 useEffect(()=>{edit(r||initial);cash(10000);discount(0);term(1)},[p?.id,p?.revision]);
 const run:Run=async body=>{
  if(busy)return;
  wait(true);warn('');message('');
  const key=JSON.stringify([data.officeId,body]);
  if(key!==retry.current.key)retry.current={key,id:crypto.randomUUID()};
  try{
   await decode(await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,officeId:data.officeId,id:retry.current.id,confirmed:true})}));
   retry.current={key:'',id:''};message('ثبت شد.');window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   if(body.mode==='order'){
    setChannel('');setOnlineRef('');setName('');setMobile('');setNational('');location('');method('pickup');quantity(1);cash(10000);discount(0);term(1);
    message('پیش‌فاکتور ثبت و دستگاه رزرو شد. ادامهٔ کار در کارتابل همین صفحه است.');
   }
   await load();await refresh?.();
  }catch(e){warn(e instanceof TypeError?'ارتباط قطع شد. ابتدا وضعیت را به‌روز کنید.':(e as Error).message)}
  finally{wait(false)}
 };
 const reload=<button type="button" className="btn" onClick={()=>{warn('');void load().catch(e=>warn(e.message))}}><RefreshCw size={16}/> به‌روزرسانی</button>;
 if(view==='sell'&&data&&!data.seller)return <section className="office-sales">
  <h3>فروش مستقیم</h3>
  {customerFields}
  <div className="formgrid"><ProductSelect value={product} onChange={pick} products={catalog.filter(x=>x.productionMode==='routine'&&x.status==='فعال')}/>
  <label className="field">تعداد دستگاه<input type="number" min={1} max={10} value={qty} onChange={e=>quantity(Number(e.target.value))}/></label></div>
  <p className="notice" role="status">{data.configured?'ثبت فروش فقط با حساب مسئول تعیین‌شدهٔ انبار دفتر امکان دارد. در «افراد و نقش‌ها» مسئولیت انبار دفتر را بررسی کنید.':'در شناسنامه انبار، «فروش مستقیم به مصرف‌کننده» را فعال کنید و در «افراد و نقش‌ها» مسئول آن را تعیین کنید.'}</p>{reload}
 </section>;
 if(!data?.enabled)return error?<div className="notice error">{error}{reload}</div>:view==='sell'?<p className="notice">{data?'مسئول انبار دفتر را در «افراد و نقش‌ها» تعیین کنید.':'بررسی موجودی دفتر…'}</p>:null;
 if(view==='postal')return <fieldset className="office-sales" disabled={busy}>
  <div className="tools"><h3>ارسال پستی فروش مستقیم · {data.office}</h3>{reload}</div>
  {data.offices.length>1&&<label className="field">انبار ارسال<select value={data.officeId} onChange={e=>{chooseOffice(e.target.value);set(undefined);warn('');message('')}}>{data.offices.map((w:any)=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
  {error&&<p role="alert" className="notice error">{error}</p>}{ok&&<p role="status">{ok}</p>}
  {!data.dispatches.length&&<p>سفارشی آماده ارسال نیست.</p>}
  {data.dispatches.map((d:any)=><PostalDispatch key={d.id} d={d} run={run}/>)}
 </fieldset>;
 const store=view==='store',finance=view==='finance',manager=view==='manage';
 const orders=data.orders.filter((o:any)=>finance?o.data.state==='office_reserved'&&o.data.termDays&&!o.data.creditBy&&o.ready:(o.createdByMe!==false&&(!o.data.officeDelivered||o.remaining!=='0')));
 const requests=data.requests.filter((x:any)=>store?x.data.state==='requested':['requested','transit'].includes(x.data.state));
 const multiple=data.offices?.length>1;
 if(store&&(!data.store||!requests.length&&!multiple)||finance&&(!data.finance||!orders.length&&!multiple)||manager&&!data.manager)return null;

 const select=<ProductSelect value={p?.id||""} onChange={pick} products={data.items}/>;
 const count=(val:number,change:(x:number)=>void)=><label className="field">تعداد دستگاه<select value={val} onChange={e=>change(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></label>;
 const slide=(title:string,value:number,setValue:(v:number)=>void,min:number,max:number,unit=false)=><label className="field">{title} · {unit?value+' روز':percent(value)}<input type="range" min={min} max={max} disabled={min===max} step={unit?1:50} value={value} onChange={e=>setValue(+e.target.value)}/><small>{unit?min:percent(min)} تا {unit?max+' روز':percent(max)}</small></label>;
 const cap=pct===10000?r?.full:r?.part,price=BigInt(p?.price||0),total=price*BigInt(10000-off)/BigInt(10000)*BigInt(qty);
 const first=total*BigInt(pct)/BigInt(10000);
 return <fieldset className="office-sales" disabled={busy}>
 <div className="tools"><h3>{manager?'حدود مذاکره فروش مستقیم':finance?'تأیید مالی فروش دفتر':store?'درخواست‌های تأمین دفتر مرکزی':data.office}</h3>{reload}</div>
 {!manager&&multiple&&<label className="field">انبار فروش مستقیم<select value={data.officeId} onChange={e=>{
  chooseOffice(e.target.value);set(undefined);go('sell');pick('');warn('');message('');quantity(1);request(1);
 }}>{data.offices.map((w:any)=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
 {error&&<p className="notice error" role="alert">{error}</p>}{ok&&<p role="status">{ok}</p>}
 {manager&&<>{select}{p&&<><div className="formgrid">
 {slide('سقف تخفیف تمام‌نقد',rule.full,v=>edit({...rule,full:v}),0,3000)}
 {slide('سقف تخفیف مدت‌دار',rule.part,v=>edit({...rule,part:v}),0,3000)}
 {slide('حداقل سهم نقد',rule.min,v=>edit({...rule,min:v}),100,10000)}
 {slide('حداکثر مهلت تسویه از خروج',rule.max,v=>edit({...rule,max:v}),1,180,true)}
 </div><button type="button" className="btn primary" onClick={()=>run({mode:'rule',productId:p.id,revision:p.revision,full:rule.full,part:rule.part,min:rule.min,max:rule.max})}>ذخیره حدود فروش مستقیم برای {p.name}</button></>}</>}
 {view==='sell'&&<>
 <div className="tools">{[['sell','فروش مستقیم',ShoppingBag],['supply',data.source?'تأمین از '+data.source:'تأمین کسری',Truck],['stock','موجودی دفتر',Warehouse]].filter(([key])=>!data.postalSales||key!=='supply').map(([key,title,Icon]:any)=><button type="button" className={tab===key?'btn primary':'btn'} key={key} onClick={()=>go(key)}><Icon size={18}/>{title}</button>)}</div>
 {tab==='sell'&&customerFields}
 {!p&&<p>محصول فعال روتین خانگی موجود نیست.</p>}
 {tab==='stock'?data.items.map((x:any)=><div className="tools" key={x.id}><strong><ProductThumbnail productId={x.id} name={x.name}/>{x.name}</strong> فیزیکی {x.physical} · آزاد {x.free} · رزرو {x.held} · در راه {x.transit} {!data.postalSales&&<button type="button" className="btn" onClick={()=>{pick(x.id);go('supply')}}>تأمین</button>}</div>):p&&<>
 <div className="formgrid">{select}{tab==='sell'?count(qty,quantity):count(need,request)}</div>
 <p className="notice">آزاد در دفتر · {p.free} دستگاه</p>
 {tab==='supply'?!data.source?<p role="status">برای درخواست کسری، در شناسنامه این انبار، انبار تأمین‌کننده را تعیین کنید.</p>:<button className="btn primary" type="button" onClick={()=>run({mode:'request',quantity:need,productId:p.id})}>ارسال درخواست به {data.source}</button>:<>
 {!data.postalSales&&p.free<qty&&<p role="status">موجودی آزاد این انبار کافی نیست.</p>}
 {p.free<qty&&!data.postalSales&&<button type="button" className="btn primary" onClick={()=>{request(qty-p.free);go('supply')}}>درخواست تأمین {qty-p.free} دستگاه کسری</button>}
 {!r||!price?<p>الگوی مذاکره یا قیمت فعال این محصول را مدیر فروش تکمیل کند.</p>:<>
 <h3>شرایط توافق با مشتری</h3>
 <div className="tools"><button type="button" className={pct===10000?'btn primary':'btn'} onClick={()=>{cash(10000);discount(Math.min(off,r.full))}}>تمام‌نقد</button>{r.min<10000&&<button type="button" className={pct<10000?'btn primary':'btn'} onClick={()=>{cash(r.min);discount(Math.min(off,r.part))}}>مدت‌دار</button>}</div>
 <div className="formgrid">{slide('سهم نقدی',pct,v=>{cash(v);discount(Math.min(off,v===10000?r.full:r.part))},r.min,10000)}
 {pct<10000&&slide('مهلت تسویه از خروج',days,term,1,r.max,true)}
 {slide('تخفیف فروش',off,discount,0,cap)}
 <label className="field">مسیر سفارش<select value={origin} onChange={e=>setChannel(e.target.value)}><option value="in_person">حضوری</option><option value="phone">تلفنی</option><option value="online">آنلاین</option></select></label>
 {origin==='online'&&<label className="field">شماره سفارش سایت<input value={onlineRef} onChange={e=>setOnlineRef(e.target.value)}/></label>}
 {data.postalSales?<p>ارسال پستی توسط انباردار {data.office}</p>:<label className="field">روش تحویل<select value={delivery} onChange={e=>method(e.target.value)}><option value="pickup">حضوری در دفتر</option><option value="send">ارسال به مشتری</option></select></label>}
 {delivery==='send'&&<label className="field">نشانی تحویل<input value={address} onChange={e=>location(e.target.value)}/></label>}</div>
 <p>جمع قبل از تخفیف {money(price*BigInt(qty))} · فی {money(price)} · تخفیف {money(price*BigInt(qty)-total)} · مبلغ نهایی {money(total)}</p>
 <p className="notice" aria-live="polite">نقد {percent(pct)} · {money(first)} | مانده {money(total-first)} · تخفیف {money(price*BigInt(qty)-total)}</p>
 {mobile&&!/^09\d{9}$/.test(phone)&&<small>موبایل را با ۰۹ و یازده رقم وارد کنید.</small>}
 <button type="button" className="btn primary" disabled={(origin==='online'&&!onlineRef.trim())||!validId||!/^09\d{9}$/.test(phone)||(!buyer&&!name.trim())||(delivery==='send'&&!address.trim())||qty>p.free||!total||off>cap||pct<r.min} onClick={()=>run({mode:'order',channel:origin,...(origin==='online'?{onlineRef}:{}),nationalId,...(buyer?{agentId:buyer.id}:{customer:{mobile:phone,name:name.trim()}}),productId:p.id,revision:p.revision,quantity:qty,pct,days,off,amount:String(total),delivery,address})}>صدور پیش‌فاکتور و رزرو</button>
 </>}
 </>}</>}
 </>}
 {!manager&&<><h3>کارتابل · {store?requests.length:orders.length+(finance?0:requests.length)}</h3>
 {!finance&&requests.map(({id,data:d}:any)=><article className="flow-card" key={id+d.state}><h3><ProductThumbnail productId={d.productId} name={d.name}/>{d.name} × {d.quantity} · {d.state==='transit'?'در راه دفتر':'در انتظار انبار مبدأ'}</h3>
 {store?<Scans count={d.quantity} button="خروج به مقصد دفتر" submit={codes=>run({mode:'ship',requestId:id,codes})}/>:d.state==='transit'?<><p>{d.items.map((i:any)=>i.code).join('، ')}</p><Scans count={d.quantity} button="تأیید ورود دفتر" submit={codes=>run({mode:'receive',requestId:id,codes})}/></>:<button type="button" className="btn" onClick={()=>run({mode:'withdraw',requestId:id})}>لغو درخواست</button>}</article>)}
 {!store&&orders.map((o:any)=><Order key={o.id+o.revision+o.received} o={o} data={data} finance={finance} run={run}/>)}
 {!finance&&!store&&<details><summary>فروش‌های تحویل و تسویه شده</summary>{data.orders.filter((o:any)=>o.data.officeDelivered&&o.remaining==='0').map((o:any)=><p key={o.id}>{o.data.code} · {o.data.recipient.name} · {money(o.data.amount)}</p>)}</details>}
 </>}
 </fieldset>
}
