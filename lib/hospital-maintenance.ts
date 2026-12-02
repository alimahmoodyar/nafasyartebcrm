import {hospitalMeterTrend} from './hospital-registry-equipment';
import {hospitalPlanList,hospitalServicePlanSnapshot} from './hospital-service-plans';
import {storage} from './storage';
import {hospitalRows} from './hospital';
import {salesLock} from './sales';
import {dayAt} from './duties';
export const dayDiff=(a:string,b:string)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
function singleForecast(asset:any,rows:any[],today:string,plan?:any){
 const {points:readings,distinctDays,rate}=hospitalMeterTrend(rows.filter(r=>r.type==='hospital_reading'&&r.data.assetId===asset.id));
 const policy=asset.data.maintenance;
 const history=readings.filter(r=>r.data.startsServiceCycle||r.data.startsMonitoring);
 const established=history.find(row=>row.data.startsMonitoring)||history[0];
 const interval=plan?.intervalHours??policy?.interval;
 if(!interval||!policy?.enabled&&!established)return {enabled:false};
 const p=policy?.enabled?{...policy,interval}:{
  enabled:true,interval,baselineHours:established.data.hours,baselineDay:established.data.day,
  leadHours:Math.min(200,interval-1),leadDays:14,staleDays:30,version:0
 };
 const performed=rows.filter(r=>r.type==='hospital_job'&&r.data.assetId===asset.id&&r.data.pm&&(!plan||r.data.servicePlan?.coveredPlanIds?.includes(plan.id)||!r.data.servicePlan&&r.data.pm.target-r.data.pm.baselineHours===plan.intervalHours)&&r.data.state==='confirmed'&&Number.isFinite(r.data.report?.serviceHours))
  .map(r=>({id:r.id,hours:r.data.report.serviceHours,day:r.data.report.serviceDay}));
 const recorded=history.filter(r=>r.data.startsServiceCycle).map(r=>({id:r.id,hours:r.data.hours,day:r.data.day}));
 const completed=[...performed,...recorded].filter(r=>r.hours>=p.baselineHours&&r.day>=p.baselineDay)
  .sort((a,b)=>b.hours-a.hours||b.day.localeCompare(a.day))[0];
 const baselineHours=completed?.hours??p.baselineHours,baselineDay=completed?.day??p.baselineDay;
 const baselineSource=completed?.id||(!policy?.enabled&&established?established.id:'policy-'+p.version),target=baselineHours+p.interval;
 const eligible=readings.filter(r=>r.data.day>=baselineDay&&r.data.hours>=baselineHours),last=eligible.at(-1);
 const age=last?dayDiff(today,last.data.day):null,stale=!last||age!>p.staleDays;
 const remaining=last?target-last.data.hours:null,estimatedHours=last&&!stale&&rate!==null?last.data.hours+rate*age!:null;
 const daysRemaining=estimatedHours!==null&&rate!>0?Math.max(0,Math.ceil((target-estimatedHours)/rate!)):null;
 const predictedDay=daysRemaining!==null&&daysRemaining<=36500?new Date(Date.parse(today+'T00:00:00Z')+daysRemaining*86400000).toISOString().slice(0,10):null;
 const overdue=remaining!==null&&remaining<=0,near=remaining!==null&&remaining<=p.leadHours,forecastNear=!stale&&daysRemaining!==null&&daysRemaining<=p.leadDays;
 const activeJob=rows.find(r=>r.type==='hospital_job'&&r.data.assetId===asset.id&&(r.data.pm||r.data.kind==='service')&&r.data.state!=='confirmed');
 return {enabled:true,...(plan?{planId:plan.id,intervalHours:plan.intervalHours}:{}),baselineHours,baselineDay,baselineSource,target,last:last?{id:last.id,...last.data}:null,readings:eligible.length,distinctDays,rate,age,stale,remaining,estimatedHours,daysRemaining,predictedDay,overdue,due:overdue||near||forecastNear,reason:overdue?'ساعت ثبت‌شده از موعد سرویس عبور کرده':near?'ساعت ثبت‌شده نزدیک موعد سرویس است':forecastNear?'پیش‌بینی رسیدن به موعد سرویس در بازه هشدار':'هنوز به محدوده هشدار نرسیده',activeJobId:activeJob?.id||'',policy:p};
}
export function maintenanceForecast(asset:any,rows:any[],today=dayAt()){
 const plans=hospitalPlanList(asset.data);if(!plans.length)return singleForecast(asset,rows,today);
 const forecasts=plans.map(plan=>singleForecast(asset,rows,today,plan));
 if(!forecasts.some(f=>f.enabled))return {enabled:false,plans:forecasts};
 const overdue=forecasts.filter((f:any)=>f.overdue).sort((a:any,b:any)=>b.intervalHours-a.intervalHours);
 const due=forecasts.filter((f:any)=>f.due).sort((a:any,b:any)=>a.target-b.target||b.intervalHours-a.intervalHours);
 const selected=overdue[0]||due[0]||[...forecasts].sort((a:any,b:any)=>a.target-b.target||b.intervalHours-a.intervalHours)[0];
 return {...selected,plans:forecasts};
}
export async function scanHospitalMaintenance(source='interactive'){
 const db=storage(),id=crypto.randomUUID(),checks=await salesLock(db,id),rows=await hospitalRows(),now=new Date().toISOString(),stmts:D1PreparedStatement[]=[],created:string[]=[];
 for(const a of rows.filter(r=>r.type==='hospital_asset')){const center=rows.find(r=>r.id===a.data.centerId&&r.type==='hospital_center');if(!center?.data.active)continue;const f:any=maintenanceForecast(a,rows);if(!f.enabled||!f.due||f.activeJobId)continue;
 const plans=hospitalPlanList(a.data),servicePlan=plans.length?hospitalServicePlanSnapshot(plans,f.planId):null;
 for(const sourceId of [f.last?.id,f.baselineSource]){const r=rows.find(r=>r.id===sourceId);if(r)checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) THEN guard ELSE 0 END WHERE id=?').bind(r.id,r.revision,id));}
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(a.id+':'+(f.planId||'legacy')+':'+f.baselineSource)))).map(v=>v.toString(16).padStart(2,'0')).join('');const jid='hospital-pm:'+digest;if(rows.some(r=>r.id===jid))continue;
 const data={centerId:a.data.centerId,assetId:a.id,deviceId:a.data.deviceId,serial:a.data.serial,model:a.data.model,kind:'service',...(servicePlan?{servicePlan}:{}),quotePreparation:'periodic',urgency:f.overdue?'urgent':'normal',description:'سرویس دوره‌ای در '+f.target+' ساعت — '+f.reason,contact:center.data.phone||'',state:'requested',quote:null,quoteVersion:0,consent:null,technicianId:'',report:null,confirmation:null,pm:{target:f.target,baselineHours:f.baselineHours,baselineSource:f.baselineSource,forecastAt:now,predictedDay:f.predictedDay,rate:f.rate,readingId:f.last?.id,reason:f.reason},history:[{mode:'pm_auto_request',actor:'workflow',at:now}]};
 checks.push(db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='hospital_job' AND json_extract(data,'$.assetId')=? AND json_extract(data,'$.kind')='service' AND json_extract(data,'$.state')<>'confirmed') THEN guard ELSE 0 END WHERE id=?").bind(a.id,a.revision,a.id,id));
 stmts.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(jid,'hospital_job',JSON.stringify(data),now,now));created.push(jid);
 }
 const previous=rows.find(r=>r.id==='hospital-monitor-health');const health={lastScan:now,source,lastRequested:source==='requested'?now:previous?.data.lastRequested||null,lastBackground:source==='background'?now:previous?.data.lastBackground||null,created:created.length};
 stmts.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES('hospital-monitor-health','hospital_health',?,1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=flow_entities.revision+1,updated=excluded.updated").bind(JSON.stringify(health),now,now));
 await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'hospital_pm_scan',?,'workflow',?,1)").bind(id,JSON.stringify({source,created}),now),...checks,...stmts]);return {created,health};
}
