// Work arrangement only; hourly payment is determined by payroll rules.
export const personnelEmploymentTypes:Record<string,string>={'تمام‌وقت':'تمام‌وقت','پاره‌وقت':'پاره‌وقت','کارآموز':'کارآموز'};
export function personnelEmploymentOptions(current=''):Record<string,string>{return current&&!Object.hasOwn(personnelEmploymentTypes,current)?{[current]:current+' (ثبت قبلی)',...personnelEmploymentTypes}:personnelEmploymentTypes;}
export const personnelFileCategories:Record<string,string>={medical_commission:'گواهی کمیسیون پزشکی فرزند',payment_evidence:'مدرک اجرای پرداخت حقوق',insurance_record:'گزارش سوابق بیمه',study_certificate:'گواهی اشتغال به تحصیل فرزند',spouse_page:'تصویر صفحه همسر شناسنامه',children_page:'تصویر صفحه فرزندان شناسنامه',national_card:'تصویر کارت ملی',birth_certificate:'تصویر شناسنامه',identity:'سایر مدارک هویتی',employment:'مدارک همکاری',specialty:'مدارک تخصصی شغل',dependent:'مدارک افراد تحت تکفل',education:'مدارک تحصیلی و مهارت',signed_contract:'قرارداد امضاشده',payroll_correction:'مستند اصلاح فیش',other:'سایر مدارک'};
import {localDay,solarParts} from './persian-date';
export const personnelRoles:Record<string,string>={hr:'اداری و منابع انسانی',payroll:'تهیه حقوق‌ودستمزد',approver:'تأیید حقوق و احکام',finance:'تأیید پرداخت پرسنلی',treasury:'ثبت پرداخت پرسنلی',executive_viewer:'گزارش‌خوان مرخصی مدیرعامل',reporter:'گزارش‌خوان اداری مرخصی'};
export function workScheduleInUse(rows:readonly {type:string;data:{shiftId?:string;kind?:string;state?:string}}[],shiftId:string,action:'edit'|'delete'='edit'){
 return rows.some(({type,data})=>data.shiftId===shiftId&&(type==='hr_assignment'||
  type==='hr_request'&&data.kind==='shift'&&!['rejected','cancelled'].includes(data.state||'')||
  action==='delete'&&type==='hr_holiday_calendar'&&data.state==='published'));
}
export const personnelKinds:Record<string,string>={field_work:'کار خارج شرکت',family:'تغییر وضعیت خانوادگی',leave:'مرخصی',mission:'مأموریت',correction:'اصلاح تردد',overtime:'اضافه‌کاری',shift:'تغییر شیفت',cancel:'لغو درخواست تأییدشده',profile:'اصلاح اطلاعات شخصی / حساب',certificate:'گواهی اشتغال',advance:'مساعده',loan:'وام',objection:'اعتراض به کارکرد / فیش'};
export const personnelStates:Record<string,string>={field_planned:'آمادهٔ ثبت شروع کار',field_running:'کار خارج شرکت در جریان',setup:'نیازمند تکمیل پرونده',draft:'پیش‌نویس',manager:'بررسی مدیر مستقیم',substitute:'تأیید همکار جایگزین',hr:'بررسی اداری',review:'بررسی حقوق‌ودستمزد',approved:'تأییدشده',published:'منتشرشده',finance:'بررسی مالی',payable:'آماده پرداخت',partial:'پرداخت جزئی',paid:'پرداخت کامل',closed:'دوره بسته',rejected:'ردشده',cancelled:'لغوشده'};
export const personnelModes=['payroll_recalculate','payroll_edit','payroll_policy','salary_amend','payroll_prepare','payroll_work_accept','payroll_calculate','payroll_finalize','file_approve','file_reject','family_start','family_submit','family_approve','family_reject','personnel_create','personnel_complete','contract_save','contract_finalize','contract_edit','contract_close','profile_setup','employee','personnel_manager','field_plan','field_start','field_end','field_cancel','shift','shift_delete','holiday_calendar','assignment','policy','request','approve','reject','withdraw','delegate','punch','punch_edit','ruling','document','submit','publish','acknowledge','period','close_work','reopen_work','calculate','approve_payroll','approve_payment','pay','close_period','cancel_calculation'] as const;
export const personnelHelp='پرتال پرسنلی: پرونده و اسناد فقط برای خود فرد و نقش تخصصی مجاز است؛ مدیر مستقیم حقوق و حساب بانکی را نمی‌بیند. درخواست‌های مرخصی، مأموریت، اصلاح تردد، اضافه‌کاری و شیفت از مدیر به اداری می‌روند. خودتأییدی ممنوع است. تقویم مرخصی شمسی است؛ سهم مصوب شرکت ماهی ۲٫۵ روز کاری از ابتدای ماه است. مرخصی ساعتی نسبت به شیفت همان روز محاسبه می‌شود؛ مصرف تأییدشده تا امروز از رزرو درخواست‌های معطل و آینده جداست. اعتبار دستی قدیمی بدون تاریخ مبنا دوباره با سهم ماهانه جمع نمی‌شود؛ اداری تاریخ محاسبهٔ آن را مشخص می‌کند. حکم و قواعد محاسبه باید مستقل تأیید شوند. مبالغ ریال صحیح، نرخ‌ها قابل تنظیم و فاقد پیش‌فرض قانونی هستند. مسئول اداری می‌تواند ساعت تردد ثبت‌شده را با ذکر دلیل اصلاح کند. ساعت اولیه و سوابق اصلاح محفوظ‌اند. انتشار فیش مستقل از پرداخت است. ثبت تردد دستی با ذکر علت در اختیار مسئول اداری است. ماه بسته تغییر نمی‌کند؛ اصلاح باید در دوره بعد ثبت شود.';

