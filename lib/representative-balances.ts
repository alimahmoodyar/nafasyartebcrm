import {AccessError} from './authorization';
import {accountingRoles} from './accounting-contract';
import {accountingAccessGuard} from './accounting-access';
import {salesAccounts} from './sales-contract';
import {storage} from './storage';
import {trainingContext} from './training-context';
import {dayAt} from './duties';
import type {Session} from './permissions';

const dossiers = `SELECT id,type,json_extract(data,'$.name') name FROM flow_entities
 WHERE json_extract(data,'$.profileTestOwner') IS NULL AND id NOT LIKE 'role-bank-buyer:%'
 AND (type='sales_agent' OR (type='as_agent' AND json_extract(data,'$.domain')='home'))`;
type BalanceRole='sales'|'service';
export type BalanceRow={role:BalanceRole;name:string;balance:string};
export async function representativeBalances(user:Session,params:URLSearchParams){
 if(trainingContext.getStore()||!accountingRoles(user).read)throw new AccessError('دسترسی گزارش مالی ندارید.',403);
 const db=storage();await accountingAccessGuard(db,user,'read');
 const id=params.get('agent');
 if(!id){
  const offset=Number(params.get('offset')||0),query=(params.get('q')||'').trim().slice(0,200);
  if(!Number.isSafeInteger(offset)||offset<0)throw new AccessError('صفحه معتبر نیست.',400);
  const rows=await db.prepare(`WITH d AS (${dossiers}) SELECT id,name,type FROM d
   WHERE instr(replace(replace(lower(name),'ي','ی'),'ك','ک'),replace(replace(lower(?),'ي','ی'),'ك','ک'))>0
   ORDER BY name,id LIMIT 31 OFFSET ?`).bind(query,offset).all<{id:string;name:string;type:string}>();
  return {choices:rows.results.slice(0,30),more:rows.results.length>30};
 }
 // Each confirmed scope has one claim. Derive the opposite key only from that claim.
 const records=await db.prepare(`WITH d AS (${dossiers}), selected AS (SELECT * FROM d WHERE id=?),
 counterpart AS (SELECT json_extract(b.data,'$.agentId') id FROM selected s JOIN flow_entities a
 ON a.type='representative_party_scope' AND json_extract(a.data,'$.agentId')=s.id
 JOIN flow_entities b ON b.type=a.type AND b.id=CASE s.type WHEN 'sales_agent' THEN substr(a.id,1,length(a.id)-5)||'service' ELSE substr(a.id,1,length(a.id)-7)||'sales' END),
 scope AS (SELECT * FROM selected UNION SELECT d.* FROM d JOIN counterpart c ON c.id=d.id)
 SELECT s.id,s.type,s.name,'scope' source,NULL data FROM scope s
 UNION ALL SELECT s.id,s.type,s.name,f.type,json_object('id',f.id,'payload',json(f.data)) FROM scope s JOIN flow_entities f ON s.type='sales_agent' AND json_extract(f.data,'$.agentId')=s.id
 AND f.type IN ('sales_invoice','sales_payment','sales_allocation','sales_reward','sales_return') AND json_extract(f.data,'$.profileTestOwner') IS NULL
 UNION ALL SELECT s.id,s.type,s.name,'service_entry',json_object('debit',l.debit,'credit',l.credit) FROM scope s JOIN service_ledger l ON s.type='as_agent' AND l.agent_id=s.id AND l.domain='home'`).bind(id).all<{id:string;type:string;name:string;source:string;data:string}>();
 const scopes=records.results.filter(r=>r.source==='scope');
 if(!scopes.length)throw new AccessError('پرونده پیدا نشد.',404);
 const rows:BalanceRow[]=scopes.map(scope=>{
  const entries=records.results.filter(r=>r.id===scope.id&&r.source!=='scope');
  if(scope.type==='sales_agent'){
   const sales=entries.map(r=>{const f=JSON.parse(r.data);return {id:f.id,type:r.source,data:f.payload}});
   return {role:'sales',name:scope.name,balance:salesAccounts(sales,scope.id,dayAt()).balance};
  }
  const balance=entries.reduce((n,r)=>{const e=JSON.parse(r.data);return n+BigInt(e.debit)-BigInt(e.credit)},BigInt(0));
  return {role:'service',name:scope.name,balance:String(balance)};
 });
 return {rows,total:String(rows.reduce((sum,r)=>sum+BigInt(r.balance),BigInt(0)))};
}
