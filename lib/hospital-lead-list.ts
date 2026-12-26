import type {ExpoDesk,ExpoRow} from './expo-followup-contract';

export function visitSource(event:string){
 const name=event.trim();
 return /^نمایشگاه/.test(name)?name:'نمایشگاه '+name;
}

// The desk already applies closing date, assignment, conflict and merge rules.
// A projected visit has no sales record ID and must never be submitted as a lead.
export function hospitalLeadList(records:any[],desk:ExpoDesk|null,from:string,to:string){
 const links=new Map<string,ExpoRow[]>();
 const visits:any[]=[];
 const regular=new Map(records.map(r=>[r.id,r]));
 const byVisit=new Map(records.filter(r=>r.data.exhibition?.visitId).map(r=>[r.data.exhibition.visitId,r.id]));
 for(const v of desk?.rows||[]){
  const id=v.lead||byVisit.get(v.id);
  if(id&&regular.has(id)){
   links.set(id,[...(links.get(id)||[]),v]);
   continue;
  }
  if((from&&v.day<from)||(to&&v.day>to))continue;
  const f=v.fields;
  visits.push({id:'visit:'+v.id,visitOnly:true,visits:[v],data:{
   title:f.company||f.person||f.subject||'فرم غرفه',contactName:f.person,phone:f.phone,company:f.company,city:f.city,
   createdDay:v.day,source:'exhibition',segment:'hospital',ownerId:v.owner,stage:v.stage,
   nextDue:v.due,nextAction:v.conflict?'بررسی شمارهٔ مشترک توسط مدیر فروش':v.next||'اولین پیگیری'
  }});
 }
 return [...visits,...records.map(r=>({...r,visits:links.get(r.id)||[]}))].map(r=>({
  ...r,origins:[...new Set<string>((r.visits as ExpoRow[]).flatMap(v=>[v.event,...v.other.map(o=>o.event)]).map(visitSource))]
 }));
}
