import {accountingAccountTemplates,accountingKinds,defaultDetailSources,defaultPostingAccounts,detailSlots,guaranteeRuleKind,matchesPostingRule,obligationAccountTemplates,operatingAccountTemplates} from './accounting-contract';

const expenseKinds=['bill','rent','rent_deposit','rent_refund','rent_deduction'];
const systemObligationTemplate='treasury-bill-rent-v1';
export const missingPostingRule='قاعده فعال برای این رویداد تعریف نشده است.';

export function standardAccountDetails(code:string,detail?:string){
 return detailSlots.map(i=>({kind:i===0?detail||null:null,required:i===0&&!!detail&&!['1204','2401'].includes(code)}));
}

function usesSystemObligationTemplate(kind:string,expenseKind:unknown){
 return kind==='obligation_accrual'&&(expenseKind==='bill'||expenseKind==='rent')||
  kind==='obligation_payment'&&typeof expenseKind==='string'&&expenseKinds.includes(expenseKind);
}

export function standardChartInserts(db:D1Database,accounts:{code:string}[],template?:string){
 const codes=new Set(accounts.map(account=>account.code));
 const templates=template==='accounting-operating-v1'?[...obligationAccountTemplates.filter(([code])=>code==='24'),...operatingAccountTemplates]:obligationAccountTemplates;
 return templates.filter(([code])=>!codes.has(code)&&
  (!template||template==='accounting-operating-v1'||(template===systemObligationTemplate?
   ['1204','18','1801','24','2401','2402','54','5401','5402','5403'].includes(code):
   ['18','1802','24','2403','5303'].includes(code))))
  .map(([code,title,level,classification,parent,detail])=>db.prepare(`INSERT INTO accounting_accounts
   (id,code,title,parent_id,level,classification,details,active,revision)
   SELECT ?,?,?,id,?,?,?,1,1 FROM accounting_accounts WHERE code=? AND classification=? AND level=?
   ON CONFLICT(code) DO NOTHING`).bind('account:'+code,code,title,level,classification,
   JSON.stringify(standardAccountDetails(code,detail)),
   parent,classification,level==='general'?'group':'general'));
}

export function standardPostingRule(kind:string,expenseKind:unknown){
 if(!Object.hasOwn(accountingKinds,kind)||kind==='reversal')return null;
 let template='accounting-standard-v1';
 if(usesSystemObligationTemplate(kind,expenseKind))template=systemObligationTemplate;
 else if(matchesPostingRule(guaranteeRuleKind,{kind,payload:{expenseKind}}))template='treasury-guarantee-v1';
 else if(kind.startsWith('loan_'))template='treasury-loan-v1';
 else if(kind.startsWith('obligation_'))return null;
 else if(/^(sale|repair|sms)_/.test(kind))template='accounting-operating-v1';
 return {id:null,template,data:{mode:template.startsWith('accounting-')?'draft':'automatic',
  accounts:defaultPostingAccounts,details:defaultDetailSources}};
}

export function needsStandardChartAccounts(template:string){
 return template===systemObligationTemplate||template==='treasury-guarantee-v1'||template==='accounting-operating-v1';
}

export function hasCompatibleStandardAccount(account:{id:string;code:string;title:string;classification:string;level:string;parent_id:string}){
 return accountingAccountTemplates.some(([code,title,level,classification,parent])=>
  account.id==='account:'+code&&account.code===code&&account.title===title&&account.level===level&&
  account.classification===classification&&account.parent_id==='account:'+parent);
}
