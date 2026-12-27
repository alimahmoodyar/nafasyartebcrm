import {defaultOfferDays,maxOfferDays} from './price-offer-validity';
import {AccessError} from './authorization';
import {storage} from './storage';
import {dayAt,memberId,addDay} from './duties';
import {salesManager,salesRep,salesStaff,salesVisible,salesDecode,salesQuote,salesFail,arr,integer,sreq} from './sales';
import {enrollmentExpert,salesApplicationAuthor} from './sales-representative-enrollment';
import {trainingContext} from './training-context';
import type {Session} from './permissions';
import {sha256} from './firmware';

const digest=(input:unknown)=>sha256(new TextEncoder().encode(JSON.stringify(input)).buffer);
const db=()=>storage();
const offerType='price_offer';
export async function offerAccess(u:Session){
 if(salesRep(u)||!salesStaff(u)||trainingContext.getStore()?.salesBankTest||u.permissions.serviceAgentId||u.permissions.hospitalCenterId||
    (!salesManager(u)&&!await enrollmentExpert(db(),u)))salesFail('دسترسی به پیشنهاد قیمت ندارید.',403);
}
// Match complete identifiers inside the assigned portfolio. Never send these fields to the browser.
export async function offerMatches(u:Session,input:unknown){
 await offerAccess(u);
 const key=sreq(input,11);
 if(!/^[0-9]{10,11}$/.test(key))return salesFail('شماره کامل وارد کنید.');
 const mid=await memberId(u),restricted=u.actingRole?.buyerId||u.profileReview?.buyerId;
 if(!salesManager(u)&&!mid)return {ids:[]};
 const where=["a.type IN ('sales_agent','sales_rep_application')","json_extract(a.data,'$.profileTestOwner') IS NULL"];
 const args:string[]=[];
 if(!salesManager(u)){
  where.push("json_extract(a.data,'$.ownerId')=?");args.push(mid!);
 }else if(!u.isAdmin){
  where.push("(a.type='sales_agent' OR coalesce(json_extract(a.data,'$.managerId'),'') IN ('',?))");args.push(mid||'');
 }
 if(restricted){where.push('a.id=?');args.push(restricted)}
 const variants=[key,key.replace(/\d/g,n=>'۰۱۲۳۴۵۶۷۸۹'[+n]),key.replace(/\d/g,n=>'٠١٢٣٤٥٦٧٨٩'[+n])];
 const fields=['mobile','partyNumber','nationalId','phone'].map(k=>{
  args.push(...variants);return `trim(json_extract(coalesce(d.data,a.data),'$.${k}')) IN (?,?,?)`;
 });
 const r=await db().prepare(`SELECT a.id FROM flow_entities a LEFT JOIN flow_entities d ON
  a.type='sales_rep_application' AND d.type='rep_sales_enrollment' AND d.id='rep-sales-enrollment:'||a.id
  WHERE ${where.join(' AND ')} AND (${fields.join(' OR ')}) ORDER BY a.id LIMIT 30`).bind(...args).all<{id:string}>();
 return {ids:r.results.map(row=>row.id)};
}
async function buyerFor(u:Session,id:string){
 const row=await db().prepare("SELECT * FROM flow_entities WHERE id=? AND type IN ('sales_agent','sales_rep_application') AND json_extract(data,'$.profileTestOwner') IS NULL").bind(id).first();
 if(!row)return salesFail('خریدار در دسترس نیست.',404);
 const a=salesDecode(row),pending=a.type==='sales_rep_application',mid=await memberId(u);
 const allowed=pending?(salesManager(u)?u.isAdmin||!a.data.managerId||a.data.managerId===mid:
   !!mid&&[mid,u.userId,'local:'+mid].includes(salesApplicationAuthor(a))):await salesVisible(u,a);
 const limited=u.actingRole?.buyerId||u.profileReview?.buyerId;
 if(!allowed||limited&&limited!==id)return salesFail('خریدار در دسترس نیست.',404);
 if(!pending&&!a.data.active||!['representative','reseller','branch','end_customer'].includes(a.data.kind||'representative'))
  return salesFail('برای خریدار غیرفعال یا معرف امکان صدور وجود ندارد.');
 const details:any=pending?await db().prepare("SELECT data FROM flow_entities WHERE type='rep_sales_enrollment' AND id=?").bind('rep-sales-enrollment:'+id).first():null;
 const fields=details?JSON.parse(details.data):a.data;
 if(pending&&(!details||fields.kind!==a.data.kind||!fields.mobile?.trim()||!fields.city||!fields.partyType))
  return salesFail('نوع شخص، طبقه، شهر و شماره همراه را در پیش‌نویس خریدار کامل کنید.');
 return {...a,pending,data:{...a.data,kind:a.data.kind||'representative',name:fields.name,city:fields.city,phone:fields.phone||''}};
}
function basket(lines:any){
 return arr(lines,30).map(l=>({productId:sreq(l?.productId),quantity:integer(l?.quantity)}));
}
// Only price inputs for this buyer. Do not compute allocations, credit checks or sales order reservations.
async function calculate(u:Session,b:any){
 const days=b.days===undefined?defaultOfferDays:integer(b.days,1,maxOfferDays);
 const agentId=sreq(b.agentId),buyer=await buyerFor(u,agentId),items=basket(b.items);
 const rows=(await db().prepare(`SELECT * FROM flow_entities WHERE
 (type='sales_template' OR (type='sales_price' AND json_extract(data,'$.productId') IN (SELECT value FROM json_each(?))
 AND coalesce(json_extract(data,'$.agentId'),'') IN ('',?)) OR
 (type IN ('sales_target','sales_invoice','sales_allocation','sales_payment','sales_return','sales_cutover','sales_check_recovery','sales_reward')
 AND json_extract(data,'$.agentId')=?))
 AND json_extract(data,'$.profileTestOwner') IS NULL ORDER BY created,id`)
 .bind(JSON.stringify(items.map(i=>i.productId)),agentId,agentId).all()).results.map(salesDecode);
 // A draft is eligible only inside this calculation. Its registered status is never changed.
 const q=await salesQuote({...buyer,data:{...buyer.data,active:true}},items,rows,buyer.data.kind==='end_customer'?{salesChannel:'home_consumer'}:{});
 const {kind,name,city,phone}=buyer.data;
 const approval=buyer.pending&&kind!=='end_customer';
 const offer={agentId,kind,name,city,phone,pending:buyer.pending,approval,days,day:q.day,until:addDay(q.day,days-1),
  amount:q.amount,discount:q.discount,terms:q.salesTerms?{cashBps:q.salesTerms.cashBps,days:q.termDays}:null,
  productionTerms:'productionTerms' in q?q.productionTerms?.title||'':'',lines:q.lines.map(l=>({productId:l.productId,name:l.name,model:l.model,quantity:l.quantity,
   unitPrice:l.unitPrice,unitNet:l.unitNet,discountBps:l.discountBps,net:l.net}))};
 return {...offer,hash:await digest([offer,q.quoteHash])};
}
export async function offerList(u:Session,page:number,filter:string){
 await offerAccess(u);
 const restricted=u.actingRole?.buyerId||u.profileReview?.buyerId;
 const mid=await memberId(u);
 const clauses=["p.type='price_offer'","a.type IN ('sales_agent','sales_rep_application')","json_extract(a.data,'$.profileTestOwner') IS NULL"];
 const args:string[]=[];
 if(!salesManager(u)){
  clauses.push("json_extract(p.data,'$.creator')=? AND (json_extract(a.data,'$.ownerId')=? OR (a.type='sales_rep_application' AND json_extract(a.data,'$.registeredBy') IN (?,?)))");
  args.push(u.userId,mid||'__none__',mid||'__none__',u.userId);
 }else if(!u.isAdmin){
  clauses.push("(a.type='sales_agent' OR coalesce(json_extract(a.data,'$.managerId'),'') IN ('',?))");args.push(mid||'');
 }
 if(restricted){clauses.push('a.id=?');args.push(restricted)}
 const day=dayAt();
 if(filter==='pending'||filter==='issued'){clauses.push("json_extract(p.data,'$.state')=? AND json_extract(p.data,'$.until')>=?");args.push(filter,day)}
 else if(filter==='history'){clauses.push("(json_extract(p.data,'$.state') IN ('converted','rejected') OR json_extract(p.data,'$.until')<?)");args.push(day)}
 else if(filter!=='all')salesFail('فیلتر نامعتبر است.');
 const r=await db().prepare(`SELECT p.*,a.type buyerType FROM flow_entities p JOIN flow_entities a ON a.id=json_extract(p.data,'$.agentId')
  WHERE ${clauses.join(' AND ')} ORDER BY p.created DESC,p.id DESC LIMIT 16 OFFSET ?`).bind(...args,(integer(page,1,10000)-1)*15).all();
 return {day,page,more:r.results.length>15,offers:r.results.slice(0,15).map(salesDecode)};
}
export async function previewOffer(u:Session,b:any){
 await offerAccess(u);
 return calculate(u,b);
}
async function readOffer(u:Session,id:string){
 const row=await db().prepare("SELECT * FROM flow_entities WHERE id=? AND type='price_offer'").bind(id).first();
 const offer=row&&salesDecode(row);
 if(!offer||!salesManager(u)&&offer.data.creator!==u.userId)return salesFail('پیشنهاد در دسترس نیست.',404);
 await buyerFor(u,offer.data.agentId);
 return offer;
}
export async function storeOffer(u:Session,b:any){
 await offerAccess(u);
 const op=sreq(b.id,80),mode=sreq(b.mode,20);
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(op)||b.confirmed!==true||!['issue','approve','reject'].includes(mode))salesFail('تأیید و شناسه معتبر لازم است.');
 if(mode!=='issue'&&!salesManager(u))salesFail('تأیید طبقه با مدیر فروش است.',403);
 const id=mode==='issue'?'offer:'+op:sreq(b.offerId);
 const signature=await digest(b),now=new Date().toISOString();
 const prior=await db().prepare('SELECT actor,payload FROM inventory_operations WHERE id=?').bind(op).first<any>();
 if(prior){
  if(prior.actor!==u.userId||prior.payload!==signature)salesFail('شناسه عملیات تکراری است.',409);
  return {saved:true,id,repeated:true};
 }
 const lock=await db().prepare("SELECT revision FROM flow_entities WHERE id='sales-lock'").first<any>();
 const guard=(sql:string,...args:any[])=>db().prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,op);
 const checks=[guard("COALESCE((SELECT revision FROM flow_entities WHERE id='sales-lock'),0)=?",lock?.revision||0)];
 let data;
 if(mode==='issue'){
  const offer=await calculate(u,b);
  if(offer.hash!==b.hash)return salesFail('قیمت یا مشخصات تغییر کرده است. دوباره محاسبه کنید.',409);
  data={...offer,creator:u.userId,seller:u.name,state:offer.approval?'pending':'issued',code:'P-'+op.slice(0,8).toUpperCase()};
  checks.push(db().prepare('INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)').bind(id,offerType,JSON.stringify(data),now,now));
 }else{
  const prev=await readOffer(u,id),d=prev.data;
  if(prev.revision!==b.revision||d.state!=='pending'||d.until<dayAt())salesFail('پیشنهاد تغییر کرده یا منقضی شده است.',409);
  if(d.creator===u.userId)salesFail('بررسی را مدیر دیگری انجام دهد.',403);
  if(mode==='approve'){
   // Recheck prices only. Review never changes or revalidates the original duration.
   const fresh=await calculate(u,{agentId:d.agentId,items:d.lines});
   if(await digest([fresh.lines,fresh.terms,fresh.productionTerms,fresh.kind,fresh.name,fresh.phone,fresh.city])!==
      await digest([d.lines,d.terms,d.productionTerms,d.kind,d.name,d.phone,d.city]))salesFail('قیمت، شرایط یا پرونده تغییر کرده است. پیشنهاد تازه لازم است.',409);
  }
  data={...d,state:mode==='approve'?'issued':'rejected',reviewer:u.userId,reviewedAt:now};
  checks.push(guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='price_offer' AND revision=?)",id,prev.revision),
   db().prepare("UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=? AND type='price_offer' AND revision=?").bind(JSON.stringify(data),now,id,prev.revision));
 }
 try{
  await db().batch([db().prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,'price_offer',?,?,?,1)").bind(op,signature,u.userId,now),...checks,
   db().prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(op,u.userId,id,'price_offer_'+mode,JSON.stringify({state:data.state,hash:data.hash}),now)]);
 }catch{throw new AccessError('ثبت تأیید نشد. ابتدا فهرست پیشنهادها را به‌روز کنید.',409)}
 return {saved:true,id,state:data.state};
}

// Only attached to a confirmed, ordinary order. All existing order checks still apply.
export async function convertOffer(u:Session,b:any,buyer:any,now:string,guard:(sql:string,...args:any[])=>void){
 await offerAccess(u);
 const id=sreq(b.priceOfferId),p=await readOffer(u,id),d=p.data;
 if(d.state!=='issued'||d.until<dayAt()||d.agentId!==buyer.id||d.kind!==(buyer.data.kind||'representative')||
    JSON.stringify(basket(d.lines))!==JSON.stringify(basket(b.items)))salesFail('وضعیت، زمان اعتبار، طبقه، خریدار یا اقلام پیشنهاد تغییر کرده است.',409);
 guard("EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='price_offer' AND revision=?)",id,p.revision);
 return db().prepare("UPDATE flow_entities SET data=json_set(data,'$.state','converted','$.orderOperation',?,'$.convertedAt',?,'$.convertedBy',?),revision=revision+1,updated=? WHERE id=? AND type='price_offer' AND revision=?")
  .bind(b.id,now,u.userId,now,id,p.revision);
}
