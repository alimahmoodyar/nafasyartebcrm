import {AccessError} from './authorization';
import {nextMaterialCode} from './material-accounting-code';
import {catalogVersion,productKeys} from './material-identity';
import {trainingContext} from './training-context';
import type {Session} from './permissions';

// The immutable operation is the alias registry. Material IDs, .code, partCode,
// revisions, signed snapshots and printed lot numbers remain stable storage keys.
const operation='material_public_codes_v1';
const approved='169d0b7801e5496bd590c84627eac0a49fc2f529159aeae5db63856c26a4fe5a';
type Pair=[string,string];
type Master={id:string;code:string;accountingCode:string|null;name:string;revision:number};
const reject=(message:string,status=409):never=>{throw new AccessError(message,status)};
async function digest(value:unknown){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function materialCodes(db:D1Database){
 const row=await db.prepare('SELECT payload FROM inventory_operations WHERE id=? AND kind=?').bind(operation,operation).first<{payload:string}>();
 const pairs:Pair[]=row?JSON.parse(row.payload):[];
 if(row&&await digest(pairs)!==approved)reject('فهرست کدهای هم‌نفس قابل تأیید نیست.');
 const byOld=new Map(pairs),byNew=new Map(pairs.map(([a,b])=>[b,a]));
 return {
  active:!!row,
  display:(key:string)=>byOld.get(key)??key,
  resolve:(code:string)=>byNew.get(code)??code,
  reserved:(code:string)=>byNew.has(code),
  project:<T extends {code:string}>(item:T)=>byOld.has(item.code)?{...item,code:byOld.get(item.code)!,legacyCode:item.code}:item,
 };
}
export async function registerMaterialCodes(user:Session,db:D1Database,input:any){
 if(!user.isAdmin||user.profileReview||user.rolePreview||trainingContext.getStore())reject('این عملیات فقط در حساب واقعی مدیر سامانه در دسترس است.',403);
 if(!['preview','commit'].includes(input.mode))reject('درخواست نامعتبر است.',400);
 if(input.mode==='commit'&&(input.confirmed!==true||typeof input.snapshot!=='string'))reject('پیش‌نمایش و تأیید لازم است.',400);
 if((await materialCodes(db)).active)return {saved:true,repeated:true,count:81};
 const masters=(await db.prepare("SELECT id,revision,json_extract(data,'$.code') code,json_extract(data,'$.accountingCode') accountingCode,json_extract(data,'$.name') name FROM flow_entities WHERE type='material' ORDER BY id LIMIT 20001").all<Master>()).results;
 const targets=masters.filter(m=>m.code&&m.code===m.accountingCode);
 if(masters.length>20000||targets.length!==81||targets.some(m=>!/^\d{8}$/.test(m.code)||m.id!=='material:'+m.code))reject('فهرست با ۸۱ شناسنامهٔ بررسی‌شده مطابقت ندارد. هیچ کدی ثبت نشد.');
 const products=await productKeys(db);
 const occupied=new Set([...masters,...products.rows].flatMap(m=>[m.code,m.accountingCode]).filter(Boolean));
 const pairs:Pair[]=[];
 for(const {code} of targets){
  const next=await nextMaterialCode(code,x=>occupied.has(x));
  pairs.push([code,next]);occupied.add(next);
 }
 if(await digest(pairs)!==approved)reject('کدها با فهرست تأییدشده متفاوت‌اند یا تداخل دارند. هیچ کدی ثبت نشد.');
 const snapshot=await digest([pairs,targets]);
 if(input.mode==='preview')return {snapshot,count:pairs.length,items:pairs.map(([oldCode,code],i)=>({oldCode,code,name:targets[i].name,accountingCode:targets[i].accountingCode}))};
 if(input.snapshot!==snapshot)reject('اطلاعات کالا تغییر کرده است. پیش‌نمایش را دوباره بگیرید.');
 const now=new Date().toISOString(),payload=JSON.stringify(pairs);
 await db.batch([
  db.prepare('INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)').bind(operation,operation,payload,user.userId,now),
  catalogVersion(masters,products.raw).check(db,operation),
  db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN (
   SELECT COUNT(*) FROM json_each(?) p JOIN flow_entities f ON f.id='material:'||json_extract(p.value,'$[0]')
   WHERE f.type='material' AND json_extract(f.data,'$.code')=json_extract(p.value,'$[0]')
    AND json_extract(f.data,'$.accountingCode')=json_extract(p.value,'$[0]')
  )=81 AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='material' AND json_extract(data,'$.code') IN
   (SELECT json_extract(value,'$[1]') FROM json_each(?))) THEN guard ELSE 0 END WHERE id=?`).bind(payload,payload,operation),
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),user.userId,operation,operation,payload,now)
 ]);
 return {saved:true,count:pairs.length};
}
