'use client';
import {CutoverOverview,CutoverPlan} from './cutover-plan';
import {ProductSelect} from './material-select';
import {useState} from 'react';
import {Package,Wallet,ShoppingBag,ShieldCheck,Plus,Trash2,CheckCircle2,CircleAlert,ArrowLeft} from 'lucide-react';
import {homeSalesTitle} from '@/lib/home-sales-title';
import {cutoverCountsForCredit,cutoverDateAllows} from '@/lib/sales-contract';
import {BuyerSelect} from './buyer-select';
import {SolarDate} from './solar-date';
import {formatDate,formatDateTime,latinDigits,solarParts,solarToIso} from '@/lib/persian-date';
import type {Feedback,SendResult} from '@/lib/cutover-send';

const labels:Record<string,string>={draft:'پیش‌نویس',buyer:'منتظر تأیید خریدار',finance:'منتظر تطبیق مالی',returned:'برگشت برای اصلاح',approved:'انتقال نهایی شد'};
const kinds:Record<string,string>={debt:'بدهی',credit:'بستانکاری',check:'چک در جریان وصول'};
const security:Record<string,string>={bank:'ضمانت‌نامه بانکی',check:'چک تضمین',note:'سفته'};
const sections=[
 {key:'orders',title:'سفارش‌های تحویل‌نشده',icon:Package,empty:{productId:'',quantity:null,unitPrice:'',termDays:null,terms:''}},
 {key:'balances',title:'مانده حساب و چک‌های باز',icon:Wallet,empty:{kind:'debt',amount:'',due:''}},
 {key:'purchases',title:'سابقه خرید امسال',icon:ShoppingBag,empty:{productId:'',quantity:null,amount:''}},
 {key:'guarantees',title:'تضامین نزد شرکت',icon:ShieldCheck,empty:{kind:'',reference:'',amount:'',until:''}}
];
const numeric=(s:string)=>latinDigits(s).replace(/[,٬\s]/g,'');
const fmt=(v:any)=>v===''||v==null?'':BigInt(v).toLocaleString('fa-IR');
const sum=(list:any[],key:string)=>list.reduce((s:bigint,r:any)=>s+BigInt(r[key]||0),BigInt(0));
const options=(o:Record<string,string>)=>Object.entries(o).map(([v,t])=><option key={v} value={v}>{t}</option>);
type Props={onOrder?:(id:string)=>void;data:any;focus:string;run:(b:any,feedback?:Feedback)=>Promise<void|SendResult>};
export function SalesCutover({data,focus,run,onOrder}:Props){
 const buyers=data.agents.filter((a:any)=>a.canOperate!==false&&a.data.active!==false&&['representative','reseller','branch'].includes(a.data.kind));
 const [id,choose]=useState(data.roles.agent?buyers[0]?.id:focus);
 const buyer=buyers.find((a:any)=>a.id===id);
 const record=data.cutovers?.find((x:any)=>x.data.agentId===id);
 const [dirty,setDirty]=useState(false);
 const change=(value:string)=>{if(value===id)return;if(!dirty||window.confirm('تغییرات ذخیره نشده است. از این پرونده خارج می‌شوید؟')){choose(value);setDirty(false)}};
 return <section className="sales-cutover">
 <div className="sc-top"><span>{data.roles.agent?'حساب خریدار':data.roles.finance?'کارشناس حسابداری فروش':data.roles.manager?'مدیر فروش':homeSalesTitle}</span><h2>{data.roles.agent?'تطبیق سوابق من':'انتقال سوابق خریداران'}</h2></div>
 {!data.roles.agent&&<BuyerSelect value={id||''} onChange={change} choices={buyers.map((a:any)=>({id:a.id,name:a.data.name,detail:[a.data.kind==='branch'?'شعبه':a.data.kind==='reseller'?'عامل فروش':'نماینده',a.data.city].join(' · ')}))}/>}
 {!data.roles.agent&&(buyer?<button type="button" className="btn" onClick={()=>change('')}>بازگشت به فهرست</button>:<CutoverOverview data={data} buyers={buyers} choose={change}/>)}
 {buyer?<Entry onOrder={onOrder} key={id+':'+record?.revision} data={data} buyer={buyer} record={record} run={run} dirty={setDirty}/>:<p className="notice">{data.roles.agent?'پرونده‌ای در دسترس نیست.':'برای ثبت یا ادامه کار، خریدار را انتخاب کنید.'}</p>}
 </section>
}

