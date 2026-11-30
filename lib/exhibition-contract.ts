export const companyContactName='نفس یار طب';
export const companyExhibitionLandline='02145715000';
export const eventIdPattern=/^event-[0-9a-f-]{36}$/i;
export const boothTokenPattern=/^[0-9a-f-]{36}$/i;
export const catalogIdPattern=/^catalog-[0-9a-f-]{36}$/i;

export type ExhibitionContact={name:string;mobile:string;landline:string;email:string;website:string};
export type ExhibitionCatalog={id:string;title:string;filename:string;size:number};
export type ExhibitionPublicSettings={enabled:boolean;contact:ExhibitionContact;catalogs:ExhibitionCatalog[]};
export const defaultExhibitionContact:ExhibitionContact={name:companyContactName,mobile:'',landline:companyExhibitionLandline,email:'',website:''};

const cardField=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/([,;])/g,'\\$1');
export function exhibitionVCard(contact:ExhibitionContact){
 const name=cardField(contact.name);
 const fields=['BEGIN:VCARD','VERSION:3.0','N:;'+name+';;;','FN:'+name,'ORG:'+cardField(companyContactName)];
 if(contact.mobile)fields.push('TEL;TYPE=CELL,VOICE:'+contact.mobile);
 if(contact.landline)fields.push('TEL;TYPE=WORK,VOICE:'+contact.landline);
 if(contact.email)fields.push('EMAIL;TYPE=INTERNET,WORK:'+cardField(contact.email));
 if(contact.website)fields.push('URL:'+cardField(contact.website));
 return [...fields,'END:VCARD',''].join('\r\n');
}

export type BoothAttendancePoint={distance:number;accuracy:number;at:string;match:'inside'|'outside'|'uncertain'};
export type BoothAttendance={id:string;revision:number;state:string;start?:BoothAttendancePoint;end?:BoothAttendancePoint;note?:string};
