export type DeliveryStep={day:string;quantity:number};
export const cutoverAction:Record<string,string>={
 draft:'تکمیل و ارسال برای خریدار',returned:'اصلاح و ارسال دوباره',buyer:'تطبیق سوابق و ارسال به مالی',
 finance:'تطبیق سوابق و تأیید مالی',approved:'رزرو و پیگیری تحویل'
};
export const cutoverStart=(row:any)=>row.data.stageSince||row.updated||row.created;
export const cutoverOrderId=(row:any,index:number)=>row.id+':order:'+index;
export function deliveryProgress(line:any,shipped:number,reserved:number,free:number|undefined,nearDay:string){
 const remaining=Math.max(0,(line.quantity||0)-shipped);
 let consumed=Math.max(0,shipped-(line.shippedBeforePlan||0));
 const steps=(line.schedule||[]).map((step:DeliveryStep)=>{
  const done=Math.min(consumed,step.quantity);
  consumed-=done;
  return {...step,done,left:step.quantity-done};
 });
 const pending=steps.filter((p:any)=>p.left>0);
 const near=pending.reduce((n:number,p:any)=>n+(p.day<=nearDay?p.left:0),0);
 const planned=pending.reduce((n:number,p:any)=>n+p.left,0);
 return {remaining,steps,planned,unplanned:Math.max(0,remaining-planned),next:pending[0]?.day||'',near,
  shortage:free===undefined?undefined:Math.max(0,near-reserved-free)};
}

// Match finished-goods reservation eligibility. Count serials only, never expose their IDs.
export async function cutoverAvailability(db:D1Database,rows:any[]){
 const ids=new Set<string>();
 for(const row of rows)for(const line of row.data.orders||[])if(line.schedule?.length&&line.productId)ids.add(line.productId);
 const counts:Record<string,number>=Object.create(null);
 if(!ids.size)return counts;
 const result=await db.prepare(`SELECT json_extract(r.payload,'$.product') product, COUNT(*) n
 FROM flow_entities f JOIN records r ON r.id=f.id AND r.kind='device'
 WHERE f.type='build' AND json_extract(f.data,'$.state')='finished'
 AND json_extract(r.payload,'$.product') IN (SELECT value FROM json_each(?))
 AND NOT EXISTS(SELECT 1 FROM flow_entities wh WHERE wh.id=json_extract(f.data,'$.warehouseId')
 AND (json_extract(wh.data,'$.officeSourceId')<>'' OR json_extract(wh.data,'$.directOffice')=1))
 GROUP BY json_extract(r.payload,'$.product')`).bind(JSON.stringify([...ids])).all<{product:string;n:number}>();
 for(const id of ids)counts[id]=0;
 for(const r of result.results)counts[r.product]=r.n;
 return counts;
}
