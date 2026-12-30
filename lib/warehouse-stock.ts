import {stockQuality} from './stock-quality';
import {warehouseDescendants} from './warehouse-tree';
import type {Session} from './permissions';
export const normalizeStockSearch=(s:string)=>String(s||'').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/\u200c/g,' ').trim();
export type WarehouseStockLocation={location:string;quantity:number};
export type WarehouseStockSummary={key:string;warehouseId:string;warehouseName:string;defaultLocation?:string;quantity:number;locations:WarehouseStockLocation[]};
export function filterWarehouseStock(entries:any[],filters:{kind?:string;query?:string;warehouse?:string;stage?:string;includeChildren?:boolean},warehouses:any[]=[]){
 const scope=filters.warehouse?filters.includeChildren===false?new Set([filters.warehouse]):warehouseDescendants(warehouses,filters.warehouse):null;
 const words=normalizeStockSearch(filters.query||'').split(/\s+/).filter(Boolean);
 return entries.filter(e=>(!filters.kind||e.kind===filters.kind)&&(!scope||scope.has(e.warehouseId))&&(!filters.stage||e.warehouse===filters.stage||filters.stage==='line'&&e.lineStageStock===true)&&words.every(word=>normalizeStockSearch([e.name,e.itemCode,e.legacyCode,e.row.data.code,e.row.data.model,e.warehouseName,e.locations].join(' ')).includes(word)));
}