function Entry({data,buyer,record,run,dirty,onOrder}:{onOrder?:Props['onOrder'];data:any;buyer:any;record:any;run:Props['run'];dirty:(value:boolean)=>void}){
 const [editingLine,lockLine]=useState<number|null>(null);
 const saved=record?.data,role=data.roles;
 const edit=!role.agent&&role.staff&&(!saved||['draft','returned'].includes(saved.state));
 const finance=!role.agent&&role.finance&&saved?.state==='finance',review=role.agent&&saved?.state==='buyer';
 const [form,set]=useState<any>(()=>Object.fromEntries([['asOf',saved?.asOf||data.today],['comment',saved?.comment||''],...sections.map(s=>[s.key,saved?.[s.key]?.length?saved[s.key]:edit&&(buyer.data.kind!=='branch'||s.key==='guarantees')?[s.empty]:[]])]));
 const [balanceConfirmed,confirmBalance]=useState(false);
 const [checked,markCheck]=useState<Record<number,boolean>>({});
 const [decisions,decide]=useState<string[]>(()=>Array(saved?.guarantees?.length||0).fill(''));
 const [error,warn]=useState(''),[busy,wait]=useState(false),[notes,note]=useState(''),[amount,amountSet]=useState(''),[side,sideSet]=useState('debt'),[sheet,paste]=useState('');
 const [phase,setPhase]=useState<SendResult['phase']|'sending'|'checking'|''>('');
 // Entry is keyed by buyer and revision. Keep a single operation ID for retries of that agreement.
 const [attempt]=useState(()=>({locked:false,id:''}));
 if(!saved&&!edit)return <p className="notice">هنوز سوابقی برای تطبیق ارسال نشده است.</p>;
 const change=(k:string,v:any)=>{dirty(true);set({...form,[k]:v});warn('')};
 const rows=(key:string)=>form[key].filter((r:any)=>Object.entries(r).some(([k,v])=>!(k==='kind'&&key==='balances')&&v!==''&&v!=null));
 const balances=rows('balances'),amountOf=(kind:string)=>sum(balances.filter((r:any)=>r.kind===kind),'amount');
 const linkedAmount=sum(balances.flatMap((x:any)=>x.checks||[]),'amount');
 const uncovered=amountOf('debt')-linkedAmount;
 const net=amountOf('debt')-amountOf('credit'),gap=net-(side==='credit'?-BigInt(1):BigInt(1))*BigInt(amount||0);
 const openChecks=finance?balances.flatMap((r:any,i:number)=>r.kind==='check'
  ?[{...r,source:'چک مستقل · ردیف '+fmt(i+1)}]
  :(r.checks||[]).map((c:any)=>({...c,source:'بدهی ردیف '+fmt(i+1)}))):[];
 const reviewedChecks=openChecks.map((_:unknown,i:number)=>checked[i]===true);
 const registryChecks=decisions.map((v,i)=>form.guarantees[i].kind==='check'&&v==='approve');
 const commitments=rows('orders');
 const missing=commitments.some((x:any)=>!BigInt(x.unitPrice||0)||x.termDays==null||x.termDays>3650);
 const totalValue=commitments.reduce((v:bigint,x:any)=>v+BigInt(x.quantity||0)*BigInt(x.unitPrice||0),BigInt(0));
 const start=form.asOf?solarToIso(solarParts(form.asOf).year,1,1):'';
 const targets=(data.targets||[]).filter((t:any)=>start&&t.data.agentId===buyer.id&&t.data.state==='active'&&t.data.start<=start&&t.data.end>=form.asOf);
 const matched=amount!==''&&gap===BigInt(0);
 const balanceReady=matched&&balanceConfirmed;
 const checkLeft=reviewedChecks.filter((v:boolean)=>!v).length;
 const guaranteeLeft=decisions.filter(v=>!v).length;
 const ready=balanceReady&&!checkLeft&&!guaranteeLeft&&!missing;
 const netLabel=fmt(net<BigInt(0)?-net:net)+' ریال '+(net<BigInt(0)?'بستانکار':net>BigInt(0)?'بدهکار':'تسویه');
 const progress=[
  {id:'balance',done:balanceReady,title:balanceReady?'مانده تأیید شد':!amount?'مانده را وارد کنید':!matched?'اختلاف مانده':'تیک تأیید مانده'},
  {id:'checks',done:!checkLeft,title:checkLeft?fmt(checkLeft)+' چک بررسی نشده':openChecks.length?'چک‌ها بررسی شدند':'چک باز ندارد'},
  {id:'guarantees',done:!guaranteeLeft,title:guaranteeLeft?fmt(guaranteeLeft)+' تضمین بررسی نشده':decisions.length?'تضامین بررسی شدند':'تضمین ندارد'},
  ...(missing?[{id:'orders',done:false,title:'شرایط ناقص · برگشت به فروش'}]:[])
 ];
 const jump=(id:string)=>{
  const panel=document.getElementById('sc-'+id);
  const target=panel?.querySelector<HTMLElement>('[data-pending="true"]')||panel;
  target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});
 };
 const checklist=<div className="sc-progress">{progress.map(({id,done,title})=>
  <button type="button" className={done?'done':'pending'} key={id} onClick={()=>jump(id)}>
   {done?<CheckCircle2 size={17}/>:<CircleAlert size={17}/>}{title}<ArrowLeft size={15}/>
  </button>)}</div>;
 const touch=()=>{dirty(true);warn('')};
 const submit=async(decision:string)=>{
  if(attempt.locked||busy||decision==='approve'&&!ready)return;
  warn('');
  if(decision==='return'&&!notes.trim()){warn('شرح مغایرت را بنویسید.');return}
  if(edit&&sheet.trim()){warn('ابتدا ردیف‌های اکسل را اضافه یا پاک کنید.');return}
  if(decision==='submit'){
   const seen=new Set<string>();
   for(const row of balances){
    for(const c of row.checks||[]){
     const ref=numeric(c.reference).toLowerCase();
     if(!ref||!c.due||!BigInt(c.amount||0)){warn('شماره، مبلغ و سررسید هر چک را کامل کنید.');return}
     if(seen.has(ref)){warn('شماره چک یا شناسه صیادی تکراری است.');return}
     seen.add(ref);
    }
    if(sum(row.checks||[],'amount')>BigInt(row.amount||0)){warn('جمع چک‌ها از مبلغ بدهی بیشتر است.');return}
   }
  }
  if(decision==='submit'&&missing){warn('برای هر تعهد قیمت توافقی و مهلت تسویه از صفر تا ۳۶۵۰ روز وارد کنید.');return}
  const payload=edit?{asOf:form.asOf,comment:form.comment,...Object.fromEntries(sections.map(s=>[s.key,rows(s.key)]))}:decision==='approve'?{side,amount,balanceConfirmed,reviewedChecks,guaranteeDecisions:decisions,registryChecks}:decision==='return'?{notes}:{};
  wait(true);
  const agree=review&&decision==='agree';
  if(agree)attempt.locked=true;
  try{
   if(agree){
    const checkOnly=phase==='unknown';
    setPhase(checkOnly?'checking':'sending');
    attempt.id||=crypto.randomUUID();
    const result=await run({id:attempt.id,mode:'cutover',agentId:buyer.id,revision:record.revision,decision,confirmed:true},
     {checkOnly,checking:()=>setPhase('checking')});
    if(result){setPhase(result.phase);warn(result.message);return}
   }else{
    await run({id:crypto.randomUUID(),mode:'cutover',agentId:buyer.id,revision:record?.revision||0,decision,confirmed:true,...payload});
   }
   dirty(false);
  }catch(e:any){
   if(review&&decision==='agree'){setPhase('unknown');warn('نتیجهٔ ارسال مشخص نیست. وضعیت را بررسی کنید.')}
   else warn(e.message);
  }finally{attempt.locked=false;wait(false)}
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
 {saved?.acceptedAt&&<p className="notice">خریدار در {role.agent?formatDateTime(saved.acceptedAt):formatDate(saved.acceptedAt.slice(0,10))} سوابق را تأیید کرد. {saved.state==='finance'?'ثبت قطعی حساب در انتظار تطبیق مالی است.':''}</p>}
 {saved?.reason&&<p className="notice">شرح مغایرت ‌ {saved.reason}</p>}
 {finance&&<div className="sc-review">
  <section className="flow-card" id="sc-balance" tabIndex={-1}>
   <div className="sc-head"><h3>۱. تطبیق مانده حساب</h3><span>تا پایان {formatDate(form.asOf)}</span></div>
   {checklist}
   <div className="sc-balance-grid">
    <div>مانده اعلام‌شده<strong>{netLabel}</strong></div>
    <label className="field">ماهیت مانده<select disabled={busy} value={side} onChange={e=>{sideSet(e.target.value);confirmBalance(false);touch()}}><option value="debt">بدهکار</option><option value="credit">بستانکار</option></select></label>
    <label className="field">مانده در سیستم قبلی (ریال)<input disabled={busy} data-pending={!matched} dir="ltr" inputMode="numeric" placeholder="مبلغ حسابداری" value={fmt(amount)} onChange={e=>{const v=numeric(e.target.value);if(/^\d{0,18}$/.test(v)){amountSet(v);confirmBalance(false);touch()}}}/></label>
    <div aria-live="polite">اختلاف<strong className={matched?'done':'pending'}>{!amount?'در انتظار مبلغ':matched?'صفر · مانده تطبیق دارد':fmt(gap<BigInt(0)?-gap:gap)+' ریال'}</strong></div>
   </div>
   <p>مانده، جمع بدهی‌ها منهای بستانکاری‌هاست. چک‌های وصول‌نشده از بدهی کم نمی‌شوند.</p>
   <label className="sc-option"><input type="checkbox" disabled={busy||!matched} data-pending={matched&&!balanceReady} checked={balanceConfirmed} onChange={e=>{confirmBalance(e.target.checked);touch()}}/>ماندهٔ {netLabel} را با حسابداری تطبیق دادم و تأیید می‌کنم.</label>
  </section>
  <section className="flow-card" id="sc-checks" tabIndex={-1}>
   <h3>۲. چک‌های باز · {fmt(openChecks.length)} فقره</h3>
   {!openChecks.length&&<p>چک بازی برای بررسی ثبت نشده است.</p>}
   {openChecks.map((c:any,i:number)=><div className="sc-review-line" data-pending={!checked[i]} tabIndex={-1} key={i}>
    <div className="sc-head"><strong>{c.source}</strong><span>{checked[i]?'بررسی شد':'در انتظار بررسی'}</span></div>
    <div className="sc-facts"><span>{c.reference?<>شماره چک <bdi>{c.reference}</bdi></>:'شماره چک در سابقه ثبت نشده'}</span><strong>{fmt(c.amount)} ریال</strong><span>سررسید {formatDate(c.due)}</span></div>
    <label className="sc-option"><input type="checkbox" disabled={busy} checked={!!checked[i]} onChange={e=>{markCheck({...checked,[i]:e.target.checked});touch()}}/>مشخصات چک باز را با حسابداری بررسی کردم.</label>
   </div>)}
  </section>
  <section className="flow-card" id="sc-guarantees" tabIndex={-1}>
   <h3>۳. تضامین نزد شرکت · {fmt(decisions.length)} سند</h3>
   {!decisions.length&&<p>تضمینی برای بررسی ثبت نشده است.</p>}
   {form.guarantees.map((g:any,i:number)=>{
    const expired=!cutoverDateAllows(g,data.today),check=g.kind==='check';
    const option=(value:string,title:string)=><label className="sc-option"><input type="radio" name={'sc-guarantee-'+i} disabled={busy||expired&&value==='approve'} checked={decisions[i]===value} onChange={()=>{decide(decisions.map((v,j)=>j===i?value:v));touch()}}/>{title}</label>;
    return <div key={i} className="sc-review-line" data-pending={!decisions[i]} tabIndex={-1}>
     <div className="sc-head"><strong>{security[g.kind]} · <bdi>{g.reference}</bdi></strong><span>{!decisions[i]?'در انتظار بررسی':decisions[i]==='approve'?'در اعتبار خرید منظور می‌شود':'خارج از اعتبار خرید'}</span></div>
     <div className="sc-facts"><strong>{fmt(g.amount)} ریال</strong><span>{check?'تاریخ چک':'پایان اعتبار'} {formatDate(g.until)} {expired?'· منقضی شده':''}</span></div>
     {check&&<p>وضعیت چک را در سامانه بررسی کنید. استعلام خودکار انجام نمی‌شود.</p>}
     {option('approve',check?'بررسی کردم که «بابت ضمانت» ثبت نشده است. مبلغ چک در اعتبار خرید منظور شود.':'تا پایان اعتبار در اعتبار خرید منظور شود.')}
     {check&&option('registered','«بابت ضمانت» ثبت شده است. در اعتبار خرید منظور نشود.')}
     {option('exclude',check?'به دلیل دیگر، بدون افزایش اعتبار':'بدون افزایش اعتبار')}
    </div>
   })}
  </section>
  <div className="sc-head"><h3>جزئیات سوابق خریدار</h3><button type="button" className="btn" onClick={()=>jump('decision')}>رفتن به تصمیم نهایی</button></div>
 </div>}
 {sections.filter(s=>!finance||s.key!=='guarantees').filter(s=>buyer.data.kind!=='branch'||s.key==='guarantees'||saved?.[s.key]?.length).map(({key,title,icon:Icon,empty})=><section className="flow-card" key={key} id={finance?'sc-'+key:undefined} tabIndex={finance?-1:undefined}>
 <div className="sc-head"><h3><Icon size={19}/> {title}</h3>{edit&&<button type="button" className="btn" onClick={()=>change(key,[...form[key],empty])}><Plus size={16}/>افزودن ردیف</button>}</div>
 {!form[key].length&&<p>موردی ثبت نشده است.</p>}
 {form[key].map((r:any,i:number)=>{
  const update=(k:string,v:any)=>change(key,form[key].map((x:any,index:number)=>i===index?{...x,[k]:k==='checks'&&!v.length?undefined:v}:x));
  const checks:any[]=r.checks||[];
  const left=BigInt(r.amount||0)-sum(checks,'amount');
  const updateCheck=(index:number,k:string,v:string)=>update('checks',checks.map((c,j)=>j===index?{...c,[k]:v}:c));
  const field=(k:string,label:string,type='text',list?:Record<string,string>)=>{
   if(k==='productId'&&edit)return <ProductSelect title={label} products={data.products} value={r[k]} onChange={v=>update(k,v)}/>;
   const value=r[k],num=type==='money'||type==='count';
   const display=list?list[value]:type==='date'?value&&formatDate(value):num?fmt(value):value;
   if(!edit)return <div className="field">{label}<strong>{display||'—'}</strong></div>;
   if(type==='date')return <SolarDate label={label} value={value||''} onChange={v=>update(k,v)}/>;
   return <label className="field">{label}{list?<select disabled={key==='balances'&&k==='kind'&&checks.length>0} value={value} onChange={e=>update(k,e.target.value)}><option value="">انتخاب کنید</option>{options(list)}</select>:<input inputMode={num?'numeric':'text'} dir={num?'ltr':'rtl'} value={num?fmt(value):value} onChange={e=>{
    if(!num)return update(k,e.target.value);
    const v=numeric(e.target.value);if(/^\d*$/.test(v)&&v.length<=(type==='count'?7:18))update(k,type==='count'?(v?Number(v):null):v);
   }}/> }</label>;
  };
  return <div key={i} className="sc-row">
   {['orders','purchases'].includes(key)&&field('productId','محصول و مدل','select',Object.fromEntries(data.products.map((p:any)=>[p.id,[...new Set([p.name,p.model].filter(Boolean))].join(' · ')])))}
   {key==='orders'&&<>{field('quantity','تعداد تحویل‌نشده','count')}{field('unitPrice','قیمت نهایی هر دستگاه (ریال)','money')}{field('termDays','مهلت از ارسال (روز، صفر برای نقدی)','count')}{(edit||r.terms)&&field('terms','توضیحات تسویه (اختیاری)')}<div className="field">ارزش تعهد (ریال)<strong>{r.unitPrice&&r.quantity?fmt(BigInt(r.unitPrice)*BigInt(r.quantity)):'—'}</strong></div></>}
   {key==='orders'&&<CutoverPlan data={data} record={record} edit={edit} index={i} line={r}
    change={steps=>update('schedule',steps)} run={async body=>{await run(body)}} locked={editingLine!==null&&editingLine!==i}
    dirty={value=>{lockLine(value?i:null);dirty(value)}} onOrder={onOrder}/>}
   {key==='balances'&&<>{field('kind','نوع مانده','select',kinds)}{field('amount',r.kind==='check'?'مبلغ چک (ریال)':'مانده (ریال)','money')}{field('due',r.kind==='credit'?'سررسید (اختیاری)':'سررسید','date')}</>}
   {key==='purchases'&&<>{field('quantity','تعداد خالص خرید امسال','count')}{field('amount','مبلغ خالص خرید امسال (ریال)','money')}</>}
   {key==='guarantees'&&<>{field('kind','نوع تضمین','select',security)}{field('reference','شماره سند')}{field('amount','مبلغ تضمین (ریال)','money')}{field('until',r.kind==='check'?'تاریخ چک':'پایان اعتبار','date')}</>}
   {key==='guarantees'&&saved?.state==='approved'&&<span>{cutoverCountsForCredit(r,data.today)?'در اعتبار خرید منظور شده':'خارج از اعتبار خرید'}</span>}
   {edit&&<button className="btn" type="button" aria-label={'حذف ردیف '+(i+1)+' '+title} onClick={()=>change(key,form[key].filter((_:any,j:number)=>i!==j))}><Trash2 size={16}/></button>}
   {key==='balances'&&r.kind==='debt'&&<div style={{gridColumn:'1 / -1'}}>
    <div className="sc-head">
     <strong>چک‌های بدهی ردیف {(i+1).toLocaleString('fa-IR')}</strong>
     {edit&&<button type="button" className="btn" onClick={()=>update('checks',[...checks,{reference:'',amount:'',due:''}])}><Plus size={16}/>افزودن چک</button>}
    </div>
    {checks.map((c,j)=><div className="sc-row" key={j}>
     {edit?<><label className="field">شماره چک یا شناسه صیادی<input dir="ltr" maxLength={64} value={c.reference} onChange={e=>updateCheck(j,'reference',latinDigits(e.target.value))}/></label>
      <label className="field">مبلغ چک (ریال)<input dir="ltr" inputMode="numeric" value={fmt(c.amount)} onChange={e=>{const v=numeric(e.target.value);if(/^[0-9]{0,18}$/.test(v))updateCheck(j,'amount',v)}}/></label>
      <SolarDate label="سررسید چک" value={c.due} onChange={v=>updateCheck(j,'due',v)}/>
      <button className="btn" type="button" aria-label={'حذف چک '+(j+1)} onClick={()=>update('checks',checks.filter((_,idx)=>idx!==j))}><Trash2 size={16}/>حذف چک</button>
     </>:<><span>شماره چک یا شناسه صیادی <bdi>{c.reference}</bdi></span><span>{fmt(c.amount)} ریال</span><span>سررسید {formatDate(c.due)}</span></>}
    </div>)}
    {checks.length>0&&<div className={left<BigInt(0)?'notice error':'notice'} aria-live="polite">
     در جریان وصول {fmt(sum(checks,'amount'))} ریال · {left<BigInt(0)?'مازاد بر بدهی '+fmt(-left):'مانده بدون چک '+fmt(left)} ریال
    </div>}
   </div>}
  </div>
 })}
 {key==='orders'&&commitments.length>0&&<div className="notice" aria-live="polite">
 {missing?'قیمت یا مهلت تسویه کامل نیست.' : <>ارزش کل تعهدات ارسال ‌ {fmt(totalValue)} ریال · جدا از مانده حساب</>}
 {!edit&&missing&&saved?.state!=='approved'&&' برای تکمیل به فروش برگردانید.'}
 {!missing&&<p>با خروج هر محموله فقط برای تعداد ارسال‌شده با قیمت توافقی فاکتور صادر می‌شود.</p>}
 </div>}
 {edit&&key==='purchases'&&<details><summary>چسباندن از اکسل</summary><label className="field">مدل، تعداد خالص، مبلغ خالص به ریال (سه ستون بدون سربرگ)<textarea value={sheet} onChange={e=>paste(e.target.value)}/></label><button type="button" disabled={!sheet.trim()} className="btn" onClick={importRows}>افزودن ردیف‌ها</button></details>}
 </section>)}
 {edit?<label className="field">توضیحات کارشناس (اختیاری)<textarea value={form.comment} onChange={e=>change('comment',e.target.value)}/></label>:<p>{form.comment}</p>}
 <div className="notice" aria-live="polite">
 مانده ارسال {fmt(sum(form.orders,'quantity'))} دستگاه · {net<BigInt(0)?'بستانکاری':'بدهی'} {fmt(net<BigInt(0)?-net:net)} ریال · چک وصول‌نشده {fmt(amountOf('check')+linkedAmount)} ریال
 {linkedAmount>BigInt(0)&&uncovered>=BigInt(0)&&<> · مانده بدون چک مرتبط {fmt(uncovered)} ریال</>}
 {amountOf('check')>BigInt(0)&&<p>چک‌های مستقل به مبلغ {fmt(amountOf('check'))} ریال به بدهی مشخصی وصل نیستند. آن‌ها را دوباره زیر بدهی ثبت نکنید.</p>}
 {!finance&&<p>چک را زیر بدهی مربوط ثبت کنید. تا زمان وصول، مبلغ چک از بدهی کسر نمی‌شود.</p>}
 <br/>خرید خالص امسال {fmt(sum(form.purchases,'quantity'))} دستگاه · {fmt(sum(form.purchases,'amount'))} ریال · {finance?
  <>تضمین منظورشده در اعتبار خرید {fmt(sum(form.guarantees.filter((g:any,i:number)=>decisions[i]==='approve'&&cutoverDateAllows(g,data.today)),'amount'))} ریال{guaranteeLeft>0?' · بررسی ناتمام':''}</>:
  <>تضمین معتبر {fmt(sum(form.guarantees.filter((g:any)=>g.kind!=='check'?g.until>=form.asOf:
   saved?.state==='approved'?cutoverCountsForCredit(g,data.today):!!g.until),'amount'))} ریال</>}
 </div>
 {targets.map((t:any)=>{
  const lines=rows('purchases').filter((p:any)=>!t.data.productIds.length||t.data.productIds.includes(p.productId));
  const progress=BigInt(t.progress.progress)+(saved?.state==='approved'?BigInt(0):sum(lines,t.data.basis==='units'?'quantity':'amount'));
  const goal=BigInt(t.data.tiers.at(-1)?.threshold||0);
  return goal>BigInt(0)?<p key={t.id}>{t.data.title} · تحقق بالاترین پله {saved?.state==='approved'?'':'پس از انتقال'} ‌ {(Number(progress*BigInt(1000)/goal)/10).toLocaleString('fa-IR')}٪</p>:null;
 })}
 {finance&&<section className="flow-card sc-review" id="sc-decision" tabIndex={-1}>
  <h3>تصمیم نهایی</h3>
  {checklist}
  <p aria-live="polite">{ready?'با تأیید نهایی، ماندهٔ '+netLabel+' و سوابق این پرونده ثبت می‌شود.':missing?'برای تکمیل قیمت یا مهلت تسویه، پرونده را با توضیح به فروش برگردانید.':'برای ادامه، مورد زرد را انتخاب کنید. اگر مغایرتی وجود دارد، با توضیح به فروش برگردانید.'}</p>
 </section>}
 {(review||finance)&&<label className="field">شرح مغایرت در صورت برگشت<textarea value={notes} onChange={e=>{note(e.target.value);if(finance)touch()}}/></label>}
 {error&&<p className="error" role="alert" style={review&&phase?{color:'#942d22',background:'#fff4f1',padding:'8px 12px',borderRadius:10,marginTop:10}:undefined}>{error}</p>}
 {review&&phase==='checking'&&<p className="notice" role="status">در حال بررسی نتیجه با هم‌نفس هستیم. نیازی به ارسال مجدد نیست.</p>}
 {role.agent&&saved?.state==='finance'&&saved.acceptedAt&&<div className="notice" role="status" style={{marginTop:12,background:'#e7f7ef',borderColor:'#9bd8b7',color:'#10563b'}}>
  <div className="sc-head"><strong>ارسال به مالی ثبت شد</strong><span>{formatDateTime(saved.acceptedAt)} به وقت تهران</span></div>
  <div>پرونده در انتظار تطبیق مالی است. نیازی به ارسال مجدد نیست.</div>
 </div>}
 <div className="sc-actions">
 {edit&&<><button type="button" className="btn" disabled={busy} onClick={()=>submit('draft')}>ذخیره پیش‌نویس</button><button type="button" className="btn primary" disabled={busy} onClick={()=>submit('submit')}>ارسال برای تطبیق با خریدار</button></>}
 {(review||finance)&&<button type="button" className="btn" disabled={busy||phase==='unknown'||phase==='changed'} onClick={()=>submit('return')}>برگشت برای اصلاح</button>}
 {review&&<button type="button" className="btn primary" aria-live="polite" disabled={busy||missing||phase==='changed'} onClick={()=>submit('agree')}
  ref={node=>{if(node&&phase&&phase!=='sending')node.scrollIntoView({block:'nearest'})}}>
  {phase==='sending'?'در حال ارسال به مالی…':phase==='checking'?'در حال بررسی نتیجه…':phase==='unknown'?'بررسی نتیجه ارسال':phase==='retry'?'تلاش مجدد برای ارسال':phase==='changed'?'پرونده تغییر کرده است':'تأیید و ارسال به مالی'}
 </button>}
 {finance&&<button type="button" className="btn primary" disabled={busy||!ready} onClick={()=>submit('approve')}>تأیید نهایی و انتقال سوابق</button>}
 </div>
 </div>
}

