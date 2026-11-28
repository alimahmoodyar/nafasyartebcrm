import {warehouseTarget} from './warehouse-workspace';

export const lineWarehouseLinks = [
 {id:'inbound',title:'درخواست و دریافت مواد',hint:'درخواست خط و حوالهٔ انبار مرکزی',section:'warehouse',target:warehouseTarget('flow','','requests')},
 {id:'stock',title:'موجودی خط',hint:'موجودی، بچ و شناسنامهٔ کالا',section:'warehouse',target:warehouseTarget('flow','','stock')},
 {id:'workers',title:'گردش مواد کارگر',hint:'تخصیص مواد و مشاهدهٔ مانده',section:'routine-production',target:'worker-custody:section:materials'},
 {id:'output',title:'دریافت خروجی تولید',hint:'خروجی نیمه‌آماده و محصول تأییدشده',section:'routine-production',target:'worker-custody:section:outputs'},
 {id:'returns',title:'برگشت و مغایرت‌ها',hint:'برگشت مواد به مرکزی و پیگیری مغایرت',section:'routine-production',target:'worker-custody:section:returns'},
 {id:'projects',title:'دریافت و تطبیق پروژه',hint:'تحویل و تطبیق مواد محصول پروژه',section:'build-projects',target:''},
] as const;

export const lineWarehouseCustodySections = {
 materials:'گردش مواد کارگر',
 outputs:'دریافت خروجی تولید',
 returns:'برگشت و مغایرت‌ها',
} as const;
