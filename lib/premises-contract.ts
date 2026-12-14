import {latinDigits} from './persian-date';

export const premisesUses={office:'اداری',sales:'فروش',service:'خدمات پس از فروش',production:'تولیدی',warehouse:'انبار',research:'تحقیق و توسعه'} as const;
export const premisesOwnership={unknown:'نامشخص',owned:'ملکی',leased:'اجاره‌ای'} as const;
export function premisesUseKeys(record:{usage?:string;usages?:string[]}):string[]{
 return record.usages??(record.usage?[record.usage]:[]);
}
export type PremisesSearch={query:string;usage:string;ownership:string;state:string;documents:''|'with'|'without'};
export const normalizedSearch=(value:string)=>latinDigits(value.normalize('NFKC')).toLowerCase()
 .replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c]+/g,' ').trim();
export function matchesPremises(row:{data:{title:string;address?:string;deed?:string;parcel?:string;constructionYear?:string;usage?:string;usages?:string[];ownership:string;state:string};documents:{filename:string}[]},filters:PremisesSearch){
 const {data,documents}=row;
 if(filters.usage&&!premisesUseKeys(data).includes(filters.usage)||filters.ownership&&data.ownership!==filters.ownership||
  filters.state&&data.state!==filters.state||filters.documents&&(filters.documents==='with')!==(documents.length>0))return false;
 const query=normalizedSearch(filters.query);
 if(!query)return true;
 const values=[data.title,data.address,data.deed,data.parcel,data.constructionYear,...documents.map(document=>document.filename)];
 const text=normalizedSearch(values.filter(Boolean).join(' '));
 return query.split(' ').every(word=>text.includes(word));
}
