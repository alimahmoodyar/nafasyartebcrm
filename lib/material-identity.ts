import {clean} from './bom-import';
export const materialNameKey=(s:unknown)=>clean(String(s??'').normalize('NFKC')).replace(/[\s\u200b-\u200f\u2060\ufeffـ]+/gu,'').toLowerCase();
export const accountKey=(s:unknown)=>clean(String(s??'').normalize('NFKC')).replace(/[\s\u200b-\u200f\u2060\ufeff]+/gu,'').toUpperCase();
type Candidate={code:string;name:string;accountingCode?:string};
// Compare the same ordered identity projection at write time, including concurrent product edits.
const productKeysSql=`(SELECT json_group_array(json_array(id,code,name,account)) FROM (
 SELECT id,json_extract(payload,'$.code') code,json_extract(payload,'$.name') name,
 json_extract(payload,'$.accountingCode') account FROM records WHERE kind='product' ORDER BY id))`;
export async function productKeys(db:D1Database){
 const result=await db.prepare('SELECT '+productKeysSql+' AS keysJson').first<{keysJson:string}>();
 if(!result)throw new Error('خواندن فهرست محصولات ممکن نشد.');
 const rows=(JSON.parse(result.keysJson) as [string,string,string,string|null][]).map(([id,code,name,accountingCode])=>({id,code,name,accountingCode:accountingCode||''}));
 return {rows,raw:result.keysJson};
}
// Material revisions increase on update. Recheck the catalog inside the write transaction.
const aliasStateSql="EXISTS(SELECT 1 FROM inventory_operations WHERE id='material_public_codes_v1' AND kind='material_public_codes_v1')";
export function catalogVersion(rows:{revision:number}[],products:string,aliases?:boolean){
 const args=[rows.length,rows.reduce((n,r)=>n+r.revision,0),products];
 const sql="(SELECT count(*)=? AND coalesce(sum(revision),0)=? FROM flow_entities WHERE type='material') AND "+productKeysSql+'=?'+(aliases===undefined?'':' AND '+aliasStateSql+'='+(aliases?1:0));
 return {sql,args,check:(db:D1Database,id:string)=>db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,id)};
}
export async function inspectNewMaterials(db:D1Database,candidates:Candidate[],errors:string[],ignoreCode='',ignoreProductId=''){
 if(!candidates.length)return;
 const registry=await db.prepare("SELECT payload FROM inventory_operations WHERE id='material_public_codes_v1' AND kind='material_public_codes_v1'").first<{payload:string}>();
 if(registry){
  const reserved=new Set((JSON.parse(registry.payload) as [string,string][]).flat());
  if(candidates.some(c=>c.code!==ignoreCode&&reserved.has(c.code)))errors.push('کد هم‌نفس قبلاً برای شناسنامهٔ دیگری ثبت شده است.');
 }
 const existing=(await db.prepare("SELECT revision,json_extract(data,'$.code') code,json_extract(data,'$.name') name,json_extract(data,'$.accountingCode') accountingCode FROM flow_entities WHERE type='material'").all<Candidate&{revision:number}>()).results;
 const names=new Map<string,string>(),accounts=new Map<string,string>();
 const products=await productKeys(db);
 for(const row of products.rows){
  if(row.id===ignoreProductId)continue;
  names.set(materialNameKey(row.name),row.code);
  if(row.accountingCode)accounts.set(accountKey(row.accountingCode),row.code);
 }
 for(const row of existing){
  if(ignoreCode&&row.code===ignoreCode)continue;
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
 return catalogVersion(existing,products.raw,!!registry);
}
