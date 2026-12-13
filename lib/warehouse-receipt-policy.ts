export const warehouseTypes:Record<string,string>={storage:'انبار نگهداری',production_line:'پای کار / خط تولید',quarantine:'قرنطینه ورودی',scrap:'انبار داغی و ضایعات',other:'سایر محل‌ها'};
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
// Missing policy is the legacy state. Explicit policies must contain at least one choice.
export function acceptsStock(data:{stockCategories?:readonly string[]},category:StockCategory){
 return data.stockCategories===undefined||data.stockCategories.includes(category);
}
export function validStockCategories(value:unknown):value is StockCategory[]{
 return Array.isArray(value)&&value.length>0&&value.length<=Object.keys(stockCategories).length&&
  value.every(v=>typeof v==='string'&&Object.hasOwn(stockCategories,v))&&new Set(value).size===value.length;
}