// Use physical IDs rather than names. Unassigned entries keep their existing
// stage label and never contribute to a named warehouse.
export function warehouseStockBreakdown(entries:any[]):WarehouseStockSummary[]{
 const grouped=new Map<string,Omit<WarehouseStockSummary,'locations'>&{locations:Map<string,number>}>();
 for(const entry of entries){
  if(!(entry.quantity>0))continue;
  const warehouseId=entry.warehouseId||'',warehouseName=entry.warehouseName||'انبار مشخص نشده';
  const key=warehouseId?JSON.stringify(['warehouse',warehouseId]):JSON.stringify(['stage',entry.warehouse,warehouseName]);
  let stock=grouped.get(key);
  if(!stock){
   stock={key,warehouseId,warehouseName,...(entry.defaultLocation!==undefined?{defaultLocation:entry.defaultLocation}:{}),quantity:0,locations:new Map()};
   grouped.set(key,stock);
  }
  stock.quantity+=entry.quantity;
  const location=entry.locations||'';
  stock.locations.set(location,(stock.locations.get(location)||0)+entry.quantity);
 }
 return [...grouped.values()].map(stock=>({...stock,locations:[...stock.locations].map(([location,quantity])=>({location,quantity}))}));
}
// Group only already-authorized and filtered entries. Never add unlike units or
// merge unidentified items by their display name.
export function groupWarehouseStock(entries:any[]){
 const groups=new Map<string,any>();
 for(const e of entries){
  const identity=e.itemCode?.trim()?['code',normalizeStockSearch(e.itemCode)]:['item',e.item_id];
  const key=JSON.stringify([e.kind,...identity,e.unit||'']);
  let group=groups.get(key);
  if(!group){group={key,grouped:true,kind:e.kind,name:e.name,itemCode:e.itemCode,unit:e.unit,passport:e.passport?{...e.passport,lot:[]}:undefined,quantity:0,usable:0,pending:0,rejected:0,reserved:0,available:0,entries:[],lotCount:0};groups.set(key,group);}
  const quality=e.quality||stockQuality(e.warehouse,e.quantity,undefined,e.row);group.quantity+=e.quantity;group.usable+=quality.usable;group.pending+=quality.pending;group.rejected+=quality.rejected;group.reserved+=e.reserved||0;
  const available=e.kind==='product'&&e.warehouse==='finished'&&e.available!=null?e.available:Math.max(0,quality.usable-(e.reserved||0));
  group.available+=available;
  group.entries.push(e.kind==='product'&&e.warehouse==='finished'?{...e,quality,available}:{...e,quality});
 }
 for(const group of groups.values()){
  const pools=new Map<string,number>();
  for(const e of group.entries)if(e.quantityHeld)pools.set(JSON.stringify([e.warehouseId,e.row.data.product]),e.quantityHeld);
  for(const held of pools.values()){group.reserved+=held;group.available=Math.max(0,group.available-held);}
  group.lotCount=new Set(group.entries.map((e:any)=>e.row.id)).size;
  group.warehouseBreakdown=warehouseStockBreakdown(group.entries);
 }
 return [...groups.values()];
}
// Material visibility follows the existing flow snapshot and physical slot custody.
export function materialStockEntries(data:any,user:Session){
 const warehouses=(data.warehouses||[]).filter((w:any)=>user.actingRole?
   user.actingRole.warehouseIds.includes(w.id)&&user.permissions.warehouseResponsibilities?.some(g=>g.warehouseId===w.id&&g.role==='inventory'):
   user.isAdmin||(w.inventoryMembers||[]).some((m:any)=>[m.id,'local:'+m.id,m.subject].filter(Boolean).includes(user.userId))),receipts=(data.entities||[]).filter((e:any)=>e.type==='receipt'),materials=(data.entities||[]).filter((e:any)=>e.type==='material'),rows=data.rows||[];
 return (data.balances||[]).filter((b:any)=>b.quantity>0&&!String(b.warehouse).startsWith('service:')&&(user.isAdmin||(data.warehouseIds||[]).includes(b.warehouse))).flatMap((b:any)=>{
  const row=rows.find((r:any)=>r.id===b.item_id);if(!row||row.kind!=='batch')return [];
  const receipt=receipts.find((r:any)=>r.id===row.id),material=receipt?.data.materialId?materials.find((m:any)=>m.id===receipt.data.materialId):materials.find((m:any)=>m.data.code===row.data.partCode);
  const passport={title:'شناسنامه کالا',materialId:material?.id||'',historical:!material,details:[{label:'نام کالا',value:material?.data.name||row.data.part},{label:'کد کالا',value:material?.data.hamnafasCode||material?.data.code||row.data.partCode},{label:'واحد',value:material?.data.unit||row.data.unit},{label:'مشخصات فنی / نقشه مرجع',value:material?.data.specs}],lot:[{label:'کد بچ',value:row.data.code},{label:'مشخصات این بچ',value:row.data.specs||receipt?.data.specs},{label:'تأمین‌کننده',value:row.data.supplier},{label:'سازنده',value:row.data.maker},{label:'لات سازنده',value:row.data.manufacturerLot}]};
  const common={...b,quality:stockQuality(b.warehouse,b.quantity,receipt,row),row,passport,kind:'material',name:material?.data.name||row.data.part||'',legacyCode:material?.data.hamnafasCode?material.data.code:undefined,itemCode:material?.data.hamnafasCode||material?.data.code||row.data.partCode||'',unit:row.data.unit};
  if(b.warehouse==='raw'&&(data.slots||[]).some((s:any)=>s.batch_id===row.id))return data.slots.filter((s:any)=>s.batch_id===row.id&&s.quantity>0).flatMap((s:any)=>{const wid=s.location.includes('|')?s.location.slice(0,s.location.indexOf('|')):receipt?.data.warehouseId||row.data.warehouseId||'',w=warehouses.find((w:any)=>w.id===wid);if(wid&&!w)return [];return [{...common,quantity:s.quantity,quality:stockQuality(b.warehouse,s.quantity,receipt,row),warehouseId:wid,defaultLocation:w&&material?material.data.defaultLocations?.[wid]||'':undefined,warehouseName:w?.data.name||'سوابق بدون انبار فیزیکی',locations:s.location.includes('|')?s.location.slice(s.location.indexOf('|')+1):s.location}];});
  const stored=['raw','quarantine'].includes(b.warehouse),physicalId=b.warehouse==='quarantine'?(receipt?.data.quarantineWarehouseId||receipt?.data.warehouseId||row.data.warehouseId):(receipt?.data.warehouseId||row.data.warehouseId),w=stored?warehouses.find((w:any)=>w.id===physicalId):undefined;
  if(stored&&physicalId&&!w)return [];
  return [{...common,warehouseId:w?.id||'',defaultLocation:w&&material?material.data.defaultLocations?.[w.id]||'':undefined,warehouseName:w?.data.name||(stored?'سوابق بدون انبار فیزیکی':'محل فیزیکی جداگانه ثبت نشده'),locations:''}];
 });
}
