// Retire the temporary entry and its API together after review. Decisions stay in storage.
export const hospitalImportEnabled=true;
export const hospitalImportTarget='hospital-legacy-review';
export type ImportDevice={id:number;name:string;kind:string;plate:string};
export type ImportCenter={id:number;name:string;city:string;devices:ImportDevice[]};
export type Destination={id:string;name:string;city:string};
export type ReviewCenter={source:ImportCenter;revision:number;destination:Destination;approved:boolean;devices:(ImportDevice&{approved:boolean})[]};
export type ReviewList={accountId:string;centers:ReviewCenter[];destinations:Destination[]};
export function reviewKey(value:string){
 return value.toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632))).replace(/[\s\u200cـ]/g,'');
}
