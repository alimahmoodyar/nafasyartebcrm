import {isUnscopedRepresentative,storedAccessPermissions} from './permissions';
import {inboxPairSql,internalPositionMember,visibleThread} from './inbox-privacy';
import {storage} from './storage';
import {AccessError,can,realSession,session} from './authorization';
import {memberId,taskAccess} from './duties';
import type {Session} from './permissions';
import {roleProfiles} from './role-profiles';
import type {ProfileWork} from './role-profiles';
import {homeSalesTitle,legacyHomeSalesTitle} from './home-sales-title';
import {AsyncLocalStorage} from 'node:async_hooks';
export const inboxAssistantExecution=new AsyncLocalStorage<boolean>();
export const inboxDecode=(r:any)=>r?({...r,data:JSON.parse(r.data)}):null;
export async function inboxIdentity(u:Session){const id=await memberId(u);if(id)return id;if(u.isAdmin||u.profileReview||u.actingRole)return '@owner';throw new AccessError('حساب فعال برای مکاتبه یافت نشد.',403);}
// Operational notices still use the authenticated account. Interactive previews use a separate mailbox.
const profileAddress=(id:string)=>'@profile:'+id;
type InboxSession=Session & {inboxChannel?:'direct'|'history';directAccountFromPreview?:boolean};
export async function checkInboxPair(me:string,peer:string){
 if(!await storage().prepare(`SELECT 1 WHERE ${inboxPairSql('?','?')}`).bind(me,peer).first())
  throw new AccessError('گفت‌وگو یافت نشد.',404);
}
export async function requireInboxAccess(request?:Request):Promise<InboxSession>{
 const user=await session();
 if(user.permissions.hospitalCenterId)throw new AccessError('این حساب فقط به پنل مرکز بیمارستانی دسترسی دارد.',403);
 const params=request&&new URL(request.url).searchParams;
 const scope=params?.get('workspace'),channel=params?.get('channel');
 const inboxChannel=channel==='direct'||channel==='history'?channel:undefined;
 if(scope&&scope!=='personal'){
  const {memberCartable}=await import('./member-cartable');
  await memberCartable(user,request);
  if(inboxChannel!=='direct')return {...user,mailboxRole:scope,inboxChannel};
 }
 if(inboxChannel==='direct'&&user.profileReview&&!['sales-representative','home-service-representative'].includes(user.profileReview.id)){
  const authenticated=await realSession();
  if(authenticated.isAdmin&&authenticated.userId===user.userId)
   return {...authenticated,inboxChannel,directAccountFromPreview:true};
 }
 return {...user,inboxChannel};
}
export async function inboxMailbox(u:Session){
 if(u.mailboxRole){
  const role=roleProfiles.find(p=>p.id===u.mailboxRole)!;
  const external=u.permissions.salesAgentId||u.permissions.serviceAgentId;
  const id='@role:'+role.id+(external?':'+await inboxIdentity(u):'');
  return {id,name:external?u.name+' · '+role.title:role.title,profileTitle:role.title};
 }
 const preview=u.profileReview;
 if(!preview)return {id:await inboxIdentity(u),name:u.name,profileTitle:null};
 const profile=roleProfiles.find(p=>p.id===preview.id);
 if(!profile)throw new AccessError('پروفایل آزمایشی صندوق پیام پیدا نشد.',403);
 return {id:profileAddress(profile.id),name:profile.title+' (آزمایشی)',profileTitle:profile.title};
}
export function checkInboxMailbox(expected:unknown,actual:string){
 if(expected!=null&&expected!==actual)throw new AccessError('صندوق پیام عوض شده است. صفحه را دوباره باز کنید.',409);
}
async function readInboxPeople(u:InboxSession,me:string,onlyId?:string,firstPage=false){
 const db=storage();
 const memberQuery="SELECT m.id,m.name,m.unit,m.permissions,(SELECT f.revision FROM flow_entities f WHERE f.type='account_profile' AND f.id='profile:'||CASE WHEN EXISTS(SELECT 1 FROM password_accounts a WHERE a.member_id=m.id) THEN 'local:'||m.id ELSE m.subject END AND COALESCE(json_extract(f.data,'$.image'),'')<>'') AS hasPhoto FROM app_members m WHERE m.status='active'";
 const filtered=memberQuery+' AND '+inboxPairSql('?','m.id');
 const members=onlyId!==undefined?db.prepare(filtered+' AND m.id=?').bind(me,onlyId):
  db.prepare(filtered+' ORDER BY m.name,m.id'+(firstPage&&!u.permissions.serviceAgentId?' LIMIT 26':'')).bind(me);
 const [memberRows,owner]=await Promise.all([
  members.all(),
  !u.permissions.salesAgentId&&(onlyId===undefined||onlyId==='@owner')?db.prepare("SELECT (SELECT f.revision FROM flow_entities f WHERE f.type='account_profile' AND f.id='profile:'||i.subject AND COALESCE(json_extract(f.data,'$.image'),'')<>'') AS hasPhoto FROM app_identity i WHERE i.id='owner'").first<{hasPhoto:number}>():null
 ]);
 let users=memberRows.results as any[];
 if(!u.isAdmin&&u.permissions.serviceAgentId&&!u.permissions.salesAgentId)users=users.filter(r=>{const p=storedAccessPermissions(r.permissions);return !p.serviceAgentId&&p.serviceRoles?.some((x:string)=>['manager','coordinator'].includes(x))&&p.serviceDomains?.some((x:string)=>u.permissions.serviceDomains?.includes(x));});
 const photoUrl=(id:string,revision:number)=>'/api/inbox?avatar='+encodeURIComponent(id)+(u.inboxChannel==='direct'?'&channel=direct&v='+revision:'');
 const people=users.map(({id,name,unit,hasPhoto})=>({id,name,unit,avatarUrl:hasPhoto?photoUrl(id,hasPhoto):null}));

 if(owner)people.unshift({id:'@owner',name:'مدیر سامانه',unit:'مدیریت',avatarUrl:owner.hasPhoto?photoUrl('@owner',owner.hasPhoto):null});
 return people;
}
export async function accountInboxDirectory(u:InboxSession,firstPage=false,mailboxId?:string){
 const db=storage(),me=mailboxId??await inboxIdentity(u);
 const [people,positionRows,assignedRows]=await Promise.all([
  readInboxPeople(u,me,undefined,firstPage),
  db.prepare(`SELECT p.id,p.data,EXISTS(
   SELECT 1 FROM json_each(p.data,'$.members') item JOIN app_members m ON m.id=item.value
   WHERE NOT (${internalPositionMember})
  ) AS hasCustomer FROM flow_entities p WHERE p.type='position' AND json_extract(p.data,'$.active')=1 ORDER BY p.created,p.id`).all(),
  u.inboxChannel==='direct'?db.prepare(`SELECT m.id AS memberId,json_extract(b.value,'$.profileId') AS profileId
   FROM app_members m JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment'
   JOIN json_each(a.data,'$.bindings') b WHERE m.status='active'
   UNION
   SELECT id AS memberId,'home-sales' AS profileId FROM app_members
   WHERE status='active' AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(permissions) THEN permissions ELSE '{}' END,'$.roleAssignment.roles')
    WHERE value='home_sales')`).all():{results:[]}
 ]);
 const allowedPeople=new Set(people.map(person=>person.id));
 const positions=positionRows.results.map(inboxDecode).filter((r:any)=>(!u.permissions.serviceAgentId&&!r.hasCustomer)||r.data.members.some((id:string)=>allowedPeople.has(id))).map((r:any)=>({
  id:r.id,name:r.data.name===legacyHomeSalesTitle?homeSalesTitle:r.data.name,
  unit:r.data.unit,members:r.data.members.filter((id:string)=>allowedPeople.has(id))
 }));
 const titles=new Map<string,string[]>();
 for(const position of positions)for(const id of position.members){
  const names=titles.get(id)||[];
  if(position.name&&!names.includes(position.name))titles.set(id,[...names,position.name]);
 }
 if(u.inboxChannel==='direct'){
  const visible=new Set(people.map(person=>person.id));
  const roleNames=new Map(roleProfiles.map(role=>[role.id,role.title]));
  const assigned=assignedRows.results as {memberId:string;profileId:string}[];
  for(const {memberId,profileId} of assigned){
   const title=roleNames.get(profileId);
   if(!title||!visible.has(memberId))continue;
   const names=titles.get(memberId)||[];
   if(!names.includes(title))titles.set(memberId,[...names,title]);
  }
 }
 return {me,people:people.map(person=>({...person,positions:titles.get(person.id)||[]})),positions:!u.isAdmin&&(u.permissions.serviceAgentId||u.permissions.salesAgentId)?[]:positions};}
