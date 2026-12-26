import type {CartableRow} from './cartable-view';
import {parseWarehouseTarget} from './warehouse-workspace';
import {isFloorLocation} from './warehouse-floor';

export const centralGroups=['locations','operations','supply','dispatch'] as const;
export type CentralGroup=typeof centralGroups[number];
export type CentralQueue={rows:CartableRow[]; waiting:CartableRow[]; limited:boolean};
export function centralQueue(data:any,rows:CartableRow[]):CentralQueue {
 return {rows:rows.filter(r=>r.source.state!=='awaiting_other_reviewer'),
  waiting:rows.filter(row=>row.source.state==='awaiting_other_reviewer'),
  limited:!!data.limited||!!data.positionWorkHasMore};
}
export function centralTaskGroup(row:CartableRow):CentralGroup {
 const target=String(row.source.centralWork?.target||row.source.target||'');
 const section=row.source.section||row.source.data?.sourceSection||'';
 const route=parseWarehouseTarget(target);
 if(section==='fulfillment'||section==='transport'||section==='after-sales'||section==='service-office'||route?.view==='dispatch'||route?.source==='after-sales')return 'dispatch';
 if(section==='sourcing'||route?.source==='sourcing'||route?.view==='warehouse-supply')return 'supply';
 if(target.startsWith('inventory-counts:')||route?.view==='materials'||route?.view==='stock'||route?.view==='batches')return 'locations';
 return 'operations';
}
export function warehouseAddress(code?:string|null){
 if(!code)return '';
 const fa=(n:number)=>n.toLocaleString('fa-IR');
 if(isFloorLocation(code)){
  const slot=Number(code.slice(-2))-1;
  return 'سالن ۱، ردیف '+fa(1+Math.floor(slot/6))+'، دهنه '+fa(1+slot%6);
 }
 const parts=code.split('-');
 if(parts.length!==4||parts.some(x=>!x.trim()))return '';
 return ['راهرو','قفسه','طبقه','خانه'].map((name,i)=>name+' '+parts[i].replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[+d])).join('، ');
}
