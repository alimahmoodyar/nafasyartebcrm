'use client';
import {BookOpen,Boxes,CalendarDays,ChartNoAxesCombined,ClipboardList,FileText,Gauge,Hospital,PackageOpen,ReceiptText,Wallet,Wrench} from 'lucide-react';
import type {ComponentProps} from 'react';
import {hospitalRoleTools} from '@/lib/hospital-role-home';
import {OperationalRoleHome} from './line-manager-home';

const icons={missions:CalendarDays,jobs:ClipboardList,office:Wrench,devices:Hospital,manuals:BookOpen,
 maintenance:Gauge,parts:PackageOpen,expenses:ReceiptText,contracts:FileText,account:Wallet,stock:Boxes,reports:ChartNoAxesCombined};
type Props=Omit<ComponentProps<typeof OperationalRoleHome>,'children'>;

export function HospitalSpecialistHome(props:Props){
 return <OperationalRoleHome {...props} groupLabel="خدمات بیمارستانی">
  <section aria-label="ابزارهای کارشناس خدمات بیمارستانی">
   <h2>ابزارهای نقش</h2>
   <div className="line-manager-grid">
    {hospitalRoleTools.filter(tool=>props.profile.links.some(link=>link.section===tool.section&&link.target===tool.target))
     .map(tool=>{const Icon=icons[tool.id];return <button type="button" className="line-manager-tile" key={tool.id}
      onClick={()=>props.onNavigate(tool.section,tool.target)}><span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
      <strong>{tool.title}</strong><small>{tool.hint}</small></button>})}
   </div>
  </section>
 </OperationalRoleHome>;
}
