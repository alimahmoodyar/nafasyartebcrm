import {defaultDetailSources,defaultPostingAccounts,detailSlots,obligationAccountTemplates} from './accounting-contract';

const expenseKinds=['bill','rent','rent_deposit','rent_refund'];
export const systemObligationTemplate='treasury-bill-rent-v1';
export const missingPostingRule='قاعده فعال برای این رویداد تعریف نشده است.';

export function usesSystemObligationTemplate(kind:string,expenseKind:unknown){
 return kind==='obligation_accrual'&&(expenseKind==='bill'||expenseKind==='rent')||
  kind==='obligation_payment'&&typeof expenseKind==='string'&&expenseKinds.includes(expenseKind);
}

export function obligationChartInserts(db:D1Database,accounts:{code:string}[],builtInOnly=false){
 const codes=new Set(accounts.map(account=>account.code));
 return obligationAccountTemplates.filter(([code])=>!codes.has(code)&&
  (!builtInOnly||['1204','18','1801','24','2401','2402','54','5401','5402'].includes(code)))
  .map(([code,title,level,classification,parent,detail])=>db.prepare(`INSERT INTO accounting_accounts
   (id,code,title,parent_id,level,classification,details,active,revision)
   SELECT ?,?,?,id,?,?,?,1,1 FROM accounting_accounts WHERE code=? AND classification=? AND level=?
   ON CONFLICT(code) DO NOTHING`).bind('account:'+code,code,title,level,classification,
   JSON.stringify(detailSlots.map(i=>({kind:i===0?detail||null:null,required:i===0&&!!detail}))),
   parent,classification,level==='general'?'group':'general'));
}

export function builtInObligationRule(){
 return {id:null,template:systemObligationTemplate,data:{mode:'automatic',accounts:defaultPostingAccounts,details:defaultDetailSources}};
}

export function hasCompatibleObligationAccount(account:{id:string;code:string;title:string;classification:string;level:string}){
 if(account.id===defaultPostingAccounts.bank)return account.code==='1101'&&account.classification==='asset'&&account.level==='subsidiary';
 return obligationAccountTemplates.some(([code,title,level,classification])=>
  account.id==='account:'+code&&account.code===code&&account.title===title&&account.level===level&&account.classification===classification);
}
