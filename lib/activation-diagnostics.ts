const stages = {
 request:'دریافت و بررسی درخواست',
 authorization:'بررسی دسترسی',
 settings:'خواندن تنظیمات فعال‌سازی',
 limit:'بررسی تعداد درخواست‌ها',
 history:'خواندن سابقهٔ درخواست',
 lookup:'خواندن شناسنامه و سوابق دستگاه',
 identity:'بررسی تکراری بودن موبایل و کد ملی',
 product:'بررسی محصول و گارانتی',
 save:'ثبت اطلاعات در پایگاه داده',
 delivery:'بررسی وضعیت تحویل پیامک',
 sms:'ارسال و ثبت وضعیت پیامک',
 report:'خواندن گزارش فعال‌سازی',
} as const;

export type ActivationDiagnostics = {
 channel:'staff'|'site';
 stage:keyof typeof stages;
 saved:boolean;
 readOnly?:boolean;
};

function classify(error:unknown){
 const message = (error instanceof Error
  ? [error.message, error.cause instanceof Error ? error.cause.message : ''].join(' ')
  : String(error)).slice(0,4000);
 if(/inventory_operation_guard/i.test(message))
  return {code:'STALE',reason:'اطلاعات یا مجوز لازم بین بررسی و ثبت تغییر کرده است',status:409};
 if(/unique constraint|SQLITE_CONSTRAINT_UNIQUE|duplicate key/i.test(message))
  return {code:'CONFLICT',reason:'ثبت با یک رکورد موجود تداخل دارد',status:409};
 if(/no such (table|column|function)|has no column named|SQLITE_SCHEMA/i.test(message))
  return {code:'SCHEMA',reason:'ساختار پایگاه داده با این نسخهٔ سامانه همخوانی ندارد',status:503};
 if(error instanceof SyntaxError||/malformed json|invalid json (text|input)|SQLITE_CORRUPT/i.test(message))
  return {code:'DATA',reason:'خواندن ساختار یکی از سوابق پایگاه داده ممکن نبود',status:503};
 if(/too many sql variables|too many bound parameters|SQLITE_TOOBIG/i.test(message))
  return {code:'DATABASE_LIMIT',reason:'حجم عملیات از ظرفیت یک درخواست پایگاه داده بیشتر بود',status:503};
 if(/check constraint|foreign key constraint|not null constraint|SQLITE_CONSTRAINT/i.test(message))
  return {code:'CONSTRAINT',reason:'پایگاه داده ثبت را به دلیل یکی از قواعد یکپارچگی رد کرد',status:409};
 if(/SQLITE_BUSY|SQLITE_LOCKED|database is locked|database unavailable|timed? out|timeout|service unavailable/i.test(message))
  return {code:'UNAVAILABLE',reason:'پایگاه داده یا سرویس وابسته به‌موقع پاسخ نداد',status:503};
 if(/D1_(ERROR|EXEC_ERROR)|SQLITE_|database error/i.test(message))
  return {code:'DATABASE',reason:'پایگاه داده در اجرای عملیات خطا داد',status:503};
 return {code:'UNEXPECTED',reason:'سامانه در این مرحله با خطای غیرمنتظره روبه‌رو شد',status:503};
}

export function activationDiagnosticResponse(error:unknown,context:ActivationDiagnostics){
 const {code,reason,status}=classify(error);
 const reference='ACT-'+crypto.randomUUID().toUpperCase();
 const at=new Date();
 const localTime=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'short',timeStyle:'medium',timeZone:'Asia/Tehran'}).format(at);
 const {stage,channel,saved}=context;
 const reporting=stage==='report';
 const recordStatus=context.readOnly?'':saved
  ?'وضعیت ثبت — درخواست ثبت شده است.'
  :'وضعیت ثبت — نتیجه نهایی ثبت تأیید نشد.';
 const detail=[
  'مسیر — '+(channel==='staff'?'فرم داخلی هم‌نفس':'فرم سایت'),
  'مرحله — '+stages[stage],
  'نوع خطا — '+reason+' ['+code+']',
  recordStatus,
  'زمان تهران — '+localTime,
  'شماره پیگیری — '+reference,
 ].filter(Boolean).join('\n');
 const next=context.readOnly?(reporting?'دریافت گزارش کامل نشد.':'خواندن اطلاعات دستگاه کامل نشد.'):saved?'درخواست ثبت شده است. پیگیری نتیجه را با همین اطلاعات ادامه دهید.'
  :code==='STALE'||code==='CONFLICT'?'ثبت کامل نشد. شناسنامهٔ دستگاه را دوباره بررسی کنید.'
  :'نتیجهٔ ثبت مشخص نشد. با همین اطلاعات دوباره تلاش کنید.';
 // Keep customer fields, raw database diagnostics and request payloads out of both outputs.
 console.error('activation-failure',{reference,at:at.toISOString(),channel,stage,code,saved});
 return Response.json({error:next,diagnostic:detail,errorCode:code,reference,recheck:code==='STALE'||code==='CONFLICT'},
  {status,headers:{'Cache-Control':'no-store'}});
}
