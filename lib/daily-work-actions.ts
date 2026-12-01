import {controlledForms} from './form-control-contract';
import {baseModeTitles,toolModeTitles} from './form-vocabulary';
import {serviceActions} from './after-sales-labels';
import {salesActions} from './sales-contract';
import {transportActions} from './transport-contract';
import {assetActionNames} from './asset-workflow-contract';
import {partRepairActions} from './part-repair-contract';
import {serviceCommercialActions} from './service-commercial-contract';
import {serviceContractActions} from './service-contracts-contract';
import {servicePartsActions} from './service-parts-contract';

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
 attach_finance_file:'افزودن مدرک مالی',attach_firmware_hex:'افزودن فایل برنامهٔ دستگاه',attach_quality_file:'افزودن مدرک کیفیت',
 service_file:'افزودن مدرک خدمات',service_output_upload:'بارگذاری مدرک تحویل خدمات',payable_upload:'بارگذاری مدرک پرداختنی',
 receipt_evidence_upload:'افزودن مدرک رسید',receipt_evidence_delete:'حذف مدرک رسید',remove_material_file:'حذف مدرک کالا',remove_material_photo:'حذف عکس کالا',
 station_sound_upload:'ثبت صدای ایستگاه',station_sound_remove:'حذف صدای ایستگاه',delete_material:'حذف کالا',delete_empty_warehouse:'حذف انبار خالی',
 contract_customer_link:'صدور لینک قرارداد مشتری',opening_labels:'ثبت برچسب‌های موجودی افتتاحیه',handover_distribution:'ثبت تحویل توزیع',
 delete_member:'بایگانی حساب همکار',restore_member:'بازیابی حساب همکار',assign_personnel_codes:'تخصیص کد پرسنلی',
 update_record:'ویرایش شناسنامه',delete_record:'حذف شناسنامه',sales_lead_stage:'تغییر مرحلهٔ سرنخ',
 sales_lead_activity:'ثبت پیگیری سرنخ',sales_contact_referral_resolved:'رسیدگی به تماس ارجاعی',
 project_daily_assign:'ارجاع کار پروژه',project_daily_start:'شروع کار پروژه',warehouse_cancel:'لغو انتقال انبار',
 attach_material_photo:'افزودن عکس کالا',attach_material_file:'افزودن فایل کالا',
 inbox_reply:'پاسخ به پیام',inbox_close:'بستن کار کارتابل',
 personnel_shift_delete:'حذف برنامهٔ کاری',personnel_reject:'رد درخواست پرسنلی',personnel_withdraw:'پس گرفتن درخواست',
 personnel_punch:'ثبت تردد',personnel_punch_edit:'اصلاح ساعت تردد',personnel_holiday_calendar:'تنظیم تقویم کاری',personnel_close_period:'بستن دورهٔ کارکرد',
 personnel_approve_payroll:'تأیید فیش حقوقی',personnel_payroll_edit:'اصلاح فیش حقوقی',
 sales_order_review:'بررسی سفارش فروش',sales_order_finance_review:'بررسی مالی سفارش',sales_order_cancel:'لغو سفارش فروش',
 sales_payment_review:'بررسی پرداخت فروش',sales_rep_enrollment_approve:'تأیید پروندهٔ خریدار',
 hospital_dispatch:'ارجاع اعزام',hospital_contacts:'ویرایش اطلاعات تماس مرکز',hospital_part_request:'درخواست قطعه',
 hospital_form_submit:'ارسال فرم خدمات بیمارستانی',hospital_part_review:'بررسی درخواست قطعه',hospital_confirm:'تأیید انجام خدمات',
 product_draft_create:'ایجاد پیش‌نویس محصول',
};

