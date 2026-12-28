import {jobRoles} from './permissions';

// Only trusted SQL expressions go into these builders. Mailbox values are bound.
// Assigned roles take precedence over legacy grants, as in validatePermissions.
const staffRoles=jobRoles.filter(r=>r.grants.salesRoles?.includes('staff')||r.grants.flowRoles?.includes('sales'))
 .map(r=>"'"+r.id.replaceAll("'","''")+"'").join(',');
const customerKey=(alias:string)=>`COALESCE(NULLIF(${alias}.permissions->>'$.roleAssignment.salesAgentId',''),NULLIF(${alias}.permissions->>'$.salesAgentId',''))`;
export const internalPositionMember=`${customerKey('m')} IS NULL`;
const salesAlias='@role:sales-representative:';
const serviceAlias='@role:home-service-representative:';
const account=(address:string)=>`CASE
 WHEN ${address} LIKE '${salesAlias}%' THEN substr(${address},${salesAlias.length+1})
 WHEN ${address} LIKE '${serviceAlias}%' THEN substr(${address},${serviceAlias.length+1})
 ELSE ${address} END`;

// Both ends of a conversation are checked against the current assignment.
// Individual external role mailboxes identify the same customer. Shared company
// role mailboxes cannot substitute for a named expert or sales manager.
export function inboxPairSql(left:string,right:string){
 return `EXISTS (
 SELECT 1 FROM (SELECT ${left} AS src, ${right} AS dst) AS pair
 WHERE (pair.src<>'@profile:sales-representative' OR pair.dst='@profile:sales-manager')
 AND (pair.dst<>'@profile:sales-representative' OR pair.src='@profile:sales-manager')
 AND NOT EXISTS (
   SELECT 1 FROM app_members AS buyer
   WHERE buyer.id IN (${account('pair.src')},${account('pair.dst')})
   AND (${customerKey('buyer')} IS NOT NULL OR
     -- retireSalesLogin clears the customer permissions on the replaced login.
     (buyer.status<>'active' AND EXISTS (SELECT 1 FROM password_accounts retired
       WHERE retired.member_id=buyer.id AND retired.username='@replaced:'||buyer.id)))
   AND NOT EXISTS (
     SELECT 1 FROM flow_entities AS dossier JOIN app_members AS staff
       ON staff.id=CASE WHEN buyer.id=${account('pair.src')} THEN pair.dst ELSE pair.src END
     WHERE dossier.id=${customerKey('buyer')} AND dossier.type='sales_agent'
       AND dossier.data->>'$.active'=1 AND buyer.status='active' AND staff.status='active'
       AND ${customerKey('staff')} IS NULL
       AND COALESCE(staff.permissions->>'$.serviceAgentId','')=''
       AND COALESCE(staff.permissions->>'$.roleAssignment.serviceAgentId','')=''
       AND COALESCE(staff.permissions->>'$.hospitalCenterId','')=''
       AND CASE WHEN json_type(staff.permissions,'$.roleAssignment')='object' THEN
         EXISTS (SELECT 1 FROM json_each(staff.permissions,'$.roleAssignment.roles')
           WHERE value='sales_manager' OR (staff.id=dossier.data->>'$.ownerId' AND value IN (${staffRoles})))
       ELSE
         EXISTS (SELECT 1 FROM json_each(staff.permissions,'$.salesRoles')
           WHERE value='manager' OR (staff.id=dossier.data->>'$.ownerId' AND value='staff'))
         OR (staff.id=dossier.data->>'$.ownerId' AND EXISTS (SELECT 1 FROM json_each(staff.permissions,'$.flowRoles') WHERE value='sales'))
       END
   )
 ))`;
}

export const visibleThread=inboxPairSql("t.data->>'$.sender'","t.data->>'$.recipientId'");
export function inboxPrivacyGuard(db:D1Database,op:string,thread:{sender:string;recipientId:string}){
 // Recheck inside the atomic batch if the assignment changed during upload/send.
 return db.prepare(`UPDATE inventory_operations SET guard=CASE WHEN ${inboxPairSql('?','?')} THEN guard ELSE 0 END WHERE id=?`)
  .bind(thread.sender,thread.recipientId,op);
}
