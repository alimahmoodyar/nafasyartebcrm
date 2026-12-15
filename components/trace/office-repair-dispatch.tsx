'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {CameraCodeScanner} from './camera-code-scanner';
import {RefreshButton} from './refresh-button';

type Stock={id:string;code:string;location:string;quantity:number};
type Line={partCode:string;name:string;unit:string;quantity:number;delivered:number;stock:Stock[]};
type Dispatch={supply?:boolean;id:string;revision:number;requestId:string;lines:Line[];partCode:string};
type IssueResult={complete?:boolean;repeated?:boolean};
const formatted=(quantity:number)=>(quantity/1000).toLocaleString('fa-IR');

export function OfficeRepairDispatch({caseId,workspace,onSaved}:{caseId:string;workspace:string;onSaved:()=>void}){
 const url='/api/warehouse/service-repairs?'+new URLSearchParams({case:caseId,...(workspace?{workspace}:{})});
 const [data,setData]=useState<Dispatch|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [part,setPart]=useState(''),[selected,setSelected]=useState(''),[scan,setScan]=useState('');
 const [quantity,setQuantity]=useState(''),[cost,setCost]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const loadSequence=useRef(0),pending=useRef(false),retry=useRef<{fingerprint:string;id:string}|null>(null);
 const line=data?.lines.find(line=>line.partCode===part);
 const stock=selected===''?undefined:line?.stock[Number(selected)];
 const limit=line&&stock?Math.min(line.quantity-line.delivered,stock.quantity):0;

 useEffect(()=>{
  const controller=new AbortController();
  void load(controller.signal);
  return ()=>controller.abort();
 },[url]);

 async function load(signal?:AbortSignal,partCode=''){
  const sequence=++loadSequence.current;
  const isCurrent=()=>!signal?.aborted&&sequence===loadSequence.current;
  setLoading(true);setError('');
  try{
   const query=partCode?'&part='+encodeURIComponent(partCode):'';
   const response=await fetch(url+query,{cache:'no-store',signal}),value=await response.json() as Dispatch&{error?:string};
   if(!isCurrent())return;
   if(!response.ok)throw Error(value.error);
   setData(value);
   choose(value.partCode);
  }catch(error){if(isCurrent()){setData(null);setError((error as Error).message);}}
  finally{if(isCurrent())setLoading(false);}
 }

 function choose(code:string){
  setPart(code);setSelected('');setQuantity('');setScan('');setCost('');setConfirmed(false);
 }

 async function issue(event:FormEvent){
  event.preventDefault();
  if(pending.current||!data||!line||!stock||!confirmed)return;
  pending.current=true;setBusy(true);setError('');
  const details={caseId,requestId:data.requestId,revision:data.revision,partCode:line.partCode,batchId:stock.id,location:stock.location,scannedCode:scan,quantity,costRial:cost,confirmed};
  const fingerprint=JSON.stringify(details);
  if(retry.current?.fingerprint!==fingerprint)retry.current={fingerprint,id:crypto.randomUUID()};
  try{
   const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:retry.current.id,...details})});
   const result=await response.json() as IssueResult&{error?:string};
   if(!response.ok)throw Error(result.error);
   retry.current=null;
   if(!result.complete&&!result.repeated)await load();
   onSaved();
  }catch(error){setError((error as Error).message);}
  finally{pending.current=false;setBusy(false);}
 }

 return <section aria-label={data?.supply?'تحویل قطعه به تدارکات':'تحویل قطعه به انبار تعمیرات'}>
  <h3>{data?.supply?'تحویل به تدارکات برای انبار خدمات خانگی':'تحویل قطعه به انبار تعمیرات'}</h3>
  {data?.supply&&<p className="subtle">پس از تحویل‌گیری تدارکات، کارشناس خدمات دریافت را تأیید می‌کند و قطعه به موجودی خدمات اضافه می‌شود.</p>}
  {error&&<p className="notice error" role="alert">{error}</p>}
  {loading&&<p role="status">در حال دریافت درخواست و موجودی…</p>}
  {!loading&&<RefreshButton retry={!!error} type="button" className="btn" disabled={busy} onRefresh={()=>load()}/>}
  {data&&<form onSubmit={issue}>
   <fieldset disabled={busy||loading} className="fields" style={data.supply?{display:"grid",gap:12,minWidth:0}:undefined}>
    <label className="field">قطعه<select value={part} onChange={event=>{const code=event.target.value;choose(code);void load(undefined,code)}} required>
     {data.lines.map(line=><option key={line.partCode} value={line.partCode}>{line.name} · مانده {formatted(line.quantity-line.delivered)} {line.unit}</option>)}
    </select></label>
    {!loading&&line&&!line.stock.length&&<p className="notice">برای این قطعه موجودی آزاد و تأییدشده در انبار مرکزی یافت نشد.</p>}
    {!loading&&!!line?.stock.length&&<label className="field">بچ و محل برداشت<select required value={selected} onChange={event=>{
     const index=event.target.value;setSelected(index);setScan('');setCost('');setConfirmed(false);
     const picked=index===''?undefined:line.stock[Number(index)];
     setQuantity(picked?String(Math.min(line.quantity-line.delivered,picked.quantity)/1000):'');
    }}><option value="">انتخاب بچ</option>
     {line.stock.map((item,index)=><option key={item.id+'|'+item.location} value={index}>{item.code} · {item.location.split('|').at(-1)} · موجود {formatted(item.quantity)} {line.unit}</option>)}
    </select></label>}
    {stock&&<><label className="field">کد روی لیبل بچ<input required value={scan} onChange={event=>setScan(event.target.value)} dir="ltr" autoComplete="off"/></label>
     <CameraCodeScanner disabled={busy} onScan={setScan}/>
     <label className="field">مقدار تحویل ({line?.unit})<input type="number" step="0.001" min="0.001" max={limit/1000} value={quantity} onChange={event=>setQuantity(event.target.value)} required/></label>
     <label className="field">بهای واحد قطعه (ریال)<input value={cost} onChange={event=>setCost(event.target.value)} inputMode="numeric" pattern="[0-9]{1,18}" required/></label>
     <label style={data.supply?{display:'flex',gap:8,alignItems:'center'}:undefined}><input style={data.supply?{width:'auto'}:undefined} type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} required/> {data.supply?'قطعه را به تدارکات تحویل دادم':'قطعه را به انبار تعمیرات تحویل دادم'}</label>
     <button className="btn primary" type="submit" disabled={!confirmed||busy}>{busy?'در حال ثبت…':'ثبت تحویل قطعه'}</button>
    </>}
   </fieldset>
  </form>}
 </section>;
}
