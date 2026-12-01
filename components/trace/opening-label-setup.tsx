'use client';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {BookOpen} from 'lucide-react';
import {BatchLabelLink} from './batch-label-link';
import {MaterialSelect} from './material-select';
import {openWorkflowScan} from './workflow-scan-button';

type Place={warehouseId:string;warehouseName:string;location:string};
type LabelRow={id:string;code:string;name?:string;warehouseId?:string;location:string;quantity?:number|null};
type OpeningBatch={id:string;code:string;name:string;unit:string;warehouseId:string;location:string;supplierId:string;supplier:string;quantity:number|null;revision:number|null;editable:boolean};
type Choice={id:string;name:string;code:string};
export type OpeningLabelData={
 opening:{open:boolean;labelsOpen?:boolean;revision:number};
 canManageOpening:boolean;openingLabels:LabelRow[];openingMaterials:Choice[];openingSuppliers:{id:string;name:string;route?:string}[];
 physicalWarehouses:{id:string;name:string;canReceive:boolean}[];
};
type PostResult={error?:string;batches?:LabelRow[]};
const endpoint='/api/production';
const binKey=(place:Place)=>JSON.stringify([place.warehouseId,place.location]);
const number=(n:number)=>n.toLocaleString('fa-IR',{maximumFractionDigits:3});

