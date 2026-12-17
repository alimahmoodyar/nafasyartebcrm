import {Barcode,Boxes,CalendarDays,ChevronLeft,ClipboardList,FolderKanban,PackageCheck,RotateCcw,Users} from 'lucide-react';
import {useId,useRef,useState,type ReactNode} from 'react';
import type {RoleProfile} from '@/lib/role-profiles';
import {lineWarehouseLinks} from '@/lib/line-warehouse-home';
import {WorkflowScanButton} from './workflow-scan-button';
import {hospitalManagerProfileId} from '@/lib/hospital-role-home';
import {useHospitalCartableNavigation,useRestoreCartableRow} from './hospital-cartable-navigation';
import './line-manager-home.css';

type Work = {id:string;title:string;context?:string;reference?:string;section?:string;target?:string};
type Props = {
  profile:RoleProfile;
  work:readonly Work[];
  loading:boolean;
  error?:string;
  limited?:boolean;
  onExit?:()=>void;
  exitLabel?:string;
  onNavigate:(section:string,target?:string)=>void;
};

export function LineManagerHome(props:Props & {boardTools?:React.ReactNode}){
  const tools = [
    {section:'routine-production',target:'',icon:CalendarDays,hint:'کارتابل تولید، کارهای روزانه و سوابق'},
    {section:'routine-production',target:'worker-custody',icon:Boxes,hint:'ذخیرهٔ قطعه، شمارش و ارجاع عیب‌یابی'},
    {section:'build-projects',icon:FolderKanban,hint:'سفارش ساخت، تجهیزات، اجرا و تطبیق'},
    {section:'warehouse',icon:Barcode,hint:'سریال، ثبت مصرف و پیگیری کیفیت'},
  ];
  return <OperationalRoleHome {...props} groupLabel="تولید" queueTitle="کارهای منتظر اقدام">
    <section aria-label="ابزارهای مسئول خط تولید">
      <div className="line-warehouse-tools line-store-tools">{tools.map(({section,target,icon:Icon,hint})=>{
        const link=props.profile.links.find(link=>link.section===section&&(target===undefined||(link.target||'')===target));
        return link&&<button type="button" className="line-manager-tile line-warehouse-tile" data-foreman-tool={target||section} key={section+(target??'')} onClick={()=>props.onNavigate(link.section,link.target)}>
          <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
          <span className="line-warehouse-tile-copy"><strong>{link.title}</strong><small>{hint}</small></span>
          <ChevronLeft size={17} className="line-warehouse-arrow" aria-hidden="true"/>
        </button>;
      })}</div>
    </section>
    {props.boardTools}
  </OperationalRoleHome>;
}

const lineWarehouseIcons={inbound:ClipboardList,stock:Boxes,workers:Users,output:PackageCheck,returns:RotateCcw,projects:FolderKanban};

export function LineWarehouseHome(props:Props){
  return <OperationalRoleHome {...props} groupLabel="تولید" queueTitle="کارهای منتظر اقدام" headerActions={<WorkflowScanButton title="اسکن لیبل"/>}>
    <section className="line-warehouse-tools line-store-tools" aria-label="ابزارهای انبار خط تولید">
      {lineWarehouseLinks.filter(item=>props.profile.links.some(link=>link.section===item.section&&(link.target||'')===item.target)).map(item=>{
        const Icon=lineWarehouseIcons[item.id];
        return <button type="button" className="line-manager-tile line-warehouse-tile" key={item.id} data-line-tool={item.id} onClick={()=>props.onNavigate(item.section,item.target)}>
          <span className="line-manager-icon"><Icon size={20} aria-hidden="true"/></span>
          <span className="line-warehouse-tile-copy"><strong>{item.title}</strong><small>{item.hint}</small></span>
          <ChevronLeft size={17} className="line-warehouse-arrow" aria-hidden="true"/>
        </button>;
      })}
    </section>
  </OperationalRoleHome>;
}

