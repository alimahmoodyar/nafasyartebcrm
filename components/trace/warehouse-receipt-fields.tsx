'use client';
import {useEffect,useState} from 'react';
import {warehousePath} from '@/lib/warehouse-tree';
import {acceptsStock,warehouseTypes,stockCategories,groupKeys,stockGroups,selectedMaterialCodes,materialCodes,toggleStockGroup,type StockCategory} from '@/lib/warehouse-receipt-policy';
export function WarehouseKeeperField({draft,warehouses,onChange}:{draft:any;warehouses:any[];onChange:(patch:any)=>void}){
 const [query,search]=useState(''),[people,list]=useState<any[]>([]),[error,warn]=useState(''),[busy,wait]=useState(false);
 const office=!!(draft.directOffice||draft.officeSourceId);
 const profileId=office?'home-sales':draft.warehouseType==='production_line'?'line-store':'central-store';
 const current=warehouses.find(w=>w.id===draft.warehouseId);
 const keepers=(current?.inventoryMembers||[]).filter((m:any)=>!m.inherited);
 const available=draft.active&&!draft.parentId&&draft.warehouseType!=='quarantine'&&!draft.internalQuarantine;
 const choice=draft.keeperChoice;
 useEffect(()=>{
  if(choice&&(!available||choice.profileId!==profileId))onChange({keeperChoice:undefined});
 },[profileId,available]);
 useEffect(()=>{
  list([]);warn('');
  if(!available||!query.trim()||choice)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const r=await fetch('/api/users/roles?'+new URLSearchParams({q:query,tab:'all'}),{cache:'no-store',signal:controller.signal});
    const data=await r.json() as {error?:string;people:any[];selected:{name:string;memberRevision:number;assignmentRevision:number}};if(!r.ok)throw Error(data.error);
    const matches=data.people.filter((p:any)=>p.ready&&p.internal&&(!office||p.bindings.some((v:any)=>v.profileId==='home-sales')));
    if(!controller.signal.aborted){list(matches);if(!matches.length)warn(office?'مسئول فروش خانگی با این نام پیدا نشد.':'کارمند فعال با پرونده تأییدشده پیدا نشد.')}
   }catch{if(!controller.signal.aborted)warn('دریافت فهرست افراد انجام نشد.')}
  },250);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[query,profileId,available,choice]);
 async function choose(id:string,confirmTransition=false){
  wait(true);warn('');
  try{
   const r=await fetch('/api/users/roles?memberId='+encodeURIComponent(id),{cache:'no-store'});
   const data=await r.json() as {error?:string;people:any[];selected:{name:string;memberRevision:number;assignmentRevision:number}};if(!r.ok)throw Error(data.error);
   const p=data.selected;
   onChange({keeperChoice:{id,profileId,confirmTransition,name:p.name,revision:p.memberRevision,assignmentRevision:p.assignmentRevision}});
   search('');
  }catch{warn('بررسی دسترسی فرد انجام نشد.')}finally{wait(false)}
 }
 if(!available)return null;
 return <div className="wide">
  <strong>مسئول انبار</strong>
  {keepers.length>0&&<p>مسئول فعلی · {keepers.map((m:any)=>m.name).join('، ')} — برای لغو مسئولیت از «افراد و نقش‌ها» اقدام کنید.</p>}
  {!choice&&!office&&current&&((current.data.warehouseType==='production_line')!==(profileId==='line-store'))&&keepers.map((m:any)=><button type="button" className="btn" key={m.id} disabled={busy} onClick={()=>choose(m.id,true)}>تغییر ابزار {m.name} به مسئول انبار {draft.name} با حفظ سایر نقش‌ها</button>)}
  {choice?<p>{choice.confirmTransition?'تغییر ابزار با ذخیره انبار · ':''}{choice.name} · {office?'فروش و ورود و خروج همین دفتر':'مسئول '+(/^انبار /.test(draft.name)?draft.name:'انبار '+draft.name)} <button type="button" className="btn" onClick={()=>onChange({keeperChoice:undefined})}>لغو انتخاب</button></p>:<>
   <label className="field">{keepers.length?'افزودن مسئول دیگر':'انتخاب مسئول'}<input disabled={busy} value={query} placeholder={office?'نام مسئول فروش محصولات خانگی':'نام یا کد پرسنلی'} onChange={e=>search(e.target.value)}/></label>
   {people.map(p=><button type="button" className="btn" disabled={busy||keepers.some((m:any)=>m.id===p.id)} key={p.id} onClick={()=>choose(p.id)}>{p.name} · {p.code}</button>)}
  </>}
  {error&&<p role="status">{error}</p>}
  <p className="subtle">{choice?.confirmTransition?'با ثبت، ابزارهای قبلی همین انبار جایگزین می‌شوند. سایر نقش‌ها حفظ می‌شوند.':'با تأیید و ثبت، مسئولیت این انبار به دسترسی‌های فرد اضافه می‌شود. دسترسی‌های قبلی حفظ می‌شوند.'}</p>
 </div>
}
export function OfficeWarehouseFields({draft,warehouses,onChange}:{draft:any;warehouses:any[];onChange:(patch:any)=>void}){
 const saved=warehouses.find(w=>w.id===draft.warehouseId)?.data;
 const locked=!!saved?.officeSourceId;
 const enabled=locked||!!draft.directOffice||!!draft.officeSourceId;
 const postal=!!draft.postalSales;
 const sources=warehouses.filter(w=>w.data.active&&!w.data.deletedAt&&!w.data.internalQuarantine&&!w.data.directOffice&&!w.data.officeSourceId&&!w.data.serviceDomain&&acceptsStock(w.data,'finished')&&w.id!==draft.warehouseId);
 return <>
  {(enabled||!postal&&!draft.directReceiptEnabled)&&<label className="flow-check wide"><input type="checkbox" checked={enabled} disabled={locked||!!saved?.directOffice}
   onChange={e=>onChange({directOffice:e.target.checked,officeSourceId:'',...(e.target.checked?{warehouseType:'storage',directReceiptEnabled:false,stockCategories:[...new Set([...(draft.stockCategories||[]),'finished'])]}:{})})}/> فروش مستقیم به مصرف‌کننده از انبار اختصاصی دفتر</label>}
  {!enabled&&<label className="flow-check wide"><input type="checkbox" checked={postal}
   onChange={e=>onChange({postalSales:e.target.checked,...(e.target.checked&&draft.stockCategories?.length?{stockCategories:[...new Set([...draft.stockCategories,'finished'])]}:{})})}/> فروش مستقیم با ارسال پستی توسط انباردار</label>}
  {postal&&<p className="subtle">در «افراد و نقش‌ها» این انبار را برای ثبت سفارش به مسئول فروش محصولات خانگی اختصاص دهید. انباردار پس از تأیید مالی، سریال و کد رهگیری پست را ثبت می‌کند. دریافت مواد و تأمین سایر انبارها برقرار می‌ماند.</p>}
  {enabled&&<>
   <label className="field">انبار تأمین‌کننده برای رفع کسری (اختیاری)
    <select disabled={locked} value={draft.officeSourceId||''} onChange={e=>onChange({officeSourceId:e.target.value})}>
     <option value="">فعلاً تعیین نمی‌کنم</option>
     {sources.map(w=><option key={w.id} value={w.id}>{warehousePath(warehouses,w.id)}</option>)}
    </select>
   </label>
   <p className="subtle">دفتر انبار مستقل دارد. انتخاب تأمین‌کننده فقط برای درخواست کسری است و رابطهٔ انبار مادر ایجاد نمی‌کند. {locked?'برای حفظ تعهدات، اتصال ثبت‌شده قابل تغییر نیست.':!sources.length?'انبار فعال با امکان نگهداری محصول نهایی پیدا نشد.':'محصول نهایی باید در هر دو انبار مجاز باشد.'}</p>
  </>}
 </>;
}
export function WarehouseReceiptPolicyFields({draft,warehouses,onChange}:{draft:any;warehouses:any[];onChange:(patch:any)=>void}){
 const type=draft.warehouseType||'other',enabled=type==='storage'&&draft.directReceiptEnabled===true;
 const selected:StockCategory[]=draft.stockCategories||[];
 const codes=selectedMaterialCodes(selected);
 const partial=codes.length>0&&codes.length<materialCodes.length;
 return <><label className="field">نوع انبار<select required value={type} onChange={e=>onChange({warehouseType:e.target.value,...(e.target.value!=='storage'?{directReceiptEnabled:false}:{})})}>{Object.entries(warehouseTypes).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
 <label className="flow-check"><input type="checkbox" checked={draft.periodOpening===true} onChange={e=>onChange({periodOpening:e.target.checked})}/>ثبت موجودی ابتدای دوره در همین انبار</label>
 <label className="flow-check"><input type="checkbox" disabled={type!=='storage'} checked={enabled} onChange={e=>onChange({directReceiptEnabled:e.target.checked})}/>اجازه دریافت مستقیم مواد اولیه از خرید دارد</label>
 <fieldset className="wide" style={{gridColumn:'1 / -1',minWidth:0,border:'1px solid #ccd7e4',borderRadius:12,padding:16}}>
  <legend>اقلام قابل نگهداری</legend>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%, 250px),1fr))',gap:12}}>
   {groupKeys.map(key=>{
    const mixed=key==='materials'&&partial;
    return <label className="flow-check" key={key}>
     <input type="checkbox" ref={el=>{if(el)el.indeterminate=mixed;}}
      checked={key==='materials'?codes.length===materialCodes.length:selected.includes(key)}
      onChange={e=>onChange({stockCategories:toggleStockGroup(selected,key,e.target.checked)})}/>
     {stockGroups[key]}
    </label>;
   })}
  </div>
  {partial&&<p role="status" className="subtle">در این گروه فقط «{codes.map(key=>stockCategories[key]).join('، ')}» مجاز است. برای پذیرش کل گروه، «مواد اولیه و قطعات» را انتخاب کنید.</p>}
  {!partial&&<p className="subtle">{draft.stockCategories===undefined&&draft.warehouseId?'هنوز تنظیم نشده است. تا زمان انتخاب، دریافت اقلام طبق روال قبلی ادامه دارد.':'می‌توانید چند دسته را انتخاب کنید. تغییر دسته‌ها موجودی و سوابق قبلی را تغییر نمی‌دهد.'}</p>}
 </fieldset>
 {enabled&&<><label className="field">قرنطینه ورودی<select value={draft.quarantineWarehouseId||''} onChange={e=>onChange({quarantineWarehouseId:e.target.value})}><option value="">ساخت خودکار قرنطینه زیر این انبار</option>{warehouses.filter(w=>w.data.active&&w.data.parentId===draft.warehouseId&&w.data.warehouseType==='quarantine').map(w=><option key={w.id} value={w.id}>{w.data.name}</option>)}</select></label><p className="notice wide">هر محموله ابتدا به این قرنطینه و کارتابل کنترل کیفیت می‌رود. موجودی فقط پس از کنترل کیفیت و تأیید جانمایی قابل استفاده می‌شود.</p></>}
 {type==='production_line'&&<p className="notice wide">ورود مستقیم خرید به خط تولید مجاز نیست. ثبت ابتدای دوره با مجوز مستقل مدیر سامانه انجام می‌شود.</p>}</>;
}
export function ReceiptWarehouseFields({warehouses,value,qcOwner='',onChange,onQcChange}:{warehouses:any[];value:string;qcOwner?:string|string[];onChange:(id:string)=>void;onQcChange:(id:any)=>void}){
 const w=warehouses.find(w=>w.id===value),members=w?.receiptQcMembers||[];
 return <><label className="field">انبار دریافت<select required value={value||''} onChange={e=>onChange(e.target.value)}><option value="">انتخاب انبار دریافت</option>{warehouses.filter(w=>w.canReceive&&w.data.active).map(w=><option key={w.id} value={w.id}>{w.data.name}</option>)}</select></label>
 {w&&<p className="notice wide" role="status">محل ورود خودکار: {w.receiptQuarantine?.name||'قرنطینه تعریف نشده است'}؛ سپس کنترل کیفیت ورودی.</p>}
 {members.length>1?<fieldset className="wide"><legend>مسئولان کنترل کیفیت این محموله</legend><p>بدون انتخاب، برای همه افراد مجاز ارسال می‌شود؛ تأیید یک نفر کافی است.</p>{members.map((m:any)=>{const ids=Array.isArray(qcOwner)?qcOwner:qcOwner?[qcOwner]:[];return <label key={m.id} className="flow-check"><input type="checkbox" checked={ids.includes(m.id)} onChange={e=>onQcChange(e.target.checked?[...ids,m.id]:ids.filter(id=>id!==m.id))}/>{m.name}</label>})}</fieldset>:w&&<p className="subtle wide">{members.length===1?'ارجاع خودکار کنترل کیفیت به '+members[0].name:'محموله تا تعیین مسئول و انجام کنترل کیفیت در قرنطینه می‌ماند.'}</p>}
 {!warehouses.some(w=>w.canReceive&&w.data.active)&&<p className="notice error wide" role="alert">انبار دریافت مجاز و دارای قرنطینه در دسترسی شما نیست؛ مدیر باید قانون دریافت و مسئولیت انبار را تکمیل کند.</p>}</>;
}
