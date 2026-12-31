import {cutoverAction,cutoverAvailability,cutoverOrderId,cutoverStart,deliveryProgress} from './sales-cutover-progress';
import {storedAccessPermissions} from './permissions';
import {isPartner,partnerFollowup} from './sales-calls';
import {storage} from './storage';
import {dayAt,addDay,notice} from './duties';
import {salesRows,salesLock,salesStaff,salesFinance,salesRep,salesManager} from './sales';
import {rewardPeriods,salesRewardProgress} from './sales-rewards';
import {checkRecovery,salesAccounts,salesCheckPosition,salesTargetProgress,rial} from './sales-contract';
import {bankEntities} from './sales-bank';
import {bankAmbiguities,readyBankRowForPayment} from './sales-bank-contract';
import {bankPaymentReviewDue,coveredBankPeriods} from './sales-bank-coverage';
import {heldSalesCustody} from './sales-custody';
import {salesBankRowTarget} from './role-profiles';
import {salesApplicationAuthor} from './sales-representative-enrollment';
export async function syncSalesTasks(){
 const db=storage(),op=crypto.randomUUID(),checks=await salesLock(db,op),rows=await salesRows(),today=dayAt(),now=new Date().toISOString();
 const members=(await db.prepare("SELECT id,subject,name,permissions FROM app_members WHERE status='active'").all()).results.map((m:any)=>({...m,permissions:storedAccessPermissions(m.permissions)}));
 const old=(await db.prepare("SELECT * FROM duty_runs WHERE template_id LIKE 'sales:%'").all()).results as any[],wanted=new Set<string>(),stmts:D1PreparedStatement[]=[];
 const transfers=rows.filter(r=>r.type==='sales_cutover');
 const stock=await cutoverAvailability(db,transfers);
 const productNames=new Map<string,string>();
 const productsInUse=[...new Set(transfers.flatMap(x=>(x.data.orders||[]).map((l:any)=>l.productId).filter(Boolean)))];
 if(productsInUse.length){
  const products=await db.prepare("SELECT id,json_extract(payload,'$.name') name FROM records WHERE kind='product' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(productsInUse)).all<{id:string,name:string}>();
  products.results.forEach(p=>productNames.set(p.id,p.name));
 }
 const nearDay=addDay(today,1);
 function summary(line:any){return [productNames.get(line.productId)||'محصول تعیین نشده',line.quantity?line.quantity.toLocaleString('fa-IR')+' دستگاه':'',line.unitPrice&&/^\d+$/.test(line.unitPrice)?BigInt(line.unitPrice).toLocaleString('fa-IR')+' ریال برای هر دستگاه':''].filter(Boolean).join(' · ')}
 function task(agent:any,key:string,title:string,due:string,role:string,instructions:string,sourceId='',time='',assignee='',sourceSection='sales',transfer?:{since:string;warning:string;phase:string;exclude?:string[]}){
  const follow=transfer&&{since:transfer.since,warning:transfer.warning,phase:transfer.phase};
  const assigned=assignee||(role==='staff'?agent?.data.ownerId:role==='finance'?agent?.data.financeId:'');
  const eligible=members.filter(m=>{if(transfer?.exclude?.some(actor=>actor==='local:'+m.id||actor===m.subject))return false;const u={isAdmin:false,permissions:m.permissions} as any;if(role==='agent')return salesRep(u)&&m.permissions.salesAgentId===agent?.id;if(salesRep(u))return false;return role==='finance'?salesFinance(u):role==='manager'?salesManager(u):salesStaff(u);});
  const candidates=assignee?eligible.filter(m=>m.id===assignee):assigned&&eligible.some(m=>m.id===assigned)?eligible.filter(m=>m.id===assigned):role==='staff'?eligible.filter(m=>salesManager({isAdmin:false,permissions:m.permissions} as any)):eligible;
  for(const m of candidates){const managers=members.filter(v=>v.id!==m.id&&salesManager({isAdmin:false,permissions:v.permissions} as any)).sort((a,b)=>a.id.localeCompare(b.id)),supervisor=(managers.find(v=>v.id===agent?.data.managerId)||managers[0])?.id||null;const tid='sales:'+key+':'+role+':'+m.id;wanted.add(tid);const existing=old.find(t=>t.id===tid),data={title:agent?title+' · '+agent.data.name:title,instructions:instructions+'\nپاسخ متنی جای انجام مرحله واقعی را نمی‌گیرد.',evidence:'text',positionName:'فروش و نمایندگان',sourceSection,sourceId:sourceId||(agent&&/^(payment|check|due):/.test(key)?'account:'+agent.id:''),salesWorkflow:true,salesAgentId:agent?.id||'',...(key.startsWith('rep-enrollment:')?{cartableRole:'sales-manager'}:key.startsWith('rep-correction:')?{cartableRole:'home-sales'}:{}),...(transfer?{cutoverFollowup:follow,cartableRole:role==='agent'?'sales-representative':role==='finance'?'sales-finance':salesManager({isAdmin:false,permissions:m.permissions} as any)?'sales-manager':'home-sales',...(transfer.warning?{priority:'urgent'}:{priority:'normal'})}:{}),workflowRole:role,remindHours:24,escalateHours:48,history:[],answer:'',extensionRequested:''};
   const at=transfer?new Date(Date.parse(transfer.since)+86400000).toISOString():time?new Date(due+'T'+time+':00+03:30').toISOString():due+'T12:30:00Z';if(existing){const d=JSON.parse(existing.data);if(JSON.stringify(d.cutoverFollowup)===JSON.stringify(follow)&&d.title===data.title&&d.instructions===data.instructions&&d.sourceId===data.sourceId&&existing.due===at&&existing.supervisor===supervisor&&!['completed','cancelled'].includes(existing.state))continue;stmts.push(db.prepare("UPDATE duty_runs SET state=CASE WHEN state IN ('completed','cancelled') THEN 'open' ELSE state END,due=?,supervisor=?,data=?,revision=revision+1,updated=? WHERE id=? AND revision=?").bind(at,supervisor,JSON.stringify({...d,...data,history:d.history,answer:d.answer,extensionRequested:d.extensionRequested}),now,tid,existing.revision));}
   else stmts.push(db.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,supervisor,due,state,data,revision,created,updated) VALUES(?,?,?,?,?,?,'open',?,1,?,?)").bind(tid,'sales:'+key,today,m.id,supervisor,at,JSON.stringify(data),now,now));
   if(transfer?.warning){
    const message=data.title+' · '+transfer.warning;
    stmts.push(notice(tid,m.id,'delivery:'+transfer.since+':'+transfer.warning,message,now));
    if(supervisor)stmts.push(notice(tid,supervisor,'manager-delivery:'+transfer.since+':'+transfer.warning,message,now));
   }
  }
 }
 const bankRows=await bankEntities(rows),bankPeriods=coveredBankPeriods(bankRows);
 const bankReviews=new Set(rows.filter(r=>r.type==='sales_payment'&&r.data.method==='bank'&&r.data.state==='pending'&&bankPaymentReviewDue(r,bankPeriods,today)&&!readyBankRowForPayment(r,bankRows)).map(r=>r.id));
 const collisions=bankAmbiguities(bankRows).filter(({assessment})=>assessment.candidates.some(candidate=>bankReviews.has(candidate.id)));
 const competing=new Set(collisions.flatMap(({assessment})=>assessment.candidates.filter(candidate=>bankReviews.has(candidate.id)).map(candidate=>candidate.id)));
 for(const {row,assessment} of collisions)task(null,'bank-conflict:'+row.id,'مغایرت واریز بانکی',today,'finance',assessment.reason,salesBankRowTarget+row.id,'','','sales-bank');
 for(const a of rows.filter(r=>r.type==='sales_agent'&&r.data.active||r.type==='sales_rep_application')){
  const enrollment=a.data.profileEnrollment;
  if(enrollment?.state==='pending'){
   for(const m of members.filter(m=>m.id!==enrollment.submitterMember&&(!a.data.managerId||m.id===a.data.managerId)&&salesManager({isAdmin:false,permissions:m.permissions} as any))){
    task(a,'rep-enrollment:'+a.id,enrollment.accountId&&enrollment.accountId===enrollment.replaces?'تأیید ویرایش اطلاعات خریدار':enrollment.replaces?'تأیید و جایگزینی پروفایل نماینده':'تأیید و ساخت پروفایل نماینده',addDay(enrollment.submittedAt.slice(0,10),1),'manager','مشخصات مسئول نمایندگی را بررسی و پرونده را تأیید یا برای اصلاح برگردانید.','sales-view:profiles:'+a.id,'',m.id);
   }
  }
  if(enrollment?.state==='returned'){
   const author=a.type==='sales_rep_application'?salesApplicationAuthor(a):null;
   const correctionOwner=a.type==='sales_rep_application'
    ? (author&&members.find(m=>m.id===author||'local:'+m.id===author||m.subject===author)?.id)||enrollment.submitterMember
    : a.data.ownerId;
   if(correctionOwner)task(a,'rep-correction:'+a.id,'اصلاح پرونده نماینده',enrollment.reviewedAt.slice(0,10),'staff',enrollment.reason,'sales-view:profiles:'+a.id,'',correctionOwner);
  }
  if(a.type==='sales_rep_application')continue;
  const own=rows.filter(r=>r.data.agentId===a.id),account=salesAccounts(rows,a.id,today);
  if(a.data.custodyRecall?.state==='open'){
   const held=heldSalesCustody(rows,a.id),target='sales-view:custody:'+a.id,due=a.data.custodyRecall.requestedDay;
   const hasPos=held.some(row=>row.type==='sales_bank_terminal'),hasOther=held.some(row=>row.type==='sales_custody_item');
   if(hasPos)task(a,'custody-pos:'+a.id,'دریافت پوزهای امانی',due,'finance','سریال پوز را با پرونده کنترل و دریافت واقعی دستگاه را ثبت کنید.',target);
   if(hasOther)task(a,'custody-items:'+a.id,'دریافت کالاهای امانی',due,'manager','اقلام، تعداد و سریال را با پرونده کنترل و دریافت واقعی را ثبت کنید.',target,'',a.data.managerId&&members.some(m=>m.id===a.data.managerId&&salesManager({isAdmin:false,permissions:m.permissions} as any))?a.data.managerId:'');
   if(held.length)task(a,'custody-agent:'+a.id,'برگرداندن کالاهای امانی',due,'agent','فهرست امانت‌ها را باز کنید و برای تحویل با شرکت هماهنگ کنید.',target);
  }
  const contacts=own.filter(r=>r.type==='sales_contact').sort((a,b)=>b.created.localeCompare(a.created));if(isPartner(a)){
   const follow=partnerFollowup(a,rows,today),last=follow.last?.data;
   const due=last?.nextDue||follow.due;
   task(a,'partner-contact:'+a.id,'پیگیری نماینده یا عامل فروش',due,'staff',follow.reasons.join('؛ ')||last?.nextAction||'تماس دوره‌ای و ثبت نتیجه','sales-view:calls:'+a.id,last?.nextTime);
  }else if(a.data.contactDays)task(a,'contact','پیگیری تماس / بازدید',contacts[0]?.data.nextDue||addDay(contacts[0]?.data.day||a.created.slice(0,10),a.data.contactDays),'staff',contacts[0]?.data.nextAction||'تماس با شریک فروش و ثبت نتیجه');for(const c of own.filter(r=>r.type==='sales_case'&&r.data.state==='open'))task(a,'network-case:'+c.id,c.data.title,c.data.nextDue,'staff',c.data.nextAction);
  for(const call of own.filter(r=>r.type==='sales_contact'&&r.data.referral?.state==='open')){
   const referral=call.data.referral;
   task(a,'call-referral:'+call.id,'رسیدگی به ارجاع تماس',referral.day,'manager',referral.request,'sales-view:calls:referral:'+call.id,'',referral.managerId);
  }
  for(const x of own.filter(r=>r.type==='sales_cutover')){
   const state=x.data.state;
   const role=state==='buyer'?'agent':state==='finance'?'finance':['draft','returned'].includes(state)?'staff':'';
   if(!role)continue;
   const since=cutoverStart(x);
   const urgent=(x.data.orders||[]).flatMap((line:any)=>{
    const p=deliveryProgress(line,0,0,stock[line.productId],nearDay);
    if(!p.near)return [];
    return [(productNames.get(line.productId)||'محصول')+' · '+p.near.toLocaleString('fa-IR')+' دستگاه تا فردا یا معوق · تأییدها کامل نشده'+(role==='staff'&&p.shortage?' · کسری '+p.shortage.toLocaleString('fa-IR'):'')];
   });
   const warning=urgent.join('، ');
   const title=cutoverAction[state];
   task(a,'cutover:'+x.id+':'+(state==='draft'?'draft':x.revision),title,dayAt(new Date(since)),role,
    [warning,...x.data.orders.map(summary),'ادامهٔ پرونده و بررسی مانده حساب'].filter(Boolean).join('\n'),'sales-view:cutover:'+x.data.agentId,'','','sales',
    {since,warning,phase:state,...(role==='finance'?{exclude:[x.data.preparedBy,x.data.acceptedBy].filter(Boolean)}:{})});
  }
  for(const x of own.filter(r=>r.type==='sales_request')){
   const d=x.data,role=d.state==='manager'?'manager':d.state==='returned'?'staff':['choice','ready','proposal'].includes(d.state)?'agent':'';
   if(role&&(!d.until||d.until>now))task(a,'partner:'+x.id+':'+x.revision,'بررسی شرایط سفارش '+d.code,d.until?dayAt(new Date(d.until)):today,role,role==='agent'?'شرایط روز و نحوه ارسال را بررسی کنید.':'شرایط پیشنهادی فروش را بررسی کنید.','order:'+x.id);
  }
  for(const o of own.filter(r=>r.type==='sales_order'))if(['submitted','credit_review','sales_approved'].includes(o.data.state))task(a,'order:'+o.id+':'+o.data.state,o.data.state==='submitted'?'بررسی سفارش '+o.data.code:'تأیید مالی سفارش '+o.data.code,addDay(o.created.slice(0,10),1),o.data.state==='submitted'?(o.data.securedPolicy||o.data.salesTerms?'manager':'staff'):'finance','قیمت، مهلت پرداخت و موجودی قابل تحویل را بررسی کنید.','order:'+o.id);else if(o.data.state==='approved'){
   const sales=(await db.prepare("SELECT data FROM flow_entities WHERE type='sale' AND json_extract(data,'$.salesOrderId')=?").bind(o.id).all()).results.map((s:any)=>JSON.parse(s.data));const complete=o.data.lines.every((l:any)=>sales.filter(s=>!s.replacementReturnId&&s.productId===l.productId&&s.state==='delivered').reduce((n,s)=>n+s.count,0)>=l.quantity);const transfer=own.find(x=>x.type==='sales_cutover'&&x.data.state==='approved'&&x.id===o.data.openingId);
   if(transfer&&!complete&&o.data.invoiceOnDispatch){
    const line=transfer.data.orders.find((_:any,i:number)=>cutoverOrderId(transfer,i)===o.id);
    if(line){
     const reserved=sales.filter(s=>!s.replacementReturnId&&s.state==='reserved').reduce((n,s)=>n+s.count,0);
     const p=deliveryProgress(line,o.data.invoicedQuantity||0,reserved,stock[line.productId],nearDay);
     const warning=p.near?'تحویل نزدیک یا معوق · '+p.near.toLocaleString('fa-IR')+' دستگاه'+(p.shortage?' · کسری موجودی '+p.shortage.toLocaleString('fa-IR'):''):'';
     const lastExit=sales.filter(s=>!s.replacementReturnId&&s.dispatchedAt).map(s=>s.dispatchedAt).sort().at(-1);
     const since=p.next?new Date(p.next+'T00:00:00+03:30').toISOString():lastExit||o.data.approvedAt||o.created;
     task(a,'delivery:'+o.id,cutoverAction.approved+' · '+o.data.code,p.next||today,'staff',
      [summary(line),'ماندهٔ ارسال '+p.remaining.toLocaleString('fa-IR')+' · رزرو '+reserved.toLocaleString('fa-IR'),warning,'پیگیری دریافت هر محموله'].filter(Boolean).join('\n'),
      'sales-view:cutover:'+a.id,'','','sales',{since,warning,phase:'approved'});
     continue;
    }
   }
   const previousExit=sales.some(s=>s.priorRequestId&&s.state==='in_transit');
   if(previousExit)task(a,'prior-receipt:'+o.id,'تأیید دریافت سریال‌ها · '+o.data.code,today,'agent','سریال‌های خروج قبلی را با دستگاه‌های دریافتی تطبیق دهید.','order:'+o.id);
   if(!complete)task(a,'delivery:'+o.id,'پیگیری تحویل '+o.data.code,o.data.promisedDay||addDay(o.created.slice(0,10),2),'staff',previousExit?'برای خروج قبلی تنها نمایندهٔ مقصد می‌تواند دریافت را تأیید کند.':'رزرو سریال، ارسال و تأیید دریافت هر محموله را پیگیری کنید. اگر نماینده از سامانه استفاده نمی‌کند، مستند دریافت را بگیرید و از حساب خودتان ثبت کنید. مانع یا موعد جدید را ثبت کنید.','order:'+o.id);
  }
  for(const p of account.payments)if(p.data.state==='pending'&&!competing.has(p.id)&&(p.data.method!=='bank'||bankReviews.has(p.id)))task(a,'payment:'+p.id,p.data.method==='check'?'بررسی دریافت و ثبت سامانه‌ای چک':'بررسی اعلام واریز',addDay(p.created.slice(0,10),1),'finance',p.data.method==='check'?'دریافت اصل و ثبت یا انتقال سامانه‌ای چک '+p.data.reference+' را جداگانه تأیید کنید.':'حساب مقصد، مبلغ، تاریخ و کد رهگیری ثبت‌شده را با گردش بانک بررسی کنید.');else if(p.data.state==='received'){
   const review=p.data.disposition?.state==='pending'||salesCheckPosition(p,account,today).requiresReview;
   task(a,'check:'+p.id,review?'تعیین تکلیف چک':'پیگیری وصول چک',review?today:p.data.checkDue,'finance',review?'درخواست یا اختلاف مبلغ چک '+p.data.reference+' را در حساب نماینده بررسی کنید.':'نتیجه وصول یا برگشت چک '+p.data.reference+' را ثبت کنید.');
  }
  for(const p of account.payments.filter(p=>p.data.state==='bounced')){
   const recovery=checkRecovery(p,rows);
   if(rial(recovery.remaining)>BigInt(0))task(a,'check:bounced:'+p.id,'هشدار چک برگشتی',p.updated.slice(0,10),'agent','چک '+p.data.reference+' برگشت خورده است. مانده تعیین‌تکلیف '+recovery.remaining+' ریال.');
  }
  for(const i of account.invoices)for(const p of i.installments)if(p.due&&rial(p.remaining)>BigInt(0)&&p.days<=7){for(const role of ['agent','staff','finance'])task(a,'due:'+i.id+':'+p.id,'سررسید فاکتور '+i.data.reference,p.due,role,'مانده قسط '+p.id+': '+p.remaining+' ریال. پرداخت اعلامی تنها پس از تأیید و تخصیص مالی در مانده اثر دارد.');}
  for(const t of own.filter(r=>r.type==='sales_target')){const progress=salesTargetProgress(t,rows,today);if(progress.active&&progress.next)for(const role of ['agent','staff'])task(a,'target:'+t.id,'پیگیری تارگت '+t.data.title,t.data.end,role,'تا پلکان بعدی '+progress.next.remaining+(t.data.basis==='units'?' دستگاه':' ریال')+' باقی مانده است.');}
  for(const reward of own.filter(r=>r.type==='sales_reward'&&r.data.state==='active')){
   if(!salesRewardProgress(reward,rows,today).ready)continue;
   const period=reward.data.period as keyof typeof rewardPeriods;
   task(a,'reward:'+reward.id,'تأیید '+rewardPeriods[period],addDay(reward.data.end,1),'finance','خرید خالص و پاداش دوره را بررسی و نتیجه را ثبت کنید.','sales-view:reward-'+period+':'+reward.id);
  }
  for(const o of own.filter(r=>r.type==='sales_opening'&&r.data.state==='pending'))task(a,'opening:'+o.id,'تطبیق مانده افتتاحیه',addDay(o.created.slice(0,10),1),'finance','جمع بدهی و اعتبار را با منبع '+o.data.source+' / '+o.data.reference+' تطبیق دهید.');
  for(const r of account.returns)if(r.data.state==='returned')task(a,'return:'+r.id,'تأیید مالی برگشتی',addDay(r.updated.slice(0,10),1),'finance','رسید انبار '+r.data.receipt+' و فاکتور اصلی را برای صدور اعتبار بررسی کنید.');
 }
 for(const t of old)if(!wanted.has(t.id)&&!['completed','cancelled'].includes(t.state))stmts.push(db.prepare("UPDATE duty_runs SET state='completed',revision=revision+1,updated=? WHERE id=? AND revision=?").bind(now,t.id,t.revision));
 if(stmts.length)await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'sales_tasks','{}','workflow',?,1)").bind(op,now),...checks,...stmts]);return {updated:stmts.length};
}