const warehouseFilters=['همه','ارسال و خدمات','ورود و انتقال','برگشتی','تأمین و شمارش','سایر'];
function warehouseFilter(item:Work){
 const path=[item.section,item.target,item.title].join(' ');
 if(item.target?.includes('office-repair:office-supply:'))return 1;
 if(/return|scrap|برگشت|داغی|ضایعات/.test(path))return 3;
 if(/inventory-counts|supply|sourcing|تأمین|شمارش/.test(path))return 4;
 if(/dispatch|service-orders|ارسال|قطعات خدمات/.test(path))return 1;
 if(/receipt|handoff|requests|shelving|transfer|جانمایی|دریافت|تحویل|انتقال|رسید|لیبل/.test(path))return 2;
 return 5;
}

export function OperationalRoleHome({profile,work,loading,error,limited,onExit,exitLabel='بازگشت به خانهٔ من',onNavigate,children,headerActions,groupLabel=profile.group,queueTitle}:Props&{children:ReactNode;headerActions?:ReactNode;groupLabel?:string;queueTitle?:string}){
  const central=profile.id==='central-store';
  const [category,setCategory]=useState(0);
  const groups=central?work.map(warehouseFilter):[];
  const visible=central?(category?work.filter((_,i)=>groups[i]===category):work):work.slice(0,3);
  const titleId=useId(),cartableId=useId();
  const cartable=useRef<HTMLElement>(null),navigation=useHospitalCartableNavigation();
  const hospital=profile.id===hospitalManagerProfileId?navigation:null;
  const restore=hospital?.restore?.view==='role'?hospital.restore:undefined;
  useRestoreCartableRow(cartable,restore,!loading);
  return <section className="line-manager-home" dir="rtl" aria-labelledby={titleId}>
    <header className="line-manager-hero">
      <div><p>خانهٔ نقش · {groupLabel}</p><h1 id={titleId}>{profile.title}</h1></div>
      {(headerActions||onExit)&&<div className="line-manager-hero-actions">
        {headerActions}
        {onExit&&<button type="button" className="btn role-home-exit" onClick={onExit}>{exitLabel}</button>}
      </div>}
    </header>
    {children}
    <section ref={cartable} aria-labelledby={cartableId}>
      <div className="line-manager-heading">
        <h2 id={cartableId}>{central?'کارتابل انبار':queueTitle||'کارتابل نقش'}</h2>
        <button type="button" className="btn" data-hospital-return-fallback={hospital?'':undefined} onClick={()=>onNavigate('tasks')}>مشاهده همهٔ کارها</button>
      </div>
      <div className="line-manager-queue">
        {central&&<div className="tools" role="group" aria-label="فیلتر کارهای انبار">
          {warehouseFilters.map((label,i)=>{
            const count=i?groups.filter(group=>group===i).length:work.length;
            return i===5&&!count&&category!==i?null:<button type="button" className={category===i?'btn primary':'btn'} aria-pressed={category===i} key={label} onClick={()=>setCategory(i)}>{label} {count.toLocaleString('fa-IR')}</button>;
          })}
        </div>}
        {!central&&!queueTitle&&<h3>کارهای منتظر اقدام</h3>}
        {loading&&<p role="status">در حال دریافت کارتابل…</p>}
        {error&&<p role="alert">{error}</p>}
        {!loading&&!error&&!work.length&&<p>کاری در انتظار اقدام نیست.</p>}
        {central&&!loading&&!error&&work.length>0&&visible.length===0&&<p>در این گروه کاری باقی نمانده است.</p>}
        {visible.map(item=><div className="line-manager-job" key={item.id}>
          <div><strong>{item.title}</strong>{(item.reference||item.context)&&<small>{[item.context,item.reference].filter(Boolean).join(' · ')}</small>}</div>
          <button type="button" className="btn" data-hospital-return-row={hospital?item.id:undefined} onClick={()=>{
           if(item.section==='hospital'&&item.target&&hospital?.open(item.target,{view:'role',rowId:item.id}))return;
           onNavigate(item.section||'tasks',item.target);
          }} aria-label={'باز کردن کار: '+item.title}>باز کردن کار</button>
        </div>)}
        {(limited||!central&&queueTitle&&work.length>3)&&<p className="subtle">بقیهٔ کارها در کارتابل نقش در دسترس‌اند.</p>}
      </div>
    </section>
  </section>;
}
