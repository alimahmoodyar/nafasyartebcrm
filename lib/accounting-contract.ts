import {accessPermissions,type Session} from './permissions';
import {moneyMicro,moneyText} from './costing';
export const accountingKinds={
 sale_opening:'انتقال مانده فروش',sale_receipt:'وصول وجه فروش',sale_apply:'تخصیص دریافت فروش',sale_unreceive:'برگشت وصول فروش',sale_unapply:'برگشت تخصیص فروش',
 sale_revenue:'شناسایی درآمد فروش تحویل‌شده',sale_credit:'اعتبار فروش برگشتی',
 repair_revenue:'درآمد صورت‌حساب تعمیرات',repair_receipt:'دریافت وجه تعمیرات',
 sms_purchase:'خرید اعتبار پیامک',sms_consumption:'هزینه مصرف ماهانه پیامک',obligation_accrual:'شناسایی هزینه قبوض و اجاره',obligation_payment:'گردش مالی تعهدات',loan_draw:'دریافت تسهیلات بانکی',loan_cost:'شناسایی مخارج تأمین مالی تسهیلات',loan_payment:'بازپرداخت قسط تسهیلات',payroll_accrual:'شناسایی بدهی حقوق و دستمزد',payroll_payment:'پرداخت حقوق تطبیق‌شده',inventory_reclassification:'انتقال بهای موجودی و مصرف',reversal:'برگشت اثر حسابداری',purchase_advance:'پیش‌پرداخت خرید',purchase_advance_recovery:'بازیافت پیش‌پرداخت خرید',purchase_credit_offset:'تهاتر طلب برگشت با بدهی خرید',purchase_receipt:'دریافت دارای ارزش',purchase_invoice:'شناسایی فاکتور خرید',purchase_allocation:'تخصیص پیش‌پرداخت',purchase_payment:'پرداخت فاکتور',purchase_variance:'تعدیل ارزش خرید',purchase_return:'برگشت خرید',purchase_exchange:'دریافت جایگزین',purchase_refund:'دریافت وجه برگشت'} as const;
export type AccountingKind=keyof typeof accountingKinds;
export const guaranteeRuleKind='guarantee_payment';
const guaranteeExpenseKinds=['guarantee_fee','guarantee_deposit','guarantee_refund','guarantee_claim'];
export const accountingRuleKinds:Record<string,string>=Object.fromEntries([
 ...Object.entries(accountingKinds).filter(([kind])=>!['reversal','obligation_accrual','obligation_payment'].includes(kind)),
 [guaranteeRuleKind,'گردش مالی ضمانت‌نامه'],
]);
export function ruleEventKind(kind:string){
 return kind===guaranteeRuleKind?'obligation_payment':kind;
}
export function matchesPostingRule(kind:string,event:{kind:string;payload?:{expenseKind?:unknown}}){
 return event.kind===ruleEventKind(kind)&&(kind!==guaranteeRuleKind||
  typeof event.payload?.expenseKind==='string'&&guaranteeExpenseKinds.includes(event.payload.expenseKind));
}

