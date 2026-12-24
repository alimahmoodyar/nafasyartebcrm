import {suggestBatchNumber,BATCH_SCHEME} from './batch-number';
import {reservedBatchCodes} from './batch-code-reservations';
import {tehranDay} from './serials';
import {AccessError} from './authorization';

type Tx={
 db:D1Database;stmts:D1PreparedStatement[];now:string;
 guard:(sql:string,...args:any[])=>void;
 entry:(item:string,stage:string,quantity:number)=>void;
 put:(id:string,type:string,data:any)=>void;
};
type Lot={
 materialId:string;partCode:string;name:string;unit:string;warehouseId:string;
 quantity:number;source:'opening_ready'|'opening_nc'|'opening_hold'|'opening_quality'|'line_output'|'line_reject';
 operationId:string;actor:string;routineLotId?:string;parentBatchId?:string;reference?:string;
};
export async function postSemiBatch(tx:Tx,l:Lot,codes?:string[]){
 const {db,now,stmts,entry,guard,put}=tx;
 if(!Number.isSafeInteger(l.quantity)||l.quantity<=0)throw new AccessError('مقدار بچ معتبر نیست.',400);
 const reserved=codes??await reservedBatchCodes(),day=tehranDay();
 const code=suggestBatchNumber(l.partCode,day,reserved).code,id='batch:'+code;
 reserved.push(code);
 const stage=l.source==='opening_hold'?'line_qc':l.source==='line_reject'||l.source==='opening_nc'?'nonconforming':'line';
 const batch={...l,...(l.source==='opening_nc'?{lineOpeningId:l.operationId}:{}),code,part:l.name,date:day,quantity:String(l.quantity/1000),batchScheme:BATCH_SCHEME,
  origin:l.source.startsWith('opening_')?'period_opening':'worker_output',
  status:l.source==='opening_nc'?'موجودی ابتدای دوره':stage==='line'?'تأیید':stage==='line_qc'?'منتظر کنترل کیفیت':'رد',
  supplier:l.routineLotId?'ساخت داخل':'موجودی آغازین خط'};
 guard("NOT EXISTS(SELECT 1 FROM records WHERE kind='batch' AND json_extract(payload,'$.code')=?)",code);
 stmts.push(db.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").bind(id,JSON.stringify(batch),now),
  db.prepare('INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)').bind(id,l.partCode,l.unit,now));
 entry(id,stage,l.quantity);
 if(l.source==='line_reject')put('worker-nc:'+id,'worker_nonconforming',{batchId:id,warehouseId:l.warehouseId,origin:l.source,
  quantity:l.quantity,remaining:l.quantity,state:'pending',reason:'نامنطبق تولید خط · '+l.name+' · '+code,history:[{mode:'quality',actor:l.actor,at:now}]});
 if(stage==='line')put(id,'receipt',{...l,batchId:id,accepted:l.quantity,rejected:0,state:'stored',day,expiry:''});
 return {id,code};
}

export function openingReviews(entities:any[]){
 return entities.filter(e=>e.type==='period_opening'&&e.data.semi===true&&e.data.pending>0)
  .map(({id,revision,data:d})=>({id,revision,name:d.name,code:d.code,unit:d.unit,lot:d.holdCode,pending:d.pending,warehouse:d.warehouseName}));
}

// Held stock never belongs to the available balance. Record every partial decision
// on the new count row and keep the original counted quantity unchanged.
export async function releaseOpening(tx:Tx,b:any,row:any,actor:string){
 const d=row.data;
 if(!d.semi||!d.holdId||!d.pending||row.revision!==b.revision)throw new AccessError('ماندهٔ کنترل کیفیت تغییر کرده است.',409);
 if(!['pass','fail'].includes(b.verdict)||!Number.isSafeInteger(b.quantity)||b.quantity<1||b.quantity>d.pending||
  (d.unit==='عدد'&&b.quantity%1000)||typeof b.reference!=='string'||!b.reference.trim()||b.reference.length>300)
  throw new AccessError('مقدار، نتیجه و مرجع آزمون را بررسی کنید.',400);
 const n=b.quantity,reference=b.reference.trim();
 tx.guard("EXISTS(SELECT 1 FROM inventory_balances WHERE item_id=? AND warehouse='line_qc' AND quantity=?)",d.holdId,d.pending);
 tx.entry(d.holdId,'line_qc',-n);
 let batchId=d.holdId;
 if(b.verdict==='pass'){
  const lot=await postSemiBatch(tx,{source:'opening_quality',materialId:d.itemId,partCode:d.code,name:d.name,unit:d.unit,
   warehouseId:d.warehouseId,quantity:n,parentBatchId:d.holdId,actor,reference,operationId:b.id});
  batchId=lot.id;
 }else{
  tx.entry(d.holdId,'nonconforming',n);
  tx.put('worker-nc:'+b.id,'worker_nonconforming',{batchId:d.holdId,warehouseId:d.warehouseId,origin:'opening_hold',
   quantity:n,remaining:n,state:'pending',reason:'رد کیفیت موجودی آغازین خط · '+d.name+' · '+d.holdCode,history:[{mode:'opening_quality',actor,at:tx.now}]});
 }
 tx.put(row.id,row.type,{...d,pending:d.pending-n,quality:[...d.quality,{at:tx.now,actor,operationId:b.id,reference,verdict:b.verdict,quantity:n,batchId}]});
}
