import {clean} from './bom-import';
export const materialNameKey=(s:unknown)=>clean(String(s??'').normalize('NFKC')).replace(/[\s\u200b-\u200f\u2060\ufeffـ]+/gu,'').toLowerCase();
export const accountKey=(s:unknown)=>clean(String(s??'').normalize('NFKC')).replace(/[\s\u200b-\u200f\u2060\ufeff]+/gu,'').toUpperCase();
type Candidate={code:string;name:string;accountingCode?:string};
// Material revisions increase on update. Recheck the catalog inside the write transaction.
export function catalogVersion(rows:{revision:number}[]){
 const args=[rows.length,rows.reduce((n,r)=>n+r.revision,0)];
 const sql="(SELECT count(*)=? AND coalesce(sum(revision),0)=? FROM flow_entities WHERE type='material')";
 return {sql,args,check:(db:D1Database,id:string)=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id)};
}
export async function inspectNewMaterials(db:D1Database,candidates:Candidate[],errors:string[],ignoreCode=''){
 if(!candidates.length)return;
 const existing=(await db.prepare("SELECT revision,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.accountingCode') accountingCode FROM flow_entities WHERE type='material'").all<Candidate&{revision:number}>()).results;
 const names=new Map<string,string>(),accounts=new Map<string,string>();
 for(const row of existing){
  if(row.code===ignoreCode)continue;
  names.set(materialNameKey(row.name),row.code);
  if(row.accountingCode)accounts.set(accountKey(row.accountingCode),row.code);
 }
 for(const row of candidates){
  const name=materialNameKey(row.name),account=accountKey(row.accountingCode);
  if(!name)errors.push('نام معتبر کالا را وارد کنید.');
  else if(names.has(name))errors.push('نام «'+row.name+'» تکراری است. شناسنامهٔ کد '+names.get(name)+' را بررسی کنید. برای مدل متفاوت، مشخصهٔ متمایز را در نام وارد کنید.');
  else names.set(name,row.code);
  if(account&&accounts.has(account))errors.push('این کد حسابداری قبلاً به کالای دیگری وصل شده است. کد هم‌نفس '+accounts.get(account));
  if(account)accounts.set(account,row.code);
 }
 return catalogVersion(existing);
}
