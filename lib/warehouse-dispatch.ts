export const dispatchCategories:Record<string,string>={home:'خدمات خانگی',hospital:'خدمات بیمارستانی',product:'محصول نهایی'};
import type {OfficeRepairPartsRequest} from './office-repair-parts';

export type DispatchLine={name:string;code:string;quantity:number;unit:string};
export type DispatchRow={id:string;source:'product'|'service'|'hospital'|'office-repair';sourceId:string;category:string;reference:string;destination:string;created:string;state:string;lines:DispatchLine[]};
export function productDispatchRows(report:any,snapshot:any):DispatchRow[]{
 const groups=new Map<string,DispatchRow>(),sales=report.rows||[];
 const ensure=(id:string,reference:string,destination:string,created:string)=>{let r=groups.get(id);if(!r){r={id:'product:'+id,source:'product',sourceId:id,category:'product',reference,destination,created,state:'منتظر ارسال',lines:[]};groups.set(id,r);}return r;};
 for(const s of sales.filter((s:any)=>!['closed','cancelled'].includes(s.status))){const r=ensure(s.orderId||s.id,s.orderCode||s.shipmentCode,s.destinationName,s.orderDay);r.lines.push({name:s.productName,code:s.productCode,quantity:s.quantity,unit:'دستگاه'});r.state=s.status==='partial'?'دریافت ناقص / مغایرت':r.state==='دریافت ناقص / مغایرت'?r.state:s.status==='reserved'?'آماده ارسال':'در مسیر؛ منتظر دریافت مقصد';}
 // Multiple deliveries can share the same transferred order. Quantify the
 // actionable part even if a previous shipment is still in transit.
 const stages=new Map<string,Map<string,number>>();
 const transferIds=new Set((snapshot.orders||[]).filter((o:any)=>o.data.commitment).map((o:any)=>o.id));
 for(const s of sales){
  if(!transferIds.has(s.orderId)||!['reserved','in_transit','partial'].includes(s.status))continue;
  const counts=stages.get(s.orderId)||new Map<string,number>();
  counts.set(s.status,(counts.get(s.status)||0)+s.quantity);
  stages.set(s.orderId,counts);
 }
 for(const [id,counts] of stages){
  const row=groups.get(id);
  if(row&&counts.size>1)row.state=[['reserved','آماده ارسال'],['in_transit','در مسیر'],['partial','دارای مغایرت']]
   .filter(([state])=>counts.has(state)).map(([state,label])=>counts.get(state)!.toLocaleString('fa-IR')+' '+label).join(' · ');
 }
 // The balance of an imported commitment is a sales obligation, not a picking list.
 // Its open shipment rows were already included above.
 for(const o of snapshot.orders||[])if(!o.data.commitment)for(const l of o.data.lines||[]){const used=(snapshot.sales||[]).filter((s:any)=>s.data.salesOrderId===o.id&&s.data.productId===l.productId&&s.data.state!=='cancelled').reduce((n:number,s:any)=>n+(s.data.count??s.data.deviceIds?.length??0),0),left=l.quantity-used;if(left<=0)continue;const p=(snapshot.rows||[]).find((p:any)=>p.id===l.productId)?.data||{},r=ensure(o.id,o.data.code||o.id,o.data.recipient?.name||'',o.created||'');r.lines.push({name:p.name||l.name||'محصول',code:p.code||'',quantity:left,unit:'دستگاه'});if(r.state!=='دریافت ناقص / مغایرت')r.state='منتظر رزرو / آماده‌سازی';}
 return [...groups.values()];
}
export function serviceDispatchRows(snapshot:any,category:string):DispatchRow[]{
 return (snapshot.orders||[]).filter((o:any)=>['requested','approved'].includes(o.data.state)&&o.data.lines.some((l:any)=>l.received<l.quantity)).map((o:any)=>{const packs=(snapshot.shipments||[]).filter((s:any)=>s.data.orderId===o.id),lines=o.data.lines.filter((l:any)=>l.received<l.quantity).map((l:any)=>({name:l.name||l.partCode,code:l.partCode||'',quantity:(l.quantity-l.received)/1000,unit:(snapshot.materials||[]).find((m:any)=>m.code===l.partCode)?.unit||l.unit||'واحد ثبت‌شده'}));return {id:'service:'+category+':'+o.id,source:'service',sourceId:o.id,category,reference:o.data.code||o.id,destination:(snapshot.agents||[]).find((a:any)=>a.id===o.data.agentId)?.data.name||'نماینده خدمات',created:o.created,state:o.data.state==='requested'?'منتظر تأیید خدمات':o.data.lines.some((l:any)=>l.prepared<l.quantity)?'منتظر آماده‌سازی':packs.some((s:any)=>s.data.state==='prepared')?'آماده ارسال':'در مسیر؛ منتظر دریافت مقصد',lines};});
}
export function officeRepairDispatchRows(rows:{id:string;parts:OfficeRepairPartsRequest}[]):DispatchRow[]{
 return rows.map(({id,parts})=>({id:'office-repair:'+id,source:'office-repair',sourceId:id,category:'home',
  reference:parts.id.slice(0,8),destination:parts.supply?'تأمین انبار خدمات خانگی':'انبار تعمیرات خانگی',created:parts.at,
  state:parts.state==='partial'?'تحویل بخشی از قطعات':'منتظر تحویل قطعه',
  lines:parts.lines.filter(line=>line.delivered<line.quantity).map(line=>({name:line.name,code:line.partCode,quantity:(line.quantity-line.delivered)/1000,unit:line.unit}))
 }));
}
export function hospitalDispatchRows(snapshot:any):DispatchRow[]{
 return (snapshot.rows||[]).filter((r:any)=>r.type==='hospital_part_request'&&['requested','approved','issued','shipped'].includes(r.data.state)).map((r:any)=>({id:'hospital:'+r.id,source:'hospital',sourceId:r.id,category:'hospital',reference:r.data.code||r.id,destination:(snapshot.centers||[]).find((c:any)=>c.id===r.data.centerId)?.data.name||'مرکز بیمارستانی',created:r.created,state:({requested:'منتظر بررسی خدمات',approved:'منتظر حواله انبار',issued:'آماده ارسال',shipped:'در مسیر؛ منتظر دریافت تکنسین'} as Record<string,string>)[r.data.state],lines:[{name:r.data.approvedPartName||r.data.partName,code:r.data.partCode||'',quantity:r.data.quantity,unit:r.data.unit||'عدد'}]}));
}
