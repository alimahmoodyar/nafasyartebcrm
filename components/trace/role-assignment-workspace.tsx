"use client";
import {personnelCodeLabel} from '@/lib/personnel-code';
import {useEffect,useRef,useState} from 'react';
import {Check,Search,ShieldCheck,Eye,History,RefreshCw} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {isWarehouseKeeperProfile,warehouseRoleWorkspace} from '@/lib/employee-workspaces';
import type {Session} from '@/lib/permissions';
import './role-assignment.css';

const roleKey=(value:string)=>value.replace(/[\s\u200c]+/g,'').replace(/ك/g,'ک').replace(/[يى]/g,'ی');
type Binding={profileId:string;warehouseIds?:string[];agentId?:string};
type WarehouseRole={id:string;warehouseId:string;profileId:string;title:string;active:boolean;aliasWarehouseIds?:string[]};
type Catalog={warehouseRoles:WarehouseRole[];accountId:string;people:any[];profiles:any[];warehouses:any[];agents:any[];total?:number;page?:number;selected?:any};
const categories:Record<string,string>={read:'مشاهده',write:'ثبت و ویرایش',eventStages:'مرحله تولید',financialRead:'مشاهده مالی',financialWrite:'عملیات مالی',treasuryWorkflowRoles:'خزانه‌داری',assetRoles:'اموال',qmsRoles:'کیفیت',personnelRoles:'اداری و پرسنلی',salesRoles:'فروش',transportRoles:'حمل‌ونقل',serviceRoles:'خدمات',serviceDomains:'حوزه خدمات',supplyRoles:'تأمین',warehouses:'نوع انبار',flowRoles:'گردش مواد',program:'برنامه',warehouse:'مسئولیت انبار',finance:'مالی قدیمی',salesAgentId:'نمایندگی فروش',serviceAgentId:'نمایندگی خدمات',hospitalCenterId:'مرکز درمانی'};
const terms:Record<string,string>={personnel:'پرسنلی',inventory:'انبار',qc:'کنترل کیفیت',custodian:'اموال‌دار',disposal:'اسقاط',hr:'اداری',payroll:'حقوق و دستمزد',approver:'تأییدکننده',finance:'مالی',treasury:'خزانه',executive_viewer:'گزارش مدیریت',reporter:'گزارش',manager:'مدیر',staff:'کارشناس',viewer:'مشاهده',report_viewer:'گزارش فروش',agent:'نماینده',driver:'راننده',support:'پشتیبانی',intake:'پذیرش',technician:'سرویسکار',coordinator:'هماهنگی',logistics:'تدارکات',sales:'فروش',production_planning:'برنامه‌ریزی تولید',ceo:'مدیرعامل',engineering:'فنی',domestic:'بازرگانی داخلی',foreign:'بازرگانی خارجی',commerce_manager:'مدیریت بازرگانی',raw:'مواد اولیه',semi:'نیمه‌ساخته',line:'خط تولید',quarantine:'قرنطینه',nonconforming:'نامنطبق',finished:'محصول نهایی',production:'تولید',procurement:'تأمین',home:'خانگی',hospital:'بیمارستانی',product:'محصول',batch:'بچ',device:'دستگاه',event:'رویداد',service:'خدمت',action:'اقدام',distribution:'توزیع',firmware:'نرم‌افزار دستگاه',read:'مشاهده',write:'ویرایش',flow:'گردش مواد',assets:'اموال',sourcing:'استعلام و تأمین',fulfillment:'تحویل خرید',pricing:'قیمت‌گذاری',costing:'بهای تمام‌شده',overview:'نمای کلی',analytics:'گزارش‌ها',serials:'سریال‌ها',guarantees:'ضمانت‌نامه‌ها','finance-control':'کنترل مالی','after-sales':'خدمات پس از فروش','routine-production':'تولید جاری','build-intake':'سفارش ساخت','build-projects':'پروژه ساخت','sales-bank':'بانک فروش','activation-code':'کد فعال‌سازی'};
export function RoleAssignmentWorkspace({owner,onSaved}:{owner:Session;onSaved:()=>void}){
 const [catalog,setCatalog]=useState<Catalog|null>(null),[editor,setEditor]=useState<Catalog|null>(null),[search,setSearch]=useState(''),[tab,setTab]=useState('pending'),[page,setPage]=useState(0),[roleSearch,setRoleSearch]=useState(''),[bindings,setBindings]=useState<Binding[]>([]),[legacy,setLegacy]=useState('keep'),[reason,setReason]=useState(''),[preview,setPreview]=useState<any>(null),[reviewed,setReviewed]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[conflict,setConflict]=useState(false),[version,setVersion]=useState(0),[reviewing,setReviewing]=useState(false);
 const request=useRef<any>(null),sequence=useRef(0),editorSequence=useRef(0),busyRef=useRef(false);
 const headers={'Content-Type':'application/json','x-assistant-account':owner.userId};
 async function api(url:string,init?:RequestInit){
  const controller=new AbortController(),cancel=()=>controller.abort();let timedOut=false;
  init?.signal?.addEventListener('abort',cancel,{once:true});if(init?.signal?.aborted)cancel();
  const timer=setTimeout(()=>{timedOut=true;controller.abort()},25000);
  try{const r=await fetch(url,{cache:'no-store',...init,signal:controller.signal,headers:{...headers,...init?.headers}});let d:any;try{d=await r.json()}catch{throw Error('پاسخ سامانه قابل خواندن نیست؛ صفحه را تازه و دوباره بررسی کنید.');}
   if(d?.accountId&&d.accountId!==owner.userId)throw Error('حساب ورود تغییر کرده؛ صفحه را تازه کنید.');if(!r.ok){if(r.status===409)setConflict(true);throw Error(d?.error||'عملیات انجام نشد.');}return d;
  }catch(e){if(timedOut)throw Error('پاسخ سامانه نرسید؛ برای بررسی نتیجه دوباره تلاش کنید.');if(e instanceof TypeError)throw Error('ارتباط با سامانه برقرار نشد؛ دوباره تلاش کنید.');throw e;}
  finally{clearTimeout(timer);init?.signal?.removeEventListener('abort',cancel);}
 }

 useEffect(()=>{const token=++sequence.current;setLoading(true);const controller=new AbortController(),timer=setTimeout(()=>{api('/api/users/roles?'+new URLSearchParams({q:search,tab,page:String(page)}),{signal:controller.signal}).then(d=>{if(token===sequence.current)setCatalog(d)}).catch(e=>{if(token===sequence.current&&e.name!=='AbortError')setError(e.message)}).finally(()=>{if(token===sequence.current)setLoading(false)});},180);return()=>{clearTimeout(timer);controller.abort()};},[owner.userId,search,tab,page,version]);
 useEffect(()=>{editorSequence.current++;busyRef.current=false;setBusy(false);setReviewing(false);setEditor(null);setPreview(null);setMessage('');setConflict(false);request.current=null;},[owner.userId]);
 function changed(){setPreview(null);setReviewed(false);setConflict(false);setMessage('');request.current=null;}
 async function select(id:string){if(busyRef.current)return;const token=++editorSequence.current;setBusy(true);busyRef.current=true;setError('');setPreview(null);setEditor(null);setConflict(false);request.current=null;try{const d=await api('/api/users/roles?memberId='+encodeURIComponent(id));if(token!==editorSequence.current)return;setEditor(d);setBindings(d.selected.bindings);setLegacy('keep');setReason('');setRoleSearch('');setReviewed(false);}catch(e){if(token===editorSequence.current)setError((e as Error).message)}finally{if(token===editorSequence.current){setBusy(false);busyRef.current=false}}}
 function toggle(id:string){changed();setBindings(b=>b.some(x=>x.profileId===id)?b.filter(x=>x.profileId!==id):[...b,{profileId:id}])}
 function scope(id:string,patch:any){changed();setBindings(b=>b.map(x=>x.profileId===id?{...x,...patch}:x))}
 function toggleWarehouse(role:WarehouseRole){
  changed();
  setBindings(current=>{
   const existing=current.find(binding=>binding.profileId===role.profileId);
   const ids=existing?.warehouseIds||[];
   const roleIds=[role.warehouseId,...(role.aliasWarehouseIds||[])];
   const warehouseIds=ids.some(id=>roleIds.includes(id))?ids.filter(id=>!roleIds.includes(id)):[...ids,role.warehouseId];
   return [...current.filter(binding=>binding.profileId!==role.profileId),...(warehouseIds.length?[{profileId:role.profileId,warehouseIds}]:[])];
  });
 }
 const data=editor||catalog,person=editor?.selected;
 const title=(id:string)=>data?.profiles.find(p=>p.id===id)?.title||id;
 const warehouseRoles=data?.warehouseRoles||[];
 function bindingOptions(values:Binding[]){
  const options=values.flatMap(binding=>{
   if(!isWarehouseKeeperProfile(binding.profileId))return [{key:binding.profileId,label:title(binding.profileId),remove:()=>toggle(binding.profileId)}];
   return (binding.warehouseIds||[]).map(warehouseId=>{
    const role=warehouseRoles.find(w=>w.profileId===binding.profileId&&(w.warehouseId===warehouseId||w.aliasWarehouseIds?.includes(warehouseId)))||{id:warehouseRoleWorkspace(warehouseId),warehouseId,profileId:binding.profileId,title:warehouseId,active:false};
    return {key:role.id,label:role.title,remove:()=>toggleWarehouse(role)};
   });
  });
  return [...new Map(options.map(option=>[option.key,option])).values()];
 }
 const picked=bindingOptions(bindings);
 function permissionLabel(token:string){const [key,value,...rest]=token.split(':');if(key==='warehouse'){const id=token.slice(('warehouse:'+value+':').length);return (terms[value]||value)+' · '+(data?.warehouses.find(w=>w.id===id)?.name||'انبار قبلی: '+id)}return (categories[key]||key)+' · '+(data?.agents.find(a=>a.id===[value,...rest].join(':'))?.name||terms[value]||value);}
 const payload=()=>({memberId:person.id,revision:person.memberRevision,assignmentRevision:person.assignmentRevision,bindings,legacyMode:legacy,reason});
 async function review(){if(busyRef.current||!person)return;const token=editorSequence.current;setBusy(true);busyRef.current=true;setReviewing(true);setError('');setMessage('');setConflict(false);setPreview(null);
  try{const next=await api('/api/users/roles',{method:'POST',body:JSON.stringify({...payload(),mode:'preview'})});if(token!==editorSequence.current)return;if(typeof next?.previewToken!=='string'||!['bindings','programs','added','removed'].every(k=>Array.isArray(next[k])))throw Error('پاسخ پیش‌نمایش کامل نیست؛ صفحه را تازه و دوباره بررسی کنید.');setPreview(next);setReviewed(false);request.current=null;}
  catch(e){if(token===editorSequence.current)setError((e as Error).message)}finally{if(token===editorSequence.current){setBusy(false);busyRef.current=false;setReviewing(false)}}
 }

 async function save(){if(busyRef.current||!preview||conflict)return;const token=editorSequence.current;setBusy(true);busyRef.current=true;setError('');const body=request.current||{...payload(),mode:'save',confirmed:true,reviewedRemovals:reviewed,previewToken:preview.previewToken,requestId:crypto.randomUUID()};request.current=body;try{const result=await api('/api/users/roles',{method:'POST',body:JSON.stringify(body)});if(token!==editorSequence.current)return;if(result?.saved!==true)throw Error('نتیجه ثبت قابل تأیید نیست؛ برای بررسی دوباره تلاش کنید.');setMessage('نقش‌ها با موفقیت ثبت شدند؛ سابقه و دسترسی‌های قبلی طبق بررسی شما حفظ شدند.');setPreview(null);request.current=null;const latest=await api('/api/users/roles?memberId='+encodeURIComponent(person.id));if(token!==editorSequence.current)return;setEditor(latest);setBindings(latest.selected.bindings);setLegacy('keep');setReason('');setVersion(v=>v+1);onSaved();}catch(e){if(token===editorSequence.current)setError((e as Error).message)}finally{if(token===editorSequence.current){setBusy(false);busyRef.current=false}}}
 return <section className="role-assignment" aria-label="تخصیص نقش" dir="rtl">
  <header className="role-heading"><div><h2><ShieldCheck size={22}/> افراد و نقش‌ها</h2><p>تخصیص یک یا چند پروفایل نقش به هر فرد، با بررسی محدوده و دسترسی‌ها</p></div><button className="btn" disabled={busy||loading} onClick={()=>{setVersion(v=>v+1);if(person)void select(person.id)}}><RefreshCw size={16}/>تازه‌سازی</button></header>
  {message&&<p className="notice good" role="status">{message}</p>}{error&&<p className="notice error" role="alert">{error}</p>}
  <div className="role-layout"><aside className="role-people"><h3>انتخاب فرد</h3><label className="role-search"><Search size={17}/><input aria-label="جست‌وجوی فرد" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}} placeholder="نام یا کد پرسنلی"/></label><nav aria-label="وضعیت تخصیص نقش">{[['pending','نیازمند تخصیص'],['assigned','دارای نقش'],['all','همه افراد']].map(([id,label])=><button className={'btn '+(tab===id?'selected':'')} aria-pressed={tab===id} key={id} onClick={()=>{setTab(id);setPage(0)}}>{label}</button>)}</nav>
   {loading&&<p role="status">در حال دریافت افراد…</p>}{!loading&&!catalog?.people.length&&<p className="subtle">فردی در این فهرست نیست.</p>}{catalog?.people.map(p=><button type="button" className={'role-person '+(person?.id===p.id?'selected':'')} key={p.id} disabled={busy} onClick={()=>void select(p.id)}><strong>{p.name}</strong><small>{personnelCodeLabel(p.code)} · {p.bindings.length?'دارای نقش':p.hasPreviousAccess?'دسترسی قبلی؛ نیازمند بررسی':'بدون نقش'}</small>{!p.ready&&<small>{p.reason}</small>}</button>)}
   {!!catalog&&<div className="role-pages"><button className="btn" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>قبلی</button><span>{(page+1).toLocaleString('fa-IR')}</span><button className="btn" disabled={loading||(page+1)*25>=(catalog.total||0)} onClick={()=>setPage(p=>p+1)}>بعدی</button></div>}
  </aside><main className="role-editor">
   {!person?<div className="role-empty"><ShieldCheck size={30}/><h3>ابتدا یک فرد را انتخاب کنید</h3><p>پرونده، اطلاعات ورود و سوابق کاری او محفوظ می‌مانند.</p></div>:<>
    <div className="role-person-card"><strong>{person.name}</strong><span>{personnelCodeLabel(person.code)}</span><span className="badge good">{person.status==='active'?'حساب فعال':'حساب غیرفعال'}</span><small>{person.internal?'اطلاعات پرسنلی از پرونده اداری خوانده می‌شود.':'حساب نمایندگی؛ محدوده سازمانی ثابت است.'}</small></div>
    {!person.ready?<p className="notice">{person.reason}</p>:<fieldset disabled={busy} className="role-fieldset">
     <div className="role-form-columns"><div className="role-options"><h3>پروفایل‌های نقش</h3><label className="role-search"><Search size={17}/><input aria-label="جست‌وجوی نقش" value={roleSearch} onChange={e=>setRoleSearch(e.target.value)} placeholder="جست‌وجوی نام نقش"/></label>
      {warehouseRoles.filter(role=>(role.active||picked.some(item=>item.key===role.id))&&roleKey(role.title).includes(roleKey(roleSearch))).map(role=>{
       const checked=picked.some(item=>item.key===role.id);
       return <article className={'role-choice '+(checked?'selected':'')} key={role.id}><label className="role-check">
        <input type="checkbox" checked={checked} disabled={!role.active&&!checked} onChange={()=>toggleWarehouse(role)}/>
        <span><strong>{role.title}</strong><small>{role.active?'انبار':'انبار غیرفعال'}</small></span>
       </label></article>;
      })}
      {data?.profiles.filter(p=>!isWarehouseKeeperProfile(p.id)&&roleKey(p.title+' '+p.group).includes(roleKey(roleSearch))).map(p=>{const binding=bindings.find(b=>b.profileId===p.id);return <article className={'role-choice '+(binding?'selected':'')} key={p.id}><label className="role-check"><input type="checkbox" checked={!!binding} disabled={!p.operational} onChange={()=>toggle(p.id)}/><span><strong>{p.title}</strong><small>{p.group}{!p.operational?' · هنوز آماده تخصیص نیست':''}</small></span></label><details><summary>نمایش پروفایل</summary><ul>{p.actions.map((a:string,i:number)=><li key={i}>{a}</li>)}</ul></details>
       {binding&&p.id==='home-sales'&&data.warehouses.filter(w=>w.officeSales).map(w=><label key={w.id} className="role-check"><input type="checkbox" checked={!!binding.warehouseIds?.includes(w.id)} onChange={e=>scope(p.id,{warehouseIds:e.target.checked?[...(binding.warehouseIds||[]),w.id]:(binding.warehouseIds||[]).filter((id:string)=>id!==w.id)})}/>{w.postalSales?'ثبت سفارش پستی بدون اختیار خروج کالا':'مسئول فروش مستقیم و ورود و خروج انبار'} · {w.name}</label>)}
       {binding&&p.scope==='warehouses'&&<div className="role-scopes"><strong>انبارهای تحت مسئولیت *</strong>{data.warehouses.map(w=><label className="role-check" key={w.id}><input type="checkbox" checked={!!binding.warehouseIds?.includes(w.id)} onChange={e=>scope(p.id,{warehouseIds:e.target.checked?[...(binding.warehouseIds||[]),w.id]:(binding.warehouseIds||[]).filter(id=>id!==w.id)})}/><span>{w.name}</span></label>)}{!data.warehouses.length&&<p>ابتدا انبار فعال تعریف شود.</p>}</div>}
       {binding&&['salesAgent','serviceAgent'].includes(p.scope)&&<label className="field">نمایندگی فعال *<select value={binding.agentId||''} onChange={e=>scope(p.id,{agentId:e.target.value})}><option value="">انتخاب نمایندگی واقعی</option>{data.agents.filter(a=>p.scope==='salesAgent'?a.type==='sales_agent'&&['representative','reseller'].includes(a.kind):a.type==='as_agent'&&a.domain==='home').map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select></label>}
      </article>})}
     </div><aside className="role-summary" aria-busy={reviewing}><h3>خلاصهٔ تخصیص</h3><p>نقش‌های انتخاب‌شده: {picked.length.toLocaleString('fa-IR')}</p>{picked.map(role=><div className="role-chip" key={role.key}><span>{role.label}</span><button aria-label={'برداشتن نقش '+role.label} type="button" onClick={role.remove}>×</button></div>)}{!picked.length&&<p className="subtle">هیچ پروفایل نقشی انتخاب نشده است.</p>}
      <label className="field">دسترسی‌های پیش از تخصیص نقش<select value={legacy} onChange={e=>{changed();setLegacy(e.target.value)}}><option value="keep">حفظ دسترسی‌های قبلی</option><option value="replace">جایگزینی پس از بررسی حذف دسترسی‌ها</option></select></label><p className="subtle">برداشتن یک نقش، دسترسی مشترک با نقش‌های باقی‌مانده یا دسترسی قبلیِ حفظ‌شده را حذف نمی‌کند.</p>{bindings.some(b=>b.profileId==='production-worker')&&<p className="notice">مشارکت عملی در تولید تابع مشخصات و تأیید حضور در تولید در پرونده اداری است؛ این فرم آن تأیید را تغییر نمی‌دهد.</p>}<label className="field">دلیل تغییر *<textarea maxLength={4000} value={reason} onChange={e=>{changed();setReason(e.target.value)}} placeholder="علت تخصیص یا تغییر مسئولیت"/></label><button type="button" className="btn role-preview-button" aria-haspopup="dialog" aria-expanded={!!preview} disabled={busy||!reason.trim()} onClick={()=>void review()}><Eye size={16}/>{reviewing?'در حال بررسی نقش‌ها…':'بررسی و پیش‌نمایش'}</button><p className="subtle role-preview-help">در مرحلهٔ بعد، تغییرات را می‌بینید و ثبت نهایی را تأیید می‌کنید.</p>{reviewing&&<p className="role-local-feedback" role="status">در حال بررسی نقش‌ها و دسترسی‌ها…</p>}{error&&<p className="notice error role-local-feedback" role="alert">{error}</p>}{message&&<p className="notice good role-local-feedback" role="status">{message}</p>}
     </aside></div>
     <Dialog open={!!preview} onOpenChange={open=>{if(!open&&!busy)setPreview(null)}}>{preview&&<DialogContent className="modal role-assignment role-review-dialog sm:max-w-3xl" dir="rtl" data-workspace-mutation-busy={busy?'true':undefined} showCloseButton={!busy}>
      <header className="role-preview-header"><DialogTitle>بررسی و ثبت نقش‌های {person.name}</DialogTitle><DialogDescription>این مرحله فقط خلاصهٔ تغییرات را نشان می‌دهد. نقش‌ها با زدن «تأیید و ثبت نقش‌ها» اعمال می‌شوند.</DialogDescription></header>
      <section className="role-review" aria-label="پیش‌نمایش تغییرات"><h3>خلاصهٔ تغییرات</h3><p>نقش‌های فعلی: {bindingOptions(person.bindings).map(role=>role.label).join('، ')||'بدون پروفایل نقش'}</p><p>نقش‌های پس از ثبت: {bindingOptions(preview.bindings).map(role=>role.label).join('، ')||'بدون نقش سازمانی'}</p><p>برنامه‌های پس از تغییر: {Array.from(new Set<string>([...preview.programs,...(preview.after?.personnelRoles?.length?['personnel']:[])])).map(id=>terms[id]||id).join('، ')||'فقط امکانات شخصی'}</p><p>{legacy==='keep'?'دسترسی‌های پیشین حساب حفظ می‌شوند.':'دسترسی‌های پیشین با نقش‌های انتخاب‌شده جایگزین می‌شوند.'}</p><p className="role-preview-reason">دلیل تغییر: {reason}</p>
       <div className="role-diff">{[['added','دسترسی‌های افزوده'],['removed','دسترسی‌های حذف‌شونده']].map(([key,label])=><details key={key} open={key==='removed'&&preview.removed.length>0}><summary>{label} ({preview[key].length.toLocaleString('fa-IR')})</summary><ul>{preview[key].map((t:string)=><li key={t}>{permissionLabel(t)}</li>)}</ul></details>)}</div>
       {preview.blocked&&<p className="notice error">فرد کار فرایندی باز دارد؛ پیش از حذف دسترسی، کارها را در بخش مربوط تحویل یا تعیین تکلیف کنید.</p>}{preview.openWork?.length>0&&<details><summary>کارهای باز</summary><ul>{preview.openWork.map((w:any)=><li key={w.id}>{w.title}</li>)}</ul></details>}
       {preview.removed.length>0&&<label className="role-check"><input type="checkbox" disabled={busy} checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/><span>فهرست دسترسی‌های حذف‌شونده را بررسی و تأیید کردم.</span></label>}
       {error&&<p className="notice error role-local-feedback" role="alert">{error}</p>}{conflict&&<p className="notice" role="alert">اطلاعات تغییر کرده است؛ پیش از ثبت، آخرین وضعیت را دریافت کنید. <button type="button" className="btn" disabled={busy} onClick={()=>{setPreview(null);void select(person.id)}}>دریافت آخرین وضعیت</button></p>}
      </section><footer className="role-preview-footer"><button type="button" className="btn primary" disabled={busy||conflict||preview.blocked||preview.removed.length>0&&!reviewed} onClick={()=>void save()}><Check size={17}/>{busy?'در حال ثبت…':'تأیید و ثبت نقش‌ها'}</button><button type="button" className="btn" disabled={busy} onClick={()=>setPreview(null)}>بازگشت به انتخاب نقش‌ها</button></footer>
     </DialogContent>}</Dialog>

    </fieldset>}
    {conflict&&<p role="alert" className="notice">اطلاعات تغییر کرده است. پیش از ثبت، آخرین وضعیت را دریافت کنید. <button className="btn" disabled={busy} onClick={()=>void select(person.id)}>دریافت آخرین وضعیت</button></p>}
    <details className="role-history"><summary>دسترسی‌های فعلی حساب</summary><ul>{person.permissionTokens?.map((t:string)=><li key={t}>{permissionLabel(t)}</li>)}</ul><p className="subtle">این دسترسی‌ها با بازکردن یا بستن فرم تغییر نمی‌کنند.</p></details><details className="role-history"><summary><History size={17}/> سابقه تخصیص نقش ({person.history.length.toLocaleString('fa-IR')})</summary>{person.history.length?person.history.slice().reverse().map((h:any,i:number)=><article key={i}><strong>{h.name}</strong> · {new Date(h.at).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}<p>{h.reason}</p><p>قبل: {h.beforeBindings.map((b:Binding)=>title(b.profileId)).join('، ')||'بدون پروفایل نقش'} ← بعد: {h.afterBindings.map((b:Binding)=>title(b.profileId)).join('، ')||'بدون پروفایل نقش'}</p><small>{h.legacyMode==='keep'?'دسترسی قبلی حفظ شد':'دسترسی قبلی پس از بررسی جایگزین شد'}</small></article>):<p>هنوز تغییری از این فرم ثبت نشده؛ دسترسی‌های فعلی حساب محفوظ هستند.</p>}</details>
   </>}
  </main></div>
 </section>;
}