export function accountingRoles(u:Session){const p=accessPermissions(u.permissions),internal=!p.salesAgentId&&!p.serviceAgentId&&!p.hospitalCenterId&&!p.salesRoles?.includes('agent')&&!p.serviceRoles?.includes('agent'),roles=p.roleAssignment?.roles||[],has=(a:string[])=>roles.some(r=>a.includes(r));return {read:internal&&(u.isAdmin||has(['finance','finance_director','accounting_head','warehouse_finance'])||p.financialRead?.includes('accounting')===true),write:internal&&(u.isAdmin||has(['finance','finance_director','accounting_head'])||p.financialWrite?.includes('accounting')===true),configure:internal&&(u.isAdmin||has(['finance_director'])||u.profileReview?.id==='finance-director'&&p.financialWrite?.includes('accounting')===true)};}
export const accountingMoney=(v:unknown)=>{const n=moneyMicro(v);if(n>BigInt('999999999999999999'))throw Error('مبلغ هر ردیف از سقف دقت ثبت حسابداری بیشتر است.');return n;};
export const accountingText=moneyText;
export function formatAccountingAmount(value:string){if(!/^-?\d+(\.\d{1,6})?$/.test(String(value)))return '—';const [integer,fraction]=String(value).split('.');return BigInt(integer).toLocaleString('fa-IR')+(fraction?'٫'+fraction.replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[Number(d)]):'');}
export const detailSlots=[0,1,2,3,4] as const;
export const validDetailArray=(value:unknown):value is any[]=>Array.isArray(value)&&value.length>=3&&value.length<=detailSlots.length;
export type PostingLine={accountId:string;debit:string;credit:string;details:(string|null)[];dimensions:Record<string,string>;description?:string};
export function validatePosting(lines:PostingLine[],accounts:any[]){if(!Array.isArray(lines)||lines.length<2||lines.length>100)throw Error('سند باید ۲ تا ۱۰۰ ردیف داشته باشد.');let dr=BigInt(0),cr=BigInt(0);for(const l of lines){const a=accounts.find(a=>a.id===l.accountId);if(!a||!a.active||a.level!=='subsidiary')throw Error('معین فعال برای هر ردیف لازم است.');const d=accountingMoney(l.debit),c=accountingMoney(l.credit);if((d===BigInt(0))===(c===BigInt(0)))throw Error('هر ردیف فقط یک سمت مثبت داشته باشد.');if(!validDetailArray(l.details))throw Error('تا پنج جایگاه تفصیل مجاز است؛ جایگاه نامرتبط خالی باشد.');const schema=typeof a.details==='string'?JSON.parse(a.details):a.details;for(const i of detailSlots){if(schema[i]?.required&&!l.details[i])throw Error('تفصیل اجباری '+a.title+' تکمیل نیست.');if(l.details[i]&&!schema[i]?.kind)throw Error('تفصیل برای این معین مجاز نیست.');if(l.details[i]&&typeof l.details[i]!=='string')throw Error('شناسه تفصیل معتبر نیست.');}if(!l.dimensions||Object.values(l.dimensions).some(v=>typeof v!=='string'||v.length>300))throw Error('ابعاد معتبر لازم است.');dr+=d;cr+=c;}if(dr!==cr||dr===BigInt(0))throw Error('جمع بدهکار و بستانکار سند برابر نیست.');if(dr>BigInt('9000000000000000000'))throw Error('جمع سند از سقف دقت بیشتر است؛ سند را تفکیک کنید.');return {debit:dr.toString(),credit:cr.toString()};}
export function allocationDifference(before:{kind:string;amount:string;dimensions:Record<string,string>}[],after:{kind:string;amount:string;dimensions:Record<string,string>}[]){
 const values=new Map<string,{kind:string;amount:bigint;dimensions:Record<string,string>}>();
 for(const [rows,sign]of [[before,-1],[after,1]] as const)for(const row of rows){const dimensions=Object.fromEntries(Object.entries(row.dimensions||{}).sort(([a],[b])=>a.localeCompare(b))),key=row.kind+':'+JSON.stringify(dimensions),value=values.get(key)||{kind:row.kind,amount:BigInt(0),dimensions};value.amount+=BigInt(sign)*accountingMoney(row.amount);values.set(key,value);}
 return Array.from(values.values()).filter(v=>v.amount!==BigInt(0)).map(v=>({kind:v.kind,amount:accountingText(v.amount<BigInt(0)?-v.amount:v.amount),side:v.amount<BigInt(0)?'credit':'debit',dimensions:v.dimensions}));
}
export const obligationAccountTemplates=[
 ['1204','پیش‌پرداخت قبوض و اجاره','subsidiary','asset','12','party'],
 ['18','سپرده‌های پرداختی','general','asset','1'],['1801','ودیعه اجاره','subsidiary','asset','18','party'],['1802','سپرده ضمانت‌نامه','subsidiary','asset','18',''],
 ['24','بدهی تعهدات مالی','general','liability','2'],['2401','قبوض پرداختنی','subsidiary','liability','24','party'],['2402','اجاره پرداختنی','subsidiary','liability','24','party'],['2403','وصول ضمانت‌نامه در انتظار تعیین تکلیف','subsidiary','liability','24',''],
 ['54','هزینه قبوض و اجاره','general','expense','5'],['5401','هزینه قبوض','subsidiary','expense','54',''],['5402','هزینه اجاره','subsidiary','expense','54',''],['5403','کسورات ودیعه اجاره','subsidiary','expense','54',''],['5303','کارمزد ضمانت‌نامه بانکی','subsidiary','expense','53',''],
] as const;
export const operatingAccountTemplates=[
 ['1102','صندوق فروش','subsidiary','asset','11'],
 ['1904','وصول فروش در انتظار تطبیق بانک','subsidiary','asset','19','party'],
 ['1905','واسط انتقال مانده فروش','subsidiary','asset','19','party'],
 ['2406','پیش‌دریافت خریداران','subsidiary','liability','24','party'],
 ['1205','پیش‌پرداخت اعتبار پیامک','subsidiary','asset','12'],
 ['19','مطالبات و دریافت‌های عملیاتی','general','asset','1'],
 ['1901','مطالبات فروش','subsidiary','asset','19','party'],
 ['1902','مطالبات تعمیرات','subsidiary','asset','19'],
 ['1903','دریافت تعمیرات در انتظار تطبیق','subsidiary','asset','19'],
 ['2404','خرید اعتبار پیامک در انتظار تطبیق','subsidiary','liability','24'],
 ['2405','مبلغ قابل استرداد فروش','subsidiary','liability','24','party'],
 ['4102','برگشت و تخفیفات فروش','subsidiary','income','41','party'],
 ['42','درآمد خدمات','general','income','4'],
 ['4201','درآمد قطعات تعمیرات','subsidiary','income','42'],
 ['4202','درآمد اجرت تعمیرات','subsidiary','income','42'],
 ['55','هزینه ارتباطات','general','expense','5'],
 ['5501','هزینه پیامک','subsidiary','expense','55'],
] as const;
export const accountingAccountTemplates=[
 ['1','دارایی','group','asset',''],['11','نقد و بانک','general','asset','1'],['1101','حساب‌های بانکی','subsidiary','asset','11','bank'],
 ['12','پیش‌پرداخت','general','asset','1'],['1201','پیش‌پرداخت تأمین‌کنندگان','subsidiary','asset','12','party'],
 ['13','موجودی','general','asset','1'],['1301','مواد و قطعات','subsidiary','asset','13',''],['1302','تولید در جریان','subsidiary','asset','13',''],['1303','محصول نهایی','subsidiary','asset','13',''],
 ['15','مالیات قابل بازیافت','general','asset','1'],['1501','مالیات خرید قابل بازیافت','subsidiary','asset','15',''],
 ['14','مطالبات و حقوق تعویض','general','asset','1'],['1401','حق دریافت کالای جایگزین','subsidiary','asset','14','party'],['1402','مطالبات برگشت خرید','subsidiary','asset','14','party'],
 ['17','دارایی در جریان تکمیل','general','asset','1'],['1701','مخارج تأمین مالی دارایی در جریان تکمیل','subsidiary','asset','17',''],
 ['3','حقوق مالکانه','group','equity',''],['31','سرمایه و نتایج انباشته','general','equity','3'],['3101','سرمایه','subsidiary','equity','31',''],['3102','سود و زیان انباشته','subsidiary','equity','31',''],
 ['4','درآمد','group','income',''],['41','درآمد فروش','general','income','4'],['4101','فروش کالا','subsidiary','income','41','party'],
 ['2','بدهی','group','liability',''],['21','بدهی خرید','general','liability','2'],['2101','حساب پرداختنی تأمین‌کننده','subsidiary','liability','21','party'],['2102','دریافت فاقد فاکتور','subsidiary','liability','21','party'],
 ['23','بدهی تسهیلات بانکی','general','liability','2'],['2301','اصل تسهیلات بانکی','subsidiary','liability','23',''],['2302','سود و کارمزد تسهیلات پرداختنی','subsidiary','liability','23',''],
 ['5','هزینه','group','expense',''],['51','بهای مصرف','general','expense','5'],['5101','بهای کالای فروخته‌شده','subsidiary','expense','51',''],['5102','سایر مصرف‌های مستند','subsidiary','expense','51',''],
 ['53','هزینه‌های مالی','general','expense','5'],['5301','سود تسهیلات بانکی','subsidiary','expense','53',''],['5302','کارمزد تسهیلات بانکی','subsidiary','expense','53',''],
 ['52','هزینه پرسنلی','general','expense','5'],['5201','حقوق و بیمه سهم شرکت','subsidiary','expense','52',''],
 ['22','بدهی پرسنلی','general','liability','2'],['2201','حقوق پرداختنی','subsidiary','liability','22','employee'],['2202','بیمه پرداختنی','subsidiary','liability','22',''],['2203','مالیات حقوق پرداختنی','subsidiary','liability','22',''],['2204','سایر کسور پرداختنی حقوق','subsidiary','liability','22',''],
 ['16','مطالبات پرسنلی','general','asset','1'],['1601','مساعده و وام پرسنل','subsidiary','asset','16','employee'],
 ...obligationAccountTemplates,...operatingAccountTemplates,
] as const;
const obligationAccounts={obligationPrepaid:'account:1204',billExpense:'account:5401',rentExpense:'account:5402',rentDeduction:'account:5403',
 billPayable:'account:2401',rentPayable:'account:2402',rentDeposit:'account:1801',guaranteeDeposit:'account:1802',guaranteeFee:'account:5303',guaranteeClearing:'account:2403'};
