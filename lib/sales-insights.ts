import {salesAccounts} from './sales-contract';
import {reconcileBuyers} from './sale-accounting';
import {accessPermissions,type Session} from './permissions';
import {accountingRoles} from './accounting-contract';
import {financialWorkflowRole} from './financial-workflow-roles';
import {salesFinance,salesReportRead} from './sales-access';
import {salesFail} from './sales';
import {dayAt} from './duties';
import {storage} from './storage';
import {trainingContext} from './training-context';

export type ReportRow={buyer?:string;order?:string;invoice?:string;serial?:string;journal?:string;note?:string;amount?:string;date?:string};
export type Indicator={key:string;title:string;hint:string;unit:'ریال'|'مورد';value:string;missing:number};
type Source={id:string;type:string;data:any;created:string};
export function allowReport(u:Session,view:string){
 const p=accessPermissions(u.permissions),roles=p.roleAssignment?.roles||[];
 const profile=u.actingRole?.id||u.profileReview?.id;
 if(p.salesAgentId||p.salesRoles?.includes('agent')||p.serviceRoles?.includes('agent')||p.serviceAgentId||p.hospitalCenterId||u.rolePreview)return false;
 if(profile&&profile!==view)return false;
 if(view==='ceo')return salesReportRead(u)&&(u.isAdmin||roles.includes('ceo')||!!p.supplyRoles?.includes('ceo'));
 // Operation sessions keep accounting grants but omit the employee's roleAssignment.
 if(view==='finance-director')return accountingRoles(u).read&&(u.isAdmin||roles.includes('finance_director')||u.actingRole?.id==='finance-director');
 if(view==='sales-finance')return salesFinance(u);
 if(view==='treasurer')return u.isAdmin||financialWorkflowRole(p,'',[],'treasury');
 return false;
}
const byKey=<T>(rows:T[],key:(r:T)=>string)=>{
 const groups=new Map<string,T[]>();
 for(const r of rows){const k=key(r);if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(r)}
 return groups;
};
const number=(v:unknown)=>/^-?\d+$/.test(String(v))?BigInt(String(v)):undefined;
const sum=(rows:ReportRow[])=>rows.reduce((n,r)=>n+(number(r.amount)??BigInt(0)),BigInt(0));
export function reportPage(view:string,rows:Source[],accounts:any[],journal:any[],today:string,query:URLSearchParams){
 const metrics:Indicator[]=[],detail=new Map<string,ReportRow[]>();
 function add(key:string,title:string,hint:string,entries:ReportRow[],count=false){
  detail.set(key,entries);
  metrics.push({key,title,hint,unit:count?'مورد':'ریال',value:count?String(entries.length):String(sum(entries)),
   missing:count?0:entries.filter(r=>number(r.amount)===undefined).length});
 }
 const agents=new Map(rows.filter(r=>r.type==='sales_agent').map(r=>[r.id,r.data.name]));
 const buyer=(id:string)=>agents.get(id)||'خریدار بدون نام';
 const due=accounts.flatMap(a=>a.invoices.flatMap((i:any)=>i.installments.filter((p:any)=>p.due&&BigInt(p.remaining)>0).map((p:any)=>({buyer:buyer(a.agentId),invoice:i.data.reference,amount:p.remaining,date:p.due,days:p.days,orderId:i.data.orderId}))));
 if(view==='treasurer'){
  const forecast=due.filter(p=>p.days>=0&&p.days<=30);
  const days=Array.from(byKey(forecast,r=>r.date),([date,lines])=>({date,amount:String(sum(lines)),note:lines.length.toLocaleString('fa-IR')+' قسط'})).sort((a,b)=>a.date.localeCompare(b.date));
  add('today','سررسید امروز','مانده اقساط فروش',days.filter(r=>r.date===today));
  add('week','۷ روز آینده','بدون امروز',days.filter(r=>{const d=(Date.parse(r.date)-Date.parse(today))/86400000;return d>=1&&d<=7}));
  add('month','روز هشتم تا سی‌ام','پیش‌بینی بر اساس سررسید',days.filter(r=>Date.parse(r.date)-Date.parse(today)>7*86400000));
 }else{
  const orders=rows.filter(r=>r.type==='sales_order'&&!['rejected','cancelled'].includes(r.data.state)&&!r.data.sample&&agents.has(r.data.agentId));
  const orderMap=new Map(orders.map(o=>[o.id,o.data]));
  const invoices=rows.filter(r=>r.type==='sales_invoice'&&!r.data.openingId&&agents.has(r.data.agentId));
  const bills=new Map(invoices.map(r=>[r.id,r.data]));
  const shipments=rows.filter(s=>s.type==='sale'&&['in_transit','delivered'].includes(s.data.state)&&!s.data.replacementReturnId&&s.data.deliveryMode!=='consignment'&&orderMap.has(s.data.salesOrderId));
  const shipmentsByOrder=byKey(shipments,s=>s.data.salesOrderId);
  const salesByInvoice=byKey(shipments,s=>s.data.invoiceId||orderMap.get(s.data.salesOrderId)?.invoiceId);
  const serials=new Map(rows.filter(r=>r.type==='device').map(r=>[r.id,r.data.code]));
  const names=(ids:string[])=>ids.map(id=>serials.get(id)||'سریال نامشخص').join('، ');
  const posted=journal.filter(j=>j.journalState==='posted'&&['sale_revenue','sale_credit'].includes(j.kind));
  const postedIds=new Map(posted.filter(j=>j.kind==='sale_revenue').map(j=>[j.invoice+'|'+j.device,j.journal]));
  const receipts=new Set(rows.filter(r=>r.type==='transport').flatMap(m=>(m.data.sourceIds||[m.data.sourceId]).flatMap((source:string)=>(m.data.receivedDeviceIds||[]).map((id:string)=>source+'|'+id))));
  const serialView=(s:Source,id:string)=>{
   const d=s.data,o=orderMap.get(d.salesOrderId),inv=bills.get(d.invoiceId||o?.invoiceId);
   const amount=inv?.lines?.find((line:any)=>line.productId===d.productId)?.unitNet??o?.lines?.find((line:any)=>line.productId===d.productId)?.unitNet;
   return {buyer:buyer(o?.agentId),order:o?.code,invoice:inv?.reference,serial:names([id]),journal:postedIds.get((d.invoiceId||o?.invoiceId)+'|'+id),amount:amount==null?undefined:String(amount),
    note:d.state==='delivered'||receipts.has(s.id+'|'+id)?'تحویل تأیید شده':'در مسیر'};
  };
  const transit:ReportRow[]=[],delivered:ReportRow[]=[],unposted:ReportRow[]=[];
  for(const s of shipments){
   for(const id of s.data.deviceIds||[]){
    const entry=serialView(s,id);
    if(s.data.state==='delivered'||receipts.has(s.id+'|'+id)){
     delivered.push(entry);
     if(!entry.journal)unposted.push({...entry,note:'دریافت ثبت شده، سند قطعی یافت نشد'});
    }else transit.push(entry);
   }
  }
  const income=posted.map(j=>({buyer:buyer(j.agent),order:orderMap.get(j.orderId)?.code,invoice:bills.get(j.invoice)?.reference,
   serial:j.device?names([j.device]):undefined,journal:j.journal,amount:String(BigInt(j.amount)*(j.kind==='sale_credit'?BigInt(-1):BigInt(1))),
   date:j.day,note:j.kind==='sale_credit'?'اعتبار برگشتی':'درآمد قطعی'}));
  const collections=accounts.flatMap(a=>a.payments.filter((p:any)=>p.data.state==='cleared'&&!p.data.openingId&&p.data.method!=='opening')
    .map((p:any)=>({buyer:buyer(a.agentId),note:p.data.reference||'وصول تأییدشده',date:p.data.bankSettlementDay||p.data.day,amount:p.data.amount})));
  const overdue=due.filter(p=>p.days<0).map(p=>({buyer:p.buyer,invoice:p.invoice,amount:p.amount,date:p.date,order:orderMap.get(p.orderId)?.code,note:'سررسید گذشته'}));
  const differences:ReportRow[]=[],book:ReportRow[]=[],bank:ReportRow[]=[];
  for(const a of accounts){
   const rec=a.reconciliation;if(!rec)continue;
   const name=buyer(a.agentId);
   book.push({buyer:name,amount:rec.book,note:'مانده فروش '+BigInt(a.balance).toLocaleString('fa-IR')+' ریال'});
   bank.push({buyer:name,amount:rec.bank,note:'دفتر بانک '+BigInt(rec.bankBook).toLocaleString('fa-IR')+' ریال'});
   if(rec.gap!=='0'||rec.bankGap!=='0'||rec.mismatches||rec.exceptions)
    differences.push({buyer:name,note:'اختلاف فروش با دفتر '+BigInt(rec.gap).toLocaleString('fa-IR')+' ریال · اختلاف بانک '+BigInt(rec.bankGap).toLocaleString('fa-IR')+' ریال · ردیف نامنطبق '+rec.mismatches+' · خطای سند '+rec.exceptions+' · سند باز '+rec.pending+'؛ تحویل ناقص و سند باز می‌توانند اختلاف موقت ایجاد کنند.'});
  }
  const ordersInfo=orders.map(o=>{
   const entries=shipmentsByOrder.get(o.id)||[];
   const ids=entries.flatMap(s=>s.data.deviceIds||[]);
   return {buyer:buyer(o.data.agentId),order:o.data.code,amount:o.data.amount,serial:names(ids),
    invoice:Array.from(new Set(entries.map(s=>bills.get(s.data.invoiceId||o.data.invoiceId)?.reference).filter(Boolean))).join('، ')||bills.get(o.data.invoiceId)?.reference,
    note:ids.length?'سریال‌های خارج‌شده':'بدون خروج ثبت‌شده'};
  });
  const invoiceInfo=invoices.map(i=>{
   const lines=salesByInvoice.get(i.id)||[],ids=lines.flatMap(s=>s.data.deviceIds||[]);
   const units=(i.data.lines||[]).reduce((v:number,l:any)=>v+l.quantity,0);
   const count=ids.filter(id=>lines.some(s=>receipts.has(s.id+'|'+id)||s.data.state==='delivered'&&s.data.deviceIds?.includes(id))).length;
   return {buyer:buyer(i.data.agentId),invoice:i.data.reference,order:orderMap.get(i.data.orderId)?.code,amount:i.data.amount,date:i.data.day,serial:names(ids),
    note:units?'تحویل '+count.toLocaleString('fa-IR')+' از '+units.toLocaleString('fa-IR'):'تعداد نامشخص',remaining:units-count};
  });

  if(view==='ceo')add('orders','سفارش ثبت‌شده','بدون لغو و رد',ordersInfo);
  if(view!=='sales-finance')add('invoices','فاکتور صادرشده','مبلغ فاکتورها پیش از مرجوعی',invoiceInfo);
  if(view==='sales-finance')add('undelivered','فاکتور با تحویل باز','تعداد فاکتور، شامل تحویل جزئی',invoiceInfo.filter(r=>r.remaining>0||r.note==='تعداد نامشخص'),true);
  if(view!=='sales-finance'){
   add('transit','کالای در مسیر','ارزش خالص سریال‌های خارج‌شده',transit);
   add('delivered','کالای تحویل‌شده','ارزش تحویل پیش از مرجوعی',delivered);
   add('revenue','درآمد قطعی','اسناد قطعی پس از برگشت',income);
   add('collected','وصول تأییدشده','بدون چک وصول‌نشده و افتتاحیه',collections);
  }
  if(view!=='ceo'){
   add('unposted','تحویل بدون سند قطعی','به تفکیک سریال',unposted,true);
   add('waiting','اسناد معطل','رویداد فروش بدون ثبت قطعی',journal.filter(j=>j.journalState!=='posted').map(j=>({buyer:buyer(j.agent),order:orderMap.get(j.orderId)?.code,invoice:bills.get(j.invoice)?.reference,serial:j.device?names([j.device]):undefined,journal:j.journal,amount:j.amount,date:j.day,note:j.state==='exception'?'نیازمند رسیدگی':j.journalState==='draft'?'سند پیش‌نویس':'در صف حسابداری'})),true);
  }
  if(view==='finance-director'){
   add('book','دفتر حساب خریداران','مانده خالص اسناد قطعی',book);
   add('bank','واریزی تطبیق‌شده','مقایسه با دفتر بانک',bank);
  }
  add('overdue','مطالبات سررسیدگذشته','اقساط باز با تاریخ گذشته',overdue);
  add('differences','مغایرت‌های مالی','حساب‌های نیازمند بررسی، شامل اختلاف زمانی',differences,true);
 }
 const key=query.get('metric')||'',page=Number(query.get('page')||'1');
 const search=(query.get('search')||'').trim().replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776));
 if((key&&!detail.has(key))||!Number.isSafeInteger(page)||page<1||page>100000||search.length>90)salesFail('درخواست گزارش معتبر نیست.');
 const selected=(detail.get(key)||[]).filter(r=>!search||Object.values(r).join(' ').toLowerCase().includes(search.toLowerCase()));
 return {view,metrics,key,page,count:selected.length,rows:selected.slice((page-1)*12,page*12),asOf:new Date().toISOString()};
}

