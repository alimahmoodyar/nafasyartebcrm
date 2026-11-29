import type {Session} from './permissions';
import {domainWriteAccess} from './service-access';

export function hospitalRegistrySpecialist(user:Session){
 const p=user.permissions;
 if(p.hospitalCenterId||p.serviceAgentId||p.salesAgentId||p.serviceRoles?.includes('agent')||
    p.salesRoles?.includes('agent')||!domainWriteAccess(user,'hospital'))return false;
 if(user.profileReview)return user.profileReview.id==='hospital-service';
 if(user.assignedProfileIds?.length)return user.assignedProfileIds.includes('hospital-service');
 // Existing hospital specialist accounts created with the original access preset.
 return ['support','intake','technician'].every(role=>p.serviceRoles?.includes(role));
}
