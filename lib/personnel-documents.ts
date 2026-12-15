import {familyAt} from './personnel-family-state';
export const identityDocumentCategories=['national_card','birth_certificate','spouse_page','children_page'] as const;
export const personnelSelfFileCategories=[...identityDocumentCategories,'insurance_record'] as const;
// Older personnel-file uploads were restricted to HR; their evidence stays valid.
export function acceptedPersonnelFile(file:any){return !file.data.reviewState||file.data.reviewState==='approved';}
export type IdentityKey=typeof identityDocumentCategories[number];
export const documentLabels={approved:'تأییدشده',pending:'در انتظار بررسی اداری',missing:'بارگذاری نشده',rejected:'برگشت برای اصلاح',optional:'غیرضروری',unknown:'نیازمند تعیین وضعیت خانواده'};
export const groupLabels={education:'تحصیلات',employment:'استخدام و قرارداد',insurance_record:'سوابق بیمه',dependent:'افراد تحت تکفل',specialty:'تخصص شغلی'};
export const statusLabels={complete:'هویت کامل',missing:'منتظر اقدام پرسنل',pending:'منتظر بررسی اداری',rejected:'برگشت برای اصلاح',unknown:'خانواده نامشخص'};
export function personnelDocumentStatus(rows:any[],recordId:string,day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){
 const employee=rows.find(r=>r.type==='hr_employee'&&r.id===recordId),d=employee?.data||{};
 const family=familyAt(rows,d.memberId,day);
 const base=d.familyBase;
 const marital=family.maritalStatus||(!base?d.maritalStatus:'');
 const count=family.childrenCount??(!base?d.childrenCount:null);
 const familyUnknown=!['married','single'].includes(marital)||!Number.isInteger(count)||count<0;
 const files=rows.filter(r=>r.type==='hr_file'&&r.data.caseId===recordId);
 const events=new Map(rows.filter(r=>r.type==='hr_request'&&r.data.kind==='family'&&r.data.memberId===d.memberId).map(r=>[r.id,r]));
 const cutoff:Record<string,string>={...d.identityRefresh};
 const linked:Record<string,string>={};
 for(const id of family.sourceIds){
  const event=events.get(id)?.data;if(!event)continue;
  for(const [key,applies] of [['spouse_page',event.familyEvent==='marriage'||event.maritalStatus!==undefined],['children_page',event.familyEvent==='birth'||event.childrenCount!==undefined]] as const){
   if(!applies)continue;
   cutoff[key]=event.approvedAt||event.effective;
   linked[key]=id;
  }
 }
 const states={} as Record<IdentityKey,keyof typeof documentLabels>;
 const stamp=(r:any)=>String(r.created||r.data.createdAt||r.updated||'');
 for(const key of identityDocumentCategories){
  if(key==='spouse_page'||key==='children_page'){
   if(familyUnknown){states[key]='unknown';continue}
   if(key==='spouse_page'?marital!=='married':count===0){states[key]='optional';continue}
  }
  const current=files.filter(r=>r.data.category===key&&(!cutoff[key]||stamp(r)>=cutoff[key]));
  const attached=linked[key]&&rows.some(r=>r.type==='hr_file'&&r.data.caseId===linked[key]&&r.data.category===key&&acceptedPersonnelFile(r));
  states[key]=attached||current.some(acceptedPersonnelFile)?'approved':current.some(r=>r.data.reviewState==='pending')?'pending':current.some(r=>r.data.reviewState==='rejected')?'rejected':'missing';
 }
 const keys=(state:keyof typeof documentLabels)=>identityDocumentCategories.filter(k=>states[k]===state);
 const missing=keys('missing'),returned=keys('rejected'),waiting=keys('pending');
 const complete=!familyUnknown&&!missing.length&&!waiting.length&&!returned.length;
 const groups={} as Record<keyof typeof groupLabels,string>;
 for(const key of Object.keys(groupLabels) as (keyof typeof groupLabels)[]){
  const group=files.filter(r=>r.data.category===key||key==='dependent'&&['medical_commission','study_certificate'].includes(r.data.category));
  const dependent=key==='dependent'&&family.sourceIds.some(id=>['study','medical'].includes(events.get(id)?.data.familyEvent));
  const contract=key==='employment'&&rows.some(r=>r.type==='hr_contract'&&r.data.memberId===d.memberId&&r.data.finalizedAt);
  groups[key]=dependent||contract||group.some(acceptedPersonnelFile)?'ثبت شده':group.some(r=>r.data.reviewState==='pending')?'منتظر بررسی':group.some(r=>r.data.reviewState==='rejected')?'برگشتی':'ثبت نشده';
 }
 return {complete,missing,pending:waiting.length,waiting,returned,familyUnknown,states,groups,action:[...missing,...returned]};
}
export function personnelBaseApproved(data:any){return data.state==='active'&&!!(data.profileApprovedAt||data.identityCompleteAt);}
