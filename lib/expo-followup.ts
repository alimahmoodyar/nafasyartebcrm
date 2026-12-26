import {paths,pathHistory} from './expo-sales-path';
import {sha256} from './firmware';
import type {ExpoMemo} from './expo-followup-contract';
import type {Session} from './permissions';
import {storedAccessPermissions} from './permissions';
import {storage} from './storage';
import {dayAt, validDay} from './duties';
import {salesManager} from './sales-access';
import {salesFail as fail,salesLock,sday,sreq,stxt} from './sales';
import {leadActor,leadMembers,leadEligible,leadHistory,leadMemberGuard,leadOpen,leadPhone} from './sales-leads';
import {iranLocationCatalog,iranLocationText,iranProvinces} from './iran-locations';
import {exhibitionVisitPhone,exhibitionCountry} from './exhibition-phone';
import {expoActions,expoLabels,expoKinds,expoResults,type BoothFields,type ExpoDesk,type ExpoRow,type ExpoChange} from './expo-followup-contract';

const prefix='expo-follow:',areaId='expo-provinces';
type State={fields?:BoothFields;owner?:string;pending?:boolean;reason?:string;merged?:string;leadId?:string;
 changes?:ExpoChange[];next?:string;due?:string;last?:string;stage?:string;segment?:string};
