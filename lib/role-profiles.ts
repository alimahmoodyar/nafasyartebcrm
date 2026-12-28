import {warehouseTarget} from './warehouse-workspace';
import {homeSalesTitle} from './home-sales-title';
import {lineWarehouseLinks} from './line-warehouse-home';
import {hospitalManagerProfileId,hospitalManagerRoleTools,hospitalRoleTools,hospitalSpecialistProfileId} from './hospital-role-home';

export type RoleLink={title:string;section:string;target?:string;taskOnly?:boolean};
export type RoleProfile={id:string;title:string;group:string;operational:boolean;links:RoleLink[];gaps:string[];workflowRoles:string[];buyerScope?:'optional'|'required';missionScope?:true;serviceScope?:true;pendingWorkflow?:boolean};
const link=(title:string,section:string,target=''):RoleLink=>({title,section,target});
const salesLink=(title:string,view:string)=>link(title,'sales','sales-view:'+view);
const salesRewardLinks=[salesLink('هدف و پاداش فصلی','reward-quarter'),salesLink('هدف و پاداش سالانه','reward-year')];
const salesOrderLinks=[
 salesLink('پیشنهاد قیمت','offers'),
 salesLink('ثبت فروش و پیش‌فاکتور','new_order'),
 salesLink('پیگیری و بررسی سفارش‌ها','orders'),
 salesLink('خریداران و نمایندگان','profiles'),
 salesLink('تارگت و تخفیف','targets'),
 salesLink('فایل‌های فروش و آموزش','resources'),
];
const assigned=(entry:RoleLink):RoleLink=>({...entry,taskOnly:true});
const warehouse=(title:string,source:string,view:string)=>link(title,'warehouse',warehouseTarget(source,'',view));
export const treasuryTestTarget='treasury-test:';
export const treasuryObligationsTarget='treasury-obligations';
export const treasuryBillsTarget='treasury-bills';
export const treasuryDestinationTarget='treasury-destination:';
export const treasurerTools=[
 {key:'obligations',title:'تعهدات مالی و سررسیدها',section:'treasury',target:treasuryObligationsTarget,description:'قبوض، اجاره، تسهیلات، ضمانت‌نامه و اعتبار پیامک'},
 {key:'bank',title:'اکسل بانک و پوز',section:'sales-bank',target:'',description:'ثبت گردش حساب، گزارش پوز و تطبیق دریافت‌ها'},
 {key:'usd',title:'نرخ روز دلار',section:'treasury',target:'treasury-usd',description:'ثبت نرخ امروز، سوابق و نمودار'},
 {key:'requests',title:'دریافت و پرداخت',section:'treasury',target:'treasury-requests',description:'ثبت و پیگیری دریافت‌ها و پرداخت‌ها'},
 {key:'accounts',title:'حساب‌های بانکی و صندوق',section:'treasury',target:'treasury-accounts',description:'مانده و مشخصات حساب‌ها و حساب‌های مقصد فروش'},
 {key:'checks',title:'چک‌ها',section:'treasury',target:'treasury-checks',description:'ثبت، پیگیری و تسویهٔ چک'},
 {key:'expenses',title:'تنخواه',section:'treasury',target:'treasury-expenses',description:'هزینه‌های تنخواه و ماندهٔ تسویه'},
 {key:'forecast',title:'پیش‌بینی نقدینگی',section:'treasury',target:'treasury-forecast',description:'دریافت و پرداخت مورد انتظار و ماندهٔ برآوردی'},
] as const;
export const salesBankTestTarget='sales-bank-test:';
export const salesBankRowTarget='sales-bank-row:';
export const bankGapTarget='sales-bank-gap:';
export const bankTestGapTarget='sales-bank-test-gap:';
// Shared role-profile catalog. Previewing never grants authority.
// Explicit admin assignment materializes a reviewed, scoped grant snapshot through member-role-assignments.
export const roleProfiles:RoleProfile[]=[
 {id:'board-operator',title:'مسئول پروگرام برد',group:'تولید',operational:true,links:[],workflowRoles:[],gaps:[]},
 {id:'firmware-engineer',title:'مهندسی نرم‌افزار',group:'فنی',operational:true,links:[link('نسخه‌های نرم‌افزار','firmware')],workflowRoles:[],gaps:[]},
 {id:'legal-manager',title:'مسئول واحد حقوقی',group:'حقوقی',operational:true,workflowRoles:[],links:[],gaps:[]},
 {id:'booth-manager',title:'مسئول غرفه',group:'فروش',operational:true,workflowRoles:[],links:[],gaps:[]},
 {id:'personnel-hr',title:'مسئول اداری',group:'اداری و اموال',operational:true,workflowRoles:[],links:[link('پرسنل، مدارک و قراردادها','personnel','hr-admin:')],gaps:[]},
 {id:'office-manager',title:'مسئول دفتر',group:'اداری و اموال',operational:true,workflowRoles:[],links:[link('مدیریت خودروها','personnel','company-fleet')],gaps:[]},
 {id:'custodian',title:'اموال‌دار',group:'اداری و اموال',operational:true,workflowRoles:[],links:[link('مدیریت اموال، تحویل و پیگیری','assets'),link('املاک','assets','company-premises')],gaps:[]},
 {id:'central-store-helper',title:'کمک‌انباردار انبار مرکزی',group:'انبار',operational:true,workflowRoles:[],links:[],gaps:[]},
 {id:'central-store',title:'مسئول انبار',group:'انبار',operational:true,workflowRoles:['inventory'],links:[link('انبارگردانی و مغایرت‌ها','routine-production','inventory-counts'),link('درخواست فروش ضایعات','routine-production','worker-custody:request-scrap-sale'),warehouse('دریافت کالا و محصول','flow','receipts'),warehouse('شناسنامه و محل کالا','flow','materials'),warehouse('ثبت درخواست تأمین مواد','sourcing','supply'),assigned(warehouse('تحویل مواد به خط','flow','requests')),assigned(warehouse('سفارشات ارسال','fulfillment','dispatch')),warehouse('موجودی','inventory','material-stock'),link('آماده‌سازی قطعات خدمات خانگی','after-sales','service-orders:')],gaps:[]},
 {id:'line-store',title:'مسئول انبار خط تولید',group:'تولید',operational:true,workflowRoles:[],links:lineWarehouseLinks.map(item=>link(item.title,item.section,item.target)),gaps:[]},
 {id:'line-manager',title:'مسئول خط تولید',group:'تولید',operational:true,workflowRoles:['production'],links:[link('تنظیم ذخیره و انبارگردانی کارگر','routine-production','worker-custody'),link('برنامه تولید و کارسنجی','routine-production'),link('تولید پروژه‌ای','build-projects'),warehouse('برنامه و سریال محصول','flow','plans')],gaps:[]},
 ...[['warehouse-worker','کارگر انبار'],['production-worker','کارگر خط تولید'],['packaging-worker','کارگر بسته‌بندی'],['repair-worker','کارگر متخصص اصلاح قطعه']].map(([id,title]):RoleProfile=>({id,title,group:'کارکنان',operational:id==='production-worker',workflowRoles:[],links:id==='production-worker'?[link('کارهای روزانه من','routine-production')]:[],gaps:[]})),
 {id:'quality',title:'مسئول کنترل کیفیت',group:'کیفیت',operational:true,workflowRoles:['qc'],links:[assigned(warehouse('کنترل کیفیت ورودی','flow','receipts')),warehouse('کنترل سریالی محصول','flow','builds'),assigned(link('کیفیت نیمه‌آماده','routine-production')),assigned(link('کیفیت پروژه','build-projects'))],gaps:[]},
 {id:'technical',title:'مسئول فنی تحقیق و توسعه',group:'فنی',operational:true,workflowRoles:['engineering'],links:[warehouse('شناسنامه، عکس، نقشه و معیارهای کالا','flow','materials'),link('درخواست ویژه سفارش مشتری','build-intake'),link('بررسی فنی و طراحی','qms'),link('مسیر ساخت و کارسنجی','routine-production'),link('BOM پروژه','build-projects'),link('شناسنامه محصولات','product'),link('ظرفیت‌سنجی گازهای بیمارستانی','oxygen-capacity')],gaps:[]},
 {id:'finance-director',title:'مدیر مالی',group:'نقش‌های مرتبط',operational:true,workflowRoles:['finance'],links:[link('دارایی','finance-control','finance-assets'),link('انبارگردانی و گزارش مغایرت‌ها','routine-production','inventory-counts'),link('کارتابل مالی خرید','finance-control'),link('هزینه‌های خودرو','treasury','fleet-costs'),link('بهای تولید و پروژه','build-projects'),link('تأیید قیمت قطعات خدمات خانگی','after-sales','service-commercial:'),assigned(link('تأیید حساب آزمایشی','treasury',treasuryTestTarget))],gaps:[]},
 {id:'ceo',title:'مدیرعامل',group:'نقش‌های مرتبط',operational:true,workflowRoles:['ceo'],links:[link('تأیید فهرست قطعات مجاز خدمات خانگی','after-sales','service-parts:'),link('فی دقیقه و ضریب اجرت خدمات خانگی','after-sales','service-commercial:'),link('گزارش مغایرت و پایان انبارگردانی','routine-production','inventory-counts'),assigned(link('تصمیم‌های تأمین','sourcing'))],gaps:[]},
 {id:'domestic',title:'کارشناس تأمین داخلی',group:'نقش‌های مرتبط',operational:true,workflowRoles:['domestic'],links:[link('تأمین‌کنندگان','sourcing','domestic-suppliers:'),assigned(link('کارتابل بازرگانی داخلی','sourcing','domestic:'))],gaps:[]},
 {id:'foreign',title:'کارشناس بازرگانی خارجی',group:'نقش‌های مرتبط',operational:true,workflowRoles:['foreign'],links:[link('تأمین‌کنندگان و سوابق خرید خارجی','sourcing','supplier-history:'),assigned(link('کارتابل بازرگانی خارجی','sourcing','foreign:'))],gaps:[]},
 {id:'foreign-commerce-lead',title:'مسئول بازرگانی خارجی',group:'نقش‌های مرتبط',operational:false,pendingWorkflow:true,workflowRoles:[],links:[],gaps:[]},
 {id:'sales',title:'فروش',group:'نقش‌های مرتبط',operational:true,workflowRoles:['sales'],links:[link('مأموریت‌های کاری','personnel','missions:'),link('سفارش فروش و درخواست ارسال','sales'),link('ظرفیت‌سنجی گازهای بیمارستانی','oxygen-capacity')],gaps:[]},
 {id:'home-sales',title:homeSalesTitle,group:'فروش',operational:true,workflowRoles:['sales'],buyerScope:'optional',links:[link('مأموریت‌های کاری','personnel','missions:'),
  salesLink('فروش به مصرف‌کننده','consumer_order'),salesLink('انتقال سوابق خریداران','cutover'),salesLink('پیشنهاد قیمت','offers'),salesLink('ثبت فروش و پیش‌فاکتور','new_order'),salesLink('پیگیری سفارش‌ها','orders'),
  salesLink('خریداران و نمایندگان','profiles'),salesLink('امانت‌های نمایندگان','custody'),salesLink('سرنخ‌های نمایشگاه','expo'),salesLink('سرنخ‌ها و فرصت‌ها','leads'),salesLink('ثبت و پیگیری تماس‌ها','calls'),
  link('مرجوعی دستگاه','sales-returns'),salesLink('گزارش و پیگیری فروش','home'),
  salesLink('اهداف و تخفیف پلکانی','targets'),salesLink('فایل‌های فروش و آموزش','resources')
 ],gaps:[]},
 {id:'hospital-sales',title:'کارشناس فروش بیمارستانی',group:'فروش',operational:true,workflowRoles:['sales'],buyerScope:'optional',links:[link('مأموریت‌های کاری','personnel','missions:'),salesLink('سرنخ‌ها','leads'),salesLink('فایل‌های فروش و آموزش','resources'),link('ظرفیت‌سنجی گازهای بیمارستانی','oxygen-capacity'),link('مشخصات سفارش ساخت','build-intake'),link('سفارش‌ها و پرونده فروش','sales'),link('مرجوعی دستگاه','sales-returns')],gaps:[]},
 {id:'sales-representative',title:'نماینده فروش',group:'فروش',operational:true,workflowRoles:[],buyerScope:'required',links:[link('ثبت درخواست خرید','sales','rep-new-order'),link('پیگیری سفارش‌ها','sales','rep-orders'),link('حساب و اعتبار نماینده','sales','rep-account'),salesLink('تطبیق سوابق من','cutover'),link('ثبت پرداخت یا چک','sales','rep-new-payment'),link('درخواست مرجوعی دستگاه','sales','rep-new-return'),link('پیگیری مرجوعی‌ها','sales-returns'),link('پیگیری ارسال و دریافت','transport','rep-shipments'),link('آزمون واریز بانکی','sales','rep-test-payment'),salesLink('کالاهای امانی من','custody')],gaps:[]},
 {id:'sales-manager',title:'مدیر فروش',group:'فروش',operational:true,workflowRoles:['sales'],links:[link('مأموریت‌های کاری','personnel','missions:'),salesLink('مسیر فروش و پیگیری‌ها','expo'),...salesOrderLinks,...salesRewardLinks,salesLink('امانت‌های نمایندگان','custody'),salesLink('قیمت‌گذاری و شرایط فروش','terms'),salesLink('تخصیص خریدار به کارشناس','assignments'),link('قطعی‌کردن سفارش سفارشی','build-intake'),link('ظرفیت‌سنجی گازهای بیمارستانی','oxygen-capacity'),link('مرجوعی دستگاه','sales-returns')],gaps:[]},
 {id:'sales-finance',title:'مالی فروش',group:'فروش',operational:true,workflowRoles:[],links:[...salesRewardLinks,link('حساب‌ها، فاکتورها و پرداخت‌های فروش','sales'),salesLink('بررسی فروش‌های مدت‌دار دفتر','orders'),salesLink('تطبیق سوابق خریداران','cutover'),link('تطبیق بانکی فروش','sales-bank'),salesLink('امانت‌های نمایندگان','custody'),link('مرجوعی دستگاه','sales-returns'),link('تخصیص حساب مقصد آزمایشی','sales-bank',salesBankTestTarget)],gaps:[]},
 {id:'treasurer',title:'خزانه‌دار',group:'مالی',operational:true,workflowRoles:[],links:[...treasurerTools.map(tool=>link(tool.title,tool.section,tool.target)),link('ثبت حساب مقصد آزمایشی','treasury',treasuryTestTarget),link('تطبیق اکسل آزمایشی','sales-bank',salesBankTestTarget)],gaps:[]},
 {id:'home-service-intake',title:'پذیرش دستگاه خدمات خانگی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('تحویل از راننده و تشکیل پرونده','after-sales')],gaps:[]},
 {id:'hospital-service-intake',title:'پذیرش دستگاه خدمات بیمارستانی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('تحویل از راننده و تشکیل پرونده','after-sales')],gaps:[]},
 {id:'home-service-manager',title:'مدیر خدمات پس از فروش خانگی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('مأموریت‌های کاری','personnel','missions:'),link('نمایندگی‌های خدمات خانگی','after-sales','service-agency:'),link('اعتبار، قیمت قطعه و زمان‌سنجی','after-sales','service-commercial:'),link('مدیریت خدمات خانگی','after-sales','service-settings:'),link('گزارش عملکرد سرویسکارها','after-sales','service-reports:')],gaps:[]},
 {id:'home-service-representative',buyerScope:'optional',serviceScope:true,title:'نماینده خدمات پس از فروش خانگی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('جست‌وجو و سفارش قطعه','after-sales','service-parts:'),link('قرارداد نمایندگی و تمدید','after-sales','service-contract:'),link('پرونده، قطعات و حساب نماینده خدمات','after-sales'),link('اعتبار و تعرفه خدمات','after-sales','service-commercial:')],gaps:[]},
 {id:'home-service-customer-support',title:'کارشناس خدمات پس از فروش خانگی (پاسخ‌گویی مشتری)',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('مأموریت‌های کاری','personnel','missions:'),link('پذیرش و پیگیری دستگاه‌های دفتر شرکت','after-sales','service-office:'),link('صدور کد فعال‌سازی','phone-activation'),link('سوابق فعال‌سازی','activation-history')],gaps:[]},
 {id:'home-service-technician',title:'کارشناس فنی خدمات پس از فروش خانگی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('مأموریت‌های کاری','personnel','missions:'),link('اسکن دستگاه و تعمیرات دفتر شرکت','after-sales','service-office:')],gaps:[]},
 {id:'home-service',title:'کارشناس خدمات پس از فروش خانگی (مسئول نمایندگی‌ها)',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:[link('نمایندگی‌های خدمات خانگی','after-sales','service-agency:'),link('تعرفه‌های خدمات','after-sales','service-commercial:rates'),link('صدور کد فعال‌سازی','phone-activation'),link('سوابق فعال‌سازی','activation-history')],gaps:[]},
 {id:hospitalSpecialistProfileId,title:'کارشناس خدمات پس از فروش بیمارستانی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:hospitalRoleTools.map(({title,section,target})=>link(title,section,target)),gaps:[]},
 {id:hospitalManagerProfileId,title:'مدیر خدمات پس از فروش بیمارستانی',group:'خدمات پس از فروش',operational:true,workflowRoles:[],links:hospitalManagerRoleTools.map(({title,section,target})=>link(title,section,target)),gaps:[]},
 {id:'driver',title:'راننده تدارکات',group:'تدارکات',operational:true,workflowRoles:[],missionScope:true,links:[link('مأموریت‌های حمل و ثبت گزارش راننده','transport')],gaps:[]},
 {id:'logistics',title:'مسئول تدارکات و حمل',group:'نقش‌های مرتبط',operational:true,workflowRoles:['logistics'],links:[link('ثبت مأموریت و گزارش حمل','transport')],gaps:[]},
];
export type ProfileWork={materialId?:string;id:string;title:string;section:string;target:string;sourceId:string;state:string;assetPhotoUrl?:string;warehouseId?:string;due?:string;review?:boolean;context?:string;instructions?:string};
export function materialProfileWork(profileId:string,rows:any[]):ProfileWork[]{
 return rows.flatMap(r=>{const d=r.data;
 if(r.type==='receipt_observation'&&d.reviewKind==='receipt_edit'&&d.state==='open'&&['central-store','quality'].includes(profileId))return [{id:r.id+':edit-review',title:'بررسی درخواست اصلاح رسید '+d.materialName,section:'tasks',target:'receipt-note:'+r.id,sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
 if(r.type==='receipt_observation'&&d.state==='open'&&((profileId==='finance-director'&&d.roleRecipients.includes('finance'))||(['domestic','foreign'].includes(profileId)&&d.roleRecipients.includes('supply')&&(!d.route||d.route===profileId))))return [{id:r.id+':note',title:'یادداشت و مغایرت دریافت '+d.materialName,section:'tasks',target:'receipt-note:'+r.id,sourceId:r.id,state:d.state}];
  if(profileId==='quality'&&r.type==='build_project'&&d.executionVersion!==2&&d.state!=='closed'){
  return (d.units||[]).filter((unit:any)=>unit.approved&&!unit.quality&&(d.movements||[]).some((move:any)=>move.unitId===unit.id&&move.kind==='consume')).map((unit:any)=>({
   id:r.id+':quality:'+unit.id,title:'کنترل کیفیت تجهیز پروژه '+unit.title,section:'build-projects',
   target:'project-quality?'+new URLSearchParams({project:r.id,unit:unit.id}),sourceId:r.id,state:'pending'
  }));
 }
 if(r.type==='inventory_count'&&d.state!=='completed'&&((profileId==='central-store'&&d.state==='counting')||(profileId==='finance-director'&&['counting','review'].includes(d.state))||(profileId==='ceo'&&(d.kind==='annual'||d.rootCause||d.state==='review'))))return [{id:r.id+':count',title:d.state==='counting'?'شمارش موجودی'+(d.due<new Date().toISOString()?'؛ مهلت گذشته':''):d.state==='review'?'بررسی علت مغایرت شمارش':'تأیید بازگشایی سالانه',section:'routine-production',target:'inventory-counts',sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
  if(r.type==='build_project'&&d.executionVersion===2)return (d.units||[]).flatMap((unit:any)=>{const state=unit.executionState||'planning',build=rows.find(b=>b.id===unit.deviceId&&b.type==='build'),title=profileId==='technical'&&state==='awaiting_template'?'تعریف فرم کنترل کیفیت پروژه':profileId==='line-manager'&&unit.reconciliation?.state==='pending_approval'?'تأیید تطبیق نهایی مواد پروژه':profileId==='line-store'&&!unit.finalized&&build?.data.latestQc?.verdict==='pass'&&['awaiting_quality','awaiting_reconciliation','awaiting_finalization'].includes(state)?'تطبیق و نهایی‌سازی محصول پروژه':profileId==='line-manager'&&build?.data.latestQc?.verdict==='fail'?'اصلاح محصول مردود پروژه':'';return title?[{id:r.id+':'+unit.id,title,section:'build-projects',target:r.id,sourceId:r.id,state}]:[]});
  if(['central-store','line-store'].includes(profileId)&&r.type==='line_return'&&((profileId==='central-store'&&['pending','resubmitted'].includes(d.state))||(profileId==='line-store'&&d.state==='discrepancy')))return [{id:r.id+':return',title:d.state==='discrepancy'?'اصلاح مغایرت برگشت مواد':'اسکن و تأیید دریافت برگشت مواد خط',section:'routine-production',target:'worker-custody:line-return:'+r.id,sourceId:r.id,state:d.state,...(profileId==='central-store'?{warehouseId:d.warehouseId}:{})}];
  if(profileId==='line-manager'&&r.type==='worker_count_round'&&d.state==='counting')return [{id:r.id+':worker-count',title:'انبارگردانی دوره‌ای و تعیین تکلیف مانده کارگر',section:'routine-production',target:'worker-custody',sourceId:r.id,state:d.state}];
  if(profileId==='line-manager'&&r.type==='worker_nonconforming'&&d.state==='pending')return [{id:r.id+':diagnosis',title:'تخصیص عیب‌یابی قطعه نامنطبق',section:'routine-production',target:'worker-custody',sourceId:r.id,state:d.state}];
  if(profileId==='central-store'&&r.type==='handoff'&&d.state==='pending'&&d.pending?.length)return [{id:r.id+':receive',title:'اسکن دریافت محصول نهایی از خط',section:'warehouse',target:warehouseTarget('fulfillment',r.id,'handoff-receive'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
  if(profileId==='line-store'&&r.type==='request'&&['line_review','awaiting_line_receipt'].includes(d.state))return [{id:r.id+':line',title:d.state==='line_review'?'بررسی کسری مواد برنامه تولید':'اسکن و تأیید دریافت از مرکزی',section:'warehouse',target:warehouseTarget('flow',r.id,'requests'),sourceId:r.id,state:d.state}];
  if(profileId==='central-store'&&r.type==='request'&&d.state==='line_discrepancy')return [{id:r.id+':discrepancy',title:'بررسی مغایرت تعداد تحویل خط',section:'warehouse',target:warehouseTarget('flow',r.id,'requests'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
  if(profileId==='quality'&&r.type==='routine_lot'&&d.pending>0)return [{id:r.id+':quality',title:'کنترل کیفیت بچ نیمه‌آماده '+d.title,section:'routine-production',target:'lot:'+r.id,sourceId:r.id,state:'pending'}];
 if(profileId==='line-manager'&&r.type==='build'&&d.workflowVersion===3&&d.state==='planned')return [{id:r.id+':prepare',title:'ثبت بچ‌های مصرفی · '+r.id.replace(/^device:/,''),section:'warehouse',target:warehouseTarget('flow',r.id,'builds'),sourceId:r.id,state:d.state}];
 if(profileId==='line-manager'&&r.type==='build'&&d.workflowVersion===3&&d.state==='assembled'&&d.lineReceived&&d.materialsConsumed&&d.latestQc?.verdict==='pass')return [{id:r.id+':handoff',title:'ارسال به انبار محصول نهایی · '+r.id.replace(/^device:/,''),section:'warehouse',target:warehouseTarget('fulfillment','device-handoff:'+r.id,'handoff-receive'),sourceId:r.id,state:d.state}];
 if(profileId==='quality'&&r.type==='build'&&['prepared','assembled'].includes(d.state)&&d.latestQc?.verdict!=='pass')return [{id:r.id+':final-qc',title:'کنترل کیفیت سریالی محصول',section:'warehouse',target:warehouseTarget('flow',r.id,'builds'),sourceId:r.id,state:d.state}];
  if(profileId==='line-store'&&r.type==='build'&&d.workflowVersion===3&&!d.lineReceived&&d.latestQc?.verdict==='pass')return [{id:r.id+':line-receive',title:d.packagedAt?'دریافت محصول بسته‌بندی‌شده':'بسته‌بندی محصول تأییدشده',section:'routine-production',target:'worker-custody:finished:'+r.id,sourceId:r.id,state:d.state}];
  if(profileId==='central-store'&&r.type==='scrap_transfer'&&d.state==='pending')return [{id:r.id+':scrap',title:'دریافت داغی از خط تولید',section:'routine-production',target:'worker-custody:scrap:'+r.id,sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
  if(profileId==='finance-director'&&r.type==='scrap_sale_request'&&d.state==='pending')return [{id:r.id+':scrap-sale',title:'درخواست فروش ضایعات',section:'routine-production',target:'worker-custody',sourceId:r.id,state:d.state,warehouseId:d.warehouseId}];
  if(profileId==='technical'&&r.type==='receipt'&&d.state==='awaiting_qc_template')return [{id:r.id+':template',title:'تعریف فرم کنترل کیفیت محموله قرنطینه',section:'warehouse',target:warehouseTarget('flow',d.materialId,'materials'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId||''}];
  if(profileId==='line-store'&&r.type==='worker_output'&&['awaiting_receipt','awaiting_materials'].includes(d.state))return [{id:r.id+':receive',title:d.state==='awaiting_materials'?'رفع کمبود مواد خروجی تحویل‌شده':'دریافت و شمارش خروجی کارگر',section:'routine-production',target:'worker-custody:output:'+r.id,sourceId:r.id,state:d.state}];
  if(profileId==='quality'&&r.type==='receipt'&&['pending_qc','awaiting_qc_template'].includes(d.state))return [{id:r.id+':qc',title:d.state==='awaiting_qc_template'?'بررسی تشخیص کالا؛ فرم کیفیت هنوز تعریف نشده':'کنترل کیفیت محموله',section:'warehouse',target:warehouseTarget('flow',r.id,'receipts'),sourceId:r.id,state:d.state,warehouseId:d.quarantineWarehouseId||d.warehouseId||''}];
  if(profileId==='central-store'&&r.type==='receipt'&&d.state==='awaiting_relabel')return [{id:r.id+':relabel',title:'چاپ و تعویض لیبل صحیح پس از کنترل کیفیت',section:'warehouse',target:warehouseTarget('flow',r.id,'receipts'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId||'',...(typeof d.materialId==='string'?{materialId:d.materialId}:{})}];
  if(profileId==='central-store'&&r.type==='receipt'&&d.state==='awaiting_warehouse')return [{id:r.id+':shelve',title:'جانمایی محموله تأییدشده',section:'warehouse',target:warehouseTarget('flow',r.id,'shelving'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId||'',...(typeof d.materialId==='string'?{materialId:d.materialId}:{})}];
  if(profileId==='central-store'&&r.type==='request'&&d.state==='pending')return [{id:r.id+':issue',title:'تحویل مواد به تولید',section:'warehouse',target:warehouseTarget('flow',r.id,'requests'),sourceId:r.id,state:d.state,warehouseId:d.warehouseId||'',...(typeof d.materialId==='string'?{materialId:d.materialId}:{})}];
  return [];
 });
}
