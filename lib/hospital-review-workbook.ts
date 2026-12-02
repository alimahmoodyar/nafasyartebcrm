import {read,utils} from 'xlsx';
import type {ImportCenter} from './hospital-import-review';

export function centersFromWorkbook(bytes:ArrayBuffer):ImportCenter[]{
 const book=read(bytes,{type:'array',sheets:['مراکز و تجهیزات']});
 const sheet=book.Sheets['مراکز و تجهیزات'];
 if(!sheet)throw Error('برگهٔ مراکز و تجهیزات پیدا نشد.');
 const rows=utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
 const groups=new Map<number,ImportCenter>();
 for(const row of rows){
  const field=(key:string)=>String(row[key]??'').trim();
  const id=Number(row['شناسه مرکز']);
  if(!Number.isSafeInteger(id)||id<1)throw Error('شناسهٔ مرکز معتبر نیست.');
  let group=groups.get(id);
  if(!group){
   group={id,name:field('نام مرکز درمانی'),city:field('شهر'),devices:[]};
   groups.set(id,group);
  }
  if(field('شناسه دستگاه'))group.devices.push({id:Number(row['شناسه دستگاه']),name:field('نام دستگاه'),kind:field('نوع تجهیز'),plate:field('سریال')});
 }
 return Array.from(groups.values());
}