type Visit={id:string;data:string;revision:number;event:string;end:string;eventRevision:number;created:string;state:string|null;rev:number};
type Lead={id:string;phone:string;revision:number;owner:string;stage:string;next:string;due:string;last:string;visitId:string};
const key=(s:string)=>iranLocationText(s).replace(/\s/g,'');
const cities=new Map<string,Set<string>>();
for(const p of iranLocationCatalog)for(const city of [...p.counties,...p.cities.map(([name])=>name)]){
 const k=key(city);if(!cities.has(k))cities.set(k,new Set());cities.get(k)!.add(p.province);
}
function provinceFor(f:BoothFields){
 if(f.province)return f.province;
 if(f.phoneCountry&&f.phoneCountry!=='IR'||f.phone.startsWith('+')&&!f.phone.startsWith('+98'))return '';
 const ps=cities.get(key(f.city));return ps?.size===1?[...ps][0]:'';
}
function phoneOf(f:BoothFields){
 const value=f.phone.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
 if(!value)return '';
 try{return leadPhone(exhibitionVisitPhone(value,f.phoneCountry)||value)}catch{return ''}
}
function fieldsOf(x:any):BoothFields{
 const f:any={presented:x?.presented===true};
 for(const k of Object.keys(expoLabels))f[k]=typeof x?.[k]==='string'?x[k]:'';
 return f;
}
const isManager=(m:any)=>salesManager({isAdmin:false,permissions:storedAccessPermissions(m.permissions)} as Session);
async function access(u:Session){
 const members=await leadMembers(),actor=await leadActor(u,members),eligible=members.filter(leadEligible);
 if(!actor.manager&&!eligible.some(m=>m.id===actor.id))fail('دسترسی فروش فعال لازم است.',403);
 const people=eligible.map(({id,name})=>({id,name})),db=storage(),today=dayAt();
 const area=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='expo_areas'").bind(areaId).first<{data:string;revision:number}>();
 const areas:Record<string,string>=area?JSON.parse(area.data):{};
 return {db,actor,members,eligible,people,today,areas,areaRevision:area?.revision||0};
}
type Context=Awaited<ReturnType<typeof access>>;
// The inbox is a projection. Reading it never inserts a visit, a lead or a task.
async function collect(c:Context){
 const {db,today,eligible,actor,areas}=c;
 const visits=(await db.prepare(`SELECT v.id,v.revision,v.data,v.created,json_extract(e.data,'$.name') event,
 json_extract(e.data,'$.end') end,e.revision eventRevision,s.data state,coalesce(s.revision,0) rev
 FROM flow_entities v JOIN flow_entities e ON e.id=json_extract(v.data,'$.event') AND e.type='booth_event'
 LEFT JOIN flow_entities s ON s.id='expo-follow:'||v.id AND s.type='expo_follow'
 WHERE v.type='booth_visit' AND json_extract(e.data,'$.end')<? ORDER BY v.created DESC,v.id`).bind(today).all<Visit>()).results.filter(v=>validDay(v.end));
 const leads=(await db.prepare(`SELECT id,revision,json_extract(data,'$.phone') phone,json_extract(data,'$.ownerId') owner,
 json_extract(data,'$.stage') stage,json_extract(data,'$.lastContact.summary') last,json_extract(data,'$.nextAction') next,
 json_extract(data,'$.nextDue') due,json_extract(data,'$.exhibition.visitId') visitId FROM flow_entities WHERE type='sales_lead'`).all<Lead>()).results;
 const byVisit=new Map(leads.filter(l=>l.visitId).map(l=>[l.visitId,l])),byId=new Map(leads.map(l=>[l.id,l]));
 const byPhone=new Map<string,Lead[]>();
 for(const l of leads)if(l.phone){
  let n=l.phone;try{n=leadPhone(n)}catch{continue}
  if(!byPhone.has(n))byPhone.set(n,[]);byPhone.get(n)!.push(l);
 }
 const experts=new Set(eligible.map(m=>m.id)),active=(id:string)=>experts.has(id);
 const entries=visits.map(v=>{
  const d=JSON.parse(v.data),s:State=v.state?JSON.parse(v.state):{},original=fieldsOf(d),fields=s.fields||original;
  const leadId=d.leadId||s.leadId||byVisit.get(v.id)?.id||'',l=byId.get(leadId),phone=phoneOf(fields);
  const owner=l?.owner??s.owner??(d.assignee||d.creator);
  const stage=l?.stage||s.stage||'new',locked=!!leadId&&!l||['lost','converted'].includes(stage);
  const pending=!locked&&(!active(owner)||!!s.pending&&(!l||l.owner===s.owner));
  const province=provinceFor(fields),target=areas[province];
  const row:ExpoRow={id:v.id,version:[v.revision,v.eventRevision,v.rev,l?.revision||0].join('.'),event:v.event,day:d.day||dayAt(new Date(v.created)),
   creator:d.creatorName||c.members.find(m=>m.id===d.creator)?.name||'غرفه‌دار',owner:pending?'':owner,pending,original,fields,
   changes:s.changes||[],other:[],lead:leadId,stage,last:l?.last||s.last||'',next:locked?'':l?.next||s.next||fields.action,due:locked?'':l?.due||s.due||d.due||'',
   province,suggestion:active(target)?target:'',conflict:false,matches:[],existing:'',existingOwner:'',locked,
   reason:pending?s.reason||'ثبت‌کننده مسئول فعال فروش نیست':''
  };
  return {v,d,s,row,l,phone};
 });
 const primary=entries.filter(x=>!x.s.merged),index=new Map(primary.map(x=>[x.v.id,x]));
 for(const x of entries)if(x.s.merged){
  const r=index.get(x.s.merged)?.row;
  if(r)r.other.push({creator:x.row.creator,day:x.row.day,event:x.row.event,fields:x.row.fields,original:x.row.original});
 }
 const groups=new Map<string,string[]>();
 for(const x of primary)if(x.phone&&!x.row.locked){
  if(!groups.has(x.phone))groups.set(x.phone,[]);groups.get(x.phone)!.push(x.v.id);
 }
 for(const x of primary){
  const r=x.row;if(r.locked||!x.phone)continue;
  const peers=groups.get(x.phone)||[],existing=byPhone.get(x.phone)||[];
  const candidate=existing.find(l=>leadOpen(l))||existing[0];
  r.conflict=peers.length>1||(!r.lead&&!!candidate);
  if(actor.manager&&r.conflict){
   r.matches=peers.filter(id=>id!==r.id);
   if(candidate&&!r.lead){r.existing=candidate.id;r.existingOwner=candidate.owner}
  }
 }
 return {index,entries,byPhone,byId,leads,active};
}
const allowed=(a:Context['actor'],r:ExpoRow)=>a.manager||!r.pending&&!!a.id&&r.owner===a.id;
export async function expoDesk(u:Session):Promise<ExpoDesk>{
 const c=await access(u),{index,entries}=await collect(c);
 const redirect=new Map(entries.filter(x=>x.s.merged).map(x=>[x.v.id,x.s.merged!]));
 const memos:ExpoMemo[]=[];
 const journeys=c.actor.manager?await paths([...index.values()].map(x=>x.row),c.members):[];
 for(const path of journeys)for(const alias of path.aliases)redirect.set(alias,path.id);
 const known=new Set(journeys.map(p=>p.id));
 if(c.actor.manager){
  const records=await c.db.prepare("SELECT id,revision,data FROM flow_entities WHERE type='expo_private' AND json_extract(data,'$.author')=? ORDER BY created DESC").bind(u.userId).all<{id:string;revision:number;data:string}>();
  for(const record of records.results){
   const memo=JSON.parse(record.data),visitId=redirect.get(memo.visitId)||memo.visitId;
   if(known.has(visitId))memos.push({...memo,id:record.id,revision:record.revision,visitId});
  }
 }
 return {paths:journeys,memos,manager:c.actor.manager,me:c.actor.id,people:c.people,areas:c.actor.manager?c.areas:{},areaRevision:c.areaRevision,today:c.today,
 rows:[...index.values()].filter(x=>allowed(c.actor,x.row)).map(x=>x.row)};
}
export async function readJourney(u:Session,id:string){
 const c=await access(u);if(!c.actor.manager)return fail('دسترسی مدیر فروش لازم است.',403);
 const {index}=await collect(c);
 const p=(await paths([...index.values()].map(x=>x.row),c.members)).find(x=>x.id===id);
 if(!p)return fail('پرونده پیدا نشد.',404);
 return pathHistory(p,c.today);
}
function put(db:D1Database,id:string,type:string,data:unknown,now:string){
 return db.prepare(`INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)
 ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=revision+1,updated=excluded.updated`).bind(id,type,JSON.stringify(data),now,now)
}
function validateFields(input:any,old:BoothFields){
 const f=fieldsOf(input);
 for(const k of Object.keys(expoLabels) as (keyof typeof expoLabels)[])f[k]=stxt(input?.[k],k==='note'?2000:200);
 if(!f.person&&old.person)fail('نام ثبت‌شده را کامل کنید.');
 if(f.province&&!iranProvinces.includes(f.province))fail('استان نامعتبر است.');
 if(f.phoneCountry&&!exhibitionCountry(f.phoneCountry))fail('کشور شمارهٔ تماس معتبر نیست.');
 if(f.phone&&(f.phone!==old.phone||f.phoneCountry!==old.phoneCountry)){
  const phone=phoneOf(f);if(!phone)fail('شمارهٔ تماس را کامل وارد کنید.');f.phone=phone;
 }
 return f;
}

