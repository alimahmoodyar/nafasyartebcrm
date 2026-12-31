'use client';
import {useEffect,useState} from 'react';
import {SerialHandoff} from './serial-handoff';
import {listenTransfer} from './transfer-scan';
import {latinDigits} from '@/lib/persian-date';
import {materialIdForCode} from './material-thumbnail';
import {MaterialSelect} from './material-select';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {BatchScanFormPassport} from './batch-scan-passport';
import {StorageAddressField} from './batch-placement';
import {lineCustodySection,lineWarehouseCustodySections} from '@/lib/line-warehouse-home';
function receiptMessage(policy:string){
 return policy==='before_count'?'شمارش آغازین قطعات خط هنوز نهایی نشده است. فقط دستگاه وارد موجودی می‌شود و قطعات آن بعداً هم کسر نمی‌شوند.':
  policy==='before_bom'?'این مدل هنوز فهرست قطعات مصوب ندارد. فقط دستگاه وارد موجودی می‌شود و قطعات آن بعداً هم کسر نمی‌شوند.':
  'با دریافت دستگاه، قطعات طبق فهرست مصوب همین مدل از موجودی مشترک خط کسر می‌شوند.';
}
const titles:Record<string,string>={receive_station:'دریافت دستگاه تأییدشده در انبار خط',count_policy:'تنظیم دوره شمارش',dispatch_to_central:'ارسال مواد به انبار مرکزی',revise_line_return:'اصلاح مغایرت برگشت',receive_from_line:'دریافت برگشت از خط',package_finished:'ثبت بسته‌بندی محصول',receive_finished:'دریافت محصول نهایی در انبار خط',dispatch_scrap:'ارسال داغی به انبار مرکزی',receive_scrap:'تأیید دریافت داغی',request_scrap_sale:'درخواست فروش ضایعات',set_buffer:'تعیین ذخیره قطعه',count_worker:'انبارگردانی مانده کارگر',production_position:'تعریف جایگاه تولید بدون شخص',allocate:'تحویل مواد به کارگر',return_to_line:'برگشت مواد به انبار خط',reject_parts:'تحویل قطعه نامنطبق',physical_output:'ثبت تحویل فیزیکی خروجی کارگر',receive_output:'تأیید دریافت خروجی و مصرف مواد',assign_diagnosis:'تخصیص عیب‌یابی',repair_complete:'دریافت قطعه اصلاح‌شده',declare_scrap:'اعلام داغی'};
export function LineStoreCustody({focus}:{focus:string}){
 const section=lineCustodySection(focus);
 return section?<div dir="rtl" className="panel"><WorkerCustodyPanel key={focus} focus={focus} lineSection={section}/></div>:null;
}
export function WorkerCustodyPanel({onSaved,focus="",lineSection}:{onSaved?:()=>Promise<void>;focus?:string;lineSection?:keyof typeof lineWarehouseCustodySections}){
 const [data,setData]=useState<any>(null),[draft,setDraft]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [send,setSend]=useState<string|null>(null);
 const centralReturns=!lineSection&&(focus==='line-return'||focus.startsWith('line-return:')||focus.startsWith('scrap:')||focus==='request-scrap-sale');
 async function pageOf(query:string){
  const r=await fetch('/api/worker-inventory'+query,{cache:'no-store'}),d=await r.json() as any;
  if(!r.ok)throw Error(d.error);return d;
 }
 async function load(){
  const d=await pageOf(centralReturns?'?view=central':'');
  if(/^finished:device:\d{6}$/.test(focus)&&(d.waitingAfter||d.readyAfter)){
   const serial=focus.slice(-6),extra=await pageOf('?view=serials&serial='+serial);
   for(const k of ['waiting','lineFinished'])if(extra[k]?.length&&!d[k].some((x:any)=>x.serial===serial))d[k].unshift(extra[k][0]);
  }
  setData(d)
 }
 async function more(key:string,cursor:string){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const next=await pageOf('?view=serials&'+cursor+'='+encodeURIComponent(data[cursor]));
   setData((old:any)=>({...old,[key]:[...old[key],...next[key].filter((v:any)=>!old[key].some((x:any)=>(v.id||v.serial)===(x.id||x.serial)))],[cursor]:next[cursor]}));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 useEffect(()=>{void load().catch(e=>setError(e.message))},[]);
 const begin=(mode:string,extra:any={})=>{setError('');setDraft({id:crypto.randomUUID(),confirmed:true,mode,positionId:'',batchId:'',quantity:'',scannedCode:'',reason:'',...extra})};
 const change=(key:string,value:any)=>setDraft((d:any)=>({...d,[key]:typeof value==='string'&&['quantity','actual','returned','scannedCode'].includes(key)?latinDigits(value):value}));
 async function save(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{const r=await fetch(draft.mode==='production_position'?'/api/role-profiles':'/api/worker-inventory',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)}),d=await r.json() as any;if(!r.ok)throw Error(d.error);setDraft(null);setMessage(draft.mode==='receive_station'?(draft.materialPolicy.startsWith('bom:')?'دستگاه دریافت و قطعات از موجودی خط کسر شد.':'دستگاه دریافت شد. موجودی قطعات تغییری نکرد.'):draft.mode==='request_scrap_sale'?'درخواست فروش ضایعات برای بررسی مالی ثبت شد.':draft.mode==='receive_from_line'&&d.pending?'مغایرت ثبت شد. درخواست برای اصلاح به انبار خط برگشت.':d.pending?'تحویل فیزیکی محفوظ است؛ به دلیل کمبود مواد، مصرف و ورود قطعی محصول انجام نشد.':'ثبت و گردش موجودی انجام شد.');await load();await onSaved?.();window.dispatchEvent(new Event('nafasyar-tasks-changed'))}catch(e){setError(e instanceof Error?e.message:'ثبت انجام نشد.')}finally{setBusy(false)}}
 useEffect(()=>{
  if(!data||!focus)return;
  const [kind,...parts]=focus.split(':'),id=parts.join(':');
  const find=(rows:any[])=>rows.find(row=>row.id===id);
  if(kind==='request-scrap-sale'){if(data.scrapWarehouses.length)begin('request_scrap_sale');return;}
  if(kind==='scrap'){const row=find(data.scrapTransfers);if(row?.data.state==='pending')begin('receive_scrap',{transferId:id,revision:row.revision});return;}
  if(kind==='line-return'){const row=find(data.lineReturns||[]);if(row&&row.data.state!=='received'&&(centralReturns?row.data.state!=='discrepancy':!lineSection||row.data.state==='discrepancy'))begin(row.data.state==='discrepancy'?'revise_line_return':'receive_from_line',{transferId:id,revision:row.revision,quantity:String((row.data.actual??row.data.quantity)/1000)});return;}
  if(kind==='output'){const row=find(data.outputs);if(row&&row.data.state!=='received')begin('receive_output',{outputId:id,revision:row.revision});return;}
  if(kind==='finished'){
   const serial=id.slice(7),waiting=data.waiting?.find((r:any)=>r.serial===serial);
   if(waiting){begin('receive_station',{...waiting,scannedCode:serial});return}
   if(data.lineFinished?.some((r:any)=>r.id===id)){setSend(serial);return}
   const row=find(data.builds);if(row&&!row.data.lineReceived&&row.data.latestQc?.verdict==='pass'&&(!lineSection||['prepared','assembled'].includes(row.data.state)))begin(row.data.packagedAt?'receive_finished':'package_finished',{deviceId:id,revision:row.revision,...(row.data.latestQc?.serialQc?{scannedCode:serial}:{})});}
 },[!!data,focus]);
 useEffect(()=>listenTransfer((id,serial)=>{
  if(id==='line-intake'&&draft&&['receive_finished','receive_station'].includes(draft.mode)&&(draft.serial===serial||draft.deviceId==='device:'+serial)){
   if(!busy)change('scannedCode',serial);return true;
  }
  if(id!=='serial-out'||send!==null||draft||!data?.lineFinished?.some((r:any)=>r.serial===serial))return false;
  setSend(serial);return true;
 }));
 if(send!==null&&data)return <SerialHandoff first={send} units={data.lineFinished} destinations={data.productDestinations} onClose={saved=>{
  setSend(null);if(saved){setMessage('ارسال ثبت شد. بار تا دریافت مقصد در مسیر است.');void load().catch(e=>setError(e.message));void onSaved?.()}
 }}/>;
 if(!data)return <div className="notice" role={error?'alert':'status'}>{error||'در حال دریافت اطلاعات…'}{error&&<button type="button" className="btn" onClick={()=>{setError('');void load().catch(e=>setError(e.message))}}>تلاش دوباره</button>}</div>;
 const section=lineSection??(focus.startsWith('section:')?lineCustodySection(focus):null);
 const pendingBuilds=(data.builds||[]).filter((b:any)=>!b.data.lineReceived&&['prepared','assembled'].includes(b.data.state)&&b.data.latestQc?.verdict==='pass');
 const pendingOutputs=(data.outputs||[]).filter((o:any)=>o.data.state!=='received');
 const pendingReturns=(data.lineReturns||[]).filter((t:any)=>t.data.state!=='received');
 const show=(value:keyof typeof lineWarehouseCustodySections)=>data.supervision?value==='materials':centralReturns?value==='returns':!section||section===value;
 const movement=['allocate','return_to_line','reject_parts'].includes(draft?.mode),stock=data.stock.filter((s:any)=>draft?.mode==='allocate'?s.warehouse==='line':s.warehouse==='worker:'+draft?.positionId);
 return <section className="inside" dir="rtl"><h3>{data.supervision?'ذخیره و شمارش مواد کارگران':centralReturns?'برگشتی‌های خط و ضایعات':section?lineWarehouseCustodySections[section]:'موجودی مجازی و دریافت خروجی کارگر'}</h3>{show('materials')&&<p className="notice">با تحویل مواد، موجودی به نام کارگر ثبت می‌شود. هنگام تأیید خروجی، سیستم مصرف را طبق فهرست مواد برنامه کسر می‌کند و ماندهٔ سالم نزد کارگر می‌ماند.</p>}{error&&!draft&&<p role="alert" className="notice error">{error}</p>}{message&&<p role="status" className="notice">{message}</p>}
 {show('materials')&&<><div className="tools" style={{flexWrap:'wrap'}}>{(data.supervision?['set_buffer','count_worker']:section?['allocate','return_to_line','reject_parts']:['production_position','set_buffer','count_worker','allocate','return_to_line','reject_parts','physical_output','dispatch_scrap','request_scrap_sale']).map(mode=><button data-pair-open="worker-custody-panel:fd1fb7a80c2c" data-pair-item={JSON.stringify([mode])} className="btn" key={mode} onClick={()=>begin(mode)}>{titles[mode]}</button>)}</div>
 <h4>نیاز مواد طبق برنامه و ذخیره</h4>{(lineSection||data.supervision)&&!data.needs.length&&<p className="subtle">نیازی برای تأمین ثبت نشده است.</p>}{data.needs.map((n:any,i:number)=><p key={i}>{n.positionName} · {n.name} · نیاز مأموریت {(n.required/1000).toLocaleString('fa-IR')} + ذخیره {(n.reserve/1000).toLocaleString('fa-IR')} − موجودی {(n.held/1000).toLocaleString('fa-IR')} = کسری {(n.shortage/1000).toLocaleString('fa-IR')} {n.unit}</p>)}</>}
 {show('outputs')&&<>
 {!!data.waiting?.length&&<><h4>بسته‌بندی تأیید شده · آمادهٔ دریافت</h4>
 {data.waiting.map((r:any)=><div className="recordline" key={r.serial}><div><strong dir="ltr">{r.serial} · {r.model}</strong>
 <p className="subtle">{r.materialPolicy.startsWith('bom:')?'با کسر قطعات از خط':'دورهٔ گذار · بدون کسر قطعات'}</p></div>
 <button type="button" className="btn primary" onClick={()=>begin('receive_station',r)}>اسکن و دریافت دستگاه</button></div>)}</>}
 {data.waitingAfter&&<button type="button" className="btn" disabled={busy} onClick={()=>more('waiting','waitingAfter')}>دستگاه‌های بیشتر</button>}
 {!!data.lineFinished?.length&&<><h4>موجودی محصول نهایی خط · آمادهٔ ارسال</h4>
 {!data.productDestinations?.length&&<p role="alert">انبار مقصد فعالی که هم مواد اولیه و هم محصول نهایی بپذیرد پیدا نشد. تنظیمات انبار مقصد را بررسی کنید.</p>}
 <button className="btn primary" type="button" disabled={!data.productDestinations?.length} onClick={()=>setSend('')}>ارسال به انبار مرکزی</button></>}
 {!!data.inTransit?.length&&<><h4>در انتظار دریافت مقصد</h4>{data.inTransit.map((h:any)=><details key={h.id}><summary>{data.productDestinations.find((w:any)=>w.id===h.warehouseId)?.name} · {h.id.slice(0,8)} · دریافت {h.received} از {h.total} · مانده {h.pending.length}</summary><p dir="ltr">{h.pending.join(' · ')}</p></details>)}</>}
 {data.transitAfter&&<button type="button" className="btn" disabled={busy} onClick={()=>more('inTransit','transitAfter')}>بارهای بیشتر</button>}
 {!!pendingBuilds.length&&<h4>بسته‌بندی و دریافت محصول تأییدشده</h4>}{lineSection&&!pendingBuilds.length&&!data.waiting?.length&&!data.lineFinished?.length&&!data.inTransit?.length&&<p className="subtle">محصولی منتظر بسته‌بندی یا دریافت نیست.</p>}{pendingBuilds.map((b:any)=><div data-pair-row={JSON.stringify(b.id)} className="recordline" key={b.id}><strong>{b.serial} · {b.data.origin==='line_opening'?b.data.productName:b.data.assembler}</strong><button data-pair-open="worker-custody-panel:53d1d5efd39b" data-pair-item={JSON.stringify([b.id])} className="btn" onClick={()=>begin(b.data.packagedAt?'receive_finished':'package_finished',{deviceId:b.id,revision:b.revision})}>{b.data.packagedAt?'اسکن و تأیید دریافت انبار خط':'ثبت بسته‌بندی'}</button></div>)}</>}
 {!section&&!centralReturns&&<><h4>انبارگردانی دوره‌ای مانده کارگر</h4><button data-pair-open="worker-custody-panel:fcf05af3c17e" className="btn" onClick={()=>begin('count_policy',{everyDays:7,active:true})}>تنظیم دوره شمارش توسط مسئول خط</button>{(data.countRounds||[]).filter((r:any)=>r.data.state==='counting').map((r:any)=><div data-pair-row={JSON.stringify(r.id)} key={r.id}><strong>{data.positions.find((p:any)=>p.id===r.data.positionId)?.name} · دوره {r.data.due}</strong>{r.data.items.filter((i:any)=>!i.counted).map((i:any)=><button data-pair-open="worker-custody-panel:dec92f55e027" data-pair-item={JSON.stringify([i.batchId])} className="btn" key={i.batchId} onClick={()=>begin('count_worker',{positionId:r.data.positionId,batchId:i.batchId,returned:'0'})}>{data.stock.find((s:any)=>s.item_id===i.batchId)?.batch.part||i.batchId}؛ شمارش و تصمیم نگهداری / برگشت</button>)}</div>)}</>}
 {show('returns')&&<><h4>{lineSection?'ارسال و پیگیری مغایرت‌ها':'برگشت مواد از انبار خط به انبار مرکزی'}</h4>{!centralReturns&&<button data-pair-open="worker-custody-panel:9d074a5269c6" className="btn" onClick={()=>begin('dispatch_to_central')}>ارسال مواد از خط به مرکزی</button>}{(centralReturns||lineSection)&&!pendingReturns.length&&<p className="subtle">برگشت بازی برای پیگیری نیست.</p>}{pendingReturns.map((t:any)=><div data-pair-row={JSON.stringify(t.id)} className="recordline" key={t.id}><span>{t.data.warehouseName} · {t.data.quantity/1000} · {t.data.state==='discrepancy'?'مغایرت؛ اصلاح توسط انبار خط':'منتظر دریافت مرکزی'}</span>{(centralReturns?t.data.state!=='discrepancy':!section||t.data.state==='discrepancy')&&<button data-pair-open="worker-custody-panel:e1d117f959bb" data-pair-item={JSON.stringify([t.id])} className="btn" onClick={()=>begin(t.data.state==='discrepancy'?'revise_line_return':'receive_from_line',{transferId:t.id,revision:t.revision,quantity:String((t.data.actual??t.data.quantity)/1000)})}>{t.data.state==='discrepancy'?'اصلاح و ارسال برای تطبیق مجدد':'اسکن و تأیید دریافت مرکزی'}</button>}</div>)}</>}
 {!section&&!data.supervision&&<><h4>انتقال داغی در انتظار دریافت مرکزی</h4>{data.scrapTransfers.filter((t:any)=>t.data.state==='pending').map((t:any)=><div data-pair-row={JSON.stringify(t.id)} className="recordline" key={t.id}><span>{t.data.warehouseName} · {(t.data.quantity/1000).toLocaleString('fa-IR')}</span><button data-pair-open="worker-custody-panel:bf16b85ae81c" data-pair-item={JSON.stringify([t.id])} className="btn" onClick={()=>begin('receive_scrap',{transferId:t.id,revision:t.revision})}>اسکن و تأیید دریافت</button></div>)}
 <h4>درخواست‌های فروش ضایعات برای مالی</h4>{centralReturns&&(data.scrapWarehouses.length?<button type="button" className="btn" onClick={()=>begin('request_scrap_sale')}>درخواست فروش ضایعات</button>:<p className="subtle">انبار داغی فعالی در محدودهٔ مسئولیت شما نیست.</p>)}{data.scrapSaleRequests.map((r:any)=><p key={r.id}>{r.data.reason} · {(r.data.quantity/1000).toLocaleString('fa-IR')} · در انتظار بررسی مالی</p>)}</>}
 {show('outputs')&&<><h4>شمارش و دریافت خروجی کارگر</h4>{lineSection&&!pendingOutputs.length&&<p className="subtle">خروجی در انتظار دریافت نیست.</p>}{pendingOutputs.map((o:any)=><div data-pair-row={JSON.stringify(o.id)} className="recordline" key={o.id}><div><strong>{o.data.positionName} · {o.data.good.toLocaleString('fa-IR')} عدد</strong><p>{o.data.state==='awaiting_materials'?'نیازمند رفع کمبود مواد':'در انتظار شمارش و تأیید انباردار'}</p></div><button data-pair-open="worker-custody-panel:bfd7d912e0a2" data-pair-item={JSON.stringify([o.id])} className="btn primary" onClick={()=>begin('receive_output',{outputId:o.id,revision:o.revision})}>بررسی و تأیید دریافت</button></div>)}</>}
 {show('materials')&&<><h4>موجودی نزد کارگر / جایگاه</h4>{(lineSection||data.supervision)&&!data.stock.some((s:any)=>s.warehouse.startsWith('worker:'))&&<p className="subtle">مانده‌ای نزد کارگران ثبت نشده است.</p>}{data.stock.filter((s:any)=>s.warehouse.startsWith('worker:')).map((s:any)=><p key={s.id}>{data.positions.find((p:any)=>'worker:'+p.id===s.warehouse)?.name||'جایگاه تولید'} · {s.batch.part||s.batch.partCode} · بچ {s.batch.code} · {(s.quantity/1000).toLocaleString('fa-IR')} {s.batch.unit}</p>)}</>}
 {!section&&!centralReturns&&<><h4>قطعات نامنطبق</h4>{data.supervision&&!data.nonconforming.length&&<p className="subtle">قطعه‌ای در انتظار عیب‌یابی نیست.</p>}{data.nonconforming.filter((n:any)=>n.data.state!=='closed').map((n:any)=><div data-pair-row={JSON.stringify(n.id)} className="recordline" key={n.id}><div><strong>{n.data.reason}</strong><p>مانده: {(n.data.remaining/1000).toLocaleString('fa-IR')}</p></div><div className="tools">{n.data.state==='pending'?<button data-pair-open="worker-custody-panel:f27ac55f7122" data-pair-item={JSON.stringify([n.id])} className="btn" onClick={()=>begin('assign_diagnosis',{nonconformingId:n.id,revision:n.revision})}>تخصیص عیب‌یابی توسط مسئول خط</button>:data.supervision?<span className="subtle">ارجاع شده</span>:['repair_complete','declare_scrap'].map(mode=><button data-pair-open="worker-custody-panel:a4b12a1b88ee" data-pair-item={JSON.stringify([mode,n.id])} className="btn" key={mode} onClick={()=>begin(mode,{nonconformingId:n.id,revision:n.revision})}>{titles[mode]}</button>)}</div></div>)}</>}
 <Dialog open={!!draft} onOpenChange={v=>{if(!v&&!busy)setDraft(null)}}><DialogContent className="modal sm:max-w-3xl" dir="rtl"><DialogTitle style={lineSection||centralReturns||data.supervision||draft?.mode==='request_scrap_sale'?{paddingInline:32}:undefined}>{titles[draft?.mode]||'گردش کارگر'}</DialogTitle><DialogDescription>اطلاعات واقعی تحویل را بررسی و ثبت کنید.</DialogDescription><BatchScanFormPassport sourceId={draft?.transferId}/>{draft&&<form data-work-operation={draft?.id} onSubmit={save}>{error&&<p role="alert" className="notice error">{error}</p>}

 {draft.mode==='production_position'&&<label className="field">عنوان جایگاه<input required maxLength={120} value={draft.title||''} onChange={e=>change('title',e.target.value)}/></label>}
 {draft.mode==='count_policy'&&<><MaterialSelect title="جایگاه / کارگر" value={draft.positionId} onChange={v=>change('positionId',v)} choices={data.positions.map((p:any)=>({id:p.id,code:'',name:p.name}))}/><label className="field">فاصله دوره‌ها به روز<input required type="number" min="1" max="366" value={draft.everyDays} onChange={e=>change('everyDays',Number(latinDigits(e.target.value)))}/></label><label><input type="checkbox" checked={draft.active} onChange={e=>change('active',e.target.checked)}/>دوره فعال</label></>}
 {draft.mode==='dispatch_to_central'&&<><MaterialSelect title="بچ موجود در انبار خط" value={draft.batchId} onChange={v=>change('batchId',v)} choices={data.stock.filter((s:any)=>s.warehouse==='line').map((s:any)=>({id:s.item_id,materialId:materialIdForCode(s.batch.partCode),code:s.batch.code,name:s.batch.part||s.batch.partCode}))}/><MaterialSelect title="انبار مرکزی مقصد" value={draft.warehouseId||''} onChange={v=>change('warehouseId',v)} choices={data.centralWarehouses.map((w:any)=>({id:w.id,code:'',name:w.name}))}/></>}
 {['dispatch_to_central','receive_from_line','revise_line_return'].includes(draft.mode)&&<label className="field">مقدار واقعی<input required value={draft.quantity} onChange={e=>change('quantity',e.target.value)}/></label>}
 {['dispatch_to_central','receive_from_line'].includes(draft.mode)&&<label className="field">اسکن بارکد بچ<input required value={draft.scannedCode} onChange={e=>change('scannedCode',e.target.value)}/></label>}
 {draft.mode==='receive_from_line'&&(()=>{
  const warehouseId=data.lineReturns.find((row:any)=>row.id===draft.transferId)?.data.warehouseId;
  return <>
   <StorageAddressField warehouseId={warehouseId} options={data.centralWarehouses.find((w:any)=>w.id===warehouseId)?.locations||[]} value={draft.location||''} onChange={location=>change('location',location)}/>
   <label className="field">یادداشت این بچ در محل<textarea maxLength={500} value={draft.locationNote||''} onChange={e=>change('locationNote',e.target.value)}/></label>
  </>;
 })()}
 {draft.mode==='revise_line_return'&&<label className="field">توضیح بررسی و اصلاح<input required value={draft.reason} onChange={e=>change('reason',e.target.value)}/></label>}
 {(movement||['count_worker','set_buffer','assign_diagnosis','package_finished'].includes(draft.mode))&&<MaterialSelect title="جایگاه / کارگر" value={draft.positionId} onChange={v=>change('positionId',v)} choices={data.positions.map((p:any)=>({id:p.id,code:'',name:p.name}))}/>}
 {(movement||draft.mode==='count_worker')&&<><MaterialSelect title="کالا و بچ" value={draft.batchId} onChange={v=>change('batchId',v)} choices={stock.map((s:any)=>({id:s.item_id,materialId:materialIdForCode(s.batch.partCode),code:s.batch.code||s.item_id,name:(s.batch.part||s.batch.partCode)+' · '+(s.quantity/1000).toLocaleString('fa-IR')+' '+s.batch.unit}))}/><label className="field">اسکن بارکد بچ<input required autoComplete="off" value={draft.scannedCode} onChange={e=>change('scannedCode',e.target.value)}/></label></>}
 {(movement||['repair_complete','declare_scrap'].includes(draft.mode))&&<label className="field">تعداد / مقدار<input required inputMode="decimal" value={draft.quantity} onChange={e=>change('quantity',e.target.value)}/></label>}
 {['reject_parts','repair_complete','declare_scrap','count_worker'].includes(draft.mode)&&<label className="field">علت / شرح<input required value={draft.reason} onChange={e=>change('reason',e.target.value)}/></label>}
 {['dispatch_scrap','request_scrap_sale'].includes(draft.mode)&&<><MaterialSelect title="انبار داغی مرکزی" value={draft.warehouseId||''} onChange={v=>{change('warehouseId',v);change('batchId','')}} choices={data.scrapWarehouses.map((w:any)=>({id:w.id,code:'',name:w.name}))}/><MaterialSelect title="بچ داغی" value={draft.batchId} onChange={v=>change('batchId',v)} choices={data.stock.filter((s:any)=>draft.mode==='dispatch_scrap'?s.warehouse==='line_scrap':s.warehouse==='scrap:'+draft.warehouseId).map((s:any)=>({id:s.item_id,materialId:materialIdForCode(s.batch.partCode),code:s.batch.code,name:s.batch.part||s.batch.partCode}))}/></>}
 {['dispatch_scrap','receive_scrap','request_scrap_sale'].includes(draft.mode)&&<label className="field">تعداد / مقدار<input required inputMode="decimal" value={draft.quantity} onChange={e=>change('quantity',e.target.value)}/></label>}
 {draft.mode==='receive_station'&&<><strong dir="ltr">{draft.serial} · {draft.model}</strong><p role="status" className="notice">{receiptMessage(draft.materialPolicy)}</p></>}
 {(draft.mode==='receive_station'||draft.mode==='receive_finished'&&data.builds.some((r:any)=>r.id===draft.deviceId&&r.data.origin==='line_opening'))&&<label style={{display:'flex',alignItems:'center',gap:10,paddingBlock:10,cursor:'pointer'}}><input type="checkbox" style={{width:20,height:20,flexShrink:0,accentColor:'#187457'}} required checked={!!draft.labelVerified} onChange={e=>change('labelVerified',e.target.checked)}/>لیبل چاپ‌شده را با سریال روی دستگاه تطبیق دادم.</label>}
 {['dispatch_scrap','receive_scrap','receive_finished','receive_station'].includes(draft.mode)&&<label className="field">اسکن بارکد / سریال<input required autoComplete="off" value={draft.scannedCode} onChange={e=>change('scannedCode',e.target.value)}/></label>}
 {draft.mode==='request_scrap_sale'&&<label className="field">شرح درخواست<input required value={draft.reason} onChange={e=>change('reason',e.target.value)}/></label>}
 {draft.mode==='count_worker'&&<><label className="field">مقدار شمارش واقعی<input required inputMode="decimal" value={draft.actual||''} onChange={e=>change('actual',e.target.value)}/></label><label className="field">مقدار برگشت به انبار خط؛ باقی نزد کارگر می‌ماند<input required inputMode="decimal" value={draft.returned||''} onChange={e=>change('returned',e.target.value)}/></label></>}
 {draft.mode==='set_buffer'&&<><MaterialSelect title="کالا" value={draft.materialId||''} onChange={v=>change('materialId',v)} choices={data.materials.map((m:any)=>({id:m.id,code:m.code,name:m.name}))}/><label className="field">ذخیره هدف (علاوه بر نیاز مأموریت)<input required inputMode="decimal" value={draft.quantity} onChange={e=>change('quantity',e.target.value)}/></label></>}
 {draft.mode==='physical_output'&&<><MaterialSelect title="مأموریت تولید" value={draft.jobId||''} onChange={v=>{change('jobId',v);change('revision',data.jobs.find((j:any)=>j.id===v)?.revision)}} choices={data.jobs.filter((j:any)=>j.data.state==='open').map((j:any)=>({id:j.id,code:'',name:j.data.memberName+' · '+j.data.partName+' · '+j.data.step.title}))}/><label className="field">تعداد تحویل‌شده<input required type="number" min="1" value={draft.good??''} onChange={e=>change('good',Number(e.target.value))}/></label></>}
 {draft.mode==='receive_output'&&<p className="notice">با تأیید، تعداد به نام تولیدکننده ثبت و مواد از موجودی مجازی همان جایگاه کسر می‌شود. در صورت کمبود، خروجی تا رفع مغایرت معلق می‌ماند.</p>}
 <div className="tools"><button className="btn primary" disabled={busy} type="submit">تأیید و ثبت</button><button data-pair-open="worker-custody-panel:fed67c781cfe" className="btn" type="button" disabled={busy} onClick={()=>setDraft(null)}>بستن</button></div></form>}</DialogContent></Dialog>
 </section>;
}
