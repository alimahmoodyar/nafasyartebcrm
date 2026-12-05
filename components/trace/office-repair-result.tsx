'use client';
import {useId,useState} from 'react';
import {Check,Plus,X} from 'lucide-react';
import {MaterialSelect} from './material-select';
import {MaterialThumbnail,materialIdForCode} from './material-thumbnail';
import {repairResultDiffers,repairSystemWork,type OfficeRepairResult,type RepairEstimatePart} from '@/lib/office-repair-result';
import {currentServiceLabor} from '@/lib/service-commercial-contract';
import {localDay} from '@/lib/persian-date';

type Material={code:string;name:string;unit:string;id?:string;serviceWithoutLabor?:boolean};
type CaseData={serial:string;model:string;lines:RepairEstimatePart[];laborLines:{tariffId:string;name:string;partCode?:string}[];repairReview?:{notes?:string}};
type Props={data:CaseData;tariffs:any[];result?:OfficeRepairResult;materials?:Material[];disabled?:boolean;onChange?:(result:OfficeRepairResult)=>void};
const fa=(quantity:number)=>(quantity/1000).toLocaleString('fa-IR',{maximumFractionDigits:3});

function PartName({part}:{part:{partCode:string;name:string}}){
 return <span className="office-repair-part-name"><MaterialThumbnail materialId={materialIdForCode(part.partCode)} name={part.name} scope="service-office"/>
  <span><strong>{part.name}</strong> <bdi dir="ltr" className="subtle">{part.partCode}</bdi></span>
 </span>;
}

export function OfficeRepairReady({data,tariffs,reservations,onOpen,disabled}:{data:CaseData;tariffs:any[];reservations:{line_id:string;quantity:number}[];onOpen:()=>void;disabled:boolean}){
 const work=repairSystemWork(data.laborLines,tariffs);
 return <section className="notice office-repair-ready" aria-label="تأیید شروع تعمیر">
  <h3>تأیید شروع تعمیر</h3>
  <p>مشتری تعمیر را تأیید کرده و مجوز خدمات ثبت شده است.</p>
  <div className="office-repair-layout">
   <section aria-label="قطعات برآوردشده"><h4>قطعات برآوردشده</h4>
    {!data.lines.length&&<p className="subtle">برای این تعمیر قطعه‌ای برآورد نشده است.</p>}
    {data.lines.map(part=>{
     const reserved=reservations.filter(row=>row.line_id===part.id).reduce((sum,row)=>sum+row.quantity,0);
     return <div className="office-repair-row" key={part.id}><PartName part={part}/><small>{fa(part.quantity)} {part.unit} · {fa(reserved)} رزروشده{part.withoutLabor?' · بدون اجرت':''}</small></div>;
    })}
   </section>
   <section aria-label="کارهای سیستمی از برآورد"><h4>کارهای سیستمی از برآورد</h4>
    {work.length?<ul>{work.map(item=><li key={item.id}>{item.name}</li>)}</ul>:<p className="subtle">کاری از برآورد ثبت نشده است.</p>}
   </section>
  </div>
  <button type="button" className="btn primary" disabled={disabled} onClick={onOpen}>باز کردن فرم ثبت نتیجهٔ تعمیر</button>
 </section>;
}

