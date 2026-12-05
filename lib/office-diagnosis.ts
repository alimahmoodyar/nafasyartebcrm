import type {Session} from './permissions';
import {role} from './service-access';

export function officeTechnicalOnly(user:Session,domain:string){
 return domain==='home'&&!user.permissions.serviceAgentId&&role(user,'technician')
  &&!['support','coordinator','finance','manager'].some(name=>role(user,name));
}

export function projectTechnicalCase(row:any){
 const {customerTotal,internalPartsCost,repairInvoice,repairPayments,estimates,lines,laborLines,repairs,consent,customerPaid,...data}=row.data;
 return {...row,data:{...data,hasCustomerCharge:!!customerTotal&&customerTotal!=='0',
  lines:lines?.map(({customerUnitRial,customerPriceSource,customerTariffId,customerTariffRevision,...line}:any)=>line),
  laborLines:laborLines?.map(({customerRial,companyRial,formula,...line}:any)=>line),
  repairs:repairs?.map(({costRial,...line}:any)=>line),
  consent:consent?{approved:consent.approved,version:consent.version}:consent,
 }};
}
