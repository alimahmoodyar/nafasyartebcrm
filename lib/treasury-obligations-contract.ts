import {moneyMicro,moneyText} from './costing';
import {solarMonthDays,solarParts,solarToIso} from './persian-date';

export const obligationTypes=['treasury_subscription','treasury_property','treasury_bill','treasury_rent'];
export const obligationCenters={office:'اداری',production:'تولید',warehouse:'انبار'} as const;
export const utilityKinds={electricity:'برق',water:'آب',gas:'گاز',phone:'تلفن ثابت',mobile:'تلفن همراه',internet:'اینترنت',buildingCharge:'شارژ ساختمان',other:'سایر قبوض'} as const;
export function rentMatchesFilters(rental:{propertyId:string;state:string;from:string;to:string},filters:{propertyId:string;state:string;from:string;to:string}){
 return (!filters.propertyId||rental.propertyId===filters.propertyId)&&(!filters.state||rental.state===filters.state)&&
  (!filters.from||rental.to>=filters.from)&&(!filters.to||rental.from<=filters.to);
}
export function premisesId(id:string){return id&&!id.startsWith('premises:')?'premises:'+id:id;}
export function isSelectablePremises(record:any){
 return record.type==='treasury_property'&&record.data.registry===1&&record.data.kind!=='group'&&record.data.state==='active';
}
// The due day stays anchored to the original Persian date even after a short month.
export function nextBuildingCharge(sub:any,rows:any[]){
 const d=sub?.data;
 if(sub?.type!=='treasury_subscription'||d.utilityKind!=='buildingCharge'||d.state!=='active'||!d.firstDue||
    !rows.some(r=>r.id===premisesId(d.locationId)&&isSelectablePremises(r)))return;
 const registered=rows.filter(r=>r.type==='treasury_bill'&&r.data.subscriptionId===sub.id);
 for(let i=0;i<=registered.length;i++){
  const due=monthOffset(d.firstDue,i*d.intervalMonths);
  const {year,month}=solarParts(due);
  const from=solarToIso(year,month,1);
  const end=solarParts(monthOffset(d.firstDue,(i+1)*d.intervalMonths-1));
  const to=solarToIso(end.year,end.month,solarMonthDays(end.year,end.month));
  if(!registered.some(r=>r.data.from<=to&&r.data.to>=from))
   return {subscriptionId:sub.id,from,to,due,notice:d.notice,amount:d.defaultAmount||''};
 }
}
export function latestRentals(records:any[]){
 const latest=new Map<string,any>();
 for(const row of records){
  if(row.type!=='treasury_rent'||!['active','terminated','closed'].includes(row.data.state))continue;
  const {propertyId,to}=row.data,previous=latest.get(propertyId);
  if(propertyId&&to&&(!previous||to>previous.data.to||to===previous.data.to&&row.id>previous.id))latest.set(propertyId,row);
 }
 return latest;
}
export function billSubscriptionTitle(kind:string,caption:string){
 return caption&&Object.hasOwn(utilityKinds,kind)?utilityKinds[kind as keyof typeof utilityKinds]+' '+caption:'';
}
export const obligationLabels={bill:'قبض',rent:'اجاره',rent_deposit:'ودیعه اجاره',rent_refund:'استرداد ودیعه اجاره',
 guarantee_fee:'کارمزد ضمانت‌نامه',guarantee_deposit:'سپرده ضمانت‌نامه',guarantee_refund:'استرداد سپرده ضمانت‌نامه',guarantee_claim:'وصول مطالبه ضمانت‌نامه'} as const;
type ObligationKind=keyof typeof obligationLabels;
export type ObligationLink={caseId:string;key:string;kind:ObligationKind;openingDeposit?:boolean;openingConfirmedBy?:string};
export type ObligationItem=ObligationLink&{title:string;amount:string;due:string;direction:'out'|'in';accrualDay?:string;minimumDay?:string};

function monthOffset(anchor:string,offset:number){
 const {year,month,day}=solarParts(anchor),index=month-1+offset,nextYear=year+Math.floor(index/12),nextMonth=index%12+1;
 return solarToIso(nextYear,nextMonth,Math.min(day,solarMonthDays(nextYear,nextMonth)));
}
export function rentRenewalDates(rental:{from:string;to:string;due:string;depositDue?:string;refundDue?:string}){
 const dateValue=(day:string)=>Date.parse(day+'T12:00:00Z');
 const offset=(base:string,previousBase:string,day:string)=>new Date(dateValue(base)+dateValue(day)-dateValue(previousBase)).toISOString().slice(0,10);
 // Previous end dates are inclusive. Start on the day after the last covered day.
 const from=new Date(dateValue(rental.to)+86400000).toISOString().slice(0,10),to=monthOffset(rental.to,12);
 return {from,to,due:[offset(from,rental.from,rental.due),to].sort()[0],
  depositDue:rental.depositDue?[offset(from,rental.from,rental.depositDue),to].sort()[0]:'',
  refundDue:rental.refundDue?offset(to,rental.to,rental.refundDue):''};
}

