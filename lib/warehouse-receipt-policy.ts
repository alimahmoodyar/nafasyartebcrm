export const warehouseTypes:Record<string,string>={storage:'انبار نگهداری',production_line:'خط تولید',quarantine:'قرنطینه ورودی',scrap:'انبار داغی و ضایعات',other:'سایر محل‌ها'};
export function receiptQuarantine(warehouse:any,warehouses:any[]){
 const q=warehouses.find(q=>q.id===warehouse?.data.quarantineWarehouseId);
 return q&&q.data.active&&q.data.warehouseType==='quarantine'&&q.data.parentId===warehouse.id&&q.data.quarantineFor===warehouse.id?q:null;
}
export function receiptPolicyEnabled(w:any){return w?.data.active&&w.data.warehouseType==='storage'&&w.data.directReceiptEnabled===true&&!!w.receiptQuarantine?.active;}
export function receiptQCWarehouse(receipt:any,warehouses:any[]){return warehouses.find(w=>w.id===(receipt.data.quarantineWarehouseId||receipt.data.warehouseId));}

export const stockCategories = {
 raw:'مواد اولیه', part:'قطعات و کالا', semi_finished:'قطعات نیمه‌ساخته',
 finished:'محصول نهایی', consumable:'ملزومات مصرفی', spare:'قطعات یدکی خدمات'
} as const;
export type StockCategory=keyof typeof stockCategories;
export const materialCategories:StockCategory[]=['raw','part','consumable','spare'];
export function materialCategory(data:any):StockCategory {
 if(data?.kind==='semi_finished')return 'semi_finished';
 return materialCategories.includes(data?.stockCategory)?data.stockCategory:'raw';
}
// The three historic codes still determine admission in stores with a partial policy.
// Only an explicit group selection may extend that policy. No data migration.
export const stockGroups = {
 materials:'مواد اولیه و قطعات', semi_finished:'اقلام نیمه‌ساخته',
 finished:'محصولات نهایی', consumable:'ملزومات مصرفی'
} as const;
export type StockGroup=keyof typeof stockGroups;
export const groupKeys=Object.keys(stockGroups) as StockGroup[];
export const materialCodes:readonly StockCategory[]=['raw','part','spare'];
export function stockGroup(key:StockCategory):StockGroup{
 return key==='raw'||key==='part'||key==='spare'?'materials':key;
}
export function selectedMaterialCodes(keys:readonly StockCategory[]){
 return materialCodes.filter(code=>keys.includes(code));
}
export function stockSummary(keys?:readonly StockCategory[]){
 if(!keys?.length)return 'اقلام تنظیم نشده';
 const selected=selectedMaterialCodes(keys);
 return groupKeys.filter(group=>keys.some(key=>stockGroup(key)===group))
  .map(group=>group==='materials'&&selected.length<materialCodes.length
   ?stockGroups[group]+' (محدود به '+selected.map(key=>stockCategories[key]).join('، ')+')'
   :stockGroups[group]).join('، ');
}
export function toggleStockGroup(keys:readonly StockCategory[],group:StockGroup,checked:boolean):StockCategory[]{
 const rest=keys.filter(key=>stockGroup(key)!==group);
 return checked?[...rest,...(group==='materials'?materialCodes:[group])]:rest;
}
// Missing policy is the legacy state. Explicit policies must contain at least one choice.
export function acceptsStock(data:{stockCategories?:readonly string[]},category:StockCategory){
 return data.stockCategories===undefined||data.stockCategories.includes(category);
}
export function validStockCategories(value:unknown):value is StockCategory[]{
 return Array.isArray(value)&&value.length>0&&value.length<=Object.keys(stockCategories).length&&
  value.every(v=>typeof v==='string'&&Object.hasOwn(stockCategories,v))&&new Set(value).size===value.length;
}
