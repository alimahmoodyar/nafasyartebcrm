import {economicStatements} from './economic-events';
import {storage} from './storage';
import {trainingContext} from './training-context';
import {treasuryRows,tToday} from './treasury';
import {loanAccrualId,loanCost,type LoanInstallment} from './treasury-loan-contract';

export async function scanTreasuryLoanCosts(today=tToday()){
 if(trainingContext.getStore())return;
 const db=storage();
 if(!await db.prepare("SELECT id FROM flow_entities WHERE type='treasury_loan' AND json_extract(data,'$.state')='active' LIMIT 1").first())return;
 const rows=await treasuryRows();
 const existing=new Set((await db.prepare("SELECT id FROM economic_events WHERE kind='loan_cost'").all<{id:string}>()).results.map(row=>row.id));
 const due=rows.filter(row=>row.type==='treasury_loan'&&row.data.state==='active').flatMap(facility=>{
  const firstDraw=rows.filter(row=>row.type==='treasury_movement'&&row.data.loan?.id===facility.id&&row.data.loan.kind==='draw')
   .map(row=>row.data.day as string).sort()[0];
  if(!firstDraw)return [];
  return (facility.data.installments as LoanInstallment[]).flatMap(item=>{
   const eventId=loanAccrualId(facility.id,item.id);
   return item.accrualDay<=today&&item.accrualDay>=firstDraw&&loanCost(item)>BigInt(0)&&!existing.has(eventId)?[{facility,item,eventId}]:[];
  });
 }).sort((a,b)=>a.item.accrualDay.localeCompare(b.item.accrualDay));
 for(const {facility,item,eventId} of due.slice(0,12)){
  const now=new Date().toISOString(),actor='system:treasury-loan',operationId=facility.id,part=item.id;
  const payload={currency:'IRR',interest:item.interest,fee:item.fee,capitalizedInterest:item.capitalizedInterest,capitalizedFee:item.capitalizedFee,
   documentId:facility.data.contractFile,capitalizationBasis:facility.data.capitalizationBasis,
   description:'مخارج تأمین مالی قسط '+item.id+' — '+facility.data.title,
   dimensions:{facility:facility.id,installment:item.id,bank:facility.data.party}};
  try{
   await db.batch([
    db.prepare(`INSERT INTO inventory_operations(id,kind,payload,actor,created,guard)
     VALUES(?,'treasury_loan_cost',?,?,?,CASE WHEN EXISTS(
      SELECT 1 FROM flow_entities WHERE id=? AND revision=? AND json_extract(data,'$.state')='active')
      AND NOT EXISTS(SELECT 1 FROM economic_events WHERE id=?) THEN 1 ELSE 0 END)`)
     .bind(eventId,JSON.stringify(payload),actor,now,facility.id,facility.revision,eventId),
    ...economicStatements(db,{kind:'loan_cost',sourceId:facility.id,sourceVersion:facility.revision,operationId,part,day:item.accrualDay,actor,payload}),
   ]);
  }catch(error){if(!await db.prepare('SELECT id FROM economic_events WHERE id=?').bind(eventId).first())throw error;}
 }
}

export async function treasuryLoanCostStatuses(){
 const db=storage();
 const {results}=await db.prepare(`SELECT e.source_id AS facility,json_extract(e.payload,'$.dimensions.installment') AS installment,
  e.state AS eventState,e.issue,j.state AS journalState
  FROM economic_events e LEFT JOIN accounting_journals j ON j.event_id=e.id WHERE e.kind='loan_cost'`)
  .all<{facility:string;installment:string;eventState:string;issue:string|null;journalState:string|null}>();
 return results;
}
