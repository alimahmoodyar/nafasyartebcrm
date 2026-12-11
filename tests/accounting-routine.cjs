const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),cache={};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>n==='./financial-access'?{financialAccess:()=>true}:n.startsWith('.')?load(path.resolve(path.dirname(file),n+'.ts')):require(n),Map,Set,BigInt,JSON,Intl,Date,Error,structuredClone});return exports;}
const {traceReceiptValue}=load('lib/accounting-valuation.ts'),{calculateCosts,moneyMicro,periodCosts}=load('lib/costing.ts');
const src={batches:[{id:'root',quantity:6000,partCode:'A',unit:'each'},{id:'semi',quantity:2000,partCode:'B',unit:'each',routineLotId:'lot'},{id:'semi2',quantity:1000,partCode:'C',unit:'each',routineJobId:'job2'}],orders:[],operations:[],entries:[],entities:[{id:'lot',type:'routine_lot',data:{received:2,pending:0,ready:[0,0],rework:[0,0],movements:[{operationId:'stage1'},{operationId:'stage2'}],cost:{materials:'20',labor:'4',overhead:'2',unitCost:'13'}}},{id:'lot2',type:'routine_lot',data:{received:1,pending:0,ready:[0],rework:[0],movements:[{operationId:'stage3'}],cost:{materials:'13',labor:'0',overhead:'0',unitCost:'13'}}},{id:'job2',type:'routine_job',data:{lotId:'lot2'}},{id:'device',type:'build',data:{state:'delivered',saleId:'sale'}},{id:'sale',type:'sale',data:{state:'delivered',deviceIds:['device'],invoiceId:'invoice'}},{id:'invoice',type:'sales_invoice',data:{reference:'INV1'}}]};
function op(id,kind,payload,entries){src.operations.push({id,kind,payload:JSON.stringify(payload),created:'2026-11-01T00:00:00Z',sequence:src.operations.length+1});src.entries.push(...entries.map(([item_id,warehouse,delta])=>({id:src.entries.length+Math.random(),operation_id:id,item_id,warehouse,delta})));}
op('shelve','flow_shelve',{},[['root','quarantine',-6000],['root','raw',6000]]);
op('stage1','routine_output',{jobId:'job1'},[['root','raw',-1000]]);
op('stage2','routine_output',{lotId:'lot'},[['root','raw',-1000]]);
op('quality','routine_quality',{lotId:'lot'},[['semi','quarantine',2000]]);
op('release','flow_shelve',{},[['semi','quarantine',-2000],['semi','raw',2000]]);
op('stage3','worker_receive_output',{jobId:'job2'},[['semi','raw',-1000],['semi2','line',1000]]);
op('assemble','flow_build',{deviceId:'device'},[['semi2','line',-1000],['device','line_finished',1000]]);
function totals(amount){const a=traceReceiptValue(src,'root',amount);assert.equal(a.reduce((n,v)=>n+moneyMicro(v.amount),0n),moneyMicro(amount));return Object.fromEntries(a.map(x=>[x.kind+':'+(x.dimensions.pool||x.dimensions.device||x.dimensions.routineLot),x.amount]));}
assert.deepEqual(totals('60'),{'inventory:A|each':'40','inventory:B|each':'10','cogs:device':'10'});
assert.deepEqual(totals('66'),{'inventory:A|each':'44','inventory:B|each':'11','cogs:device':'11'});
const copy=structuredClone(src);copy.entities.find(e=>e.id==='lot').data.cost=null;assert.throws(()=>traceReceiptValue(copy,'root','60'),/نیمه‌ساخته/);
copy.operations=copy.operations.slice(0,3);copy.entries=copy.entries.filter(e=>['shelve','stage1','stage2'].includes(e.operation_id));const wip=traceReceiptValue(copy,'root','60');assert.equal(wip.find(a=>a.dimensions.routineLot==='lot').amount,'20');
const costing={...src,boms:[],records:src.batches.map(b=>({id:b.id,kind:'batch',payload:JSON.stringify({...b,quantity:String(b.quantity/1000)})})),entities:[...src.entities,{id:'raw-price',type:'cost_price',data:{batchId:'root',unitCost:'11'}},{id:'semi-price',type:'cost_price',data:{batchId:'semi',unitCost:'13'}},{id:'semi2-price',type:'cost_price',data:{batchId:'semi2',unitCost:'13'}}]};
const result=calculateCosts(costing),first=result.batches.find(b=>b.id==='semi').price.data,second=result.batches.find(b=>b.id==='semi2').price.data;
assert.equal(first.totalValue,'28');assert.equal(first.unitCost,'14');assert.equal(first.approvedUnitCost,'13');assert.equal(second.totalValue,'14');assert.equal(result.devices[0].material,'14');assert.equal(costing.entities.find(e=>e.id==='semi-price').data.unitCost,'13');
console.log('PASS routine valuation: two stages and chained worker output, quarantine release, exact raw40/semi10/COGS10 ->44/11/11; unapproved downstream blocked; WIP20 retained; current semi cost28 includes labor6 once and propagates14 to device without changing approved history.');