export async function inboxDirectory(u:InboxSession,firstPage=false){
 const mailbox=await inboxMailbox(u);
 if(u.inboxChannel==='history')return {me:mailbox.id,mailboxName:mailbox.name,profileTitle:mailbox.profileTitle,people:[],positions:[]};
 if(!u.profileReview){
  const directory=await accountInboxDirectory(u,firstPage,mailbox.id);
  if(u.inboxChannel==='direct')return {...directory,mailboxName:mailbox.name,profileTitle:null,positions:[]};
  const internal=!u.permissions.salesAgentId&&!u.permissions.serviceAgentId&&!u.permissions.hospitalCenterId;
  const roles=internal?roleProfiles.filter(p=>!['sales-representative','home-service-representative'].includes(p.id)&&p.operational&&'@role:'+p.id!==mailbox.id).map(p=>({id:'@role:'+p.id,name:p.title,unit:'صندوق نقش',avatarUrl:null,positions:['صندوق نقش']})):[];
  if(internal){
   const allowedIds=new Set(directory.people.map(person=>person.id));
   const bindings=(await storage().prepare("SELECT m.id,m.name,m.permissions,b.value AS binding FROM app_members m JOIN flow_entities a ON a.id='member-role-assignment:'||m.id AND a.type='member_role_assignment' JOIN json_each(a.data,'$.bindings') b WHERE m.status='active' AND json_extract(b.value,'$.profileId') IN ('sales-representative','home-service-representative')").all()).results;
   for(const row of bindings as {id:string;name:string;permissions:string;binding:string}[]){
    const b=JSON.parse(row.binding),p=storedAccessPermissions(row.permissions),agent=b.profileId==='sales-representative'?p.salesAgentId:p.serviceAgentId;
    if(!agent||agent!==b.agentId||!allowedIds.has(row.id))continue;
    const title=roleProfiles.find(role=>role.id===b.profileId)!.title;
    roles.push({id:'@role:'+b.profileId+':'+row.id,name:row.name+' · '+title,unit:'صندوق نقش',avatarUrl:null,positions:[title]});
   }
  }
  return {...directory,people:[...directory.people,...roles],me:mailbox.id,mailboxName:mailbox.name,profileTitle:mailbox.profileTitle};
 }
 const people=roleProfiles
  .filter(p=>profileAddress(p.id)!==mailbox.id
   &&(u.profileReview?.id!=='sales-representative'||p.id==='sales-manager')
   &&(p.id!=='sales-representative'||u.profileReview?.id==='sales-manager'))
  .map(p=>({id:profileAddress(p.id),name:p.title,unit:'آزمایشی'}));
 return {me:mailbox.id,mailboxName:mailbox.name,profileTitle:mailbox.profileTitle,people,positions:[]};
}
export async function inboxContactAvatar(u:InboxSession,id:string){
 // Use the same directory permission filters but look up only the requested photo.
 const directory=u.inboxChannel==='direct'&&!u.profileReview&&!u.mailboxRole
  ?{profileTitle:null,people:await readInboxPeople(u,await inboxIdentity(u),id)}
  :await inboxDirectory(u);
 if(directory.profileTitle||!directory.people.some(p=>p.id===id&&'avatarUrl' in p&&p.avatarUrl))throw new AccessError('عکس مخاطب در دسترس نیست.',404);
 const db=storage();
 const account=id==='@owner'
  ?await db.prepare("SELECT subject AS account FROM app_identity WHERE id='owner'").first<{account:string|null}>()
  :await db.prepare("SELECT CASE WHEN EXISTS(SELECT 1 FROM password_accounts a WHERE a.member_id=m.id) THEN 'local:'||m.id ELSE m.subject END AS account FROM app_members m WHERE m.id=? AND m.status='active'").bind(id).first<{account:string|null}>();
 const row=account?.account?await db.prepare("SELECT json_extract(data,'$.image') AS image FROM flow_entities WHERE id=? AND type='account_profile'").bind('profile:'+account.account).first<{image:string|null}>():null;
 if(!row?.image)throw new AccessError('عکس مخاطب در دسترس نیست.',404);
 return Uint8Array.from(atob(row.image),c=>c.charCodeAt(0));
}
export async function inboxRecipientDirectory(u:InboxSession,id:unknown,mailbox:Awaited<ReturnType<typeof inboxMailbox>>){
 if(u.inboxChannel!=='direct'||u.profileReview||u.mailboxRole)return inboxDirectory(u);
 const people=typeof id==='string'&&id.length<=200?await readInboxPeople(u,mailbox.id,id):[];
 return {me:mailbox.id,mailboxName:mailbox.name,profileTitle:null,people,positions:[]};
}
export async function positionMembers(id:string){const p:any=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='position' AND json_extract(data,'$.active')=1").bind(id).first();if(!p)return [];const ids=JSON.parse(p.data).members||[];const active=(await storage().prepare(`SELECT m.id FROM app_members m WHERE m.status='active' AND ${internalPositionMember}`).all()).results as any[];return ids.filter((id:string)=>active.some(a=>a.id===id));}
const legacyDirect=(data:any)=>[data.sender,data.recipientId].some(value=>typeof value==='string'&&value.startsWith('@role:'));
const matchesInboxChannel=(u:InboxSession,data:any)=>!u.inboxChannel||data.kind==='message'&&data.recipientType==='person'&&(u.inboxChannel==='history'?legacyDirect(data):!legacyDirect(data));
export async function conversationFiles(user:InboxSession,query:URLSearchParams){
 const me=(await inboxMailbox(user)).id;
 checkInboxMailbox(query.get('mailbox'),me);
 const peer=query.get('peer'),before=query.get('before'),beforeId=query.get('beforeId');
 if(!user.inboxChannel||!peer||peer===me||peer.length>256||!!before!==!!beforeId)
  throw new AccessError('درخواست سابقهٔ پیوست معتبر نیست.',400);
 if(!matchesInboxChannel(user,{sender:me,recipientId:peer,kind:'message',recipientType:'person'}))
  throw new AccessError('گفت‌وگو یافت نشد.',404);
 await checkInboxPair(me,peer);
 const sql=`SELECT f.id,f.created,
  json_extract(f.data,'$.thread') AS thread,json_extract(f.data,'$.filename') AS filename,
  json_extract(f.data,'$.authorName') AS authorName,json_extract(f.data,'$.byteSize') AS byteSize
  FROM flow_entities f JOIN flow_entities t ON t.id=json_extract(f.data,'$.thread')
  WHERE f.type='inbox_file' AND COALESCE(json_extract(f.data,'$.purpose'),'document')<>'voice'
  AND t.type='inbox_thread' AND json_extract(t.data,'$.kind')='message' AND json_extract(t.data,'$.recipientType')='person'
  AND ((json_extract(t.data,'$.sender')=? AND json_extract(t.data,'$.recipientId')=?)
    OR (json_extract(t.data,'$.sender')=? AND json_extract(t.data,'$.recipientId')=?))`;
 const args=[me,peer,peer,me];
 if(before&&beforeId)args.push(before,beforeId);
 const page=(await storage().prepare(sql+(before?' AND (f.created,f.id)<(?,?)':'')+' ORDER BY f.created DESC,f.id DESC LIMIT 101').bind(...args).all()).results;
 const files=page.slice(0,100),last=files.at(-1);
 return {files,next:page.length>100&&last?{before:last.created,beforeId:last.id}:null};
}
export async function inboxAccess(id:string,u:InboxSession,knownMailbox?:Awaited<ReturnType<typeof inboxMailbox>>){const [entry,mailbox]=await Promise.all([storage().prepare(`SELECT t.* FROM flow_entities t WHERE t.id=? AND t.type='inbox_thread' AND ${visibleThread}`).bind(id).first(),knownMailbox||inboxMailbox(u)]),row=inboxDecode(entry),me=mailbox.id;if(!row||!matchesInboxChannel(u,row.data))throw new AccessError('گفت‌وگو یافت نشد.',404);const d=row.data,recipients=d.recipientType==='position'?await positionMembers(d.recipientId):[d.recipientId];if(d.sender!==me&&!recipients.includes(me))throw new AccessError('گفت‌وگو یافت نشد.',404);const responsible=d.recipientType==='person'?d.recipientId:recipients.includes(d.assignee)?d.assignee:'';return {...row,me,mailboxName:mailbox.name,profileTitle:mailbox.profileTitle,isSender:d.sender===me,isRecipient:recipients.includes(me),responsible,canWork:recipients.includes(me)&&responsible===me};}
export async function inboxLink(u:Session,link:any){if(!link?.id||!link?.section)return null;const db=storage();if(link.reminderKind){const {reminderSources}=await import('./reminder-sources'),{reminderNavigation}=await import('./reminder-contract');if(!Object.hasOwn(reminderNavigation,link.reminderKind)||!(await reminderSources(u,link.reminderKind,link.id)).some(r=>r.id===link.id))throw new AccessError('دسترسی پرونده مرتبط ندارید.',404);return {section:reminderNavigation[link.reminderKind],id:link.id,reminderKind:link.reminderKind};}if(link.section==='tasks'&&link.id.startsWith('receipt-note:'))await (await import('./receipt-observations')).receiptObservationAccess(u,link.id.slice('receipt-note:'.length));else if(link.section==='tasks')await taskAccess(link.id,u);else if(link.section==='assets'){await (await import('./assets')).assetAccess(u,link.id);}else if(link.section==='transport'){await (await import('./transport')).transportAccess(u,link.id);}else if(link.section==='after-sales'){await (await import('./after-sales')).caseAccess(link.id,u);}else if(link.section==='sourcing'){if(!u.isAdmin&&!u.permissions.supplyRoles?.length)throw new AccessError('دسترسی ندارید.',403);if(!await db.prepare("SELECT id FROM flow_entities WHERE id=? AND type='sourcing_plan'").bind(link.id).first())throw new AccessError('برنامه یافت نشد.',404);}else{const r:any=await db.prepare('SELECT kind FROM records WHERE id=?').bind(link.id).first();if(!r||r.kind!==link.section||!can(u,r.kind,'read'))throw new AccessError('دسترسی پرونده ندارید.',404);}return {section:link.section,id:link.id};}
export const inboxClosed=(state:string)=>['completed','closed','cancelled'].includes(state);
export async function inboxState(thread:string,me:string){const row:any=await storage().prepare("SELECT data FROM flow_entities WHERE id=? AND type='inbox_state'").bind('inbox-state:'+thread+':'+me).first();return row?JSON.parse(row.data):{readRevision:0,snoozeUntil:''};}
function incomingUnreadSql(thread:string,revision:string,readRevision:string){
 return `SELECT COUNT(*) FROM flow_entities m
  WHERE m.type='inbox_message' AND json_extract(m.data,'$.thread')=${thread}
  AND m.data->>'$.author'<>? AND m.data->>'$.mode'!='deleted'
  AND COALESCE(m.data->>'$.sentRevision',${revision})>${readRevision}`;
}
export async function inboxView(t:any,savedState?:any){const state=savedState||await inboxState(t.id,t.me),d=t.data,needsReview=t.isSender&&d.state==='submitted',needsWork=d.kind==='request'&&t.isRecipient&&(!t.responsible||t.canWork)&&!inboxClosed(d.state)&&d.state!=='submitted';
 const seen=state.readRevision||0;
 let unread=seen<t.revision;
 if(unread&&d.kind==='message'&&d.recipientType==='person'){
  const remaining=t.directUnread??(await storage().prepare(`SELECT (${incomingUnreadSql('?','?','?')}) AS n`).bind(t.id,t.me,t.revision,seen).first<{n:number}>())?.n;
  unread=Number(remaining)>0;
 }
 return {id:t.id,revision:t.revision,created:t.created,updated:t.updated,...d,isSender:t.isSender,isRecipient:t.isRecipient,canWork:t.canWork,responsible:t.responsible,unread,snoozeUntil:state.snoozeUntil,needsReview,overdue:!!d.due&&Date.parse(d.due)<Date.now()&&!inboxClosed(d.state),needsAttention:(!state.snoozeUntil||Date.parse(state.snoozeUntil)<=Date.now())&&(unread||needsReview||needsWork)};}
// Direct conversations always have two personal addresses. Both state lookups
// use their exact primary keys, including when a participant has yet to read.
function directThreadFilter(channel:'direct'|'history'){
 const roleAddress="(json_extract(t.data,'$.sender') LIKE '@role:%' OR json_extract(t.data,'$.recipientId') LIKE '@role:%')";
 return ` WHERE t.type='inbox_thread' AND json_extract(t.data,'$.kind')='message' AND json_extract(t.data,'$.recipientType')='person'
  AND (json_extract(t.data,'$.sender')=? OR json_extract(t.data,'$.recipientId')=?)
  AND ${channel==='history'?'':'NOT '}${roleAddress} AND ${visibleThread}`;
}
const directSeen="COALESCE(own.data->>'$.readRevision',0)";
// Count stored incoming messages. For older messages without a sent revision,
// cap the count at the number of revisions after the last read.
const directUnreadCount=`CASE WHEN t.revision>${directSeen}
 THEN MIN(t.revision-${directSeen},(${incomingUnreadSql('t.id','t.revision',directSeen)}))
 ELSE 0 END`;
export async function unreadDirectMessages(me:string){
 const sql=`SELECT t.id,t.revision,CASE WHEN t.data->>'$.sender'=? THEN t.data->>'$.recipientId' ELSE t.data->>'$.sender' END AS peer,
  ${directUnreadCount} AS unread FROM flow_entities t
  LEFT JOIN flow_entities own ON own.id='inbox-state:'||t.id||':'||? AND own.type='inbox_state'`;
 const rows=await storage().prepare(sql+directThreadFilter('direct')+" AND t.revision>"+directSeen).bind(me,me,me,me,me).all<{id:string;revision:number;peer:string;unread:number}>();
 const threads=rows.results.filter(t=>t.unread>0);
 return {count:threads.reduce((sum,t)=>sum+t.unread,0),threads};
}
export async function directInboxList(me:string,channel:'direct'|'history',availabilityOnly:boolean){
 const where=directThreadFilter(channel);
 const db=storage();
 if(availabilityOnly){
  const found=await db.prepare('SELECT 1 FROM flow_entities t'+where+' LIMIT 1').bind(me,me).first();
  return {available:!!found,threads:[],limited:false};
 }
 const query=`SELECT t.*,${directUnreadCount} AS directUnread,own.data AS ownState,COALESCE(json_extract(peer.data,'$.readRevision'),0) AS peerReadRevision FROM flow_entities t
  LEFT JOIN flow_entities own ON own.id='inbox-state:'||t.id||':'||? AND own.type='inbox_state'
  LEFT JOIN flow_entities peer ON peer.id='inbox-state:'||t.id||':'||
   CASE WHEN json_extract(t.data,'$.sender')=? THEN json_extract(t.data,'$.recipientId') ELSE json_extract(t.data,'$.sender') END AND peer.type='inbox_state'`;
 const rows=(await db.prepare(query+where+' ORDER BY t.updated DESC,t.id LIMIT 301').bind(me,me,me,me,me).all()).results;
 const threads=await Promise.all(rows.slice(0,300).map(async row=>{
  const t=inboxDecode(row),d=t.data,isRecipient=d.recipientId===me;
  const state=t.ownState?JSON.parse(t.ownState):{readRevision:0,snoozeUntil:''};
  const thread=await inboxView({...t,me,isSender:d.sender===me,isRecipient,responsible:d.recipientId,canWork:isRecipient},state);
  return {...thread,unreadCount:thread.unread?Number(t.directUnread):0,peerReadRevision:Number(t.peerReadRevision)};
 }));
 return {available:threads.length>0,threads,limited:rows.length>300};
}
export async function inboxList(u:InboxSession,requestsOnly=false){
 const me=(await inboxMailbox(u)).id;
 const direct=" AND json_extract(t.data,'$.kind')='message' AND json_extract(t.data,'$.recipientType')='person'";
 const roleAddress="(json_extract(t.data,'$.sender') LIKE '@role:%' OR json_extract(t.data,'$.recipientId') LIKE '@role:%')";
 const channel=u.inboxChannel==='history'?direct+' AND '+roleAddress:u.inboxChannel==='direct'?direct+' AND NOT '+roleAddress:'';
 const openRequests=requestsOnly?" AND json_extract(t.data,'$.kind')='request' AND json_extract(t.data,'$.state') NOT IN ('completed','closed','cancelled')":'';
 const db=storage();
 const query=`SELECT t.*,own.data AS ownState,
  CASE WHEN json_extract(t.data,'$.kind')='message' AND json_extract(t.data,'$.recipientType')='person' THEN ${directUnreadCount} END AS directUnread
  FROM flow_entities t
  LEFT JOIN flow_entities own ON own.id='inbox-state:'||t.id||':'||? AND own.type='inbox_state'
  WHERE t.type='inbox_thread' AND ${visibleThread} AND (json_extract(t.data,'$.sender')=?
  OR (json_extract(t.data,'$.recipientType')='person' AND json_extract(t.data,'$.recipientId')=?)
  OR (json_extract(t.data,'$.recipientType')='position' AND EXISTS(SELECT 1 FROM flow_entities p,json_each(p.data,'$.members') member JOIN app_members m ON m.id=member.value
  WHERE ${internalPositionMember} AND p.type='position' AND p.id=json_extract(t.data,'$.recipientId') AND json_extract(p.data,'$.active')=1 AND m.id=?)))`;
 const rows=(await db.prepare(query+channel+openRequests+' ORDER BY t.updated DESC,t.id LIMIT 301').bind(me,me,me,me,me).all()).results;
 if(!rows.length)return {threads:[],limited:false};
 const positions=(await db.prepare("SELECT id,data FROM flow_entities WHERE type='position' AND json_extract(data,'$.active')=1").all()).results as any[];
 const active=(await db.prepare(`SELECT m.id FROM app_members m WHERE m.status='active' AND ${internalPositionMember}`).all()).results as any[];
 const threads=[];
 for(const row of rows.slice(0,300)){
  const t=inboxDecode(row),d=t.data,p=positions.find(p=>p.id===d.recipientId);
  const recipients=d.recipientType==='person'?[d.recipientId]:(p?JSON.parse(p.data).members.filter((id:string)=>active.some(a=>a.id===id)):[]);
  const responsible=d.recipientType==='person'?d.recipientId:recipients.includes(d.assignee)?d.assignee:'';
  const state=t.ownState?JSON.parse(t.ownState):{readRevision:0,snoozeUntil:''};
  threads.push(await inboxView({...t,me,isSender:d.sender===me,isRecipient:recipients.includes(me),responsible,canWork:recipients.includes(me)&&responsible===me},state));
 }
 return {threads,limited:rows.length>300};
}

export async function inboxActionableWork(u:InboxSession){
 const {threads,limited}=await inboxList(u,true);
 const work:ProfileWork[]=threads.flatMap(thread=>{
  const review=thread.needsReview===true;
  if(!review&&(!thread.isRecipient||thread.state==='submitted'||thread.responsible&&!thread.canWork||thread.isSender))return [];
  return [{
   id:'inbox:'+thread.id,title:thread.title,section:'tasks',target:'inbox-work:'+thread.id,
   sourceId:thread.senderName,state:'open',due:thread.due,review,context:'درخواست کاری',
   instructions:review?'نتیجهٔ ثبت‌شده را بررسی کنید و تأیید کنید یا برای اصلاح بفرستید.':thread.canWork?'کار را انجام دهید و نتیجه را برای تأیید درخواست‌کننده ثبت کنید.':'مسئولیت درخواست را بپذیرید و نتیجهٔ کار را ثبت کنید.',
  }];
 });
 return {work,limited};
}

/** Shared authenticated create preparation for immediate and scheduled requests. Caller commits atomically. */
export async function prepareInboxCreate(u:Session,b:any,now=new Date(),mailboxDirectory?:Awaited<ReturnType<typeof inboxDirectory>>){
 const fail=(s:string):never=>{throw new AccessError(s,400)},req=(v:any,max:number)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('متن الزامی یا طول نامعتبر است.');return v.trim();};
 const dir=mailboxDirectory||await accountInboxDirectory(u),me=dir.me;if(!['person','position'].includes(b.recipientType))fail('نوع گیرنده معتبر نیست.');
 const recipient:any=(b.recipientType==='person'?dir.people:dir.positions).find((x:any)=>x.id===b.recipientId);if(!recipient)fail('گیرنده فعال انتخاب کنید.');
 if(b.recipientType==='person'&&recipient.id===me||b.recipientType==='position'&&!recipient.members.some((x:string)=>x!==me))fail('گیرنده باید شخص دیگری یا سمتی دارای همکار فعال باشد.');
 if(!['message','request'].includes(b.kind)||!['normal','urgent'].includes(b.priority))fail('نوع یا اولویت معتبر نیست.');
 let due='';if(b.kind==='request'){const value=req(b.due,40);if(!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:00\+03:30$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value.slice(0,10)).toISOString().slice(0,10)!==value.slice(0,10)||Date.parse(value)<=now.getTime())fail('مهلت آینده با ساعت تهران انتخاب کنید.');due=new Date(value).toISOString();}
 if(isUnscopedRepresentative(u)&&b.link?.id)fail('اتصال پرونده در صندوق آزمایشی نماینده در دسترس نیست.');
 const data={title:req(b.title,180),kind:b.kind,priority:b.priority,sender:me,senderName:mailboxDirectory?.mailboxName||u.name,recipientType:b.recipientType,recipientId:recipient.id,recipientName:recipient.name,assignee:b.recipientType==='person'?recipient.id:'',state:'open',due,link:b.link?.id?await inboxLink(u,b.link):null};
 return {data,body:req(b.body,12000),recipient,me};
}
export function inboxCreateGuards(db:D1Database,op:string,recipientType:string,recipientId:string){
 const external=/^@role:(sales-representative|home-service-representative):(.+)$/.exec(recipientId);
 if(external&&recipientType==='person')return [db.prepare("UPDATE inventory_operations SET guard=CASE WHEN EXISTS(SELECT 1 FROM app_members m JOIN flow_entities a ON a.id='member-role-assignment:'||m.id JOIN json_each(a.data,'$.bindings') b WHERE m.id=? AND m.status='active' AND json_extract(b.value,'$.profileId')=?) THEN guard ELSE 0 END WHERE id=?").bind(external[2],external[1],op)];
 const sql=recipientType==='position'?"EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND type='position' AND json_extract(data,'$.active')=1)":"EXISTS(SELECT 1 FROM app_members WHERE id=? AND status='active')";
 // The preview directory validates fixed profile addresses. They have no mutable member row.
 if(recipientType==='person'&&(recipientId==='@owner'||roleProfiles.some(p=>profileAddress(p.id)===recipientId||p.operational&&'@role:'+p.id===recipientId)))return [];
 return [db.prepare('UPDATE inventory_operations SET guard=CASE WHEN '+sql+' THEN guard ELSE 0 END WHERE id=?').bind(recipientId,op)];
}
