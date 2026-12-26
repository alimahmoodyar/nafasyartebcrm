export const expoLabels={
 person:'نام و نام خانوادگی',phone:'شمارهٔ همراه',phoneCountry:'کشور',province:'استان',city:'شهر',company:'مجموعه یا محل فعالیت',
 position:'سمت',specialty:'حوزهٔ کاری',roles:'نقش در خرید',subject:'محصول یا موضوع گفت‌وگو',products:'محصولات مورد علاقه',
 note:'یادداشت غرفه',action:'قدم بعدی غرفه'
};
export const expoActions=['تماس تلفنی','ارسال کاتالوگ','هماهنگی دمو','ارسال پیش‌فاکتور','جلسه','پیگیری قیمت','تکمیل اطلاعات','سایر'];
export const expoKinds={call:'تماس تلفنی',meeting:'جلسه',visit:'بازدید',message:'پیام',email:'ایمیل'};
export const expoResults={continue:'ادامهٔ مذاکره',retry:'پاسخ نداد',later:'خرید در آینده',lost:'از دست رفته'};
export type BoothFields=Record<keyof typeof expoLabels,string>&{presented:boolean};
export type ExpoChange={at:string;by:string;actor:string;title:string;text:string};
export type ExpoRow={
 id:string;version:string;event:string;day:string;creator:string;owner:string;pending:boolean;
 fields:BoothFields;original:BoothFields;changes:ExpoChange[];other:{creator:string;event:string;day:string;original:BoothFields;fields:BoothFields}[];
 lead:string;stage:string;last:string;next:string;due:string;province:string;suggestion:string;conflict:boolean;
 matches:string[];existing:string;existingOwner:string;locked:boolean;reason:string
};
export type ExpoMemo={id:string;visitId:string;at:string;party:string;personId:string;notes:string;next:string;due:string;done:string;revision:number};
export type SalesPath={id:string;lead:string;order:string;title:string;code:string;stage:string;company:string;staff:string;people:string;aliases:string[]};
export type PathPoint={at:string;title:string;text:string};
export type ExpoDesk={
 paths:SalesPath[];
 memos:ExpoMemo[];
 today:string;manager:boolean;me:string;people:{id:string;name:string}[];rows:ExpoRow[];
 areas:Record<string,string>;areaRevision:number
};
