export type HospitalServicePlan={id:string;intervalHours:number;lines:{partCode:string;technicalCode:string;quantity:number}[]};
export const hospitalPlanTitle=(p:any)=>'سرویس '+Number(p.intervalHours).toLocaleString('fa-IR')+' ساعته';
export function hospitalPlanList(data:any):HospitalServicePlan[]{return Array.isArray(data?.servicePlans)?data.servicePlans:[];}
export function hospitalCoveredPlans(plans:HospitalServicePlan[],selected:HospitalServicePlan){
 // A shorter service is covered only when its required parts were included.
 return plans.filter(p=>p.intervalHours<=selected.intervalHours&&p.lines.every(part=>selected.lines.some(line=>
  line.partCode===part.partCode&&line.technicalCode===part.technicalCode&&line.quantity>=part.quantity))).map(p=>p.id);
}
export function hospitalServicePlanSnapshot(plans:HospitalServicePlan[],id:string){
 const plan=plans.find(p=>p.id===id);if(!plan)throw Error('بازه سرویس همین دستگاه را انتخاب کنید.');
 return {planId:plan.id,intervalHours:plan.intervalHours,coveredPlanIds:hospitalCoveredPlans(plans,plan),lines:structuredClone(plan.lines),quantityBasis:'device_total'};
}
