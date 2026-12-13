'use client';
import {FilePlus2,Tags,ScanLine,Search,ChevronDown,Boxes,ChevronLeft,ClipboardCheck,MapPin,PackageOpen,RotateCcw,ShoppingCart,Truck,type LucideIcon} from 'lucide-react';
import {OfficeSales} from '@/components/trace/office-sales';
import type {WarehouseMenu} from '@/lib/central-warehouse-menu';
import './employee-self-service.css';
import './central-warehouse-menu.css';

const icons:Record<string,LucideIcon>={stock:Boxes,operations:PackageOpen,supply:ShoppingCart,dispatch:Truck,returns:RotateCcw,counts:ClipboardCheck,locations:MapPin};

export function CentralWarehouseMenu({menus,activeId,onSelect,onNavigate,assigned=false}:{assigned?:boolean;menus:WarehouseMenu[];activeId:string;onSelect:(id:string)=>void;onNavigate:(section:string,target?:string)=>void}){
 const active=menus.find(menu=>menu.id===activeId);
 const links=menus.flatMap(menu=>menu.links);
 const quick=[
  {key:'receipts',label:'ثبت رسید',Icon:FilePlus2},
  {key:'opening',label:'تولید بچ آغازین',Icon:Tags},
  {key:'dispatch',label:'اسکن و خروج کالا',Icon:ScanLine},
  {key:'material-stock',label:'جست‌وجوی موجودی',Icon:Search},
 ].flatMap(item=>{
  const link=links.find(l=>l.entryKey===item.key);
  return link?[{...item,link}]:[];
 });
 if(!menus.length)return null;
 return <section className="employee-workspace-tools central-warehouse-menu" aria-label={assigned?'ابزارهای انبار':'ابزارهای انبار مرکزی'}>
  <OfficeSales view="postal"/>
  <OfficeSales view="store"/>
  {!!quick.length&&<>
   <h2>دسترسی سریع</h2>
   <div className="cw-quick">{quick.map(({key,label,Icon,link})=>
    <button type="button" key={key} onClick={()=>onNavigate(link.section,link.target)}><Icon size={19} aria-hidden="true"/>{label}</button>
   )}</div>
  </>}
  <div className="central-warehouse-menu-heading"><h2>ابزارهای انبار</h2><small>{menus.length.toLocaleString('fa-IR')} گروه · {links.length.toLocaleString('fa-IR')} مسیر مجاز</small></div>
  <div className="cw-tools">{menus.map(menu=>{
   const Icon=icons[menu.id],expanded=active===menu,Arrow=expanded?ChevronDown:ChevronLeft;
   return <button type="button" key={menu.id} aria-expanded={expanded} onClick={()=>onSelect(expanded?'':menu.id)}>
    <span><Icon size={20} aria-hidden="true"/></span>{menu.title}<Arrow size={16} aria-hidden="true"/>
   </button>
  })}</div>
  {active&&<section className="cw-sub" aria-label={active.title}>
   <div className="central-warehouse-menu-heading"><h3>{active.title}</h3><button type="button" className="btn" onClick={()=>onSelect('')}>بازگشت به ابزارها</button></div>
   <div className="cw-tools">{active.links.map(link=><button type="button" key={link.section+link.target} onClick={()=>onNavigate(link.section,link.target)}>{link.title}<ChevronLeft size={16} aria-hidden="true"/></button>)}</div>
  </section>}
 </section>;
}