const standalone:Record<string,string>={
 create_quality_template:'تعریف فرم آزمون کیفیت',label_template_save:'تنظیم قالب برچسب',production_position_create:'تعریف موقعیت تولید',
 opening_batch_supplier:'ثبت تأمین‌کنندهٔ بچ افتتاحیه',member_contact_create:'ثبت اطلاعات تماس همکار',foreign_statement:'ثبت صورت‌حساب خرید خارجی',
 create_member:'ایجاد حساب همکار',update_member:'ویرایش حساب همکار',assign_member_profiles:'تخصیص نقش به همکار',create_sales_agent_account:'ایجاد حساب نمایندهٔ فروش',
 create_service_agent_account:'ایجاد حساب نمایندهٔ خدمات',link_personnel_account:'اتصال پروندهٔ پرسنلی به حساب',link_representative_account:'اتصال حساب نماینده',
 service_part_import:'ورود اطلاعات قطعات خدمات',receipt_template_activated:'فعال‌سازی فرم رسید',resolve_referral:'رسیدگی به ارجاع',
 save_bom:'تعریف BOM محصول',save_semi_bom:'تعریف BOM نیمه‌ساخته',record_quality_report:'آزمون نهایی محصول',
 apply_bom_effectivity:'اعمال تغییر BOM',bom_import:'ورود BOM از فایل',material_import:'ورود اطلاعات کالا',
 reserve_device_serials:'ثبت سریال دستگاه',create_distribution:'ثبت توزیع دستگاه',update_distribution:'ویرایش توزیع دستگاه',
 finance_note:'ثبت یادداشت مالی',business_contract_save:'ثبت قرارداد تجاری',create_firmware:'ثبت نسخهٔ نرم‌افزار دستگاه',
 attach_batch_file:'پیوست بچ',member_contact_update:'ثبت اطلاعات تماس همکار',receipt_note_response:'پاسخ به مشاهدات رسید',
 line_receipt_discrepancy:'ثبت مغایرت رسید خط',configure_replenishment:'تنظیم نقطه سفارش',receipt_purchase_completion:'تکمیل رسید خرید',
 booth_catalog_upload:'بارگذاری کاتالوگ نمایشگاه',personnel_face_enroll:'ثبت یا جایگزینی الگوی چهره',booth_event_location:'ویرایش محل رویداد',booth_event_public_settings:'تنظیمات کاتالوگ و کارت تماس رویداد',
};
const titles:Record<string,string>={
 personnel_personnel_create:'ایجاد پرونده استخدامی',personnel_personnel_complete:'تکمیل پرونده استخدامی',
 personnel_contract_save:'ثبت قرارداد پرسنلی',personnel_contract_finalize:'نهایی کردن قرارداد پرسنلی',
 personnel_contract_edit:'اصلاح قرارداد پرسنلی',personnel_contract_close:'خاتمه قرارداد',
 personnel_field_plan:'تعریف کار خارج شرکت',personnel_field_start:'شروع کار در محل',personnel_field_end:'پایان کار در محل',
 hospital_quote:'پیش‌فاکتور خدمات',hospital_consent:'پاسخ مرکز به پیش‌فاکتور',hospital_schedule:'برنامه‌ریزی اعزام',
 hospital_history:'ثبت سابقه خدمات',hospital_installation_dates:'اصلاح تاریخ نصب و گارانتی',hospital_pm_scan:'پایش سرویس دوره‌ای',
 hospital_center_message:'پیام مرکز',hospital_invoice:'فاکتور مرکز',hospital_payment:'پرداخت مرکز',
 hospital_maintenance:'تنظیم سرویس دوره‌ای',hospital_reading:'ثبت ساعت کارکرد دستگاه',hospital_components:'مشخصات قطعات دستگاه',
 hospital_gas_survey_submit:'ثبت رسید تکمیل ظرفیت‌سنجی',hospital_gas_survey_revoke:'ابطال پرسش‌نامه ظرفیت‌سنجی',
 asset_register_group:'ثبت گروهی اموال',asset_register:'ثبت مال',asset_edit:'ویرایش مال',
};
for(const [key,definition] of Object.entries(controlledForms))titles[key.replace('.','_')]=definition.title;

