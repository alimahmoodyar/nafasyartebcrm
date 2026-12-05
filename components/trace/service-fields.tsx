'use client';
import {MaterialSelect} from './material-select';
import {materialIdForCode} from './material-thumbnail';
import {Plus} from 'lucide-react';
import {NumberInput} from './number-input';
import {MoneyInput} from './money-input';
import {SolarDate} from './solar-date';
import {localDay} from '@/lib/persian-date';
import {consumerLaborDraft,consumerDraftLine,consumerRowTotal} from '@/lib/service-consumer-form';
import type {ServiceField} from '@/lib/after-sales-contract';
export const seedServiceFields=(fields:ServiceField[]):any=>Object.fromEntries(fields.map(f=>[f.key,f.type==='rows'?[]:f.type==='boolean'?false:f.type==='date'?localDay():f.type==='money'?(f.optional?'':'0'):f.options?.[0]?.[0]||'']));
type Pricing={strict?:boolean;tariffs:any[];day:string;domain:string;officeDiagnosis?:boolean;hideAmounts?:boolean;materials?:{code:string;serviceConsumable?:boolean;serviceWithoutLabor?:boolean}[]};
export function ServiceFields({fields,value,onChange,options,pricing,disabled=false}:{fields:ServiceField[];value:any;onChange:(v:any)=>void;options:(s:string)=>string[][];pricing?:Pricing;disabled?:boolean}){
 return <>{fields.map(f=>{const v=value[f.key],set=(x:any)=>onChange({...value,[f.key]:x});
  if(f.type==='rows'){
   const prepare=(next:any,previous:any)=>{
    if(!pricing||pricing.officeDiagnosis)return next;
    if(f.key==='lines')return consumerDraftLine(next,previous,pricing.tariffs,pricing.day,pricing.domain);
    if(f.key==='laborLines')return consumerLaborDraft(next,pricing.tariffs,pricing.day,pricing.domain);
    return next;
   };
   return <fieldset className="wide as-rows" key={f.key}><legend>{f.label}</legend>{(v||[]).map((rawRow:any,i:number)=>{
    const row=prepare(rawRow,rawRow);
    const material=f.key==='lines'&&pricing?.officeDiagnosis?pricing.materials?.find(m=>m.code===row.partCode):undefined;
    const consumable=material?.serviceConsumable;
    const fields=consumable?f.fields!.filter(field=>!['coverage','cause','coverageReason'].includes(field.key)):f.fields!;
    const total=f.key==='lines'&&!pricing?.hideAmounts?consumerRowTotal(row):null;
    return <div className="as-row" key={i}>
     <strong>ردیف {Number(i+1).toLocaleString('fa-IR')}</strong>
     {(consumable||material?.serviceWithoutLabor)&&<p className="notice">{material?.serviceWithoutLabor?consumable?'قطعهٔ مصرفی خارج از گارانتی · بدون اجرت مستقل':'بدون اجرت مستقل':'قطعهٔ مصرفی · قطعه و اجرت خارج از گارانتی'}</p>}
     <div className="formgrid"><ServiceFields fields={fields} value={row} options={options} pricing={pricing} disabled={disabled}
      onChange={x=>set(v.map((a:any,n:number)=>n===i?prepare(x,row):a))}/></div>
     {total!==null&&<p aria-live="polite">هزینه این قطعه برای مشتری: {BigInt(total).toLocaleString('fa-IR')} ریال</p>}
     <button data-pair-open="service-fields:1eb8274c57c6" type="button" className="link" disabled={disabled} onClick={()=>set(v.filter((_:any,n:number)=>n!==i))}>حذف ردیف {Number(i+1).toLocaleString('fa-IR')}</button>
    </div>;
   })}<button type="button" className="btn" disabled={disabled||(v||[]).length>=40} onClick={()=>set([...(v||[]),seedServiceFields(f.fields!)])}><Plus size={16}/>افزودن ردیف</button></fieldset>;
  }
  if(pricing?.hideAmounts&&f.type==='money')return null;
  if(f.type==='select'&&(f.source==='raw'||f.source==='materials'))return <MaterialSelect key={f.key} title={f.label+(f.optional?' (اختیاری)':'')} value={v||''} onChange={set} disabled={disabled} required={!f.optional} photoScope={pricing?.officeDiagnosis?'service-office':''} choices={(f.options||options(f.source)).map(([id,name])=>({id,materialId:materialIdForCode(id),code:'',name}))}/>;
  if(f.type==='date')return <SolarDate key={f.key} label={f.label} value={v||''} required={!f.optional} disabled={disabled} onChange={set}/>;
  if(f.type==='boolean')return <label className="field as-check" key={f.key}><input type="checkbox" disabled={disabled} checked={v===true} onChange={e=>set(e.target.checked)}/>{f.label}</label>;
  if(f.type==='money'){
   const automatic=f.key==='customerUnitRial'&&pricing?.strict||f.key==='customerRial'&&value.automaticLabor||f.key==='customerUnitRial'&&['tariff','warranty'].includes(value.customerPriceSource);
   return <label className="field" key={f.key}>{f.label}{f.optional&&!automatic?(f.key==='customerUnitRial'?' (در صورت نبود تعرفه)':' (اختیاری)'):''}<MoneyInput aria-label={f.label} required={f.key==='customerUnitRial'?!automatic&&!['warranty','part_warranty'].includes(value.coverage):!f.optional} readOnly={automatic} disabled={disabled} value={v??''} onChange={set}/><small>{value.automaticLabor&&f.key==='customerRial'?'محاسبه از مرجع مصوب اجرت؛ اجرت گارانتی صفر است.':automatic?(value.customerPriceSource==='warranty'?'گارانتی؛ مبلغ مشتری صفر است.':'قیمت مصرف‌کننده از تعرفه معتبر؛ بر اساس مقدار محاسبه می‌شود.'):'ریال'}{f.key==='customerUnitRial'&&!automatic&&value.coverage==='paid'?(pricing?.strict?' · برآورد ناقص است؛ ابتدا تعرفه مصرف‌کننده تعریف شود.':' · تعرفه مصرف‌کننده ثبت نشده؛ قیمت را وارد کنید.'):''}</small></label>;
  }
  return <label className={'field '+(f.type==='textarea'?'wide':'')} key={f.key}>{f.label}{f.optional?' (اختیاری)':''}{f.type==='select'?<select required={!f.optional} disabled={disabled} value={v||''} onChange={e=>set(e.target.value)}><option value="">انتخاب کنید</option>{(f.options||options(f.source||'')).map(([k,l])=><option value={k} key={k}>{l}</option>)}</select>:f.type==='textarea'?<textarea rows={3} required={!f.optional} disabled={disabled} maxLength={4000} value={v||''} onChange={e=>set(e.target.value)}/>:<NumberInput fieldKey={f.key} required={!f.optional} disabled={disabled} maxLength={1000} inputMode={f.type==='quantity'?'decimal':['phone','delivererPhone','backupContactPhone'].includes(f.key)?'tel':undefined} dir={f.type==='quantity'||['phone','delivererPhone','backupContactPhone'].includes(f.key)?'ltr':undefined} value={v??''} onChange={e=>set(e.target.value.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))))}/>}</label>;
 })}</>;
}
