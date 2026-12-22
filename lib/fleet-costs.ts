import { storage } from './storage';
import { AccessError } from './authorization';
import type { Session } from './permissions';
import { missionActor, missionRow, missionUuid } from './staff-missions';
import { treasuryRoles, tText } from './treasury';
import { moneyMicro } from './costing';
import { isIsoDay, localDay, latinDigits, solarParts, solarToIso } from './persian-date';
import { categories, type Category } from './fleet-cost-contract';

const fail = (message:string, status=400):never=>{throw new AccessError(message,status)};
const toman = BigInt(10000000); // one toman is ten IRR, stored to six decimal places
const normal = (s:string)=>latinDigits(s).replace(/[\s\u200c]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک');
const cash = (x:unknown,min=0)=>{
 if(typeof x!=='number'||!Number.isSafeInteger(x)||x<min||x>1e12)return fail('مبلغ یا عدد واردشده معتبر نیست.');
 return x;
};
async function access(user:Session,view:string) {
 const a=await missionActor(user);
 const office=await missionRow('member-role-assignment:'+a.id,'member_role_assignment');
 const role=user.actingRole||user.profileReview;
 const manager=role?role.id==='office-manager':a.admin||office?.data.bindings?.some((x:any)=>x.profileId==='office-manager');
 const finance=view==='finance'?await treasuryRoles(user,[]):null;
 if(view==='finance'?!finance?.manager:view==='office'?!manager:view!=='mine'||!a.id)
   fail('دسترسی به این بخش از هزینه‌ها ندارید.',403);
 return {a,office,finance,role};
}

// Only paid IRR advances explicitly tied to this person are offered. Reserve amounts
// awaiting review. Existing treasury movements remain the source of actual payments.
async function balances(member:string,except='',only=''){
 if(!member)return [];
 const db=storage();
 const requests=await db.prepare(`SELECT id,json_extract(data,'$.title') title FROM flow_entities
 WHERE type='treasury_request' AND json_extract(data,'$.category')='advance' AND json_extract(data,'$.direction')='out'
 AND json_extract(data,'$.currency')='IRR' AND json_extract(data,'$.beneficiaryMemberId')=?
 AND json_extract(data,'$.state') IN ('paid','partial','cancelled') AND json_extract(data,'$.profileTestOwner') IS NULL
 ${only?'AND id=?':''} ORDER BY created DESC,id`).bind(member,...(only?[only]:[])).all<any>();
 const funds=new Map<string,bigint>();
 for(let i=0;i<requests.results.length;i+=40){
   const ids=requests.results.slice(i,i+40).map(r=>r.id);
   const amounts=await db.prepare(`SELECT type,json_extract(data,'$.requestId') rid,json_extract(data,'$.amount') amount,
     json_extract(data,'$.kind') kind FROM flow_entities WHERE (type='treasury_movement' OR
     (type='treasury_expense' AND json_extract(data,'$.state') IN ('approved','review')))
     AND json_extract(data,'$.requestId') IN (${ids.map(()=>'?').join(',')}) AND json_extract(data,'$.profileTestOwner') IS NULL`)
     .bind(...ids).all<any>();
   for(const r of amounts.results){
     const n=moneyMicro(r.amount);
     funds.set(r.rid,(funds.get(r.rid)||BigInt(0))+(r.type==='treasury_movement'&&r.kind!=='advance_return'?n:-n));
   }
 }
 const pending=await db.prepare(`SELECT json_extract(data,'$.advanceId') rid,SUM(json_extract(data,'$.advance')) used
  FROM flow_entities WHERE type='fleet_cost' AND json_extract(data,'$.member')=? AND id<>?
  AND json_extract(data,'$.state') IN ('office','finance') GROUP BY 1`).bind(member,except).all<any>();
 for(const p of pending.results)if(p.rid)funds.set(p.rid,(funds.get(p.rid)||BigInt(0))-BigInt(p.used)*toman);
 return requests.results.map(r=>({...r,available:Number((funds.get(r.id)||BigInt(0))/toman)})).filter(r=>r.available>0);
}

const fields=`json_extract(c.data,'$.state')`;
const paid=`COALESCE((SELECT SUM(CAST(json_extract(m.data,'$.amount') AS REAL)) FROM flow_entities m
 WHERE m.type='treasury_movement' AND json_extract(m.data,'$.requestId')=json_extract(c.data,'$.requestId')
 AND json_extract(m.data,'$.kind')!='advance_return'),0)/10.0`;
export async function readCosts(user:Session,q:URLSearchParams){
 const view=q.get('view')||'mine';
 const {a}=await access(user,view),db=storage(),today=localDay();
 const receipt=q.get('receipt');
 if(receipt){
   const row=await missionRow(missionUuid(receipt),'fleet_cost');
   if(!row||(view==='mine'&&row.data.member!==a.id)||(view==='finance'&&!row.data.office))fail('رسید در دسترس نیست.',403);
   const photo=await missionRow(row.data.photoId,'fleet_photo');
   const image=photo?.data.receipt||photo?.data.document;
   if(!image)fail('تصویر یافت نشد.',404);
   return {image};
 }
 const page=Number(q.get('page')||0);
 if(!Number.isSafeInteger(page)||page<0||page>100000)fail('صفحه نامعتبر است.');
 if(q.get('report')==='1'){
   if(view!=='office')fail('گزارش مخصوص مسئول دفتر است.',403);
   return report(today,page,q.get('period'));
 }
 const vehicle=q.get('vehicle'),filter=q.get('state')||'all';
 const args:string[]=[],where=["c.type='fleet_cost'"];
 if(view==='mine'){where.push("json_extract(c.data,'$.member')=?");args.push(a.id);}
 if(view==='finance')where.push("json_extract(c.data,'$.office') IS NOT NULL");
 const scope=where.join(' AND ');
 const mine=view==='mine'?await db.prepare(`SELECT
  COALESCE(SUM(CASE WHEN ${fields} IN ('office','finance') THEN json_extract(c.data,'$.amount') ELSE 0 END),0) pending,
  COALESCE(SUM(CASE WHEN ${fields}='approved' THEN json_extract(c.data,'$.personal') ELSE 0 END),0) personal
  FROM flow_entities c WHERE ${scope}`).bind(...args).first<any>():null;
 const p=solarParts(today),month=solarToIso(p.year,p.month,1);
 if(mine){
   const payments=await db.prepare(`SELECT json_extract(m.data,'$.amount') amount,json_extract(m.data,'$.day') day
    FROM flow_entities m JOIN flow_entities r ON r.id=json_extract(m.data,'$.requestId') AND r.type='treasury_request'
    JOIN flow_entities c ON c.id=json_extract(r.data,'$.fleetCostId')
    WHERE m.type='treasury_movement' AND ${scope} AND json_extract(c.data,'$.requestId')=json_extract(m.data,'$.requestId')`).bind(...args).all<any>();
   let total=BigInt(0),recent=BigInt(0);
   for(const m of payments.results){const n=moneyMicro(m.amount); total+=n;if(m.day>=month&&m.day<=today)recent+=n;}
   mine.paid=Number(recent)/1e7;mine.due=mine.personal-Number(total)/1e7;
 }
 if(vehicle){where.push("json_extract(c.data,'$.vehicle')=?");args.push(missionUuid(vehicle));}
 if(filter!=='all'){
   if(!['office','finance','approved','rejected'].includes(filter))fail('وضعیت نامعتبر است.');
   where.push(fields+'=?');args.push(filter);
 }
 const clause=where.join(' AND ');
 const list=await db.prepare(`SELECT c.id,c.revision,c.data,c.created,${paid} paid,json_extract(r.data,'$.state') paymentState
   FROM flow_entities c LEFT JOIN flow_entities r ON r.id=json_extract(c.data,'$.requestId') AND r.type='treasury_request'
   WHERE ${clause} ORDER BY CASE WHEN ${fields}=? THEN 0 ELSE 1 END,c.updated DESC,c.id LIMIT 11 OFFSET ?`)
   .bind(...args,view,page*10).all<any>();
 const rows=list.results.slice(0,10).map(({data,...r})=>{
   const {photoId,...d}=JSON.parse(data);
   return {...r,...d,canReview:d.state===view&&d.by!==user.userId&&d.member!==a.id&&d.office?.by!==user.userId&&d.office?.member!==a.id};
 });
 const advances=view==='mine'?await balances(a.id):[];
 return {today,rows,more:list.results.length>10,mine,advances};
}

async function report(today:string,page:number,period:string|null){
 const p=solarParts(today),start=solarToIso(p.year,period==='year'?1:p.month,1);
 const db=storage();
 const vehicles=(await db.prepare(`SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.plate') plate
   FROM flow_entities WHERE type='fleet_vehicle' ORDER BY created DESC,id LIMIT 11 OFFSET ?`).bind(page*10).all<any>()).results;
 const ids=vehicles.slice(0,10).map(v=>v.id);
 if(!ids.length)return {vehicles:[],more:false,start,today};
 const marks=ids.map(()=>'?').join(',');
 const sums=await db.prepare(`SELECT json_extract(c.data,'$.vehicle') vehicle,json_extract(c.data,'$.category') category,
   SUM(json_extract(c.data,'$.amount')) amount,SUM(json_extract(c.data,'$.personal')-${paid}) due,
   SUM(json_extract(c.data,'$.litres')) litres FROM flow_entities c WHERE c.type='fleet_cost' AND ${fields}='approved'
    AND json_extract(c.data,'$.vehicle') IN (${marks}) AND json_extract(c.data,'$.day') BETWEEN ? AND ? GROUP BY 1,2`)
    .bind(...ids,start,today).all<any>();
 const meters=await db.prepare(`SELECT json_extract(data,'$.vehicle') vehicle,MIN(json_extract(data,'$.km')) lo,MAX(json_extract(data,'$.km')) hi
   FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.mode') IN ('pickup','reading','daily','return')
   AND json_extract(data,'$.vehicle') IN (${marks}) AND created>=? AND created<=? GROUP BY 1`)
   .bind(...ids,new Date(start+'T00:00:00+03:30').toISOString(),new Date(today+'T23:59:59.999+03:30').toISOString()).all<any>();
 return {start,today,more:vehicles.length>10,vehicles:vehicles.slice(0,10).map(v=>{
   const meter=meters.results.find(r=>r.vehicle===v.id);
   return {...v,km:meter?meter.hi-meter.lo:0,items:sums.results.filter(s=>s.vehicle===v.id)};
 })};
}

const ledgerTypes="'treasury_request','treasury_expense','treasury_movement','fleet_cost'";
export async function writeCost(user:Session,b:any){
 const op=missionUuid(b.id),db=storage(),view=b.view;
 if(!['mine','office','finance'].includes(view)||!['submit','approve','reject'].includes(b.action)||b.confirmed!==true)
   fail('عملیات و تأیید صریح لازم است.');
 const {a,office,finance,role}=await access(user,view);
 const payload=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(b))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const done=await db.prepare('SELECT actor,kind,payload FROM inventory_operations WHERE id=?').bind(op).first<any>();
 if(done){
   if(done.actor!==user.userId||done.kind!=='fleet_cost'||done.payload!==payload)fail('شناسهٔ عملیات تکراری است.',409);
   return {id:b.cost||op,repeated:true};
 }
 const now=new Date().toISOString(),today=localDay(now),stamp={by:user.userId,member:a.id,name:user.name,at:now};
 const writes:D1PreparedStatement[]=[],guards:D1PreparedStatement[]=[];
 const guard=(sql:string,...args:any[])=>guards.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN ('+sql+') THEN guard ELSE 0 END WHERE id=?').bind(...args,op));
 const insert=(id:string,type:string,data:any)=>writes.push(db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,JSON.stringify(data),now,now));
 const check=(r:any)=>guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',r.id,r.revision);
 if(a.member)guard("EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active' AND permissions=?)",a.member.id,a.member.permissions);
 if(view==='office'&&!a.admin&&!role)check(office);
 if(finance)guard("(SELECT json_group_array(json_object('id',id,'subject',subject,'status',status,'permissions',permissions)) FROM (SELECT id,subject,status,permissions FROM app_members ORDER BY id))=?",finance.membersSnapshot);
 // Protect the live balance and duplicate checks across treasury and fleet writers.
 const snap=await db.prepare(`SELECT COUNT(*) n,COALESCE(SUM(revision),0) rev FROM flow_entities WHERE type IN (${ledgerTypes})`).first<any>();
 guard(`(SELECT COUNT(*) FROM flow_entities WHERE type IN (${ledgerTypes}))=? AND (SELECT COALESCE(SUM(revision),0) FROM flow_entities WHERE type IN (${ledgerTypes}))=?`,snap.n,snap.rev);
 let d:any,cost=op;
 if(b.action==='submit'){
   if(!a.id||view==='finance'||b.cost)fail('حساب کارمند پرداخت‌کننده لازم است.',403);
   const v=await missionRow(missionUuid(b.vehicle),'fleet_vehicle');
   if(!v||v.revision!==b.revision)fail('پروندهٔ خودرو تغییر کرده است. تازه‌سازی کنید.',409);
   check(v);
   const car=v.data;
   if(view==='mine'&&(car.driver!==a.id||car.stage!=='held'))fail('خودرو در اختیار شما نیست.',403);
   const amount=cash(b.amount,1),advance=cash(b.advance),personal=amount-advance;
   if(personal<0)fail('سهم تنخواه بیشتر از کل هزینه است.');
   const advanceId=advance?missionUuid(b.advanceId):'';
   if(!advance&&b.advanceId)fail('برای پرداخت شخصی تنخواه انتخاب نکنید.');
   if(advance&&!(await balances(a.id,'',advanceId)).some(r=>r.available>=advance))
     fail('تنخواه به نام شما نیست یا ماندهٔ آزاد کافی نیست. سهم شخصی را بررسی کنید.',409);
   const day=b.day,category:Category=b.category,reference=tText(b.reference,120),key=normal(reference);
   if(!key||!isIsoDay(day)||day>today||!Object.hasOwn(categories,category))fail('نوع هزینه، شماره رسید یا تاریخ هزینه معتبر نیست.');
   if(view==='mine'&&day<localDay(car.pickupAt))fail('تاریخ قبل از تحویل گرفتن خودرو است.');
   const km=cash(b.km),note=b.note?tText(b.note,600):'';
   if(view==='mine'&&km<car.pickupKm)fail('کیلومتر از زمان تحویل کمتر است.');
   let source='',photoId='fleet-cost-photo:'+op;
   if(b.source){
     if(view!=='office')fail('این مدرک در دسترس نیست.',403);
     source=tText(b.source,120);
     const event=await missionRow(source,'fleet_event'),x=event?.data;
     if(!event||x.vehicle!==v.id)fail('مدرک این خودرو یافت نشد.');
     const type=x.mode==='document'?x.documentKind:x.mode;
     if(!['third','body','inspection','fine','service','resolve'].includes(type)||category!==type)fail('نوع مدرک با هزینه منطبق نیست.');
     const value=x.document?.amount??x.amount;
     if(value!=null&&value!==amount)fail('مبلغ با مدرک اصلی تطبیق ندارد.');
     if(x.document&&x.photos&&!b.photo)photoId='fleet-photo:'+x.photoId;
     check(event);
   }
   if(['third','body','inspection','fine','service','resolve'].includes(category)&&!source)
     fail('از سوابق همان مدرک یا خدمت اقدام کنید.');
   if(photoId==='fleet-cost-photo:'+op){
     if(typeof b.photo!=='string'||b.photo.length>110000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(b.photo))fail('تصویر معتبر رسید لازم است.');
     insert(photoId,'fleet_photo',{receipt:b.photo});
   }else if(!(await missionRow(photoId,'fleet_photo'))?.data.document)fail('تصویر مدرک را وارد کنید.');
   const conflict=await db.prepare(`SELECT 1 FROM flow_entities WHERE type='fleet_cost' AND json_extract(data,'$.state')!='rejected'
      AND (json_extract(data,'$.key')=? OR (?<>'' AND json_extract(data,'$.source')=?)) LIMIT 1`).bind(key,source,source).first();
   if(conflict)fail('این رسید یا مدرک قبلاً ثبت شده است.',409);
   let litres:number|undefined;
   if(category==='fuel'){
     if(typeof b.litres!=='number'||!Number.isFinite(b.litres)||b.litres<=0||b.litres>10000)fail('حجم سوخت معتبر لازم است.');
     litres=b.litres;
   }
   d={...stamp,member:a.id,vehicle:v.id,car:car.name,plate:car.plate,mission:car.mission||'',category,reference,key,day,amount,km,note,litres,source,photoId,advance,advanceId,personal,
     state:view==='office'?'finance':'office',...(view==='office'?{office:stamp}:{})};
   insert(op,'fleet_cost',d);
 }else{
   cost=missionUuid(b.cost);
   const row=await missionRow(cost,'fleet_cost');
   if(view==='mine'||!row||row.data.state!==view||row.revision!==b.revision)fail('مرحله یا نسخهٔ هزینه تغییر کرده است.',409);
   check(row);d=row.data;
   if(d.by===user.userId||d.member===a.id||d.office?.by===user.userId||d.office?.member===a.id)fail('بررسی باید توسط شخص دیگری انجام شود.',403);
   const decision={...stamp,reason:b.action==='reject'?tText(b.reason,500):'',accepted:b.action==='approve'};
   d[view]=decision;
   if(!decision.accepted)d.state='rejected';
   else if(view==='office')d.state='finance';
   else{
     const title='خودرو · '+d.plate+' · '+categories[d.category as Category];
     const common={fleetCostId:cost,title,currency:'IRR',referenceDocument:d.reference,createdBy:d.by,history:[{...stamp,actor:user.userId,mode:'fleet_review',notes:title}]};
     if(!await missionRow(d.photoId,'fleet_photo'))fail('مدرک هزینه یافت نشد.');
     if(d.advance){
       if(!(await balances(d.member,cost,d.advanceId)).some(r=>r.available>=d.advance))fail('ماندهٔ تنخواه تغییر کرده است. سهم پرداخت را دوباره بررسی کنید.',409);
       const prior=await db.prepare("SELECT json_extract(data,'$.reference') ref FROM flow_entities WHERE type='treasury_expense'").all<any>();
       if(prior.results.some(r=>normal(r.ref)===d.key))fail('شمارهٔ رسید قبلاً در تنخواه استفاده شده است.',409);
       d.expenseId=crypto.randomUUID();
       insert(d.expenseId,'treasury_expense',{...common,requestId:d.advanceId,reference:d.reference,day:d.day,
         amount:String(d.advance*10),state:'approved',reviewedBy:user.userId,fleetReceiptId:d.photoId});
     }
     if(d.personal){
       const payee=await db.prepare("SELECT name FROM app_members WHERE id=? AND status='active'").bind(d.member).first<any>();
       if(!payee)fail('حساب پرداخت‌کننده فعال نیست.');
       d.requestId=crypto.randomUUID();
       insert(d.requestId,'treasury_request',{...common,party:payee.name,beneficiaryMemberId:d.member,destination:tText(b.destination,200),
         amount:String(d.personal*10),category:'expense',direction:'out',due:today,source:null,state:'ceo_review',approvedBy:user.userId});
     }
     d.state='approved';
   }
   writes.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?').bind(JSON.stringify(d),now,cost));
 }
 await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'fleet_cost',?,?,?,1)").bind(op,payload,user.userId,now),
  ...guards,...writes,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)')
    .bind(op,user.userId,cost,'fleet_cost_'+view+'_'+b.action,JSON.stringify({vehicle:d.vehicle,state:d.state,amount:d.amount,advance:d.advance,personal:d.personal,request:d.requestId,expense:d.expenseId}),now)]);
 return {id:cost};
}
