'use client';
import {FleetCosts} from './fleet-costs';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {DailyUsdPanel} from './daily-usd-panel';
import {RefreshButton} from './refresh-button';
import {SalesBankPanel} from './sales-bank-panel';
import {NumberInput} from '@/components/trace/number-input';
import {useEffect,useState} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {SolarDate} from './solar-date';
import {formatDate,formatDateTime,localDay,latinDigits} from '@/lib/persian-date';
import {treasurerTools,treasuryBillsTarget,treasuryObligationsTarget} from '@/lib/role-profiles';
import {TreasuryObligationsPanel} from './treasury-obligations-panel';
import {IconActions} from './program-workspace';
const titles:Record<string,string>={loan_save:'قرارداد تسهیلات',loan_submit:'ارسال قرارداد برای تأیید مالی',loan_reopen:'بازگشت قرارداد برای تکمیل',loan_approve:'تأیید قرارداد و جدول اقساط',loan_request_payment:'درخواست پرداخت قسط',loan_close:'بستن پروندهٔ تسهیلات',loan_correct_cost_date:'اصلاح تاریخ شناسایی مخارج قسط',purchase_review:'بررسی تعهد خرید و تحقق شرط',ceo_approve:'مجوز نهایی پرداخت مدیرعامل',ceo_reject:'رد مجوز پرداخت مدیرعامل',account:'تعریف بانک / صندوق',approve_account:'تأیید مستقل حساب',request:'درخواست دریافت / پرداخت',approve:'تأیید پرداخت و حساب مقصد',reject:'رد درخواست',cancel:'توقف مانده درخواست',execute:'ثبت اجرای واقعی',rent_confirm_bank:'بررسی تطبیق با اکسل بانک',statement:'ورود صورتحساب اکسل',match:'تأیید تطبیق بانکی',unmatch:'برگشت تطبیق',check:'ثبت چک',check_issue:'تأیید صدور / دریافت چک',check_settle:'ثبت وصول واقعی چک',check_cancel:'ابطال / برگشت چک',expense:'ثبت هزینه تنخواه',expense_review:'بررسی مستقل هزینه',advance_return:'ثبت برگشت مانده تنخواه'};
const states:Record<string,string>={draft:'پیش‌نویس',closed:'بسته',ceo_review:'در انتظار مجوز مدیرعامل',review:'در انتظار تأیید',active:'فعال',approved:'مصوب',partial:'پرداخت جزئی',bank_pending:'منتظر تأیید بانک',paid:'تکمیل اجرا',rejected:'ردشده',cancelled:'متوقف / باطل',issued:'چک باز',settled:'وصول‌شده',imported:'صورتحساب ثبت‌شده'};
const loanRow=()=>({principal:'0',interest:'0',fee:'0',due:'',accrualDay:'',capitalizedInterest:'0',capitalizedFee:'0'});
const cash=(v:any,c='IRR')=>`${Number(v||0).toLocaleString('fa-IR',{maximumFractionDigits:6})} ${c==='IRR'?'ریال':c}`;
const treasuryTabs={salesbank:'پوز و تطبیق دریافت‌ها',usd:'نرخ روز دلار',requests:'دریافت و پرداخت',obligations:'تعهدات مالی و سررسیدها',loans:'تسهیلات بانکی',accounts:'حساب‌های بانکی و صندوق',bank:'تطبیق بانک',checks:'چک‌ها',expenses:'تنخواه',forecast:'پیش‌بینی نقدینگی'} as const;
type TreasuryPanelProps={demo?:boolean;targetId?:string;onOpenDestinations?:()=>void};
export function TreasuryPanel(props:TreasuryPanelProps){
 if(props.targetId==='fleet-costs')return props.demo?<p>هزینه‌های خودرو در محیط شرکت فعال است.</p>:<FleetCosts view="finance"/>;
 if(treasurerTools.some(tool=>tool.key==='usd'&&tool.target===props.targetId)){
  return props.demo?<p>نرخ روز دلار فقط در محیط شرکت فعال است.</p>:<DailyUsdPanel/>;
 }
 return <TreasuryOperations {...props}/>;
}
function TreasuryOperations({demo=false,targetId='',onOpenDestinations}:TreasuryPanelProps){
 const openBills=targetId===treasuryBillsTarget;
 const standalone=targetId===treasuryObligationsTarget||openBills;
 const directTool=treasurerTools.find(tool=>tool.section==='treasury'&&tool.target===targetId);
 const scoped=!!targetId;
 const initialTab=standalone?'obligations':directTool?.key||'requests';
 const [data,setData]=useState<any>(null),[tab,setTab]=useState<string>(initialTab),[selected,setSelected]=useState(directTool||standalone?'':targetId),[query,setQuery]=useState(''),[mode,setMode]=useState(''),[form,setForm]=useState<any>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[sheet,setSheet]=useState<any[]>([]),[grid,setGrid]=useState<any[][]>([]);
 async function load(){const r=await fetch('/api/treasury',{cache:'no-store'}),d:any=await r.json();if(!r.ok)throw Error(d.error);setData(d);}
 useEffect(()=>{if(!demo)void load().catch(e=>setError(e.message));},[demo]);
 useEffect(()=>{setSelected(directTool||standalone?'':targetId);setTab(initialTab);setQuery('');setMode('');},[directTool,initialTab,standalone,targetId]);
 const obligationTarget=data?.obligations?.records.some((r:any)=>r.id===selected)?selected:'';
 useEffect(()=>{if(obligationTarget)setTab('obligations');},[obligationTarget]);
 const record=[...(data?.loans||[]),...(data?.requests||[]),...(data?.accounts||[]),...(data?.checks||[]),...(data?.expenses||[]),...(data?.statements||[])].find((r:any)=>r.id===selected);
 useEffect(()=>{if(record)setTab(({treasury_request:'requests',treasury_account:'accounts',treasury_check:'checks',treasury_expense:'expenses',treasury_statement:'bank',treasury_loan:'loans'} as Record<string,string>)[record.type]||'requests');},[record?.type,selected]);
 function start(m:string,r:any=null,extra:any={}){
  const installment=r?.data?.loan?.kind==='installment'?data?.loans.find((loan:any)=>loan.id===r.data.loan.id)?.balance.installments.find((row:any)=>row.id===r.data.loan.installmentId):null;
  setError('');setMode(m);setSheet([]);setGrid([]);setForm({id:crypto.randomUUID(),entityId:r?.id,revision:r?.revision||0,notes:'',day:localDay(),due:localDay(),from:localDay(),to:localDay(),direction:'out',category:'expense',currency:'IRR',kind:'bank',opening:'0',closing:'0',accountId:data?.accounts.find((a:any)=>a.data.state==='active')?.id||'',amount:r?.remaining||r?.data?.amount||'',accepted:true,destination:r?.data?.destination||'',...(r?.data?.due?{due:r.data.due}:{}),...(installment?{loanPrincipal:installment.remaining.principal,loanInterest:installment.remaining.interest,loanFee:installment.remaining.fee}:{}),...extra});}
 const change=(k:string,v:any)=>setForm((f:any)=>({...f,[k]:v}));
 const updateLoanRow=(index:number,key:string,value:string)=>setForm((f:any)=>({...f,installments:f.installments.map((row:any,i:number)=>i===index?{...row,[key]:value}:row)}));
 async function save(){setBusy(true);setError('');try{const r=await dailyFormFetch('/api/treasury',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,mode,confirmed:true,...(mode==='statement'?{rows:sheet}:{})})}),d:any=await r.json();if(!r.ok)throw Error(d.error);window.dispatchEvent(new Event('nafasyar-tasks-changed'));setMessage(d.tasksPending?'ثبت شد؛ به‌روزرسانی کارتابل در نوبت بعد تکرار می‌شود.':'ثبت شد؛ نتیجه در پرونده و تاریخچه نمایش داده می‌شود.');setSelected(d.id);setMode('');await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function upload(file:File){if(!record)return;setBusy(true);try{const q=new URLSearchParams({id:crypto.randomUUID(),caseId:record.id,filename:file.name}),r=await dailyFormFetch('/api/treasury/files?'+q,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file}),d:any=await r.json();if(!r.ok)throw Error(d.error);setMessage('مدرک بارگذاری شد.');await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function readSheet(file:File){setError('');setSheet([]);try{if(file.size>10*1024*1024)throw Error('حداکثر حجم اکسل ۱۰ مگابایت است.');const read=(await import('read-excel-file/browser')).readSheet,rows=await read(file);if(rows.length>1001)throw Error('حداکثر ۱۰۰۰ ردیف در هر فایل.');setGrid(rows as any[][]);change('filename',file.name);}catch(e){setError((e as Error).message);}}
 function preview(){try{const rows=grid.slice(1).filter(r=>r.some(v=>v!==null&&v!=='')),entries=rows.map((r,n)=>{const day=r[0] instanceof Date?r[0].toISOString().slice(0,10):latinDigits(String(r[0]||'')).trim(),bankId=String(r[1]||'').trim(),reference=String(r[2]||'').trim(),incoming=latinDigits(String(r[3]??'0')).trim(),outgoing=latinDigits(String(r[4]??'0')).trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!bankId||![incoming,outgoing].every(v=>/^\d{1,15}(\.\d{1,6})?$/.test(v))||(Number(incoming)>0)===(Number(outgoing)>0))throw Error(`ردیف ${n+2}: تاریخ، شناسه بانک و یک مبلغ دریافت یا پرداخت معتبر لازم است.`);return {day,bankId,reference,amount:Number(incoming)>0?incoming:outgoing,direction:Number(incoming)>0?'in':'out',description:String(r[5]||'')};});if(!entries.length)throw Error('صورتحساب خالی است.');setSheet(entries);setError('');}catch(e){setError((e as Error).message);}}
 const input=(k:string,label:string,required=true)=><label className="field" key={k}>{label}<NumberInput fieldKey={k} required={required} value={form[k]||''} onChange={e=>change(k,latinDigits(e.target.value))}/></label>;
 const select=(k:string,label:string,items:Record<string,string>,required=true)=><label className="field" key={k}>{label}<select required={required} value={form[k]??''} onChange={e=>change(k,e.target.value)}><option value="">انتخاب کنید</option>{Object.entries(items).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
 const date=(k:string,label:string)=><SolarDate key={k} label={label} value={form[k]||''} onChange={v=>change(k,v)}/>;
 const accountItems=Object.fromEntries((data?.accounts||[]).filter((a:any)=>a.data.state==='active').map((a:any)=>[a.id,a.data.title+' — '+a.data.currency]));
 const requestItems=Object.fromEntries((data?.requests||[]).filter((r:any)=>['approved','partial'].includes(r.data.state)&&r.data.direction==='out'&&r.paymentAuthorized&&!r.data.loan&&!r.data.obligation).map((r:any)=>[r.id,r.data.title+' — '+cash(r.remaining,r.data.currency)]));
 const files=(data?.files||[]).filter((f:any)=>f.caseId===form.entityId);
 const proof=()=>select('fileId','مدرک بارگذاری‌شده همین پرونده',Object.fromEntries(files.map((f:any)=>[f.id,f.filename])));
 const button=(m:string,r?:any,extra?:any)=><button type="button" className="btn" disabled={busy||demo} onClick={()=>start(m,r,extra)}>{m==='execute'&&r?.data.obligation?.kind==='rent'?'پرداخت شد':titles[m]}</button>;
 const filtered=(a:any[])=>a.filter(r=>JSON.stringify([r.data.title,r.data.party,r.data.number,r.data.reference,r.data.state,r.data.referenceDocument,r.data.destination,r.data.currency]).includes(query));
 return <section className="panel" dir="rtl"><div className="panelhead"><h2>{standalone?treasuryTabs.obligations:scoped?treasuryTabs[tab as keyof typeof treasuryTabs]:'خزانه‌داری'}</h2><RefreshButton retry={!!error} className="btn" disabled={busy||demo} onRefresh={()=>load().catch(e=>setError(e.message))} /></div>{demo?<p>خزانه‌داری فقط در محیط شرکت فعال است.</p>:!data&&!error?<p role="status">در حال دریافت…</p>:null}{error&&<p className="error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {data&&<>{!scoped&&<><p className="footnote">مدیر مالی: تأیید · مدیرعامل: مجوز نهایی پرداخت · خزانه‌دار: اجرا · مدیر حسابداری: تطبیق مستقل. سمت‌ها و مجوز نوشتن مالی را در تنظیمات کاربران و سمت‌ها تعیین کنید.</p><div className="grid"><div className="card">در انتظار تأیید: {data.requests.filter((r:any)=>r.data.state==='review').length}</div><div className="card">مجوز مدیرعامل: {data.requests.filter((r:any)=>r.authorizationPending).length}</div><div className="card">پرداخت معوق: {data.requests.filter((r:any)=>r.overdue).length}</div><div className="card">چک باز: {data.checks.filter((r:any)=>r.data.state==='issued').length}</div><div className="card">بانک بدون تطبیق: {data.bankRows.filter((r:any)=>!r.match).length} · دفتر بدون تطبیق: {data.unmatched.length}</div></div>
 <IconActions scope="treasury-create">{(data.roles.treasury||data.roles.manager)&&onOpenDestinations&&<button type="button" className="btn" onClick={onOpenDestinations}>حساب‌های مقصد فروش</button>}{data.roles.write&&button('request')}{data.roles.treasury&&<>{button('account')}{button('statement')}{button('check')}</>}{data.roles.write&&button('expense')}</IconActions>
 <nav aria-label="بخش‌های خزانه" style={{display:'flex',gap:8,flexWrap:'wrap',margin:'16px 0'}}>{Object.entries({...(data.roles.treasury?{salesbank:treasuryTabs.salesbank,usd:treasuryTabs.usd}:{}),requests:treasuryTabs.requests,...(data.roles.treasury||data.roles.manager||data.roles.accountant?{obligations:treasuryTabs.obligations,loans:treasuryTabs.loans}:{}),accounts:treasuryTabs.accounts,bank:treasuryTabs.bank,checks:treasuryTabs.checks,expenses:treasuryTabs.expenses,forecast:treasuryTabs.forecast}).map(([k,l])=><button data-pair-open="treasury-panel:d975b7fb52a9" data-pair-item={JSON.stringify([k])} key={k} className={'btn '+(tab===k?'primary':'')} onClick={()=>{setTab(k);setSelected('')}}>{l}</button>)}</nav>
 </>}
 {data.roles.manager&&tab==='expenses'&&<FleetCosts view="finance" onSaved={()=>void load().catch(e=>setError(e.message))}/>}
 {scoped&&!standalone&&<div className="tools">
  {tab==='requests'&&data.roles.write&&button('request')}
  {tab==='accounts'&&data.roles.treasury&&button('account')}
  {tab==='accounts'&&(data.roles.treasury||data.roles.manager)&&onOpenDestinations&&<button type="button" className="btn" onClick={onOpenDestinations}>حساب‌های مقصد فروش</button>}
  {tab==='bank'&&data.roles.treasury&&button('statement')}
  {tab==='checks'&&data.roles.treasury&&button('check')}
  {tab==='expenses'&&data.roles.write&&button('expense')}
 </div>}
 {standalone&&tab!=='obligations'&&<button type="button" className="btn" onClick={()=>{setMode('');setSelected('');setQuery('');setTab('obligations');}}>بازگشت به تعهدات مالی</button>}
 {tab==='salesbank'&&data.roles.treasury&&<SalesBankPanel/>}{tab==='usd'&&data.roles.treasury&&<DailyUsdPanel/>}
 {tab==='obligations'&&data.obligations&&<TreasuryObligationsPanel key={openBills?'bills':'agenda'} initialSection={openBills?'bills':'agenda'} showHeading={!standalone} workspace={data} targetId={obligationTarget} refresh={load}
  onOpenRequest={id=>{setSelected(id);setTab('requests');}} onOpenLoan={id=>{setSelected(id);setTab('loans');}}
  onLoans={()=>{setSelected('');setTab('loans');}}/>}
 {['requests','accounts','bank','checks','expenses'].includes(tab)&&<label className="field">جست‌وجو<NumberInput fieldKey={"query"} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
 {tab==='requests'&&<div style={{overflowX:'auto'}}><table><thead><tr><th>درخواست / طرف حساب</th><th>موعد</th><th>مبلغ / مانده</th><th>وضعیت</th><th>پرونده</th></tr></thead><tbody>{filtered(data.requests).map(r=><tr data-pair-row={JSON.stringify(r.id)} key={r.id}><td>{r.data.title}<br/>{r.data.party} · {r.data.direction==='out'?'پرداخت':'دریافت'}</td><td>{formatDate(r.data.due)}{r.overdue&&' — معوق'}</td><td>{cash(r.data.amount,r.data.currency)}<br/>مانده: {cash(r.remaining,r.data.currency)} · رزرو چک: {cash(r.reserved,r.data.currency)}</td><td>{r.purchaseBlockers?.length?r.purchaseBlockers.join(' / '):r.authorizationPending?states.ceo_review:states[r.data.state]}</td><td><button data-pair-open="treasury-panel:f350a9498bd3" data-pair-item={JSON.stringify([r.id])} className="btn" onClick={()=>setSelected(r.id)}>باز کردن</button></td></tr>)}</tbody></table>{!data.requests.length&&<p className="empty">درخواستی ثبت نشده است.</p>}</div>}
 {tab==='loans'&&<>
  {data.roles.treasury&&button('loan_save',null,{signedDay:localDay(),drawDue:localDay(),installments:[loanRow()]})}
  {data.loans.map((loan:any)=><article className="card" key={loan.id}>
   <strong>{loan.data.title} · {loan.data.party}</strong>
   <p>{loan.data.number} · {states[loan.data.state]} · اصل دریافت‌شده {cash(loan.balance.drawn)} · ماندهٔ اصل {cash(loan.balance.outstanding)}</p>
   <button className="btn" type="button" onClick={()=>setSelected(loan.id)}>باز کردن پرونده</button>
  </article>)}
  {!data.loans.length&&<p>پروندهٔ تسهیلات ثبت نشده است.</p>}
 </>}
 {tab==='accounts'&&<div className="grid">{filtered(data.accounts).map(a=><article data-pair-row={JSON.stringify(a.id)} className="card" key={a.id}><h3>{a.data.title}</h3><p>{a.data.number} · {states[a.data.state]}</p><p>مانده دفتر: {cash(a.ledger,a.data.currency)}</p><p>آخرین صورتحساب: {a.latestStatement?`${cash(a.latestStatement.closing,a.data.currency)} — ${formatDate(a.latestStatement.to)}`:'وارد نشده'}</p>{a.data.state==='review'&&data.roles.manager&&button('approve_account',a)}</article>)}</div>}
 {tab==='bank'&&<><p>پیشنهاد بر اساس حساب، مبلغ، جهت، تاریخ و مرجع یکسان است. تأیید نهایی مستقل لازم است.</p><div style={{overflowX:'auto'}}><table><thead><tr><th>تاریخ / شناسه بانک</th><th>مرجع / شرح</th><th>مبلغ</th><th>تطبیق</th></tr></thead><tbody>{data.bankRows.filter((r:any)=>JSON.stringify([r.reference,r.description,r.bankId]).includes(query)).map((r:any)=>{const s=data.statements.find((s:any)=>s.id===r.statementId);return <tr data-pair-row={JSON.stringify(r.id)} key={r.id}><td>{formatDate(r.day)}<br/>{r.bankId}</td><td>{r.reference||'بدون مرجع'}<br/>{r.description}</td><td>{r.direction==='in'?'دریافت':'پرداخت'} {cash(r.amount,r.currency)}</td><td>{r.match?<>{`تأیید شده ${formatDateTime(r.match.at)}`}{data.roles.accountant&&button('unmatch',s,{rowId:r.id})}</>:<>{r.candidates.length===1?'یک پیشنهاد منطبق':r.candidates.length?'چند پیشنهاد؛ بررسی لازم است':'بدون پیشنهاد'}{data.roles.accountant&&button('match',s,{rowId:r.id,movementId:r.candidates.length===1?r.candidates[0].id:''})}</>}</td></tr>})}</tbody></table></div><h3>گردش دفتر بدون تطبیق</h3>{data.unmatched.map((m:any)=><p key={m.id}>{formatDate(m.data.day)} — {m.data.party} — {m.data.reference} — {cash(m.data.amount,m.data.currency)}</p>)}</>}
 {tab==='checks'&&<div className="grid">{filtered(data.checks).map(c=><article data-pair-row={JSON.stringify(c.id)} className="card" key={c.id}><h3>چک {c.data.number} — {c.data.bank}</h3><p>{c.data.party} · {cash(c.data.amount,c.data.currency)}</p><p>{formatDate(c.data.due)} · {states[c.data.state]}{c.data.state==='issued'&&c.data.due<localDay()?' — معوق':''}</p><p>محل نگهداری: {c.data.location}</p><button data-pair-open="treasury-panel:328e82a2aa83" data-pair-item={JSON.stringify([c.id])} className="btn" onClick={()=>setSelected(c.id)}>باز کردن</button></article>)}</div>}
 {tab==='expenses'&&<><h3>تنخواه‌های پرداخت‌شده</h3>{data.requests.filter((r:any)=>r.data.category==='advance'&&Number(r.paid)>0).map((r:any)=>{const used=data.expenses.filter((e:any)=>e.data.requestId===r.id&&e.data.state==='approved').reduce((n:number,e:any)=>n+Number(e.data.amount),0),returned=data.movements.filter((m:any)=>m.data.requestId===r.id&&m.data.kind==='advance_return').reduce((n:number,m:any)=>n+Number(m.data.amount),0);return <article data-pair-row={JSON.stringify(r.id)} className="card" key={r.id}><strong>{r.data.title} — {r.data.party}</strong><p>تحویل: {cash(r.paid,r.data.currency)} · هزینه تأییدشده: {cash(used,r.data.currency)} · برگشت: {cash(returned,r.data.currency)} · مانده تسویه: {cash(Number(r.paid)-used-returned,r.data.currency)}</p><button data-pair-open="treasury-panel:d7adf0ebe865" data-pair-item={JSON.stringify([r.id])} className="btn" onClick={()=>setSelected(r.id)}>پرونده</button></article>})}<h3>هزینه‌ها</h3>{filtered(data.expenses).map(e=><p key={e.id}>{e.data.title} — {cash(e.data.amount,e.data.currency)} — {states[e.data.state]} <button data-pair-open="treasury-panel:213e2be4d15b" data-pair-item={JSON.stringify([e.id])} className="btn" onClick={()=>setSelected(e.id)}>باز کردن</button></p>)}</>}
 {tab==='forecast'&&<><p>بر پایه مانده دفتر و درخواست‌های تأییدشده مالی، شامل موارد منتظر مجوز مدیرعامل؛ شامل معوقات است. چک‌های رزروشده دوباره جمع نمی‌شوند. حقوق و تعهداتی که وارد این دفتر نشده‌اند در برآورد نیستند.</p><div className="grid">{data.forecast.map((f:any)=><article className="card" key={f.days}><h3>{f.days} روز آینده</h3>{f.currencies.map((c:any)=><div key={c.currency}><strong>{c.currency}</strong><p>موجودی دفتر: {cash(c.opening,c.currency)}</p><p>دریافت مورد انتظار: {cash(c.in,c.currency)} · پرداخت: {cash(c.out,c.currency)}</p><p>مانده برآوردی: {cash(c.projected,c.currency)}</p></div>)}</article>)}</div></>}
 {record&&<section className="card" aria-label="پرونده خزانه"><h3>{record.data.title||record.data.number} — {record.authorizationPending?states.ceo_review:states[record.data.state]}</h3>{record.type==='treasury_request'&&<><p>ذی‌نفع: {record.data.party} · حساب مقصد: {record.data.destination}{record.data.destinationHolder&&' · '+record.data.destinationHolder}</p><p>مرجع: {record.data.referenceDocument}</p>{record.data.pendingBankPayment&&<><p>منتظر تأیید بانک · {cash(record.data.pendingBankPayment.amount)} · {formatDate(record.data.pendingBankPayment.day)} · شماره پیگیری {record.data.pendingBankPayment.reference}</p>{data.roles.treasury&&<div className="grid"><button type="button" className="btn" onClick={()=>{setSelected('');setQuery('');setTab('salesbank');}}>ورود اکسل بانک</button>{button('rent_confirm_bank',record)}</div>}</>}{record.data.obligation&&data.obligations?.records.some((r:any)=>r.id===record.data.obligation.caseId)&&<button type="button" className="btn" onClick={()=>setSelected(record.data.obligation.caseId)}>باز کردن پروندهٔ تعهد</button>}{record.data.loan&&data.loans.some((loan:any)=>loan.id===record.data.loan.id)&&<button type="button" className="btn" onClick={()=>setSelected(record.data.loan.id)}>باز کردن قرارداد تسهیلات</button>}{record.data.source&&<><p>خرید مرتبط: {record.data.source.title}</p>{record.purchaseBlockers?.map((b:string)=><p className="notice" key={b}>{b}</p>)}</>}{record.data.ceoApproval&&<p>مجوز مدیرعامل: {formatDateTime(record.data.ceoApproval.at)} — {record.data.ceoApproval.notes}</p>}<IconActions scope="treasury-request">{record.data.source&&data.roles.manager&&button('purchase_review',record)}{record.authorizationPending&&data.roles.ceo&&<>{button('ceo_approve',record)}{button('ceo_reject',record)}</>}{record.data.state==='ceo_review'&&data.roles.manager&&button('cancel',record)}{record.data.state==='review'&&data.roles.manager&&<>{!record.data.source&&button('approve',record)}{button('reject',record)}</>}{['approved','partial'].includes(record.data.state)&&<>{data.roles.treasury&&record.paymentAuthorized&&!record.purchaseBlockers?.length&&button('execute',record)}{data.roles.manager&&button('cancel',record)}</>}{record.data.category==='advance'&&<>{data.roles.write&&button('expense',null,{requestId:record.id})}{data.roles.treasury&&['partial','paid','cancelled'].includes(record.data.state)&&button('advance_return',record)}</>}</IconActions><h4>اجراهای ثبت‌شده</h4>{data.movements.filter((m:any)=>m.data.requestId===record.id).map((m:any)=><p key={m.id}>{formatDate(m.data.day)} — {cash(m.data.amount,m.data.currency)} — {m.data.reference} — {m.data.kind==='advance_return'?'برگشت تنخواه':'اجرا'}</p>)}</>}
 {record.type==='treasury_loan'&&<>
  <p>{record.data.party} · قرارداد {record.data.number} · اصل مصوب {cash(record.data.principal)} · هزینهٔ پرداخت‌شده {cash(record.balance.paidCosts)}</p>
  <IconActions scope="treasury-loan">
   {data.roles.treasury&&record.data.state==='draft'&&<>
    {button('loan_save',record,{...record.data})}{button('loan_submit',record)}
   </>}
   {data.roles.manager&&record.data.state==='review'&&<>{button('loan_approve',record)}{button('loan_reopen',record)}</>}
   {data.roles.manager&&record.data.state==='active'&&button('loan_close',record)}
   {record.data.drawRequestId&&<button type="button" className="btn" onClick={()=>setSelected(record.data.drawRequestId)}>رسید واریز بانک</button>}
  </IconActions>
  <div style={{overflowX:'auto'}}><table>
   <thead><tr><th>سررسید</th><th>باقیماندهٔ اصل</th><th>باقیماندهٔ سود و کارمزد</th><th>سند مخارج</th><th>پرداخت</th></tr></thead>
   <tbody>{record.balance.installments.map((item:any)=>{
    const event=data.loanCosts.find((cost:any)=>cost.facility===record.id&&cost.installment===item.id);
    const costPending=item.interest!=='0'||item.fee!=='0';
    const dateNeedsReview=record.balance.firstDraw&&item.accrualDay<record.balance.firstDraw;
    return <tr key={item.id}>
     <td>{formatDate(item.due)}{item.due<localDay()&&item.totalRemaining!=='0'?' · معوق':''}</td>
     <td>{cash(item.remaining.principal)}</td>
     <td>سود {cash(item.remaining.interest)} · کارمزد {cash(item.remaining.fee)}</td>
     <td>{!costPending?'—':event?.journalState==='posted'?'قطعی':event?.issue|| (dateNeedsReview?'نیاز به اصلاح تاریخ شناسایی':'در انتظار سند '+formatDate(item.accrualDay))}
      {costPending&&!event&&data.roles.manager&&record.data.state==='active'&&button('loan_correct_cost_date',record,{installmentId:item.id,accrualDay:item.accrualDay})}
     </td>
     <td>{item.requestId?<button type="button" className="btn" onClick={()=>setSelected(item.requestId)}>پروندهٔ پرداخت</button>
      :data.roles.treasury&&record.data.state==='active'&&record.balance.drawn!=='0'&&item.totalRemaining!=='0'
       ?button('loan_request_payment',record,{installmentId:item.id}):'—'}</td>
    </tr>;
   })}</tbody>
  </table></div>
 </>}
 {record.type==='treasury_check'&&<IconActions scope="treasury-check">{record.data.state==='review'&&data.roles.manager&&button('check_issue',record)}{['review','issued'].includes(record.data.state)&&data.roles.manager&&button('check_cancel',record)}{record.data.state==='issued'&&data.roles.treasury&&(record.data.direction==='in'||data.requests.some((r:any)=>r.id===record.data.requestId&&r.paymentAuthorized))&&button('check_settle',record)}</IconActions>}{record.type==='treasury_expense'&&record.data.state==='review'&&data.roles.manager&&button('expense_review',record)}
 <h4>مدارک</h4>{data.files.filter((f:any)=>f.caseId===record.id).map((f:any)=><p key={f.id}><a href={'/api/treasury/files?id='+encodeURIComponent(f.id)}>{f.filename}</a></p>)}{(data.roles.write||data.roles.treasury||data.roles.accountant)&&<label className="field">بارگذاری رسید / سند<input type="file" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/></label>}
 <details><summary>تاریخچه</summary>{[...(record.data.history||[])].reverse().map((h:any,n:number)=><p key={n}>{formatDateTime(h.at)} — {titles[h.mode]} — {h.notes}</p>)}</details></section>}
 <details><summary>راهنمای کار</summary>{data.help.map((h:string,n:number)=><p key={n}>{h}</p>)}</details></>}
 <Dialog open={!!mode} onOpenChange={open=>{if(!busy&&!open)setMode('')}}><DialogContent dir="rtl" style={{maxWidth:850,maxHeight:'90vh',overflowY:'auto'}}><DialogTitle>{mode==='execute'&&record?.data.obligation?.kind==='rent'?'پرداخت شد':titles[mode]}</DialogTitle><DialogDescription>اطلاعات را بررسی کنید؛ با تأیید، عملیات و سابقه آن ثبت می‌شود.</DialogDescription><form onSubmit={e=>{e.preventDefault();void save()}}>{['ceo_approve','ceo_reject'].includes(mode)&&record&&<p>درخواست: {record.data.title} · ذی‌نفع: {record.data.party} · مقصد: {record.data.destination} · مبلغ کل: {cash(record.data.amount,record.data.currency)} · مانده: {cash(record.remaining,record.data.currency)} · موعد: {formatDate(record.data.due)}. مجوز برای همین مشخصات و تا سقف مانده درخواست صادر می‌شود.</p>}<div className="grid">
 {mode==='loan_save'&&<>
  {input('title','عنوان پرونده')}{input('party','بانک و شعبه')}{input('number','شماره قرارداد تسهیلات')}
  {input('principal','اصل تسهیلات، ریال')}{input('withheldFee','کارمزد کسرشده از واریز بانک، ریال',false)}
  {date('signedDay','تاریخ قرارداد')}{date('drawDue','موعد دریافت وجه')}{input('purpose','مصرف تسهیلات')}{input('repaymentDestination','حساب مقصد اقساط طبق قرارداد')}
  <div className="panel inside">
   <h4>جدول مصوب اقساط و مخارج</h4>
   {form.installments.map((row:any,i:number)=><fieldset key={i}>
    <legend>ردیف {(i+1).toLocaleString('fa-IR')}</legend>
    <div className="form-grid">
     <SolarDate label="سررسید پرداخت قسط" value={row.due} onChange={value=>updateLoanRow(i,'due',value)}/>
     <SolarDate label="تاریخ شناسایی سود و کارمزد" value={row.accrualDay} onChange={value=>updateLoanRow(i,'accrualDay',value)}/>
     {([['principal','اصل'],['interest','سود'],['fee','کارمزد']] as const).map(([key,title])=><label key={key} className="field">{title}، ریال
      <NumberInput fieldKey={key} inputMode="decimal" value={row[key]} onChange={e=>updateLoanRow(i,key,latinDigits(e.target.value))}/>
     </label>)}
    </div>
    <details><summary>مبلغ قابل انتساب به دارایی واجد شرایط</summary>
     <div className="form-grid">
      {([['capitalizedInterest','سود قابل انتساب'],['capitalizedFee','کارمزد قابل انتساب']] as const).map(([key,title])=><label key={key} className="field">{title}، ریال
       <NumberInput fieldKey={key} inputMode="decimal" value={row[key]} onChange={e=>updateLoanRow(i,key,latinDigits(e.target.value))}/>
      </label>)}
     </div>
    </details>
    {form.installments.length>1&&<button type="button" className="btn" onClick={()=>change('installments',form.installments.filter((_:any,j:number)=>i!==j))}>حذف ردیف</button>}
   </fieldset>)}
   {form.installments.length<120&&<button type="button" className="btn" onClick={()=>change('installments',[...form.installments,loanRow()])}>افزودن ردیف جدول بانک</button>}
   {form.installments.some((row:any)=>Number(row.capitalizedInterest)>0||Number(row.capitalizedFee)>0)&&input('capitalizationBasis','دارایی واجد شرایط و مرجع مستند انتساب')}
  </div>
 </>}
 {mode==='loan_submit'&&proof()}
 {mode==='loan_request_payment'&&<p>مبلغ، سررسید و حساب مقصد از قرارداد و ماندهٔ واقعی قسط خوانده می‌شود.</p>}
 {mode==='loan_correct_cost_date'&&<>{date('accrualDay','تاریخ اثر اصلاح‌شده')}{proof()}</>}
 {mode==='account'&&<>{input('title','عنوان حساب')}{input('number','شماره حساب / شناسه صندوق')}{select('kind','نوع',{bank:'بانک',cash:'صندوق'})}{select('currency','ارز',Object.fromEntries(['IRR','USD','EUR','AED','CNY','GBP','TRY'].map(c=>[c,c])))}{input('opening','مانده اولیه')}{date('day','تاریخ مانده اولیه')}</>}
 {mode==='purchase_review'&&<><p>قیمت دوباره بررسی نمی‌شود؛ تحقق شرط قرارداد، مبلغ قابل پرداخت و حساب مقصد را تأیید کنید. اطلاعات معلوم از خرید آمده است.</p>{input('destination','حساب مقصد ذی‌نفع')}{date('due','سررسید تحقق شرط قراردادی')}</>}{mode==='request'&&<>{input('title','عنوان درخواست')}{select('direction','جهت',{out:'پرداخت',in:'دریافت'})}{select('category','گروه',{expense:'هزینه',advance:'تنخواه',foreign:'پرداخت ارزی / صراف',sales:'دریافت فروش',other:'سایر'})}{form.category==='purchase'&&<label className="field">قسط / پیش‌پرداخت آزادشده<select required value={form.sourceKey||''} onChange={e=>{const s=data.sources.find((s:any)=>s.key===e.target.value);setForm((f:any)=>({...f,sourceKey:s?.key||'',party:s?.party||'',amount:s?.amount||'',due:s?.due||f.due,currency:'IRR',direction:'out'}))}}><option value="">انتخاب کنید</option>{data?.sources.map((s:any)=><option key={s.key} value={s.key}>{s.title} — {cash(s.amount)} — {formatDate(s.due)}</option>)}</select></label>}{input('party','طرف حساب')}{input('destination','شماره حساب تأییدشونده ذی‌نفع / مقصد')}{input('beneficiaryMemberId','شناسه کارمند ذی‌نفع؛ در پرداخت به کارکنان',false)}{select('currency','ارز',Object.fromEntries(['IRR','USD','EUR','AED','CNY','GBP','TRY'].map(c=>[c,c])))}{input('amount','مبلغ')}{date('due','موعد')}{input('referenceDocument','مرجع قرارداد / فاکتور / پرونده')}</>}
 {mode==='approve'&&record?.data.obligation?.openingDeposit&&<label className="field">
  <input type="checkbox" required checked={!!form.openingConfirmed} onChange={e=>change('openingConfirmed',e.target.checked)}/>
  مانده سپرده را با سند حسابداری و مدرک بانک تطبیق دادم.
 </label>}
 {mode==='execute'&&record?.data.obligation?.kind==='rent'&&<p>پس از ثبت اطلاعات واریز، کارتابل منتظر تأیید ردیف منطبق اکسل بانک می‌ماند.</p>}{['execute','advance_return'].includes(mode)&&<>{select('accountId','حساب اجرای واقعی',accountItems)}{input('amount','مبلغ واقعی')}{mode==='execute'&&record?.data.loan?.kind==='installment'&&<>{input('loanPrincipal','سهم اصل، ریال',false)}{input('loanInterest','سهم سود، ریال',false)}{input('loanFee','سهم کارمزد، ریال',false)}</>}{date('day','تاریخ اجرا')}{input('reference','شماره پیگیری یکتا')}{proof()}</>}
 {mode==='statement'&&<>{select('accountId','حساب صورتحساب',accountItems)}{date('from','از تاریخ')}{date('to','تا تاریخ')}{input('opening','مانده اول صورتحساب')}{input('closing','مانده آخر صورتحساب')}{input('referenceDocument','مرجع صورتحساب بانک')}<label className="field">اکسل بانک<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void readSheet(f);e.target.value=''}}/></label><p>ردیف اول عنوان ستون‌ها؛ ترتیب: تاریخ میلادی، شناسه یکتای تراکنش، مرجع، دریافت، پرداخت، شرح.</p>{grid.length>0&&<button type="button" className="btn" onClick={preview}>نمایش ردیف‌ها پیش از ثبت</button>}</>}
 {mode==='match'&&select('movementId','گردش دفتر برای تطبیق',Object.fromEntries((data?.unmatched||[]).filter((m:any)=>{const r=data?.bankRows.find((r:any)=>r.id===form.rowId);return r&&m.data.accountId===r.accountId&&m.data.direction===r.direction&&m.data.amount===r.amount}).map((m:any)=>[m.id,`${m.data.party} — ${m.data.reference} — ${formatDate(m.data.day)}`])))}
 {mode==='check'&&<>{input('number','شماره چک')}{input('bank','بانک')}{select('direction','جهت',{out:'پرداختی',in:'دریافتی'})}{select('accountId','حساب مرتبط',accountItems)}{form.direction==='out'?select('requestId','درخواست پرداخت مصوب',requestItems):input('party','صادرکننده چک')}{input('amount','مبلغ چک')}{date('due','سررسید')}{input('location','محل نگهداری / تحویل')}</>}
 {['check_issue','check_cancel'].includes(mode)&&proof()}{mode==='check_settle'&&<>{date('day','تاریخ وصول واقعی')}{input('reference','مرجع بانکی وصول')}{proof()}</>}
 {mode==='expense'&&<>{select('requestId','تنخواه پرداخت‌شده',Object.fromEntries((data?.requests||[]).filter((r:any)=>r.data.category==='advance'&&Number(r.paid)>0).map((r:any)=>[r.id,r.data.title])))}{input('title','شرح هزینه')}{input('amount','مبلغ به ارز تنخواه')}{date('day','تاریخ هزینه')}{input('reference','شناسه یکتای رسید')}{input('referenceDocument','مرجع مدرک هزینه')}</>}
 {mode==='expense_review'&&form.accepted&&proof()}{mode==='expense_review'&&<label className="field">نتیجه بررسی<select value={String(form.accepted)} onChange={e=>change('accepted',e.target.value==='true')}><option value="true">تأیید هزینه</option><option value="false">رد هزینه</option></select></label>}
 </div>{mode==='statement'&&sheet.length>0&&<div style={{maxHeight:240,overflow:'auto'}}><p>{sheet.length} ردیف آماده ثبت</p><table><thead><tr><th>تاریخ</th><th>شناسه</th><th>مرجع</th><th>جهت</th><th>مبلغ</th></tr></thead><tbody>{sheet.map((r,n)=><tr key={n}><td>{formatDate(r.day)}</td><td>{r.bankId}</td><td>{r.reference}</td><td>{r.direction==='in'?'دریافت':'پرداخت'}</td><td>{r.amount}</td></tr>)}</tbody></table></div>}
 {input('notes','توضیح و نتیجه بررسی')}{error&&<p role="alert" className="error">{error}</p>}<p className="footnote">این ثبت، عملیات بانکی انجام نمی‌دهد.</p><button className="btn primary" disabled={busy||mode==='statement'&&!sheet.length} type="submit">{busy?'در حال ثبت…':'تأیید و ثبت'}</button></form></DialogContent></Dialog>
 </section>;
}
