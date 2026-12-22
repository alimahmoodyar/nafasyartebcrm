import {obligationAccrualId,obligationItems,obligationProgress} from './treasury-obligations-contract';
import {normalizeIranIban,iranIbanError} from './iran-iban';
import {economicStatements} from './economic-events';
import {loanAccrualId,loanBalance,loanPaymentAllocation,loanTerms,type LoanAllocation,type LoanLink} from './treasury-loan-contract';
import {storedAccessPermissions} from './permissions';
import {financialAccess} from './financial-access';
import {financialWorkflowRole, type FinancialWorkflowRole} from './financial-workflow-roles';
import {storage} from './storage';
import {AccessError} from './authorization';
import {costRead,costWrite,moneyMicro,moneyText} from './costing';
import {apView,active,releaseBasis} from './purchase-payables';
import {trainingContext} from './training-context';
import {latinDigits} from './persian-date';
import {purchaseGate,purchaseObligations,syncPurchaseTreasury} from './purchase-treasury';
import {salesLock} from './sales';
import {bankCode} from './sales-bank-contract';
import {purchaseAdvanceEvidence} from './sourcing-delivery-payments';
import {addDeliveryDays,hasDeliveryDays} from './sourcing-delivery';
import type {Session} from './permissions';

import {obligationChange,obligationMasters,settleObligation} from './treasury-obligations';
import {obligationTypes} from './treasury-obligations-contract';

