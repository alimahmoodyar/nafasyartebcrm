export function keeperRoot(w:any){
 return !!w&&!w.data.directOffice&&!w.data.officeSourceId&&!w.data.parentId&&!w.data.internalQuarantine&&!w.data.deletedAt&&w.data.warehouseType!=='quarantine';
}
export function normalizedWarehouseName(name:string){
 return name.trim().replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/[\s\u200c]+/g,' ');
}
function warehouseNameLabel(name:string){
 return normalizedWarehouseName(name).replace(/[()[\]{}\-–—/،,]/g,' ')
  .split(/\s+/).filter(word=>word&&word!=='انبار').join(' ');
}
// Older Parand records predate warehouseType. Only match the known independent line.
export function legacyParandLine(w:any){
 if(!w?.data||!keeperRoot(w)||w.data.warehouseType||w.data.serviceDomain||w.data.postalSales||w.data.directReceiptEnabled||typeof w.data.name!=='string')return false;
 const label=warehouseNameLabel(w.data.name).replace(/[ ـ]/g,'');
 return ['پایکارتولیدپرند','پایکارپرند','پایکارخطتولیدپرند','خطتولیدپرند'].includes(label);
}
export const parandLineName='خط تولید پرند';
export function warehouseEditData(w:any){
 return legacyParandLine(w)?{...w.data,name:parandLineName,warehouseType:'production_line'}:w.data;
}
const centralWarehouseNames=['پرند','مرکزی پرند','پرند مرکزی','مرکزی','مرجع پرند'];
export const centralWarehouseTitle='انبار مرکزی';
export function isCentralWarehouseName(name:unknown){return typeof name==='string'&&centralWarehouseNames.includes(warehouseNameLabel(name));}
function isCentralWarehouseKind(kind?:string){return !kind||kind==='storage'||kind==='other';}
export function isCentralWarehouseRoot(w:any){
 return keeperRoot(w)&&isCentralWarehouseKind(w.data.warehouseType)&&!w.data.serviceDomain&&isCentralWarehouseName(w.data.name);
}
export function preferredCentralAlias<T>(rows:T[],name:(row:T)=>string):T|undefined{
 const aliases=rows.map(row=>({row,label:warehouseNameLabel(name(row))}));
 for(const label of centralWarehouseNames){
  const match=aliases.find(alias=>alias.label===label);
  if(match)return match.row;
 }
}
export function centralKeeperRoot<T extends {id:string;data:{name:string}}>(warehouses:T[]):T|undefined{
 return preferredCentralAlias(warehouses.filter(w=>isCentralWarehouseRoot(w)&&namedKeeperRoot(w)),w=>w.data.name);
}
export function namedKeeperRoot(w:any){
 return keeperRoot(w)&&!!w.data.active;
}
export function warehouseDisplayName(w:any,snapshotName=''){
 const name=snapshotName||(legacyParandLine(w)?'انبار '+parandLineName:isCentralWarehouseRoot(w)&&warehouseNameLabel(w.data.name)!=='مرجع پرند'?centralWarehouseTitle:w?.data.name)||'انبار ثبت‌شده';
 return w?.data.deletedAt?name+' (حذف‌شده)':name;
}
export function warehouseDescendants(warehouses:any[],id:string){
 const ids=new Set<string>([id]);let changed=true;
 while(changed){changed=false;for(const w of warehouses)if(w.data.parentId&&ids.has(w.data.parentId)&&!ids.has(w.id)){ids.add(w.id);changed=true;}}
 return ids;
}
export function warehousePath(warehouses:any[],id:string){
 const names:string[]=[],seen=new Set<string>();let w=warehouses.find(w=>w.id===id);
 while(w&&!seen.has(w.id)){seen.add(w.id);names.unshift(warehouseDisplayName(w));w=warehouses.find(v=>v.id===w.data.parentId);}
 return names.join(' / ');
}
