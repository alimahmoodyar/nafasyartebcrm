import {accountingRoles,accountingText} from './accounting-contract';
import {accountingAccessGuard} from './accounting-access';
import {AccessError} from './authorization';
import {moneyMicro} from './costing';
import {formatMonth,isIsoDay,solarDateText,solarParts} from './persian-date';
import type {Session} from './permissions';
import {storage} from './storage';
import {trainingContext} from './training-context';
import {obligationCenters,utilityKinds} from './treasury-obligations-contract';

const zero=BigInt(0);
const expenseGroups=['category','center','party','location','month'] as const;
type Group=typeof expenseGroups[number];
const expenseKinds={bill:'قبوض',rent:'اجاره'} as const;
type ExpenseKind=keyof typeof expenseKinds;
type ExpenseSource={id:string;source_id:string;reportDay:string;state:string;payload:string;sourceData:string|null;journalState:string|null;journalId:string|null};

async function reportAccess(u:Session,q:URLSearchParams){
 if(!accountingRoles(u).read||trainingContext.getStore())throw new AccessError('دسترسی خواندن دفتر حسابداری لازم است.',403);
 const db=storage();
 await accountingAccessGuard(db,u,'read');
 const from=q.get('from'),to=q.get('to');
 if(!isIsoDay(from)||!isIsoDay(to)||from>to)throw new AccessError('بازه گزارش معتبر نیست.',400);
 const kind=q.get('kind')||'';
 if(kind&&!Object.hasOwn(expenseKinds,kind))throw new AccessError('نوع هزینه معتبر نیست.',400);
 return {db,from,to,kind};
}

export async function obligationExpenseReport(u:Session,q:URLSearchParams){
 const {db,from,to,kind}=await reportAccess(u,q);
 const group=q.get('group')||'category',second=q.get('second')||'';
 if(!expenseGroups.includes(group as Group)||second&&(!expenseGroups.includes(second as Group)||group===second))
  throw new AccessError('بُعد گروه‌بندی گزارش معتبر نیست.',400);
 const {results}=await db.prepare(`WITH expenses AS (
  SELECT e.id,e.source_id,e.payload,e.state,f.data AS sourceData,j.state AS journalState,j.id AS journalId,
    COALESCE(json_extract(e.payload,'$.expenseDay'),json_extract(e.payload,'$.sourceDay'),e.occurred_day) AS reportDay
  FROM economic_events e LEFT JOIN flow_entities f ON f.id=e.source_id
  LEFT JOIN accounting_journals j ON j.event_id=e.id AND j.state<>'cancelled'
  WHERE e.kind='obligation_accrual' AND e.state IN ('pending','exception','posted')
    AND json_extract(e.payload,'$.expenseKind') IN ('bill','rent')
    AND (?='' OR json_extract(e.payload,'$.expenseKind')=?)
 )
 SELECT * FROM expenses WHERE reportDay BETWEEN ? AND ? ORDER BY reportDay,id LIMIT 5001`)
  .bind(kind,kind,from,to).all<ExpenseSource>();
 if(results.length>5000)throw new AccessError('برای گزارش هزینه بازهٔ کوتاه‌تری انتخاب کنید.',413);
 const groups=new Map<string,{labels:string[];amount:bigint;posted:bigint;count:number}>();
 let total=zero,posted=zero;
 const lines=results.map(row=>{
  const p=JSON.parse(row.payload),legacy=row.sourceData?JSON.parse(row.sourceData):{},context=p.expenseContext||legacy;
  const d=p.dimensions||{},expenseKind=p.expenseKind as ExpenseKind,utility=d.utility as keyof typeof utilityKinds;
  const category=expenseKind==='bill'?utilityKinds[utility]||expenseKinds.bill:expenseKinds.rent;
  const {year,month}=solarParts(row.reportDay);
  const location=context.location||'',party=context.party||'',center=obligationCenters[d.costCenter as keyof typeof obligationCenters]||'';
  const dimensions:Record<Group,{key:string;label:string}>={
   category:{key:expenseKind==='bill'?'bill:'+(utility||''):expenseKind,label:category},
   center:{key:d.costCenter||'',label:center||'مرکز نامشخص'},
   party:{key:p.partyId||party,label:party||'طرف حساب نامشخص'},
   location:{key:d.property||d.location||location,label:location||'محل نامشخص'},
   month:{key:year+'-'+month,label:formatMonth(row.reportDay)},
  };
  const chosen=[dimensions[group as Group],...(second?[dimensions[second as Group]]:[])];
  const key=JSON.stringify(chosen.map(part=>part.key));
  const amount=moneyMicro(p.amount),inLedger=row.journalState==='posted';
  const summary=groups.get(key)||{labels:chosen.map(part=>part.label),amount:zero,posted:zero,count:0};
  summary.amount+=amount;summary.count++;
  if(inLedger){summary.posted+=amount;posted+=amount;}
  total+=amount;groups.set(key,summary);
  return {id:row.id,caseId:row.source_id,day:row.reportDay,title:p.description,category,center,party,location,reference:context.reference||'',
   amount:p.amount,state:inLedger?'posted':row.journalState==='draft'?'draft':row.state==='exception'?'exception':'pending',journalId:row.journalId};
 });
 return {groups:[...groups.values()].map(({labels,amount,posted,count})=>({
  labels,amount:accountingText(amount),posted:accountingText(posted),count,
 })),total:accountingText(total),posted:accountingText(posted),unposted:accountingText(total-posted),
  count:lines.length,lines:lines.slice(0,100)};
}

