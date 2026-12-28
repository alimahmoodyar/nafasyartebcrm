export const loanActions={
 submit:'ارسال برای مدیر فروش',correct:'اصلاح و ارسال دوباره',approve:'تأیید مدیر فروش',reject:'رد درخواست',revise:'برگشت برای اصلاح',
 issue:'ثبت تحویل انبار',ack:'تأیید دریافت',collect:'درخواست جمع‌آوری',receive:'ثبت دریافت در انبار',release:'برگشت به فروش'
};
export type LoanAction=keyof typeof loanActions;
export const loanStates={
 pending:'در انتظار مدیر فروش',revision:'نیاز به اصلاح',rejected:'رد شده',approved:'در انتظار خروج انبار',
 sent:'در انتظار تأیید نماینده',held:'دریافت تأیید شد',collecting:'در انتظار دریافت انبار',returned:'برگشت کامل'
};
export type LoanState=keyof typeof loanStates;
export const loanModes={historical:'قبلاً تحویل شده',new:'تحویل جدید از انبار'};
export type LoanEntry={
 id:string;revision:number;state:LoanState;agentId:string;buyer:string;name:string;kind:string;serial:string;quantity:number;
 source:keyof typeof loanModes;day:string;reference:string;warehouseId:string;warehouse:string;
 note?:string;condition?:string;receipt?:string;issuedDay?:string;ackDay?:string;returnedDay?:string;returnReference?:string;
 submittedBy?:string;decidedBy?:string;actions:LoanAction[]
};
export type LoanQueue={rows:LoanEntry[];more:boolean;canSubmit:boolean;warehouses:{id:string;name:string}[]};
