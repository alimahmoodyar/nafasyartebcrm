import {accessPermissions} from './permissions';
import type {Session} from './permissions';
export const salesRep=(u:Session)=>!!accessPermissions(u.permissions).salesAgentId;
export const salesManager=(u:Session)=>u.isAdmin||!salesRep(u)&&!!accessPermissions(u.permissions).salesRoles?.includes('manager');
export const salesStaff=(u:Session)=>salesManager(u)||!salesRep(u)&&(!!accessPermissions(u.permissions).salesRoles?.includes('staff')||!!accessPermissions(u.permissions).flowRoles?.includes('sales'));
export const homeSalesStaff=(u:Session)=>u.actingRole?u.actingRole.id==='home-sales':u.profileReview?u.profileReview.id==='home-sales':!!accessPermissions(u.permissions).roleAssignment?.roles.includes('home_sales');
// Profile review is supplied by the server after authenticating the administrator.
export const homeSalesAdminReview=(u:Session)=>(u.actingRole||u.profileReview)?.id==='home-sales';
// Financial access is not a proxy for sales access. Treasury and purchasing
// finance roles must not inherit the sales pipeline or its reports.
export const salesFinance=(u:Session)=>u.isAdmin||!salesRep(u)&&!!accessPermissions(u.permissions).salesRoles?.includes('finance');
export const salesViewer=(u:Session)=>!salesRep(u)&&!!accessPermissions(u.permissions).salesRoles?.includes('viewer');
// Management reporting is independent from authority to operate sales.
export const salesReportRead=(u:Session)=>{const p=accessPermissions(u.permissions);return salesManager(u)||!p.salesAgentId&&!p.serviceAgentId&&!p.hospitalCenterId&&!!p.salesRoles?.includes('report_viewer');};
export const salesRead=(u:Session)=>salesRep(u)||salesStaff(u)||salesFinance(u)||salesViewer(u)||salesReportRead(u);
export const salesWarehouse=(u:Session)=>u.isAdmin||!salesRep(u)&&!!accessPermissions(u.permissions).flowRoles?.includes('inventory')&&(!accessPermissions(u.permissions).warehouses||accessPermissions(u.permissions).warehouses?.includes('quarantine'));
