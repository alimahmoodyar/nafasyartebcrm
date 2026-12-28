'use client';
import {useState} from 'react';
import {Package, Search, RefreshCw, Trash2} from 'lucide-react';
import {NumberInput} from './number-input';
import {ProductThumbnail} from './material-thumbnail';
import {searchMaterials} from './material-select';
import './representative-pickers.css';

type Destination={id:string;title:string;number?:string;iban?:string;cardNumber?:string};
export function DestinationPicker({accounts,value,onChange,assigned,pending,error,busy,refresh,request}:{
 accounts:Destination[];value:string;onChange:(id:string)=>void;assigned:boolean;pending:boolean;
 error:string;busy:boolean;refresh:()=>void;request?:(()=>void)
}){
 return <section className="wide rep-dest" aria-label="حساب مقصد شرکت">
  <div className="rep-dest-title"><strong>حساب مقصد شرکت</strong>
   <button type="button" className="btn" disabled={busy} onClick={refresh}><RefreshCw size={15}/>{error?'تلاش دوباره':'تازه‌سازی حساب‌ها'}</button>
  </div>
  {error?<p role="alert">{error}</p>:accounts.length?<fieldset className="rep-dest-list">
   <legend>{accounts.length===1?'تنها حساب مجاز انتخاب شد.':'حسابی را انتخاب کنید که وجه را به آن واریز کرده‌اید.'}</legend>
   {accounts.map(account=><label key={account.id} className={account.id===value?'is-chosen':''}>
    {accounts.length>1&&<input type="radio" name="salesDestination" required checked={value===account.id} disabled={busy}
     onChange={()=>onChange(account.id)}/>}
    <span><strong>{account.title}</strong>
     {account.number&&<span>شماره حساب <bdi>{account.number}</bdi></span>}
     {account.iban&&<span>شبا <bdi>{account.iban}</bdi></span>}
     {account.cardNumber&&<span>شماره کارت <bdi>{account.cardNumber}</bdi></span>}
    </span>
   </label>)}
  </fieldset>:<>
   <p role="status">{assigned?'حساب تعیین‌شده در فهرست حساب‌های قابل واریز نیست.':'برای این خریدار حساب مقصدی تعیین نشده است.'}</p>
   {pending?<p role="status">درخواست در فهرست مالی فروش ثبت شده است. پس از تخصیص، حساب‌ها را تازه کنید.</p>:
    request?<button type="button" className="btn primary" disabled={busy} onClick={request}>درخواست تعیین حساب از مالی</button>:
    <p>مالی فروش می‌تواند از «تطبیق بانکی فروش» حساب مقصد را بررسی کند.</p>}
  </>}
 </section>;
}

