'use client';
import {useEffect,useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {normalizedSearch} from '@/lib/premises-contract';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {formatDate,latinDigits,localDay} from '@/lib/persian-date';
import {nextBuildingCharge,billSubscriptionTitle,isSelectablePremises,latestRentals,obligationCenters,obligationLabels,premisesId,rentMatchesFilters,rentRenewalDates,utilityKinds} from '@/lib/treasury-obligations-contract';
import {TreasurySmsAccounting} from './treasury-sms-accounting';
import {GuaranteesPanel} from './guarantees-panel';
import {NumberInput} from './number-input';
import {SolarCalendarDate} from './solar-calendar-date';

const sections={agenda:'سررسیدها',bills:'قبوض و شارژ',rents:'اجاره‌ها',loans:'تسهیلات بانکی',guarantees:'ضمانت‌نامه‌ها',sms:'اعتبار پیامک'} as const;
const forms:Record<string,string>={obligation_subscription:'تعریف اشتراک قبض',obligation_bill:'ثبت قبض دوره',bill_record_payment:'ثبت پرداخت انجام‌شده',
 obligation_property:'تعریف ملک و مرکز هزینه',obligation_rent:'ثبت قرارداد اجاره',obligation_renew_rent:'تمدید اجاره',obligation_submit:'ارسال تعهد برای تأیید مالی',obligation_approve:'تأیید تعهد',
 obligation_return:'بازگشت برای تکمیل',obligation_request:'ایجاد درخواست خزانه'};
Object.assign(forms,{charge_payment:'ثبت پرداخت شارژ',charge_cancel:'لغو اعلام پرداخت',rent_receipt:'ثبت واریز ودیعه',rent_cancel_receipt:'لغو واریز در انتظار',rent_deduction:'ارسال گزارش کسورات',rent_accept:'تأیید کسورات و صدور سند',rent_return:'برگشت گزارش برای اصلاح'});
const states:Record<string,string>={inactive:'غیرفعال',draft:'پیش‌نویس',review:'در انتظار تأیید مالی',active:'فعال',approved:'مصوب',
 ceo_review:'در انتظار مجوز مدیرعامل',partial:'اجرای جزئی',bank_pending:'منتظر تأیید بانک',paid:'تسویه‌شده',terminated:'خاتمه‌یافته',
 closed:'بسته',rejected:'ردشده',cancelled:'متوقف'};
const cash=(value:string,currency='IRR')=>Number(value).toLocaleString('fa-IR',{maximumFractionDigits:6})+' '+(currency==='IRR'?'ریال':currency);
const emptyRentFilters={propertyId:'',state:'',from:'',to:''};
export function TreasuryObligationsPanel({workspace,targetId,refresh,onOpenRequest,onOpenLoan,onLoans,showHeading=true,initialSection='agenda'}:{showHeading?:boolean;initialSection?:'agenda'|'bills';workspace:any;targetId:string;
 refresh:()=>Promise<void>;onOpenRequest:(id:string)=>void;onOpenLoan:(id:string)=>void;onLoans:()=>void}){
 const {records,items,guarantees,allowGuarantees,statuses}=workspace.obligations;
 const [section,setSection]=useState<keyof typeof sections>(initialSection),[selected,setSelected]=useState(targetId),[query,setQuery]=useState('');
 const [mode,setMode]=useState(''),[form,setForm]=useState<any>({}),[working,setWorking]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const [includeSettled,setIncludeSettled]=useState(false),[guaranteeId,setGuaranteeId]=useState('');
 const [propertyQuery,setPropertyQuery]=useState('');
 const [rentFilters,setRentFilters]=useState(emptyRentFilters);
 const today=localDay(),canWrite=workspace.roles.treasury,manage=workspace.roles.manager;
 const subscriptions=records.filter((r:any)=>r.type==='treasury_subscription');
 const chosenSubscription=subscriptions.find((r:any)=>r.id===form.subscriptionId);
 const premises=records.filter(isSelectablePremises);
 const properties=premises.filter((r:any)=>r.data.ownership==='leased');
 const renewing=mode==='obligation_renew_rent';
 const rentEditor=mode==='obligation_rent'||renewing;
 const rentNeedsProperty=mode==='obligation_rent'&&!form.entityId&&properties.length===0;
 const previousRentals=renewing?latestRentals(records):new Map();
 const choices=renewing?properties.filter((p:any)=>previousRentals.has(p.id)):properties;
 const chosenProperty=choices.find((p:any)=>p.id===form.propertyId);
 const missingProperty=rentEditor&&!chosenProperty;
 const renewalBlocked=renewing&&!form.renewedFrom;
 const eligibleSubscriptions=subscriptions.filter((r:any)=>r.data.state!=='inactive'&&premises.some((site:any)=>site.id===premisesId(r.data.locationId)));
 const chosenSite=premises.find((r:any)=>r.id===form.locationId);
 const rentPlaces=Object.fromEntries(records.filter((r:any)=>r.type==='treasury_rent'&&r.data.propertyId)
  .map((r:any)=>[String(r.data.propertyId),String(r.data.location||r.data.title)])) as Record<string,string>;
 const record=records.find((r:any)=>r.id===selected);
 const nextCharge=nextBuildingCharge(record,records);
 const chargeForm=mode==='obligation_subscription'&&form.utilityKind==='buildingCharge';
 const chargeBill=mode==='obligation_bill'&&chosenSubscription?.data.utilityKind==='buildingCharge';
 const formTitle=chargeForm?'برنامه شارژ ساختمان':chargeBill?'ثبت شارژ دوره':forms[mode];
 const {fin,polls={},pending={}}=workspace.obligations;
 const history=polls[selected]||[],draft=pending[selected];
 async function inquire(test=false,detail=false){
  setWorking(true);setSaved('');setError('');
  try{
   const res=await dailyFormFetch('/api/treasury',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(test?{mode:'bill_test'}:{mode:'bill_inquiry',subscriptionId:record.id,revision:record.revision,detail})});
   const result=await res.json() as any;
   if(!res.ok)throw Error(result.error||'استعلام انجام نشد.');
   if(test){
    if(!result.verified)throw Error('دریافت توکن ممکن نشد. اطلاعات اتصال و مجوز استعلام را بررسی کنید.');
    setSaved('توکن استعلام فینوتک با موفقیت دریافت شد.');
   }else{await refresh();window.dispatchEvent(new Event('nafasyar-tasks-changed'));}
  }catch(err){setError((err as Error).message);}finally{setWorking(false);}
 }
 useEffect(()=>{
  const r=records.find((r:any)=>r.id===targetId);
  if(!r)return;
  setSelected(targetId);setSection(['treasury_rent','treasury_property'].includes(r.type)?'rents':'bills');
 },[targetId]);
 const usage=(r:any)=>r?.data.usageLabel||obligationCenters[r?.data.center as keyof typeof obligationCenters];
 const matches=(q:string,...values:any[])=>{
  const haystack=normalizedSearch(values.join(' ')).replace(/ /g,'');
  return normalizedSearch(q).split(' ').every(word=>haystack.includes(word));
 };
 const search=(...values:any[])=>section==='rents'?matches(query,...values):latinDigits(values.join(' ')).toLowerCase().includes(latinDigits(query.trim()).toLowerCase());
 const invalidRentRange=!!(rentFilters.from&&rentFilters.to&&rentFilters.from>rentFilters.to);
 const visibleRecords=records.filter((r:any)=>{
  if(!search(r.data.title,r.data.party,r.data.number,r.data.reference,r.data.location,usage(r)))return false;
  if(section==='bills')return ['treasury_subscription','treasury_bill'].includes(r.type);
  if(r.type!=='treasury_rent'||invalidRentRange)return false;
  return rentMatchesFilters(r.data,rentFilters);
 });
 const begin=(mode:string,r?:any,extra:any={})=>{
  setError('');setSaved('');setPropertyQuery('');setMode(mode);
  setForm({id:crypto.randomUUID(),entityId:r?.id,revision:r?.revision||0,notice:'7',center:'office',
   deposit:'0',...(r?.data||{}),...(mode==='obligation_subscription'&&r?.data.locationId?{locationId:premisesId(r.data.locationId)}:{}),...extra,
   notes:mode==='obligation_rent'?(r?.data.rentNote||r?.data.history?.findLast((entry:any)=>entry.mode==='obligation_rent')?.notes||''):''});
 };
 const selectRenewal=(propertyId:string)=>{
  const previous=previousRentals.get(propertyId);
  setError('');
  if(!previous){setForm({id:crypto.randomUUID(),revision:0});return;}
  const {party,destination,destinationHolder,reference,notice,deposit,rentNote,history}=previous.data;
  setForm({id:crypto.randomUUID(),revision:0,propertyId,renewedFrom:previous.id,renewalRevision:previous.revision,
   party,destination,destinationHolder,reference,notice,deposit,notes:rentNote||history?.findLast((entry:any)=>entry.mode==='obligation_rent')?.notes||'',
   ...rentRenewalDates(previous.data),amount:''});
 };
 const propertyTitle=(r:any)=>r.data.caption||r.data.title||r.data.location;
 const propertyList=(inForm:boolean)=>{
  const sites=inForm?choices:properties;
  const filtered=sites.filter((r:any)=>matches(inForm?propertyQuery:query,r.data.title,r.data.caption,r.data.address,r.data.location))
   .sort((a:any,b:any)=>String(propertyTitle(a)).localeCompare(String(propertyTitle(b)),'fa',{numeric:true}));
  const title=inForm&&renewing?'املاک قابل تمدید':'املاک استیجاری فعال';
  return <section aria-label={title} className="wide" style={{marginBlock:'0.75rem'}}>
   {inForm&&<label className="field">جست‌وجوی ملک استیجاری
    <input type="search" placeholder="نام ملک، نشانی یا شماره واحد" value={propertyQuery}
     onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}} onChange={e=>setPropertyQuery(e.target.value)}/>
   </label>}
   <div role="status" style={{marginBlock:8}}>{title} · {filtered.length.toLocaleString('fa-IR')} مورد</div>
   <div style={{display:'grid',gap:6,maxHeight:inForm?'15rem':'18rem',overflowY:'auto'}}>
    {filtered.map((r:any)=>{
     const picked=inForm&&r.id===form.propertyId;
     return <button key={r.id} type="button" disabled={working} aria-pressed={inForm?picked:undefined}
      className={'btn'+(picked?' primary':'')} style={{display:'flex',justifyContent:'space-between',gap:12,textAlign:'right',whiteSpace:'normal',height:'auto',padding:12}}
      onClick={()=>{
       if(picked)return;
       if(!inForm){begin('obligation_rent',undefined,{propertyId:r.id});return}
       if(renewing)selectRenewal(r.id);else change('propertyId',r.id);
       setPropertyQuery('');
      }}>
      <span style={{minWidth:0,overflowWrap:'anywhere'}}><strong>{propertyTitle(r)}</strong>
       {r.data.address&&<small style={{display:'block'}}>{r.data.address}</small>}</span>
      <span style={{flexShrink:0}}>{picked?'✓ انتخاب‌شده':inForm?'انتخاب':'ثبت اجاره‌نامه'}</span>
     </button>;
    })}
   </div>
   {!filtered.length&&<p>{sites.length?'ملکی با این جست‌وجو پیدا نشد.':inForm&&renewing?'هنوز قرارداد قابل تمدید وجود ندارد. برای اولین قرارداد، «ثبت اجاره‌نامه جدید» را بزنید.':'ملک استیجاری فعالی ثبت نشده است.'}</p>}
   {inForm&&chosenProperty&&<p>ملک انتخاب‌شده · <strong>{propertyTitle(chosenProperty)}</strong></p>}
  </section>;
 };
 const change=(key:string,value:any)=>setForm((f:any)=>({...f,...(key==='utilityKind'?{inquiryKey:'',operator:'',autoDays:0}:{}),[key]:value}));
 async function save(){
  setWorking(true);setError('');
  try{
   const response=await dailyFormFetch('/api/treasury',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...form,mode:renewing?'obligation_rent':mode,confirmed:true})}),result=await response.json() as {id:string;error?:string};
   if(!response.ok)throw Error(result.error);
   setMode('');setSaved('ثبت شد.');window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   await refresh();
   if(mode==='obligation_request'){onOpenRequest(result.id);return;}
   setSelected(mode==='bill_record_payment'?form.caseId:result.id);
  }catch(e){setError((e as Error).message);}finally{setWorking(false);}
 }
 async function upload(file:File){
  setWorking(true);setError('');
  try{
   const q=new URLSearchParams({id:crypto.randomUUID(),caseId:selected,filename:file.name});
   const response=await dailyFormFetch('/api/treasury/files?'+q,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
   const result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error);
   await refresh();setSaved('مدرک بارگذاری شد.');
  }catch(e){setError((e as Error).message);}finally{setWorking(false);}
 }
 const input=(key:string,label:string,required=true)=><label className="field" key={key}>{label}<NumberInput fieldKey={key}
  required={required} value={form[key]??''} onChange={e=>change(key,latinDigits(e.target.value))}/></label>;
 const select=(key:string,label:string,options:Record<string,string>)=><label className="field" key={key}>{label}<select required
  value={form[key]||''} onChange={e=>change(key,e.target.value)}><option value="">انتخاب کنید</option>
  {Object.entries(options).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
 const date=(key:string,label:string,required=true)=><SolarCalendarDate key={key} label={label} required={required} value={form[key]||''} onChange={value=>change(key,value)}/>;
 const button=(mode:string,r?:any,extra?:any)=><button type="button" className="btn" disabled={working} onClick={()=>begin(mode,r,extra)}>{forms[mode]}</button>;
 const caseFiles=workspace.files.filter((file:any)=>file.caseId===record?.id);
 const caseItems=items.filter((item:any)=>item.caseId===record?.id);
 const refund=caseItems.find((item:any)=>item.kind==='rent_refund');
 const bankName=(a:any)=>[a.data.title||a.data.name,a.data.number].filter(Boolean).join(' · ');
 const chargePayments=(workspace.requests||[]).filter((r:any)=>r.data.directCharge&&r.data.obligation?.caseId===record?.id);
 const refundRequests=(workspace.requests||[]).filter((r:any)=>r.data.obligation?.caseId===record?.id&&r.data.obligation?.kind==='rent_refund');
 const refundPending=refundRequests.filter((r:any)=>r.data.pendingBankPayment);
 const cut=record?.data.refundCut;
 const refundFree=refund?Number(refund.remaining)-refundPending.reduce((n:number,r:any)=>n+Number(r.data.pendingBankPayment.amount),0):0;
 const refundJournals=statuses.filter((e:any)=>e.caseId===record?.id&&e.itemKey==='return');
 const [copyStatus,setCopyStatus]=useState('');
 async function copyRent(value:string){
  try{await navigator.clipboard.writeText(latinDigits(value).replace(/[\s,٬]/g,''));setCopyStatus('کپی شد.');}
  catch{setCopyStatus('کپی خودکار ممکن نشد. مقدار را انتخاب و کپی کنید.');}
 }
 const loanRows=workspace.loans.flatMap((loan:any)=>loan.balance.installments.map((entry:any)=>({loan,...entry})));
 const show=(item:any)=>search(item.title)&& (includeSettled||item.remaining!=='0');
 const openGuarantee=(id:string)=>{setGuaranteeId(id);setSection('guarantees');};
 const itemRow=(item:any,caseLink=false)=>{
  const events=statuses.filter((event:any)=>event.caseId===item.caseId&&event.itemKey===item.key);
  const guarantee=guarantees.find((g:any)=>g.id===item.caseId);
  return <article className="card" key={item.caseId+':'+item.key}>
   <strong>{item.title}</strong>
   <p>{formatDate(item.due)} · {cash(item.amount)} · {item.direction==='in'?'دریافت':'پرداخت'} · {item.remaining==='0'?'تسویه‌شده':item.requestState?states[item.requestState]:'مانده '+cash(item.remaining)}</p>
   {item.accrualDay&&<small>تاریخ شناسایی هزینه {formatDate(item.accrualDay)}</small>}
   {events.length>0&&<p>{events.filter((event:any)=>event.journalId&&event.eventState==='posted').length.toLocaleString('fa-IR')} سند قطعی
    {events.some((event:any)=>event.eventState==='pending')?' · در صف حسابداری':''}</p>}
   {events.filter((event:any)=>event.issue).map((event:any,i:number)=><p key={i} className="notice">{event.issue}</p>)}
   {item.movementCount>0&&<small>{item.reconciled.toLocaleString('fa-IR')} از {item.movementCount.toLocaleString('fa-IR')} گردش تطبیق شده</small>}
   <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
    {item.requestId&&<button type="button" className="btn" onClick={()=>onOpenRequest(item.requestId)}>باز کردن درخواست و گردش</button>}
    {canWrite&&!item.requestId&&item.remaining!=='0'&&item.kind!=='rent_refund'&&button('obligation_request',undefined,{caseId:item.caseId,itemKey:item.key,
     kind:item.kind,title:item.title,amount:item.remaining,due:item.due})}
    {caseLink&&<button type="button" className="btn" onClick={()=>{
     if(guarantee){openGuarantee(guarantee.id);return;}
     setSelected(item.caseId);setSection(item.kind.startsWith('rent')?'rents':'bills');
    }}>باز کردن پرونده</button>}
   </div>
  </article>;
 };
 const agenda=[
  ...items.filter(show).map((item:any)=>({date:item.due,key:item.caseId+':'+item.key,content:itemRow(item,true)})),
  ...workspace.loans.filter((loan:any)=>loan.data.drawRequestId&&search(loan.data.title)).flatMap((loan:any)=>{
   const request=workspace.requests.find((row:any)=>row.id===loan.data.drawRequestId);
   if(!request||request.remaining==='0'&&!includeSettled||['rejected','cancelled'].includes(request.data.state))return [];
   return [{date:request.data.due,key:loan.id+':draw',content:<article className="card">
    <strong>دریافت از بانک · {loan.data.title}</strong><p>{formatDate(request.data.due)} · مانده {cash(request.remaining)}</p>
    <button className="btn" type="button" onClick={()=>onOpenRequest(request.id)}>باز کردن درخواست دریافت</button>
   </article>}];
  }),
  ...loanRows.filter((item:any)=>search(item.loan.data.title,item.id)&&(includeSettled||item.totalRemaining!=='0')).map((item:any)=>({
   date:item.due,key:item.loan.id+':'+item.id,content:<article className="card"><strong>{item.loan.data.title} · قسط {item.id}</strong>
    <p>{formatDate(item.due)} · مانده {cash(item.totalRemaining)}</p><button className="btn" type="button" onClick={()=>
     item.requestId?onOpenRequest(item.requestId):onOpenLoan(item.loan.id)}>باز کردن {item.requestId?'درخواست قسط':'پرونده تسهیلات'}</button></article>})),
  ...guarantees.filter((g:any)=>g.data.nextDue&&['approved','active','terminated'].includes(g.data.state)&&search(g.data.number,g.data.bank)).map((g:any)=>({
   date:g.data.nextDue,key:g.id,content:<article className="card"><strong>ضمانت‌نامه {g.data.number} · {g.data.bank}</strong>
    <p>{formatDate(g.data.nextDue)} · {g.data.nextAction||states[g.data.state]||'پیگیری پرونده'}</p>
    <button className="btn" type="button" onClick={()=>openGuarantee(g.id)}>باز کردن ضمانت‌نامه</button></article>})),
  ...records.filter((r:any)=>r.type==='treasury_rent'&&r.data.state==='active'&&r.data.to>=today&&search(r.data.title)).map((r:any)=>({
   date:r.data.to,key:r.id+':renewal',content:<article className="card"><strong>پایان قرارداد · {r.data.title}</strong><p>{formatDate(r.data.to)}</p>
    <button className="btn" type="button" onClick={()=>{setSelected(r.id);setSection('rents');}}>باز کردن اجاره</button></article>})),
 ].sort((a,b)=>a.date.localeCompare(b.date));
 const [agendaLimit,setAgendaLimit]=useState(24);
 return <section aria-label="تعهدات مالی و سررسیدها">
  {showHeading&&<h3>تعهدات مالی و سررسیدها</h3>}
  <nav aria-label="ابزارهای تعهدات" style={{display:'flex',gap:8,flexWrap:'wrap',marginBlock:12}}>
   {(Object.keys(sections) as (keyof typeof sections)[]).filter(key=>key!=='guarantees'||allowGuarantees).map(key=>
    <button type="button" key={key} className={'btn '+(key===section?'primary':'')} aria-pressed={key===section}
     onClick={()=>{setQuery('');setSelected('');setSection(key);if(key==='loans')onLoans();}}>{sections[key]}</button>)}
  </nav>
  {saved&&<p role="status">{saved}</p>}{error&&!mode&&<p className="error" role="alert">{error}</p>}
  {section==='rents'&&canWrite&&<div className="tools">
   <button type="button" className="btn primary" disabled={working} onClick={()=>begin('obligation_rent')}>ثبت اجاره‌نامه جدید</button>
   <button type="button" className="btn" disabled={working} onClick={()=>begin('obligation_renew_rent')}>تمدید اجاره</button>
  </div>}
  {section!=='sms'&&<label className="field">{section==='rents'?'جست‌وجوی نام یا نشانی ملک، موجر یا شماره قرارداد':'جست‌وجوی تعهد'}<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setAgendaLimit(24);}}/></label>}
  {section==='rents'&&canWrite&&propertyList(false)}
  {section==='rents'&&<details>
   <summary>جست‌وجوی پیشرفتهٔ اجاره</summary>
   <div className="grid">
    <label className="field">ملک<select value={rentFilters.propertyId} onChange={event=>setRentFilters({...rentFilters,propertyId:event.target.value})}>
     <option value="">همه</option>{Object.entries(rentPlaces).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label className="field">وضعیت<select value={rentFilters.state} onChange={event=>setRentFilters({...rentFilters,state:event.target.value})}>
     <option value="">همه</option>{['draft','review','active'].map(id=><option key={id} value={id}>{states[id]}</option>)}</select></label>
    <SolarCalendarDate label="از تاریخ" required={false} value={rentFilters.from} onChange={from=>setRentFilters({...rentFilters,from})}/>
    <SolarCalendarDate label="تا تاریخ" required={false} value={rentFilters.to} onChange={to=>setRentFilters({...rentFilters,to})}/>
   </div>
   <button className="btn" type="button" onClick={()=>{setRentFilters(emptyRentFilters);setQuery('');}}>پاک کردن فیلترها</button>
  </details>}
  {section==='rents'&&invalidRentRange&&<p className="error" role="alert">تاریخ شروع جست‌وجو باید قبل از پایان یا برابر آن باشد.</p>}
  {section==='sms'&&<TreasurySmsAccounting/>}
 {section==='agenda'&&<>
   <label><input type="checkbox" checked={includeSettled} onChange={e=>setIncludeSettled(e.target.checked)}/> نمایش سررسیدهای تسویه‌شده</label>
   <div className="grid">{agenda.slice(0,agendaLimit).map(entry=><div key={entry.key}>{entry.content}</div>)}</div>
   {agenda.length>agendaLimit&&<button type="button" className="btn" onClick={()=>setAgendaLimit(limit=>limit+24)}>نمایش بیشتر</button>}
   {!agenda.length&&<p>سررسیدی برای نمایش وجود ندارد.</p>}
  </>}
  {['bills','rents'].includes(section)&&<>
   {canWrite&&section==='bills'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    {fin&&<div style={{width:'100%'}} role="status">فینوتک · {!fin.ready?'تنظیمات اتصال سرور تکمیل نشده':fin.sandbox?'آزمایشی · ثبت مالی غیرفعال است':'تنظیمات وارد شده'}
     {fin.ready&&<button type="button" className="btn" disabled={working} onClick={()=>void inquire(true)}>آزمون دریافت توکن</button>}</div>}
   {premises.length>0&&<><button type="button" className="btn primary" disabled={working} onClick={()=>begin('obligation_subscription',undefined,{utilityKind:'buildingCharge',intervalMonths:'1'})}>تعریف شارژ ساختمان</button>{button('obligation_subscription')}</>}{eligibleSubscriptions.length>0&&button('obligation_bill')}
   </div>}
   {section==='bills'&&premises.length>0&&!eligibleSubscriptions.length&&<p>برای ثبت قبض، اشتراک را به یکی از محل‌های فعال وصل کنید.</p>}
   {section==='bills'&&!premises.length&&<p>اموال‌دار می‌تواند محل مصرف را در شناسنامهٔ محل‌ها ثبت کند.</p>}
   {section==='rents'&&<h3>قراردادهای اجاره</h3>}
   {section==='rents'&&!invalidRentRange&&!visibleRecords.length&&<p>قرارداد اجاره‌ای با این شرایط پیدا نشد.</p>}
   <div className="grid">{visibleRecords.map((r:any)=>
    <article key={r.id} className="card"><strong>{r.data.title}</strong>
     {pending[r.id]&&<p>نیازمند بررسی · {Number(pending[r.id].amount).toLocaleString('fa-IR')} ریال</p>}
     {polls[r.id]?.[0]?.error&&<p className="error">استعلام ناموفق</p>}<p>{r.data.party} · {r.type==='treasury_bill'?formatDate(r.data.from)+' تا '+formatDate(r.data.to):r.data.reference||r.data.number} · {states[r.data.state]}</p>
     <button type="button" className="btn" aria-expanded={r.id===selected} onClick={()=>setSelected(r.id)}>مشاهدهٔ پرونده</button></article>)}</div>
   {record&&(section!=='rents'||visibleRecords.includes(record))&&<section className="card" aria-label="جزئیات پرونده">
    <h4>{record.data.title}</h4>
    <p>{[record.data.party,record.data.location,usage(record)].filter(Boolean).join(' · ')}</p>
    {record.data.from&&<p>{formatDate(record.data.from)} تا {formatDate(record.data.to)} · {cash(record.data.amount)}</p>}
    {record.type==='treasury_rent'&&record.data.reference&&<p>شماره قرارداد {record.data.reference}</p>}
    {record.type==='treasury_rent'&&<p>حساب مقصد {record.data.destination}{record.data.destinationHolder&&' · '+record.data.destinationHolder} <button type="button" className="btn" onClick={()=>void copyRent(record.data.destination)}>کپی حساب یا شبا</button> <button type="button" className="btn" onClick={()=>void copyRent(record.data.amount)}>کپی اجاره ماهانه</button><small role="status">{copyStatus}</small></p>}
    {record.type==='treasury_bill'&&record.data.paymentId&&<p>شناسه پرداخت {record.data.paymentId}</p>}
    {section==='bills'&&canWrite&&nextCharge&&<div className="card">
     <strong>شارژ دوره {formatDate(nextCharge.from)} تا {formatDate(nextCharge.to)}</strong>
     <p>سررسید {formatDate(nextCharge.due)} · یادآوری {nextCharge.notice} روز قبل · {nextCharge.amount?cash(nextCharge.amount):'مبلغ متغیر'}</p>
     <button type="button" className="btn primary" disabled={working} onClick={()=>begin('obligation_bill',undefined,nextCharge)}>ثبت شارژ دوره</button>
    </div>}
    {section==='bills'&&canWrite&&eligibleSubscriptions.includes(record)&&record.data.inquiryKey&&<>
     <p>{record.data.autoDays?'استعلام هر '+record.data.autoDays+' روز':'استعلام دستی'} · {record.data.inquiryKey}</p>
     <button type="button" className="btn" disabled={!fin?.ready||working} onClick={()=>void inquire()}>استعلام الآن</button>
     {['gas','electricity','water'].includes(record.data.utilityKind)&&<button type="button" className="btn" disabled={!fin?.ready||working} onClick={()=>void inquire(false,true)}>استعلام با جزئیات</button>}
     {history.slice(0,1).map((p:any)=><p role="status" key={p.trackId}>{new Date(p.at).toLocaleString('fa-IR')} · {p.error||(!p.amount?'نتیجه دریافت نشده':p.amount==='0'?'بدون بدهی':Number(p.amount).toLocaleString('fa-IR')+' ریال')} {p.info}</p>)}
     {draft&&<div><p>آخرین بدهی استعلام‌شده · {Number(draft.amount).toLocaleString('fa-IR')} ریال · شناسه پرداخت {draft.paymentId}</p>
      <p>دوره و سررسید را بررسی کنید. {draft.review&&'بدهی قبلی و پرداخت‌های اخیر را از هزینه دوره جدا کنید.'}</p>
      <button type="button" className="btn primary" disabled={working} onClick={()=>begin('obligation_bill',undefined,{subscriptionId:selected,statementId:draft.statementId,paymentId:draft.paymentId,amount:draft.amount,reference:'فینوتک '+draft.trackId})}>تکمیل و ثبت قبض دوره</button></div>}
     {!!history.length&&<details><summary>سوابق استعلام</summary>{history.map((p:any)=><p key={p.trackId}>{new Date(p.at).toLocaleString('fa-IR')} · {p.error||(p.amount?Number(p.amount).toLocaleString('fa-IR')+' ریال':'نامشخص')} · {p.statementId} {p.paymentId} · پیگیری {p.trackId}</p>)}</details>}
    </>}
    {canWrite&&record.type==='treasury_subscription'&&(record.data.utilityKind==='buildingCharge'?<button className="btn" type="button" onClick={()=>begin('obligation_subscription',record)}>ویرایش برنامه شارژ</button>:button('obligation_subscription',record))}
    {canWrite&&record.type==='treasury_property'&&button('obligation_property',record)}
    {canWrite&&record.data.state==='draft'&&<>
     {button(record.type==='treasury_bill'?'obligation_bill':'obligation_rent',record)}{' '}
     <label className="field">بارگذاری مدرک<input type="file" disabled={working} onChange={e=>{
      const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';
     }}/></label>
     {caseFiles.length>0&&button('obligation_submit',record)}
    </>}
    {manage&&record.data.state==='review'&&<>{button('obligation_approve',record)}{' '}{button('obligation_return',record)}</>}
    {caseFiles.map((file:any)=><p key={file.id}><a href={'/api/treasury/files?id='+encodeURIComponent(file.id)}>{file.filename}</a></p>)}
    {refund&&<section aria-label="تسویه ودیعه" className="card">
     <h4>تسویه ودیعه</h4>
     <p>ودیعه پرداخت‌شده {cash(String(Number(refund.amount)+(cut?.state==='approved'?Number(cut.amount):0)))} · دریافتی تطبیق‌شده {cash(refund.paid)} · مانده {cash(refund.remaining)}</p>
     {refund.remaining==='0'&&<p role="status">{refundJournals.some((e:any)=>!e.journalId||e.eventState!=='posted')?'در انتظار صدور سند تسویه':'پرونده ودیعه بسته شد'}</p>}
     {refundRequests.filter((r:any)=>r.data.directRefund&&r.data.state==='paid').map((r:any)=><p key={r.id}>
      {cash(r.data.amount)} · رهگیری {r.data.bankConfirmedPayments?.[0]?.reference} · تطبیق‌شده
     </p>)}
     {refundPending.map((r:any)=>{const entry=r.data.pendingBankPayment;return <p key={r.id}>
      {cash(entry.amount)} · {formatDate(entry.day)} · رهگیری {entry.reference} · منتظر تأیید بانک
      {canWrite&&r.data.directRefund&&button('rent_cancel_receipt',record,{requestId:r.id})}
     </p>;})}
     {cut&&<div className="notice"><strong>{cut.state==='review'?'گزارش کسورات در انتظار تأیید مدیر مالی':cut.state==='approved'?'کسورات تأیید شد':'گزارش برای اصلاح برگشت خورد'}</strong>
      <p>مبلغ کسورات {cash(cut.amount)} · {cut.notes}</p>{cut.state==='returned'&&<p>{cut.decision?.notes}</p>}
      {manage&&cut.state==='review'&&<>{button('rent_accept',record)} {button('rent_return',record)}</>}</div>}
     {canWrite&&today>=record.data.to&&cut?.state!=='review'&&refundFree>0&&<>
      {button('rent_receipt',record,{amount:'',reference:'',accountId:'',day:today})}{' '}
      {!refundPending.length&&button('rent_deduction',record,{amount:refund.remaining})}
     </>}
    </section>}
    {record.data.utilityKind==='buildingCharge'&&chargePayments.map((r:any)=>{
     const p=r.data.pendingBankPayment||r.data.bankConfirmedPayments?.[0]||r.data.cancelledPayment;
     const account=workspace.accounts.find((a:any)=>a.id===p?.accountId);
     return p?<div className="notice" key={r.id}>
      <strong>{states[r.data.state]} · {cash(p.amount)}</strong>
      <p>{account?bankName(account):'حساب بانکی'} · {formatDate(p.day)} · پیگیری {p.reference}</p>
      {canWrite&&r.data.pendingBankPayment&&button('charge_cancel',record,{requestId:r.id})}
     </div>:null;
    })}
    <div className="grid">{caseItems.map((item:any)=>itemRow(item))}
    {canWrite&&record.type==='treasury_bill'&&caseItems.some((item:any)=>item.remaining!=='0'&&!item.requestId)&&
     (record.data.utilityKind==='buildingCharge'
      ?button('charge_payment',record,{amount:caseItems[0].remaining,day:today,accountId:'',reference:''})
      :button('bill_record_payment',undefined,{caseId:record.id,remaining:caseItems[0].remaining}))}
    </div>
   </section>}
  </>}
  {section==='guarantees'&&allowGuarantees&&<>
   <div className="grid">{guarantees.filter((g:any)=>search(g.data.number,g.data.bank)).map((g:any)=>
    <article className="card" key={g.id}><strong>{g.data.number} · {g.data.bank}</strong><p>{g.data.currency} · {states[g.data.state]}</p>
     {g.data.hasLegacyActivity&&<p className="notice">وصول یا استرداد قدیمی را از روی گردش بانک تطبیق دهید.</p>}
     <button type="button" className="btn" aria-expanded={guaranteeId===g.id} onClick={()=>setGuaranteeId(g.id)}>گشودن پرونده</button>
     {guaranteeId===g.id&&items.filter((item:any)=>item.caseId===g.id).map((item:any)=>itemRow(item))}
    </article>)}</div>
   <GuaranteesPanel targetId={guaranteeId}/>
  </>}
  <Dialog open={!!mode} onOpenChange={open=>{if(!open&&!working){setMode('');setError('');}}}>
   <DialogContent className="max-h-[90vh] overflow-y-auto" dir="rtl">
    <DialogTitle>{formTitle}</DialogTitle>
    <DialogDescription>{rentNeedsProperty
     ?'برای ثبت اجاره‌نامه، اموال‌دار باید ابتدا شناسنامهٔ ملک را در بخش «املاک» با مالکیت «اجاره‌ای» ثبت و فعال کند. سپس می‌توانید ملک را در همین فرم انتخاب کنید.'
     :renewing?'ملک را انتخاب کنید تا اطلاعات آخرین قرارداد آن برای تمدید آماده شود.'
      :mode==='obligation_request'?'درخواست از روی اطلاعات همین سررسید آماده می‌شود.':'اطلاعات و مدارک این مرحله را بررسی کنید.'}</DialogDescription>
    <form onSubmit={e=>{e.preventDefault();if(!missingProperty&&!renewalBlocked)void save();}}>
     {mode==='charge_payment'&&<>
      <strong>{form.title} · مانده {cash(caseItems[0]?.remaining||'0')}</strong>
      {select('accountId','حساب بانکی پرداخت‌کننده',Object.fromEntries(workspace.accounts.filter((a:any)=>a.data.kind==='bank'&&a.data.currency==='IRR'&&a.data.state==='active').map((a:any)=>[a.id,bankName(a)])))}
      {input('amount','مبلغ پرداخت‌شده (ریال)')}{input('reference','شماره پیگیری بانک')}{date('day','تاریخ پرداخت')}
      <p>پس از تطبیق حساب، مبلغ، تاریخ و شماره پیگیری با یک برداشت در اکسل بانک، سند پرداخت ثبت می‌شود.</p>
     </>}
     {mode==='charge_cancel'&&<p>فقط اعلام پرداخت در انتظار بانک لغو می‌شود. دلیل لغو را بنویسید.</p>}
     {mode==='bill_record_payment'&&<label className="field">ردیف برداشت در صورتحساب بانک
      <select value={form.rowId||''} required onChange={event=>{
       const row=workspace.bankRows.find((r:any)=>r.id===event.target.value);
       setForm((f:any)=>({...f,rowId:row?.id||'',entityId:row?.statementId,revision:row?.statementRevision||0}));
      }}>
       <option value="">انتخاب کنید</option>
       {workspace.bankRows.filter((row:any)=>!row.match&&row.currency==='IRR'&&row.direction==='out'&&row.reference&&Number(row.amount)<=Number(form.remaining))
        .map((row:any)=><option key={row.id} value={row.id}>{formatDate(row.day)} · {cash(row.amount)} · {row.reference}</option>)}
      </select>
     </label>}

     {mode==='obligation_property'&&input('title','عنوان')}
     {mode==='obligation_subscription'&&<>
      {form.entityId&&select('state','وضعیت اشتراک',{active:'فعال',inactive:'غیرفعال'})}
      {!chargeForm&&select('utilityKind','نوع قبض',Object.fromEntries(Object.entries(utilityKinds).filter(([key])=>key!=='buildingCharge')))}
      {chargeForm&&<>
       {date('firstDue','اولین سررسید شارژ')}
       {select('intervalMonths','دوره پرداخت',{'1':'ماهانه','2':'هر دو ماه','3':'هر سه ماه','6':'هر شش ماه','12':'سالانه'})}
       {input('notice','یادآوری چند روز قبل از سررسید')}
       {input('defaultAmount','مبلغ هر دوره (ریال، اختیاری)',false)}
       <small>دوره از اول ماه شمسی سررسید شروع می‌شود. مبلغ هنگام ثبت هر دوره قابل تغییر است.</small>
      </>}
      {select('locationId','محل مصرف',Object.fromEntries(premises.filter((site:any)=>!chargeForm||!form.entityId||site.id===form.locationId).map((site:any)=>[site.id,site.data.location||site.data.title])))}
      {chosenSite&&<p role="status">{billSubscriptionTitle(form.utilityKind,chosenSite.data.caption||chosenSite.data.title)}</p>}
      {['water','gas','electricity','phone','mobile'].includes(form.utilityKind)&&<fieldset>
       <legend>استعلام فینوتک</legend>
       <label className="field">{['phone','mobile'].includes(form.utilityKind)?'شماره تلفن با پیش‌شماره':'شناسه استعلام قبض'}
        <input inputMode="numeric" dir="ltr" maxLength={32} required={!!Number(form.autoDays)} value={form.inquiryKey||''} onChange={ev=>change('inquiryKey',latinDigits(ev.target.value))} placeholder="اختیاری برای ثبت دستی"/></label>
       {form.utilityKind==='mobile'&&form.inquiryKey&&select('operator','اپراتور',{MCI:'همراه اول',MTN:'ایرانسل',RIGHTEL:'رایتل'})}
       <label className="field">زمان‌بندی<select value={form.autoDays||0} onChange={ev=>change('autoDays',Number(ev.target.value))}>
        <option value="0">فقط دستی</option>{[1,3,7,14,30].map(n=><option key={n} value={n}>هر {n} روز</option>)}</select></label>
       <small>استعلام دوره‌ای به تنظیمات سرور و زمان‌بند نیاز دارد و ممکن است هزینه داشته باشد.</small>
      </fieldset>}
      {!chargeForm&&<details><summary>اطلاعات تکمیلی اشتراک</summary>{input('number','شماره اشتراک (اختیاری)',false)}</details>}
      <details><summary>تنظیمات درخواست پرداخت</summary>{input('destination','شبا یا مرجع پرداخت',false)}</details>
     </>}
     {mode==='obligation_bill'&&<>
      {chargeBill?<strong>{chosenSubscription.data.title}</strong>:select('subscriptionId','اشتراک',Object.fromEntries(subscriptions.filter((r:any)=>r.data.utilityKind!=='buildingCharge'&&(eligibleSubscriptions.includes(r)||r.id===form.subscriptionId)).map((r:any)=>[r.id,[r.data.title,r.data.number].filter(Boolean).join(' · ')])))}
      {chosenSubscription&&<p>{[chosenSubscription.data.location,usage(chosenSubscription)].filter(Boolean).join(' · ')}</p>}
      {input('reference','مرجع مستند',false)}
      {!chargeBill&&<details><summary>شناسه‌های قبض برای استعلام و پرداخت</summary>{input('statementId','شناسه قبض یا شماره صورت‌حساب',false)}{input('paymentId','شناسه پرداخت',false)}</details>}
     </>}
     {mode==='obligation_property'&&<>{input('location','نشانی یا محل ملک')}{select('center','مرکز هزینه',obligationCenters)}</>}
     {rentEditor&&(mode==='obligation_rent'&&form.renewedFrom?<p>ملک اجاره‌ای · {form.location}</p>:propertyList(true))}
     {rentEditor&&!renewalBlocked&&<>
      {input('reference','شماره قرارداد (اختیاری)',false)}
      {input('party','نام و نام خانوادگی موجر')}
      {input('destination','شماره حساب یا شبای موجر')}
      {input('destinationHolder','نام صاحب حساب (اختیاری)',false)}
     </>}
     {(mode==='obligation_bill'||rentEditor&&!renewalBlocked)&&<>
      {input('amount',rentEditor?'اجاره ماهانه (ریال)':chargeBill?'مبلغ شارژ (ریال)':'مبلغ قبض (ریال)')}
      {date('from',rentEditor?'تاریخ شروع قرارداد':'شروع دوره')}
      {date('to',rentEditor?'تاریخ پایان قرارداد':'پایان دوره')}
      {mode==='obligation_bill'?<details open={chargeBill||undefined}><summary>سررسید و یادآوری</summary>{date('due','سررسید پرداخت',false)}{input('notice','چند روز پیش از سررسید',false)}</details>:<>
       {date('due','اولین سررسید')}{input('notice','یادآوری چند روز پیش از سررسید')}</>}
     </>}
     {rentEditor&&!renewalBlocked&&<>
      {input('deposit','ودیعه (ریال)',false)}
      {Number(form.deposit)>0&&<>{date('depositDue','موعد پرداخت ودیعه')}{date('refundDue','موعد استرداد ودیعه')}</>}
     </>}
     {mode==='obligation_submit'&&select('fileId','مدرک همین پرونده',Object.fromEntries(caseFiles.map((f:any)=>[f.id,f.filename])))}
     {mode==='rent_receipt'&&<div className="grid">
      {select('accountId','حساب بانکی دریافت‌کننده',Object.fromEntries((workspace.accounts||[]).filter((a:any)=>a.data.kind==='bank'&&a.data.currency==='IRR'&&a.data.state==='active').map((a:any)=>[a.id,a.data.title||a.data.name||a.data.number])))}
      {date('day','تاریخ دریافت')}{input('amount','مبلغ برگشت ودیعه (ریال)')}
      {input('reference','شماره رهگیری واریز')}
     </div>}
     {mode==='rent_deduction'&&<p>تمام مانده {cash(form.amount)} به عنوان کسورات برای تأیید مدیر مالی ارسال می‌شود.</p>}
     {mode==='obligation_request'&&<>
      <p>{form.title} · {cash(form.amount)} · {formatDate(form.due)}</p>
      {['guarantee_fee','guarantee_deposit'].includes(form.kind)&&<label className="field">
       <input type="checkbox" required checked={!!form.outstandingConfirmed} onChange={e=>change('outstandingConfirmed',e.target.checked)}/>
       از روی مدرک بانک بررسی کردم که مبلغ قبلاً ثبت یا پرداخت نشده است.
      </label>}
     </>}
     {!renewalBlocked&&<label className="field">{mode==='rent_deduction'?'شرح و علت کسورات':'یادداشت ثبت'}<textarea required={!['obligation_bill','bill_record_payment','charge_payment','rent_receipt'].includes(mode)} maxLength={4000} value={form.notes||''} onChange={e=>change('notes',e.target.value)}/></label>}
     {error&&<p className="error" role="alert">{error}</p>}
     <button className="btn primary" type="submit" disabled={working||missingProperty||renewalBlocked}>{working?'در حال ثبت…':formTitle}</button>
    </form>
   </DialogContent>
  </Dialog>
 </section>;
}