const operatingAccounts={salesCash:'account:1102',salesClearing:'account:1904',salesOpening:'account:1905',salesAdvance:'account:2406',salesReceivable:'account:1901',salesRevenue:'account:4101',salesReturns:'account:4102',salesRefundPayable:'account:2405',
 repairReceivable:'account:1902',repairClearing:'account:1903',repairPartsRevenue:'account:4201',repairLaborRevenue:'account:4202',
 smsPrepaid:'account:1205',smsClearing:'account:2404',smsExpense:'account:5501'};
export const defaultPostingAccounts={...obligationAccounts,...operatingAccounts,loanPrincipal:'account:2301',loanCostPayable:'account:2302',loanInterest:'account:5301',loanFee:'account:5302',loanAsset:'account:1701',payrollExpense:'account:5201',salaryPayable:'account:2201',insurancePayable:'account:2202',salaryTaxPayable:'account:2203',staffReceivable:'account:1601',deductionPayable:'account:2204',bank:'account:1101',advance:'account:1201',inventory:'account:1301',wip:'account:1302',finished:'account:1303',replacement:'account:1401',claim:'account:1402',payable:'account:2101',grni:'account:2102',cogs:'account:5101',expense:'account:5102',tax:'account:1501',returnDifference:'account:5102'};
const operatingPostingKeys:Record<string,string[]>={
 sale_opening:['salesOpening','salesAdvance','salesReceivable'],
 sale_receipt:['bank','salesCash','salesClearing','salesAdvance'],sale_unreceive:['bank','salesCash','salesClearing','salesAdvance'],
 sale_apply:['salesAdvance','salesReceivable'],sale_unapply:['salesAdvance','salesReceivable'],
 sale_revenue:['salesReceivable','salesRevenue'],sale_credit:['salesReceivable','salesReturns','salesRefundPayable'],
 repair_revenue:['repairReceivable','repairPartsRevenue','repairLaborRevenue'],
 repair_receipt:['repairReceivable','repairClearing'],
 sms_purchase:['smsPrepaid','smsClearing'],sms_consumption:['smsExpense','smsPrepaid'],
};
const payrollPostingKeys=['payrollExpense','salaryPayable','insurancePayable','salaryTaxPayable','staffReceivable','deductionPayable'];
export function postingAccountKeys(kind:string){
 if(Object.hasOwn(operatingPostingKeys,kind))return operatingPostingKeys[kind];
 if(kind===guaranteeRuleKind)return ['bank','guaranteeDeposit','guaranteeFee','guaranteeClearing'];
 if(kind==='obligation_accrual')return ['billExpense','rentExpense','obligationPrepaid','billPayable','rentPayable'];
 if(kind==='obligation_payment')return ['bank','obligationPrepaid','billPayable','rentPayable','rentDeposit','guaranteeDeposit','guaranteeFee','guaranteeClearing'];
 if(kind==='loan_draw')return ['bank','loanPrincipal','loanFee'];if(kind==='loan_cost')return ['loanInterest','loanFee','loanAsset','loanCostPayable'];if(kind==='loan_payment')return ['loanPrincipal','loanCostPayable','bank'];return kind==='payroll_accrual'?payrollPostingKeys:kind==='payroll_payment'?['salaryPayable','bank']:Object.keys(defaultPostingAccounts).filter(k=>!payrollPostingKeys.includes(k)&&!k.startsWith('loan')&&!Object.hasOwn(obligationAccounts,k)&&!Object.hasOwn(operatingAccounts,k));}
