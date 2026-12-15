import {warehouseTarget} from './warehouse-workspace';

export const lineWarehouseCustodySections = {
 materials:'تحویل و برگشت مواد کارگر',
 outputs:'دریافت تولیدات خط',
 returns:'برگشت به انبار مرکزی',
} as const;

// A cartable row and its corresponding home card must open the same workspace.
export function lineCustodySection(focus:string) {
 const [kind,key]=focus.split(':');
 if(kind==='section' && Object.hasOwn(lineWarehouseCustodySections,key))
  return key as keyof typeof lineWarehouseCustodySections;
 if(kind==='finished'||kind==='output')return 'outputs';
 if(kind==='line-return')return 'returns';
 return null;
}

export const lineWarehouseLinks = [
 {id:'inbound',title:'درخواست و دریافت مواد',hint:'درخواست دستی، بررسی کسری و دریافت با اسکن',section:'warehouse',target:warehouseTarget('flow','','requests')},
 {id:'stock',title:'موجودی خط',hint:'جست‌وجوی کالا، شناسنامه و سوابق بچ',section:'warehouse',target:warehouseTarget('flow','','stock')},
 {id:'workers',title:lineWarehouseCustodySections.materials,hint:'نیاز هر جایگاه، مانده و قطعات نامنطبق',section:'routine-production',target:'worker-custody:section:materials'},
 {id:'output',title:lineWarehouseCustodySections.outputs,hint:'شمارش خروجی، بسته‌بندی و دریافت محصول',section:'routine-production',target:'worker-custody:section:outputs'},
 {id:'returns',title:lineWarehouseCustodySections.returns,hint:'ارسال مواد و اصلاح اختلاف تعداد',section:'routine-production',target:'worker-custody:section:returns'},
 {id:'projects',title:'قطعات و تحویل پروژه',hint:'تحویل قطعات، تطبیق مصرف و دریافت نهایی',section:'build-projects',target:''},
] as const;
