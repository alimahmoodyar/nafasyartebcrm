'use client';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {RefreshButton} from './refresh-button';
import {warehousePath} from '@/lib/warehouse-tree';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {MaterialName} from './material-thumbnail';
import {MaterialAttachments} from './material-attachments';
import {BatchLabelLink} from './batch-label-link';
import {Fragment,useEffect,useState} from 'react';
import type {Session} from '@/lib/permissions';
import type {Row} from '@/lib/model';
import {warehouseAddress} from '@/lib/central-keeper-view';
import {filterWarehouseStock,groupWarehouseStock,warehouseStockBreakdown} from '@/lib/warehouse-stock';
import {PeriodOpening} from './period-opening';
import {WarehouseStockBreakdown} from './warehouse-stock-breakdown';
import {warehouseName} from '@/lib/production';
type TestStockPreview={batchId:string;code:string;name:string;unit:string;quantity:number;revision:number;balances:{warehouse:string;quantity:number}[]};
export function WarehouseStockPanel({scrapOnly,deviceId,materialId,user,demo,onOpen,onHistory,lineOnly=false,workspace='',physicalOnly=false,finishedOnly=false,openingMode='inline'}:{scrapOnly?:boolean;deviceId?:string;materialId?:string;openingMode?:'inline'|'hidden'|'only';workspace?:string;finishedOnly?:boolean;physicalOnly?:boolean;onHistory?:(group:any)=>void;user:Session;demo:boolean;onOpen:(row:Row)=>void;lineOnly?:boolean}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[query,setQuery]=useState(''),[warehouse,setWarehouse]=useState(''),[includeChildren,setIncludeChildren]=useState(true),[kind,setKind]=useState(''),[selected,setSelected]=useState<any>(null),[expanded,setExpanded]=useState<string[]>([]);
 const canRemoveTestStock=user.isAdmin&&!user.profileReview&&!user.rolePreview;
 const [cleanup,setCleanup]=useState<TestStockPreview|null>(null),[reason,setReason]=useState(''),[cleanupError,setCleanupError]=useState(''),[cleanupBusy,setCleanupBusy]=useState(false),[cleanupMessage,setCleanupMessage]=useState('');
 async function stockCleanup<Result>(payload:Record<string,unknown>){
  const response=await dailyFormFetch('/api/flow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),mode:'remove_test_stock',...payload})});
  const result=await response.json() as Result & {error?:string};
  if(!response.ok)throw Error(result.error||'پاک‌سازی موجودی انجام نشد.');
  return result;
 }
 async function previewCleanup(batchId:string){
  setCleanupBusy(true);setCleanupMessage('');setCleanupError('');setReason('');
  try{setCleanup(await stockCleanup<TestStockPreview>({batchId,previewOnly:true}));}
  catch(error){setCleanupError((error as Error).message);}
  finally{setCleanupBusy(false);}
 }
 async function removeTestStock(event:React.FormEvent){
  event.preventDefault();
  if(!cleanup||cleanupBusy||!reason.trim())return;
  setCleanupBusy(true);setCleanupError('');
  try{
   await stockCleanup({batchId:cleanup.batchId,code:cleanup.code,revision:cleanup.revision,balances:cleanup.balances,reason:reason.trim(),confirmed:true});
   setCleanup(null);setCleanupMessage('موجودی آزمایشی بچ '+cleanup.code+' از موجودی انبار خارج شد.');
   await load();window.dispatchEvent(new Event('nafasyar-tasks-changed'));
  }catch(error){setCleanupError((error as Error).message);}
  finally{setCleanupBusy(false);}
 }
 async function load(){setError('');try{const params=new URLSearchParams();if(physicalOnly){params.set('kind','product');params.set('stage','finished')}if(workspace)params.set('workspace',workspace);if(materialId)params.set('materialId',materialId);
  const r=await fetch('/api/warehouse/stock'+(params.size?'?'+params:''),{cache:'no-store'}),v:any=await r.json();if(!r.ok){setData(null);throw Error(v.error||'دریافت موجودی انجام نشد.');}const device=deviceId?v.entries.find((e:any)=>e.kind==='product'&&e.item_id===deviceId):null;
  if(deviceId&&!device)throw Error('این دستگاه دیگر در موجودی مجاز این انبار نیست.');
  setData(v);setSelected(device);}catch(e:any){setError(e.message);}}
 useEffect(()=>{if(!demo)void load();},[demo,workspace,materialId,deviceId,physicalOnly]);
 if(demo)return <p className="notice">برای موجودی واقعی وارد اطلاعات شرکت شوید.</p>;
 const warehouses=data?.warehouses||[],entries=scrapOnly?(data?.entries||[]).filter((entry:any)=>entry.warehouse?.startsWith('central_scrap:')):materialId?(data?.entries||[]).filter((entry:any)=>entry.passport?.materialId===materialId):data?.entries||[];
 const assignedWarehouses=data?.assignedWarehouses as {id:string;name:string}[]|undefined;
 const warehouseChoices=assignedWarehouses??warehouses.map((w:any)=>({id:w.id,name:warehousePath(warehouses,w.id)}));
 const showWarehouseFilter=!lineOnly&&(!assignedWarehouses||assignedWarehouses.length>1);
 const selectedWarehouse=warehouseChoices.some((w:{id:string})=>w.id===warehouse)?warehouse:'';
 const filtered=filterWarehouseStock(entries,{kind:finishedOnly?'product':kind,query,warehouse:selectedWarehouse,includeChildren,stage:lineOnly?'line':undefined},warehouses);
 const groups=groupWarehouseStock(filtered);
 const openingWarehouses=(data?.openingWarehouses||[]).filter((w:{finishedOpening?:boolean})=>!finishedOnly||w.finishedOpening);
 if(openingMode==='only')return <section className="central-count-page">
  <style>{'.workspace-body.warehouse-compact-pilot .central-count-page button.btn.primary[aria-pressed=true]{color:#3c4787;background:#eef1fa}'}</style>
  {error?<p role="alert" className="notice error">{error}</p>:!data?<p role="status">در حال دریافت اطلاعات انبار…</p>:
   openingWarehouses.length?<PeriodOpening initiallyOpen warehouses={openingWarehouses} workspace={workspace} reload={load}/>:
   <p className="notice">برای این انبار دورهٔ باز با مجوز ثبت موجودی آغازین در دسترس نیست.</p>}
  {(!openingWarehouses.length||error)&&<RefreshButton retry={!!error} type="button" className="btn" onRefresh={()=>load()}/>}
 </section>;
 const passportStock=selected?.grouped?groupWarehouseStock(entries).find(group=>group.key===selected.key)?.warehouseBreakdown
  :selected?warehouseStockBreakdown([selected]):undefined;
 const salesView=!lineOnly&&(kind==='product'||finishedOnly)&&filtered.every((e:any)=>e.warehouse==='finished');
 const showService=!salesView&&filtered.some((e:any)=>e.serviceLotId||e.kind==='material'&&e.reserved>0),columns=showService?8:6;
 const stockHeaders=salesView?<><th scope="col">موجودی فیزیکی</th><th scope="col">رزرو فروش</th><th scope="col">آزاد</th></>:<>
  <th scope="col" className="warehouse-stock__quantity warehouse-stock__usable">قابل مصرف</th><th scope="col" className="warehouse-stock__quantity warehouse-stock__pending">منتظر کنترل<small>یا جانمایی</small></th><th scope="col" className="warehouse-stock__quantity warehouse-stock__rejected">مردود<small>یا غیرقابل مصرف</small></th>
 </>;
 return <section className="panel warehouse-stock"><div className="inside">
  {lineOnly&&<h2>موجودی خط</h2>}
  {assignedWarehouses?.length===1&&<p><strong>موجودی {assignedWarehouses[0].name}</strong></p>}
  {openingMode==='inline'&&!!openingWarehouses.length&&<PeriodOpening key={workspace} finishedOnly={finishedOnly} warehouses={openingWarehouses} workspace={workspace} reload={load}/>}
  <div className="warehouse-stock__filters">
   <label className="field warehouse-stock__search">جست‌وجو با نام یا کد<input type="search" placeholder="نام، کد کالا یا محصول، بچ یا سریال" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {!materialId&&!finishedOnly&&!scrapOnly&&<label className="field">نوع موجودی<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">همه</option><option value="material">مواد اولیه</option><option value="product">محصول نهایی</option></select></label>}
   {showWarehouseFilter&&<label className="field">{assignedWarehouses?'انبار':'انبار یا مرکز خدمات'}<select value={selectedWarehouse} onChange={e=>setWarehouse(e.target.value)}><option value="">همه انبارهای مجاز</option>{warehouseChoices.map((w:{id:string;name:string})=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
  </div>
  <div className="warehouse-stock__toolbar">{showWarehouseFilter&&<label className="flow-check"><input type="checkbox" checked={includeChildren} onChange={e=>setIncludeChildren(e.target.checked)}/>شامل زیرانبارها</label>}<RefreshButton retry={!!error} type="button" className="btn" onRefresh={()=>load()} /></div>
  {cleanupMessage&&<p role="status">{cleanupMessage}</p>}{!cleanup&&cleanupError&&<p className="notice error" role="alert">{cleanupError}</p>}
  {canRemoveTestStock&&<Dialog open={!!cleanup} onOpenChange={open=>{if(!open&&!cleanupBusy){setCleanup(null);setCleanupError('')}}}>
   <DialogContent className="modal sm:max-w-lg">
    <DialogTitle>خارج کردن موجودی آزمایشی</DialogTitle>
    <DialogDescription>فقط موجودی همین بچ خارج می‌شود. شناسنامهٔ کالا و سابقهٔ عملیات قابل پیگیری می‌مانند.</DialogDescription>
    {cleanup&&<form onSubmit={removeTestStock}>
     <p><strong>{cleanup.name}</strong> · بچ <bdi>{cleanup.code}</bdi></p>
     <p>کل موجودی این بچ در انبارها <strong>{(cleanup.quantity/1000).toLocaleString('fa-IR')} {cleanup.unit}</strong></p>
     <label className="field">دلیل پاک‌سازی<textarea required maxLength={500} disabled={cleanupBusy} value={reason} onChange={e=>setReason(e.target.value)}/></label>
     {cleanupError&&<p className="notice error" role="alert">{cleanupError}</p>}
     <div className="tools"><button className="btn primary" disabled={cleanupBusy||!reason.trim()}>{cleanupBusy?'در حال ثبت…':'تأیید خروج موجودی آزمایشی'}</button><button type="button" className="btn" disabled={cleanupBusy} onClick={()=>{setCleanup(null);setCleanupError('')}}>انصراف</button></div>
    </form>}
   </DialogContent>
  </Dialog>}
  {data?.unassignedLineStock&&<p className="notice">در گزارش هر خط فقط موجودی دارای شناسهٔ همان انبار نمایش داده می‌شود.</p>}
  {error&&<p className="notice error" role="alert">{error}</p>}{!data&&!error&&<p role="status">در حال دریافت موجودی…</p>}
  {!lineOnly&&entries.some((e:any)=>e.serviceLotId&&!e.warehouseId)&&<p className="notice">بخشی از موجودی خدمات هنوز به انبار متصل نشده است؛ در «همه انبارهای مجاز» دیده می‌شود. مدیر می‌تواند در تعریف انبار، مرکز خدمات را انتخاب کند.</p>}
  {data&&<>
   <div className={'warehouse-stock__scroll'+(salesView?' finished-balances':'')} role="region" aria-label="گزارش موجودی" tabIndex={0}>
    <table className="warehouse-stock__table" aria-label="موجودی کالا و محصول"><thead><tr>
     <th scope="col" className="warehouse-stock__item">کالا / محصول</th><th scope="col" className="warehouse-stock__unit">واحد</th>
     {stockHeaders}
     {showService&&<><th scope="col" className="warehouse-stock__quantity">رزرو خدمات</th><th scope="col" className="warehouse-stock__quantity">آزاد از<small>رزرو خدمات</small></th></>}
     <th scope="col" className="warehouse-stock__action-heading">جزئیات</th>
    </tr></thead><tbody>{groups.map((g:any)=><Fragment key={g.key}>
     <tr className={expanded.includes(g.key)?'warehouse-stock__row is-expanded':'warehouse-stock__row'}>
      <td className="warehouse-stock__item"><MaterialName productId={g.passport?.productId} materialId={g.passport?.materialId} name={g.name}><button data-pair-open="warehouse-stock-panel:2d2ce641ff51" type="button" className="warehouse-stock__name" onClick={()=>setSelected(g)} aria-label={'مشاهده شناسنامه '+g.name}>{g.name}</button><button data-pair-open="warehouse-stock-panel:72a3e29f1114" type="button" className="warehouse-stock__code" onClick={()=>setSelected(g)} aria-label={'شناسنامه کد '+g.itemCode}><bdi dir="ltr">{g.itemCode||'—'}</bdi></button></MaterialName><WarehouseStockBreakdown readable={!!materialId} stocks={g.warehouseBreakdown} warehouses={warehouses} unit={g.unit}/></td>
      <td className="warehouse-stock__unit">{g.unit}</td>
      {salesView?<>{stockNumber(g.quantity)}{stockNumber(g.reserved||0)}{stockNumber(g.available)}</>:<>{stockNumber(g.usable,'usable')}{stockNumber(g.pending,'pending')}{stockNumber(g.rejected,'rejected')}</>}
      {showService&&(g.kind==='product'?<><td>—</td><td>—</td></>:<>{stockNumber(g.reserved)}{stockNumber(g.available)}</>)}
      <td><div className="warehouse-stock__actions">{onHistory&&g.entries.some((e:any)=>!e.serviceLotId)&&<button type="button" className="warehouse-stock__action" onClick={()=>onHistory(g)} aria-label={'گردش کالا '+g.name}>گردش کالا</button>}<button data-pair-open="warehouse-stock-panel:077470e7dbca" type="button" className="warehouse-stock__action warehouse-stock__disclosure" aria-expanded={expanded.includes(g.key)} onClick={()=>setExpanded(keys=>keys.includes(g.key)?keys.filter(key=>key!==g.key):[...keys,g.key])}>{g.kind==='material'?'بچ‌ها':'سریال‌ها'} ({g.lotCount.toLocaleString('fa-IR')})<span className="warehouse-stock__chevron" aria-hidden="true"/></button></div></td>
     </tr>
     {expanded.includes(g.key)&&<tr className="warehouse-stock__detail-row"><td colSpan={columns}>
      <div className="warehouse-stock__detail"><div className="warehouse-stock__detail-heading"><strong>{g.kind==='material'?'بچ‌های':'سریال‌های'} {g.name}</strong><span>واحد: {g.unit}</span></div>
       <div className="warehouse-stock__detail-scroll"><table className="warehouse-stock__table warehouse-stock__table--detail" aria-label={'جزئیات موجودی '+g.name}><thead><tr>
        <th scope="col">بچ / سریال</th><th scope="col">انبار و محل نگهداری</th>{stockHeaders}
        {showService&&<><th scope="col" className="warehouse-stock__quantity">رزرو خدمات</th><th scope="col" className="warehouse-stock__quantity">آزاد از<small>رزرو خدمات</small></th></>}{!salesView&&<th scope="col">چاپ</th>}
       </tr></thead><tbody>{g.entries.map((e:any)=><tr key={e.serviceLotId||e.item_id+':'+e.warehouse+':'+e.warehouseId+':'+e.locations}>
        <td><button data-pair-open="warehouse-stock-panel:11b7e6597ca9" type="button" className="warehouse-stock__lot" onClick={()=>setSelected(e)}><bdi dir="ltr">{e.row.data.code}</bdi></button>{salesView&&<small style={{display:'block'}}>{e.reserved?'رزرو فروش':e.available?'آزاد':'نیاز به بررسی'}</small>}{e.originLabel&&<small style={{display:'block'}}>{e.originLabel}</small>}</td>
        <td className="warehouse-stock__location"><span>{warehousePath(warehouses,e.warehouseId)||e.warehouseName}</span><small>{e.serviceLotId?'خدمات':e.warehouse==='line_qc'?'منتظر کنترل کیفیت خط':warehouseName(e.warehouse)}{e.locations&&' · '+(materialId?String(e.locations).split('، ').map(l=>[warehouseAddress(l),l].filter(Boolean).join(' ')).join('، '):e.locations)}</small></td>
        {salesView?<>{stockNumber(e.quantity)}{stockNumber(e.reserved||0)}{stockNumber(e.available)}</>:<>{stockNumber(e.quality.usable,'usable')}{stockNumber(e.quality.pending,'pending')}{stockNumber(e.quality.rejected,'rejected')}</>}
        {showService&&(e.kind==='product'?<><td>—</td><td>—</td></>:<>{stockNumber(e.reserved||0)}{stockNumber(Math.max(0,e.quality.usable-(e.reserved||0)))}</>)}
        {!salesView&&<td>{e.kind==='material'&&!e.serviceLotId&&<><BatchLabelLink batchId={e.row.id}/>{canRemoveTestStock&&<button type="button" className="btn" disabled={cleanupBusy} onClick={()=>void previewCleanup(e.row.id)}>پاک‌سازی موجودی آزمایشی</button>}</>}</td>}
       </tr>)}</tbody></table></div>
      </div>
     </td></tr>}
    </Fragment>)}</tbody></table>
    {!groups.length&&<p className="empty">موجودی مطابق این جست‌وجو در دسترسی شما نیست.</p>}
   </div>
   {salesView?<p className="warehouse-stock__note">موجودی فیزیکی شامل رزرو فروش است. دستگاه‌های در مسیر و تحویل‌شده در این جدول نیستند.</p>:!lineOnly&&<p className="warehouse-stock__note">منتظر کنترل در پوشش خرید حساب می‌شود؛ تحویل به تولید فقط از موجودی تأییدشده است. مردودی در سفارش‌دهی حساب نمی‌شود.</p>}
  </>}

 <Dialog open={!!selected} onOpenChange={open=>{if(!open)setSelected(null)}}><DialogContent className="modal sm:max-w-3xl" style={{maxHeight:'85vh',overflowY:'auto'}}><DialogTitle style={deviceId||materialId?{marginInline:'2.25rem',overflowWrap:'anywhere'}:undefined}><MaterialName productId={selected?.passport?.productId} materialId={selected?.passport?.materialId} name={selected?.name||''}>{selected?.passport?.title||'شناسنامه'} · {selected?.name}</MaterialName></DialogTitle><DialogDescription>مشخصات ثبت‌شدهٔ همین کالا یا محصول</DialogDescription>{selected&&<>
  {selected.passport?.historical&&<p className="notice">شناسنامهٔ اصلی در سوابق موجود نیست؛ برای بررسی مشخصات ثبت‌شده، جزئیات بچ یا دستگاه را باز کنید.</p>}
  <dl className="formgrid">{(selected.passport?.details||[{label:'نام',value:selected.name},{label:'کد کالا / محصول',value:selected.itemCode}]).filter((f:any)=>f.value!==undefined&&f.value!==null&&f.value!=='').map((f:any)=><div key={f.label}><dt className="subtle">{f.label}</dt><dd style={{margin:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{String(f.value)}</dd></div>)}</dl>
  {!selected.grouped&&<><h3>{selected.kind==='material'?'بچ انتخاب‌شده':'دستگاه انتخاب‌شده'}</h3><dl className="formgrid">{(selected.passport?.lot||[{label:selected.kind==='material'?'کد بچ':'سریال دستگاه',value:selected.row.data.code}]).filter((f:any)=>f.value!==undefined&&f.value!==null&&f.value!=='').map((f:any)=><div key={f.label}><dt className="subtle">{f.label}</dt><dd style={{margin:0,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{String(f.value)}</dd></div>)}</dl></>}
  {!!passportStock?.length&&<section aria-label="موجودی و محل نگهداری"><h3>موجودی و محل نگهداری</h3><WarehouseStockBreakdown showPlacement readable={!!materialId} stocks={passportStock} warehouses={warehouses} unit={selected.unit}/></section>}
  {selected.passport?.materialId&&<details><summary>عکس و مدارک کالا</summary><MaterialAttachments key={selected.passport.materialId} materialId={selected.passport.materialId} write={false}/></details>}
 </>}</DialogContent></Dialog>
 </div></section>;
}

function stockNumber(value:number,tone=''){
 return <td className={'warehouse-stock__number'+(tone?' warehouse-stock__'+tone:'')+(value===0?' is-zero':'')}><bdi dir="ltr">{(value/1000).toLocaleString('fa-IR',{maximumFractionDigits:3})}</bdi></td>;
}