export const detailSources:Record<string,string>={partyId:'party',bankId:'bank',projectId:'project',contractId:'contract',employeeId:'employee',assetId:'asset'};
export const defaultDetailSources:Record<string,(string|null)[]>={salesOpening:['partyId',null,null],salesAdvance:['partyId',null,null],salesClearing:['partyId',null,null],salesReceivable:['partyId',null,null],salesRevenue:['partyId',null,null],salesReturns:['partyId',null,null],salesRefundPayable:['partyId',null,null],obligationPrepaid:['partyId',null,null],billPayable:['partyId',null,null],rentPayable:['partyId',null,null],rentDeposit:['partyId',null,null],salaryPayable:['employeeId',null,null],staffReceivable:['employeeId',null,null],bank:['bankId',null,null],advance:['partyId',null,null],replacement:['partyId',null,null],claim:['partyId',null,null],payable:['partyId',null,null],grni:['partyId',null,null]};
export function accountingDimensions(payload:any):Record<string,string>{
 const sourceDimensions:Record<string,string>={};
 for(const [field,dimension] of Object.entries({partyId:'party',bankId:'bankAccount',employeeId:'employee',
  projectId:'project',contractId:'contract',assetId:'asset',documentId:'document'})){
  if(typeof payload[field]==='string'&&payload[field])sourceDimensions[dimension]=payload[field];
 }
 return {...sourceDimensions,...payload.dimensions};
}
export function eventLines(kind:AccountingKind,p:any,m:Record<string,string>,mapping:Record<string,(string|null)[]>=defaultDetailSources):PostingLine[]{
 if(p.normalizationIssue)throw Error(p.normalizationIssue);if(p.currency!=='IRR')throw Error('رویداد ارزی نیازمند نگاشت و نرخ مصوب حسابداری است.');if(!p.partyId&&!kind.startsWith('loan_')&&!kind.startsWith('obligation_')&&!kind.startsWith('repair_')&&!kind.startsWith('sms_'))throw Error('هویت طرف حساب معتبر نیست.');const lines:PostingLine[]=[];
 const sourceDimensions=accountingDimensions(p);
 const add=(key:string,amount:string,side:'debit'|'credit',dimensions:Record<string,string>={})=>{if(accountingMoney(amount)===BigInt(0))return;const sources=mapping[key]||[null,null,null];if(!validDetailArray(sources)||sources.some(source=>source&&!detailSources[source]))throw Error('منبع تفصیل قاعده معتبر نیست.');const details=detailSlots.map(i=>{const source=sources[i];return source?(p[source]||p.dimensions?.[source.replace(/Id$/,'')]||null):null;});if(key==='bank'&&!p.bankId)throw Error('حساب بانک مبدأ مشخص نیست.');lines.push({accountId:m[key],debit:side==='debit'?amount:'0',credit:side==='credit'?amount:'0',details,dimensions:{...sourceDimensions,...dimensions},description:p.description||''});};
 const pair=(debit:string,credit:string,amount=p.amount)=>{accountingMoney(amount);add(debit,amount,'debit');add(credit,amount,'credit');};
 if(kind==='sale_opening'){
  if(p.side==='debt')pair('salesReceivable','salesOpening');else pair('salesOpening','salesAdvance');
 }else if(kind==='sale_receipt'||kind==='sale_unreceive'){
  const source=p.bankId?'bank':p.method==='cash'?'salesCash':'salesClearing';
  if(kind==='sale_receipt')pair(source,'salesAdvance');else pair('salesAdvance',source);
 }else if(kind==='sale_apply')pair('salesAdvance','salesReceivable');
 else if(kind==='sale_unapply')pair('salesReceivable','salesAdvance');
 else if(kind==='sale_revenue')pair('salesReceivable','salesRevenue');
 else if(kind==='sale_credit'){
  if(accountingMoney(p.offset)+accountingMoney(p.payable)!==accountingMoney(p.amount))throw Error('مبلغ اعتبار فروش متوازن نیست.');
  add('salesReturns',p.amount,'debit');
  if(Array.isArray(p.allocations)){
   const allocated=p.allocations.reduce((sum:bigint,line:any)=>sum+accountingMoney(line.amount),BigInt(0));
   if(allocated!==accountingMoney(p.offset))throw Error('تهاتر مرجوعی با مانده فاکتورها تطبیق ندارد.');
   for(const line of p.allocations)add('salesReceivable',line.amount,'credit',{invoice:line.invoiceId,installment:line.installmentId});
  }else add('salesReceivable',p.offset,'credit');
  add('salesRefundPayable',p.payable,'credit');
 }
 else if(kind==='repair_revenue'){
  if(accountingMoney(p.parts)+accountingMoney(p.labor)!==accountingMoney(p.amount))throw Error('ریز صورت‌حساب تعمیر متوازن نیست.');
  add('repairReceivable',p.amount,'debit');
  add('repairPartsRevenue',p.parts,'credit');
  add('repairLaborRevenue',p.labor,'credit');
 }else if(kind==='repair_receipt')pair('repairClearing','repairReceivable');
 else if(kind==='sms_purchase')pair('smsPrepaid','smsClearing');
 else if(kind==='sms_consumption')pair('smsExpense','smsPrepaid');
 else if(kind==='obligation_accrual'){
  const billByLocation=p.expenseKind==='bill'&&p.dimensions?.subscription&&p.dimensions?.location;
  if(!['bill','rent'].includes(p.expenseKind)||(!p.partyId&&!billByLocation))throw Error('مبنای شناسایی هزینه یا تفصیل طرف حساب معتبر نیست.');
  const prepaid=accountingMoney(p.prepaid),total=accountingMoney(p.amount);
  if(prepaid>total)throw Error('پیش‌پرداخت بیشتر از هزینه دوره است.');
  const key=p.expenseKind==='bill'?'bill':'rent';
  add(key+'Expense',p.amount,'debit');
  add('obligationPrepaid',p.prepaid,'credit');
  add(key+'Payable',accountingText(total-prepaid),'credit');
 }else if(kind==='obligation_payment'){
  switch(p.expenseKind){
   case 'bill': case 'rent':
    if(!p.partyId&&!(p.expenseKind==='bill'&&p.dimensions?.subscription&&p.dimensions?.location))
     throw Error('مبنای پرداخت قبض یا تفصیل طرف حساب معتبر نیست.');
    pair(p.prepaid?'obligationPrepaid':p.expenseKind+'Payable','bank');break;
   case 'rent_deposit': pair('rentDeposit','bank');break;
   case 'rent_deduction': pair('rentDeduction','rentDeposit');break;
   case 'rent_refund': pair('bank','rentDeposit');break;
   case 'guarantee_fee': pair('guaranteeFee','bank');break;
   case 'guarantee_deposit': pair('guaranteeDeposit','bank');break;
   case 'guarantee_refund': pair('bank','guaranteeDeposit');break;
   case 'guarantee_claim': pair('bank','guaranteeClearing');break;
   default: throw Error('نوع گردش تعهد مالی معتبر نیست.');
  }
 }else if(kind==='loan_draw'){
  add('bank',p.amount,'debit');add('loanFee',p.fee,'debit');add('loanPrincipal',p.principal,'credit');
 }else if(kind==='loan_cost'){
  const interest=accountingMoney(p.interest),fee=accountingMoney(p.fee);
  const capitalInterest=accountingMoney(p.capitalizedInterest),capitalFee=accountingMoney(p.capitalizedFee);
  if(capitalInterest>interest||capitalFee>fee)throw Error('مبلغ قابل انتساب به دارایی از مخارج این دوره بیشتر است.');
  add('loanInterest',accountingText(interest-capitalInterest),'debit');
  add('loanFee',accountingText(fee-capitalFee),'debit');
  add('loanAsset',accountingText(capitalInterest+capitalFee),'debit');
  add('loanCostPayable',accountingText(interest+fee),'credit');
 }else if(kind==='loan_payment'){
  add('loanPrincipal',p.principal,'debit');
  add('loanCostPayable',accountingText(accountingMoney(p.interest)+accountingMoney(p.fee)),'debit');
  add('bank',p.amount,'credit');
 }else if(kind==='payroll_accrual'){const employer=accountingMoney(p.employerInsurance)+accountingMoney(p.unemployment);add('payrollExpense',accountingText(accountingMoney(p.gross)+employer),'debit');add('salaryPayable',p.net,'credit');add('insurancePayable',accountingText(accountingMoney(p.insurance)+employer),'credit');add('salaryTaxPayable',p.tax,'credit');add('staffReceivable',p.loanTotal,'credit');add('deductionPayable',p.otherDeduction,'credit');}
 else if(kind==='payroll_payment')pair('salaryPayable','bank');
 else if(kind==='purchase_advance')pair('advance','bank');else if(kind==='purchase_advance_recovery')pair('claim','advance');else if(kind==='purchase_credit_offset')pair('payable','claim');
 else if(kind==='purchase_payment')pair('payable','bank');
 else if(kind==='purchase_allocation')pair('payable','advance');
 else if(kind==='purchase_receipt'){if(p.ownershipConfirmed!==true||!['provisional','final'].includes(p.valueStatus))throw Error('تعلق کالا یا مبنای ارزش دریافت تأیید نشده است.');pair('inventory','grni');}
 else if(kind==='inventory_reclassification'){if(!p.changes?.length)throw Error('انتقال ارزش بدون مبلغ تغییریافته سند ندارد.');for(const c of p.changes){if(!['inventory','wip','finished','cogs','expense'].includes(c.kind)||!['debit','credit'].includes(c.side))throw Error('مقصد انتقال ارزش معتبر نیست.');add(c.kind,c.amount,c.side,c.dimensions);}}
 else if(kind==='purchase_invoice'){if(!p.receipts?.length)throw Error('مبنای تطبیق دریافت و فاکتور لازم است.');for(const r of p.receipts){add('grni',r.amount,'debit');for(const c of allocationDifference(r.positionBefore||[{kind:'inventory',amount:r.amount,dimensions:{}}],r.baselineAllocations||[{kind:'inventory',amount:r.amount,dimensions:{}}]))add(c.kind,c.amount,c.side as 'debit'|'credit',c.dimensions);if(r.varianceChanges)for(const c of r.varianceChanges)add(c.kind==='derecognized'?'expense':c.kind,c.amount,c.side as 'debit'|'credit',c.dimensions);else for(const a of r.allocations||[])add(a.kind,a.amount,r.decrease?'credit':'debit',a.dimensions);}add('tax',p.recoverableTax||'0','debit');add('payable',p.amount||accountingText((p.receipts||[]).reduce((n:bigint,r:any)=>n+accountingMoney(r.amount),BigInt(0))),'credit');}
 else if(kind==='purchase_variance'&&p.changes){let net=BigInt(0);for(const c of p.changes){if(!['inventory','wip','finished','cogs','expense','tax'].includes(c.kind)||!['debit','credit'].includes(c.side))throw Error('مقصد تعدیل معتبر نیست.');const amount=accountingMoney(c.amount);net+=(c.side==='debit'?BigInt(1):BigInt(-1))*amount;add(c.kind,c.amount,c.side,c.dimensions);}const expected=(p.decrease?BigInt(-1):BigInt(1))*accountingMoney(p.amount);if(net!==expected)throw Error('اثر تعدیل ارزش و مالیات با تغییر مبلغ بدهی برابر نیست.');add('payable',p.amount,p.decrease?'debit':'credit');}
 else if(kind==='purchase_variance'){if(!Array.isArray(p.allocations)||!p.allocations.length)throw Error('تبار تخصیص تعدیل کامل نیست.');const expected=accountingMoney(p.amount),sum=p.allocations.reduce((n:bigint,a:any)=>n+accountingMoney(a.amount),BigInt(0));if(sum!==expected)throw Error('جمع مقصدهای تعدیل با اختلاف برابر نیست.');for(const a of p.allocations){if(!['inventory','wip','finished','cogs','expense'].includes(a.kind))throw Error('مقصد تعدیل معتبر نیست.');add(a.kind,a.amount,p.decrease?'credit':'debit',a.dimensions||p.dimensions||{});}add(p.counterAccount||'payable',p.amount,p.decrease?'debit':'credit');}
 else if(kind==='purchase_return'){const carrying=accountingMoney(p.amount),credit=accountingMoney(p.creditAmount||p.amount),tax=accountingMoney(p.taxAmount||'0');if(tax>BigInt(0))add('tax',accountingText(tax),'credit');if(p.inventoryCredits){const total=p.inventoryCredits.reduce((n:bigint,c:any)=>n+accountingMoney(c.amount),BigInt(0));if(total!==carrying)throw Error('جمع ارزش خارج‌شده با مبلغ برگشت برابر نیست.');for(const c of p.inventoryCredits)add('inventory',c.amount,'credit',c.dimensions);}else add('inventory',p.amount,'credit');for(const c of p.financialChanges||[]){if(!['inventory','wip','finished','cogs','expense'].includes(c.kind))throw Error('انتقال بهای پیش از برگشت نیازمند رسیدگی است.');add(c.kind,c.amount,c.side,c.dimensions);}if(p.disposition==='replacement')add('replacement',accountingText(credit),'debit');else if(p.beforeInvoice)add('grni',accountingText(credit),'debit');else{add('payable',p.payableCredit||accountingText(credit+tax),'debit');add('claim',p.claimAmount||'0','debit');}if(carrying>credit)add('returnDifference',accountingText(carrying-credit),'debit');if(credit>carrying)add('returnDifference',accountingText(credit-carrying),'credit');}
 else if(kind==='purchase_exchange'){if(p.ownershipConfirmed===false)throw Error('مبنای انتقال کنترل کالای جایگزین نیازمند بررسی مالی است.');const a=accountingMoney(p.amount),credit=accountingMoney(p.creditAmount);add('inventory',p.amount,'debit');add('replacement',p.creditAmount,'credit');if(a>credit)add('payable',accountingText(a-credit),'credit');if(a<credit){if(!p.creditAccepted)throw Error('اعتبار مابه‌التفاوت تأیید نشده است.');const available=p.payableCredit===undefined?credit-a:accountingMoney(p.payableCredit);if(available>credit-a)throw Error('اعتبار تخصیص‌یافته از اختلاف بیشتر است.');add('payable',accountingText(available),'debit');add('claim',accountingText(credit-a-available),'debit');}}
 else if(kind==='purchase_refund')pair('bank','claim');
 return lines;
}
