// A hold is in whole devices. It never names a physical serial.
export type QuantityHold={id:string;count:number};
export function quantityByWarehouse(builds:{warehouseId?:string}[]):QuantityHold[]{
 const counts=new Map<string,number>();
 for(const b of builds){const id=b.warehouseId||'';counts.set(id,(counts.get(id)||0)+1)}
 return Array.from(counts,([id,count])=>({id,count}));
}
export function matchesHolds(expected:QuantityHold[],actual:QuantityHold[]){
 return expected.length===actual.length&&actual.every(a=>expected.some(h=>h.id===a.id&&h.count===a.count));
}
export function flexibleSale(d:any){
 return !!d.salesOrderId&&!d.replacementReturnId&&!d.shippingPackages?.length&&d.state==='reserved';
}

const heldSQL=`SELECT json_extract(s.data,'$.productId') product,
 json_extract(h.value,'$.id') wh,SUM(json_extract(h.value,'$.count')) units
 FROM flow_entities s,json_each(s.data,'$.quantityHolds') h
 WHERE s.type='sale' AND json_extract(s.data,'$.state')='reserved'`;
export async function outstandingUnits(db:D1Database,product?:string){
 const q=db.prepare(heldSQL+(product?" AND json_extract(s.data,'$.productId')=?":"")+" GROUP BY product,wh");
 const rows=(await (product?q.bind(product):q).all()).results;
 const byProduct=new Map<string,Map<string,number>>();
 for(const r of rows){
  const key=String(r.product),pool=byProduct.get(key)||new Map<string,number>();
  pool.set(String(r.wh),Number(r.units));byProduct.set(key,pool);
 }
 return byProduct;
}

// Check in the same D1 batch, after reserving or before a competing stock exit.
// No check on unrelated products or warehouses, or where no quantity holds exist.
export function capacityGuard(db:D1Database,id:string,product:string,wh:string,leaving=0){
 return db.prepare(`UPDATE inventory_operations SET guard=0 WHERE id=? AND EXISTS(
  SELECT 1 FROM (${heldSQL} AND json_extract(s.data,'$.productId')=? AND json_extract(h.value,'$.id')=? GROUP BY product,wh)
  WHERE units+? > (SELECT COUNT(*) FROM flow_entities f JOIN records r ON r.id=f.id
   JOIN inventory_balances b ON b.item_id=f.id AND b.warehouse='finished' AND b.quantity=1000
   WHERE f.type='build' AND json_extract(f.data,'$.state')='finished' AND json_extract(r.payload,'$.product')=?
   AND COALESCE(json_extract(f.data,'$.warehouseId'),'')=?
   AND (json_type(f.data,'$.latestQc') IS NULL OR json_extract(f.data,'$.latestQc.verdict')='pass'))
 )`).bind(id,product,wh||'',leaving,product,wh||'');
}
