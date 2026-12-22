import {warehouseRoleCatalog,isWarehouseKeeperProfile} from '@/lib/employee-workspaces';
import {namedKeeperRoot} from '@/lib/warehouse-tree';
import {mcpActor} from '@/lib/mcp/context';
import {materialWarehouses} from '@/lib/material-warehouses';
import {staffMissionProfileWork} from '@/lib/staff-mission-tasks';
import {runServiceRolePreview,serviceRolePreview} from '@/lib/service-role-preview';
import {runRepresentativeSample} from '@/lib/representative-sample';
import {profileWork} from '@/lib/profile-work';
import {operationSession,profileSession} from '@/lib/profile-review';
import {syncReceiptTemplates} from '@/lib/receipt-template-sync';
import {syncMaterialTasks} from '@/lib/material-tasks';
import {profileReviewCookie,profileJobRoles,profileScopeChoices,validProfileScope} from '@/lib/profile-review';
import {syncInventoryCounts} from '@/lib/inventory-counts';
import {requireAdmin,session,requireProfileAdmin,accessResponse,AccessError,checkOrigin} from '@/lib/authorization';
import {storage} from '@/lib/storage';
import {roleProfiles,type RoleProfile} from '@/lib/role-profiles';

const visibleProfile=(profile:RoleProfile)=>({...profile,links:profile.links.filter(link=>!link.taskOnly)});