// Project only the facts used for the report. Refuse incomplete snapshots rather than showing partial totals.
export async function managementReport(u:Session,view:string,query:URLSearchParams){
 if(!allowReport(u,view)||trainingContext.getStore())salesFail('گزارش در این نقش در دسترس نیست.',403);
 const db=storage(),today=dayAt(),cash=view==='treasurer';
 const sources:Record<string,string>={
 sales_agent:'name',sales_payment:'agentId state method amount openingId reference bankRowId bankSettlementDay day receivingAccountId',
 sales_return:'agentId state amount settlement',sales_reward:'agentId state kind amount',sales_allocation:'agentId creditId invoiceId installmentId amount',
 sales_invoice:'agentId orderId openingId reference amount day installments lines',
 ...(!cash?{sales_order:'agentId code state amount lines sample invoiceId',sale:'salesOrderId productId invoiceId state deviceIds replacementReturnId deliveryMode',
 transport:'receivedDeviceIds sourceIds sourceId',sales_bank_row:'agentId status paymentId amount accountId'}:{})
 };
 const types=Object.keys(sources);
 const projection=types.map(type=>"WHEN '"+type+"' THEN json_object("+sources[type].split(' ').map(f=>"'"+f+"',json_extract(data,'$."+f+"')").join(',')+")").join(' ');
 const check=<T>(records:T[])=>{if(records.length>15000)salesFail('حجم گزارش از حد بررسی بیشتر است. نتیجه ناقص نمایش داده نمی‌شود.',422);return records};
 const records=check((await db.prepare(`SELECT id,type,created,CASE type ${projection} END AS data FROM flow_entities
 WHERE type IN (${types.map(t=>"'"+t+"'").join(',')}) AND json_extract(data,'$.profileTestOwner') IS NULL
 AND coalesce(json_extract(data,'$.agentId'),'') NOT LIKE 'role-bank-buyer:%'
 AND COALESCE(json_extract(data,'$.accountId'),'') NOT IN (SELECT id FROM flow_entities WHERE type='sales_receiving_account' AND json_extract(data,'$.profileTestOwner') IS NOT NULL)
 AND (type!='transport' OR json_extract(data,'$.kind')='sale' AND json_extract(data,'$.state')!='cancelled')
 AND (type!='sale' OR json_extract(data,'$.salesOrderId') IS NOT NULL)
 AND (type!='sales_bank_row' OR json_extract(data,'$.status')='matched') ORDER BY created,id LIMIT 15001`).all<Source>()).results)
 .map(r=>({...r,data:JSON.parse(r.data)}));
 const grouped=byKey(records,r=>r.data.agentId);
 const accounts=records.filter(r=>r.type==='sales_agent').map(a=>({agentId:a.id,...salesAccounts(grouped.get(a.id)||[],a.id,today)}));
 if(cash)return reportPage(view,records,accounts,[],today,query);
 const ids=JSON.stringify(accounts.map(a=>a.agentId));
 const entries=check((await db.prepare(`SELECT e.kind,e.state,e.occurred_day day,j.state journalState,j.id journal,
 json_extract(e.payload,'$.amount') amount,json_extract(e.payload,'$.partyId') agent,
 json_extract(e.payload,'$.dimensions.salesOrder') orderId,json_extract(e.payload,'$.dimensions.invoice') invoice,
 json_extract(e.payload,'$.dimensions.device') device FROM economic_events e
 LEFT JOIN accounting_journals j ON j.event_id=e.id AND j.state!='cancelled'
 WHERE e.kind GLOB 'sale_*' AND e.state NOT IN ('cancelled','superseded','no_effect')
 AND json_extract(e.payload,'$.partyId') IN (SELECT value FROM json_each(?)) ORDER BY e.created DESC,e.id LIMIT 15001`).bind(ids).all<any>()).results);
 const deviceIds=[...new Set([...records.filter(r=>r.type==='sale').flatMap(r=>r.data.deviceIds||[]),...entries.map(j=>j.device).filter(Boolean)])];
 if(deviceIds.length){
  const devices=check((await db.prepare("SELECT id,json_extract(payload,'$.code') code FROM records WHERE kind='device' AND id IN (SELECT value FROM json_each(?)) LIMIT 15001").bind(JSON.stringify(deviceIds)).all<{id:string;code:string}>()).results);
  for(const d of devices)records.push({id:d.id,type:'device',data:{code:d.code},created:''});
 }
 await reconcileBuyers(db,accounts,records);
 return reportPage(view,records,accounts,entries,today,query);
}
