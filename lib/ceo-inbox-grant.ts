import {AccessError} from './authorization';
import {storage} from './storage';
import {memberCartable} from './member-cartable';
import {localPrincipal} from './password-auth';
import {mcpActor} from './mcp/context';
import type {McpPrincipal} from './mcp/auth';
import type {Session} from './permissions';

const denied=()=>new AccessError('مجوز مشاهدهٔ صندوق مدیرعامل فعال نیست.',403);
const action='ceo_inbox_consent';
const checkCEO=async (user:Session)=>{
 if(user.isAdmin||user.profileReview||user.rolePreview||user.mustChangePassword||!user.userId.startsWith('local:'))throw denied();
 await memberCartable(user,new Request('https://localhost/api/inbox?workspace=ceo'));
};
type Candidate={id:string;name:string;expires:string;subject:string;created:string};
async function candidates(){
 const rows=await storage().prepare(`SELECT t.id,t.name,t.subject,t.expires,t.created FROM mcp_tokens t
 JOIN app_identity i ON i.id='local_admin' AND t.subject='local:'||i.subject
 WHERE t.scope='read' AND t.revoked=0 AND t.expires>? AND (length(t.id)=36 OR (t.id LIKE 'dot:reports:%' AND t.token_hash LIKE 'access:%')) ORDER BY t.created DESC`).bind(new Date().toISOString()).all<Candidate>();
 return rows.results;
}
async function latest(id:string){
 return storage().prepare('SELECT actor,after FROM access_audit WHERE action=? AND target=? ORDER BY at DESC,rowid DESC LIMIT 1')
 .bind(action,id).first<{actor:string;after:string}>();
}
export async function ceoConsent(user:Session,id?:string,enabled?:boolean){
 if(mcpActor.getStore())throw denied();
 await checkCEO(user);
 const tokens=await candidates();
 if(id!==undefined){
  if(typeof enabled!=='boolean'||!tokens.some(t=>t.id===id))throw denied();
  await storage().prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)')
   .bind(crypto.randomUUID(),user.userId,id,action,JSON.stringify({enabled}),new Date().toISOString()).run();
 }
 return Promise.all(tokens.map(async t=>{
  const grant=await latest(t.id);
  return {id:t.id,name:t.name,expires:t.expires,created:t.created,enabled:grant?.actor===user.userId&&JSON.parse(grant.after).enabled===true};
 }));
}
export async function authorizedCEO(p:McpPrincipal){
 if(!p.tokenId||p.scope!=='read'||!p.user.isAdmin||p.user.profileReview||p.user.rolePreview)throw denied();
 const token=(await candidates()).find(t=>t.id===p.tokenId&&t.subject===p.user.userId);
 if(!token)throw denied();
 const grant=await latest(token.id);
 if(!grant?.actor.startsWith('local:')||JSON.parse(grant.after).enabled!==true)throw denied();
 const user=await localPrincipal(grant.actor.slice(6));
 if(!user)throw denied();
 await checkCEO(user);
 return user;
}
