import {factoryProject,factorySafe,factoryRecord} from '@/lib/factory-privacy';
import {drainAccountingQueue} from '@/lib/accounting';
import {batchScanCode} from '@/lib/batch-qr';
import {requireAccess,checkOrigin,AccessError,accessResponse} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {routineSource} from '@/app/api/routine-production/route';
import {projectRoles} from '@/lib/build-projects';
import {productionEligible} from '@/lib/production-people';
import {workerStock} from '@/lib/production-positions';
import {scaled} from '@/lib/production';
import {boundedBody} from '@/lib/firmware-storage';
import {flowRole,warehouseAccess} from '@/lib/material-flow';
import {tehranDay,serialPrefix,nextSerials} from '@/lib/serials';
import {supplyLock,holdChecks} from '@/lib/sourcing';
import {productSerialIssue} from '@/lib/model';
const fail=(m:string,s=400):never=>{throw new AccessError(m,s)};
const text=(v:any,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('اطلاعات معتبر لازم است.');return v.trim()};
const zero=(v:any)=>String(v)==='0'?0:scaled(v);
const json=(v:unknown)=>Response.json(v,{headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
export async function GET(request:Request){try{const u=await requireAccess();if(!projectRoles(u).read)fail('دسترسی پروژه ندارید.',403);const s=await routineSource(),p=s.entities.find((e:any)=>e.id===new URL(request.url).searchParams.get('projectId')&&e.type==='build_project');if(!p)fail('پروژه یافت نشد.',404);
 const project=factoryProject(p);
 const inventory=!!(flowRole(u,'inventory')&&warehouseAccess(u,'line'));
 if(inventory && project.data.executionVersion===2){
  // Only expose action availability, never the quality report or other build data.
  const quality=new Map<string,any>();
  for(const row of s.entities)if(row.type==='build')quality.set(row.id,row.data.latestQc);
  const supplied=new Set((project.data.workerAllocations||[]).map((a:any)=>a.unitId));
  for(const unit of project.data.units){
   const qc=quality.get(unit.deviceId),rec=unit.reconciliation;
   const open=project.data.state!=='closed'&&!unit.finalized;
   const approved=rec?.state==='approved';
   const current=qc?.verdict==='pass'&&!!qc.reportId&&qc.reportId===rec?.qcReportId;
   unit.lineActions={
    allocate:open&&!!unit.approved&&!!unit.lines?.length&&!approved&&rec?.state!=='pending_approval',
    reconcile:open&&supplied.has(unit.id)&&qc?.verdict==='pass'&&(!current||!['pending_approval','approved'].includes(rec?.state)),
    finalize:open&&approved&&current,
   };
  }
 }
 return json({roles:{inventory,foreman:!!flowRole(u,'production')},project,positions:s.members.filter((m:any)=>productionEligible(m,s.entities)).map((m:any)=>({id:m.id,name:m.name})),stock:s.balances.filter((b:any)=>b.quantity>0&&(b.warehouse==='line'||b.warehouse.startsWith('worker:'))).map((b:any)=>({...b,batch:factoryRecord(JSON.parse(s.records.find((r:any)=>r.id===b.item_id)?.payload||'{}'))}))});}catch(e){return accessResponse(e)||Response.json({error:'خواندن اجرای پروژه انجام نشد.'},{status:503})}}
export async function POST(request:Request){try{
 checkOrigin(request);const actor=await requireAccess(),roles=projectRoles(actor);if(!roles.read)fail('دسترسی پروژه ندارید.',403);const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,100000)));if(b.confirmed!==true||typeof b.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(b.id))fail('تأیید و شناسه عملیات لازم است.');
 const db=storage(),signature=JSON.stringify(b),prior:any=await db.prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(b.id).first();if(prior){if(prior.actor!==actor.userId||prior.payload!==signature)fail('شناسه تکراری متفاوت است.',409);return json({saved:true,repeated:true});}
 const s=await routineSource(),source=s.entities.find((e:any)=>e.type==='build_project'&&e.id===b.projectId);if(!source||source.revision!==b.revision)fail('پروژه تغییر کرده یا پیدا نشد.',409);const p=structuredClone(source.data);if(p.executionVersion!==2||p.state==='closed')fail('پروژه فعال با روش جدید لازم است.');const unit=p.units.find((x:any)=>x.id===b.unitId);if(!unit)fail('تجهیز پروژه را انتخاب کنید.');const now=new Date().toISOString(),stamp={actor:actor.userId,name:actor.name,at:now},writes=new Map<string,{type:string;data:any}>(),stmts:D1PreparedStatement[]=[],guards:D1PreparedStatement[]=[],touched:string[]=[],deltas=new Map<string,number>();
 const foreman=()=>{if(!actor.isAdmin&&!flowRole(actor,'production'))fail('تأیید مسئول خط تولید لازم است.',403)};
 const inventory=()=>{if(!actor.isAdmin&&(!flowRole(actor,'inventory')||!warehouseAccess(actor,'line')))fail('مسئولیت انبار خط لازم است.',403)};
 const guard=(q:string,...a:any[])=>guards.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+q+' THEN guard ELSE 0 END WHERE id=?').bind(...a,b.id));
 const put=(id:string,type:string,data:any)=>writes.set(id,{type,data});
 const entry=(itemId:string,wh:string,q:number)=>{const key=JSON.stringify([itemId,wh]);deltas.set(key,(deltas.get(key)||0)+q);touched.push(itemId);};
 const position=(id:string)=>{const m=s.members.find((m:any)=>m.id===id&&productionEligible(m,s.entities));if(!m)fail('جایگاه تولید یا کارگر مجاز را انتخاب کنید.');return m;};
 const stock=(itemId:string,wh:string)=>s.balances.find((x:any)=>x.item_id===itemId&&x.warehouse===wh)?.quantity||0;
 const batch=(id:string)=>{const r=s.records.find((r:any)=>r.id===id&&r.kind==='batch');if(!r)fail('بچ پیدا نشد.');const d=JSON.parse(r.payload);if(d.status!=='تأیید'||d.expiry&&d.expiry<tehranDay())fail('بچ سالم و غیرمنقضی لازم است.');guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',r.id,r.payload);return d;};
 p.workerAllocations=p.workerAllocations||[];
 if(b.mode==='allocate'){
  inventory();if(unit.reconciliation?.state==='approved'||unit.finalized)fail('تجهیز در مرحله نهایی‌سازی است.');const m=position(text(b.positionId)),itemId=text(b.batchId),d=batch(itemId),q=scaled(b.quantity);if(!unit.approved||!unit.lines.some((l:any)=>l.partCode===d.partCode&&l.unit===d.unit))fail('قطعه باید در BOM مصوب پروژه باشد.');if(![itemId,d.code].includes(batchScanCode(b.scannedCode)))fail('بچ تحویلی را اسکن کنید.');entry(itemId,'line',-q);entry(itemId,workerStock(m.id),q);p.workerAllocations.push({id:b.id,unitId:unit.id,positionId:m.id,positionName:m.name,batchId:itemId,partCode:d.partCode,unit:d.unit,quantity:q,...stamp});unit.quality=null;unit.reconciliation=null;unit.executionState='allocated';const existingBuild=s.entities.find((e:any)=>e.id===unit.deviceId&&e.type==='build');if(existingBuild)put(existingBuild.id,'build',{...existingBuild.data,state:'planned',latestQc:null});
 }else if(b.mode==='request_quality'){
  foreman();if(!unit.approved)fail('BOM پروژه باید تأیید شده باشد.');if(unit.finalized)fail('تجهیز نهایی شده است.');const base=s.boms.find((v:any)=>v.id===unit.bomId),product=s.records.find((r:any)=>r.kind==='product'&&r.id===(unit.productId||base?.product_id));if(!product)fail('محصول مبنای تجهیز باید مشخص باشد.');const productData=JSON.parse(product.payload),template:any=b.templateId?await db.prepare('SELECT * FROM quality_templates WHERE id=? AND product_id=?').bind(text(b.templateId),product.id).first():await db.prepare('SELECT * FROM quality_templates WHERE product_id=? ORDER BY version DESC LIMIT 1').bind(product.id).first();
  if(!template){unit.executionState='awaiting_template';unit.qualityRequested=stamp;}
  else{const allocations=p.workerAllocations.filter((a:any)=>a.unitId===unit.id);if(!allocations.length)fail('قطعات پروژه باید به جایگاه‌های تولید تحویل شده باشند.');const day=tehranDay();let deviceId=unit.deviceId;
   if(!deviceId){
    const issue=productSerialIssue(productData,'project');if(issue)fail(issue);
    if(productData.createdAsDraft==='true'&&(p.warranty?.months===undefined||p.warranty?.months===null||p.warranty?.months===''))fail('پیش از صدور سریال، مدت گارانتی را در قرارداد همین پروژه مشخص کنید.');
    guard('EXISTS(SELECT 1 FROM records WHERE id=? AND payload=?)',product.id,product.payload);
    const prefix=serialPrefix(productData.code,day),serial=nextSerials(prefix,s.records.filter((r:any)=>r.kind==='device').map((r:any)=>JSON.parse(r.payload).code),1)[0],planId='project-plan:'+unit.id;deviceId='device:'+serial;unit.deviceId=deviceId;unit.serial=serial;unit.planId=planId;
    stmts.push(db.prepare('INSERT INTO serial_runs(id,product_id,actor,day,payload,created) VALUES(?,?,?,?,?,?)').bind(planId,product.id,actor.userId,day,JSON.stringify({name:productData.name,model:productData.model,code:productData.code,count:1,smallLabels:0,operator:actor.name}),now),db.prepare('INSERT INTO serial_reservations(serial,run_id,product_id) VALUES(?,?,?)').bind(serial,planId,product.id),db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'device',?,?)").bind(deviceId,JSON.stringify({product:product.id,productName:productData.name,productCode:productData.code,code:serial,model:productData.model,date:day,projectId:source.id,projectUnitId:unit.id,warrantyMonths:p.warranty?.months,warrantyBasis:'project'}),now));put(planId,'plan',{productId:product.id,count:1,day,bomId:unit.bomId,templateId:template.id,projectId:source.id,projectUnitId:unit.id});}
   const oldBuild=s.entities.find((e:any)=>e.id===deviceId&&e.type==='build');if(oldBuild?.data.lineReceived)fail('محصول قبلاً دریافت شده است.');put(deviceId,'build',{...(oldBuild?.data||{}),deviceId,planId:unit.planId,projectId:source.id,projectUnitId:unit.id,workflowVersion:4,bomId:unit.bomId,templateId:template.id,state:'prepared',assembler:'تیم پروژه '+p.title,materials:allocations.map((a:any)=>({batchId:a.batchId,partCode:a.partCode,quantity:a.quantity,positionId:a.positionId})),latestQc:null});unit.executionState='awaiting_quality';unit.qualityRequested=stamp;
  }
 }else if(b.mode==='reconcile'){
  inventory();const build=s.entities.find((e:any)=>e.id===unit.deviceId&&e.type==='build');if(build?.data.latestQc?.verdict!=='pass'||unit.finalized)fail('ابتدا کنترل کیفیت سریال باید تأیید شود.');if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>200)fail('فهرست تطبیق لازم است.');
  const allocations=p.workerAllocations.filter((a:any)=>a.unitId===unit.id),groups=new Map<string,number>();for(const a of allocations){const key=a.positionId+'|'+a.batchId;groups.set(key,(groups.get(key)||0)+a.quantity);}const seen=new Set<string>();const lines=b.lines.map((l:any)=>{const key=text(l.positionId)+'|'+text(l.batchId);if(seen.has(key)||!groups.has(key))fail('ردیف تطبیق خارج از تحویل یا تکراری است.');seen.add(key);const used=zero(l.used),nonconforming=zero(l.nonconforming),kept=zero(l.kept),d=batch(l.batchId);if(used+nonconforming+kept!==groups.get(key))fail('جمع مصرف، نامنطبق و مانده سالم باید برابر تحویل پروژه باشد.');return {positionId:l.positionId,batchId:l.batchId,partCode:d.partCode,unit:d.unit,used,nonconforming,kept};});if(seen.size!==groups.size)fail('همه قطعات تحویلی پروژه را تطبیق دهید.');
  unit.reconciliation={id:b.id,state:'pending_approval',lines,qcReportId:build.data.latestQc.reportId,prepared:stamp};unit.executionState='awaiting_line_approval';
 }else if(b.mode==='approve_reconciliation'){
  foreman();if(unit.reconciliation?.state!=='pending_approval')fail('تطبیق آماده تأیید نیست.');unit.reconciliation={...unit.reconciliation,state:'approved',approval:stamp};unit.executionState='awaiting_finalization';
 }else if(b.mode==='return_reconciliation'){
  foreman();if(unit.reconciliation?.state!=='pending_approval')fail('تطبیق آماده بررسی نیست.');unit.reconciliation={...unit.reconciliation,state:'returned',reason:text(b.reason,4000),returned:stamp};unit.executionState='awaiting_reconciliation';
 }else if(b.mode==='finalize'){
  inventory();const rec=unit.reconciliation,build=s.entities.find((e:any)=>e.id===unit.deviceId&&e.type==='build');if(rec?.state!=='approved'||unit.finalized||build?.data.latestQc?.verdict!=='pass'||build.data.latestQc.reportId!==rec.qcReportId)fail('تطبیق مصوب و کنترل کیفیت معتبر لازم است.');if(unit.serial!==String(b.scannedCode).trim())fail('سریال پروژه را اسکن کنید.');const finalLines=new Map<string,any>();
  for(const l of rec.lines){if(l.used+l.nonconforming+l.kept>stock(l.batchId,workerStock(l.positionId)))fail('موجودی نزد کارگر برای نهایی‌سازی کافی نیست؛ هیچ مصرفی ثبت نشد.',409);if(l.used){entry(l.batchId,workerStock(l.positionId),-l.used);const key=l.partCode+'|'+l.unit,old=finalLines.get(key)||{partCode:l.partCode,unit:l.unit,quantity:0};old.quantity+=l.used;finalLines.set(key,old);p.movements.push({id:b.id+':'+l.batchId+':'+l.positionId,operationId:b.id,unitId:unit.id,kind:'consume',lotId:rec.id,batchId:l.batchId,quantity:l.used,...stamp});}if(l.nonconforming){entry(l.batchId,workerStock(l.positionId),-l.nonconforming);entry(l.batchId,'nonconforming',l.nonconforming);p.movements.push({id:b.id+':scrap:'+l.batchId+':'+l.positionId,operationId:b.id,unitId:unit.id,kind:'scrap',lotId:rec.id,batchId:l.batchId,quantity:l.nonconforming,...stamp});put('worker-nc:'+b.id+':'+l.batchId+':'+l.positionId,'worker_nonconforming',{positionId:l.positionId,batchId:l.batchId,quantity:l.nonconforming,remaining:l.nonconforming,state:'pending',reason:'نامنطبق پروژه '+p.title,projectId:source.id,history:[stamp]});}}
  const finalBomId='project-final-bom:'+unit.id,lines=[...finalLines.values()].map(l=>({...l,quantity:String(l.quantity/1000)}));put(finalBomId,'project_final_bom',{projectId:source.id,unitId:unit.id,deviceId:unit.deviceId,productId:JSON.parse(s.records.find((r:any)=>r.id===unit.deviceId).payload).product,baseBomId:unit.bomId,lines,approval:rec.approval,created:stamp});
  unit.finalized=stamp;unit.executionState='finished_in_line';unit.finalBomId=finalBomId;unit.quality={reference:rec.qcReportId,...stamp};entry(unit.deviceId,'line_finished',1000);put(unit.deviceId,'build',{...build.data,state:'assembled',projectFinalBomId:finalBomId,lineReceived:true,materialsConsumed:true,lineReceipt:stamp,packagedAt:now});
 }else fail('عملیات اجرای پروژه معتبر نیست.');
 p.history.push({id:b.id,mode:'execution_'+b.mode,unitId:unit.id,...stamp});put(source.id,'build_project',p);
 guard('(SELECT COALESCE(SUM(revision),0) FROM flow_entities)=?',s.entities.reduce((n:number,e:any)=>n+e.revision,0));guard('(SELECT COUNT(*) FROM flow_entities)=?',s.entities.length);guard('(SELECT COUNT(*) FROM inventory_entries)=?',s.entries.length);
 for(const [key,q] of deltas){const [itemId,wh]=JSON.parse(key);if(stock(itemId,wh)+q<0)fail('موجودی کافی نیست.',409);stmts.push(db.prepare('INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,?,0) ON CONFLICT(item_id,warehouse) DO NOTHING').bind(itemId+'@'+wh,itemId,wh),db.prepare('UPDATE inventory_balances SET quantity=quantity+? WHERE item_id=? AND warehouse=?').bind(q,itemId,wh),db.prepare('INSERT INTO inventory_entries(id,operation_id,item_id,warehouse,delta) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),b.id,itemId,wh,q));}
 for(const [id,w] of writes){const old=s.entities.find((e:any)=>e.id===id);stmts.push(old?db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify(w.data),now,id,old.revision):db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,w.type,JSON.stringify(w.data),now,now));}
 await db.batch([db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(b.id,'project_execution_'+b.mode,signature,actor.userId,now),...guards,...await supplyLock(db,b.id),...stmts,...holdChecks(db,b.id,touched),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.userId,source.id,'project_execution_'+b.mode,signature,now)]);
 await drainAccountingQueue().catch(()=>{});return json({saved:true});
 }catch(e){return accessResponse(e)||Response.json({error:'ثبت اجرای پروژه انجام نشد؛ اطلاعات هم‌زمان تغییر کرده است.'},{status:409})}}
