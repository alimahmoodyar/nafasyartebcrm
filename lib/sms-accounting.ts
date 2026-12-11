import {AccessError} from './authorization';
import {moneyMicro,moneyText} from './costing';
import {economicStatements} from './economic-events';
import {isIsoDay,localDay,solarMonthDays,solarParts,solarToIso} from './persian-date';
import {panelConfig} from './sms-panel';
import {rate} from './sms-rate';
import {storage} from './storage';
import {trainingContext} from './training-context';
import {treasuryRoles,treasuryRows} from './treasury';
import type {Session} from './permissions';

const purchaseType='sms_accounting_purchase',periodType='sms_accounting_period',panel='SMS.ir';
const fail=(message:string,status=400):never=>{throw new AccessError(message,status);};
const conditions="type IN ('sms_accounting_purchase','sms_accounting_period')";
type Purchase={id:string;data:{day:string;units:string;unitRial:string;reference:string;amount:string}};
type Allocation={purchaseId:string;units:string;amount:string};
type Period={id:string;data:{start:string;end:string;units:string;amount:string;count:number;allocations:Allocation[]}};
type Usage={id:number;day:string;units:string};

function month(day:string){
 const {year,month}=solarParts(day);
 return {start:solarToIso(year,month,1),end:solarToIso(year,month,solarMonthDays(year,month)),
  label:year+'/'+String(month).padStart(2,'0')};
}
function dayAfter(day:string){return new Date(Date.parse(day+'T12:00:00Z')+86400000).toISOString().slice(0,10);}
async function snapshot(db:D1Database){
 const {results}=await db.prepare("SELECT id,type,data FROM flow_entities WHERE "+conditions+" ORDER BY id LIMIT 2001").all<{id:string;type:string;data:string}>();
 if(results.length>2000)fail('حجم اعتبار و دوره‌های ثبت‌شده بیش از محدودهٔ رسیدگی است.',409);
 const rows=results.map(row=>({...row,data:JSON.parse(row.data)}));
 const purchases=(rows.filter(row=>row.type===purchaseType) as Purchase[]).sort((a,b)=>a.data.day.localeCompare(b.data.day)||a.id.localeCompare(b.id));
 const periods=(rows.filter(row=>row.type===periodType) as Period[]).sort((a,b)=>a.data.start.localeCompare(b.data.start));
 return {purchases,periods,count:rows.length};
}
async function ensureRole(user:Session){
 if(user.rolePreview||user.profileReview||trainingContext.getStore())fail('این عملیات فقط در خزانهٔ واقعی در دسترس است.',403);
 const roles=await treasuryRoles(user,await treasuryRows());
 if(!roles.treasury&&!roles.manager)fail('دسترسی ثبت اعتبار پیامک در خزانه لازم است.',403);
 return roles;
}
function checkedAmount(value:unknown){
 try{const parsed=moneyMicro(value);if(parsed>BigInt(0))return parsed;}catch{}
 return fail('تعداد اعتبار و فی باید عدد مثبت با حداکثر شش رقم اعشار باشد.');
}
function chargeCost(units:bigint,price:bigint){return (units*price+BigInt(500000))/BigInt(1000000);}
export function allocateSmsUsage(purchases:Purchase[],periods:Period[],usage:Usage[]){
 const byLot=new Map<string,bigint>(),costByLot=new Map<string,bigint>(),prior=new Map<string,bigint>();
 for(const period of periods)for(const entry of period.data.allocations)
  prior.set(entry.purchaseId,(prior.get(entry.purchaseId)||BigInt(0))+moneyMicro(entry.units));
 for(const item of usage){
  let remaining=moneyMicro(item.units);
  for(const purchase of purchases){
   if(!remaining||purchase.data.day>item.day)break;
   const earlier=prior.get(purchase.id)||BigInt(0),used=byLot.get(purchase.id)||BigInt(0);
   const capacity=moneyMicro(purchase.data.units)-earlier-used;
   if(capacity<=BigInt(0))continue;
   const units=capacity<remaining?capacity:remaining,price=moneyMicro(purchase.data.unitRial);
   costByLot.set(purchase.id,chargeCost(earlier+used+units,price)-chargeCost(earlier,price));
   byLot.set(purchase.id,used+units);
   remaining-=units;
  }
  if(remaining>BigInt(0))fail('مصرف پنل از اعتبار ثبت‌شده بیشتر است. خریدها و مانده ابتدای دوره را تطبیق دهید.',409);
 }
 return [...byLot].map(([purchaseId,units])=>({purchaseId,units:moneyText(units),amount:moneyText(costByLot.get(purchaseId)!)}));
}
export async function smsArchiveUsage(apiKey:string,start:string,end:string,request=fetch):Promise<Usage[]>{
 if(!apiKey)fail('کلید پنل پیامک تنظیم نشده است.',503);
 const time=(day:string)=>Date.parse(day+'T00:00:00+03:30')/1000;
 const from=time(start),to=time(dayAfter(end));
 const seen=new Map<number,Usage>();
 for(let page=1;page<=40;page++){
  const query=new URLSearchParams({pageNumber:String(page),pageSize:'100',fromDate:String(from),toDate:String(to-1)});
  const response=await request('https://api.sms.ir/v1/send/archive?'+query,{headers:{'X-API-KEY':apiKey,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  const body=await response.json() as {status:number;data:unknown};
  const rows=body.data;
  if(!response.ok||body.status!==1||!Array.isArray(rows)||rows.length>100)return fail('گزارش معتبر مصرف از پنل پیامک دریافت نشد.',502);
  for(const row of rows){
   if(!row||!Number.isSafeInteger(row.messageId)||row.messageId<=0||!Number.isSafeInteger(row.sendDateTime)||
    row.sendDateTime<from||row.sendDateTime>=to||typeof row.cost!=='number'||!Number.isFinite(row.cost)||row.cost<0)
    fail('یک ردیف گزارش پنل برای تطبیق مصرف معتبر نیست.',502);
   const units=String(row.cost);try{moneyMicro(units);}catch{fail('دقت عدد مصرف پنل معتبر نیست.',502);}
   const result={id:row.messageId,day:localDay(new Date(row.sendDateTime*1000)),units};
   const existing=seen.get(result.id);
   if(existing&&(existing.day!==result.day||existing.units!==result.units))fail('گزارش پنل برای یک شناسه مصرف متناقض دارد.',502);
   seen.set(result.id,result);
  }
  if(rows.length<100)return [...seen.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.id-b.id);
 }
 return fail('تعداد پیامک‌های گزارش بیش از ظرفیت این دریافت است. دوره برای بررسی باز می‌ماند.',409);
}
export async function readSmsAccounting(user:Session){
 const roles=await ensureRole(user),state=await snapshot(storage());
 return {...state,canPurchase:roles.treasury,next:nextPeriod(state)};
}
function nextPeriod(state:Awaited<ReturnType<typeof snapshot>>,today=localDay()){
 if(!state.purchases.length)return null;
 const first=state.purchases[0].data.day,last=state.periods.at(-1)?.data.end;
 const start=last?dayAfter(last):first,{end,label}=month(start);
 return end<today?{start,end,label}:null;
}
export async function registerSmsPurchase(user:Session,body:any){
 const roles=await ensureRole(user);
 if(!roles.treasury)fail('ثبت خرید اعتبار با خزانه‌دار است.',403);
 const reference=typeof body.reference==='string'?body.reference.trim():'',day=body.day;
 if(!reference||reference.length>180||!isIsoDay(day)||day>localDay())fail('تاریخ و شماره رسید معتبر خرید لازم است.');
 const units=checkedAmount(body.units),price=checkedAmount(body.unitRial);
 const amount=chargeCost(units,price);
 if(!amount||amount>BigInt(999999999999999999))fail('مبلغ شارژ خارج از محدودهٔ حسابداری است.');
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.id||''))fail('شناسه خرید معتبر لازم است.');
 const db=storage(),state=await snapshot(db),existing=state.purchases.find(p=>p.id===body.id);
 const data={day,reference,units:moneyText(units),unitRial:moneyText(price),amount:moneyText(amount)};
 if(existing){
  if(JSON.stringify(existing.data)!==JSON.stringify(data))fail('شناسه ثبت با خرید قبلی تطبیق ندارد.',409);
  return {saved:true,repeated:true};
 }
 if(state.purchases.some(item=>item.data.reference===reference))fail('این رسید خرید اعتبار قبلاً ثبت شده است.',409);
 if(state.periods.some(period=>period.data.end>=day))fail('تاریخ خرید در دوره بسته است. اصلاح با بررسی مالی انجام می‌شود.',409);
 const statements=economicStatements(db,{kind:'sms_purchase',sourceId:body.id,sourceVersion:1,operationId:body.id,once:true,day,actor:user.userId,
  payload:{currency:'IRR',amount:data.amount,dimensions:{smsProvider:panel,purchaseReference:reference},description:'خرید اعتبار پیامک'}});
 await save(db,body.id,purchaseType,data,state.count,user.userId,statements);
 return {saved:true};
}
export async function closeSmsAccounting(user?:Session){
 if(trainingContext.getStore())return {skipped:true};
 if(user)await ensureRole(user);
 const db=storage(),state=await snapshot(db),period=nextPeriod(state);
 if(!period)return {skipped:true};
 if(!user)await rate('sms-accounting-close','panel',1,60*60*1000);
 const {apiKey}=await panelConfig();
 const usage=await smsArchiveUsage(apiKey,period.start,period.end);
 const allocations=allocateSmsUsage(state.purchases,state.periods,usage);
 const amount=moneyText(allocations.reduce((sum,row)=>sum+moneyMicro(row.amount),BigInt(0)));
 const units=moneyText(usage.reduce((sum,row)=>sum+moneyMicro(row.units),BigInt(0)));
 const id='sms-accounting:'+period.end,actor=user?.userId||'system:accounting';
 const data={start:period.start,end:period.end,units,amount,count:usage.length,allocations};
 if(user)await ensureRole(user);
 const statements=amount==='0'?[]:economicStatements(db,{kind:'sms_consumption',sourceId:id,sourceVersion:1,operationId:id,
  once:true,day:period.end,actor,payload:{currency:'IRR',amount,dependsOn:allocations.map(row=>'sms_purchase:'+row.purchaseId+':'+row.purchaseId),
   dimensions:{smsProvider:panel,smsPeriod:period.label,category:'sms'},description:'هزینه مصرف پیامک '+period.label}});
 await save(db,id,periodType,data,state.count,actor,statements);
 return {saved:true,id};
}
async function save(db:D1Database,id:string,type:string,data:object,count:number,actor:string,statements:D1PreparedStatement[]){
 const now=new Date().toISOString(),payload=JSON.stringify(data);
 await db.batch([
  db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,CASE WHEN (SELECT count(*) FROM flow_entities WHERE "+conditions+")=? THEN 1 ELSE 0 END)").bind(id,type,payload,actor,now,count),
  db.prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,type,payload,now,now),
  ...statements,
  db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(id,actor,id,type,payload,now),
 ]);
}
