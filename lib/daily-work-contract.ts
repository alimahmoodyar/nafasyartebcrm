export const dailyWorkTitle='کارکرد روزانه در هم‌نفس';
export const dailyWorkSampleMs=30_000;
export const dailyWorkIdleMs=90_000;
export const dailyWorkVisitPattern=/^visit-[a-f0-9-]{36}$/;
const dailyWorkOtherFormPattern=/^(buyer|service)-[a-zA-Z0-9:_-]{1,120}$/;
export const dailyWorkFormLabels={
 visit:'ثبت بازدید نمایشگاه',
 buyer:'پروندهٔ خریدار',
 service:'گزارش سرویس و تعمیر',
} as const;
export const dailyOperationPattern=/^op-(?:(?:event|catalog)-)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const isDailyFormKey=(key:string)=>!!dailyWorkFormKind(key)||dailyOperationPattern.test(key);
export type DailyWorkFormKind=keyof typeof dailyWorkFormLabels;

export function dailyWorkFormKind(key:string):DailyWorkFormKind|undefined{
 if(dailyWorkVisitPattern.test(key))return 'visit';
 return dailyWorkOtherFormPattern.exec(key)?.[1] as 'buyer'|'service'|undefined;
}

export function dailyWorkFormKey(kind:'buyer'|'service',id:string|undefined){
 if(!id)return undefined;
 const key=kind+'-'+id;
 return dailyWorkFormKind(key)?key:undefined;
}

export type DailyWorkFormTotals={
 seconds:number;
 completed:number;
 drafts:number;
 measuredCompleted:number;
 meanSeconds:number|null;
};

export type DailyWorkPerson={
 key:string;
 name:string;
 firstAt:string;
 lastAt:string;
 seconds:number;
 visitSeconds:number;
 completed:number;
 drafts:number;
 measuredCompleted:number;
 meanVisitSeconds:number|null;
 forms:Record<DailyWorkFormKind,DailyWorkFormTotals>;
 formRows:({source:'tracked';kind:DailyWorkFormKind;label:string;totals:DailyWorkFormTotals}
  |{source:'audit';action:string;measured:number;seconds:number;label:string;completed:number;saves:number;lastAt:string})[];
 allForms:DailyWorkFormTotals;
 activities:{action:string;label:string;count:number;forms:number;lastAt:string}[];
};

export type DailyWorkReport={
 day:string;
 people:DailyWorkPerson[];
 total:number;
 page:number;
 pages:number;
};
