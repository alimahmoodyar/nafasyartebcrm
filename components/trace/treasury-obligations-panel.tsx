'use client';
import {useEffect,useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {formatDate,latinDigits,localDay} from '@/lib/persian-date';
import {obligationCenters,obligationLabels,utilityKinds} from '@/lib/treasury-obligations-contract';
import {TreasurySmsAccounting} from './treasury-sms-accounting';
import {GuaranteesPanel} from './guarantees-panel';
import {NumberInput} from './number-input';
import {SolarDate} from './solar-date';

const sections={agenda:'سررسیدها',bills:'قبوض',rents:'اجاره‌ها',loans:'تسهیلات بانکی',guarantees:'ضمانت‌نامه‌ها',sms:'اعتبار پیامک'} as const;
const forms:Record<string,string>={obligation_subscription:'تعریف اشتراک قبض',obligation_bill:'ثبت قبض دوره',bill_record_payment:'ثبت پرداخت انجام‌شده',
 obligation_property:'تعریف ملک و مرکز هزینه',obligation_rent:'ثبت قرارداد اجاره',obligation_submit:'ارسال تعهد برای تأیید مالی',obligation_approve:'تأیید تعهد',
 obligation_return:'بازگشت برای تکمیل',obligation_request:'ایجاد درخواست خزانه'};
const states:Record<string,string>={draft:'پیش‌نویس',review:'در انتظار تأیید مالی',active:'فعال',approved:'مصوب',
 ceo_review:'در انتظار مجوز مدیرعامل',partial:'اجرای جزئی',paid:'تسویه‌شده',terminated:'خاتمه‌یافته',
 closed:'بسته',rejected:'ردشده',cancelled:'متوقف'};
const cash=(value:string,currency='IRR')=>Number(value).toLocaleString('fa-IR',{maximumFractionDigits:6})+' '+(currency==='IRR'?'ریال':currency);
type Choice={id:string;title:string};

function MasterPicker({kind,label,value,caption,onPick,required=true}:{kind:'party'|'contract';label:string;value:string;
 caption?:string;onPick:(item:Choice|null)=>void;required?:boolean}){
 const [query,setQuery]=useState(''),[choices,setChoices]=useState<Choice[]>([]),[error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const r=await fetch('/api/treasury?'+new URLSearchParams({obligationOption:kind,q:query}),{signal:controller.signal});
    const data=await r.json() as {choices:Choice[];error?:string};if(!r.ok)throw Error(data.error);
    setChoices(data.choices);setError('');
   }catch(e){if(!controller.signal.aborted){setChoices([]);setError((e as Error).message);}}
  },230);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[kind,query]);
 const options=value&&!choices.some(item=>item.id===value)?[{id:value,title:caption||value},...choices]:choices;
 return <>
  <label className="field">{'جست‌وجوی '+label}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <label className="field">{label}<select required={required} value={value||''} onChange={e=>onPick(options.find(item=>item.id===e.target.value)||null)}>
   <option value="">{required?'انتخاب کنید':'اختیاری'}</option>
   {options.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
  </select></label>
  {error&&<p role="alert" className="error">{error}</p>}
 </>;
}

