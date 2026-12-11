import {representativeBalances} from '@/lib/representative-balances';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {accountingProductCodePreview,accountingProductCodeWorkbook} from '@/lib/accounting-product-codes';
import {accountingWorkspace,accountingApply,accountingTrialBalance,accountingChoices,accountingLedger} from '@/lib/accounting';
import {obligationExpenseReport,obligationJournalReport} from '@/lib/accounting-obligation-reports';
export async function GET(request:Request){try{const u=await requireAccess(),q=new URL(request.url).searchParams;if(q.get('view')==='product-codes')return q.get('format')==='xlsx'?await accountingProductCodeWorkbook(u):await accountingProductCodePreview(u,q);const view=q.get('view');
 if(view==='obligation-expenses'||view==='obligation-journal'){
  const result=view==='obligation-expenses'?await obligationExpenseReport(u,q):await obligationJournalReport(u,q);
  return result instanceof Response?result:Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }
 const data=q.get('view')==='representative-balances'?await representativeBalances(u,q):q.get('view')==='choices'?await accountingChoices(u,q.get('kind')||'',q.get('query')||''):q.get('view')==='ledger'?await accountingLedger(u,q):q.get('view')==='trial'?await accountingTrialBalance(u,q.get('from')||'',q.get('to')||'',q.get('accountId')||'',q.get('detail')||''):await accountingWorkspace(u,q);return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});}catch(e){return accessResponse(e)||Response.json({error:'خواندن دفتر حسابداری ممکن نشد.'},{status:503});}}
export async function POST(request:Request){try{checkOrigin(request);const u=await requireAccess(),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,250000)));return Response.json(await accountingApply(u,b));}catch(e){return accessResponse(e)||Response.json({error:e instanceof Error?e.message:'ثبت حسابداری انجام نشد؛ نتیجه را بازخوانی کنید.'},{status:409});}}
