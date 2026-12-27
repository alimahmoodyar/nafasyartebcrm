'use client';
import {useState,type ReactNode} from 'react';
import {ShoppingCart,Package,Wallet,Banknote,ShieldCheck,ChartColumn,Files,Undo2,Phone,History} from 'lucide-react';
import {partnerKinds} from '@/lib/sales-network-contract';
import {representativeOrders} from '@/lib/representative-orders';
import {SalesCallsPanel} from './sales-calls-panel';
import {SalesRewards} from './sales-rewards';
import {SalesCutover} from './sales-cutover';
import './home-sales.css';

const tools=[['ثبت سفارش',ShoppingCart],['پیگیری سفارش‌ها',Package],['گردش حساب و بدهی',Wallet],['پرداخت و چک',Banknote],['اعتبار و ضمانت‌ها',ShieldCheck],['عملکرد و پاداش',ChartColumn],['قرارداد و مدارک',Files],['مرجوعی',Undo2],['تماس و پیگیری',Phone],['انتقال سوابق',History]] as const;
const number=(n:number)=>n.toLocaleString('fa-IR');
const money=(n:any)=>n==null?'—':BigInt(n).toLocaleString('fa-IR')+' ریال';
type Props={commission?:Record<string,string>;referralPanel?:(tab:'payments'|'contacts'|'history')=>ReactNode;buyer:any;data:any;sections:Record<string,ReactNode>;original:ReactNode;begin:(mode:string,extra:any)=>void;run:(body:any)=>Promise<void>;navigate:(s:string,t?:string)=>void;track:()=>void};
export function HomeSalesPartner({buyer,data,sections,original,commission,referralPanel,begin,run,navigate,track}:Props){
 const [active,show]=useState(-1),[full,expand]=useState(false);
 const {id,data:d}=buyer;
 const kind=d.kind||'representative',referrer=kind==='referrer',consumer=kind==='end_customer';
 const label=kind==='representative'?'نمایندگی':partnerKinds[kind];
 const choices=referrer?[
  ['پورسانت و تسویه',Wallet,2],['قرارداد و مدارک',Files,6],['تماس و پیگیری',Phone,8],['سوابق اقدامات',History,10]
 ] as const:tools.map(([title,icon],i)=>[consumer&&i===4?'اعتبار خرید':title,icon,i] as const).filter(([, ,i])=>!consumer||i!==9);
 const account=data.accounts.find((x:any)=>x.agentId===id);
 const goals=(data.goals||[]).filter((x:any)=>x.data.agentId===id);
 const goal=goals.find((x:any)=>x.data.start<=data.today&&data.today<=x.data.end);
 const targets=(data.targets||[]).filter((x:any)=>x.data.agentId===id&&x.data.state==='active');
 const orders=data.orders.filter((x:any)=>x.data.agentId===id);
 const summary=representativeOrders(orders,account?[account]:[],data.deliveries||[],'');
 const late=BigInt(account?.overdue||0)>BigInt(0);
 const writable=buyer.canOperate!==false&&d.active!==false;
 const figures=referrer?[
  ['پورسانت وصول‌شده',money(commission?.earned)],['پرداخت‌شده',money(commission?.paid)],
  ['در انتظار تسویه',money(commission?.reserved)],['قابل درخواست',money(commission?.available)]
 ]:[['مانده بدهی',money(account?.debt)],['بدهی معوق',money(account?.overdue)],['اعتبار آزاد',money(account?.securedCredit?.available)],['سفارش باز',number(summary.open.length)],['مانده تحویل',number(summary.remaining)+' دستگاه'],['تحقق هدف',goal?number(goal.progress.achievementBps/100)+'٪':'—']];
 function select(i:number){
  expand(false);show(i);
  if(i===0&&writable&&!late)begin('order',{agentId:id,...(consumer?{salesChannel:'home_consumer'}:{})});
 }
 const button=(mode:string,label:string)=><button type="button" className="btn primary" onClick={()=>begin(mode,{agentId:id,...(consumer&&mode==='order'?{salesChannel:'home_consumer'}:{})})}>{label}</button>;
 const open=<><div className="tools"><button type="button" className="btn" onClick={track}>پیگیری و سوابق همه سفارش‌ها</button></div>
  {!summary.open.length&&<p>سفارش بازی وجود ندارد.</p>}
  {summary.open.map(o=>{const s=summary.byId.get(o.id)!;return <article className="hs-line" key={o.id}><b>{(o.data as any).code}</b><span>{s.remaining?number(s.remaining)+' دستگاه مانده تحویل':'تحویل کامل'}</span><span>{s.outstanding==null?'بدون فاکتور باز':'مانده مالی '+money(s.outstanding)}</span></article>})}</>;
 return <div dir="rtl" className="hs-stack">
  <section className="hs-box hs-stack">
   <div className="tools"><h2>{label} · {d.name}</h2><span className="badge">{d.active?'فعال':'غیرفعال'}</span>{late&&<strong className="hs-late">بدهی معوق</strong>}</div>
   <div>{[d.province,d.city,d.contact,d.mobile,d.phone!==d.mobile?d.phone:''].filter(Boolean).join(' · ')}</div>
   <div className={referrer?'hs-figures hs-commission':'hs-figures'}>{figures.map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
   <div className="tools">
    {!referrer&&writable&&d.active&&<button className="btn primary" type="button" onClick={()=>navigate('sales','sales-view:offers:'+id)}>پیشنهاد قیمت</button>}
    <button className="btn" type="button" aria-expanded={full} onClick={()=>expand(!full)}>{full?'بستن جزئیات':'مشخصات کامل و سوابق همکاری'}</button>
   </div>
   {full&&original}
  </section>
  <div className={referrer?'hs-grid hs-actions hs-commission':'hs-grid hs-actions'}>{choices.map(([title,Icon,i])=><button type="button" aria-pressed={i===(active<0&&referrer?2:active)} key={title} onClick={()=>select(i)}><span><Icon size={18}/></span>{title}</button>)}</div>
  {!full&&<section className="hs-box hs-stack" key={active}>
   <h3>{choices.find(([, ,i])=>i===active)?.[0]||(referrer?'پورسانت و تسویه':'سفارش‌های باز')} · {d.name}</h3>
   {referrer?(active===6?sections.contract:referralPanel?.(active===8?'contacts':active===10?'history':'payments')):
    active<0||active===1?open:!writable&&[0,3,7,8,9].includes(active)?<p>این پرونده برای شما فقط خواندنی است.</p>:
    active===0?late?<div className="tools"><p>ثبت سفارش تا رفع بدهی معوق متوقف است.</p><button className="btn" onClick={()=>show(3)}>پیگیری پرداخت</button></div>:button('order','باز کردن فرم سفارش'):
    active===2?sections.payments:
    active===3?<>{button('payment','اعلام پرداخت یا چک')}<p>چک‌های وصول‌نشده {money(account?.uncollectedChecks)}</p>{account?.payments.map((r:any)=><div className="hs-line" key={r.id}><b>{r.data.method==='check'?'چک':'واریز'} · {r.data.reference}</b>{money(r.data.amount)}</div>)}</>:
    active===4?<>{sections.credit}{!consumer&&sections.guarantees}</>:
    active===5?<>{goals.map((g:any)=><p key={g.id}>{g.data.title} · تحقق {number(g.progress.achievementBps/100)}٪</p>)}{targets.map((t:any)=><p key={t.id}>{t.data.title} · عملکرد {t.data.basis==='units'?number(Number(t.progress.progress))+' دستگاه':money(t.progress.progress)} · تخفیف {number(t.progress.earnedBps/100)}٪</p>)}{!goals.length&&!targets.length&&<p>هدف فعالی تعیین نشده است.</p>}<SalesRewards buyerId={id}/></>:
    active===6?<>{sections.contract}{!consumer&&kind!=='branch'&&sections.identity}</>:
    active===7?<>{button('return_request','درخواست مرجوعی')}{account?.returns.map((r:any)=><button type="button" className="btn" key={r.id} onClick={()=>navigate('sales-returns',r.id)}>مرجوعی · {money(r.data.amount)}</button>)}</>:
    active===8?<SalesCallsPanel buyer={id} company onNavigate={navigate}/>:
    <SalesCutover key={id} focus={id} data={{...data,agents:[buyer]}} run={run}/>}
  </section>}
 </div>
}
