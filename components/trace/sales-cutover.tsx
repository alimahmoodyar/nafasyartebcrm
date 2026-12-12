'use client';
import {useState} from 'react';
import {Package,Wallet,ShoppingBag,ShieldCheck,Plus,Trash2} from 'lucide-react';
import {homeSalesTitle} from '@/lib/home-sales-title';
import {BuyerSelect} from './buyer-select';
import {SolarDate} from './solar-date';
import {formatDate,latinDigits,solarParts,solarToIso} from '@/lib/persian-date';

const labels:Record<string,string>={draft:'پیش‌نویس',buyer:'منتظر تأیید خریدار',finance:'منتظر تطبیق مالی',returned:'برگشت برای اصلاح',approved:'انتقال نهایی شد'};
const kinds:Record<string,string>={debt:'بدهی',credit:'بستانکاری',check:'چک در جریان وصول'};
const security:Record<string,string>={bank:'ضمانت‌نامه بانکی',check:'چک تضمین',note:'سفته'};
const sections=[
 {key:'orders',title:'سفارش‌های تحویل‌نشده',icon:Package,empty:{productId:'',quantity:null,terms:''}},
 {key:'balances',title:'مانده حساب و چک‌های باز',icon:Wallet,empty:{kind:'debt',amount:'',due:''}},
 {key:'purchases',title:'سابقه خرید امسال',icon:ShoppingBag,empty:{productId:'',quantity:null,amount:''}},
 {key:'guarantees',title:'تضامین نزد شرکت',icon:ShieldCheck,empty:{kind:'',reference:'',amount:'',until:''}}
];
const numeric=(s:string)=>latinDigits(s).replace(/[,٬\s]/g,'');
const fmt=(v:any)=>v===''||v==null?'':BigInt(v).toLocaleString('fa-IR');
const sum=(list:any[],key:string)=>list.reduce((s:bigint,r:any)=>s+BigInt(r[key]||0),BigInt(0));
const options=(o:Record<string,string>)=>Object.entries(o).map(([v,t])=><option key={v} value={v}>{t}</option>);
type Props={data:any;focus:string;run:(b:any)=>Promise<void>};
export function SalesCutover({data,focus,run}:Props){
 const buyers=data.agents.filter((a:any)=>a.canOperate!==false&&a.data.active!==false&&['representative','reseller'].includes(a.data.kind));
 const [id,choose]=useState(data.roles.agent?buyers[0]?.id:focus);
 const buyer=buyers.find((a:any)=>a.id===id);
 const record=data.cutovers?.find((x:any)=>x.data.agentId===id);
 const [dirty,setDirty]=useState(false);
 const change=(value:string)=>{if(value===id)return;if(!dirty||window.confirm('تغییرات ذخیره نشده است. از این پرونده خارج می‌شوید؟')){choose(value);setDirty(false)}};
 return <section className="sales-cutover">
 <div className="sc-top"><span>{data.roles.agent?'حساب خریدار':data.roles.finance?'کارشناس حسابداری فروش':homeSalesTitle}</span><h2>{data.roles.agent?'تطبیق سوابق من':'انتقال سوابق خریداران'}</h2></div>
 {!data.roles.agent&&<BuyerSelect value={id||''} onChange={change} choices={buyers.map((a:any)=>({id:a.id,name:a.data.name,detail:[a.data.kind==='reseller'?'عامل فروش':'نماینده',a.data.city].join(' · ')}))}/>}
 {buyer?<Entry key={id+':'+record?.revision} data={data} buyer={buyer} record={record} run={run} dirty={setDirty}/>:<p className="notice">{data.roles.agent?'پرونده‌ای در دسترس نیست.':'برای ثبت یا ادامه کار، خریدار را انتخاب کنید.'}</p>}
 </section>
}