export function TreasuryObligationsPanel({workspace,targetId,refresh,onOpenRequest,onOpenLoan,onLoans}:{workspace:any;targetId:string;
 refresh:()=>Promise<void>;onOpenRequest:(id:string)=>void;onOpenLoan:(id:string)=>void;onLoans:()=>void}){
 const {records,items,guarantees,allowGuarantees,statuses}=workspace.obligations;
 const [section,setSection]=useState<keyof typeof sections>('agenda'),[selected,setSelected]=useState(targetId),[query,setQuery]=useState('');
 const [mode,setMode]=useState(''),[form,setForm]=useState<any>({}),[working,setWorking]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const [includeSettled,setIncludeSettled]=useState(false),[guaranteeId,setGuaranteeId]=useState('');
 const today=localDay(),canWrite=workspace.roles.treasury,manage=workspace.roles.manager;
 const subscriptions=records.filter((r:any)=>r.type==='treasury_subscription');
 const properties=records.filter((r:any)=>r.type==='treasury_property');
 const record=records.find((r:any)=>r.id===selected);
 useEffect(()=>{
  const r=records.find((r:any)=>r.id===targetId);
  if(!r)return;
  setSelected(targetId);setSection(['treasury_rent','treasury_property'].includes(r.type)?'rents':'bills');
 },[targetId]);
 const search=(...values:any[])=>values.join(' ').toLowerCase().includes(query.trim().toLowerCase());
 const begin=(mode:string,r?:any,extra:any={})=>{
  setError('');setSaved('');setMode(mode);
  setForm({id:crypto.randomUUID(),entityId:r?.id,revision:r?.revision||0,notice:'7',center:'office',
   deposit:'0',...(r?.data||{}),...extra,notes:''});
 };
 const change=(key:string,value:any)=>setForm((f:any)=>({...f,[key]:value}));
 async function save(){
  setWorking(true);setError('');
  try{
   const response=await dailyFormFetch('/api/treasury',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...form,mode,confirmed:true})}),result=await response.json() as {id:string;error?:string};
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
 const date=(key:string,label:string)=><SolarDate key={key} label={label} value={form[key]||''} onChange={value=>change(key,value)}/>;
 const button=(mode:string,r?:any,extra?:any)=><button type="button" className="btn" disabled={working} onClick={()=>begin(mode,r,extra)}>{forms[mode]}</button>;
 const caseFiles=workspace.files.filter((file:any)=>file.caseId===record?.id);
 const caseItems=items.filter((item:any)=>item.caseId===record?.id);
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
    {canWrite&&!item.requestId&&item.remaining!=='0'&&button('obligation_request',undefined,{caseId:item.caseId,itemKey:item.key,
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
 const editor=['obligation_subscription','obligation_property','obligation_bill','obligation_rent'].includes(mode);
 return <section aria-label="تعهدات مالی و سررسیدها">
  <h3>تعهدات مالی و سررسیدها</h3>
  <nav aria-label="ابزارهای تعهدات" style={{display:'flex',gap:8,flexWrap:'wrap',marginBlock:12}}>
   {(Object.keys(sections) as (keyof typeof sections)[]).filter(key=>key!=='guarantees'||allowGuarantees).map(key=>
    <button type="button" key={key} className={'btn '+(key===section?'primary':'')} aria-pressed={key===section}
     onClick={()=>{setQuery('');setSelected('');setSection(key);if(key==='loans')onLoans();}}>{sections[key]}</button>)}
  </nav>
  {saved&&<p role="status">{saved}</p>}{error&&!mode&&<p className="error" role="alert">{error}</p>}
  {section!=='sms'&&<label className="field">جست‌وجوی تعهد<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setAgendaLimit(24);}}/></label>}
  {section==='sms'&&<TreasurySmsAccounting/>}
 {section==='agenda'&&<>
   <label><input type="checkbox" checked={includeSettled} onChange={e=>setIncludeSettled(e.target.checked)}/> نمایش سررسیدهای تسویه‌شده</label>
   <div className="grid">{agenda.slice(0,agendaLimit).map(entry=><div key={entry.key}>{entry.content}</div>)}</div>
   {agenda.length>agendaLimit&&<button type="button" className="btn" onClick={()=>setAgendaLimit(limit=>limit+24)}>نمایش بیشتر</button>}
   {!agenda.length&&<p>سررسیدی برای نمایش وجود ندارد.</p>}
  </>}
  {['bills','rents'].includes(section)&&<>
   {canWrite&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    {section==='bills'?<>{button('obligation_subscription')}{subscriptions.length>0&&button('obligation_bill')}</>:<>{button('obligation_property')}{properties.length>0&&button('obligation_rent')}</>}
   </div>}
   {section==='bills'&&!subscriptions.length&&<p>برای ثبت اولین قبض، اشتراک را تعریف کنید.</p>}
   {section==='rents'&&!properties.length&&<p>برای ثبت اولین اجاره، ملک و مرکز هزینه‌اش را تعریف کنید.</p>}
   <div className="grid">{records.filter((r:any)=>(section==='rents'?['treasury_rent','treasury_property'].includes(r.type):['treasury_subscription','treasury_bill'].includes(r.type))&&
    search(r.data.title,r.data.party,r.data.number,r.data.reference)).map((r:any)=>
    <article key={r.id} className="card"><strong>{r.data.title}</strong><p>{r.data.party} · {r.type==='treasury_bill'?formatDate(r.data.from)+' تا '+formatDate(r.data.to):r.data.reference||r.data.number} · {states[r.data.state]}</p>
     <button type="button" className="btn" aria-expanded={r.id===selected} onClick={()=>setSelected(r.id)}>مشاهدهٔ پرونده</button></article>)}</div>
   {record&&<section className="card" aria-label="جزئیات پرونده">
    <h4>{record.data.title}</h4>
    <p>{record.data.party} · {record.data.location} · {obligationCenters[record.data.center as keyof typeof obligationCenters]}</p>
    {record.data.from&&<p>{formatDate(record.data.from)} تا {formatDate(record.data.to)} · {cash(record.data.amount)}</p>}
    {record.type==='treasury_bill'&&record.data.paymentId&&<p>شناسه پرداخت {record.data.paymentId}</p>}
    {canWrite&&record.type==='treasury_subscription'&&button('obligation_subscription',record)}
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
    <div className="grid">{caseItems.map((item:any)=>itemRow(item))}
    {canWrite&&record.type==='treasury_bill'&&caseItems.some((item:any)=>item.remaining!=='0'&&!item.requestId)&&
     button('bill_record_payment',undefined,{caseId:record.id,remaining:caseItems[0].remaining})}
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
    <DialogTitle>{forms[mode]}</DialogTitle>
    <DialogDescription>{mode==='obligation_request'?'درخواست از روی اطلاعات همین سررسید آماده می‌شود.':'اطلاعات و مدارک این مرحله را بررسی کنید.'}</DialogDescription>
    <form onSubmit={e=>{e.preventDefault();void save();}}>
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

     {editor&&mode!=='obligation_bill'&&input('title','عنوان')}
     {mode==='obligation_subscription'&&<>
      {input('number','شماره اشتراک')}{select('utilityKind','نوع قبض',utilityKinds)}
     </>}
     {mode==='obligation_bill'&&<>
      {select('subscriptionId','اشتراک',Object.fromEntries(subscriptions.map((r:any)=>[r.id,r.data.title+' · '+r.data.number])))}
      <details><summary>شناسه‌های قبض برای استعلام و پرداخت</summary>{input('statementId','شناسه قبض یا شماره صورت‌حساب',false)}{input('paymentId','شناسه پرداخت',false)}</details>
     </>}
     {mode==='obligation_property'&&<>{input('location','نشانی یا محل ملک')}{select('center','مرکز هزینه',obligationCenters)}</>}
     {mode==='obligation_rent'&&<>
      {select('propertyId','ملک و مرکز هزینه',Object.fromEntries(properties.map((r:any)=>[r.id,r.data.title+' · '+obligationCenters[r.data.center as keyof typeof obligationCenters]])))}
      <MasterPicker kind="contract" label="قرارداد موجود" value={form.contractId} caption={form.contractTitle||form.reference} required={false}
       onPick={choice=>setForm((f:any)=>({...f,contractId:choice?.id||'',contractTitle:choice?.title||''}))}/>
      {!form.contractId&&input('reference','شماره قرارداد')}
     </>}
     {['obligation_subscription','obligation_rent'].includes(mode)&&<>
      <MasterPicker kind="party" label={mode==='obligation_rent'?'موجر':'ارائه‌دهنده خدمت'} value={form.partyId} caption={form.party}
       onPick={choice=>setForm((f:any)=>({...f,partyId:choice?.id||'',party:choice?.title||''}))}/>
      {input('destination','شبا یا مرجع پرداخت')}{mode==='obligation_subscription'&&<>{input('location','محل مصرف')}{select('center','مرکز هزینه',obligationCenters)}</>}
     </>}
     {['obligation_bill','obligation_rent'].includes(mode)&&<>
      {input('amount',mode==='obligation_rent'?'اجاره ماهانه (ریال)':'مبلغ قبض (ریال)')}
      {date('from','شروع دوره')}{date('to','پایان دوره')}{date('due',mode==='obligation_rent'?'اولین سررسید':'سررسید پرداخت')}
      {mode==='obligation_bill'?<details><summary>یادآوری اختیاری</summary>{input('notice','چند روز پیش از سررسید',false)}</details>:input('notice','یادآوری چند روز پیش از سررسید')}
     </>}
     {mode==='obligation_rent'&&<>
      {input('deposit','ودیعه (ریال)',false)}
      {Number(form.deposit)>0&&<>{date('depositDue','موعد پرداخت ودیعه')}{date('refundDue','موعد استرداد ودیعه')}</>}
     </>}
     {mode==='obligation_submit'&&select('fileId','مدرک همین پرونده',Object.fromEntries(caseFiles.map((f:any)=>[f.id,f.filename])))}
     {mode==='obligation_request'&&<>
      <p>{form.title} · {cash(form.amount)} · {formatDate(form.due)}</p>
      {['guarantee_fee','guarantee_deposit'].includes(form.kind)&&<label className="field">
       <input type="checkbox" required checked={!!form.outstandingConfirmed} onChange={e=>change('outstandingConfirmed',e.target.checked)}/>
       از روی مدرک بانک بررسی کردم که مبلغ قبلاً ثبت یا پرداخت نشده است.
      </label>}
     </>}
     <label className="field">یادداشت ثبت<textarea required={!['obligation_bill','bill_record_payment'].includes(mode)} maxLength={4000} value={form.notes||''} onChange={e=>change('notes',e.target.value)}/></label>
     {error&&<p className="error" role="alert">{error}</p>}
     <button className="btn primary" type="submit" disabled={working}>{working?'در حال ثبت…':forms[mode]}</button>
    </form>
   </DialogContent>
  </Dialog>
 </section>;
}
