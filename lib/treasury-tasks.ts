import {pollHistory,pendingBill} from './finnotech';
import {syncPurchaseTreasury,purchaseGate} from './purchase-treasury';
import {storedAccessPermissions} from './permissions';
import {financialWorkflowRole, type FinancialWorkflowRole} from './financial-workflow-roles';
import {storage} from './storage';
import {treasuryRows,tToday,treasuryNeedsCeo,treasuryPaymentAuthorized} from './treasury';
import {trainingContext} from './training-context';
import {bankGapTarget,treasuryDestinationTarget} from './role-profiles';
import {bankEntities} from './sales-bank';
import {bankCoverage,missingBankDays,type BankStatementSource} from './sales-bank-coverage';
import {addDay,dayAt} from './duties';
import {formatDate} from './persian-date';
import {salesLock} from './sales';
import {loanBalance} from './treasury-loan-contract';
import {nextBuildingCharge,obligationItems,obligationProgress} from './treasury-obligations-contract';
import {obligationStatuses} from './treasury-obligations';
export async function syncTreasuryTasks(date=new Date()){
 if(trainingContext.getStore())return {generated:0,missingOwners:[]};
 await syncPurchaseTreasury();
 const db=storage(),rows=await treasuryRows(),today=tToday(),now=date.toISOString(),members=(await db.prepare('SELECT id,subject,status,permissions FROM app_members ORDER BY id').all()).results as any[];
 const owners=(role:FinancialWorkflowRole)=>members.filter(m=>m.status==='active'&&financialWorkflowRole(storedAccessPermissions(m.permissions),m.id,rows,role)).map(m=>m.id);
 const roles={treasury:owners('treasury'),manager:owners('manager'),accountant:owners('accountant'),ceo:owners('ceo')},desired=new Set<string>(),missingOwners=new Set<string>(),existing=(await db.prepare("SELECT * FROM duty_runs WHERE id LIKE 'treasury:%'").all()).results as any[],statements:any[]=[];let generated=0;
 const job=(r:any,key:string,role:keyof typeof roles,title:string,due:string,bankDay?:string,bankSource:BankStatementSource='bank',reminderDay=due,rentAmount?:string)=>{if(!roles[role].length)missingOwners.add(role);for(const assignee of roles[role]){const id='treasury:'+r.id+':'+key+':'+assignee,old=existing.find(t=>t.id===id),data={treasuryWorkflow:true,recordId:r.id,workflowRole:role,sourceSection:bankDay?'sales-bank':'treasury',sourceId:bankDay?bankGapTarget+r.id+':'+bankDay+':'+bankSource:r.type==='sales_receiving_account'?treasuryDestinationTarget+r.id:r.id,title:title+' — '+(r.data.title||r.data.number||r.data.filename),instructions:bankDay?'فایل '+(bankSource==='pos'?'پوز':'گردش حساب')+' برای همین حساب و روز را ثبت کنید. اگر تراکنشی انجام نشده، گزارش بدون تراکنش همان روز را ثبت کنید.':rentAmount?[r.data.party,r.data.destinationHolder,r.data.destination,Number(rentAmount).toLocaleString('fa-IR')+' ریال'].filter(Boolean).join(' · '):'مرحله واقعی را در خزانه‌داری انجام دهید؛ پاسخ وظیفه جای تأیید یا اجرا نیست.',evidence:'مدرک واقعی و نتیجه بررسی مستقل',history:old?JSON.parse(old.data).history||[]:[],answer:old?JSON.parse(old.data).answer||'':''},deadline=(old&&key==='review'?old.due:due+'T09:00:00+03:30');desired.add(id);
  if(!old){statements.push(db.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,supervisor,due,state,data,revision,created,updated) VALUES(?,?,?,?,?,?,'open',?,1,?,?)").bind(id,id,today,assignee,roles.manager[0]||'@admin',deadline,JSON.stringify(data),now,now));generated++;}
  else if(!['open','blocked'].includes(old.state)||old.due!==deadline||old.supervisor!==(roles.manager[0]||'@admin')||rentAmount&&old.data!==JSON.stringify(data))statements.push(db.prepare("UPDATE duty_runs SET state='open',due=?,data=?,supervisor=?,revision=revision+1,updated=? WHERE id=?").bind(deadline,JSON.stringify(data),roles.manager[0]||'@admin',now,id));
  if(reminderDay<=today){for(const recipient of new Set([assignee,...(due<today&&!bankDay?roles.manager:[])]))statements.push(db.prepare('INSERT OR IGNORE INTO duty_notices(id,task_id,recipient,phase,message,created) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),id,recipient,'treasury:'+today,(due<today?'معوق: ':due===today?'موعد اقدام: ':'یادآوری سررسید: ')+data.title,now));}
 }};
 const polls=await pollHistory(rows);
 for(const r of rows.filter(r=>r.type==='treasury_subscription')){
  const charge=nextBuildingCharge(r,rows);
  if(charge){
   const start=addDay(charge.due,-charge.notice);
   if(start<=today)job(r,'building-'+charge.from,'treasury','ثبت شارژ دوره '+formatDate(charge.from)+
     (charge.amount?' · '+Number(charge.amount).toLocaleString('fa-IR')+' ریال':''),charge.due,undefined,'bank',start);
  }
  const history=polls[r.id],last=history?.[0],pending=pendingBill(r,history,rows);
  if(last?.error&&last.environment==='production')job(r,'poll-error','treasury','بررسی خطای استعلام قبض',today);
  if(pending)job(r,'bill-'+pending.statementId+'-'+pending.paymentId+'-'+pending.amount,'treasury','بررسی قبض '+Number(pending.amount).toLocaleString('fa-IR')+' ریال',today);
 }
 const confirmedRent=rows.filter(r=>r.type==='treasury_request'&&r.data.bankConfirmedPayments?.length);
 const unpostedRent=(confirmedRent.length||rows.some(r=>r.type==='treasury_rent'&&r.data.refundCut))?(await obligationStatuses(db)).filter(status=>status.kind==='obligation_payment'&&
  (!status.journalId||status.eventState!=='posted')):[];
 for(const r of rows){if(r.type==='treasury_account'&&r.data.state==='review')job(r,'review','manager','تأیید حساب و مانده اولیه',today);
  if(r.type==='sales_receiving_account'&&r.data.state==='review')job(r,'review','manager','تأیید حساب مقصد فروش',today);
  if(['treasury_bill','treasury_rent'].includes(r.type)){
   if(r.data.utilityKind==='buildingCharge'&&r.data.state==='draft')
    job(r,'charge-draft','treasury','تکمیل و ارسال شارژ برای تأیید',r.data.due);
   if(r.data.state==='review')job(r,'review','manager','بررسی مدارک و تأیید تعهد',today);
   if(r.data.state==='active'){
    for(const item of obligationItems(r,rows)){
     const start=addDay(item.due,-r.data.notice),progress=obligationProgress(rows,item);
     if(r.data.utilityKind==='buildingCharge'&&progress.requestState==='bank_pending'){
      const pay=rows.find(x=>x.id===progress.requestId&&x.data.directCharge)?.data.pendingBankPayment;
      if(pay){
       job(r,'charge-bank-'+progress.requestId,'treasury','منتظر تأیید بانک · پیگیری '+pay.reference,item.due,undefined,'bank',pay.day,pay.amount);
       continue;
      }
     }
     if(item.kind==='rent_refund'){
      const cut=r.data.refundCut;
      if(cut?.state==='review')job(r,'refund-review','manager','گزارش کسورات ودیعه · '+Number(cut.amount).toLocaleString('fa-IR')+' ریال',today);
      else if(progress.remaining==='0'&&unpostedRent.some(e=>e.caseId===r.id&&e.itemKey==='return'))
       job(r,'return','treasury','در انتظار صدور سند تسویه ودیعه',item.due);
      else if(progress.remaining!=='0'&&start<=today)
       job(r,'return','treasury',cut?.state==='returned'?'اصلاح کسورات ودیعه':progress.requestState==='bank_pending'?'ودیعه · انتظار تطبیق بانک یا ثبت واریز بعدی':'تسویه ودیعه',item.due,undefined,'bank',start,progress.remaining);
      continue;
     }
     if(start<=today&&progress.remaining!=='0'&&!progress.requestId)job(r,item.key,'treasury',item.title,item.due,undefined,'bank',start,item.kind==='rent'?progress.remaining:undefined);
    }
    const renewal=addDay(r.data.to,-r.data.notice);
    if(r.type==='treasury_rent'&&today>=renewal&&today<=r.data.to)job(r,'renewal','treasury','پیگیری تمدید یا پایان قرارداد اجاره',r.data.to,undefined,'bank',renewal);
   }
  }
  if(r.type==='treasury_loan'&&r.data.state==='review')job(r,'review','manager','بررسی قرارداد و جدول اقساط تسهیلات',today);
  if(r.type==='treasury_loan'&&r.data.state==='active'){
   const balance=loanBalance(rows,r);
   for(const installment of balance.installments.filter(item=>item.totalRemaining!=='0'&&!item.requestId&&item.due<=addDay(today,7))){
    if(balance.drawn!=='0')job(r,'installment-'+installment.id,'treasury','پیگیری قسط '+installment.id+' تسهیلات',installment.due);
   }
  }
  if(r.type==='treasury_request'){if(r.data.state==='review')job(r,'review','manager','بررسی درخواست و حساب مقصد',today);if(treasuryNeedsCeo(r.data))job(r,'ceo','ceo','مجوز نهایی پرداخت به خزانه‌دار',r.data.due);if(['approved','partial'].includes(r.data.state)&&treasuryPaymentAuthorized(r.data)&&!purchaseGate(r,rows,today).blockers.length)job(r,'execute','treasury','پیگیری اجرای دریافت / پرداخت',r.data.due);}
  if(r.type==='treasury_request'&&!r.data.directRefund&&!r.data.directCharge&&r.data.pendingBankPayment)job(r,'execute','treasury','منتظر تأیید بانک',r.data.due,undefined,'bank',r.data.pendingBankPayment.day,r.data.pendingBankPayment.amount);
  if(r.type==='treasury_request'&&!r.data.directRefund&&r.data.state==='paid'&&r.data.bankConfirmedPayments?.length&&unpostedRent.some(status=>status.caseId===r.data.obligation.caseId&&status.itemKey===r.data.obligation.key))
   job(r,'execute','treasury','تأیید بانک انجام شد · در انتظار صدور سند',r.data.due,undefined,'bank',today,r.data.amount);
  if(r.type==='treasury_check'){if(r.data.state==='review')job(r,'review','manager','بررسی چک',today);if(r.data.state==='issued'&&(r.data.direction==='in'||rows.some(q=>q.id===r.data.requestId&&treasuryPaymentAuthorized(q.data))))job(r,'settle','treasury','پیگیری سررسید و نتیجه واقعی چک',r.data.due);}
  if(r.type==='treasury_expense'&&r.data.state==='review')job(r,'review','manager','بررسی مدرک هزینه تنخواه',today);
  if(r.type==='treasury_statement'&&r.data.rows.some((b:any)=>!b.match))job(r,'reconcile','accountant','تطبیق مستقل صورتحساب',r.data.to);
 }
 const op=crypto.randomUUID(),bankGuard=await salesLock(db,op),coverage=bankCoverage(await bankEntities(),dayAt(date));
 const accounts=new Map(rows.map(row=>[row.id,row]));
 for(const gap of missingBankDays(coverage)){
  const account=accounts.get(gap.accountId);
  if(account)job(account,'bank-gap:'+gap.source+':'+gap.day,'treasury','اکسل '+(gap.source==='pos'?'پوز':'گردش حساب')+' دریافت‌نشدهٔ '+formatDate(gap.day),addDay(gap.day,1),gap.day,gap.source);
 }
 for(const old of existing.filter(t=>!desired.has(t.id)&&!['completed','cancelled'].includes(t.state))){const d=JSON.parse(old.data),authorized=(roles[d.workflowRole as keyof typeof roles]||[]).includes(old.assignee);statements.push(db.prepare('UPDATE duty_runs SET state=?,revision=revision+1,updated=? WHERE id=?').bind(authorized?'completed':'cancelled',now,old.id));if(d.sourceId?.startsWith(bankGapTarget))statements.push(db.prepare('UPDATE duty_notices SET read_at=? WHERE task_id=? AND read_at IS NULL').bind(now,old.id));}
 if(statements.length){const guards=rows.filter(r=>r.type==='position'||r.type.startsWith('treasury_')||r.type==='sales_receiving_account').map(r=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) THEN 1 ELSE 0 END WHERE id=?').bind(r.id,r.revision,op));const taskGuards=existing.map(t=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM duty_runs WHERE id=? AND revision=?) THEN 1 ELSE 0 END WHERE id=?').bind(t.id,t.revision,op));await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'treasury_tasks','{}','scheduler',?,CASE WHEN (SELECT json_group_array(json_object('id',id,'subject',subject,'status',status,'permissions',permissions)) FROM (SELECT id,subject,status,permissions FROM app_members ORDER BY id))=? THEN 1 ELSE 0 END)").bind(op,now,JSON.stringify(members)),...(coverage.some(account=>account.from)?bankGuard:[]),...guards,...taskGuards,...statements]);}
 return {generated,missingOwners:[...missingOwners]};
}
