import {financialWorkflowRole} from './financial-workflow-roles';
import type {Session} from './permissions';
import {salesFinance,salesRep} from './sales-access';

// Same operational grants as salesBankRoles. A sales manager alone has no reconciliation actions.
export function canUseSalesBank(user:Session){
 return !salesRep(user)&&!user.permissions.serviceAgentId&&!user.permissions.hospitalCenterId&&
  (salesFinance(user)||financialWorkflowRole(user.permissions,'',[],'treasury'));
}

export const salesManagerProfileId='sales-manager';
export const salesEventTargets={
 directory:'sales-events:directory',
 visits:'sales-events:visits',
 materials:'sales-events:materials',
} as const;
export type SalesEventEntry=keyof typeof salesEventTargets;

export function salesEventEntry(target:string):SalesEventEntry|undefined{
 return (Object.keys(salesEventTargets) as SalesEventEntry[]).find(key=>salesEventTargets[key]===target);
}
