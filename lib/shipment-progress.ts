// Read model only. A transport can cover several sales lines of one order.
export type Shipment={
 id:string;state:string;productId:string;count:number;deviceIds?:string[];
 devices?:{id:string;serial:string}[];packedAt?:string;dispatchedAt?:string;deliveredAt?:string;
 transport?:{id:string;state:string;route?:string;driverName?:string;code?:string;due?:string;packages?:number;
  pickedCount?:number;pickupMissing?:number;pickedAt?:string;collectedDay?:string;
  carrierAt?:string;carrierDay?:string;offeredAt?:string;offeredDay?:string;
  receiptAt?:string;deliveredAt?:string;receipt?:{day?:string};receivedDeviceIds?:string[];
  carrier?:string;tracking?:string;waybill?:string;waybillFileId?:string;imageMime?:string;awaitingWaybill?:boolean
 }|null;
};
export function receivedUnits(s:Shipment){
 if(['delivered','consignment_received'].includes(s.state))return s.count;
 const ids=new Set(s.transport?.receivedDeviceIds||[]);
 return (s.deviceIds||[]).filter(id=>ids.has(id)).length;
}
export function shipmentGroups(rows:Shipment[]){
 const groups=new Map<string,Shipment[]>();
 for(const s of rows){
  if(s.state==='cancelled')continue;
  const key=s.transport?'mission-'+s.transport.id:'line-'+s.id;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(s);
 }
 return Array.from(groups.values());
}
export function shipmentTotals(rows:Shipment[]){
 let sent=0,received=0;
 for(const s of rows)if(['in_transit','delivered','consignment_received'].includes(s.state)){
  sent+=s.count;received+=receivedUnits(s);
 }
 return {sent,received};
}
export function shipmentLabel(s:Shipment){
 const t=s.transport;
 if(!t)return '';
 if(t.state==='disputed')return 'مغایرت در دریافت';
 if(t.state==='delivered')return 'دریافت تأیید شد';
 if(t.state==='requested')return 'در انتظار تعیین راننده';
 if(t.state==='assigned')return t.pickupMissing?'کسری هنگام دریافت راننده':t.pickedCount?'دریافت بخشی از بار توسط راننده':'در انتظار دریافت راننده';
 if(t.state==='collected')return t.route==='carrier'?'نزد راننده، در انتظار تحویل به باربری':'نزد راننده';
 if(t.awaitingWaybill)return 'تحویل باربری، در انتظار بارنامه';
 if(t.state==='carrier'||t.state==='offered')return t.receivedDeviceIds?.length?'در انتظار دریافت باقی محموله':'در انتظار تأیید دریافت';
 return '';
}
export function shipmentSteps(group:Shipment[]){
 const t=group[0].transport!;
 const direct=t.route==='direct'||t.state==='offered'||!!t.offeredAt;
 const handed=['carrier','offered','disputed','delivered'].includes(t.state);
 const picked=handed||t.state==='collected';
 const packed=group.map(s=>s.packedAt).filter(Boolean).sort();
 const dispatched=group.map(s=>s.dispatchedAt).filter(Boolean).sort();
 return [
  {label:'آماده‌سازی انبار',done:true,at:packed.length===group.length?packed[packed.length-1]:undefined},
  {label:'خروج از انبار',done:true,at:dispatched[dispatched.length-1]},
  {label:'دریافت راننده',done:picked,at:t.pickedAt,day:t.collectedDay},
  {label:direct?'تحویل مستقیم':t.route==='carrier'||t.carrier||t.carrierAt?'تحویل به باربری':'تحویل به مقصد',done:handed,at:direct?t.offeredAt:t.carrierAt,day:direct?t.offeredDay:t.carrierDay},
  {label:'تأیید دریافت',done:t.state==='delivered',at:t.deliveredAt||group[0].deliveredAt,day:t.state==='delivered'?t.receipt?.day:undefined}
 ];
}
export function elapsed(from?:string,to?:string){
 if(!from||!to)return '';
 const minutes=Math.floor((Date.parse(to)-Date.parse(from))/60000);
 if(!Number.isFinite(minutes)||minutes<0)return '';
 if(minutes===0)return 'کمتر از یک دقیقه';
 const units=[[Math.floor(minutes/1440),'روز'],[Math.floor(minutes%1440/60),'ساعت'],[minutes%60,'دقیقه']] as const;
 return units.filter(([v])=>v>0).map(([v,label])=>v.toLocaleString('fa-IR')+' '+label).join(' و ');
}
