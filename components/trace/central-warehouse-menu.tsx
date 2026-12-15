'use client';
import {Boxes,ChevronLeft,ClipboardCheck,Factory,MapPin,PackageOpen,RotateCcw,ShoppingCart,Truck,type LucideIcon} from 'lucide-react';
import {OfficeSales} from '@/components/trace/office-sales';
import type {WarehouseMenu} from '@/lib/central-warehouse-menu';
import './employee-self-service.css';
import './central-warehouse-menu.css';

const icons:Record<string,LucideIcon>={stock:Boxes,operations:PackageOpen,supply:ShoppingCart,dispatch:Truck,returns:RotateCcw,counts:ClipboardCheck,locations:MapPin};
const hints:Record<string,string>={receipts:'ثبت رسید',opening:'موجودی آغازین','finished-receive':'دریافت محصول',move:'انتقال',dispatch:'سفارش‌های باز',materials:'عکس، جانمایی و لیبل بچ آغازین','floor-map':'نقشهٔ کف',batches:'گردش بچ','material-stock':'مواد','finished-stock':'محصول نهایی','service-return-home':'داغی خدمات','sales-returns':'برگشت مشتری'};
function hint(menu:WarehouseMenu){
 return menu.links.map(l=>l.target.includes('warehouse-menu:shelving')?'جانمایی':l.target==='service-orders:'?'قطعات خدمات خانگی':hints[l.entryKey||'']||l.title).join('، ');
}
const order=['dispatch','locations','operations','stock','supply','returns','counts'];

export function CentralWarehouseMenu({menus,activeId,onSelect,onNavigate,assigned=false}:{assigned?:boolean;menus:WarehouseMenu[];activeId:string;onSelect:(id:string)=>void;onNavigate:(section:string,target?:string)=>void}){
 // Use only server-authorized links, including their original workspace targets.
 const request=menus.flatMap(m=>m.links).find(l=>l.entryKey==='requests');
 const groups=menus.map(m=>({...m,links:m.links.filter(l=>l.entryKey!=='requests')}))
   .filter(m=>m.links.length).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 const active=groups.find(m=>m.id===activeId);
 if(!menus.length)return null;
 const office=<><OfficeSales view="postal"/><OfficeSales view="store"/></>;
 return <section className="central-warehouse-menu" aria-label={assigned?'ابزارهای انبار':'ابزارهای انبار مرکزی'}>
  {active?<section key={active.id} aria-label={active.title}>
   <div className="line-manager-heading"><h2>{active.title}</h2><button type="button" className="btn" onClick={()=>onSelect('')}>بازگشت به ابزارها</button></div>
   <div className="line-warehouse-tools line-store-tools">{active.links.map(link=>
    <button type="button" className="line-manager-tile line-warehouse-tile" key={link.section+link.target} data-warehouse-entry={link.entryKey||link.target} onClick={()=>onNavigate(link.section,link.target)}>
     <strong>{link.title}</strong><ChevronLeft className="line-warehouse-arrow" size={17} aria-hidden="true"/>
    </button>)}</div>
   {active.id==='dispatch'&&office}
  </section>:<div className="line-warehouse-tools line-store-tools cw-main">
   {request&&<button type="button" data-warehouse-entry="requests" className="line-manager-tile line-warehouse-tile" onClick={()=>onNavigate(request.section,request.target)}>
    <span className="line-manager-icon"><Factory size={20} aria-hidden="true"/></span>
    <span className="line-warehouse-tile-copy"><strong>تحویل مواد به خط</strong><small>درخواست‌های خط، اسکن بچ و تحویل</small></span>
    <ChevronLeft className="line-warehouse-arrow" size={17} aria-hidden="true"/>
   </button>}
   {groups.map(menu=>{
    const Icon=icons[menu.id]||Boxes;
    return <button type="button" className="line-manager-tile line-warehouse-tile" key={menu.id} aria-label={menu.title} data-warehouse-group={menu.id} onClick={()=>onSelect(menu.id)}>
     <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
     <span className="line-warehouse-tile-copy"><strong>{menu.title}</strong><small>{hint(menu)}</small></span>
     <ChevronLeft className="line-warehouse-arrow" size={17} aria-hidden="true"/>
    </button>
   })}</div>}
  {!groups.some(m=>m.id==='dispatch')&&office}
 </section>;
}
