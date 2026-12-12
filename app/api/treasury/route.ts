import {readFin} from '@/lib/finnotech-config';
import {finStatus,pollHistory,pollBill,pendingBill,testFinnotech} from '@/lib/finnotech';
import {drainAccountingQueue} from '@/lib/accounting';
import {scanTreasuryLoanCosts,treasuryLoanCostStatuses} from '@/lib/treasury-loan-accrual';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {treasuryRows,scopedTreasuryRows,treasuryRoles,treasuryView,treasuryHelp,applyTreasury,confirmImportedRentPayments,treasuryProfileTest,tFail} from '@/lib/treasury';
import {syncPurchaseTreasury} from '@/lib/purchase-treasury';
import {syncTreasuryTasks} from '@/lib/treasury-tasks';
import {obligationFormOptions,obligationStatuses,scanObligationAccruals} from '@/lib/treasury-obligations';
import {obligationItems,obligationMovements,obligationProgress,obligationTypes} from '@/lib/treasury-obligations-contract';
import {guaranteeRoles} from '@/lib/guarantees';
import {storage} from '@/lib/storage';
const json=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
export async function GET(request?:Request){try{
 const u=await requireAccess(),query=request?new URL(request.url).searchParams:null,test=query?.get('roleTest')==='true';
 const read=async()=>{
  let rows=await treasuryRows();const r=await treasuryRoles(u,rows);
  const option=query?.get('obligationOption');
  if(option&&!test){
   if(!r.treasury||!['party','contract'].includes(option))tFail('دسترسی اطلاعات پایه خزانه لازم است.',403);
   return json({choices:await obligationFormOptions(storage(),option,(query?.get('q')||'').trim().slice(0,120))});
  }
  if(!test){await syncPurchaseTreasury();rows=await treasuryRows();}const scoped=scopedTreasuryRows(rows,r,u.userId,u.isAdmin);
  if(test||query?.get('destinations')==='true')return json({accounts:r.treasury||r.manager?rows.filter(row=>row.type==='sales_receiving_account'):[],roles:{treasury:r.treasury,manager:r.manager},roleTest:test});
  const view=treasuryView(scoped,undefined,rows);
  const loanCosts=view.loans.length?(await treasuryLoanCostStatuses()).filter(cost=>view.loans.some(loan=>loan.id===cost.facility)):[];
  const obligationRecords=scoped.filter(record=>obligationTypes.includes(record.type));
  const allowGuarantees=(r.treasury||r.manager)&&(await guaranteeRoles(u,rows)).read;
  const guarantees=allowGuarantees?rows.filter(record=>record.type==='bank_guarantee').map(({id,revision,type,data})=>
   ({id,revision,type,data:{number:data.number,bank:data.bank,state:data.state,currency:data.currency,
    nextDue:data.nextDue||data.expiry||data.actionDeadline,nextAction:data.nextAction,direction:data.direction,
    hasLegacyActivity:(data.collateralReleases||[]).some((entry:any)=>!entry.movementId&&Number(entry.amount)>0)||
     (data.demands||[]).some((d:any)=>(d.receipts||[]).some((entry:any)=>!entry.movementId))}})):[];
  const visible=new Set([...obligationRecords,...guarantees].map(record=>record.id));
  const matches=new Set(rows.filter(r=>r.type==='treasury_statement').flatMap(r=>r.data.rows.filter((line:any)=>line.match).map((line:any)=>line.match.movementId)));
  for(const row of rows.filter(r=>r.type==='treasury_request'))for(const payment of row.data.bankConfirmedPayments||[])matches.add(payment.movementId);
  const obligationItemsView=rows.filter(record=>visible.has(record.id)).flatMap(record=>obligationItems(record,rows).map(item=>{
   const movements=obligationMovements(rows,item);
   return {...obligationProgress(rows,item),movementCount:movements.length,reconciled:movements.filter(m=>matches.has(m.id)).length};
  }));
  const statuses=visible.size?(await obligationStatuses(storage())).filter((status:any)=>visible.has(status.caseId)):[];
  const config=r.treasury?await readFin().catch(()=>null):null;
  const polls=config?await pollHistory(obligationRecords,config):{};
  const pending=Object.fromEntries(obligationRecords.filter(r=>polls[r.id]).map(r=>[r.id,pendingBill(r,polls[r.id],obligationRecords)]));
  return json({obligations:{polls,pending,fin:config?finStatus(config):r.treasury?{ready:false}:undefined,records:obligationRecords,items:obligationItemsView,guarantees,allowGuarantees,statuses},loanCosts,...view,sources:r.write?treasuryView(rows).sources:[],roles:{read:r.read,write:r.write,treasury:r.treasury,manager:r.manager,accountant:r.accountant,ceo:r.ceo},files:scoped.filter(r=>r.type==='treasury_file').map(r=>({id:r.id,caseId:r.data.caseId,filename:r.data.filename})),help:treasuryHelp,...(test?{roleTest:true}:{})});
 };
 return await (test?treasuryProfileTest(u,read):read());
}catch(e){return accessResponse(e)||Response.json({error:'دریافت خزانه ممکن نشد.'},{status:503});}}
export async function POST(request:Request){try{
 checkOrigin(request);const u=await requireAccess(),b=JSON.parse(new TextDecoder().decode(await boundedBody(request,800000)));
 if(b.roleTest===true)return json(await treasuryProfileTest(u,()=>applyTreasury(u,b)));
 if(b.mode==='bill_inquiry'||b.mode==='bill_test'){
  const rows=await treasuryRows(),roles=await treasuryRoles(u,rows);
  if(!roles.treasury||u.profileReview)tFail('دسترسی خزانه‌دار لازم است.',403);
  if(b.mode==='bill_test')return json({verified:await testFinnotech()});
  const sub=rows.find(r=>r.type==='treasury_subscription'&&r.id===b.subscriptionId&&r.revision===b.revision);
  if(!await pollBill(sub,rows,b.detail===true,u.userId))tFail('اشتراک و تنظیمات را بررسی کنید و پس از ۳۰ ثانیه دوباره تلاش کنید.',409);
  await syncTreasuryTasks().catch(()=>{});
  return json({checked:true});
 }
 const result=await applyTreasury(u,b);
 if(['statement','execute','rent_receipt','charge_payment'].includes(b.mode))await confirmImportedRentPayments(u).catch(()=>{});
 if(b.mode.startsWith('loan_')||b.mode==='execute')await scanTreasuryLoanCosts().catch(()=>{});
 if(b.mode.startsWith('obligation_')||b.mode==='execute')await scanObligationAccruals(treasuryRows).catch(()=>{});
 await drainAccountingQueue().catch(()=>{});let tasksPending=false;
 try{await syncTreasuryTasks();}catch{tasksPending=true;}
 return json({...result,tasksPending});
}catch(e){return accessResponse(e)||Response.json({error:'ثبت تأیید نشد؛ اطلاعات و نسخه را تازه کنید.'},{status:409});}}