export function BuyerFinancialProfile({account,orders,record,today,productName}:any){
 if(!account)return null;
 const approved=record?.state==='approved'?record:null;
 const period=solarParts(today),start=solarToIso(period.year,1,1);
 const opening=approved?.start===start?sum(approved.purchases,'amount'):BigInt(0);
 const invoices=account.invoices.filter((r:any)=>!r.data.openingId&&r.data.day>=start&&r.data.day<=today);
 const credits=account.returns.filter((r:any)=>r.data.state==='credited'&&invoices.some((i:any)=>i.id===r.data.invoiceId));
 const net=(list:any[])=>list.reduce((v:bigint,r:any)=>v+BigInt(r.data.amount)-sum(credits.filter((c:any)=>c.data.invoiceId===r.id).map((c:any)=>c.data),'amount'),BigInt(0));
 const pending=orders.filter((o:any)=>o.data.invoiceOnDispatch&&!o.data.partnerAllocation&&o.data.state==='approved'&&o.data.lines[0].quantity>o.data.invoicedQuantity).map((o:any)=>{
  const l=o.data.lines[0],qty=l.quantity-o.data.invoicedQuantity;
  return {id:o.id,productId:l.productId,qty,price:l.unitPrice,amount:BigInt(qty)*BigInt(l.unitPrice),days:o.data.termDays};
 });
 const balance=BigInt(account.balance),cash=(x:any)=>fmt(x)+' ریال';
 const payments=account.payments.filter((r:any)=>r.data.state==='cleared'&&!r.data.openingId&&r.data.day>=start&&r.data.day<=today);
 const months=Array.from({length:period.month},(_,i)=>{
  const month=i+1,inMonth=(r:any)=>solarParts(r.data.day).month===month;
  return {day:solarToIso(period.year,month,1),sales:net(invoices.filter(inMonth)),paid:sum(payments.filter(inMonth).map((r:any)=>r.data),'amount')};
 });
 const peak=months.reduce((v,m)=>[m.sales,m.paid].reduce((a,b)=>a>b?a:b,v),BigInt(1));
 return <section className="sales-partner-section">
 <h4>شناسنامه مالی · {formatDate(today)}</h4>
 <dl className="sales-partner-metrics">{[
  [balance<0?'بستانکاری فعلی':'بدهی فعلی',balance<0?-balance:balance],['خرید خالص امسال',opening+net(invoices)],
  ['ارزش تعهدات انتقالی ارسال‌نشده',sum(pending,'amount')],['معوق',account.overdue],['چک وصول‌نشده',account.uncollectedChecks],['اعتبار قابل استفاده',account.securedCredit?.available]
 ].map(([label,v])=><div key={label}><dt>{label}</dt><dd>{v==null?'—':cash(v)}</dd></div>)}</dl>
 {approved&&<p>تطبیق تا {formatDate(approved.asOf)} · مانده تأییدشده {cash(BigInt(approved.verifiedNet)<0?-BigInt(approved.verifiedNet):approved.verifiedNet)} {BigInt(approved.verifiedNet)<0?'بستانکار':'بدهکار'}</p>}
 {pending.map((r:any)=><p key={r.id}>{productName(r.productId)} · {fmt(r.qty)} دستگاه × {cash(r.price)} · {r.days?fmt(r.days)+' روز پس از ارسال':'نقدی'} · {cash(r.amount)}</p>)}
 {orders.some((o:any)=>o.data.deliveryOnly)&&<p>تعهدات قدیمی بدون قیمت در جمع ارزش تعهدات منظور نشده‌اند.</p>}
 <details><summary>خرید و پرداخت ماهانه در هم‌نفس</summary>
 {opening>0&&<p>خرید تجمیعی پیش از انتقال {cash(opening)} · بدون تفکیک ماهانه</p>}
 {months.filter(m=>m.sales||m.paid).map(m=><div key={m.day}><strong>{formatDate(m.day).slice(0,7)}</strong>
 <div>خرید خالص {cash(m.sales)} <progress aria-label="خرید خالص" max={10000} value={Number(m.sales*BigInt(10000)/peak)}/></div>
 <div>پرداخت قطعی {cash(m.paid)} <progress aria-label="پرداخت قطعی" max={10000} value={Number(m.paid*BigInt(10000)/peak)}/></div></div>)}
 {!invoices.length&&!payments.length&&<p>گردش جدیدی ثبت نشده است.</p>}</details>
 </section>
}