export function obligationRequests(rows:any[],link:ObligationLink){
 return rows.filter(r=>r.type==='treasury_request'&&r.data.obligation?.caseId===link.caseId&&r.data.obligation?.key===link.key);
}
export function obligationMovements(rows:any[],link:ObligationLink){
 const ids=new Set(obligationRequests(rows,link).map(r=>r.id));
 return rows.filter(r=>r.type==='treasury_movement'&&ids.has(r.data.requestId));
}
function total(rows:any[]){return rows.reduce((amount,r)=>amount+moneyMicro(r.data.amount),BigInt(0));}
export function obligationProgress(rows:any[],item:ObligationItem){
 const movements=obligationMovements(rows,item),paid=total(movements),remaining=moneyMicro(item.amount)-paid;
 const requests=obligationRequests(rows,item),request=requests.find(r=>['review','ceo_review','approved','partial','bank_pending'].includes(r.data.state))||
  (remaining<=BigInt(0)?requests.find(r=>r.data.state==='paid'):undefined);
 return {...item,requestId:request?.id||'',requestState:request?.data.state||'',paid:moneyText(paid),remaining:moneyText(remaining>BigInt(0)?remaining:BigInt(0))};
}

export function obligationItems(record:any,rows:any[]):ObligationItem[]{
 const d=record.data,caseId=record.id;
 const item=(kind:ObligationKind,key:string,amount:string,due:string,direction:'out'|'in'='out'):ObligationItem=>
  ({caseId,key,kind,amount,due,direction,title:obligationLabels[kind]+' — '+(d.title||d.number)});
 if(record.type==='treasury_bill'&&d.state==='active')return [{...item('bill','bill',d.amount,d.due),accrualDay:d.to,minimumDay:d.from}];
 if(record.type==='treasury_rent'&&d.state==='active'){
  const result:ObligationItem[]=[];
  for(let offset=0;offset<120;offset++){
   const from=monthOffset(d.from,offset);
   if(from>d.to)break;
   const next=monthOffset(d.from,offset+1);
   const end=new Date(Date.parse(next+'T12:00:00Z')-86400000).toISOString().slice(0,10);
   result.push({...item('rent','rent:'+from,d.amount,monthOffset(d.due,offset)),accrualDay:end<d.to?end:d.to});
  }
  if(d.deposit!=='0'){
   const deposit=item('rent_deposit','deposit',d.deposit,d.depositDue);
   result.push(deposit);
   const paid=total(obligationMovements(rows,deposit))-moneyMicro(d.refundCut?.state==='approved'?d.refundCut.amount:'0');
   if(paid>BigInt(0)||d.refundCut?.state==='approved')result.push({...item('rent_refund','return',moneyText(paid),d.refundDue,'in'),minimumDay:d.to});
  }
  return result;
 }
 if(record.type!=='bank_guarantee'||d.currency!=='IRR'||!['active','terminated'].includes(d.state))return [];
 const result:ObligationItem[]=[];
 if(d.direction==='outgoing'&&d.fees!=='0')result.push({...item('guarantee_fee','fee',d.fees,d.issueDate),minimumDay:d.issueDate});
 if(d.direction==='outgoing'&&moneyMicro(d.deposit)>BigInt(0)){
  const deposit={...item('guarantee_deposit','deposit',d.deposit,d.issueDate),minimumDay:d.issueDate};
  const paid=total(obligationMovements(rows,deposit));
  if(d.state==='active'&&moneyMicro(d.releasedDeposit||'0')===BigInt(0))result.push(deposit);
  if(d.state==='terminated'){
   const historical:bigint=(d.collateralReleases||[]).filter((entry:any)=>!entry.movementId)
    .reduce((sum:bigint,entry:any)=>sum+moneyMicro(entry.amount),BigInt(0));
   const base=paid>BigInt(0)?paid:moneyMicro(d.deposit);
   if(base>historical)result.push({...item('guarantee_refund','return',moneyText(base-historical),d.nextDue||d.actionDeadline,'in'),
    minimumDay:d.issueDate,...(paid===BigInt(0)?{openingDeposit:true}:{})});
  }
 }
 if(d.direction==='incoming')for(const demand of d.demands||[]){
  if(demand.resolved)continue;
  const historical:bigint=(demand.receipts||[]).filter((entry:any)=>!entry.movementId)
   .reduce((sum:bigint,entry:any)=>sum+moneyMicro(entry.amount),BigInt(0));
  const collectible=moneyMicro(demand.amount)-historical;
  if(collectible>BigInt(0))result.push({...item('guarantee_claim','claim:'+demand.id,moneyText(collectible),demand.due||d.actionDeadline,'in'),minimumDay:demand.day||d.issueDate});
 }
 return result;
}

export function obligationAccrualId(item:ObligationLink){return 'obligation_accrual:'+item.caseId+':'+item.key;}
