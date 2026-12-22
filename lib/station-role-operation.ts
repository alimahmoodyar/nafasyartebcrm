import type {Session} from './permissions';
import {storage} from './storage';
// Native station requests do not carry browser cookies. Bind only the issued
// ticket digest to the specific administrator selection, never to an employee.
export async function bindAdminTicket(actor:Session,digest:string){
 if(actor.actingRole?.id!=='board-operator')return;
 await storage().prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'role_station_ticket','{}',?)")
  .bind('station-role:'+digest,actor.userId,actor.actingRole.selection,new Date().toISOString()).run();
}
export function adminTicketCheck(actor:string,digest:string){
 const sql=`SELECT 1 FROM access_audit t JOIN access_audit a ON a.id=t.target AND a.actor=t.actor
  WHERE t.id=? AND t.action='role_station_ticket' AND a.actor=? AND a.target='board-operator'
  AND a.action='select_profile' AND json_extract(a.after,'$.operate')=1 AND a.at>?
  AND NOT EXISTS(SELECT 1 FROM access_audit e WHERE e.id='role-exit:'||a.id)
  AND EXISTS(SELECT 1 FROM app_identity i WHERE (i.id='owner' AND i.subject=a.actor)
   OR (i.id='local_admin' AND 'local:'||i.subject=a.actor AND EXISTS(
    SELECT 1 FROM app_members m WHERE m.id=i.subject AND m.status='active')))`;
 return {sql,args:['station-role:'+digest,actor,new Date(Date.now()-14400000).toISOString()]};
}
