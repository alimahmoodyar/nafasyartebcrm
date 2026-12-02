import {hospitalImportEnabled,hospitalImportTarget} from './hospital-import-review';
export const hospitalSpecialistProfileId='hospital-service';
export const hospitalManagerProfileId='hospital-service-manager';
export const isHospitalServiceProfile=(id:string)=>id===hospitalSpecialistProfileId||id===hospitalManagerProfileId;

export function hospitalTaskTarget(task:{template_id?:string;data:{sourceId?:string}}){
 return task.template_id?.startsWith('hospital:expense:')?'hospital-view:expenses':task.data.sourceId;
}

export function hospitalJobTaskTitle(state:string,kind?:string){
 if(state==='requested')return kind==='service'?'صدور پیش‌فاکتور سرویس دوره‌ای':'بررسی درخواست خدمات مرکز';
 return ({declined:'پیگیری پیش‌فاکتور ردشده مرکز',quoted:'پیگیری تأیید پیش‌فاکتور توسط مرکز',
  completed:'پیگیری تأیید عملکرد توسط مرکز',accepted:'برنامه‌ریزی اعزام تأییدشده',disputed:'رسیدگی به اعتراض عملکرد خدمات'} as Record<string,string>)[state]||'';
}

export const hospitalRoleViews=['devices','jobs','schedule','inbox','manuals','forms','maintenance','parts','expenses','contracts','account','stock','reports'] as const;
export type HospitalRoleView=typeof hospitalRoleViews[number];
export function hospitalRoleView(target:string):HospitalRoleView|undefined{
 return hospitalRoleViews.find(view=>target==='hospital-view:'+view);
}

export const hospitalRoleTools=[
 {id:'missions',title:'مأموریت‌ها',section:'personnel',target:'missions:',hint:'برنامه، اعزام و سوابق مأموریت'},
 {id:'jobs',title:'درخواست و خدمات',section:'hospital',target:'hospital-view:jobs',hint:'خرابی، سرویس دوره‌ای و گزارش کار'},
 {id:'office',title:'پذیرش و تعمیر دفتر شرکت',section:'after-sales',target:'hospital-office',hint:'پرونده‌های پذیرش و تعمیرات بیمارستانی'},
 {id:'devices',title:'مراکز و شناسنامه دستگاه',section:'hospital',target:'hospital-view:devices',hint:'ثبت بیمارستان، دستگاه نصب‌شده و افراد تماس'},
 ...(hospitalImportEnabled?[{id:'legacy-review',title:'تطبیق مراکز و دستگاه‌های اکسل',section:'hospital',target:hospitalImportTarget,hint:'بررسی موقت اطلاعات سامانهٔ قدیم'} as const]:[]),
 {id:'schedule',title:'برنامهٔ سرویس',section:'hospital',target:'hospital-view:schedule',hint:'سرویس‌های نزدیک، موعد تخمینی و ساعت باقی‌مانده'},
 {id:'inbox',title:'پیام‌های مراکز',section:'hospital',target:'hospital-view:inbox',hint:'پیام مسئولان مرکز و درخواست مرتبط'},
 {id:'manuals',title:'راهنما و فرم‌های کنترلی',section:'hospital',target:'hospital-view:manuals',hint:'راهنما، دستیار و چک‌لیست دستگاه'},
 {id:'maintenance',title:'قطعات و کارکرد دستگاه',section:'hospital',target:'hospital-view:maintenance',hint:'قطعات نصب‌شده، کنتور و برنامه سرویس'},
 {id:'parts',title:'درخواست و رهگیری قطعه',section:'hospital',target:'hospital-view:parts',hint:'درخواست قطعه و مراحل حواله، ارسال و تحویل'},
 {id:'expenses',title:'تنخواه و هزینهٔ مأموریت',section:'hospital',target:'hospital-view:expenses',hint:'ثبت هزینه و مدارک و پیگیری تأیید'},
 {id:'contracts',title:'پیگیری قرارداد',section:'hospital',target:'hospital-view:contracts',hint:'وضعیت گارانتی و موعد تمدید خدمات'},
 {id:'account',title:'حساب و پرداخت',section:'hospital',target:'hospital-view:account',hint:'فاکتور، رسید و ماندهٔ مرکز'},
 {id:'stock',title:'موجودی خدمات',section:'hospital',target:'hospital-view:stock',hint:'قطعات تحویل‌شده به کارشناس و موجودی مجاز'},
 {id:'reports',title:'گزارش عملکرد',section:'hospital',target:'hospital-view:reports',hint:'تعداد درخواست‌ها، نتیجهٔ رسیدگی و گردش قطعه'},
] as const;

const managerTools:Partial<Record<(typeof hospitalRoleTools)[number]['id'],{title:string;hint:string}>>={
 jobs:{title:'درخواست‌ها و اعزام',hint:'بررسی درخواست، پیش‌فاکتور، تخصیص تکنسین و پیگیری گزارش'},
 devices:{title:'مراکز، دستگاه‌ها و حساب مرکز',hint:'پرونده مرکز، شناسنامه دستگاه، افراد تماس و حساب مسئول مرکز'},
 maintenance:{title:'تنظیمات سرویس و قطعات دستگاه',hint:'الگوهای فنی، بسته قطعات، کارکرد و زمان‌بندی سرویس'},
 parts:{title:'بررسی و رهگیری درخواست قطعه',hint:'تأیید یا رد درخواست و پیگیری حواله، ارسال و تحویل'},
 contracts:{title:'قرارداد نگهداشت و گارانتی',hint:'ثبت شرایط قرارداد، بررسی پوشش و پیگیری پایان و تمدید'},
 expenses:{title:'بررسی تنخواه و هزینهٔ مأموریت',hint:'مدارک، کنترل سقف و بررسی هزینه‌های ارجاع‌شده'},
};
export const hospitalManagerRoleTools=hospitalRoleTools.filter(tool=>tool.id!=='legacy-review').map(tool=>({...tool,...managerTools[tool.id]}));
