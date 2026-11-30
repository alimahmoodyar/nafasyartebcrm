export const dailyWorkTitle='کارکرد روزانه در هم‌نفس';
export const dailyWorkSampleMs=30_000;
export const dailyWorkIdleMs=90_000;
export const dailyWorkVisitPattern=/^visit-[a-f0-9-]{36}$/;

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
};

export type DailyWorkReport={
 day:string;
 people:DailyWorkPerson[];
 total:number;
 page:number;
 pages:number;
};
