import type {Session} from './permissions';
import {storage} from './storage';
import {localDay} from './persian-date';
import {documentState, reminderPhase, type FleetAlert, type FleetDocument, type DocumentKind} from './fleet-documents';

// No queue per employee: changing the office assignment or renewing a document
// changes the next existing reminder refresh, even if a scheduled tick was missed.
export async function fleetAlerts(user:Session, now=new Date(), page=0) {
  const db=storage();
  const role=user.actingRole||user.profileReview;
  const p=user.permissions;
  if(role ? role.id!=='office-manager' : user.isAdmin || p.salesAgentId || p.serviceAgentId || p.hospitalCenterId ||
    p.salesRoles?.includes('agent') || p.serviceRoles?.includes('agent')) return [];
  if(!role){
    const granted=await db.prepare(`SELECT 1 FROM flow_entities
      WHERE id='member-role-assignment:' || (SELECT id FROM app_members WHERE status='active'
        AND (subject=? OR id=?) ORDER BY CASE WHEN subject=? THEN 0 ELSE 1 END LIMIT 1)
      AND type='member_role_assignment' AND EXISTS (SELECT 1 FROM json_each(data,'$.bindings') b
        WHERE json_extract(b.value,'$.profileId')='office-manager')`)
      .bind(user.userId,user.userId.replace(/^local:/,''),user.userId).first();
    if(!granted)return [];
  }
  const today=localDay(now);
  const rows=await db.prepare(`SELECT v.id vehicle,json_extract(v.data,'$.name') name,json_extract(v.data,'$.plate') plate,
    doc.key kind,doc.value document FROM flow_entities v JOIN json_each(v.data,'$.documents') doc
    WHERE v.type='fleet_vehicle' AND (json_extract(doc.value,'$.end')<=date(?,'+30 day')
      OR (json_extract(doc.value,'$.start')>? AND json_extract(doc.value,'$.start')>date(json_extract(doc.value,'$.priorEnd'),'+1 day')))
    ORDER BY json_extract(doc.value,'$.end'),v.id,doc.key LIMIT 21 OFFSET ?`)
    .bind(today,today,page*20).all<{vehicle:string;name:string;plate:string;kind:DocumentKind;document:string}>();
  return rows.results.map(({document,...v}):FleetAlert=>{
    const d:FleetDocument=JSON.parse(document);
    const {days,label,gap}=documentState(d,today);
    const phase=gap?'gap-'+today:reminderPhase(days,today);
    return {...v,days,label,gap,end:d.end,key:d.id+':'+phase};
  });
}
