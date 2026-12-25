'use client';
import {useEffect,useRef,useState} from 'react';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {CentralOpening} from './central-opening';
import {LineOpening} from './line-opening';
import {FinishedOpening} from './finished-opening';
import {asciiDigits} from '@/lib/batch-number';

type Warehouse={id:string;name:string;revision:number;line:boolean;receiving:boolean;lineSession?:boolean;centralOpening?:boolean;finishedOpening?:boolean};
type Item={id:string;code:string;name:string;unit:string};
type Count=Item&{quantity:number;serial:string;stockId:string;state:string;origin?:string};
export function PeriodOpening({warehouses,workspace,reload,finishedOnly=false,initiallyOpen=false}:{initiallyOpen?:boolean;warehouses:Warehouse[];finishedOnly?:boolean;workspace:string;reload:()=>Promise<void>}){
 const [wid,setWid]=useState(warehouses.length===1?warehouses[0].id:'');
 const [expanded,toggle]=useState(initiallyOpen);
 const warehouse=warehouses.find(w=>w.id===wid);
 if(initiallyOpen&&warehouses.length===1&&warehouse?.centralOpening)return <CentralOpening key={warehouse.id} warehouse={warehouse} workspace={workspace} reload={reload}/>;
 return <details open={initiallyOpen||undefined} onToggle={e=>{if(e.currentTarget.open)toggle(true)}} className="panel inside" style={{marginBlock:12}}>
  <summary style={{cursor:'pointer',fontWeight:700,...(finishedOnly?{borderRadius:10,padding:14,color:'#fff',background:'#116a54'}:{})}}>{finishedOnly?'ثبت موجودی آغازین محصول نهایی':warehouse?.lineSession?'موجودی اولیه و سریال‌های خط':warehouse?.centralOpening?'موجودی آغازین انبار مرکزی':'ثبت موجودی ابتدای دوره'}</summary>
  {warehouses.length>1&&<label className="field">انبار<select value={wid} onChange={e=>setWid(e.target.value)}><option value="">انتخاب انبار</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
  {!finishedOnly&&warehouse?.centralOpening?(expanded&&<CentralOpening key={warehouse.id} warehouse={warehouse} workspace={workspace} reload={reload}/>):warehouse?.lineSession?(expanded&&<LineOpening key={warehouse.id} warehouse={warehouse} workspace={workspace} reload={reload}/>):warehouse&&<CountForm key={warehouse.id+':'+warehouse.revision} warehouse={warehouse} finishedOnly={finishedOnly} workspace={workspace} reload={reload}/>}
 </details>;
}
function CountForm({warehouse:w,workspace,reload,finishedOnly}:{warehouse:Warehouse;finishedOnly:boolean;workspace:string;reload:()=>Promise<void>}){
 const [kind,setKind]=useState(finishedOnly?'product':'material'),[q,search]=useState(''),[items,list]=useState<Item[]>([]),[item,pick]=useState<Item|null>(null);
 const [value,setValue]=useState(''),[recent,history]=useState<Count[]>([]),[error,warn]=useState(''),[message,notify]=useState(''),[busy,wait]=useState(false),[version,refresh]=useState(0);
 const [confirm,review]=useState(false),operation=useRef({key:'',id:''});
 const product=kind==='product';
 useEffect(()=>{
  if(product&&w.finishedOpening)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({opening:'1',warehouse:w.id,workspace,kind,query:asciiDigits(q.trim())});
    const r=await fetch('/api/warehouse/stock?'+params,{cache:'no-store',signal:controller.signal});
    const d=await r.json() as {items:Item[];recent:Count[];error?:string};
    if(controller.signal.aborted)return;
    if(!r.ok)throw Error(d.error);
    list(d.items);history(d.recent);
    if(q.trim().length>=2&&!d.items.length)warn('قلمی پیدا نشد. نام یا کد را بررسی کنید.');
   }catch{if(!controller.signal.aborted)warn('دریافت اطلاعات انجام نشد. موجودی را تازه کنید.')}
  },300);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[w.id,w.finishedOpening,workspace,kind,product,q,version]);
 function reset(){pick(null);search('');list([]);setValue('');review(false);warn('');notify('')}
 async function submit(){
  if(!item||!confirm||busy)return;
  wait(true);warn('');
  const body={mode:'period_opening',warehouseId:w.id,warehouseRevision:w.revision,kind,itemId:item.id,confirmed:true,...(product?{serial:asciiDigits(value.trim())}:{quantity:asciiDigits(value.trim()).replace('٫','.')})};
  const key=JSON.stringify(body);
  if(operation.current.key!==key)operation.current={key,id:crypto.randomUUID()};
  try{
   const r=await dailyFormFetch('/api/flow?'+new URLSearchParams({workspace}),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:operation.current.id})});
   const d=await r.json() as {saved?:boolean;error?:string};
   if(!r.ok||!d.saved){warn(d.error||'ثبت تأیید نشد.');return}
   reset();notify(item.name+' در '+w.name+' ثبت شد.');refresh(v=>v+1);await reload();
  }catch{warn('پاسخ قطعی نرسید. برای بررسی همان ثبت، دوباره تأیید کنید.')}finally{wait(false)}
 }
 const kindSelector=!finishedOnly&&<label className="field">نوع قلم<select value={kind} onChange={e=>{reset();setKind(e.target.value)}}><option value="material">کالا و قطعه</option><option value="product">محصول نهایی</option></select></label>;
 if(product&&w.finishedOpening)return <>{kindSelector}<FinishedOpening warehouse={w} workspace={workspace} reload={reload}/></>;
 return <fieldset className="flow-fieldset" disabled={busy} style={{minWidth:0,overflowWrap:'anywhere'}}>
  <p><strong>{w.name}</strong> · {w.line?product?'ثبت هر دستگاه با سریال مستقل در موجودی محصول خط. کنترل کیفیت برای تحویل لازم است.':'مجموع هر کد را یک بار وارد کنید. مقدار بلافاصله قابل مصرف است.':w.receiving&&!product?'کالا پس از ثبت وارد قرنطینه می‌شود و برای مصرف به تأیید کیفیت نیاز دارد.':'فقط شمارش ثبت می‌شود و موجودی قابل مصرف تغییر نمی‌کند.'}</p>
  {!confirm&&<div className="formgrid">
   {kindSelector}
   {!item?<label className="field">نام یا کد<input type="search" value={q} placeholder="حداقل دو حرف یا رقم" onChange={e=>{search(e.target.value);list([]);warn('');notify('')}}/></label>:
   <label className="field">{product?'سریال دستگاه':'مقدار کل به '+item.unit}<input inputMode={product?'text':'decimal'} value={value} onChange={e=>setValue(e.target.value)} maxLength={product?100:14}/></label>}
  </div>}
  {!item&&items.map(i=><button type="button" className="btn" key={i.id} style={{whiteSpace:'normal',height:'auto'}} onClick={()=>{pick(i);search('');warn('')}}>{i.name} · {i.code}</button>)}
  {item&&<><p>{item.name} · {item.code} {confirm&&' · '+value+(product?'':' '+item.unit)}</p>
   <div className="tools"><button type="button" className="btn primary" disabled={!value.trim()} onClick={()=>confirm?void submit():review(true)}>{confirm?'تأیید و ثبت نهایی':'بررسی ثبت'}</button>
   <button type="button" className="btn" onClick={()=>confirm?review(false):reset()}>{confirm?'ویرایش':'تغییر قلم'}</button></div></>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="notice">{error}</p>}
  {!!recent.length&&<details><summary>آخرین ثبت‌ها · حداکثر ۲۰ مورد</summary>{recent.map(r=><p key={r.serial||r.code}>{r.name} · {r.serial||r.quantity/1000+' '+r.unit} · {r.origin==='finished_opening'?'موجودی محصول نهایی':r.state==='posted'?r.stockId:r.state==='quarantine'?'ورود به قرنطینه':'شمارش'}</p>)}</details>}
 </fieldset>;
}
