import type {Session} from './permissions';

export function agencyAccess(u: Session) {
 const p=u.permissions;
 const internal=!p.serviceAgentId&&!p.salesAgentId&&!p.hospitalCenterId&&!p.salesRoles?.includes('agent')&&!p.serviceRoles?.includes('agent');
 const home=internal&&p.serviceDomains?.includes('home')===true;
 const manager=u.isAdmin||home&&p.serviceRoles?.includes('manager')===true;
 return {manager,edit:manager||home&&p.serviceRoles?.includes('coordinator')===true};
}

export function agencyStatus(data: {active?: boolean; onboarding?: {state?: string}}) {
 const state=data.onboarding?.state;
 if(state==='pending'||state==='returned')return state;
 return data.active?'active':state==='draft'?'draft':'inactive';
}

export const agencyStatuses: Record<string,string>={
 draft:'پیش‌نویس',pending:'منتظر تأیید مدیر',returned:'برگشت برای تکمیل',active:'فعال',inactive:'غیرفعال'
};