function Entry({data,buyer,record,run,dirty}:{data:any;buyer:any;record:any;run:Props['run'];dirty:(value:boolean)=>void}){
 const saved=record?.data,role=data.roles;
 const edit=!role.agent&&role.staff&&(!saved||['draft','returned'].includes(saved.state));
 const finance=!role.agent&&role.finance&&saved?.state==='finance',review=role.agent&&saved?.state==='buyer';
 const [form,set]=useState<any>(()=>Object.fromEntries([['asOf',saved?.asOf||data.today],['comment',saved?.comment||''],...sections.map(s=>[s.key,saved?.[s.key]?.length?saved[s.key]:edit?[s.empty]:[]])]));
 const [error,warn]=useState(''),[busy,wait]=useState(false),[notes,note]=useState(''),[amount,amountSet]=useState(''),[side,sideSet]=useState('debt'),[checked,check]=useState(false),[sheet,paste]=useState('');
 if(!saved&&!edit)return <p className="notice">هنوز سوابقی برای تطبیق ارسال نشده است.</p>;
 const change=(k:string,v:any)=>{dirty(true);set({...form,[k]:v});warn('')};
 const rows=(key:string)=>form[key].filter((r:any)=>Object.entries(r).some(([k,v])=>!(k==='kind'&&key==='balances')&&v!==''&&v!=null));
 const balances=rows('balances'),amountOf=(kind:string)=>sum(balances.filter((r:any)=>r.kind===kind),'amount');
 const net=amountOf('debt')-amountOf('credit'),gap=net-(side==='credit'?-BigInt(1):BigInt(1))*BigInt(amount||0);
 const start=form.asOf?solarToIso(solarParts(form.asOf).year,1,1):'';
 const targets=(data.targets||[]).filter((t:any)=>start&&t.data.agentId===buyer.id&&t.data.state==='active'&&t.data.start<=start&&t.data.end>=form.asOf);
 const submit=async(decision:string)=>{
  if(busy)return;
  warn('');
  if(decision==='return'&&!notes.trim()){warn('شرح مغایرت را بنویسید.');return}
  if(edit&&sheet.trim()){warn('ابتدا ردیف‌های اکسل را اضافه یا پاک کنید.');return}
  const payload=edit?{asOf:form.asOf,comment:form.comment,...Object.fromEntries(sections.map(s=>[s.key,rows(s.key)]))}:decision==='approve'?{side,amount,deliveryOnly:checked}:decision==='return'?{notes}:{};
  wait(true);
  try{await run({id:crypto.randomUUID(),mode:'cutover',agentId:buyer.id,revision:record?.revision||0,decision,confirmed:true,...payload});dirty(false)}
  catch(e:any){warn(e.message)}finally{wait(false)}
 };
 function importRows(){
  try{
   const next=sheet.trim().split(/\r?\n/).map((line,i)=>{
    const [model,count,price,...extra]=line.split('\t').map(s=>s.trim());
    const matches=data.products.filter((p:any)=>[p.name,p.model].includes(model));
    if(!model||matches.length!==1||extra.length||!/^\d{1,7}$/.test(numeric(count||''))||!/^\d{1,18}$/.test(numeric(price||'')))throw Error('ردیف '+(i+1).toLocaleString('fa-IR')+' را بررسی کنید. نام یا مدل باید دقیق و یکتا باشد.');
    return {productId:matches[0].id,quantity:Number(numeric(count)),amount:numeric(price)};
   });
   change('purchases',[...rows('purchases'),...next]);paste('');
  }catch(e:any){warn(e.message)}
 }
 return <div>
 <div className="sc-head"><h3>{buyer.data.name}</h3><span>{labels[saved?.state||'draft']}</span></div>
 {edit?<SolarDate label="تاریخ مبنا تا پایان روز" value={form.asOf} onChange={v=>change('asOf',v)}/>:<p>تاریخ مبنا {formatDate(form.asOf)}</p>}
 {saved?.acceptedAt&&<p className="notice">خریدار در {formatDate(saved.acceptedAt.slice(0,10))} سوابق را تأیید کرد. {saved.state==='finance'?'ثبت قطعی حساب در انتظار تطبیق مالی است.':''}</p>}
 {saved?.reason&&<p className="notice">شرح مغایرت ‌ {saved.reason}</p>}
 {sections.map(({key,title,icon:Icon,empty})=><section className="flow-card" key={key}>
 <div className="sc-head"><h3><Icon size={19}/> {title}</h3>{edit&&<button type="button" className="btn" onClick={()=>change(key,[...form[key],empty])}><Plus size={16}/>افزودن ردیف</button>}</div>
 {!form[key].length&&<p>موردی ثبت نشده است.</p>}
 {form[key].map((r:any,i:number)=>{
  const update=(k:string,v:any)=>change(key,form[key].map((x:any,index:number)=>i===index?{...x,[k]:v}:x));
  const field=(k:string,label:string,type='text',list?:Record<string,string>)=>{
   const value=r[k],num=type==='money'||type==='count';
   const display=list?list[value]:type==='date'?value&&formatDate(value):num?fmt(value):value;
   if(!edit)return <div className="field">{label}<strong>{display||'—'}</strong></div>;
   if(type==='date')return <SolarDate label={label} value={value||''} onChange={v=>update(k,v)}/>;
   return <label className="field">{label}{list?<select value={value} onChange={e=>update(k,e.target.value)}><option value="">انتخاب کنید</option>{options(list)}</select>:<input inputMode={num?'numeric':'text'} dir={num?'ltr':'rtl'} value={num?fmt(value):value} onChange={e=>{
    if(!num)return update(k,e.target.value);
    const v=numeric(e.target.value);if(/^\d*$/.test(v)&&v.length<=(type==='count'?7:18))update(k,type==='count'?(v?Number(v):null):v);
   }}/> }</label>;
  };
  return <div key={i} className="sc-row">
   {['orders','purchases'].includes(key)&&field('productId','محصول و مدل','select',Object.fromEntries(data.products.map((p:any)=>[p.id,[...new Set([p.name,p.model].filter(Boolean))].join(' · ')])))}
   {key==='orders'&&<>{field('quantity','تعداد تحویل‌نشده','count')}{field('terms','شرایط تسویه')}</>}
   {key==='balances'&&<>{field('kind','نوع مانده','select',kinds)}{field('amount',r.kind==='check'?'مبلغ چک (ریال)':'مانده (ریال)','money')}{field('due',r.kind==='credit'?'سررسید (اختیاری)':'سررسید','date')}</>}
   {key==='purchases'&&<>{field('quantity','تعداد خالص خرید امسال','count')}{field('amount','مبلغ خالص خرید امسال (ریال)','money')}</>}
   {key==='guarantees'&&<>{field('kind','نوع تضمین','select',security)}{field('reference','شماره سند')}{field('amount','مبلغ تضمین (ریال)','money')}{field('until','پایان اعتبار','date')}</>}
   {edit&&<button className="btn" type="button" aria-label={'حذف ردیف '+(i+1)+' '+title} onClick={()=>change(key,form[key].filter((_:any,j:number)=>i!==j))}><Trash2 size={16}/></button>}
  </div>
 })}
 {edit&&key==='purchases'&&<details><summary>چسباندن از اکسل</summary><label className="field">مدل، تعداد خالص، مبلغ خالص به ریال (سه ستون بدون سربرگ)<textarea value={sheet} onChange={e=>paste(e.target.value)}/></label><button type="button" disabled={!sheet.trim()} className="btn" onClick={importRows}>افزودن ردیف‌ها</button></details>}
 </section>)}
 {edit?<label className="field">توضیحات کارشناس (اختیاری)<textarea value={form.comment} onChange={e=>change('comment',e.target.value)}/></label>:<p>{form.comment}</p>}
 <div className="notice" aria-live="polite">
 مانده ارسال {fmt(sum(form.orders,'quantity'))} دستگاه · {net<BigInt(0)?'بستانکاری':'بدهی'} {fmt(net<BigInt(0)?-net:net)} ریال · چک وصول‌نشده {fmt(amountOf('check'))} ریال
 <br/>خرید خالص امسال {fmt(sum(form.purchases,'quantity'))} دستگاه · {fmt(sum(form.purchases,'amount'))} ریال · تضمین معتبر {fmt(sum(form.guarantees.filter((g:any)=>g.until>=form.asOf),'amount'))} ریال
 </div>
 {targets.map((t:any)=>{
  const lines=rows('purchases').filter((p:any)=>!t.data.productIds.length||t.data.productIds.includes(p.productId));
  const progress=BigInt(t.progress.progress)+(saved?.state==='approved'?BigInt(0):sum(lines,t.data.basis==='units'?'quantity':'amount'));
  const goal=BigInt(t.data.tiers.at(-1)?.threshold||0);
  return goal>BigInt(0)?<p key={t.id}>{t.data.title} · تحقق بالاترین پله {saved?.state==='approved'?'':'پس از انتقال'} ‌ {(Number(progress*BigInt(1000)/goal)/10).toLocaleString('fa-IR')}٪</p>:null;
 })}
 {finance&&<div className="flow-card">
 <label className="field">ماهیت مانده<select value={side} onChange={e=>sideSet(e.target.value)}><option value="debt">بدهکار</option><option value="credit">بستانکار</option></select></label>
 <label className="field">مانده در سیستم قبلی (ریال)<input dir="ltr" inputMode="numeric" value={fmt(amount)} onChange={e=>{const v=numeric(e.target.value);if(/^\d{0,18}$/.test(v))amountSet(v)}}/></label>
 {amount&&<p>{gap===BigInt(0)?'مانده تطبیق دارد':'اختلاف مانده '+fmt(gap<BigInt(0)?-gap:gap)+' ریال'}</p>}
 {!!form.orders.length&&<label><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/> وضعیت مالی سفارش‌های قبلی تعیین تکلیف شده و فقط مانده ارسال منتقل شود.</label>}
 </div>}
 {(review||finance)&&<label className="field">شرح مغایرت در صورت برگشت<textarea value={notes} onChange={e=>note(e.target.value)}/></label>}
 {error&&<p className="error" role="alert">{error}</p>}
 <div className="sc-actions">
 {edit&&<><button type="button" className="btn" disabled={busy} onClick={()=>submit('draft')}>ذخیره پیش‌نویس</button><button type="button" className="btn primary" disabled={busy} onClick={()=>submit('submit')}>ارسال برای تطبیق با خریدار</button></>}
 {(review||finance)&&<button type="button" className="btn" disabled={busy} onClick={()=>submit('return')}>برگشت برای اصلاح</button>}
 {review&&<button type="button" className="btn primary" disabled={busy} onClick={()=>submit('agree')}>تأیید و ارسال به مالی</button>}
 {finance&&<button type="button" className="btn primary" disabled={busy||!amount||gap!==BigInt(0)||!!form.orders.length&&!checked} onClick={()=>submit('approve')}>تأیید مالی و انتقال قطعی</button>}
 </div>
 </div>
}