type JournalLine={id:string;day:string;journalId:string;accountCode:string;accountTitle:string;parentCode:string|null;parentTitle:string|null;description:string;debit:string;credit:string};

function csvCell(value:string,text=false){
 const safe=text&&/^[\s]*[=+\-@\t\r\n]/.test(value)?"'"+value:value;
 return '"'+safe.replace(/"/g,'""')+'"';
}

export async function obligationJournalReport(u:Session,q:URLSearchParams){
 const {db,from,to,kind}=await reportAccess(u,q),asCsv=q.get('format')==='csv';
 const {results}=await db.prepare(`SELECT l.id,j.day,j.id AS journalId,a.code AS accountCode,a.title AS accountTitle,
  parent.code AS parentCode,parent.title AS parentTitle,l.description,l.debit,l.credit
  FROM accounting_journals j JOIN economic_events e ON j.event_id=e.id
  LEFT JOIN accounting_journals original ON original.id=j.reverses_id LEFT JOIN economic_events basis ON original.event_id=basis.id
  JOIN accounting_lines l ON l.journal_id=j.id JOIN accounting_accounts a ON a.id=l.account_id
  LEFT JOIN accounting_accounts parent ON parent.id=a.parent_id
  WHERE j.state='posted' AND j.day BETWEEN ? AND ?
    AND COALESCE(basis.kind,e.kind) IN ('obligation_accrual','obligation_payment')
    AND json_extract(COALESCE(basis.payload,e.payload),'$.expenseKind') IN ('bill','rent','rent_deposit','rent_refund','rent_deduction')
    AND (?='' OR json_extract(COALESCE(basis.payload,e.payload),'$.expenseKind')=? OR
     (?='rent' AND json_extract(COALESCE(basis.payload,e.payload),'$.expenseKind') IN ('rent_deposit','rent_refund','rent_deduction')))
  ORDER BY j.day,j.id,l.id LIMIT 10001`).bind(from,to,kind,kind,kind).all<JournalLine>();
 if(results.length>10000)throw new AccessError('برای خروجی دفتر روزنامه بازهٔ کوتاه‌تری انتخاب کنید.',413);
 let number=0,last='',debit=zero,credit=zero;
 const rows=results.map(row=>{
  if(last!==row.journalId){last=row.journalId;number++;}
  const dr=BigInt(row.debit),cr=BigInt(row.credit);
  debit+=dr;credit+=cr;
  return {...row,number,debit:accountingText(dr),credit:accountingText(cr)};
 });
 if(!asCsv)return {rows:rows.slice(0,100),count:rows.length,debit:accountingText(debit),credit:accountingText(credit)};
 const header=['ردیف','تاریخ','کد حساب کل','عنوان حساب کل','کد حساب معین','عنوان حساب معین','شرح','مبلغ بدهکار (ریال)','مبلغ بستانکار (ریال)'];
 const csv=[header.map(cell=>csvCell(cell)).join(','),...rows.map(row=>[
  csvCell(String(row.number)),csvCell(solarDateText(row.day)),csvCell(row.parentCode||'',true),csvCell(row.parentTitle||'',true),
  csvCell(row.accountCode,true),csvCell(row.accountTitle,true),csvCell(row.description,true),csvCell(row.debit),csvCell(row.credit),
 ].join(','))].join('\r\n');
 return new Response('\uFEFF'+csv+'\r\n',{headers:{'Content-Type':'text/csv; charset=utf-8',
  'Content-Disposition':'attachment; filename="obligation-journal-'+from+'-'+to+'.csv"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
