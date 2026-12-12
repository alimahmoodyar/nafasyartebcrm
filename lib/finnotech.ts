import {readFin,type FinConfig} from './finnotech-config';
import {storage} from './storage';
import {isSelectablePremises,premisesId} from './treasury-obligations-contract';


const types:Record<string,string>={electricity:'Electricity',water:'Water',gas:'Gas',phone:'Tel',mobile:'Mobile'};
const origins={production:'https://api.finnotech.ir',sandbox:'https://sandboxapi.finnotech.ir'};
export function finStatus(e:FinConfig){
 const mode=e.FINNOTECH_ENV;
 return {ready:!!(Object.hasOwn(origins,mode)&&/^[\w.-]+$/.test(e.FINNOTECH_CLIENT_ID||'')&&e.FINNOTECH_CLIENT_SECRET&&
  /^\d{10,11}$/.test(e.FINNOTECH_NID||'')&&['IRR','TOMAN'].includes(e.FINNOTECH_UNIT)),sandbox:mode==='sandbox'};
}
const tokens=new Map<string,{value:string;until:number}>();
function origin(e:FinConfig){return origins[e.FINNOTECH_ENV as keyof typeof origins];}
async function request(e:FinConfig,path:string,options:RequestInit){
 const response=await fetch(origin(e)+path,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error(String(response.status));
 const body:any=await response.json();
 if(body?.status!=='DONE'||!body.result)throw Error('response');
 return body.result;
}
async function token(e:FinConfig,detail:boolean){
 const scope=detail?'billing:cc-inquiry-detail:get':'billing:cc-inquiry:get';
 const key=e.version+':'+e.FINNOTECH_ENV+':'+scope;
 const saved=tokens.get(key);
 if(saved&&saved.until>Date.now())return saved.value;
 const result=await request(e,'/dev/v2/oauth2/token',{method:'POST',headers:{'Content-Type':'application/json',
  Authorization:'Basic '+btoa(e.FINNOTECH_CLIENT_ID+':'+e.FINNOTECH_CLIENT_SECRET)},
  body:JSON.stringify({grant_type:'client_credentials',nid:e.FINNOTECH_NID,scopes:scope})});
 if(typeof result.value!=='string'||!result.value.trim()||result.scopes&&!result.scopes.includes(scope))throw Error('auth');
 if(tokens.size>8)tokens.clear();
 tokens.set(key,{value:result.value,until:Date.now()+Math.min(Number(result.lifeTime),86400000)-60000});
 return result.value;
}
export async function testFinnotech(detail=false){
 const e=await readFin();
 if(!finStatus(e).ready)return false;
 tokens.clear();
 try{await token(e,detail);return true;}catch{return false;}
}
function digits(v:unknown){
 if(typeof v==='number'&&!Number.isSafeInteger(v))throw Error('number');
 if(typeof v!=='number'&&typeof v!=='string'||!/^\d{1,32}$/.test(String(v)))throw Error('number');
 return String(v);
}
export function normalizeBill(r:any,unit='IRR'){
 const amount=Number(digits(r.Amount))*(unit==='TOMAN'?10:1);
 if(!Number.isSafeInteger(amount))throw Error('amount');
 const info=[r.Info?.CompanyName,r.Info?.Address,r.Info?.TariffType].filter(x=>typeof x==='string').join(' · ').slice(0,350);
 return amount?{amount:String(amount),statementId:digits(r.BillId),paymentId:digits(r.PayId),info}:{amount:'0',info};
}
function active(s:any,rows:any[]){
 return s?.type==='treasury_subscription'&&s.data.state==='active'&&Object.hasOwn(types,s.data.utilityKind)&&
  /^\d{1,32}$/.test(s.data.inquiryKey||'')&&rows.some(r=>r.id===premisesId(s.data.locationId||'')&&isSelectablePremises(r));
}
export async function pollHistory(rows:any[],config?:FinConfig){
 const map:Record<string,any[]>=Object.create(null);
 const target=new Map(rows.filter(r=>active(r,rows)).map(r=>[r.id,r]));
 if(!target.size)return map;
 const e=config??await readFin().catch(()=>null);
 if(!e||!finStatus(e).ready)return map;
 const list=await storage().prepare(`SELECT data FROM (
  SELECT p.data,p.created,row_number() OVER (PARTITION BY s.id ORDER BY p.created DESC) AS position
  FROM flow_entities p JOIN flow_entities s ON s.id=json_extract(p.data,'$.subscriptionId')
  WHERE p.type='finnotech_poll' AND s.type='treasury_subscription' AND s.revision=json_extract(p.data,'$.version')
  AND json_extract(p.data,'$.environment')=? AND json_extract(p.data,'$.unit')=?
 ) WHERE position<=10 ORDER BY created DESC`).bind(e.FINNOTECH_ENV||'',e.FINNOTECH_UNIT||'').all();
 for(const entry of list.results as any[]){
  const p=JSON.parse(entry.data),s=target.get(p.subscriptionId);
  if(!s||s.revision!==p.version||p.environment!==e.FINNOTECH_ENV||p.unit!==e.FINNOTECH_UNIT)continue;
  const history=map[s.id]??=[];
  history.push(p);
 }
 return map;
}
export function pendingBill(s:any,history:any[],rows:any[]){
 const p=history?.find(x=>x.amount!=null);
 if(!p||p.amount==='0'||p.environment!=='production')return;
 const bills=rows.filter(r=>r.type==='treasury_bill'&&r.data.subscriptionId===s.id);
 if(bills.some(r=>r.data.paymentId===p.paymentId&&(!r.data.statementId||r.data.statementId===p.statementId)))return;
 return {...p,review:bills.length>0};
}
export async function pollBill(s:any,rows:any[],detail=false,actor='scheduler',config?:FinConfig){
 const e=config??await readFin();
 if(!finStatus(e).ready||!active(s,rows)||detail&&!['water','electricity','gas'].includes(s.data.utilityKind))return false;
 const db=storage(),now=new Date().toISOString(),id=crypto.randomUUID();
 const data:any={subscriptionId:s.id,version:s.revision,at:now,trackId:id,detail,actor,environment:e.FINNOTECH_ENV,unit:e.FINNOTECH_UNIT};
 const insert=await db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) SELECT ?,'finnotech_poll',?,1,?,? WHERE EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='treasury_subscription' AND revision=?) AND NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='finnotech_poll' AND json_extract(data,'$.subscriptionId')=? AND created>?)")
  .bind(id,JSON.stringify(data),now,now,s.id,s.revision,s.id,new Date(Date.now()-30000).toISOString()).run();
 if(!insert.meta.changes)return false;
 try{
  const q=new URLSearchParams({trackId:id,type:types[s.data.utilityKind],parameter:s.data.inquiryKey});
  if(s.data.utilityKind==='mobile')q.set('secondParameter',s.data.operator);
  const path='/billing/v2/clients/'+encodeURIComponent(e.FINNOTECH_CLIENT_ID)+'/'+(detail?'detailBillingInquiry':'billingInquiry')+'?'+q;
  Object.assign(data,normalizeBill(await request(e,path,{headers:{Authorization:'Bearer '+await token(e,detail)}}),e.FINNOTECH_UNIT));
 }catch(err){
  const code=(err as Error).message;
  if(['401','403','auth'].includes(code))tokens.clear();
  data.error=['401','403','auth'].includes(code)?'دسترسی فینوتک را بررسی کنید.':code==='429'?'محدودیت تعداد استعلام':'استعلام ناموفق بود. شناسه و ارتباط را بررسی کنید.';
 }
 await db.prepare("UPDATE flow_entities SET data=?,revision=2,updated=? WHERE id=? AND type='finnotech_poll'").bind(JSON.stringify(data),new Date().toISOString(),id).run();
 return true;
}
export async function runBillSchedule(rows:any[]){
 if(!rows.some(r=>r.type==='treasury_subscription'&&r.data.autoDays))return;
 const e=await readFin();
 if(!finStatus(e).ready||finStatus(e).sandbox)return;
 const history=await pollHistory(rows,e);
 for(const s of rows.filter(r=>active(r,rows)&&r.data.autoDays)){
  const last=history[s.id]?.[0];
  if(last&&Date.now()-Date.parse(last.at)<(last.amount==null?21600000:s.data.autoDays*86400000))continue;
  if(await pollBill(s,rows,false,'scheduler',e))break;
 }
}