export const treasuryModes=['account','approve_account','destination_account','approve_destination_account','request','approve','ceo_approve','ceo_reject','purchase_review','reject','cancel','execute','rent_confirm_bank','rent_receipt','rent_cancel_receipt','rent_deduction','rent_accept','rent_return','statement','match','unmatch','check','check_issue','check_settle','check_cancel','expense','expense_review','advance_return','loan_save','loan_submit','loan_approve','loan_reopen','loan_request_payment','loan_close','loan_correct_cost_date','obligation_subscription','obligation_property','bill_record_payment','charge_payment','charge_cancel','obligation_bill','obligation_rent','obligation_submit','obligation_approve','obligation_return','obligation_request'] as const;
export const treasuryHelp=[
 'مدیر مالی درخواست و حساب مقصد را مستقل تأیید می‌کند؛ مدیرعامل مجوز نهایی پرداخت را مستقل صادر می‌کند؛ خزانه‌دار پس از این مجوز اجرای واقعی را با مدرک ثبت می‌کند؛ مدیر حسابداری تطبیق بانکی را مستقل تأیید می‌کند. نقش مرحله‌ای انتخاب‌شده در حساب کاربر لازم است؛ حساب‌های قدیمی با عضویت در سمت و مجوز نوشتن مالی نیز پشتیبانی می‌شوند.',
 'ثبت در این دفتر انتقال بانکی انجام نمی‌دهد. رویدادهای متصل به دفتر حسابداری طبق قواعد مصوب سند می‌خورند. ارقام و پیش‌بینی هر ارز جداست؛ مانده دفتر با مانده تأییدشده بانک یکسان فرض نمی‌شود.',
 'تعهد خرید خودکار از شرایط مصوب، اقساط و پیش‌پرداخت وارد خزانه می‌شود؛ درخواست جدا نسازید. بررسی شرط، مقصد و مجوز پرداخت فقط در خزانه است. هنگام اجرا، اجازه و مانده زنده دوباره کنترل و پرداخت در همان پرونده خرید ثبت می‌شود. حقوق از مسیر پرسنلی موجود پرداخت می‌شود؛ در این دفتر دوباره ثبت نکنید.',
 'صورتحساب اکسل ستون‌های تاریخ میلادی YYYY-MM-DD، شناسه یکتای تراکنش بانک، مرجع پیگیری، دریافت، پرداخت و شرح دارد. مبلغ بدون جداکننده و به ارز حساب است. نبود مرجع، تطبیق خودکار ندارد. پیشنهاد تطبیق به معنی تأیید نیست.',
 'تنخواه: پرداخت مصوب، هزینه مستند با تأیید مستقل و برگشت مانده واقعی جدا ثبت می‌شوند. چک صادره تا وصول تعهد باز است و مانده درخواست را رزرو می‌کند؛ برگشت یا ابطال بدون وصول مانده بانک را تغییر نمی‌دهد.'
];
export const tFail=(m:string,s=400):never=>{throw new AccessError(m,s)};
export function tText(v:unknown,max=2000){if(typeof v!=='string'||!v.trim()||v.length>max)tFail('متن الزامی یا نامعتبر است.');return (v as string).trim();}
export function tDay(v:unknown){const s=tText(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)tFail('تاریخ معتبر میلادی لازم است.');return s;}
export const tToday=(date=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export function tMoney(v:unknown,zero=false){try{const n=moneyMicro(v);if(n<BigInt(0)||!zero&&n===BigInt(0))tFail('مبلغ مثبت لازم است.');return moneyText(n);}catch{return tFail('مبلغ عددی معتبر بدون جداکننده لازم است.');}}
export const tUUID=(v:unknown)=>{if(typeof v!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v))tFail('UUID معتبر لازم است.');return v as string;};
const norm=(v:string)=>v.replace(/[\s\u200c]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
const types="'treasury_account','sales_receiving_account','treasury_request','treasury_loan','treasury_movement','treasury_statement','treasury_check','treasury_expense','treasury_file','position','purchase_payable','payable_file','purchase_order','purchase_shipment','receipt','hr_payroll','hr_request','purchase_service','treasury_subscription','treasury_property','treasury_bill','treasury_rent','bank_guarantee'";
export function treasuryProfileTest<T>(u:Session,work:()=>Promise<T>){
 const role=u.profileReview?.id;
 if(role!=='treasurer'&&role!=='finance-director')tFail('پروفایل آزمایشی خزانه‌دار یا مدیر مالی لازم است.',403);
 return trainingContext.run({actor:u.userId,role:role!,treasuryAccounts:true},work);
}
function treasuryScope(){
 const context=trainingContext.getStore();
 return context?.treasuryAccounts
  ? {where:"type='sales_receiving_account' AND json_extract(data,'$.profileTestOwner')=?",args:[context.actor]}
  : {where:"type IN ("+types+") AND json_extract(data,'$.profileTestOwner') IS NULL",args:[]};
}
export async function treasuryRows(){
 const scope=treasuryScope();
 return (await storage().prepare('SELECT * FROM flow_entities WHERE '+scope.where+' ORDER BY id').bind(...scope.args).all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)}));
}
export async function treasuryRoles(u:Session,rows:any[]){
 const test=trainingContext.getStore();
 if(test?.treasuryAccounts){
  if(test.actor!==u.userId||test.role!==u.profileReview?.id||!financialAccess(u,'treasury'))tFail('پروفایل آزمایشی معتبر نیست.',403);
  return {read:true,write:false,treasury:test.role==='treasurer',manager:test.role==='finance-director',accountant:false,ceo:false,memberId:'',membersSnapshot:'[]'};
 }
 if(trainingContext.getStore()||!financialAccess(u,'treasury'))tFail('دسترسی مالی داخلی شرکت لازم است.',403);
 const members=(await storage().prepare('SELECT id,subject,status,permissions FROM app_members ORDER BY id').all()).results as any[];
 const m=members.find(m=>m.status==='active'&&(m.subject===u.userId||m.id===(u.userId.startsWith('local:')?u.userId.slice(6):u.userId)));
 const p=m?storedAccessPermissions(m.permissions):null;
 if(!u.isAdmin&&!u.actingRole&&!u.profileReview&&(!p||!financialAccess({isAdmin:false,permissions:p},'treasury')))tFail('دسترسی فعال مالی لازم است.',403);
 const write=financialAccess(u,'purchase',true)&&(u.isAdmin||!!u.actingRole||!!u.profileReview||financialAccess({isAdmin:false,permissions:p},'purchase',true));
 const has=(role:FinancialWorkflowRole)=>u.isAdmin||(u.actingRole||u.profileReview?financialWorkflowRole(u.permissions,'',rows,role):!!p&&financialWorkflowRole(p,m.id,rows,role)&&financialWorkflowRole(u.permissions,m.id,rows,role));
 return {read:true,write,treasury:has('treasury'),manager:has('manager'),accountant:has('accountant'),ceo:has('ceo'),memberId:m?.id||'',membersSnapshot:JSON.stringify(members)};
}
export function treasuryApprovalBasis(d:any){return JSON.stringify([d.direction,d.category,d.amount,d.currency,d.party,d.destination,d.beneficiaryMemberId||'',d.source||null,d.due,d.referenceDocument,d.approvedBy,...(d.purchaseBasis?[d.purchaseBasis]:[]),...(d.loan?[d.loan]:[]),...(d.obligation?[d.obligation]:[])]);}
export function treasuryPaymentAuthorized(d:any){return d.direction!=='out'||!!d.approvedBy&&!!d.ceoApproval?.actor&&d.ceoApproval.actor!==d.approvedBy&&d.ceoApproval.basis===treasuryApprovalBasis(d);}
export function treasuryNeedsCeo(d:any){return d.direction==='out'&&['ceo_review','approved','partial'].includes(d.state)&&!treasuryPaymentAuthorized(d);}
export function scopedTreasuryRows(rows:any[],roles:any,userId:string,admin=false){
 if(admin||roles.manager||roles.accountant)return rows.filter(r=>r.type.startsWith('treasury_'));
 const requests=rows.filter(r=>r.type==='treasury_request'&&(r.data.createdBy===userId||roles.treasury&&['approved','partial','bank_pending','paid','cancelled'].includes(r.data.state)||roles.ceo&&r.data.direction==='out'&&['ceo_review','approved','partial'].includes(r.data.state)));
 const ids=new Set(requests.map(r=>r.id));
 const selected=rows.filter(r=>ids.has(r.id)||roles.treasury&&(r.type==='treasury_loan'||obligationTypes.includes(r.type))||r.type==='treasury_account'&&(roles.treasury||requests.some(q=>q.data.accountId===r.id))||['treasury_check','treasury_expense','treasury_movement'].includes(r.type)&&(ids.has(r.data.requestId)||roles.treasury)||r.type==='treasury_statement'&&roles.treasury&&r.data.actor===userId);
 const selectedIds=new Set(selected.map(r=>r.id));
 return [...selected,...rows.filter(r=>r.type==='treasury_file'&&selectedIds.has(r.data.caseId))];
}
const rowsOf=(rows:any[],type:string)=>rows.filter(r=>r.type===type);
export const tPaid=(id:string,rows:any[])=>rowsOf(rows,'treasury_movement').filter(r=>r.data.requestId===id&&r.data.kind!=='advance_return').reduce((n,r)=>n+moneyMicro(r.data.amount),BigInt(0));
export const tReserved=(id:string,rows:any[])=>rowsOf(rows,'treasury_check').filter(r=>r.data.requestId===id&&r.data.state==='issued').reduce((n,r)=>n+moneyMicro(r.data.amount),BigInt(0));
export function treasurySources(rows:any[]){return rowsOf(rows,'purchase_payable').filter(c=>!c.data.completion).flatMap(c=>{const v=apView(c.data,rows);return [...v.invoices.flatMap((i:any)=>i.queue.filter((q:any)=>q.released&&moneyMicro(q.remaining)>BigInt(0)).map((q:any)=>({key:c.id+':'+i.id+':'+q.id,caseId:c.id,itemId:i.id,installmentId:q.id,kind:'invoice',title:c.data.supplier+' — '+i.reference,amount:q.remaining,due:q.due,party:c.data.supplier,currency:'IRR'}))),...v.advances.filter((a:any)=>a.released&&moneyMicro(a.remaining)>BigInt(0)).map((a:any)=>({key:c.id+':'+a.id,caseId:c.id,itemId:a.id,kind:'advance',title:c.data.supplier+' — پیش‌پرداخت',amount:a.remaining,due:a.due,party:c.data.supplier,currency:'IRR'}))];});}
export function treasuryView(rows:any[],today=tToday(),purchaseRows=rows){
 const movements=rowsOf(rows,'treasury_movement'),statements=rowsOf(rows,'treasury_statement');
 const accounts=rowsOf(rows,'treasury_account').map(r=>{const ledger=movements.filter(m=>m.data.accountId===r.id).reduce((n,m)=>n+(m.data.direction==='in'?BigInt(1):BigInt(-1))*moneyMicro(m.data.amount),moneyMicro(r.data.opening));const imports=statements.filter(s=>s.data.accountId===r.id).sort((a,b)=>b.data.to.localeCompare(a.data.to)||b.created.localeCompare(a.created));return {...r,ledger:moneyText(ledger),latestStatement:imports[0]?{from:imports[0].data.from,to:imports[0].data.to,closing:imports[0].data.closing}:null};});
 const requests=rowsOf(rows,'treasury_request').map(r=>({...r,purchaseBlockers:purchaseGate(r,purchaseRows,today).blockers,authorizationPending:treasuryNeedsCeo(r.data),paymentAuthorized:treasuryPaymentAuthorized(r.data),paid:moneyText(tPaid(r.id,rows)),reserved:moneyText(tReserved(r.id,rows)),remaining:moneyText(moneyMicro(r.data.amount)-tPaid(r.id,rows)),overdue:['ceo_review','approved','partial'].includes(r.data.state)&&r.data.due<today}));
 const matched=new Set(statements.flatMap(s=>s.data.rows.filter((b:any)=>b.match).map((b:any)=>b.match.movementId)));
 const bankRows=statements.flatMap(s=>s.data.rows.map((b:any)=>({...b,statementId:s.id,statementRevision:s.revision,accountId:s.data.accountId,currency:s.data.currency,importer:s.data.actor,candidates:b.match?[]:movements.filter(m=>!matched.has(m.id)&&m.data.accountId===s.data.accountId&&m.data.direction===b.direction&&m.data.amount===b.amount&&m.data.day===b.day&&b.reference&&norm(m.data.reference)===norm(b.reference)).map(m=>({id:m.id,title:m.data.party,reference:m.data.reference,amount:m.data.amount,day:m.data.day}))})));
 const forecast=[7,15,30].map(days=>{const to=new Date(Date.parse(today+'T12:00:00Z')+days*86400000).toISOString().slice(0,10),currencies:Record<string,any>={};for(const a of accounts.filter(a=>a.data.state==='active')){const c=currencies[a.data.currency]||{opening:'0',in:'0',out:'0'};c.opening=moneyText(signed(c.opening)+signed(a.ledger));currencies[a.data.currency]=c;}for(const r of requests.filter(r=>['ceo_review','approved','partial'].includes(r.data.state)&&r.data.due<=to)){const c=currencies[r.data.currency]||{opening:'0',in:'0',out:'0'};c[r.data.direction]=moneyText(moneyMicro(c[r.data.direction])+moneyMicro(r.remaining));currencies[r.data.currency]=c;}return {days,currencies:Object.entries(currencies).map(([currency,c])=>({currency,...c,projected:moneyText(signed(c.opening)+moneyMicro(c.in)-moneyMicro(c.out))}))};});
 return {loans:rowsOf(rows,'treasury_loan').map(facility=>({...facility,balance:loanBalance(rows,facility)})),accounts,requests,movements,checks:rowsOf(rows,'treasury_check'),expenses:rowsOf(rows,'treasury_expense'),bankRows,statements:statements.map(s=>({...s,data:{...s.data,rows:undefined}})),sources:treasurySources(rows),forecast,unmatched:movements.filter(m=>!matched.has(m.id))};
}
function signed(v:string){return v.startsWith('-')?-moneyMicro(v.slice(1)):moneyMicro(v);}
async function rentBankMatches(db:D1Database,rows:any[],payment:any){
 const direction=payment.direction==='in'?'in':'out';
 const samePayment=(row:any)=>row.direction===direction&&row.day===payment.day&&row.reference&&
  moneyMicro(row.amount)===moneyMicro(payment.amount)&&bankCode(row.reference)===bankCode(payment.reference);
 const treasury=rowsOf(rows,'treasury_statement').filter(s=>s.data.accountId===payment.accountId&&s.data.currency==='IRR')
  .flatMap(statement=>statement.data.rows.filter(samePayment).map((row:any)=>({statement,row})));
 const imported=await db.prepare(`SELECT * FROM flow_entities WHERE type='sales_bank_row'
  AND json_extract(data,'$.accountId')=? AND json_extract(data,'$.day')=? AND json_extract(data,'$.direction')=?
  AND json_extract(data,'$.profileTestOwner') IS NULL`).bind(payment.accountId,payment.day,direction).all();
 const sales=imported.results.map((r:any)=>({...r,data:JSON.parse(r.data)})).filter(r=>samePayment(r.data));
 const bankIds=new Set([...treasury.map(({row})=>row.bankId),...sales.map(r=>r.data.bankId)]);
 return {treasury,sales,count:bankIds.size,used:treasury.some(({row})=>row.match)||sales.some(r=>r.data.rentMatch||r.data.paymentId||!['ignored','pending'].includes(r.data.status))||rowsOf(rows,'treasury_request').some(r=>r.data.bankConfirmedPayments?.some((p:any)=>p.accountId===payment.accountId&&bankIds.has(p.bankId)))};
}
export async function confirmImportedRentPayments(u:Session){
 const rows=await treasuryRows();
 let matched=0;
 for(const request of rowsOf(rows,'treasury_request').filter(r=>r.data.state==='bank_pending'&&r.data.pendingBankPayment)){
  const {count,used}=await rentBankMatches(storage(),rows,request.data.pendingBankPayment);
  if(count!==1||used)continue;
  const result=await applyTreasury(u,{mode:'rent_confirm_bank',id:crypto.randomUUID(),entityId:request.id,revision:request.revision,confirmed:true}).catch(()=>null);
  if(result?.saved)matched++;
 }
 return matched;
}
export async function applyTreasury(u:Session,b:any){
 const db=storage(),rows=await treasuryRows(),roles=await treasuryRoles(u,rows);
 if(b.confirmed!==true||!treasuryModes.includes(b.mode))tFail('عملیات معتبر و تأیید لازم است.');tUUID(b.id);
 const test=trainingContext.getStore()?.treasuryAccounts;
 if(test&&!(roles.treasury&&b.mode==='destination_account'||roles.manager&&b.mode==='approve_destination_account'))tFail('این مرحله در آزمون حساب مقصد برای این نقش مجاز نیست.',403);
 const payload=JSON.stringify(b),prior:any=await db.prepare('SELECT payload,actor FROM inventory_operations WHERE id=?').bind(b.id).first();if(prior){if(prior.payload!==payload||prior.actor!==u.userId)tFail('شناسه برای عملیات دیگری استفاده شده است.',409);return {saved:true,repeated:true,id:b.entityId||b.id};}
 const old=b.entityId?rows.find(r=>r.id===b.entityId&&(r.type.startsWith('treasury_')||r.type==='sales_receiving_account')):null;if(b.entityId&&!old)tFail('پرونده یافت نشد.',404);if(!Number.isInteger(b.revision)||b.revision!==(old?.revision||0))tFail('نسخه تغییر کرده؛ تازه‌سازی کنید.',409);
 const requireRole=(role:'write'|'treasury'|'manager'|'accountant'|'ceo')=>{if(!roles[role])tFail('سمت و دسترسی مجاز این مرحله لازم است.',403);};
 const independent=(...actors:string[])=>{if(actors.includes(u.userId))tFail('این مرحله باید توسط فرد دیگری انجام شود.',403);};
 const destinationMode=['destination_account','approve_destination_account'].includes(b.mode);
 const notesOptional=destinationMode||['obligation_bill','bill_record_payment','charge_payment','rent_confirm_bank','rent_receipt'].includes(b.mode);
 const notes=notesOptional&&(b.notes==null||b.notes==='')?'':tText(b.notes,4000),now=new Date().toISOString(),id=old?.id||b.id,stamp={actor:u.userId,at:now,notes,...(test?{testProfile:u.profileReview!.id}:{})};let type=old?.type||'',d:any=old?structuredClone(old.data):{};const extra:any[]=[],posted:any[]=[];
 const get=(rid:string,kind:string)=>{const r=rows.find(r=>r.id===rid&&r.type===kind);if(!r)tFail('مرجع مرتبط یافت نشد.');return r!;};
 const account=(rid:string,currency?:string)=>{const a=get(rid,'treasury_account');if(a.data.state!=='active'||currency&&a.data.currency!==currency)tFail('حساب تأییدشده با ارز منطبق لازم است.');return a;};
 const evidence=(fid:string)=>{const f=get(fid,'treasury_file');if(f.data.caseId!==id)tFail('مدرک همین پرونده لازم است.');return f.id;};
 const realDay=()=>{const day=tDay(b.day);if(day>tToday())tFail('تاریخ وقوع واقعی در آینده نیست.');return day;};
 const insist=(kind:string,...states:string[])=>{if(!old||type!==kind||!states.includes(d.state))tFail('عملیات در وضعیت فعلی مجاز نیست.',409);};
 const paymentPermit=(request:any)=>{if(request.data.source&&!request.data.purchaseBasis)tFail('بازبینی مالی تعهد خرید لازم است.',409);const gate=purchaseGate(request,rows,tToday());if(gate.blockers.length)tFail(gate.blockers.join(' / '),409);if(!treasuryPaymentAuthorized(request.data))tFail('مجوز نهایی مدیرعامل برای این پرداخت لازم است.',403);if(request.data.direction==='out')independent(request.data.ceoApproval.actor);};
 const put=(r:any,data:any)=>extra.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(data),now,r.id));
 const assertNewReference=(reference:string)=>{if(rowsOf(rows,'treasury_movement').some(m=>norm(m.data.reference)===norm(reference))||rowsOf(rows,'purchase_payable').some(c=>active(c.data.payments).some((p:any)=>norm(p.reference)===norm(reference)))||rows.filter(r=>['hr_payroll','hr_request'].includes(r.type)).some(r=>r.data.payments?.some((p:any)=>norm(p.reference)===norm(reference)))||rowsOf(rows,'treasury_request').some(r=>r.id!==id&&r.data.pendingBankPayment&&norm(r.data.pendingBankPayment.reference)===norm(reference)))tFail('مرجع پرداخت یا دریافت قبلاً ثبت شده است.',409);};
 const movement=(request:any,amount:string,accountId:string,kind='payment',proof?:string,loan?:LoanLink&Partial<LoanAllocation>,bankEvidence?:{reference:string;day:string})=>{
  const reference=tText(bankEvidence?.reference??b.reference,200),day=bankEvidence?.day??realDay(),a=account(accountId,request.data.currency);if(day<a.data.openingDay)tFail('تاریخ اجرا پیش از مانده اولیه حساب است.');
  assertNewReference(reference);
  const data={requestId:request.id,accountId,currency:request.data.currency,direction:kind==='advance_return'?'in':request.data.direction,amount,reference,day,party:request.data.party,kind,fileId:proof||evidence(b.fileId),...(loan?{loan}:{}),...stamp};
  posted.push({id:b.id+':movement',type:'treasury_movement',data});
  extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_movement',?,1,?,?)").bind(b.id+':movement',JSON.stringify(data),now,now));return data;
 };
 const consumeSource=(request:any,amount:string,m:any)=>{
  const s=request.data.source;if(!s)return;
  const gate=purchaseGate(request,rows,m.day);if(gate.blockers.length)tFail(gate.blockers.join(' / '),409);if(!gate.source||moneyMicro(amount)>moneyMicro(gate.source.amount))tFail('مانده زنده تعهد کافی نیست.',409);
  if(s.kind==='foreign'){
   const c=get(s.caseId,'purchase_shipment'),cd=structuredClone(c.data),f=cd.foreign;
   f.prepayments=[...(f.prepayments||[]),{id:b.id+':movement',day:m.day,amount,currency:d.currency,reference:m.reference,document:{id:m.fileId,kind:'treasury_file'},treasuryRequestId:request.id,...stamp}];if(f.physical==='ordered')f.physical='preparing';put(c,cd);return;
  }
  const c=get(s.caseId,'purchase_payable');if(c.data.completion)tFail('پرونده خرید بسته شده است.',409);const v=apView(c.data,rows),cd=structuredClone(c.data);
  if(s.kind==='adjustment'||s.kind==='refund'){const a=(cd.adjustments||[]).find((a:any)=>a.id===s.itemId);if(!a?.approved||moneyMicro(a.amount)-(a.movements||[]).reduce((n:bigint,x:any)=>n+moneyMicro(x.amount),BigInt(0))<moneyMicro(amount))tFail('مانده تعدیل خرید تغییر کرده است.',409);if(m.direction!==(s.kind==='refund'?'in':'out'))tFail('جهت گردش با تعدیل خرید منطبق نیست.');a.movements=[...(a.movements||[]),{id:b.id+':movement',amount,reference:m.reference,day:m.day,accountId:m.accountId,...stamp}];extra.push(...economicStatements(db,{kind:s.kind==='refund'?'purchase_refund':'purchase_payment',sourceId:c.id,sourceVersion:c.revision+1,operationId:b.id,day:m.day,actor:u.userId,payload:{partyId:cd.supplierId,currency:m.currency,amount,bankId:m.accountId,adjustmentId:a.id,documentId:m.fileId,dimensions:{purchaseCase:c.id,return:a.returnId,adjustment:a.id}}}));put(c,cd);return;}
  if(s.kind==='invoice'){const i=v.invoices.find((i:any)=>i.id===s.itemId),q=i?.queue.find((q:any)=>q.id===s.installmentId);if(!q||moneyMicro(q.remaining)<moneyMicro(amount))tFail('اجازه یا مانده قسط خرید تغییر کرده است.',409);cd.allocations.push({id:b.id+':allocation',invoiceId:i.id,paymentId:b.id+':movement',amount,...stamp});}
  else{const a=v.advances.find((a:any)=>a.id===s.itemId);if(!a||moneyMicro(a.remaining)<moneyMicro(amount))tFail('اجازه یا مانده پیش‌پرداخت تغییر کرده است.',409);}
  extra.push(...economicStatements(db,{kind:s.kind==='invoice'?'purchase_payment':'purchase_advance',sourceId:c.id,sourceVersion:c.revision+1,operationId:b.id,day:m.day,actor:u.userId,payload:{partyId:cd.supplierId,amount,currency:m.currency,bankId:m.accountId,requestId:request.id,paymentId:b.id+':movement',documentId:m.fileId,dimensions:{purchaseCase:c.id,...(s.kind==='invoice'?{invoice:s.itemId}:{advance:s.itemId})}}}));
  cd.payments.push({serviceId:s.kind==='advance'?cd.advances.find((a:any)=>a.id===s.itemId)?.serviceId||'':'',id:b.id+':movement',reference:m.reference,day:m.day,amount,evidence:'treasury_file:'+m.fileId,purpose:request.data.title,advanceId:s.kind==='advance'?s.itemId:'',orderId:s.kind==='advance'?cd.advances.find((a:any)=>a.id===s.itemId).orderId||'':'',treasuryRequestId:request.id,...stamp});
  // New payment/allocation must not silently invalidate the existing invoice approval.
  if(s.kind==='invoice'){const i=cd.invoices.find((i:any)=>i.id===s.itemId);i.release={...i.release,basis:releaseBasis(cd,i,rows)};}
  if(s.kind==='advance'){
   const a=cd.advances.find((a:any)=>a.id===s.itemId),o=rows.find(o=>o.id===a.orderId&&o.type==='purchase_order');
   if(o?.data.pendingPurchaseAgreement&&!o.data.purchaseConfirmedAt){
    const cases=rows.filter(r=>r.type==='purchase_payable').map(r=>r.id===c.id?{...c,data:cd}:r),evidence=purchaseAdvanceEvidence(o,cases,m.day);
    if(evidence.satisfied){const agreement=o.data.pendingPurchaseAgreement,start=[tToday(new Date(agreement.agreedAt)),m.day].sort().at(-1)!,eta=hasDeliveryDays(o.data)?addDeliveryDays(start,o.data.deliveryDays):o.data.promisedEta||o.data.eta;
     put(o,{...o.data,pendingPurchaseAgreement:null,agreedAt:agreement.agreedAt,respondent:agreement.respondent,purchaseConfirmedAt:now,purchaseConfirmedBy:agreement.actor,purchaseConfirmationReference:agreement.reference,deliveryStartedOn:start,eta,promisedEta:eta,advanceEvidence:evidence.sources,history:[...(o.data.history||[]),{stage:'advance_started_delivery',actor:'system:purchase',at:now,paymentId:b.id+':movement',agreement,eta}]});
    }
   }
  }
  put(c,cd);
 };
 const loanRequest=(linked:LoanLink,requestId:string,requestTitle:string,requestAmount:string,due:string,direction:'in'|'out',destination:string)=>{
  const data={title:requestTitle,party:d.party,destination,currency:'IRR',direction,category:'loan',amount:requestAmount,due,
   source:null,referenceDocument:d.number,loan:linked,state:direction==='in'?'approved':'review',
   createdBy:direction==='in'?d.createdBy:u.userId,...(direction==='in'?{approvedBy:u.userId}:{})};
  extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_request',?,1,?,?)").bind(requestId,JSON.stringify(data),now,now));
 };
 if(['rent_receipt','rent_cancel_receipt','rent_deduction','rent_accept','rent_return'].includes(b.mode)){
  insist('treasury_rent','active');
  const decision=['rent_accept','rent_return'].includes(b.mode);
  requireRole(decision?'manager':'treasury');
  const item=obligationItems(old,rows).find(x=>x.kind==='rent_refund');
  if(!item||d.refundCut?.state==='approved'||tToday()<d.to)tFail('ودیعه قابل تسویه نیست.',409);
  const related=rowsOf(rows,'treasury_request').filter(x=>x.data.obligation?.caseId===id&&x.data.obligation.key==='return');
  const pending=related.filter(x=>x.data.state==='bank_pending');
  const open=related.some(x=>['review','approved','partial'].includes(x.data.state));
  const pendingSum=pending.reduce((n,x)=>n+moneyMicro(x.data.pendingBankPayment.amount),BigInt(0));
  const free=moneyMicro(obligationProgress(rows,item!).remaining)-pendingSum;
  if(open)tFail('ابتدا درخواست قبلی استرداد را تعیین تکلیف کنید.',409);
  if(decision){
   if(d.refundCut?.state!=='review'||pending.length||free!==moneyMicro(d.refundCut.amount))tFail('گزارش کسورات یا مانده تغییر کرده است.',409);
   independent(d.refundCut.actor,...related.map(x=>x.data.createdBy));
   d.refundCut={...d.refundCut,state:b.mode==='rent_accept'?'approved':'returned',decision:stamp};
   if(b.mode==='rent_accept'){
    extra.push(...economicStatements(db,{kind:'obligation_payment',sourceId:id,sourceVersion:old.revision+1,operationId:b.id,
     day:tToday(),actor:u.userId,payload:{currency:'IRR',expenseKind:'rent_deduction',amount:d.refundCut.amount,partyId:d.partyId,
      documentId:d.fileId,description:'کسورات ودیعه '+d.title+' · '+d.refundCut.notes,
      dimensions:{obligation:id,period:'return',property:d.propertyId,category:'rent',...(d.center?{costCenter:d.center}:{})},
      dependsOn:related.flatMap(x=>(x.data.bankConfirmedPayments||[]).map((p:any)=>'obligation_payment:'+p.movementId.slice(0,-':movement'.length)+':'+id))}}));
   }
  }else if(d.refundCut?.state==='review')tFail('گزارش در انتظار تصمیم مدیر مالی است.',409);
  else if(b.mode==='rent_cancel_receipt'){
   const entry=pending.find(x=>x.id===b.requestId);
   if(!entry||!entry.data.directRefund)tFail('واریز باز یافت نشد.',409);
   const {pendingBankPayment,...rest}=entry.data;
   put(entry,{...rest,state:'cancelled',cancelledReceipt:pendingBankPayment,cancellation:stamp});
  }else if(b.mode==='rent_deduction'){
   const amount=tMoney(b.amount);
   if(pending.length||moneyMicro(amount)!==free)tFail('فقط مانده کامل پس از تطبیق همه واریزها قابل ارسال است.',409);
   if(moneyMicro(d.deposit)!==moneyMicro(item!.amount))tFail('پرداخت اولیه ودیعه کامل نیست.',409);
   d.refundCut={amount,...stamp,state:'review'};
  }else{
   const a=account(b.accountId,'IRR'),amount=tMoney(b.amount),day=realDay(),reference=latinDigits(tText(b.reference,200));
   if(a.data.kind!=='bank'||day<a.data.openingDay||day<d.to||!bankCode(reference))tFail('حساب، تاریخ یا رهگیری واریز معتبر نیست.');
   if(moneyMicro(amount)>free)tFail('مبلغ از مانده آزاد ودیعه بیشتر است.',409);
   assertNewReference(reference);
   if(rowsOf(rows,'treasury_request').some(x=>x.data.pendingBankPayment&&bankCode(x.data.pendingBankPayment.reference)===bankCode(reference)))tFail('رهگیری تکراری است.',409);
   const data={title:item!.title,party:d.party,currency:'IRR',direction:'in',amount,category:'obligation',directRefund:true,
    obligation:{caseId:id,key:'return',kind:'rent_refund'},due:item!.due,createdBy:u.userId,state:'bank_pending',
    pendingBankPayment:{accountId:a.id,direction:'in',amount,day,reference,fileId:d.fileId,...stamp}};
   extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_request',?,1,?,?)").bind(b.id,JSON.stringify(data),now,now));
  }
 }else if(b.mode.startsWith('obligation_')){
  const masters=await obligationMasters(db,b);
  ({type,d}=await obligationChange({db,u,b,old,rows:[...rows,...masters],extra,now,roles,notes}));
 }else if(b.mode==='loan_save'){
  requireRole('treasury');if(old)insist('treasury_loan','draft');
  const terms=loanTerms(b);
  if(rowsOf(rows,'treasury_loan').some(row=>row.id!==id&&norm(row.data.number)===norm(terms.number)&&norm(row.data.party)===norm(terms.party)))
   tFail('این شماره تسهیلات برای همین بانک قبلاً ثبت شده است.',409);
  type='treasury_loan';d={...d,...terms,state:'draft',createdBy:d.createdBy||u.userId};
 }else if(b.mode==='loan_submit'){
  requireRole('treasury');insist('treasury_loan','draft');d.contractFile=evidence(b.fileId);d.state='review';d.submittedBy=u.userId;
 }else if(b.mode==='loan_reopen'){
  requireRole('manager');insist('treasury_loan','review');independent(d.createdBy,d.submittedBy);d.state='draft';
 }else if(b.mode==='loan_approve'){
  requireRole('manager');insist('treasury_loan','review');independent(d.createdBy,d.submittedBy);evidence(d.contractFile);
  d.state='active';d.approvedBy=u.userId;d.approvedAt=now;d.drawRequestId=id+':draw';
  loanRequest({id,kind:'draw'},d.drawRequestId,'دریافت تسهیلات — '+d.title,moneyText(moneyMicro(d.principal)-moneyMicro(d.withheldFee)),d.drawDue,'in','حساب بانکی شرکت');
 }else if(b.mode==='loan_request_payment'){
  requireRole('treasury');insist('treasury_loan','active');
  const balance=loanBalance(rows,old);
  if(moneyMicro(balance.drawn)<=BigInt(0))tFail('دریافت واقعی تسهیلات را ابتدا در خزانه ثبت کنید.',409);
  const item=balance.installments.find(item=>item.id===b.installmentId);
  if(!item||item.totalRemaining==='0'||item.requestId)tFail('قسط باز و بدون درخواست پرداخت انتخاب کنید.',409);
  loanRequest({id,kind:'installment',installmentId:item!.id},b.id+':installment','قسط '+item!.id+' — '+d.title,item!.totalRemaining,
   item!.due,'out',d.repaymentDestination);
 }else if(b.mode==='loan_correct_cost_date'){
  requireRole('manager');insist('treasury_loan','active');
  const item=d.installments.find((row:{id:string})=>row.id===b.installmentId),day=tDay(b.accrualDay);
  if(!item||day<d.signedDay||day>item.due)tFail('تاریخ اثر جدید باید بین قرارداد و سررسید قسط باشد.');
  const eventId=loanAccrualId(id,item.id);
  if(await db.prepare('SELECT id FROM economic_events WHERE id=?').bind(eventId).first())
   tFail('برای مخارج ثبت‌شده، اصلاح حسابداری مستند لازم است.',409);
  extra.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN NOT EXISTS(SELECT 1 FROM economic_events WHERE id=?) THEN guard ELSE 0 END WHERE id=?').bind(eventId,b.id));
  item.accrualDay=day;item.correctionFile=evidence(b.fileId);
 }else if(b.mode==='loan_close'){
  requireRole('manager');insist('treasury_loan','active');const balance=loanBalance(rows,old);
  if(balance.drawn!==d.principal||balance.outstanding!=='0'||balance.installments.some(item=>item.totalRemaining!=='0'))
   tFail('تا دریافت و تسویهٔ کامل، پروندهٔ تسهیلات باز می‌ماند.',409);
  const pending=await db.prepare(`SELECT e.id FROM economic_events e
   WHERE e.source_id=? AND e.kind IN ('loan_draw','loan_cost','loan_payment')
   AND NOT EXISTS(SELECT 1 FROM accounting_journals j WHERE j.event_id=e.id AND j.state='posted') LIMIT 1`).bind(id).first();
  if(pending)tFail('برای بستن پرونده، سندهای تسهیلات باید قطعی شده باشند.',409);
  d.state='closed';d.closedBy=u.userId;d.closedAt=now;
 }else if(b.mode==='account'){
  requireRole('treasury');if(old)tFail('حساب قابل بازنویسی نیست؛ حساب جدید با تأیید مستقل ثبت کنید.');type='treasury_account';const currency=tText(b.currency,3);if(!['IRR','USD','EUR','AED','CNY','GBP','TRY'].includes(currency)||!['bank','cash'].includes(b.kind))tFail('نوع حساب یا ارز نامعتبر است.');
  const number=tText(b.number,100);if(rowsOf(rows,type).some(a=>norm(a.data.number)===norm(number)))tFail('حساب قبلاً ثبت شده است.',409);d={title:tText(b.title,200),number,currency,kind:b.kind,opening:tMoney(b.opening,true),openingDay:realDay(),state:'review',createdBy:u.userId};
 }else if(b.mode==='destination_account'){
  requireRole('treasury');if(old)tFail('حساب مقصد قابل بازنویسی نیست.');
  type='sales_receiving_account';
  const number=latinDigits(tText(b.number,100)).replace(/\s/g,''),title=tText(b.title,200);
  const iban=normalizeIranIban(tText(b.iban,80));
  const ibanError=iranIbanError(iban,true);if(ibanError)tFail(ibanError);
  const cardNumber=b.cardNumber==null||b.cardNumber===''?'':latinDigits(tText(b.cardNumber,40)).replace(/[\s-]/g,'');
  if(cardNumber&&!/^\d{16}$/.test(cardNumber))tFail('شماره کارت باید ۱۶ رقم باشد.');
  if(rows.some(a=>(a.type===type||a.type==='treasury_account'&&a.data.kind==='bank'&&a.data.currency==='IRR')&&(a.data.iban===iban||norm(a.data.title)===norm(title)&&norm(a.data.number)===norm(number))))tFail('این حساب یا شبا قبلاً ثبت شده است.',409);
  d={title,number,iban,...(cardNumber?{cardNumber}:{}),currency:'IRR',kind:'bank',state:'review',createdBy:u.userId,...(test?{profileTestOwner:u.userId}:{})};
 }else if(b.mode==='approve_account'||b.mode==='approve_destination_account'){
  requireRole('manager');insist(b.mode==='approve_destination_account'?'sales_receiving_account':'treasury_account','review');
  if(test){
   if(d.history?.[0]?.testProfile!=='treasurer')tFail('ثبت حساب از پروفایل آزمایشی خزانه‌دار لازم است.',403);
  }else independent(d.createdBy);
  d.state='active';d.approvedBy=u.userId;
 }else if(b.mode==='request'){
  requireRole('write');if(old)tFail('درخواست جدید بسازید.');type='treasury_request';if(!['in','out'].includes(b.direction)||!['purchase','expense','advance','foreign','sales','other'].includes(b.category))tFail('جهت یا گروه نامعتبر است.');const currency=tText(b.currency,3);if(!['IRR','USD','EUR','AED','CNY','GBP','TRY'].includes(currency))tFail('ارز نامعتبر است.');
  const source=b.sourceKey?treasurySources(rows).find(s=>s.key===b.sourceKey):null;if(b.sourceKey&&!source)tFail('منبع خرید آزادشده یافت نشد.',409);const amount=tMoney(b.amount);if(source&&(b.direction!=='out'||b.category!=='purchase'||currency!=='IRR'||moneyMicro(amount)>moneyMicro(source.amount)))tFail('مبلغ، ارز یا گروه با منبع خرید منطبق نیست.');
  if(b.category==='purchase')tFail('تعهد خرید خودکار از پرونده تأمین وارد خزانه می‌شود؛ همان تعهد را باز کنید.',409);
  if(source&&rowsOf(rows,type).some(r=>r.data.source?.key===source.key&&['review','ceo_review','approved','partial'].includes(r.data.state)))tFail('درخواست باز همین قسط یا پیش‌پرداخت وجود دارد.',409);
  d={title:tText(b.title,200),party:source?.party||tText(b.party,200),destination:tText(b.destination,200),currency,direction:b.direction,category:b.category,amount,due:tDay(b.due),beneficiaryMemberId:b.beneficiaryMemberId||'',source:source||null,referenceDocument:tText(b.referenceDocument,500),state:'review',createdBy:u.userId};
  if(d.beneficiaryMemberId){const members=JSON.parse(roles.membersSnapshot);if(!members.some((m:any)=>m.id===d.beneficiaryMemberId&&m.status==='active'))tFail('کارمند ذی‌نفع فعال نیست.');}
 }else if(b.mode==='purchase_review'){
  requireRole('manager');insist('treasury_request','review','ceo_review','approved','partial','paid','rejected','cancelled');if(!d.source)tFail('تعهد خرید لازم است.');independent(d.createdBy);if(tReserved(id,rows)>BigInt(0))tFail('ابتدا چک باز را تعیین تکلیف کنید.');
  const source=purchaseObligations(rows).find(s=>s.key===d.source.key);if(!source)tFail('تعهد فعال یافت نشد.',409);if(source.blockers.length)tFail(source.blockers.join(' / '),409);
  d.destination=tText(b.destination||source.destination||d.destination,200);d.amount=moneyText(moneyMicro(source.amount)+tPaid(id,rows));d.due=source.needsDue?tDay(b.due||d.confirmedPurchaseDue):source.due;if(source.needsDue)d.confirmedPurchaseDue=d.due;d.purchaseBasis=source.basis;d.approvedBy=u.userId;d.ceoApproval=null;d.state=d.direction==='out'?'ceo_review':'approved';d.conditionReview=stamp;
 }else if(['approve','reject','cancel'].includes(b.mode)){
  if(b.mode==='approve'&&d.source)tFail('بررسی تعهد خرید را از همان فرم خزانه انجام دهید.',409);
  requireRole('manager');insist('treasury_request',...(b.mode==='cancel'?['review','ceo_review','approved','partial']:['review']));independent(d.createdBy);if(tReserved(id,rows)>BigInt(0))tFail('ابتدا چک باز را تعیین تکلیف کنید.');if(b.mode==='approve'&&d.obligation?.openingDeposit){
   if(b.openingConfirmed!==true)tFail('مانده سپرده ثبت‌شده در حسابداری و مدارک بانک را تأیید کنید.');
   d.obligation.openingConfirmedBy=u.userId;
  }
  d.state=b.mode==='approve'?(d.direction==='out'?'ceo_review':'approved'):b.mode==='reject'?'rejected':'cancelled';d.approvedBy=b.mode==='approve'?u.userId:d.approvedBy;
 }else if(b.mode==='ceo_approve'||b.mode==='ceo_reject'){
  requireRole('ceo');if(d.source){const gate=purchaseGate(old,rows,tToday());if(gate.blockers.some(x=>x!=='سررسید پرداخت نرسیده است'))tFail(gate.blockers.join(' / '),409);}insist('treasury_request','ceo_review','approved','partial');if(!treasuryNeedsCeo(d)||!d.approvedBy)tFail('پرداخت در انتظار مجوز مدیرعامل نیست.',409);independent(d.createdBy,d.approvedBy);if(d.beneficiaryMemberId===roles.memberId&&roles.memberId)tFail('مجوز پرداخت به خود مجاز نیست.',403);
  if(b.mode==='ceo_reject'){if(tReserved(id,rows)>BigInt(0))tFail('ابتدا چک باز را تعیین تکلیف کنید.');d.state=tPaid(id,rows)>BigInt(0)?'cancelled':'rejected';d.ceoDecision={...stamp,accepted:false};}
  else{d.ceoApproval={...stamp,basis:treasuryApprovalBasis(d)};d.state=tPaid(id,rows)>BigInt(0)?'partial':'approved';}
 }else if(b.mode==='execute'&&['rent','rent_refund'].includes(d.obligation?.kind)){
  requireRole('treasury');insist('treasury_request','approved','partial');paymentPermit(old);independent(d.approvedBy);
  const amount=tMoney(b.amount),day=realDay(),reference=tText(b.reference,200),a=account(b.accountId,'IRR');
  if(a.data.kind!=='bank'||day<a.data.openingDay)tFail('حساب بانکی ریالی و تاریخ پرداخت معتبر لازم است.');
  if(moneyMicro(amount)>moneyMicro(d.amount)-tPaid(id,rows)-tReserved(id,rows))tFail('مبلغ از مانده آزاد بیشتر است.');
  assertNewReference(reference);
  const lease=get(d.obligation.caseId,'treasury_rent'),item=obligationItems(lease,rows).find(item=>item.key===d.obligation.key);
  if(!item||item.kind!==d.obligation.kind||item.minimumDay&&day<item.minimumDay||moneyMicro(amount)>moneyMicro(obligationProgress(rows,item).remaining))tFail('مانده یا وضعیت اجاره تغییر کرده است.',409);
  if(item?.accrualDay&&day<item.accrualDay&&await db.prepare('SELECT id FROM economic_events WHERE id=?').bind(obligationAccrualId(item)).first())
   tFail('هزینهٔ این دوره شناسایی شده است. پرداخت با تاریخ قدیمی را با مدیر مالی بررسی کنید.',409);
  d.pendingBankPayment={accountId:a.id,direction:d.direction,amount,day,reference,fileId:evidence(b.fileId),...stamp};d.state='bank_pending';
  put(lease,lease.data);
 }else if(b.mode==='rent_confirm_bank'){
  requireRole('treasury');insist('treasury_request','bank_pending');
  const p=d.pendingBankPayment;
  const charge=d.directCharge&&d.obligation?.kind==='bill'&&d.direction==='out'&&get(d.obligation.caseId,'treasury_bill').data.utilityKind==='buildingCharge';
  if(!p||(!charge&&!['rent','rent_refund'].includes(d.obligation?.kind))||d.direction!==(p.direction||'out'))tFail('پرداخت در انتظار بانک پیدا نشد.',409);
  extra.push(...await salesLock(db,b.id));
  const {treasury,sales,count,used}=await rentBankMatches(db,rows,p);
  if(count!==1||used)tFail(used?'ردیف بانکی قبلاً مصرف شده است.':count?'چند ردیف بانکی منطبق است. صورتحساب را بررسی کنید.':'ردیف بانکی منطبق هنوز وارد نشده است.',409);
  const salesRow=sales[0],primary=treasury[0],row=salesRow?.data||primary.row;
  if(moneyMicro(p.amount)>moneyMicro(d.amount)-tPaid(id,rows))tFail('مبلغ از ماندهٔ درخواست بیشتر است.',409);
  const m=movement(old,p.amount,p.accountId,'payment',p.fileId,undefined,row);
  await settleObligation({db,rows,request:old,movement:m,op:b.id,actor:u.userId,now,extra});
  const bankEvidence={statementId:salesRow?.data.statementId||primary.statement.id,rowId:salesRow?.id||row.id,bankId:row.bankId,
   movementId:b.id+':movement',confirmedAt:now};
  if(salesRow)put(salesRow,{...salesRow.data,...(d.direction==='in'?{status:'ignored'}:{}),rentMatch:{requestId:id,...bankEvidence}});
  for(const {statement,row:bankRow} of treasury)put(statement,{...statement.data,rows:statement.data.rows.map((line:any)=>line.id===bankRow.id
   ?{...line,match:{movementId:bankEvidence.movementId,actor:'system:bank',at:now,notes:charge?'تطبیق پرداخت شارژ ساختمان':'تطبیق پرداخت اجاره',automatic:true,rent:true}}:line)});
  d.bankConfirmedPayments=[...(d.bankConfirmedPayments||[]),{...p,...bankEvidence}];delete d.pendingBankPayment;
  d.state=tPaid(id,rows)+moneyMicro(p.amount)===moneyMicro(d.amount)?'paid':'partial';
 }else if(b.mode==='execute'){
  requireRole('treasury');insist('treasury_request','approved','partial');paymentPermit(old);independent(d.approvedBy);if(d.beneficiaryMemberId===roles.memberId&&roles.memberId)tFail('پرداخت به خود نیازمند خزانه‌دار دیگری است.',403);const amount=tMoney(b.amount),remaining=moneyMicro(d.amount)-tPaid(id,rows)-tReserved(id,rows);if(moneyMicro(amount)>remaining)tFail('مبلغ از مانده آزاد بیشتر است.');let facilityMovement:(LoanLink&Partial<LoanAllocation>)|undefined;
  const facility=d.loan?get(d.loan.id,'treasury_loan'):null;
  if(facility){
   const balance=loanBalance(rows,facility),day=realDay();
   if(facility.data.state!=='active'||day<facility.data.signedDay)tFail('پروندهٔ تأییدشده و تاریخ معتبر دریافت یا پرداخت لازم است.');
   if(d.loan.kind==='draw'){
    const fee=moneyMicro(facility.data.withheldFee);
    if(fee>BigInt(0)&&moneyMicro(amount)!==remaining)tFail('دریافت همراه با کسر کارمزد را با خالص کامل رسید بانک ثبت کنید.');
    facilityMovement={...d.loan,principal:moneyText(moneyMicro(amount)+fee),fee:moneyText(fee)};
   }else{
    const item=balance.installments.find(row=>row.id===d.loan.installmentId);
    if(!item)tFail('قسط مرتبط یافت نشد.',409);
    const split=loanPaymentAllocation(b,item!.remaining,amount,balance.outstanding);
    if(split.interest!=='0'||split.fee!=='0'){
     const postedCost=await db.prepare("SELECT id FROM accounting_journals WHERE event_id=? AND state='posted' AND day<=?")
      .bind(loanAccrualId(facility.id,item!.id),day).first();
     if(!postedCost)tFail('ابتدا سند شناسایی سود و کارمزد این قسط باید قطعی شود.',409);
    }
    facilityMovement={...d.loan,...split};
   }
  }
  const m=movement(old,amount,b.accountId,'payment',undefined,facilityMovement);
  if(facility&&facilityMovement){
   const {principal,interest,fee}=facilityMovement;
   extra.push(...economicStatements(db,{kind:facilityMovement.kind==='draw'?'loan_draw':'loan_payment',sourceId:facility.id,
    sourceVersion:facility.revision,operationId:b.id,day:m.day,actor:u.userId,payload:{currency:'IRR',amount,principal,interest:interest||'0',fee:fee||'0',
     bankId:m.accountId,documentId:m.fileId,description:d.title,dimensions:{facility:facility.id,bank:facility.data.party,...(facilityMovement.installmentId?{installment:facilityMovement.installmentId}:{})}}}));
  }
  if(d.obligation)await settleObligation({db,rows,request:old,movement:m,op:b.id,actor:u.userId,now,extra});
  consumeSource(old,amount,m);d.state=tPaid(id,rows)+moneyMicro(amount)===moneyMicro(d.amount)?'paid':'partial';
 }else if(b.mode==='statement'){
  requireRole('treasury');if(old)tFail('صورتحساب قابل بازنویسی نیست.');type='treasury_statement';const a=account(b.accountId),from=tDay(b.from),to=tDay(b.to);if(to<from||to>tToday()||from<a.data.openingDay)tFail('بازه صورتحساب معتبر نیست.');if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>1000)tFail('۱ تا ۱۰۰۰ ردیف لازم است.');
  const existing=rowsOf(rows,type).filter(s=>s.data.accountId===a.id).flatMap(s=>s.data.rows),ids=new Set<string>();const entries=b.rows.map((x:any,n:number)=>{const bankId=tText(x.bankId,200),day=tDay(x.day);if(day<from||day>to||ids.has(bankId)||existing.some((e:any)=>e.bankId===bankId))tFail('ردیف تکراری یا تاریخ خارج از بازه است.',409);ids.add(bankId);if(!['in','out'].includes(x.direction))tFail('جهت ردیف بانکی لازم است.');return {id:b.id+':'+n,bankId,day,direction:x.direction,amount:tMoney(x.amount),reference:typeof x.reference==='string'?x.reference.trim().slice(0,200):'',description:typeof x.description==='string'?x.description.slice(0,1000):'',match:null};});
  const opening=tMoney(b.opening,true),closing=tMoney(b.closing,true),expected=entries.reduce((n:bigint,e:any)=>n+(e.direction==='in'?BigInt(1):BigInt(-1))*moneyMicro(e.amount),moneyMicro(opening));if(expected!==moneyMicro(closing))tFail('جمع گردش با مانده ابتدا و انتهای صورتحساب برابر نیست.');d={accountId:a.id,currency:a.data.currency,from,to,opening,closing,filename:tText(b.filename,180),referenceDocument:tText(b.referenceDocument,500),rows:entries,actor:u.userId,state:'imported'};
 }else if(b.mode==='charge_payment'||b.mode==='charge_cancel'){
  requireRole('treasury');insist('treasury_bill','active');
  if(d.utilityKind!=='buildingCharge'||!d.fileId)tFail('شارژ تأییدشده با مدرک لازم است.',409);
  const item=obligationItems(old,rows).find(x=>x.kind==='bill')!;
  const progress=obligationProgress(rows,item);
  if(b.mode==='charge_cancel'){
   const entry=get(b.requestId,'treasury_request');
   if(!entry.data.directCharge||entry.id!==progress.requestId||entry.data.state!=='bank_pending'||!entry.data.pendingBankPayment)
    tFail('فقط پرداخت در انتظار همین شارژ قابل لغو است.',409);
   const {pendingBankPayment,...rest}=entry.data;
   put(entry,{...rest,state:'cancelled',cancelledPayment:pendingBankPayment,cancellation:stamp});
  }else{
   const a=account(b.accountId,'IRR'),amount=tMoney(b.amount),day=realDay(),reference=latinDigits(tText(b.reference,200));
   if(a.data.kind!=='bank'||day<a.data.openingDay||day<d.from||!bankCode(reference))tFail('حساب بانکی، تاریخ پرداخت یا شماره پیگیری معتبر نیست.');
   if(progress.requestId||moneyMicro(amount)>moneyMicro(progress.remaining))tFail('پرداخت باز وجود دارد یا مبلغ از مانده شارژ بیشتر است.',409);
   if(item.accrualDay&&day<item.accrualDay&&await db.prepare('SELECT id FROM economic_events WHERE id=?').bind(obligationAccrualId(item)).first())
    tFail('هزینه دوره شناسایی شده است. تاریخ قدیمی پرداخت را با مدیر مالی بررسی کنید.',409);
   assertNewReference(reference);
   if(rows.some(r=>bankCode(reference)===bankCode(r.type==='treasury_request'?r.data.pendingBankPayment?.reference||'':r.type==='treasury_movement'?r.data.reference||'':'')))
    tFail('شماره پیگیری قبلاً ثبت شده است.',409);
   const data={title:item.title,party:d.party||d.title,destination:d.destination,category:'obligation',directCharge:true,
    currency:'IRR',direction:'out',amount,due:item.due,createdBy:u.userId,state:'bank_pending',referenceDocument:d.reference,
    obligation:{caseId:id,key:item.key,kind:'bill'},pendingBankPayment:{accountId:a.id,direction:'out',day,amount,reference,fileId:d.fileId,...stamp}};
   extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_request',?,1,?,?)").bind(b.id,JSON.stringify(data),now,now));
  }
 }else if(b.mode==='bill_record_payment'){
  requireRole('treasury');insist('treasury_statement','imported');
  const bill=get(b.caseId,'treasury_bill'),item=obligationItems(bill,rows).find(item=>item.kind==='bill');
  if(bill.data.utilityKind==='buildingCharge')tFail('پرداخت شارژ باید با شماره پیگیری به تأیید بانک برسد.',409);
  if(!item)tFail('برای ثبت پرداخت، قبض تأییدشده لازم است.',409);
  const progress=obligationProgress(rows,item!),row=d.rows.find((row:any)=>row.id===b.rowId);
  if(!row||row.match||d.currency!=='IRR'||row.direction!=='out'||!row.reference||
   rowsOf(rows,'treasury_request').some(r=>r.data.bankConfirmedPayments?.some((p:any)=>p.accountId===d.accountId&&p.bankId===row.bankId)))
   tFail('ردیف برداشت ریالی تطبیق‌نیافته با مرجع بانکی انتخاب کنید.',409);
  if(progress.requestId||progress.remaining==='0'||moneyMicro(row.amount)>moneyMicro(progress.remaining))
   tFail('قبض درخواست باز دارد یا مبلغ برداشت از ماندهٔ قبض بیشتر است.',409);
  const requestId=b.id+':recorded',request={id:requestId,data:{title:item!.title,party:bill.data.party,destination:bill.data.destination,
   currency:'IRR',direction:'out',category:'obligation',amount:row.amount,due:item!.due,state:'paid',source:null,
   obligation:{caseId:bill.id,key:item!.key,kind:'bill'},referenceDocument:bill.data.reference,createdBy:u.userId,
   bankEvidence:{statementId:id,rowId:row.id},recordedPayment:true}};
  const m=movement(request,row.amount,d.accountId,'payment',bill.data.fileId,undefined,row);
  await settleObligation({db,rows,request,movement:m,op:b.id,actor:u.userId,now,extra});
  extra.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'treasury_request',?,1,?,?)").bind(requestId,JSON.stringify(request.data),now,now));
  row.match={movementId:b.id+':movement',...stamp,automatic:true};
 }else if(b.mode==='match'||b.mode==='unmatch'){
  requireRole('accountant');insist('treasury_statement','imported');const row=d.rows.find((r:any)=>r.id===b.rowId);if(!row)tFail('ردیف بانکی یافت نشد.');independent(d.actor);
  if(b.mode==='unmatch'){if(!row.match)tFail('تطبیقی ثبت نشده است.');if(row.match.rent)tFail('اصلاح ردیفی که سند اجاره دارد باید از مسیر اصلاح سند انجام شود.',409);row.previousMatches=[...(row.previousMatches||[]),row.match];row.match=null;}
  else{if(row.match||rowsOf(rows,'treasury_request').some(r=>r.data.bankConfirmedPayments?.some((p:any)=>p.accountId===d.accountId&&p.bankId===row.bankId)))tFail('ردیف قبلاً تطبیق شده است.');const m=get(b.movementId,'treasury_movement');independent(m.data.actor);if(m.data.accountId!==d.accountId||m.data.currency!==d.currency||m.data.direction!==row.direction||m.data.amount!==row.amount)tFail('حساب، ارز، جهت یا مبلغ منطبق نیست.');if(rowsOf(rows,'treasury_statement').some(s=>s.data.rows.some((r:any)=>r.match?.movementId===m.id)))tFail('گردش قبلاً تطبیق شده است.',409);row.match={movementId:m.id,...stamp};}
 }else if(b.mode==='check'){
  requireRole('treasury');if(old)tFail('چک جدید ثبت کنید.');type='treasury_check';const number=tText(b.number,100);if(rowsOf(rows,type).some(c=>c.data.number===number&&c.data.bank===b.bank))tFail('چک قبلاً ثبت شده است.',409);if(!['in','out'].includes(b.direction))tFail('جهت چک معتبر نیست.');const a=account(b.accountId);let request:any=null;if(b.direction==='out'){request=get(b.requestId,'treasury_request');if(request.data.loan)tFail('پرداخت قسط تسهیلات را در اجرای همان درخواست با تفکیک اصل و سود ثبت کنید.');if(request.data.obligation)tFail('گردش تعهد را از اجرای درخواست مرتبط ثبت کنید.');paymentPermit(request);if(!['approved','partial'].includes(request.data.state)||request.data.direction!=='out'||request.data.currency!==a.data.currency)tFail('درخواست پرداخت مصوب و ارز منطبق لازم است.');}
  d={number,bank:tText(b.bank,200),accountId:a.id,currency:a.data.currency,direction:b.direction,amount:tMoney(b.amount),party:request?.data.party||tText(b.party,200),requestId:request?.id||'',due:tDay(b.due),location:tText(b.location,200),state:'review',createdBy:u.userId};
 }else if(b.mode==='check_issue'){
  requireRole('manager');insist('treasury_check','review');independent(d.createdBy);if(d.requestId){const r=get(d.requestId,'treasury_request');if(!treasuryPaymentAuthorized(r.data))tFail('مجوز نهایی مدیرعامل برای چک پرداختی لازم است.',403);if(!['approved','partial'].includes(r.data.state)||moneyMicro(d.amount)>moneyMicro(r.data.amount)-tPaid(r.id,rows)-tReserved(r.id,rows))tFail('مانده آزاد درخواست کافی نیست.');}d.fileId=evidence(b.fileId);d.state='issued';d.approvedBy=u.userId;
 }else if(b.mode==='check_cancel'){requireRole('manager');insist('treasury_check','review','issued');independent(d.createdBy);d.fileId=evidence(b.fileId);d.state='cancelled';
 }else if(b.mode==='check_settle'){
  requireRole('treasury');insist('treasury_check','issued');independent(d.approvedBy);const r=d.requestId?get(d.requestId,'treasury_request'):{id, data:{...d}};if(d.direction==='out'&&!d.requestId)tFail('درخواست مصوب پرداخت برای چک لازم است.',403);paymentPermit(r);if(d.requestId){independent(r.data.approvedBy);if(!['approved','partial'].includes(r.data.state)||tPaid(r.id,rows)+tReserved(r.id,rows)>moneyMicro(r.data.amount))tFail('درخواست پرداخت فعال یا مانده آن کافی نیست.');}if(r.data.beneficiaryMemberId===roles.memberId&&roles.memberId)tFail('پرداخت به خود مجاز نیست.',403);const m=movement(r,d.amount,d.accountId,'check',evidence(b.fileId));consumeSource(r,d.amount,m);if(d.requestId)put(r,{...r.data,state:tPaid(r.id,rows)+moneyMicro(d.amount)===moneyMicro(r.data.amount)?'paid':'partial'});d.state='settled';d.settledBy=u.userId;
 }else if(b.mode==='expense'){
  requireRole('write');if(old)tFail('هزینه جدید ثبت کنید.');type='treasury_expense';const r=get(b.requestId,'treasury_request');if(r.data.category!=='advance'||r.data.direction!=='out'||tPaid(r.id,rows)===BigInt(0))tFail('تنخواه پرداخت‌شده لازم است.');const reference=tText(b.reference,200);if(rowsOf(rows,type).some(e=>norm(e.data.reference)===norm(reference)))tFail('رسید هزینه تکراری است.',409);d={requestId:r.id,currency:r.data.currency,amount:tMoney(b.amount),reference,day:realDay(),title:tText(b.title,200),referenceDocument:tText(b.referenceDocument,500),createdBy:u.userId,state:'review'};
 }else if(b.mode==='expense_review'){
  requireRole('manager');insist('treasury_expense','review');independent(d.createdBy);const r=get(d.requestId,'treasury_request'),used=rowsOf(rows,'treasury_expense').filter(e=>e.data.requestId===r.id&&e.data.state==='approved').reduce((n,e)=>n+moneyMicro(e.data.amount),BigInt(0)),returned=rowsOf(rows,'treasury_movement').filter(m=>m.data.requestId===r.id&&m.data.kind==='advance_return').reduce((n,m)=>n+moneyMicro(m.data.amount),BigInt(0));if(b.accepted!==true&&b.accepted!==false)tFail('نتیجه بررسی لازم است.');if(b.accepted&&used+returned+moneyMicro(d.amount)>tPaid(r.id,rows))tFail('هزینه بیشتر از مانده تنخواه است.');if(b.accepted)d.fileId=evidence(b.fileId);d.state=b.accepted?'approved':'rejected';d.reviewedBy=u.userId;
 }else if(b.mode==='advance_return'){
  requireRole('treasury');insist('treasury_request','paid','partial','cancelled');if(d.category!=='advance'||d.direction!=='out')tFail('درخواست تنخواه لازم است.');const used=rowsOf(rows,'treasury_expense').filter(e=>e.data.requestId===id&&['approved','review'].includes(e.data.state)).reduce((n,e)=>n+moneyMicro(e.data.amount),BigInt(0)),returned=rowsOf(rows,'treasury_movement').filter(m=>m.data.requestId===id&&m.data.kind==='advance_return').reduce((n,m)=>n+moneyMicro(m.data.amount),BigInt(0)),amount=tMoney(b.amount);if(used+returned+moneyMicro(amount)>tPaid(id,rows))tFail('برگشت بیشتر از مانده آزاد تنخواه است.');movement(old,amount,b.accountId,'advance_return');
 }
 // Unique bank evidence for a purchase is a deterministic system match, not an actor's approval.
 const requests=rows.filter(r=>r.type==='treasury_request'&&r.data.source),pids=new Set(requests.map(r=>r.id));
 const bankStatements=b.mode==='statement'?[...rows.filter(r=>r.type==='treasury_statement'),{id,data:d}]:rows.filter(r=>r.type==='treasury_statement');
 const movements=[...rows.filter(r=>r.type==='treasury_movement'),...posted].filter(m=>pids.has(m.data.requestId));
 const used=new Set(bankStatements.flatMap(s=>s.data.rows.filter((x:any)=>x.match).map((x:any)=>x.match.movementId)));
 const compatible=(s:any,x:any,m:any)=>!!x.reference&&s.data.accountId===m.data.accountId&&s.data.currency===m.data.currency&&x.direction===m.data.direction&&x.amount===m.data.amount&&x.day===m.data.day&&norm(x.reference)===norm(m.data.reference);
 if(b.mode==='statement'||posted.length)for(const s of bankStatements){let changed=false;const sd=structuredClone(s.data);
  for(const x of sd.rows.filter((x:any)=>!x.match)){
   const candidates=movements.filter(m=>!used.has(m.id)&&compatible(s,x,m));if(candidates.length!==1)continue;const m=candidates[0];
   if(bankStatements.flatMap(a=>a.data.rows.filter((z:any)=>!z.match&&compatible(a,z,m))).length!==1)continue;
   x.match={movementId:m.id,actor:'system:bank',at:now,notes:'تطبیق یکتای حساب، ارز، جهت، مبلغ، تاریخ و مرجع بانکی',automatic:true};used.add(m.id);changed=true;
  }
  if(changed){if(s.id===id&&b.mode==='statement')d=sd;else put(s,sd);}
 }
 d.history=[...(d.history||[]),{mode:b.mode,...stamp,fileId:b.fileId||''}];if(d.history.length>2000)tFail('سقف تاریخچه پرونده رسیده است.');
 const snapshot=rows.reduce((n,r)=>n+r.revision,0),scope=treasuryScope();
 const memberGuard="(SELECT json_group_array(json_object('id',id,'subject',subject,'status',status,'permissions',permissions)) FROM (SELECT id,subject,status,permissions FROM app_members ORDER BY id))=?";
 const guard='(SELECT COUNT(*) FROM flow_entities WHERE '+scope.where+')=? AND (SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE '+scope.where+')=?'+(test?'':' AND '+memberGuard);
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,CASE WHEN '+guard+' THEN 1 ELSE 0 END)').bind(b.id,'treasury_'+b.mode,payload,u.userId,now,...scope.args,rows.length,...scope.args,snapshot,...(test?[]:[roles.membersSnapshot])),...extra,old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(d),now,id):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(d),now,now),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,id,'treasury_'+b.mode,JSON.stringify(d),now)]);
 return {saved:true,id};
}
