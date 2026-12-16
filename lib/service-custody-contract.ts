export const pledge={
 version:'sample-1', sample:true,
 text:'تأیید می‌کنم مال فوق با مشخصات و وضعیت درج‌شده نزد این نمایندگی است. متعهد می‌شوم از آن نگهداری کنم، بدون مجوز شرکت به دیگری واگذار نکنم، آسیب یا مفقودی را اطلاع دهم و در صورت درخواست شرکت آن را بازگردانم.'
};
export const labels={representative:'تکمیل و تأیید نماینده',coordinator:'بررسی مسئول نمایندگی‌ها',correction:'بررسی مغایرت',custodian:'تأیید نهایی اموال‌دار',done:'رسید تحویل'};
export type Seat='representative'|'coordinator'|'custodian';
export const ownerOf=(state:string)=>state==='correction'?'coordinator':state;
export const conditions={good:'سالم',repair:'نیازمند تعمیر',damaged:'آسیب‌دیده'};
export type Declaration={
 agency:string; agencyName:string; origin:Seat; state:keyof typeof labels;
 name:string; device:boolean; opening:boolean; day:string; location:string;
 condition:keyof typeof conditions; serial:string; hours:number|null; reason:string;
 photoId?:string; signed?:typeof pledge & {at:string;by:string}; code?:string; approvedAt?:string; assetId?:string;
};
export type CaseRow={id:string;revision:number;data:Declaration};