// Longest domain prefix first: a sales return and a sales order have different workflows.
const domains:Record<string,[string,Record<string,string>?]>={
 sales_return:['مرجوعی فروش'],sales_network:['شبکهٔ فروش',toolModeTitles.sales_network_apply],sales_lead:['سرنخ فروش',toolModeTitles.sales_lead_apply],
 sales_bank:['بانک فروش'],sales_reward:['پاداش فروش'],sales_monitor:['پایش فروش'],sales:['فروش',salesActions],
 personnel:['اداری',toolModeTitles.personnel_apply],after_sales:['خدمات پس از فروش',serviceActions],hospital:['خدمات بیمارستانی'],
 flow:['گردش مواد'],warehouse:['انبار'],fulfillment:['تحویل و ارسال'],production:['تولید'],asset:['اموال',assetActionNames],
 project_daily:['کار روزانه پروژه'],project_execution:['اجرای پروژه'],project:['پروژه ساخت',toolModeTitles.build_project_apply],
 worker:['انبار خط'],routine:['تولید روزانه',toolModeTitles.routine_production_apply],custom_production:['تولید سفارشی'],build_intake:['درخواست ساخت'],
 custom_order_price:['قیمت سفارش'],inventory_count:['انبارگردانی'],supplier_quality:['کیفیت تأمین‌کننده'],supplier:['تأمین‌کننده'],
 subcontract:['پیمانکاری'],sourcing:['تأمین'],purchase_payable:['حساب پرداختنی',toolModeTitles.purchase_payables_apply],
 purchase_return:['برگشت از خرید'],purchase_service:['خرید خدمات'],foreign:['خرید خارجی',toolModeTitles.foreign_purchase_apply],
 settlement:['تسویهٔ خرید'],shipment:['محمولهٔ خرید'],transport:['حمل',transportActions],driver_receipt:['رسید راننده'],
 guarantee:['ضمانت‌نامه',toolModeTitles.guarantee_apply],cost:['بهای تمام‌شده',toolModeTitles.costing_apply],qms:['مدیریت کیفیت',toolModeTitles.apply_qms_record],
 expense_register:['ثبت هزینه'],expense:['هزینهٔ مأموریت'],staff_mission:['مأموریت'],accounting:['حسابداری'],treasury:['خزانه'],
 inbox:['پیام',toolModeTitles.inbox_apply],duty:['کارتابل'],employee_purchase:['خرید کارکنان'],service_contract:['قرارداد خدمات',serviceContractActions],
 service_parts:['قطعات خدمات',servicePartsActions],service_commercial:['امور تجاری خدمات',serviceCommercialActions],part_repair:['تعمیر قطعه',partRepairActions],
 service_bank:['پرداخت خدمات'],as_return_parcel:['مرسولهٔ برگشتی'],home_service_agency:['نمایندگی خدمات'],representative_identity:['شناسنامهٔ نماینده'],
 pricing:['قیمت‌گذاری'],personal_reminder:['یادآور'],development:['درخواست توسعه'],semi_master:['نیمه‌ساخته'],daily_usd:['نرخ ارز'],
 proforma:['پیش‌فاکتور'],booth_event:['نمایشگاه'],
};
const prefixes=Object.keys(domains).sort((a,b)=>b.length-a.length);
const dedicated=new Set(['sales_agent','sales_rep_application_create','sales_rep_enrollment_save','sales_rep_enrollment_submit',
 'hospital_complete','after_sales_report_submit','exhibition_visit_save']);
const technical=new Set(['qms_read','sales_monitor_scan','inbox_read','inbox_snooze','duty_install_starter','accounting_process',
 'accounting_draft_refreshed','sales_lead_convert','settlement_price','personnel_station_punch','personnel_profile_setup_auto',
 'qms_download','personnel_profile_setup','supplier_quality_tasks','sourcing_sync_rfq_status','personnel_assign_codes','booth_event_create']);
const formActions=new Set(['update_record','hospital_part_request','hospital_contacts','hospital_form_submit','hospital_part_review',
 'sales_lead_activity','sales_order_review','sales_order_finance_review','sales_payment_review','inbox_reply','personnel_payroll_edit',
 'personnel_holiday_calendar','hospital_dispatch','personnel_reject','project_daily_assign','sales_rep_enrollment_approve','hospital_confirm']);