type Item={productId:string;quantity:number|''};
type Product={id:string;code:string;name:string;model?:string;status?:string;buyerUnitPrice?:string|null};
const n=(v:number)=>v.toLocaleString('fa-IR');
export function RepresentativeCatalog({products,items,onItems,quote,hasPrior,money}:{
 products:Product[];items:Item[];onItems:(items:Item[])=>void;quote:any;hasPrior:(id:string)=>boolean;money:(v:string)=>string
}){
 const [query,setQuery]=useState('');
 const [limit,setLimit]=useState(8);
 const selected=items.filter(i=>i.productId);
 const choices=products.map(p=>({...p,name:[...new Set([p.name,p.model].filter(Boolean))].join(' · ')}));
 const matches=new Set(searchMaterials(choices,query).map(p=>p.id));
 function reason(p:Product){
  if(p.status&&p.status!=='فعال')return 'این محصول برای سفارش فعال نیست.';
  if(p.buyerUnitPrice===null&&!hasPrior(p.id))return 'قیمت فروش برای این محصول در دسترس نیست.';
  const row=selected.find(i=>i.productId===p.id);
  if(!row&&selected.length>=30)return 'حداکثر ۳۰ قلم در هر درخواست مجاز است.';
  if(row&&Number(row.quantity)>=10000)return 'حداکثر تعداد این محصول ۱۰٬۰۰۰ دستگاه است.';
  return '';
 }
 function update(id:string,quantity:Item['quantity']){
  const rows=quantity===0?selected.filter(i=>i.productId!==id):selected.some(i=>i.productId===id)
   ?selected.map(i=>i.productId===id?{...i,quantity}:i):[...selected,{productId:id,quantity}];
  onItems(rows.length?rows:[{productId:'',quantity:1}]);
 }
 function add(p:Product){
  if(!reason(p))update(p.id,Number(selected.find(i=>i.productId===p.id)?.quantity||0)+1);
 }
 const results=choices.filter(p=>matches.has(p.id));
 const visible=results.slice(0,limit);
 return <section className="rep-products" aria-label="انتخاب محصول">
  <div className="rep-dest-title"><h3>انتخاب محصول</h3><span aria-live="polite">{n(selected.length)} قلم انتخاب شده</span></div>
  <div className="rep-search"><Search size={18}/><input aria-label="محصول" type="search" value={query} placeholder="جست‌وجوی نام، مدل یا کد محصول"
   onChange={event=>{setQuery(event.target.value);setLimit(8)}}
   onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat&&results.length===1)add(results[0])}}}/>
  </div>
  <div className="rep-catalog">
   {visible.map(p=>{
    const row=selected.find(i=>i.productId===p.id),blocked=reason(p);
    return <article key={p.id} className={row?'is-chosen':''}>
     <div className="rep-product-id"><span className="rep-photo"><Package size={22} aria-hidden="true"/><ProductThumbnail productId={p.id} name={p.name}/></span>
      <span><strong>{p.name}</strong>{p.code&&<small>کد <bdi>{p.code}</bdi></small>}</span>
     </div>
     {p.buyerUnitPrice&&<span className="rep-price">قیمت پایه شما <b>{money(p.buyerUnitPrice)}</b></span>}
     {blocked?<small>{blocked}</small>:<button className="btn" type="button" onClick={()=>add(p)} aria-label={'افزودن '+p.name}>
      {row?'یک عدد بیشتر · '+n(Number(row.quantity))+' در سبد':'افزودن به درخواست'}</button>}
    </article>;
   })}
  </div>
  {!results.length&&<p role="status">{query?'محصولی با این مشخصات پیدا نشد. نام، مدل یا کد را بررسی کنید.':'محصولی برای نمایش موجود نیست.'}</p>}
  {results.length>limit&&<button className="btn" type="button" onClick={()=>setLimit(limit+8)}>نمایش بیشتر</button>}
  {!!selected.length&&<h3>اقلام درخواست</h3>}
  {selected.map((item,index)=>{
   const p=choices.find(c=>c.id===item.productId),line=quote?.lines.find((l:any)=>l.productId===item.productId);
   return <div key={item.productId} className="rep-purchase-row">
    <strong>{p?.name||'محصول انتخابی'}</strong>
    <div className="rep-quantity" dir="ltr">
     <button type="button" className="btn" aria-label={'کاهش تعداد '+p?.name} disabled={Number(item.quantity)<=1} onClick={()=>update(item.productId,Number(item.quantity)-1)}>−</button>
     <NumberInput fieldKey="quantity" type="number" aria-label={'تعداد دستگاه ردیف '+n(index+1)} required min={1} max={10000} value={item.quantity} onChange={e=>update(item.productId,e.target.value===''?'':Math.max(1,Math.min(10000,Number(e.target.value))))}/>
     <button type="button" className="btn" aria-label={'افزایش تعداد '+p?.name} disabled={!p||!!reason(p)} onClick={()=>p&&add(p)}>+</button>
    </div>
    {line&&<div className="wide">{quote.commitments&&'بخش روز · '+n(line.quantity)+' دستگاه · '}قیمت واحد پس از تخفیف {n(line.discountBps/100)}٪ · {money(line.unitNet)}
     <strong> · {quote.commitments?'جمع بخش روز':'جمع ردیف'} {money(line.net)}</strong></div>}
    <button className="btn" type="button" onClick={()=>update(item.productId,0)} aria-label={'حذف '+p?.name}><Trash2 size={14}/>حذف ردیف</button>
   </div>;
  })}
 </section>;
}