export function OpeningLabelSetup({data,demo,onChanged,material,locationRevision}:{data:OpeningLabelData;demo:boolean;onChanged:()=>Promise<void>;material?:Choice;locationRevision?:number}){
 const [stage,setStage]=useState<'labels'|'count'>('labels'),[item,setItem]=useState(material?.id||''),[places,setPlaces]=useState<Place[]>([]);
 const [selected,setSelected]=useState<Record<string,string>>({}),[warehouse,setWarehouse]=useState(''),[lot,setLot]=useState('');
 const [readingPlaces,setReadingPlaces]=useState(false),[placeError,setPlaceError]=useState(''),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[printRows,setPrintRows]=useState<LabelRow[]>([]);
 const [scan,setScan]=useState(''),[batch,setBatch]=useState<OpeningBatch|null>(null),[quantity,setQuantity]=useState(''),[reason,setReason]=useState(''),[supplier,setSupplier]=useState('');
 const request=useRef<{signature:string;id:string}|null>(null);
 const receiving=data.physicalWarehouses.filter(w=>w.canReceive);
 const opening=data.opening;
 const labels=(data.openingLabels||[]);
 const warehouseId=warehouse|| (receiving.length===1?receiving[0].id:'');
 useEffect(()=>{
  setPlaces([]);setSelected({});setLot('');setPlaceError('');
  if(!item){setReadingPlaces(false);return;}
  const controller=new AbortController();
  setReadingPlaces(true);
  void (async()=>{
   try{
    const response=await fetch(endpoint+'?openingMaterial='+encodeURIComponent(item),{signal:controller.signal,cache:'no-store'});
    const value=await response.json() as {locations?:Place[];error?:string};
    if(!response.ok||!value.locations)throw Error(value.error||'دریافت محل‌های کالا ممکن نشد.');
    if(controller.signal.aborted)return;
    setPlaces(value.locations);
    if(value.locations.length===1)setSelected({[binKey(value.locations[0])]:''});
   }catch(error){if(!controller.signal.aborted)setPlaceError((error as Error).message);}
   finally{if(!controller.signal.aborted)setReadingPlaces(false);}
  })();
  return ()=>controller.abort();
 },[item,locationRevision]);

 async function post(body:Record<string,unknown>){
  const signature=JSON.stringify(body);
  if(request.current?.signature!==signature)request.current={signature,id:crypto.randomUUID()};
  const response=await dailyFormFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:request.current.id,confirmed:true})});
  const value=await response.json() as PostResult;
  if(!response.ok)throw Error(value.error||'ثبت انجام نشد.');
  request.current=null;
  return value;
 }
 async function loadBatch(code:string){
  const response=await fetch(endpoint+'?openingScan='+encodeURIComponent(code),{cache:'no-store'});
  const value=await response.json() as {batch?:OpeningBatch;error?:string};
  if(!response.ok||!value.batch)throw Error(value.error||'بچ پیدا نشد.');
  const row=value.batch;
  setBatch(row);setScan(row.code);setQuantity(row.quantity===null?'':String(row.quantity/1000));setReason('');setSupplier(row.supplierId);
 }
 async function run(work:()=>Promise<void>){
  if(demo||busy)return;
  setBusy(true);setError('');setMessage('');
  try{await work();}
  catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 function openBatch(code:string){
  setStage('count');setBatch(null);
  void run(()=>loadBatch(code));
 }
 function newLabels(event:FormEvent){
  event.preventDefault();
  if(!opening.labelsOpen||!item||readingPlaces||placeError)return;
  const locations=places.length?places.filter(place=>Object.hasOwn(selected,binKey(place))).map(place=>({...place,manufacturerLot:selected[binKey(place)]})):
   warehouseId?[{warehouseId,location:'',manufacturerLot:lot}]:[];
  if(!locations.length)return;
  void run(async()=>{
   const result=await post({mode:'opening_labels',materialId:item,locations});
   setPrintRows(result.batches||[]);
   await onChanged();
   setMessage('لیبل‌های بچ آمادهٔ چاپ‌اند.');
  });
 }
 function saveQuantity(event:FormEvent){
  event.preventDefault();
  if(!batch||!batch.editable||!opening.open)return;
  void run(async()=>{
   await post(batch.quantity===null?{mode:'opening',batchId:batch.id,warehouseId:batch.warehouseId,quantity,to:'quarantine'}:
    {mode:'opening_adjust',batchId:batch.id,revision:batch.revision,quantity,reason});
   await loadBatch(batch.code);await onChanged();
   setMessage('مقدار روی همین بچ ثبت شد.');
  });
 }
 function saveSupplier(event:FormEvent){
  event.preventDefault();
  if(!batch)return;
  void run(async()=>{
   await post({mode:'opening_supplier',batchId:batch.id,supplierId:supplier,previousSupplierId:batch.supplierId});
   await loadBatch(batch.code);await onChanged();
   setMessage('تأمین‌کنندهٔ این بچ به‌روز شد.');
  });
 }
 const selectedCount=Object.keys(selected).length;
 const blockLabels=busy||demo||!opening.labelsOpen;
 return <section aria-label="لیبل‌گذاری اولیه و ثبت موجودی" data-workspace-mutation-busy={busy||undefined}>
  {!material&&<div className="tools" role="group" aria-label="مرحلهٔ استقرار">
   <button type="button" className="btn" aria-pressed={stage==='labels'} onClick={()=>setStage('labels')}>لیبل‌گذاری اولیه</button>
   <button type="button" className="btn" aria-pressed={stage==='count'} onClick={()=>setStage('count')}>شمارش و تأمین‌کننده</button>
  </div>}
  {error&&<p className="notice error" role="alert">{error}</p>}
  {message&&<p className="notice" role="status">{message}</p>}
  {stage==='labels'?<>
   <p>ساخت بچ برای چاپ لیبل <strong>{opening.labelsOpen?'باز است':'بسته است'}</strong>.</p>
   {data.canManageOpening&&<button type="button" className="btn" disabled={busy||demo} onClick={()=>void run(async()=>{
    await post({mode:'opening_control',stage:'labels',open:!opening.labelsOpen,revision:opening.revision});
    await onChanged();
   })}>{opening.labelsOpen?'بستن لیبل‌گذاری':'باز کردن لیبل‌گذاری'}</button>}
   {!!receiving.length&&opening.labelsOpen&&<form onSubmit={newLabels}>
    <fieldset className="flow-fieldset" disabled={blockLabels}>
     {material?<p><strong>{material.name}</strong> · <bdi>{material.code}</bdi></p>:
     <MaterialSelect title="کالا" value={item} choices={data.openingMaterials||[]} onChange={id=>{setItem(id);setPrintRows([]);setError('');setMessage('');setReadingPlaces(!!id);setPlaces([]);setSelected({});}}/>}
     {readingPlaces&&<p role="status">در حال دریافت محل‌های کالا…</p>}
     {placeError&&<p className="notice error" role="alert">{placeError}</p>}
     {item&&!readingPlaces&&!placeError&&(places.length?<fieldset className="flow-fieldset">
      <legend>محل‌های ثبت‌شدهٔ این کالا</legend>
      {places.length>1&&<button type="button" className="btn" onClick={()=>setSelected(selectedCount===Math.min(places.length,20)?{}:Object.fromEntries(places.slice(0,20).map(place=>[binKey(place),selected[binKey(place)]||''])))}>{selectedCount===Math.min(places.length,20)?'برداشتن انتخاب همه':places.length>20?'انتخاب ۲۰ محل نخست':'انتخاب همه'}</button>}
      {places.map(place=>{
       const key=binKey(place),checked=Object.hasOwn(selected,key);
       return <div className="flow-card" key={key}>
        <label className="flow-check"><input type="checkbox" checked={checked} disabled={!checked&&selectedCount>=20} onChange={e=>{
         const next={...selected};if(e.target.checked)next[key]='';else delete next[key];setSelected(next);
        }}/>{place.warehouseName} · <bdi>{place.location}</bdi></label>
        {checked&&<label className="field">لات روی بسته در این محل (اختیاری)<input value={selected[key]} maxLength={200} dir="auto" onChange={e=>setSelected({...selected,[key]:e.target.value})}/></label>}
       </div>;
      })}
     </fieldset>:<div className="formgrid">
      <p className="notice wide">محل ثبت‌شده‌ای برای کالا پیدا نشد. انبار مقصد را مشخص کنید.</p>
      <label className="field">انبار<select value={warehouseId} required onChange={e=>setWarehouse(e.target.value)}><option value="">انتخاب انبار</option>{receiving.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
      <label className="field">لات روی بسته (اختیاری)<input value={lot} maxLength={200} dir="auto" onChange={e=>setLot(e.target.value)}/></label>
     </div>)}
     <button className="btn primary" disabled={blockLabels||!item||readingPlaces||!!placeError||(places.length?!selectedCount:!warehouseId)}>ساخت بچ و آماده‌سازی لیبل</button>
    </fieldset>
   </form>}
   {!!printRows.length&&<div className="flow-card">
    <h4>لیبل‌های آمادهٔ چاپ</h4>
    {printRows.map(row=><p className="tools" key={row.id}><bdi>{row.code}</bdi>{row.location&&<bdi>{row.location}</bdi>}<BatchLabelLink batchId={row.id}/></p>)}
   </div>}
  </>:<>
   <form className="tools" onSubmit={e=>{e.preventDefault();openBatch(scan);}}>
    <label className="field">اسکن یا وارد کردن کد روی لیبل<input dir="ltr" required maxLength={3000} value={scan} disabled={busy} onChange={e=>setScan(e.target.value)}/></label>
    <button className="btn" disabled={busy||demo}>باز کردن بچ</button>
   </form>
   {batch&&<div className="flow-card" key={batch.id}>
    <div className="tools">
     <h4>{batch.name} · <bdi>{batch.code}</bdi></h4>
     {!demo&&<button type="button" className="btn" onClick={()=>openWorkflowScan(batch.code)}>
      <BookOpen size={18} aria-hidden/>مشاهدهٔ شناسنامه و موجودی
     </button>}
    </div>
    {batch.location&&<p>محل روی لیبل <bdi>{batch.location}</bdi></p>}
    <p>{batch.quantity===null?'در انتظار شمارش':number(batch.quantity/1000)+' '+batch.unit+' موجودی آغازین ثبت‌شده'}</p>
    {!opening.open&&<p className="subtle">مدیر باید ثبت موجودی آغازین را باز کند.</p>}
    {opening.open&&!batch.editable&&<p className="subtle">این بچ از مرحلهٔ اصلاح موجودی آغازین عبور کرده است.</p>}
    {opening.open&&batch.editable&&<form onSubmit={saveQuantity} className="formgrid">
     <label className="field">مقدار شمارش‌شده ({batch.unit})<input dir="ltr" inputMode="decimal" required value={quantity} disabled={busy} onChange={e=>setQuantity(e.target.value)}/></label>
     {batch.quantity!==null&&<label className="field">دلیل اصلاح<input value={reason} required maxLength={500} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>}
     <div className="wide"><button className="btn primary" disabled={busy||demo}>{batch.quantity===null?'ثبت موجودی همین بچ':'تأیید اصلاح مقدار'}</button></div>
    </form>}
    <form onSubmit={saveSupplier}>
     <MaterialSelect title="تأمین‌کنندهٔ بچ (اختیاری)" value={supplier} choices={(data.openingSuppliers||[]).map(row=>({...row,code:row.route==='foreign'?'خارجی':row.route==='domestic'?'داخلی':''}))} placeholder="جست‌وجوی تأمین‌کننده" listLabel="تأمین‌کنندگان" required={false} onChange={setSupplier} disabled={busy}/>
     {batch.supplier&&<p>تأمین‌کنندهٔ ثبت‌شده: {batch.supplier}</p>}
     {supplier&&<button className="btn" type="button" disabled={busy} onClick={()=>setSupplier('')}>پاک کردن انتخاب</button>}
     <button className="btn" disabled={busy||demo}>ذخیرهٔ تأمین‌کننده</button>
    </form>
   </div>}
  </>}
  {!!labels.length&&<details>
   <summary>بچ‌های آغازین اخیر</summary>
   {labels.map(row=><div className="tools" key={row.id}>
    <button type="button" className="btn" disabled={busy} onClick={()=>openBatch(row.code)}>{row.name} · <bdi>{row.code}</bdi></button>
    {row.location&&<bdi>{row.location}</bdi>}<span>{row.quantity==null?'در انتظار شمارش':'مقدار ثبت شد'}</span><BatchLabelLink batchId={row.id}/>
   </div>)}
  </details>}
 </section>;
}