export async function GET(request:Request){try{
 const admin=await requireProfileAdmin();
 const params=new URL(request.url).searchParams,id=params.get('profile');
 const profile=id?roleProfiles.find(p=>p.id===id):undefined;
 if(id&&!profile)throw new AccessError('پروفایل جایگاه پیدا نشد.',404);
 const json=(value:unknown)=>Response.json(value,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Authorization'}});
 const active=(await session()).profileReview;
 if(!profile){
  const rows=await storage().prepare("SELECT id,data FROM flow_entities WHERE type='material_warehouse' ORDER BY json_extract(data,'$.name'),id").all<{id:string;data:string}>();
  const warehouses=rows.results.map(w=>({...w,data:JSON.parse(w.data)})).filter(namedKeeperRoot);
  const catalog=warehouseRoleCatalog(warehouses);
  const centralWarehouseId=catalog.find(w=>w.central)?.warehouseId||'';
  const warehouseRoles=catalog.filter(w=>!w.central).map(({warehouseId:id,title,profileId,untyped})=>({id,title,profileId,untyped}));
  return json({profiles:roleProfiles.map(visibleProfile),warehouseRoles,centralWarehouseId,activeProfile:active?.id||''});
 }
 if(params.get('scopes')==='1')return json({buyerChoices:await profileScopeChoices(profile.id)});
 if(profile.id==='booth-manager')return json({profile:visibleProfile(profile),work:[],activeProfile:active?.id||'',unverified:[],personalPreview:false});
 if(!profile.operational)return json({profile:visibleProfile(profile),work:[],activeProfile:active?.id||'',unverified:[],personalPreview:!profile.pendingWorkflow});
 const buyerId=params.get('buyer')||(active?.id===profile.id?active.warehouseId||active.buyerId||active.missionId:'')||'';
 if(!await validProfileScope(profile.id,buyerId)&&buyerId)throw new AccessError('پرونده خریدار یا مأموریت معتبر برای این پروفایل لازم است.',400);
 if(profile.id==='sales-representative'&&!buyerId){
  const work=active?.id===profile.id?await runRepresentativeSample(profileSession(admin,profile.id,[]),async position=>(await profileWork(position)).work):[];
  return json({profile:visibleProfile(profile),work,activeProfile:active?.id||'',buyerChoices:await profileScopeChoices(profile.id),sample:true,unverified:[],personalPreview:false});
 }
 const previewWarehouses=isWarehouseKeeperProfile(profile.id)&&buyerId?await materialWarehouses():[];
 const previewPosition=profileSession(admin,profile.id,previewWarehouses,buyerId);
 if(serviceRolePreview(previewPosition)){
  return await runServiceRolePreview(previewPosition,async position=>{
   // Mission preview verifies the administrator separately from the role whose queue it reads.
   const missions=await mcpActor.run(admin,()=>staffMissionProfileWork(position));
   const {work,workHasMore}=await profileWork(position,missions);
   return json({profile:{...visibleProfile(profile),title:position.profileReview?.title||profile.title},work,workHasMore:!!workHasMore,activeProfile:active?.id||'',buyerId:position.profileReview?.buyerId||'',buyerChoices:[],unverified:[],personalPreview:false,sharedApplicationData:true});
  });
 }
 const templateSync=await syncReceiptTemplates(admin);if(templateSync.needsTaskSync)await syncMaterialTasks();await syncInventoryCounts();
 const buyerChoices=await profileScopeChoices(profile.id);
 const position=profileSession(admin,profile.id,(await storage().prepare("SELECT id,data FROM flow_entities WHERE type='material_warehouse'").all()).results.map((r:any)=>({...r,data:JSON.parse(r.data)})),buyerId);
 const {work,workHasMore}=await runServiceRolePreview(position,()=>profileWork(position));
 return json({profile:{...visibleProfile(profile),title:position.profileReview?.title||profile.title},work,workHasMore:!!workHasMore,activeProfile:active?.id||'',buyerId,buyerChoices,unverified:[],personalPreview:false});
 }catch(e){return accessResponse(e)||Response.json({error:'دریافت پروفایل نقش انجام نشد.'},{status:500,headers:{'Cache-Control':'no-store'}})}}

export async function POST(request:Request){try{
 checkOrigin(request);const u=await requireProfileAdmin(),b=await request.json() as any;
 if(['select_profile','exit_profile'].includes(b.mode)){
 if(b.confirmed!==true||typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id))throw new AccessError('تأیید انتخاب پروفایل لازم است.',400);
 const profile=b.mode==='select_profile'?roleProfiles.find(p=>p.id===b.profileId):null;if(b.mode==='select_profile'&&(!profile||!profileJobRoles[profile.id]))throw new AccessError('پروفایل معتبر نیست.',400);
 const buyerId=typeof b.buyerId==='string'?b.buyerId:'';
 if(profile&&!await validProfileScope(profile.id,buyerId,true)||!profile&&buyerId)throw new AccessError('پرونده خریدار یا مأموریت معتبر برای این پروفایل لازم است.',400);
 const operate=!!profile&&b.operate===true;
 if(operate&&profile){
  if(u.mustChangePassword||!(await session()).isAdmin)throw new AccessError('ابتدا به حساب اصلی مدیر برگردید.',403);
  try{await operationSession(u,profile.id,buyerId,b.id)}catch{throw new AccessError('نقش یا محدودهٔ فعال و واقعی را انتخاب کنید.',400)}
 }
 const target=profile?.id||'profiles',after=JSON.stringify({profileId:profile?.id||null,...(operate?{operate:true}:{}),...(buyerId?{buyerId}:{})}),prior:any=await storage().prepare('SELECT actor,target,action,after FROM access_audit WHERE id=?').bind(b.id).first();if(prior&&(prior.actor!==u.userId||prior.target!==target||prior.action!==b.mode||prior.after!==after))throw new AccessError('شناسه عملیات تکراری متفاوت است.',409);
 if(!profile&&b.selection!==undefined){
  if(typeof b.selection!=='string'||!/^[a-f0-9-]{36}$/i.test(b.selection))throw new AccessError('انتخاب معتبر نیست.',400);
  await storage().prepare("INSERT OR IGNORE INTO access_audit(id,actor,target,action,after,at) SELECT ?,actor,target,'role_exit','{}',? FROM access_audit WHERE id=? AND actor=? AND action='select_profile' AND json_extract(after,'$.operate')=1")
   .bind('role-exit:'+b.selection,new Date().toISOString(),b.selection,u.userId).run();
 }
 if(!prior)await storage().prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(b.id,u.userId,target,b.mode,after,new Date().toISOString()).run();
 const headers=new Headers({'Cache-Control':'no-store'});headers.append('Set-Cookie',profileReviewCookie+'='+ (profile?operate?'op.'+b.id:(profile.id+(buyerId?'~'+buyerId:'')):'')+'; Path=/; Max-Age='+(profile?14400:0)+'; HttpOnly; Secure; SameSite=Lax');headers.append('Set-Cookie','__Host-nafasyar-role-preview=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');return Response.json({saved:true,repeated:!!prior,profileId:profile?.id||null},{headers});
 }
 await requireAdmin();if(b.confirmed!==true||b.mode!=='production_position'||typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id)||typeof b.title!=='string'||!b.title.trim()||b.title.length>120)throw new AccessError('عنوان جایگاه و تأیید ایجاد لازم است.',400);
 const db=storage(),id='production-position:'+b.id,now=new Date().toISOString(),data={title:b.title.trim(),active:true,createdBy:u.userId},prior:any=await db.prepare('SELECT data FROM flow_entities WHERE id=?').bind(id).first();
 if(prior){if(JSON.stringify(JSON.parse(prior.data))!==JSON.stringify(data))throw new AccessError('شناسه تکراری با اطلاعات متفاوت است.',409);return Response.json({saved:true,repeated:true,id});}
 await db.batch([db.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'production_position',?,1,?,?)").bind(id,JSON.stringify(data),now,now),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),u.userId,id,'production_position_create',JSON.stringify(data),now)]);
 return Response.json({saved:true,id},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return accessResponse(e)||Response.json({error:'ایجاد جایگاه انجام نشد.'},{status:400});}}