const routineJob={id:'routine-example',type:'routine_job',data:{
 day:'2026-11-01',lotId:'lot',memberId:'member',stage:0,state:'closed',assigned:60,start:0,end:360,
 downtimeMinutes:60,leaveMinutes:0,restMinutes:0,setupMinutes:0,step:{title:'مونتاژ',seconds:360},
 policy:{efficiencyPercent:100,lowerPercent:100,upperPercent:100},outputs:[{good:45,scrap:3,rework:1,overtime:false}],
}};
const period={basis:'routine',start:'2026-11-01',end:'2026-11-30',normalMinutes:360,fixedOverhead:'100',methodConfirmed:true};
const original=JSON.stringify(costing);
const report=periodCosts(result,[...costing.entities,routineJob],period);
const row=report.routine.rows[0];
assert.deepEqual([row.planned,row.adjusted,row.good,row.scrap,row.rework,row.unexplained],[60,50,45,3,1,1]);
assert.deepEqual([row.downtimeMinutes,row.unexplainedMinutes,report.minutes],[60,6,270]);
assert.equal(report.complete,true);
assert.equal(report.routine.absorbedFixed,'75');
assert.equal(report.unabsorbedFixed,'25');
assert.equal(moneyMicro(report.routine.absorbedFixed)+moneyMicro(report.unabsorbedFixed),moneyMicro(period.fixedOverhead));
assert.equal(report.devices.length,0,'The same fixed pool cannot also be allocated by device time');
assert.equal(JSON.stringify(costing),original,'No stock valuation, financial source or approved lot cost is rewritten');
assert.deepEqual(report,periodCosts(result,[...costing.entities,routineJob],period),'Repeating the report cannot add another charge');
const open=periodCosts(result,[{...routineJob,data:{...routineJob.data,state:'open'}}],period);
assert.equal(open.complete,false);
assert.equal(open.unabsorbedFixed,'100');
assert.equal(open.routine.rows[0].unexplained,null);
const reviewJob={...routineJob,id:'review-example',data:{...routineJob.data,rework:true}};
const withReview=periodCosts(result,[routineJob,reviewJob],period);
assert.equal(withReview.complete,true,'A closed rework job does not block the period');
assert.equal(withReview.routine.rows.find(row=>row.id===reviewJob.id).earnedSeconds,0);
assert.equal(withReview.routine.absorbedFixed,'75','Reworked output does not absorb the same pool again');
const fractionalJob={...routineJob,data:{...routineJob.data,step:{...routineJob.data.step,seconds:0.75}}};
const fractional=periodCosts(result,[fractionalJob],{...period,normalMinutes:1});
assert.equal(fractional.routine.earnedSeconds,33.75);
assert.equal(fractional.routine.absorbedFixed,'56.25');
assert.equal(fractional.unabsorbedFixed,'43.75');
assert.doesNotThrow(()=>JSON.stringify(fractional));
const aboveCapacity=periodCosts(result,[routineJob],{...period,normalMinutes:180});
assert.equal(aboveCapacity.routine.absorbedFixed,'100');
assert.equal(aboveCapacity.unabsorbedFixed,'0');
console.log('PASS routine period: 60 confirmed downtime minutes, 6 unexplained standard minutes, fixed cost 75 absorbed + 25 unabsorbed, no duplicate allocation or write.');
