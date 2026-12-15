export function familyAt(rows:any[],memberId:string,day:string){
 const employee=rows.find(r=>r.type==='hr_employee'&&r.data.memberId===memberId),base=employee?.data.familyBase;
 const applicable=!!base&&base.effective<=day;let maritalStatus=applicable?base.maritalStatus:'',childrenCount=applicable?base.childrenCount:null;
 const sources=rows.filter(r=>r.type==='hr_request'&&r.data.kind==='family'&&r.data.memberId===memberId&&r.data.state==='approved'&&r.data.effective<=day).sort((a,b)=>a.data.effective.localeCompare(b.data.effective)||(a.data.approvalOrder||0)-(b.data.approvalOrder||0)||String(a.updated||'').localeCompare(String(b.updated||''))||a.id.localeCompare(b.id));
 for(const r of sources){if(['study','medical'].includes(r.data.familyEvent))continue;if(r.data.familyEvent==='birth')childrenCount=childrenCount===null?null:childrenCount+1;else if(r.data.familyEvent==='administrative'){if(r.data.maritalStatus!==undefined)maritalStatus=r.data.maritalStatus;if(r.data.childrenCount!==undefined)childrenCount=r.data.childrenCount;}else maritalStatus=r.data.familyEvent==='marriage'?'married':'single';}
 return {day,maritalStatus,childrenCount,known:!!maritalStatus&&childrenCount!==null,sourceIds:sources.map(r=>r.id),baseFrom:base?.effective||employee?.data.start||'',benefitRule:'existing_approved_payroll_rules'};
}
