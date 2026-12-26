import {warehouseAddress} from '@/lib/central-keeper-view';
import {warehousePath} from '@/lib/warehouse-tree';
import type {WarehouseStockSummary} from '@/lib/warehouse-stock';

const stockQuantity=(value:number)=> (value/1000).toLocaleString('fa-IR',{maximumFractionDigits:3});

export function WarehouseStockBreakdown({stocks,warehouses,unit,showPlacement=false,readable=false}:{readable?:boolean;showPlacement?:boolean;stocks:WarehouseStockSummary[];warehouses:any[];unit:string}){
 if(!stocks.length)return null;
 return <ul className="warehouse-stock-breakdown" aria-label="موجودی به تفکیک انبار">
  {stocks.map(stock=><li key={stock.key}>
   <div className="warehouse-stock-breakdown__warehouse">
    <strong>{warehousePath(warehouses,stock.warehouseId)||stock.warehouseName}</strong>
    <span><bdi>{stockQuantity(stock.quantity)}</bdi> {unit}</span>
   </div>
   {showPlacement&&stock.defaultLocation!==undefined&&<div>
    <div>محل پیش‌فرض شناسنامه · {readable&&warehouseAddress(stock.defaultLocation)} <bdi>{stock.defaultLocation||'تعیین نشده'}</bdi></div>
    <strong>محل موجودی فیزیکی</strong>
   </div>}
   {stock.warehouseId&&<ul className="warehouse-stock-breakdown__locations" aria-label="محل‌های نگهداری در این انبار">
    {stock.locations.map(({location,quantity})=><li key={location}>
     {location?<>{readable&&warehouseAddress(location)} <bdi>{location}</bdi></>:<span>{showPlacement?'موجودی بدون نشانی فیزیکی':'محل ثبت نشده'}</span>}
     {stock.locations.length>1&&<> · <bdi>{stockQuantity(quantity)}</bdi> {unit}</>}
    </li>)}
   </ul>}
  </li>)}
 </ul>;
}