export function classifyWork(action:string):{label:string;form:boolean}|undefined{
 if(dedicated.has(action)||technical.has(action))return;
 if(Object.hasOwn(formLabels,action))return {label:formLabels[action],form:true};
 if(Object.hasOwn(actionLabels,action))return {label:actionLabels[action],form:formActions.has(action)};
 if(Object.hasOwn(standalone,action))return {label:standalone[action],form:true};
 const domain=prefixes.find(prefix=>action.startsWith(prefix+'_'));
 if(!domain)return;
 const mode=action.slice(domain.length+1);
 if(/(?:^|_)(?:auto|tasks|tick|scan_due|preview|read|bootstrap)(?:_|$)/.test(mode))return;
 const [name,labels]=domains[domain];
 const title=titles[action]||labels?.[mode]||baseModeTitles[mode];
 return {label:title?name+' · '+title:name+' · '+mode,form:true};
}

export type WorkAction={label:string;count:number;forms:number;lastAt:string;action:string;seconds:number;measured:number};
type ActionGroup={actor:string;action:string;count:number;targets:number;firstAt:string;lastAt:string;opGroups:string};

// Group by the persisted target before computing a mean so editing one form twice
// remains one form. Telemetry can supply seconds but can never create a submission.
export async function committedWorkActions(db:D1Database,from:string,until:string){
 const result=await db.prepare(`WITH logged AS (
  SELECT id,actor,CASE WHEN action='create_record' AND json_valid("after") THEN
    CASE WHEN json_extract("after",'$.data.createdAsDraft') IN (1,'true') THEN 'product_draft_create' ELSE action END
    ELSE action END action,
   CASE WHEN action IN ('hospital_request','hospital_asset','hospital_register_installation','record_quality_report') AND json_valid("after") THEN
    CASE WHEN action='record_quality_report' THEN coalesce(json_extract("after",'$.report.id'),target)
     WHEN action='hospital_request' THEN coalesce(json_extract("after",'$.id'),target)
     ELSE coalesce(nullif(json_extract("after",'$.assetId'),''),json_extract("after",'$.id'),target) END
    ELSE target END target,at,"after" signature FROM access_audit WHERE at>=?1 AND at<?2
  UNION ALL
  SELECT id,json_extract(data,'$.createdBy'),'booth_event_create',id,created,NULL FROM flow_entities
   WHERE type='booth_event' AND created>=?1 AND created<?2
  UNION ALL
  SELECT id,json_extract(data,'$.actor'),'booth_catalog_upload',id,created,NULL FROM flow_entities
   WHERE type='booth_catalog_file' AND created>=?1 AND created<?2
 ), writes AS (
  SELECT * FROM logged
  UNION ALL
  SELECT o.id,o.actor,o.kind,o.id,o.created,o.payload FROM inventory_operations o
   WHERE o.created>=?1 AND o.created<?2
    AND NOT EXISTS(SELECT 1 FROM logged l WHERE l.actor=o.actor AND l.at=o.created)
    AND NOT EXISTS(SELECT 1 FROM access_audit a WHERE a.id=o.id)
 ), operations AS (
  SELECT w.*,coalesce(o.id,CASE WHEN w.action='record_quality_report' THEN w.target END,w.id) operationId FROM writes w
  LEFT JOIN inventory_operations o ON o.actor=w.actor AND o.created=w.at AND (o.kind=w.action OR (o.payload=w.signature AND length(w.signature)>2))
   AND NOT EXISTS(SELECT 1 FROM inventory_operations other WHERE other.actor=o.actor AND other.created=o.created AND (other.kind=w.action OR (other.payload=w.signature AND length(w.signature)>2)) AND other.id<>o.id)
 ), records AS (
  SELECT actor,action,target,count(*) saves,min(at) firstAt,max(at) lastAt,json_group_array(DISTINCT operationId) ids
   FROM operations WHERE actor IS NOT NULL AND actor<>'' GROUP BY actor,action,target
 )
 SELECT actor,action,sum(saves) count,count(nullif(target,'')) targets,min(firstAt) firstAt,max(lastAt) lastAt,
 json_group_array(json(ids)) opGroups FROM records GROUP BY actor,action ORDER BY lastAt DESC,action`).bind(from,until).all<ActionGroup>();
 return result.results.flatMap(row=>{
  const info=row.action==='booth_event_create'?{label:formLabels.booth_event_create,form:true}:classifyWork(row.action);
  return info?[{...row,original:0,label:info.label,forms:info.form?row.targets:0}]:[];
 });
}
