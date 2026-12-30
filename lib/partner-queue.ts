import {storage} from './storage';
import {dayAt} from './duties';
import {salesRows,salesLock} from './sales';
import {rial} from './sales-contract';
import {buyerCredit,distribute,heldUnits,liveOffer,quotaFor,remainder,type Demand} from './partner-allocation';
import {qmsDispatchGuard} from './qms-release';

import {outstandingUnits} from './sale-quantity';

export async function availableDevices(db:D1Database,productId:string,limit:number,operation:string,excluded?:ReadonlySet<string>){
 const devices:any[]=[],held=(await outstandingUnits(db,productId)).get(productId);
 for(let offset=0;devices.length<limit;offset+=100){
  const page=(await db.prepare("SELECT f.id,f.revision,f.data FROM flow_entities f JOIN records r ON r.id=f.id JOIN inventory_balances b ON b.item_id=f.id AND b.warehouse='finished' AND b.quantity=1000 WHERE f.type='build' AND json_extract(f.data,'$.state')='finished' AND NOT EXISTS(SELECT 1 FROM flow_entities wh WHERE wh.id=json_extract(f.data,'$.warehouseId') AND (json_extract(wh.data,'$.officeSourceId')<>'' OR json_extract(wh.data,'$.directOffice')=1)) AND json_extract(r.payload,'$.product')=? ORDER BY json_extract(f.data,'$.receivedAt'),f.id LIMIT 100 OFFSET ?").bind(productId,offset).all()).results;
  for(const row of page){
   if(excluded?.has(String(row.id)))continue;
   const build=JSON.parse(String(row.data)),wh=build.warehouseId||'';
   if(build.latestQc!==undefined&&build.latestQc?.verdict!=='pass')continue;
   try{
    await qmsDispatchGuard(String(row.id),operation);
    const skip=held?.get(wh)||0;
    if(skip){held!.set(wh,skip-1);continue;}
    devices.push(row);
   }
   catch(error){if((error as any)?.status!==409)throw error}
   if(devices.length>=limit)break;
  }
  if(page.length<100)break;
 }
 return devices;
}
export async function readyItems(db:D1Database,rows:any[],items:Demand[],now:string,id:string,exclude='',excluded?:ReadonlySet<string>){
 const part:Demand[]=[];
 for(const item of items){
  const held=heldUnits(rows,item.productId,now,exclude);
  const count=(await availableDevices(db,item.productId,item.quantity+held,id,excluded)).length-held;
  if(count>0)part.push({productId:item.productId,quantity:Math.min(count,item.quantity)});
 }
 return part;
}
export async function advancePartnerQueue(){
 const db=storage(),now=new Date().toISOString(),id=crypto.randomUUID(),today=dayAt();
 const pending=await db.prepare("SELECT id FROM flow_entities WHERE type='sales_request' AND json_extract(data,'$.state') IN ('waiting','choice','ready') LIMIT 1").first();
 if(!pending)return;
 const locks=await salesLock(db,id),rows=await salesRows(),updates:D1PreparedStatement[]=[];
 const requests=rows.filter(x=>x.type==='sales_request');
 const update=(x:any,change:any)=>updates.push(db.prepare('UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=?').bind(JSON.stringify({...x.data,...change}),now,x.id,x.revision));
 for(const x of requests)if(['ready','choice'].includes(x.data.state)&&!liveOffer(x.data,now))update(x,{state:'expired',offer:[]});
 const agents=new Map(rows.filter(x=>x.type==='sales_agent'&&x.data.active).map(x=>[x.id,x]));
 const waiting=requests.filter(x=>x.data.state==='waiting'&&agents.has(x.data.agentId)&&rial(buyerCredit(rows,agents.get(x.data.agentId),today).overdue)===BigInt(0));
 const offers=new Map<string,Demand[]>();
 for(const productId of new Set<string>(waiting.flatMap(x=>x.data.items.map((l:Demand)=>l.productId)))){
  const demand=waiting.flatMap(x=>{
   const line=x.data.items.find((l:Demand)=>l.productId===productId);
   if(!line)return [];
   const buyer=x.data.agentId,quota=quotaFor(rows,agents.get(buyer),productId,now);
   const held=heldUnits(requests.filter(y=>y.data.agentId===buyer),productId,now);
   return [{id:x.id,buyer,qty:line.quantity,limit:quota?Math.max(0,quota.left-held):Infinity}];
  });
  const units=(await readyItems(db,rows,[{productId,quantity:demand.reduce((n,x)=>n+x.qty,0)}],now,id))[0]?.quantity||0;
  const limited=demand.some(d=>Number.isFinite(d.limit));
  let free=units;
  // Protect the monthly share of buyers who have not yet placed an order.
  let protectedUnits=0;
  if(limited)for(const agent of agents.values()){
   if(!['representative','reseller'].includes(agent.data.kind))continue;
   const cap=quotaFor(rows,agent,productId,now);
   const held=heldUnits(requests.filter(y=>y.data.agentId===agent.id),productId,now);
   const requested=demand.filter(d=>d.buyer===agent.id).reduce((n,d)=>n+d.qty,0);
   protectedUnits+=Math.max(0,(cap?.left||0)-held-requested);
  }
  const first=limited?distribute(units,demand,false):null;
  const assigned=first?[...first.values()].reduce((a,b)=>a+b,0):0;
  const plan=limited?distribute(Math.max(assigned,units-protectedUnits),demand,true):new Map(demand.map(x=>{const qty=Math.min(x.qty,free);free-=qty;return [x.id,qty]}));
  for(const [key,quantity] of plan)if(quantity)offers.set(key,[...(offers.get(key)||[]),{productId,quantity}]);
 }
 for(const x of waiting){
  const offer=offers.get(x.id)||[],partial=remainder(x.data.items,offer).length>0;
  if(!offer.length||partial&&x.data.together)continue;
  update(x,{offer,state:partial?'choice':'ready',offeredAt:now,until:new Date(Date.parse(now)+86400000).toISOString()});
 }
 if(updates.length)await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'sales_queue','{}','system',?,1)").bind(id,now),...locks,...updates]);
}
