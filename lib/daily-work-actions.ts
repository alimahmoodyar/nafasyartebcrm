// Only committed business writes with a known meaning belong in the work report.
const formLabels:Record<string,string>={
 personnel_employee:'ثبت پروندهٔ پرسنلی',personnel_delegate:'ثبت جانشین مدیر',personnel_policy:'ثبت قواعد حقوق',
 personnel_request:'ثبت درخواست پرسنلی',personnel_shift:'ثبت برنامهٔ کاری',personnel_assignment:'تخصیص برنامهٔ کاری',
 sales_contact:'ثبت تماس فروش',sales_lead_save:'ثبت فرم سرنخ فروش',sales_order:'ثبت سفارش فروش',
 hospital_center:'ثبت شناسنامهٔ مرکز',hospital_asset:'ثبت شناسنامهٔ دستگاه بیمارستانی',hospital_request:'ثبت درخواست خدمات بیمارستانی',
 hospital_register_installation:'ثبت نصب دستگاه',hospital_service_contract:'ثبت قرارداد نگهداشت',
 hospital_gas_survey_create:'ایجاد فرم ظرفیت‌سنجی',project_daily_report:'ثبت گزارش روزانهٔ پروژه',
 create_record:'ثبت شناسنامه در سامانه',warehouse_send:'ثبت ارسال انبار',warehouse_receive:'ثبت تحویل انبار',
 booth_event_create:'ایجاد رویداد نمایشگاه',
 personnel_document:'ثبت سند پرسنلی',personnel_ruling:'ثبت حکم پرسنلی',personnel_period:'ثبت دورهٔ کارکرد',
 sales_payment:'ثبت پرداخت فروش',sales_return_request:'ثبت درخواست مرجوعی',
};
const actionLabels:Record<string,string>={
 update_record:'ویرایش شناسنامه',delete_record:'حذف شناسنامه',sales_lead_stage:'تغییر مرحلهٔ سرنخ',
 sales_lead_activity:'ثبت پیگیری سرنخ',sales_contact_referral_resolved:'رسیدگی به تماس ارجاعی',
 project_daily_assign:'ارجاع کار پروژه',project_daily_start:'شروع کار پروژه',warehouse_cancel:'لغو انتقال انبار',
 attach_material_photo:'افزودن عکس کالا',attach_material_file:'افزودن فایل کالا',
 inbox_reply:'پاسخ به پیام',inbox_close:'بستن کار کارتابل',
 personnel_shift_delete:'حذف برنامهٔ کاری',personnel_reject:'رد درخواست پرسنلی',personnel_withdraw:'پس گرفتن درخواست',
 personnel_punch:'ثبت تردد',personnel_holiday_calendar:'تنظیم تقویم کاری',personnel_close_period:'بستن دورهٔ کارکرد',
 personnel_approve_payroll:'تأیید فیش حقوقی',personnel_payroll_edit:'اصلاح فیش حقوقی',
 sales_order_review:'بررسی سفارش فروش',sales_order_finance_review:'بررسی مالی سفارش',sales_order_cancel:'لغو سفارش فروش',
 sales_payment_review:'بررسی پرداخت فروش',sales_rep_enrollment_approve:'تأیید پروندهٔ خریدار',
 hospital_dispatch:'ارجاع اعزام',hospital_contacts:'ویرایش اطلاعات تماس مرکز',hospital_part_request:'درخواست قطعه',
 hospital_form_submit:'ارسال فرم خدمات بیمارستانی',hospital_part_review:'بررسی درخواست قطعه',hospital_confirm:'تأیید انجام خدمات',
 product_draft_create:'ایجاد پیش‌نویس محصول',
};
export type WorkAction={label:string;count:number;forms:number;lastAt:string};
type ActionGroup={actor:string;action:string;count:number;targets:number;firstAt:string;lastAt:string};
export async function committedWorkActions(db:D1Database,from:string,until:string){
 const actions=Object.keys({...formLabels,...actionLabels}).filter(key=>key!=='booth_event_create'&&key!=='product_draft_create');
 const result=await db.prepare(`WITH writes AS (
  SELECT actor,CASE WHEN action='create_record' AND json_valid("after") THEN
    CASE WHEN json_extract("after",'$.data.createdAsDraft')='true' THEN 'product_draft_create' ELSE action END
    ELSE action END action,
   CASE WHEN action IN ('hospital_request','hospital_asset','hospital_register_installation') AND json_valid("after") THEN
    CASE WHEN action='hospital_request' THEN json_extract("after",'$.id')
     ELSE coalesce(nullif(json_extract("after",'$.assetId'),''),json_extract("after",'$.id')) END
    ELSE target END target,at FROM access_audit
   WHERE action IN (SELECT value FROM json_each(?)) AND at>=? AND at<?
  UNION ALL
  SELECT json_extract(data,'$.createdBy'),'booth_event_create',id,created FROM flow_entities
   WHERE type='booth_event' AND created>=? AND created<?
 )
 SELECT actor,action,count(*) count,count(DISTINCT nullif(target,'')) targets,min(at) firstAt,max(at) lastAt
 FROM writes WHERE actor IS NOT NULL AND actor<>'' GROUP BY actor,action ORDER BY lastAt DESC,action`)
 .bind(JSON.stringify(actions),from,until,from,until).all<ActionGroup>();
 return result.results.map(row=>({...row,original:0,label:formLabels[row.action]??actionLabels[row.action],forms:formLabels[row.action]?row.targets:0}));
}
