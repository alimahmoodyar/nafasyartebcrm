export function exhibitionMobile(value:string){
 const digits=value.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776))
  .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\s()-]/g,'');
 const iran=digits.match(/^(?:\+98|0098|0)?(9\d{9})$/);
 if(iran)return '0'+iran[1];
 const afghanistan=digits.match(/^(?:\+93|0093|0)(7\d{8})$/);
 if(afghanistan)return '+93'+afghanistan[1];
 const international=digits.replace(/^00/,'+');
 if(international.startsWith('+98')||international.startsWith('+93'))return '';
 return /^\+[1-9]\d{7,14}$/.test(international)?international:'';
}

export const companyContactName='نفس یار طب';
export const companyExhibitionLandline='02145715000';
export const companyExhibitionWebsite='https://www.nafasyar.com/';
export const MAX_CATALOG_MIB=50;
export const MAX_CATALOG_BYTES=MAX_CATALOG_MIB*1024*1024;
export const catalogSizeLabel=MAX_CATALOG_MIB.toLocaleString('fa-IR')+' مگابایت';
export function catalogFileProblem(name:string,size:number){
 if(!/\.pdf$/i.test(name)||name.length>180||/[\x00-\x1f\x7f/\\]/.test(name))return 'یک فایل با پسوند PDF و نام معتبر حداکثر ۱۸۰ نویسه‌ای انتخاب کنید.';
 if(!Number.isSafeInteger(size)||size<=0)return 'فایل PDF خالی یا نامعتبر است.';
 if(size>MAX_CATALOG_BYTES)return 'حداکثر حجم هر کاتالوگ '+catalogSizeLabel+' است.';
 return '';
}
export const eventIdPattern=/^event-[0-9a-f-]{36}$/i;
export const boothTokenPattern=/^[0-9a-f-]{36}$/i;
export const catalogIdPattern=/^catalog-[0-9a-f-]{36}$/i;

export function exhibitionCardPath(event:string,token:string){
 return eventIdPattern.test(event)&&boothTokenPattern.test(token)?'/exhibition/'+event+'/'+token:'';
}

export function isExhibitionCardPath(path:string){
 const [,section,event,token,...rest]=path.split('/');
 return section==='exhibition'&&rest.length===0&&!!exhibitionCardPath(event||'',token||'');
}

export type ExhibitionContact={name:string;mobile:string;landline:string;email:string;website:string};
export type ExhibitionCatalog={id:string;title:string;filename:string;size:number};
export function catalogPdfProblem(bytes:Uint8Array){
 if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')return 'فایل انتخاب‌شده PDF معتبر نیست.';
 const marker=new TextEncoder().encode('%%EOF');
 // Inspect bytes without decoding embedded images into a second, large string.
 for(let end=bytes.lastIndexOf(marker[4]);end>=4;end=bytes.lastIndexOf(marker[4],end-1)){
  const start=end+1-marker.length;
  if((bytes[start-1]===10||bytes[start-1]===13)&&marker.every((byte,i)=>bytes[start+i]===byte))return '';
 }
 return 'انتهای فایل PDF پیدا نشد. نسخهٔ کامل کاتالوگ را از فایل اصلی بگیرید و دوباره انتخاب کنید.';
}
export type ExhibitionPublicSettings={enabled:boolean;contact:ExhibitionContact;catalogs:ExhibitionCatalog[]};
export const defaultExhibitionContact:ExhibitionContact={name:companyContactName,mobile:'',landline:companyExhibitionLandline,email:'',website:companyExhibitionWebsite};

const cardField=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/([,;])/g,'\\$1');
export function exhibitionVCard(contact:ExhibitionContact){
 const name=cardField(contact.name);
 const fields=['BEGIN:VCARD','VERSION:3.0','N:;'+name+';;;','FN:'+name,'ORG:'+cardField(companyContactName)];
 if(contact.mobile)fields.push('TEL;TYPE=CELL,VOICE:'+contact.mobile);
 if(contact.landline)fields.push('TEL;TYPE=WORK,VOICE:'+contact.landline);
 if(contact.email)fields.push('EMAIL;TYPE=INTERNET,WORK:'+cardField(contact.email));
 fields.push('URL:'+cardField(contact.website||companyExhibitionWebsite));
 return [...fields,'END:VCARD',''].join('\r\n');
}

export type BoothAttendancePoint={at:string;distance:number;accuracy:number;match:'inside'|'outside'|'uncertain'}|{at:string;match:'qr'|'station'};
export type BoothAttendance={id:string;revision:number;state:string;start?:BoothAttendancePoint;end?:BoothAttendancePoint;note?:string;needsLocation?:boolean};
export type PlannedBoothAttendance={state:'field_planned';eventId:string;eventRevision:number;needsLocation:boolean};
