'use client';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {CustomProductSettings} from './custom-product-settings';
import {ReceiptWarehouseFields} from './warehouse-receipt-fields';
import {BomEffectivity} from './bom-effectivity';
import {RefreshButton} from './refresh-button';
import {OpeningLabelSetup} from './opening-label-setup';
import {BatchLabelLink} from './batch-label-link';
import {acceptsStock,materialCategory} from '@/lib/warehouse-receipt-policy';
import {materialIdForCode} from './material-thumbnail';
import {MaterialSelect} from './material-select';
import {MaterialAttachments} from './material-attachments';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {NumberInput} from '@/components/trace/number-input';
import {IconDisclosure,IconActions} from "./program-workspace";
import {ProgramWorkspace,SubprogramNavigation} from "./program-workspace";
import {BomHistory} from './bom-history';
import {BomList} from './bom-list';
import {BomImport} from './bom-import';
import {SemiFinishedBomPanel} from './semi-finished-bom-panel';
import {SolarDate} from './solar-date';
import {formatDate,localDay} from '@/lib/persian-date';
import {useEffect,useRef,useState} from 'react';
import {type Row,label} from '@/lib/model';
import type {Session} from '@/lib/permissions';
import {warehouses,warehouseName,type BomLine} from '@/lib/production';
const number=(n:number)=>new Intl.NumberFormat('fa-IR',{maximumFractionDigits:3}).format(n);
const day=(s:string)=>formatDate(s);
const empty={physicalWarehouses:[],materialCatalog:[],boms:[],balances:[],initialized:[],orders:[],materials:[],operations:[]} as any;
export function ProductionPanel({records,user,demo,onSaved,view='production',productId,embedded=false,stockMode='all',readOnly=false}:{records:Row[];user:Session;demo:boolean;onSaved:()=>void;view?:'production'|'stock'|'bom';productId?:string;embedded?:boolean;stockMode?:'all'|'report'|'transfer'|'opening';readOnly?:boolean}){
 const [data,setData]=useState<any>(empty),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [device,setDevice]=useState(''),[date,setDate]=useState(localDay()),[operator,setOperator]=useState(user.name||''),[notes,setNotes]=useState(''),[alloc,setAlloc]=useState<Record<string,{batchId:string;warehouse:string}>>({});
 const [importDraftActive,setImportDraftActive]=useState(false);
 const [product,setProduct]=useState(productId||''),[bomLines,setBomLines]=useState<BomLine[]>([]),[previousVersion,setPreviousVersion]=useState(0),[passportMaterial,setPassportMaterial]=useState<any>(null);
 const [batch,setBatch]=useState(''),[amount,setAmount]=useState(''),[from,setFrom]=useState('raw'),[to,setTo]=useState('line');
 const [stockFilter,setStockFilter]=useState('all'),[physicalWarehouse,setPhysicalWarehouse]=useState('');
 const read=(k:any)=>user.permissions.read.includes(k),write=(k:any)=>user.permissions.write.includes(k);
 const productionWrite=user.isAdmin||(write('event')&&read('device')&&read('batch')&&read('product')&&user.permissions.eventStages.includes('مونتاژ'));
 const find=(id:string)=>records.find(r=>r.id===id),batches=records.filter(r=>r.kind==='batch');
 const latest=(id:string)=>data.boms.filter((b:any)=>b.product_id===id&&(view!=='production'||b.id===data.effectiveBoms?.find((e:any)=>e.productId===id)?.bomId)).sort((a:any,b:any)=>b.version-a.version)[0];
 const selectedDevice=find(device),bom=latest(selectedDevice?.data.product||'');const lines:BomLine[]=bom?JSON.parse(bom.lines):[];
 const [qcOwner,setQcOwner]=useState('');
 const [openingReason,setOpeningReason]=useState('');
 const [openingMaterialId,setOpeningMaterialId]=useState(''),[manufacturerLot,setManufacturerLot]=useState(''),[lastOpeningBatch,setLastOpeningBatch]=useState('');
 const openingRequest=useRef<{signature:string;id:string}|null>(null);
 const openingMaterial=(data.openingMaterials||[]).find((item:any)=>item.id===openingMaterialId);
 const [useExistingBatch,setUseExistingBatch]=useState(false);
 const opening=data.opening||{open:false,revision:0};
 const openingReceipt=(data.openingReceipts||[]).find((r:any)=>r.id===batch);
 const canEnterOpening=(data.physicalWarehouses||[]).some((w:any)=>w.canReceive);
 function selectOpeningBatch(id:string){
  const receipt=(data.openingReceipts||[]).find((r:any)=>r.id===id);
  setBatch(id);setAmount(receipt?String(receipt.quantity/1000):'');setOpeningReason('');
 }
 const initialized=data.initialized.some((r:any)=>r.batch_id===batch);
 async function reload(quiet=false){if(demo){setData(empty);setLoading(false);return;}if(!quiet)setLoading(true);try{const r=await fetch('/api/production'+(stockMode==='opening'?'?view=opening':''));const d=await r.json() as any;if(!r.ok)throw new Error(d.error);setData(d);setError('');}catch(e){setError(e instanceof Error?e.message:'دریافت ممکن نشد.');}finally{if(!quiet)setLoading(false);}}
 useEffect(()=>{void reload()},[demo]);
 useEffect(()=>{const b=latest(product);setBomLines(b?JSON.parse(b.lines):[]);setPreviousVersion(b?.version||0)},[product,data.boms]);
 async function save(body:any){if(readOnly&&view==='bom')return;if(demo){setError('برای ثبت، وارد محیط اطلاعات شرکت شوید.');return;}if(busy)return;setBusy(true);setError('');setMessage('');try{
 const signature=JSON.stringify(body);
 if(body.mode==='opening'&&openingRequest.current?.signature!==signature)openingRequest.current={signature,id:crypto.randomUUID()};
 const requestId=body.mode==='opening'?openingRequest.current!.id:crypto.randomUUID();
 const r=await dailyFormFetch('/api/production',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,id:requestId})});const d=await r.json() as any;if(!r.ok)throw new Error(d.error);if(body.mode==='opening'){openingRequest.current=null;setLastOpeningBatch(d.batchId||'');setOpeningMaterialId('');setManufacturerLot('');}await reload();onSaved();setMessage(d.repeated?'این انتقال قبلاً انجام شده است.':'اطلاعات با موفقیت ثبت شد.');if(body.mode==='order'){setDevice('');setAlloc({});setNotes('');}if(body.mode==='move')setAmount('');if(['opening','opening_adjust','opening_control'].includes(body.mode)){setBatch('');setAmount('');setOpeningReason('');}}catch(e){setError(e instanceof Error?e.message:'ذخیره نشد.')}finally{setBusy(false);}}
 const input=(title:string,value:string,set:(v:string)=>void,type='text')=>type==='date'?<SolarDate label={title} value={value} onChange={set}/>:<label className="field"><span>{title}</span><NumberInput fieldKey={"value"} type={type} value={value} onChange={e=>set(e.target.value)} required/></label>;
 return <ProgramWorkspace programId={"production:"+view} title="انبارها و موجودی" direct={embedded||view!=="stock"}><section className="panel"><div className="panelhead"><div><h2>{view==='production'?'برگ تولید و انتقال محصول':view==='stock'?'انبارها و موجودی':'فهرست مواد محصول (BOM)'}</h2><p className="subtle">{view==='production'?'۱. ثبت برگ تولید برای سریال دستگاه  ۲. انتقال محصول نهایی و کسر خودکار مواد':view==='stock'?'موجودی هر بچ به تفکیک انبار؛ مقادیر تا سه رقم اعشار':readOnly?'فهرست قطعات، مقدار مصرف و نسخه‌های ثبت‌شدهٔ محصول':'مقدار مصرف هر قطعه برای ساخت یک دستگاه؛ هر ذخیره یک نسخه جدید است.'}</p></div><RefreshButton retry={!!error} className="btn" disabled={loading||busy||view==='bom'&&importDraftActive} onRefresh={()=>reload()} /></div><div className="inside">
 {demo&&<p className="notice">این بخش با موجودی واقعی شرکت کار می‌کند. برای ثبت، از بالای صفحه «اطلاعات شرکت» را انتخاب کنید.</p>}{error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}{loading?<p>در حال دریافت…</p>:<>
 {view==='bom'&&<><CustomProductSettings productId={product}/>
<section><h3>فهرست کامل BOM ثبت‌شدهٔ محصول</h3>{latest(product)?<><p>آخرین نسخه ثبت‌شده: {number(latest(product).version)}؛ مبنای تولید از نقطه شروع اجرا تعیین می‌شود.</p><BomList lines={JSON.parse(latest(product).lines)} title="مواد و قطعات محصول"/></>:<p>هنوز نسخه BOM برای این محصول ثبت نشده است.</p>}</section><BomEffectivity readOnly={readOnly} productId={product} versions={data.boms.filter((b:any)=>b.product_id===product)}/><BomHistory versions={data.boms.filter((b:any)=>b.product_id===product)}/>{!readOnly&&<><label className="field"><span>محصول</span><select value={product} disabled={!!productId} onChange={e=>setProduct(e.target.value)}><option value="">انتخاب محصول</option>{records.filter(r=>r.kind==='product').map(r=><option key={r.id} value={r.id}>{label(r)}</option>)}</select></label>{(user.isAdmin||write('product')&&user.permissions.flowRoles?.includes('inventory'))&&<BomImport key={product} onDraftChange={setImportDraftActive} productId={product} previousVersion={previousVersion} disabled={demo||busy} onSaved={()=>{setMessage('نسخه BOM محصول ثبت شد؛ فهرست کامل و تاریخچه به‌روز می‌شوند.');void reload();onSaved()}}/>}{!importDraftActive&&<><p className="subtle">نسخه جاری: {number(previousVersion)} · قطعه را با نام یا کد جست‌وجو کنید و مقدار مصرف یک دستگاه را وارد کنید.</p>{bomLines.map((l,i)=>{const selected=(data.materialCatalog||[]).find((m:any)=>m.data.code===l.partCode),update=(patch:Partial<BomLine>)=>setBomLines(bomLines.map((v,n)=>n===i?{...v,...patch}:v));return <div className="bomline bomline-edit" key={i}><MaterialSelect className="bomline-picker" title="قطعه" value={selected?.id||''} choices={(data.materialCatalog||[]).map((m:any)=>({id:m.id,code:m.data.code,name:m.data.name}))} disabled={!write('product')||busy} onChange={id=>{const m=(data.materialCatalog||[]).find((v:any)=>v.id===id);if(m)update({partCode:m.data.code,name:m.data.name,unit:m.data.unit});}}/><label className="field bomline-quantity"><span>مصرف برای یک دستگاه</span><NumberInput fieldKey={'bom-quantity-'+i} disabled={!write('product')||busy||!selected} type="number" min="0.000001" step="any" value={l.quantity} onChange={e=>update({quantity:e.target.value})}/></label>{selected&&<div className="bomline-unit"><span>واحد:</span> <strong>{selected.data.unit}</strong></div>}<div className="bomline-actions">{selected&&<button data-pair-open="production-panel:d4da4e037bee" type="button" className="btn" onClick={()=>setPassportMaterial(selected)}>مشاهده شناسنامه</button>}{write('product')&&<button data-pair-open="production-panel:710fd6a987c0" type="button" className="btn" onClick={()=>setBomLines(bomLines.filter((_,n)=>n!==i))}>حذف</button>}</div></div>})}{write('product')&&<div className="tools"><button data-pair-open="production-panel:1baa0fa35c44" type="button" className="btn" disabled={busy||bomLines.length>=200} onClick={()=>setBomLines([...bomLines,{partCode:'',name:'',quantity:'1',unit:''}])}>افزودن قطعه</button><button type="button" className="btn primary" disabled={busy||demo||!product||!bomLines.length||bomLines.some(l=>!(data.materialCatalog||[]).some((m:any)=>m.data.code===l.partCode))} onClick={()=>void save({mode:'bom',productId:product,previousVersion,lines:bomLines})}>ذخیره نسخه BOM</button></div>}</>}<Dialog open={!!passportMaterial} onOpenChange={open=>{if(!open)setPassportMaterial(null)}}><DialogContent className="modal sm:max-w-3xl" style={{maxHeight:'85vh',overflowY:'auto'}}><DialogTitle>شناسنامه کالا · {passportMaterial?.data.name}</DialogTitle><DialogDescription>بررسی مشخصات همین کالا پیش از افزودن به BOM</DialogDescription>{passportMaterial&&<><dl className="formgrid"><div><dt className="subtle">کد ثابت کالا</dt><dd><bdi dir="ltr">{passportMaterial.data.code}</bdi></dd></div><div><dt className="subtle">نام کالا</dt><dd>{passportMaterial.data.name}</dd></div><div><dt className="subtle">واحد پایه</dt><dd>{passportMaterial.data.unit}</dd></div>{passportMaterial.data.specs&&<div className="wide"><dt className="subtle">مشخصات فنی</dt><dd style={{whiteSpace:'pre-wrap'}}>{passportMaterial.data.specs}</dd></div>}{passportMaterial.data.designVersion!==undefined&&<div><dt className="subtle">نسخه طراحی</dt><dd>{number(passportMaterial.data.designVersion)}</dd></div>}</dl><MaterialAttachments materialId={passportMaterial.id} write={false}/></>}</DialogContent></Dialog><SemiFinishedBomPanel key="semi-bom-panel"/></>}</>}
 {view==='production'&&<>{productionWrite&&<form onSubmit={e=>{e.preventDefault();void save({mode:'order',deviceId:device,bomId:bom?.id,day:date,operator,notes,allocations:lines.map(l=>({partCode:l.partCode,...alloc[l.partCode]}))})}}><div className="formgrid"><label className="field wide"><span>سریال دستگاه</span><select required value={device} onChange={e=>{setDevice(e.target.value);setAlloc({})}}><option value="">دستگاه ثبت‌شده را انتخاب کنید</option>{records.filter(r=>r.kind==='device'&&!data.orders.some((o:any)=>o.device_id===r.id)&&!records.some(e=>e.kind==='event'&&e.data.device===r.id&&e.data.stage==='مصرف قطعه')).map(r=><option value={r.id} key={r.id}>{r.data.code} — {r.data.productName||r.data.model}</option>)}</select></label>{input('تاریخ برگ تولید',date,setDate,'date')}{input('مسئول تولید',operator,setOperator)}<label className="field wide"><span>توضیحات برگ تولید</span><textarea value={notes} onChange={e=>setNotes(e.target.value)}/></label></div>{device&&!bom&&<p className="notice error">این محصول BOM ندارد. از «تعریف محصولات ← مشاهده محصول ← فهرست مواد» آن را تعریف کنید.</p>}{bom&&<><p>نسخه BOM: {number(bom.version)} · مقدار مواد برای یک دستگاه</p>{lines.map(l=><div className="bomline" key={l.partCode}><div><strong>{l.name}</strong><p className="subtle">{l.partCode} · {l.quantity} {l.unit}</p></div><label className="field"><span>بچ مصرفی</span><select required value={alloc[l.partCode]?.batchId||''} onChange={e=>setAlloc({...alloc,[l.partCode]:{warehouse:alloc[l.partCode]?.warehouse||'line',batchId:e.target.value}})}><option value="">انتخاب بچ تأییدشده</option>{batches.filter(b=>b.data.partCode===l.partCode&&b.data.unit===l.unit&&b.data.status==='تأیید').map(b=><option key={b.id} value={b.id}>{b.data.code} — {b.data.supplier}</option>)}</select></label><label className="field"><span>انبار مصرف</span><select value={alloc[l.partCode]?.warehouse||'line'} onChange={e=>setAlloc({...alloc,[l.partCode]:{batchId:alloc[l.partCode]?.batchId||'',warehouse:e.target.value}})}><option value="line">خط تولید</option><option value="raw">مواد اولیه</option></select></label><span>موجودی: {number((data.balances.find((b:any)=>b.item_id===alloc[l.partCode]?.batchId&&b.warehouse===(alloc[l.partCode]?.warehouse||'line'))?.quantity||0)/1000)}</span></div>)}</>}<p className="subtle">ثبت برگ تولید هنوز مواد را کسر یا رزرو نمی‌کند؛ کسر قطعات فقط با انتقال محصول نهایی انجام می‌شود.</p><button className="btn primary" disabled={busy||demo||!device||!bom}>ثبت برگ تولید</button></form>}
 <h3 style={{marginTop:28}}>برگ‌های تولید</h3>{!data.orders.length&&<p className="subtle">هنوز برگ تولیدی ثبت نشده است. ابتدا دستگاه را با سریال در «شناسنامه دستگاه‌ها» ثبت کنید.</p>}{data.orders.map((o:any)=><article data-pair-row={JSON.stringify(o.id)} className="production-order" key={o.id}><div className="tools"><strong>{find(o.device_id)?.data.code||o.device_id}</strong><span>{day(o.day)} · {o.operator}</span><span className="badge">{o.transferred?'در انبار محصول نهایی':'برگ تولید ثبت شده'}</span></div><p>{o.notes}</p><IconDisclosure scope="production-panel-details-c6cb0871ff" title={<> مواد و بچ‌های برگ تولید </>}>{data.materials.filter((m:any)=>m.order_id===o.id).map((m:any)=><p key={m.id}>{find(m.batch_id)?.data.part} · {find(m.batch_id)?.data.code||m.batch_id} · {number(m.quantity/1000)} {find(m.batch_id)?.data.unit} · {warehouseName(m.warehouse)}</p>)}</IconDisclosure>{!o.transferred&&productionWrite&&<button className="btn primary" disabled={busy||demo} onClick={()=>{if(window.confirm('مواد طبق BOM کسر و این دستگاه وارد انبار محصول نهایی شود؟'))void save({mode:'finish',orderId:o.id})}}>انتقال به انبار محصول نهایی</button>}</article>)}</>}
 {view==='stock'&&<>{['all','report'].includes(stockMode)&&<>{embedded?<label className="field">وضعیت کالا<select value={stockFilter} onChange={e=>setStockFilter(e.target.value)}><option value="all">همه وضعیت‌ها</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>:<SubprogramNavigation items={[["all","همه وضعیت‌ها"],...warehouses.map(w=>[w.id,w.name] as [string,string])]} value={stockFilter} onChange={setStockFilter}/>}<div style={{overflowX:'auto',margin:'20px 0'}}><table className="stocktable"><thead><tr><th>کالا / سریال</th><th>بچ</th><th>وضعیت کالا</th><th>موجودی</th><th>واحد</th></tr></thead><tbody>{data.balances.filter((b:any)=>stockFilter==='all'||b.warehouse===stockFilter).map((b:any)=>{const r=JSON.parse(b.payload);return <tr data-pair-row={JSON.stringify(b.id)} key={b.id}><td>{b.kind==='device'?r.code:r.part}</td><td>{b.kind==='batch'?r.code:'—'}</td><td>{warehouseName(b.warehouse)}</td><td>{number(b.quantity/1000)}</td><td>{b.kind==='device'?'دستگاه':r.unit}</td></tr>})}</tbody></table></div>{!data.balances.length&&<p className="notice">هنوز موجودی آغازین ثبت نشده است؛ مقدار ورود بچ به‌تنهایی موجودی قابل‌مصرف محسوب نمی‌شود.</p>}
 </>}
 {stockMode==='opening'&&<section aria-label="ثبت و اصلاح موجودی آغازین">
  <h3>موجودی آغازین</h3>
  <p role="status">ثبت و اصلاح موجودی آغازین <strong>{opening.open?'باز است':'بسته است'}</strong>.</p>
  {data.canManageOpening&&<div className="tools">
   <button type="button" className="btn" disabled={busy||demo} onClick={()=>{
    const next=!opening.open;
    if(window.confirm(next?'ثبت و اصلاح موجودی آغازین برای مسئولان انبارهای مجاز باز شود؟':'ثبت و اصلاح موجودی آغازین بسته شود؟'))
     void save({mode:'opening_control',open:next,revision:opening.revision,confirmed:true});
   }}>{opening.open?'بستن ثبت و اصلاح':'باز کردن ثبت و اصلاح'}</button>
  </div>}
  {data.opening&&<OpeningLabelSetup data={data} demo={demo} onChanged={async()=>{await reload(true);onSaved()}}/>}
  {opening.open&&canEnterOpening&&<details><summary>ثبت و اصلاح آغازین با انتخاب کالا یا بچ</summary><form onSubmit={e=>{
   e.preventDefault();
   if(!(useExistingBatch?batch:openingMaterial)||!amount||busy)return;
   void save(openingReceipt?{mode:'opening_adjust',batchId:batch,quantity:amount,revision:openingReceipt.revision,reason:openingReason,confirmed:true}
    :{mode:'opening',...(useExistingBatch?{batchId:batch}:{materialId:openingMaterialId,manufacturerLot}),quantity:amount,to:'quarantine',warehouseId:physicalWarehouse,qcOwner});
  }}>
   <div className="formgrid">
    <label className="field wide">نوع ثبت<select value={useExistingBatch?'existing':'new'} onChange={e=>{setUseExistingBatch(e.target.value==='existing');selectOpeningBatch('')}}><option value="new">ثبت موجودی با بچ جدید</option><option value="existing">ثبت یا اصلاح بچ موجود</option></select></label>
    {useExistingBatch?<MaterialSelect className="wide" title="بچ کالا" value={batch} onChange={selectOpeningBatch} choices={batches.filter(b=>!(data.initialized||[]).some((r:any)=>r.batch_id===b.id)||(data.openingReceipts||[]).some((r:any)=>r.id===b.id)).map(b=>({id:b.id,materialId:materialIdForCode(b.data.partCode),code:b.data.partCode||'',name:b.data.part+' · بچ '+b.data.code}))}/>:<>
     <MaterialSelect className="wide" title="کالا" value={openingMaterialId} onChange={setOpeningMaterialId} choices={data.openingMaterials||[]}/>
     <label className="field wide">شمارهٔ لات روی بسته (اختیاری)<input dir="auto" maxLength={200} value={manufacturerLot} onChange={e=>setManufacturerLot(e.target.value)}/></label>
    </>}
    {openingReceipt?<p className="notice wide">مقدار فعلی در قرنطینه <strong>{number(openingReceipt.quantity/1000)} {find(batch)?.data.unit}</strong></p>:<ReceiptWarehouseFields warehouses={(data.physicalWarehouses||[]).filter((w:any)=>useExistingBatch||!openingMaterial||acceptsStock(w.data,materialCategory(openingMaterial)))} value={physicalWarehouse} qcOwner={qcOwner} onChange={id=>{setPhysicalWarehouse(id);setQcOwner('')}} onQcChange={setQcOwner}/>}
    {input('مقدار واقعی شمارش‌شده ('+((useExistingBatch?find(batch)?.data.unit:openingMaterial?.unit)||'واحد کالا')+')',amount,setAmount)}
    {openingReceipt&&<label className="field wide">دلیل اصلاح<textarea required maxLength={500} value={openingReason} onChange={e=>setOpeningReason(e.target.value)}/></label>}
   </div>
   <p className="subtle">موجودی آغازین در قرنطینه ثبت می‌شود. اصلاح مقدار از همین فرم تا پیش از شروع کنترل کیفیت در دسترس است.</p>
   <button className="btn primary" disabled={busy||demo||!(useExistingBatch?batch:openingMaterial)||!amount||!!openingReceipt&&!openingReason.trim()}>{openingReceipt?'تأیید اصلاح موجودی آغازین':'ثبت موجودی آغازین'}</button>
  </form></details>}
  {lastOpeningBatch&&<div className="tools"><BatchLabelLink batchId={lastOpeningBatch}/></div>}
  {opening.open&&!canEnterOpening&&<p className="notice">برای ثبت، باید مسئول دریافت یک انبار فعال باشید.</p>}
  {data.canManageOpening&&!!data.openingHistory?.length&&<details>
   <summary>اصلاح‌های اخیر موجودی آغازین</summary>
   <ul>{data.openingHistory.map((row:any)=><li key={row.id}>
    <strong>{row.name} · <bdi>{row.code||row.batchId}</bdi></strong> · از {number(row.previous/1000)} به {number(row.quantity/1000)} {row.unit}
    <p>{row.reason} · {row.nameOfActor||row.actor} · {day(row.at.slice(0,10))}</p>
   </li>)}</ul>
  </details>}
 </section>}
 {write('batch')&&['all','transfer'].includes(stockMode)&&<form onSubmit={e=>{e.preventDefault();if(initialized)void save({mode:'move',batchId:batch,quantity:amount,from,to});}}>
  <h3>انتقال بین انبارها</h3>
  <div className="formgrid">
   <MaterialSelect className="wide" title="بچ کالا" value={batch} onChange={v=>{setBatch(v);setAmount('')}} choices={batches.filter(b=>data.initialized.some((r:any)=>r.batch_id===b.id)).map(b=>({id:b.id,materialId:materialIdForCode(b.data.partCode),code:b.data.partCode||'',name:b.data.part+' · بچ '+b.data.code}))}/>
   <label className="field"><span>وضعیت مبدأ</span><select value={from} onChange={e=>setFrom(e.target.value)}>{[...warehouses.filter(w=>w.id!=='finished'),...(data.balances.some((b:any)=>b.item_id===batch&&b.warehouse==='semi'&&b.quantity>0)?[{id:'semi',name:'موجودی قدیمیِ بدون انبار تعیین‌شده'}]:[])].map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select></label>
   <label className="field"><span>وضعیت مقصد</span><select value={to} onChange={e=>setTo(e.target.value)}>{warehouses.filter(w=>w.id!=='finished').map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select></label>
   {input('مقدار ('+(find(batch)?.data.unit||'واحد بچ')+')',amount,setAmount)}
  </div>
  <button className="btn primary" disabled={busy||demo||!initialized}>ثبت انتقال مواد</button>
 </form>}</>}
 </>}</div></section></ProgramWorkspace>;
}