export async function saveExpo(u:Session,b:any){
 const c=await access(u),{db,actor,members,eligible,areaRevision,today}=c;
 const op=sreq(b?.id,64),mode=sreq(b?.mode,30),now=new Date().toISOString();
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(op)||b.confirmed!==true)fail('تأیید عملیات لازم است.');
 const personal=mode==='memo'||mode==='finishMemo';
 if(personal&&!c.actor.manager)fail('یادداشت شخصی در دسترس نیست.',403);
 const signature=await sha256(new TextEncoder().encode(JSON.stringify(b))),prev=await db.prepare("SELECT actor,payload FROM inventory_operations WHERE id=?").bind(op).first<any>();
 if(prev){
  if(prev.actor!==u.userId||prev.payload!==signature)fail('شناسهٔ عملیات استفاده شده است.',409);
  return {saved:true,repeated:true};
 }
 const conflict=():never=>fail('اطلاعات تغییر کرده است. تازه‌سازی کنید.',409);
 const onlyManager=()=>{if(!actor.manager)fail('فقط مدیر فروش مجاز است.',403)};
 const checks=await salesLock(db,op),writes:D1PreparedStatement[]=[];
 const guard=(sql:string,...args:(string|number)[])=>checks.push(db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(...args,op));
 checks.push(leadMemberGuard(db,op,members));
 let target=areaId,detail:any={},sync=false;
 const person=(id:string)=>eligible.find(m=>m.id===id);
 const requireTarget=(id:string)=>{if(!person(id))fail('کارشناس فعال فروش را انتخاب کنید.');return id};
 if(personal){
  onlyManager();
  const visitId=sreq(b.visitId);
  const {index,entries}=await collect(c);
  const path=(await paths([...index.values()].map(x=>x.row),members)).find(p=>p.id===visitId);
  if(!path)return fail('پرونده در دسترس نیست.',404);
  if(mode==='memo'){
   const personId=stxt(b.personId||'',200);
   const party=personId?requireTarget(personId)&&person(personId).name:sreq(b.party);
   const next=stxt(b.next||'',500),due=b.due?sday(b.due):'';
   if(Boolean(next)!==Boolean(due)||due&&due<today)fail('برای پیگیری، هم اقدام و هم موعد امروز یا بعد از آن را مشخص کنید.');
   const data={visitId,author:u.userId,at:now,personId,party,notes:sreq(b.notes,4000),next,due,done:''};
   target='expo-note:'+op;
   writes.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'expo_private',?,1,?,?)").bind(target,JSON.stringify(data),now,now));
  }else{
   target=sreq(b.memoId);
   const rec=await db.prepare("SELECT data,revision FROM flow_entities WHERE id=? AND type='expo_private' AND json_extract(data,'$.author')=?").bind(target,u.userId).first<{data:string;revision:number}>();
   if(!rec)return fail('یادداشت در دسترس نیست.',404);
   const data=JSON.parse(rec.data);
   if(rec.revision!==b.revision||data.done||!data.due||!(path.aliases.includes(data.visitId)||entries.some(e=>e.v.id===data.visitId&&e.s.merged===visitId)))conflict();
   guard('EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',target,rec.revision);
   writes.push(put(db,target,'expo_private',{...data,done:now},now));
  }
  detail={private:true};
 }else if(mode==='areas'){
  onlyManager();if(b.revision!==areaRevision)conflict();
  const next:Record<string,string>={};
  if(!b.areas||typeof b.areas!=='object'||Array.isArray(b.areas))fail('جدول استان‌ها نامعتبر است.');
  for(const [province,id] of Object.entries(b.areas)){
   if(!iranProvinces.includes(province))fail('استان نامعتبر است.');
   if(id)next[province]=requireTarget(sreq(id));
  }
  guard('coalesce((SELECT revision FROM flow_entities WHERE id=?),0)=?',areaId,areaRevision);
  writes.push(put(db,areaId,'expo_areas',next,now));detail={before:c.areas,after:next};
 }else{
  const {index,entries,leads,byId,byPhone}=await collect(c);
  const x=index.get(sreq(b.visitId));
  if(!x||!allowed(actor,x.row))return fail('پرونده در دسترس نیست.',404);
  const {row:r,d,s,v}=x;
  if(r.version!==b.version)conflict();
  if(r.locked)fail('پرونده بسته یا پیوند آن نیازمند بررسی است.');
  target=v.id;
  const watch=(item:typeof x)=>{
   guard('coalesce((SELECT revision FROM flow_entities WHERE id=?),0)=? AND (SELECT revision FROM flow_entities WHERE id=?)=? AND (SELECT revision FROM flow_entities WHERE id=?)=?',
    prefix+item.v.id,item.v.rev,item.v.id,item.v.revision,item.d.event,item.v.eventRevision);
  };
  watch(x);
  // Cover new/differently edited visits and concurrent conversions, including writes through the older sales tools.
  guard(`(SELECT count(*) FROM flow_entities WHERE type='sales_lead')=? AND
   (SELECT coalesce(sum(revision),0) FROM flow_entities WHERE type='sales_lead')=?`,leads.length,leads.reduce((n,l)=>n+l.revision,0));
  guard(`(SELECT coalesce(sum(v.revision+e.revision+coalesce(f.revision,0)),0) FROM flow_entities v
   JOIN flow_entities e ON e.id=json_extract(v.data,'$.event') AND e.type='booth_event'
   LEFT JOIN flow_entities f ON f.id='expo-follow:'||v.id AND f.type='expo_follow'
   WHERE v.type='booth_visit' AND json_extract(e.data,'$.end')<? AND date(json_extract(e.data,'$.end')) IS NOT NULL)=?`,
   today,entries.reduce((n,y)=>n+y.v.revision+y.v.eventRevision+y.v.rev,0));
  let title='',text='',leadMode='',leadId=r.lead,payload:any;
  if(leadId){
   const rec=await db.prepare("SELECT data,revision FROM flow_entities WHERE type='sales_lead' AND id=?").bind(leadId).first<any>();
   if(!rec||rec.revision!==x.l?.revision)conflict();
   payload=JSON.parse(rec.data);
  }
  const assign=(id:string,back=false)=>{
   s.pending=back;s.owner=id;
   if(payload){
    payload.ownerId=id;leadMode='assign';
   }
  };
  if(mode==='edit'){
   const f=validateFields(b.fields,r.fields);
   if(leadId&&phoneOf(f)!==x.phone)fail('شمارهٔ پروندهٔ متصل را از خود سرنخ فروش اصلاح کنید.');
   const diff=(Object.keys(expoLabels) as (keyof typeof expoLabels)[]).filter(k=>f[k]!==r.fields[k])
    .map(k=>expoLabels[k]+' از «'+(r.fields[k]||'خالی')+'» به «'+(f[k]||'خالی')+'»');
   if(f.presented!==r.fields.presented)diff.push(f.presented?'پرزنت شد':'علامت پرزنت برداشته شد');
   if(!diff.length)fail('تغییری در فرم ایجاد نشده است.');
   s.fields=f;title='تکمیل فرم نمایشگاه';text=diff.join('، ');
  }else if(mode==='transfer'||mode==='return'){
   if(r.conflict)fail('ابتدا مدیر فروش موارد مشترک را بررسی کند.');
   const back=mode==='return';
   if(back&&actor.manager)fail('کارشناس مقصد را انتخاب کنید.');
   const reason=stxt(b.reason||'',600);
   if(back){
    const manager=eligible.find(isManager);
    if(payload&&!manager)fail('برای ارجاع سرنخ متصل باید مدیر فروش فعال تعیین شده باشد.');
    assign(manager?.id||'',true);s.reason=reason||'خارج از منطقهٔ کارشناس';title='بازگشت به مدیر فروش';
   }else{
    const id=requireTarget(sreq(b.owner));
    if(r.owner===id)fail('مسئول دیگری انتخاب کنید.');
    assign(id);s.reason='';title='ارجاع به '+person(id).name;
   }
   text='از '+(person(r.owner)?.name||'صف مدیر فروش')+(reason?' · '+reason:'');
  }else if(mode==='resolve'){
   onlyManager();
   if(!r.conflict||!x.phone)conflict();
   const others=r.matches.map(id=>index.get(id)!);
   if(JSON.stringify(b.matches)!==JSON.stringify(others.map(y=>[y.v.id,y.row.version]))||b.existing!==r.existing)conflict();
   if(others.some(y=>y.row.lead&&y.row.lead!==leadId))fail('پروندهٔ متصل به فروش را به عنوان مبنا انتخاب کنید.');
   if(!leadId&&r.existing){
    const existing=byId.get(r.existing)!;
    if(!leadOpen(existing))fail('این شماره سابقهٔ بسته دارد. ابتدا سرنخ قبلی را در فروش بررسی کنید.');
    if(b.owner!==existing.owner)fail('برای اتصال به سرنخ باز، مسئول فعلی آن را حفظ کنید.');
    leadId=existing.id;
   }
   const owner=requireTarget(sreq(b.owner));
   if(!leadId&&r.existing)conflict();
   assign(owner);s.reason='';s.leadId=leadId;
   const f={...r.fields};
   for(const y of others){
    watch(y);
    for(const k of Object.keys(expoLabels) as (keyof typeof expoLabels)[])if(!f[k])f[k]=y.row.fields[k];
    for(const z of [y,...entries.filter(z=>z.s.merged===y.v.id)]){
     writes.push(put(db,prefix+z.v.id,'expo_follow',{...z.s,merged:r.id},now));
    }
    s.changes=[...(s.changes||[]),...y.row.changes];
   }
   s.fields=f;title='تعیین مسئول مشترک';text=person(owner).name+' · '+(others.length+1)+' بازدید';
  }else if(mode==='follow'){
   if(r.pending||r.conflict)fail('ابتدا مسئول یا شمارهٔ مشترک را تعیین تکلیف کنید.');
   const kind=sreq(b.kind) as keyof typeof expoKinds,out=sreq(b.out) as keyof typeof expoResults;
   if(!Object.hasOwn(expoKinds,kind)||!Object.hasOwn(expoResults,out))fail('نوع یا نتیجهٔ پیگیری معتبر نیست.');
   const lost=out==='lost',result=sreq(b.result|| (out==='retry'?'پاسخ نداد':''),2000);
   const next=lost?'':sreq(b.next,200),due=lost?'':sday(b.due);
   if(!lost&&(!expoActions.includes(next)||due<today))fail('اقدام و موعد معتبر انتخاب کنید.');
   s.last=result;s.next=next;s.due=due;s.stage=lost?'lost':out==='later'?'nurture':'contacted';
   title=expoKinds[kind]+' · '+expoResults[out];text=result+(lost?'':' · '+next+' · '+due);
   const f=r.fields,segment=b.segment||s.segment;
   if(segment&&!['home','hospital'].includes(segment))fail('حوزهٔ فروش نامعتبر است.');
   if(segment)s.segment=segment;
   if(!payload&&segment&&x.phone&&f.person&&f.city&&(f.subject||f.note)&&!lost){
    if(byPhone.has(x.phone))conflict();
    leadId=op;
    payload={title:f.company||f.person,contactName:f.person,phone:x.phone,city:f.city,company:f.company,segment,
     source:'exhibition',sourceDetail:v.event,items:[],interest:f.subject||f.note,ownerId:r.owner,createdBy:u.userId,
     createdDay:today,exhibition:{eventId:d.event,visitId:v.id,creator:d.creator},stage:'new',agentId:'',email:'',
     estimatedAmount:'',competitor:'',decisionMaker:'',expectedDay:'',tenderDeadline:''};
    s.leadId=leadId;
   }
   if(payload){
    leadMode=lost?'lose':'activity';
    payload.lastContact={day:today,type:kind,summary:result,actor:u.userId};
    if(lost){payload.stage='lost';payload.lossReason='other';payload.lossDetail=result;payload.closedAt=now}
    else{
     payload.nextAction=next;payload.nextDue=due;
     if(out==='later'||['new','nurture'].includes(payload.stage))payload.stage=s.stage;
    }
   }
  }else fail('عملیات نامعتبر است.');
  const history:ExpoChange={at:now,by:u.name,actor:u.userId,title,text};
  s.changes=[history,...(s.changes||[])];
  if(leadMode){
   const before=x.l?await db.prepare("SELECT data FROM flow_entities WHERE id=?").bind(leadId).first<{data:string}>():null;
   const previous=before?JSON.parse(before.data):null;if(previous)delete previous.history;
   payload.history=leadHistory(payload,u,leadMode,title+' · '+text,{previous,expoChange:op,...(mode==='follow'?{activityType:b.kind,day:today}:{})});
   if(x.l)writes.push(put(db,leadId,'sales_lead',payload,now));
   else writes.push(db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'sales_lead',?,1,?,?)").bind(leadId,JSON.stringify(payload),now,now));
   sync=true;
  }
  detail={...history,owner:s.owner||r.owner,leadId,visitId:v.id,requestedReturn:s.pending};
  writes.push(put(db,prefix+v.id,'expo_follow',s,now));
 }
 await db.batch([db.prepare("INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)").bind(op,'expo_'+mode,signature,u.userId,now),
  ...checks,...writes,db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,target,'expo_'+mode,JSON.stringify(detail),now)]);
 return {saved:true,sync};
}