export function advanceMonth(day:string){const p=solarParts(day);return String(p.year)+'-'+String(p.month).padStart(2,'0');}
// Reporting buckets are not a ceiling policy. The owner has not supplied the salary basis or formula yet.
export function advanceSummary(rows:any[],memberId:string,day:string){
 const whole=(value:unknown)=>{if(typeof value!=='string'||!/^\d{1,18}$/.test(value))throw Error('مبلغ یا مبلغ پرداخت مساعده نامعتبر است؛ جمع مالی تا اصلاح داده قابل محاسبه نیست.');return BigInt(value);};
 const month=advanceMonth(day);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('تاریخ گزارش مساعده نامعتبر است.');
 const requestMonth=(r:any)=>{const createdDay=typeof r.created==='string'?localDay(r.created):'';if(!createdDay)throw Error('تاریخ ثبت مساعده نامعتبر است؛ گزارش تا اصلاح داده قابل محاسبه نیست.');const value=r.data.requestMonth===undefined||r.data.requestMonth===''?advanceMonth(createdDay):r.data.requestMonth;if(typeof value!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))throw Error('ماه ثبت مساعده نامعتبر است؛ گزارش تا اصلاح داده قابل محاسبه نیست.');return value;};
 const requests=rows.filter(r=>r.type==='hr_request'&&r.data.kind==='advance'&&r.data.memberId===memberId&&requestMonth(r)===month),active=requests.filter(r=>!['rejected','cancelled'].includes(r.data.state));
 for(const r of active){whole(r.data.amount);if(r.data.payments!==undefined&&!Array.isArray(r.data.payments))throw Error('فهرست پرداخت‌های مساعده نامعتبر است؛ جمع مالی تا اصلاح داده قابل محاسبه نیست.');for(const p of r.data.payments||[])whole(p?.amount);}
 const sum=(rs:any[])=>String(rs.reduce((n,r)=>n+whole(r.data.amount),BigInt(0)));
 return {memberId,month,limitStatus:'unconfigured',limit:null,remainingLimit:null,pending:sum(active.filter(r=>['hr','finance'].includes(r.data.state))),approved:sum(active.filter(r=>['payable','partial','paid'].includes(r.data.state))),paid:String(active.reduce((total,r)=>total+(r.data.payments||[]).reduce((n:bigint,p:any)=>n+whole(p.amount),BigInt(0)),BigInt(0))),requestCount:requests.length};
}
export function weeklyScheduleMinutes(days:readonly {working:boolean;startTime:string;endTime:string;breakMinutes:number|string;paidBreak:boolean}[]){
 let total=0;
 const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
 const minute=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
 for(const day of days){
  if(!day.working)continue;
  if(!clock.test(day.startTime)||!clock.test(day.endTime)||day.breakMinutes==='')return null;
  const duration=(minute(day.endTime)-minute(day.startTime)+1440)%1440;
  const rest=Number(day.breakMinutes);
  if(!duration||!Number.isInteger(rest)||rest<0||rest>=duration||rest>480)return null;
  total+=duration-(day.paidBreak?0:rest);
 }
 return total;
}
