export function keeperRoot(w:any){
 return !!w&&!w.data.parentId&&!w.data.internalQuarantine&&!w.data.deletedAt&&w.data.warehouseType!=='quarantine';
}
export function normalizedWarehouseName(name:string){
 return name.trim().replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/[\s\u200c]+/g,' ');
}
export function isCentralWarehouseName(name:string){
 const label=normalizedWarehouseName(name).replace(/[()[\]{}\-–—/،,]/g,' ')
  .split(/\s+/).filter(word=>word&&word!=='انبار').join(' ');
 return ['مرکزی','پرند','مرکزی پرند','پرند مرکزی'].includes(label);
}
export function centralKeeperRoot<T extends {id:string;data:{name:string}}>(warehouses:T[]):T|undefined{
 const central=warehouses.filter(w=>namedKeeperRoot(w)&&isCentralWarehouseName(w.data.name));
 return central.find(w=>normalizedWarehouseName(w.data.name).includes('پرند'))||central[0];
}
export function namedKeeperRoot(w:any){
 return keeperRoot(w)&&w.data.active&&w.data.warehouseType==='storage'&&
  (w.data.assignmentVersion===2||isCentralWarehouseName(w.data.name));
}
export function warehouseDisplayName(w:any,snapshotName=''){const name=snapshotName||w?.data.name||'انبار ثبت‌شده';return w?.data.deletedAt?name+' (حذف‌شده)':name;}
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