export function OfficeRepairResultFields({data,tariffs,result,materials=[],disabled,onChange}:Props & {result:OfficeRepairResult;onChange:(result:OfficeRepairResult)=>void}){
 const heading=useId(),[extraCode,setExtraCode]=useState('');
 const materialByCode=new Map(materials.map(material=>[material.code,material]));
 const choices=materials.filter(part=>!data.lines.some(line=>line.partCode===part.code)&&!result.extras.some(extra=>extra.partCode===part.code))
  .map(part=>({id:part.code,code:part.code,name:part.name,materialId:part.id||materialIdForCode(part.code)}));
 const work=repairSystemWork(data.laborLines,tariffs);
 const workRows=work.map(item=>{
  const decisions=result.parts.filter(decision=>data.lines.find(line=>line.id===decision.lineId)?.partCode===item.partCode);
  const spent=decisions.some(decision=>decision.used===true&&Number(decision.quantity)>0);
  const rejected=decisions.length>0&&decisions.every(decision=>decision.used===false);
  return {...item,status:!item.partCode?'manual':spent?'done':rejected?'rejected':'pending'};
 });
 for(const tariff of currentServiceLabor(tariffs,localDay(),'home')){
  if(materialByCode.get(tariff.data.partCode)?.serviceWithoutLabor||!result.extras.some(part=>part.partCode===tariff.data.partCode))continue;
  workRows.push({id:tariff.id,partCode:tariff.data.partCode,name:tariff.data.name,status:'review'});
 }
 const differs=repairResultDiffers(data.lines,result);
 function changePart(lineId:string,patch:Partial<OfficeRepairResult['parts'][number]>){
  onChange({...result,parts:result.parts.map(part=>part.lineId===lineId?{...part,...patch}:part)});
 }
 function changeExtra(code:string,quantity:string){
  onChange({...result,extras:result.extras.map(part=>part.partCode===code?{...part,quantity}:part)});
 }
 return <div className="office-repair-result wide" aria-labelledby={heading}>
  <p id={heading}><strong>{data.model}</strong> · <bdi dir="ltr">{data.serial}</bdi></p>
  <div className="office-repair-layout">
   <section className="flow-card"><h3>قطعات برآوردشده</h3>
    {!data.lines.length&&<p className="subtle">قطعه‌ای در برآورد ثبت نشده است.</p>}
    {data.lines.map(line=>{
     const selected=result.parts.find(part=>part.lineId===line.id);
     return <div className="office-repair-row" key={line.id}>
      <PartName part={line}/>
      <p className="subtle">تعداد برآورد {fa(line.quantity)} {line.unit}{line.withoutLabor?' · بدون اجرت':''}</p>
      <div className="office-repair-decisions" role="group" aria-label={'مصرف '+line.name}>
       <button type="button" className={'btn'+(selected?.used===true?' primary':'')} aria-pressed={selected?.used===true} disabled={disabled} onClick={()=>changePart(line.id,{used:true,quantity:selected?.used===true?selected.quantity:String(line.quantity/1000)})}><Check size={16}/>تأیید مصرف</button>
       <button type="button" className="btn" aria-pressed={selected?.used===false} disabled={disabled} onClick={()=>changePart(line.id,{used:false,quantity:'0'})}><X size={16}/>رد مصرف</button>
      </div>
      {selected?.used===true&&<label className="field">تعداد مصرف‌شده<input required type="number" step=".001" min=".001" inputMode="decimal" disabled={disabled} value={selected.quantity} onChange={event=>changePart(line.id,{quantity:event.target.value})}/></label>}
     </div>;
    })}
   </section>
   <section className="flow-card"><h3>قطعهٔ مصرف‌شده خارج از برآورد</h3>
    <MaterialSelect title="جست‌وجو با نام یا کد" choices={choices} value={extraCode} onChange={setExtraCode} required={false} disabled={disabled} photoScope="service-office"/>
    <button className="btn" type="button" disabled={disabled||!extraCode} onClick={()=>{if(!choices.some(choice=>choice.id===extraCode))return;onChange({...result,extras:[...result.extras,{partCode:extraCode,quantity:'1'}]});setExtraCode('');}}><Plus size={16}/>افزودن قطعه</button>
    {result.extras.map(extra=>{
     const part=materialByCode.get(extra.partCode);
     return <div className="office-repair-row" key={extra.partCode}><PartName part={{partCode:extra.partCode,name:part?.name||extra.partCode}}/>
      <label className="field">تعداد مصرف‌شده<input required type="number" step=".001" min=".001" inputMode="decimal" disabled={disabled} value={extra.quantity} onChange={event=>changeExtra(extra.partCode,event.target.value)}/></label>
      <button type="button" className="btn" disabled={disabled} onClick={()=>onChange({...result,extras:result.extras.filter(row=>row.partCode!==extra.partCode)})}>حذف قطعهٔ اضافه</button>
     </div>;
    })}
   </section>
  </div>
  <section className="flow-card"><h3>کارهای سیستمی از برآورد</h3>
   {workRows.length?<ul className="office-repair-work">{workRows.map(work=><li key={work.id}>
    <input type="checkbox" checked={work.status==='done'} readOnly disabled aria-label={work.name}/>
    <span>{work.name}</span><small>{work.status==='done'?'انجام شد':work.status==='rejected'?'مصرف رد شد':work.status==='review'?'در انتظار بازبینی':work.status==='manual'?'در شرح کار ثبت کنید':'در انتظار تأیید مصرف'}</small>
   </li>)}</ul>:<p className="subtle">کاری از برآورد ثبت نشده است.</p>}
  </section>
  {differs&&<p className="notice" role="status">مصرف واقعی با برآورد تأییدشده فرق دارد. پیش از ثبت نهایی تعمیر، برآورد اصلاح می‌شود و دوباره برای تأیید مشتری می‌رود.</p>}
 </div>;
}
