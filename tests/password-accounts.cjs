const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {DatabaseSync}=require('node:sqlite');const root=path.resolve(__dirname,'..');const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of fs.readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')&&(!process.env.TEST_PRE_PASSWORD_MIGRATION||f<'0017')).sort())sql.exec(fs.readFileSync(path.join(root,'drizzle',f),'utf8'));
const db={prepare(q){let args=[];return{bind(...a){args=a;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:sql.prepare(q).run(...args).changes}}}}},async batch(stmts){sql.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map();const bucket={async put(k,b){objects.set(k,b.slice(0));return {key:k}},async get(k){const b=objects.get(k);return b?{arrayBuffer:async()=>b.slice(0)}:null},async delete(k){objects.delete(k)}};
let identity=null;const env={TRACE_OWNER_EMAIL:'owner@example.com',LLM_CONFIG_ENCRYPTION_KEY:require('node:crypto').randomBytes(32).toString('base64'),DB:db,BUCKET:bucket};
let cookie="";const cache={};function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
vm.runInNewContext(source,{exports,require:n=>{if(n==='next/headers')return {cookies:async()=>({get:name=>name==='__Host-nafasyar-session'&&cookie?{value:cookie}:undefined})};if(n==='cloudflare:workers')return {env};if(n==='@/app/chatgpt-auth')return {getChatGPTUser:async()=>identity};if(n.startsWith('@/')||n.startsWith('.')){const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(p+(path.extname(p)?'':'.ts'));}return require(n)},Response,Request,URL,URLSearchParams,Error,crypto:globalThis.crypto,Date,Intl,Set,Map,FormData,Blob,File,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,AbortController,ReadableStream,btoa,atob,setTimeout:(f,n)=>setTimeout(f,Math.min(n,10)),clearTimeout,console},{filename:file});return exports;}
const auth=load('lib/authorization.ts'),http=load('app/mcp/route.ts'),sse=load('lib/mcp/sse.ts'),tokens=load('app/api/mcp-tokens/route.ts'),configs=load('app/api/llm-config/route.ts'),secrets=load('lib/llm-secrets.ts'),catalog=load('lib/mcp/tools.ts');
const base='https://test.local';const owner={userId:'owner',email:'owner@example.com',displayName:'Owner',fullName:null};
// Updated prerequisite fixture: production now requires an approved personnel record before an internal account.
let fixturePerson=0;
function personnelFixture(name){const memberId=crypto.randomUUID(),id='employee:'+memberId,at=new Date().toISOString(),data={memberId,name:name||'Synthetic person',state:'active',profileApprovedAt:at,start:'2026-01-01',location:'Synthetic office',employment:'تمام‌وقت',unit:'',mobile:'09121234567',nationalId:String(++fixturePerson).padStart(10,'0'),birthDate:'1990-01-01',maritalStatus:'single',address:'Synthetic address',emergencyContact:'Synthetic contact 09121234567',bankAccount:'IR220000000000000000000001',childrenCount:0,children:[],history:[]};sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'hr_employee',?,1,?,?)").run(id,JSON.stringify(data),at,at);return id;}
const request=(path,method='GET',body,headers={})=>{if(path==='/api/users'&&method==='POST'&&body&&!body.personnelId)body={...body,personnelId:personnelFixture(body.name)};return new Request(base+path,{method,headers:{origin:base,...(body?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});};
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',method,params,id});
let token;
async function call(name,args={},key=token){const r=await http.POST(request('/mcp','POST',rpc('tools/call',{name,arguments:args}),key?{authorization:'Bearer '+key}:{}));assert.equal(r.status,200);const d=await r.json();if(d.result?.isError)return {error:d.result.content[0].text};return JSON.parse(d.result.content[0].text);}
async function mint(scope='read'){return (await (await tokens.POST(request('/api/mcp-tokens','POST',{name:'test',scope,days:1}))).json());}

const userApi=load('app/api/users/route.ts'),login=load('app/api/auth/login/route.ts'),logout=load('app/api/auth/logout/route.ts');
const permissions={read:['batch'],write:[],eventStages:[],finance:'none',warehouseResponsibilities:[]};
async function enter(pass='Test-password-123'){return login.POST(request('/api/auth/login','POST',{username:'worker01',password:pass}));}
(async()=>{
 identity=owner;await auth.session();
 // Delegated service accounts use the real SQLite transaction and authentication stack.
 const delegated=load('app/api/after-sales/agent-accounts/route.ts');
 const managerPermissions={read:[],write:[],eventStages:[],serviceRoles:['manager'],serviceDomains:['home']};
 const managerId=crypto.randomUUID();
 sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,revision,created,updated) VALUES(?,?,?,?,?,?,1,?,?)").run(managerId,'manager@example.com','Service manager','service','active',JSON.stringify(managerPermissions),'2026-10-04','2026-10-04');
 for(const [id,domain,active] of [['agent-home','home',true],['agent-hospital','hospital',true],['agent-disabled','home',false]])sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'as_agent',?,1,?,?)").run(id,JSON.stringify({domain,active,name:id,agentId:id}),'2026-10-04','2026-10-04');
 identity={...owner,userId:'manager-subject',email:'manager@example.com'};
 const delegatedBody={id:crypto.randomUUID(),domain:'home',agentId:'agent-home',revision:1,name:'Representative',username:'agent-login',password:'Private-agent-password-123',confirmed:true};
 const createAgent=b=>delegated.POST(request('/api/after-sales/agent-accounts','POST',b));
 assert.equal((await userApi.GET()).status,403);
 assert.equal((await createAgent({...delegatedBody,domain:'hospital',agentId:'agent-hospital'})).status,403);
 assert.equal((await createAgent({...delegatedBody,agentId:'agent-hospital'})).status,404);
 assert.equal((await createAgent({...delegatedBody,agentId:'agent-disabled'})).status,409);
 assert.equal((await createAgent({...delegatedBody,revision:2})).status,409);
 assert.equal((await createAgent({...delegatedBody,permissions:{read:['device']}})).status,400);
 assert.equal((await createAgent({...delegatedBody,confirmed:false})).status,400);
 assert.equal((await delegated.POST(request('/api/after-sales/agent-accounts','POST',delegatedBody,{origin:'https://evil.test'}))).status,403);
 assert.equal((await delegated.POST(request('/api/after-sales/agent-accounts','POST',delegatedBody,{'x-assistant-account':'other'}))).status,409);
 let delegatedResponse=await createAgent(delegatedBody);assert.equal(delegatedResponse.status,201,await delegatedResponse.clone().text());
 assert.ok(!JSON.stringify(await delegatedResponse.json()).includes(delegatedBody.password));
 const delegatedMember=sql.prepare('SELECT * FROM app_members WHERE id=?').get(delegatedBody.id),delegatedPerms=JSON.parse(delegatedMember.permissions);
 assert.deepEqual(delegatedPerms.serviceRoles,['agent']);assert.deepEqual(delegatedPerms.serviceDomains,['home']);assert.equal(delegatedPerms.serviceAgentId,'agent-home');assert.deepEqual(delegatedPerms.read,[]);assert.deepEqual(delegatedPerms.write,[]);
 assert.equal((await createAgent(delegatedBody)).status,200);
 assert.equal((await createAgent({...delegatedBody,name:'Changed'})).status,409);
 const duplicateId=crypto.randomUUID();assert.equal((await createAgent({...delegatedBody,id:duplicateId})).status,409);assert.equal(sql.prepare('SELECT id FROM app_members WHERE id=?').get(duplicateId),undefined);
 const accountList=await (await delegated.GET(request('/api/after-sales/agent-accounts?domain=home'))).json();assert.equal(accountList.accounts.length,1);assert.ok(!JSON.stringify(accountList).includes('password'));
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes(delegatedBody.password));
 // A nonmanager (including representative) cannot provision accounts.
 sql.prepare('UPDATE app_members SET permissions=? WHERE id=?').run(JSON.stringify({...managerPermissions,serviceRoles:['coordinator']}),managerId);
 assert.equal((await createAgent({...delegatedBody,id:crypto.randomUUID()})).status,403);
 assert.equal((await delegated.GET(request('/api/after-sales/agent-accounts?domain=home'))).status,403);
 assert.ok(!load('lib/assistant-policy.ts').assistantWriteNames.has('create_service_agent_account'));
 identity=owner;
 const body={username:'Worker01',password:'Test-password-123',name:'Worker',status:'active',permissions};
 let r=await userApi.POST(request('/api/users','POST',body));assert.equal(r.status,201);let m=(await r.json()).member;assert.equal(m.username,'worker01');assert.equal(m.email,'');assert.ok(!JSON.stringify(m).includes(body.password));
 assert.equal(m.unit,'کارکنان');
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes(body.password));assert.ok(sql.prepare('SELECT password_hash FROM password_accounts').get().password_hash.startsWith('pbkdf2-sha256'));
 const duplicateUser=await userApi.POST(request('/api/users','POST',body));assert.equal(duplicateUser.status,409);assert.equal((await duplicateUser.json()).error,'این نام کاربری قبلاً تعریف شده است.');
 r=await userApi.PATCH(request('/api/users','PATCH',{...m,unit:'بازرگانی'}));assert.equal(r.status,400);
 for(const unit of ['بازرگانی — داخلی','بازرگانی — خارجی']) {
  r=await userApi.PATCH(request('/api/users','PATCH',{...m,unit}));assert.equal(r.status,200);m=(await r.json()).member;
  assert.equal(m.unit,unit);assert.equal(JSON.stringify(m.permissions),JSON.stringify(load('lib/permissions.ts').validatePermissions(permissions)));
  assert.equal((await (await userApi.GET()).json()).members.find(x=>x.id===m.id).unit,unit);
 }

 assert.equal((await login.POST(request('/api/auth/login','POST',body,{origin:'https://evil.test'}))).status,403);
 identity=null;assert.equal((await enter('bad')).status,401);r=await enter();assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);cookie=r.headers.get('set-cookie').split(';')[0].split('=')[1];const oldCookie=cookie;
 // Local browser only. A passive session read never keeps an unattended PC signed in.
 {
  const account=await auth.session(),sessionApi=load('app/api/session/route.ts');
  const hash=await load('lib/password-auth.ts').digest(cookie);
  const expiration=()=>sql.prepare('SELECT expires FROM password_sessions WHERE hash=?').get(hash).expires;
  const setRemaining=ms=>sql.prepare('UPDATE password_sessions SET expires=? WHERE hash=?').run(new Date(Date.now()+ms).toISOString(),hash);
  const renew=(headers={})=>sessionApi.POST(request('/api/session','POST',null,{'x-hamnafas-account':account.userId,'x-hamnafas-activity-ms':'25000',...headers}));
  setRemaining(60000);
  const initial=expiration(),passive=await sessionApi.GET(request('/api/session'));
  assert.equal(passive.status,200);assert.equal(Number(passive.headers.get('X-Hamnafas-Release')),load('lib/release-number.ts').releaseNumber);
  assert(!passive.headers.has('set-cookie'));assert.equal(expiration(),initial);
  assert.equal((await renew({origin:'https://evil.test'})).status,403);
  assert.equal((await renew({'x-hamnafas-account':'other'})).status,409);
  for(const a of ['-2','999999','abc'])assert.equal((await renew({'x-hamnafas-activity-ms':a})).status,400);
  assert.equal(expiration(),initial);
  const t=Date.now(),extended=await renew();
  assert.equal(extended.status,200);assert.equal((await extended.json()).userId,account.userId);
  assert.match(extended.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=28775/);
  assert(Date.parse(expiration())>=t+28775000&&Date.parse(expiration())<=Date.now()+28775000);
  const latest=expiration();
  assert.equal((await renew({'x-hamnafas-activity-ms':'110000','x-hamnafas-leaving':'1'})).status,204);
  assert.equal(expiration(),latest);
  setRemaining(-1000);assert.equal((await renew()).status,401);assert(Date.parse(expiration())<Date.now());
  setRemaining(28800000);
  console.log('PASS foreground session renewal, passive expiry, older activity, revoked window and origin');
 }
 let actor=await auth.session();assert.equal(actor.isAdmin,false);assert.equal(actor.username,'worker01');assert.equal(actor.permissions.write.length,0);assert.equal((await userApi.GET()).status,403);
 cookie='';identity=owner;r=await userApi.PATCH(request('/api/users','PATCH',{...m,password:'Changed-password-123'}));assert.equal(r.status,200);m=(await r.json()).member;
 cookie=oldCookie;await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';identity=null;assert.equal((await enter()).status,401);r=await enter('Changed-password-123');assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0].split('=')[1];
 r=await logout.POST(request('/api/auth/logout','POST'));assert.equal(r.status,200);assert.ok(r.headers.getSetCookie().some(value=>value.startsWith('__Host-nafasyar-profile-review=;')&&value.includes('Max-Age=0')));await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';
 identity=owner;r=await userApi.PATCH(request('/api/users','PATCH',{...m,status:'disabled'}));assert.equal(r.status,200);identity=null;assert.equal((await enter('Changed-password-123')).status,401);
 for(let i=0;i<11;i++)r=await enter('bad');assert.equal(r.status,429);
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes('Changed-password-123'));
 cookie='';identity=null;env.INITIAL_ADMIN_PASSWORD='Install-test-password-123';
 r=await login.POST(request('/api/auth/login','POST',{username:'admin',password:'wrong'}));assert.equal(r.status,401);assert.equal(sql.prepare("SELECT subject FROM app_identity WHERE id='local_admin'").get(),undefined);
 r=await login.POST(request('/api/auth/login','POST',{username:'admin',password:env.INITIAL_ADMIN_PASSWORD}));assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0].split('=')[1];assert.equal((await auth.session()).isAdmin,true);assert.ok(r.headers.getSetCookie().some(value=>value.startsWith('__Host-nafasyar-profile-review=;')&&value.includes('Max-Age=0')));
 token=(await mint()).token;assert.equal((await load('lib/mcp/auth.ts').tokenPrincipal(token)).user.isAdmin,true);
 let admin=(await (await userApi.GET()).json()).members.find(x=>x.username==='admin');
 r=await userApi.PATCH(request('/api/users','PATCH',{...admin,password:'Replacement-admin-password'}));assert.equal(r.status,200);await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';
 assert.equal((await login.POST(request('/api/auth/login','POST',{username:'admin',password:env.INITIAL_ADMIN_PASSWORD}))).status,401);
 assert.equal((await login.POST(request('/api/auth/login','POST',{username:'admin',password:'Replacement-admin-password'}))).status,200);

 // Edit/delete lifecycle: same API used by UI and MCP, real SQLite transactions.
 cookie='';identity=owner;sql.prepare('DELETE FROM login_attempts').run();
 const createLocal=async username=>(await (await userApi.POST(request('/api/users','POST',{...body,username}))).json()).member;
 let target=await createLocal('remove-me');const other=await createLocal('keep-me');
 const enterNamed=async username=>{cookie='';identity=null;const r=await login.POST(request('/api/auth/login','POST',{username,password:body.password}));assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0].split('=')[1];return cookie;};
 const seedMemberToken=async()=>{const token='nfy_'+require('node:crypto').randomBytes(32).toString('hex'),id=crypto.randomUUID(),who=await auth.session();sql.prepare('INSERT INTO mcp_tokens(id,token_hash,subject,email,name,scope,expires,created) VALUES(?,?,?,?,?,?,?,?)').run(id,await load('lib/mcp/auth.ts').tokenHash(token),who.userId,who.email,'fixture','read_write','2099-01-01','2026-10-03');return {id,token};};
 const firstSession=await enterNamed('remove-me');const firstToken=await seedMemberToken();assert.equal((await load('lib/mcp/auth.ts').tokenPrincipal(firstToken.token)).user.username,'remove-me');
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{id:other.id,revision:other.revision,confirmed:true}))).status,403,'staff denied');
 cookie='';identity=owner;
 const oldRevision=target.revision;
 r=await userApi.PATCH(request('/api/users','PATCH',{...target,username:'renamed-user',name:'Edited name',unit:'تولید'}));assert.equal(r.status,200);target=(await r.json()).member;assert.equal(target.username,'renamed-user');assert.equal(target.name,'Edited name');
 cookie=firstSession;await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';await assert.rejects(()=>load('lib/mcp/auth.ts').tokenPrincipal(firstToken.token));identity=owner;
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',{...target,revision:oldRevision,name:'Stale'}))).status,409);
 const auditCount=()=>sql.prepare('SELECT count(*) n FROM access_audit').get().n;
 let before=auditCount();r=await userApi.PATCH(request('/api/users','PATCH',{...target,username:'keep-me',name:'Must roll back'}));assert.equal(r.status,409);assert.equal(auditCount(),before);assert.equal(sql.prepare('SELECT name FROM app_members WHERE id=?').get(target.id).name,'Edited name');
 const liveCookie=await enterNamed('renamed-user'),liveToken=await seedMemberToken();cookie='';identity=owner;
 sql.prepare("INSERT INTO mcp_streams(id,token_id,expires,lease,lease_until) VALUES('delete-stream',?,'2099-01-01','lease','2099-01-01')").run(liveToken.id);
 const deleteBody={id:target.id,revision:target.revision,accountName:target.name,confirmed:true};
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{...deleteBody,accountName:'wrong name'}))).status,409);
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{...deleteBody,confirmed:false}))).status,400);
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',deleteBody,{origin:'https://evil.test'}))).status,403);
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',deleteBody,{'x-assistant-account':'wrong-account'}))).status,409);
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{...deleteBody,revision:oldRevision}))).status,409);
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{id:admin.id,revision:admin.revision,confirmed:true}))).status,403,'local admin protected from other admin');
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',{...admin,status:'disabled'}))).status,403);
 assert.equal((await (await userApi.GET()).json()).members.find(m=>m.id===admin.id).canDelete,false);
 // An existing duty FK and attribution must survive removal.
 sql.prepare("INSERT INTO duty_runs(id,template_id,period,assignee,due,state,data,created,updated) VALUES('historical-duty','template','2026-10-03',?,'2026-10-04','completed','{}','2026-10-03','2026-10-03')").run(target.id);
 sql.exec("CREATE TRIGGER reject_test_delete BEFORE UPDATE ON app_members WHEN NEW.status='deleted' BEGIN SELECT RAISE(ABORT,'SQLITE_TEST_FAILURE'); END");
 before=auditCount();assert.equal((await userApi.DELETE(request('/api/users','DELETE',deleteBody))).status,503);assert.equal(auditCount(),before);assert.equal(sql.prepare('SELECT status FROM app_members WHERE id=?').get(target.id).status,'active');assert.equal((await load('lib/mcp/auth.ts').tokenPrincipal(liveToken.token)).user.username,'renamed-user');sql.exec('DROP TRIGGER reject_test_delete');
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',deleteBody))).status,200);
 assert.equal(sql.prepare("SELECT count(*) n FROM mcp_streams WHERE id='delete-stream'").get().n,0);
 before=auditCount();assert.equal((await userApi.DELETE(request('/api/users','DELETE',deleteBody))).status,200);assert.equal(auditCount(),before,'retry is idempotent');
 assert.ok(!(await (await userApi.GET()).json()).members.some(m=>m.id===target.id));assert.equal(sql.prepare("SELECT assignee FROM duty_runs WHERE id='historical-duty'").get().assignee,target.id);assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 assert.equal(sql.prepare('SELECT count(*) n FROM password_sessions WHERE member_id=?').get(target.id).n,0);assert.equal(sql.prepare('SELECT status FROM app_members WHERE id=?').get(other.id).status,'active');
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',{...target,status:'active'}))).status,404);
 assert.equal(sql.prepare('SELECT username FROM password_accounts WHERE member_id=?').get(target.id).username,'@deleted:'+target.id);
 cookie=liveCookie;await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';await assert.rejects(()=>load('lib/mcp/auth.ts').tokenPrincipal(liveToken.token));identity=null;
 assert.equal((await login.POST(request('/api/auth/login','POST',{username:'renamed-user',password:body.password}))).status,401);
 identity=owner;
 const replacement=await createLocal('renamed-user');assert.ok(replacement.id);assert.notEqual(replacement.id,target.id);
 await enterNamed('renamed-user');assert.equal((await auth.session()).userId,'local:'+replacement.id);
 cookie=liveCookie;await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';identity=owner;
 await assert.rejects(()=>load('lib/mcp/auth.ts').tokenPrincipal(liveToken.token));
 assert.equal(sql.prepare("SELECT assignee FROM duty_runs WHERE id='historical-duty'").get().assignee,target.id);
 assert.equal((await userApi.POST(request('/api/users','POST',{...body,username:'renamed-user'}))).status,409,'active name remains reserved');
 // Restore an archived identity without creating a second person or reviving credentials.
 let archivedList=await (await userApi.GET()).json();let archiveRow=archivedList.deletedMembers.find(m=>m.id===target.id);
 assert.equal(archiveRow.username,'renamed-user');assert.equal(archiveRow.localAccount,true);assert.ok(!JSON.stringify(archiveRow).includes('password_hash'));assert.ok(!JSON.stringify(archiveRow).includes('subject'));
 const restoreBody={mode:'restore',id:target.id,revision:archiveRow.revision,accountName:archiveRow.name,confirmed:true,username:'recovered-user',password:'Recovered-password-123'};
 const restore=b=>userApi.PATCH(request('/api/users','PATCH',b));
 assert.equal((await restore({...restoreBody,confirmed:false})).status,400);
 assert.equal((await restore({...restoreBody,password:''})).status,400);
 assert.equal((await restore({...restoreBody,revision:target.revision})).status,409);
 assert.equal((await restore({...restoreBody,accountName:'Different person'})).status,409);
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',restoreBody,{origin:'https://evil.test'}))).status,403);
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',restoreBody,{'x-assistant-account':'wrong'}))).status,409);
 await enterNamed('renamed-user');assert.equal((await restore(restoreBody)).status,403);cookie='';identity=owner;
 sql.prepare('UPDATE password_accounts SET must_change=1 WHERE member_id=?').run(target.id);
 const restoreVersion=sql.prepare('SELECT version FROM password_accounts WHERE member_id=?').get(target.id).version;
 before=auditCount();r=await restore({...restoreBody,username:'renamed-user'});assert.equal(r.status,409);assert.equal((await r.json()).code,'LOGIN_CONFLICT');assert.equal(auditCount(),before);assert.equal(sql.prepare('SELECT status FROM app_members WHERE id=?').get(target.id).status,'deleted');
 sql.exec("CREATE TRIGGER reject_test_restore BEFORE UPDATE ON app_members WHEN OLD.status='deleted' AND NEW.status='active' BEGIN SELECT RAISE(ABORT,'SQLITE_TEST_RESTORE_FAILURE'); END");
 before=auditCount();assert.equal((await restore(restoreBody)).status,503);assert.equal(auditCount(),before);assert.equal(sql.prepare('SELECT version FROM password_accounts WHERE member_id=?').get(target.id).version,restoreVersion);sql.exec('DROP TRIGGER reject_test_restore');
 sql.exec(`CREATE TRIGGER race_test_restore AFTER INSERT ON inventory_operations WHEN NEW.kind='restore_member' BEGIN UPDATE app_members SET revision=revision+1 WHERE id='${target.id}'; END`);
 before=auditCount();assert.equal((await restore(restoreBody)).status,409);assert.equal(auditCount(),before);assert.equal(sql.prepare('SELECT revision FROM app_members WHERE id=?').get(target.id).revision,archiveRow.revision,'transaction guard rolls back a concurrent stale restore');sql.exec('DROP TRIGGER race_test_restore');
 const hrBefore=sql.prepare("SELECT id,data FROM flow_entities WHERE type='hr_employee' AND json_extract(data,'$.memberId')=?").get(target.id);
 r=await restore(restoreBody);assert.equal(r.status,200,await r.clone().text());const restored=(await r.json()).member;assert.equal(restored.id,target.id);assert.equal(restored.status,'active');assert.equal(sql.prepare('SELECT must_change FROM password_accounts WHERE member_id=?').get(target.id).must_change,1,'restore preserves any existing mandatory-password-change policy');assert.equal(restored.username,'recovered-user');assert.equal(restored.revision,archiveRow.revision+1);assert.equal(restored.contactRevision,(await (await userApi.GET()).json()).members.find(m=>m.id===target.id).contactRevision,'restored row is immediately editable with current contact revision');
 assert.equal(sql.prepare('SELECT version FROM password_accounts WHERE member_id=?').get(target.id).version,restoreVersion+1);
 assert.deepEqual(sql.prepare("SELECT id,data FROM flow_entities WHERE type='hr_employee' AND json_extract(data,'$.memberId')=?").get(target.id),hrBefore);assert.equal(sql.prepare("SELECT assignee FROM duty_runs WHERE id='historical-duty'").get().assignee,target.id);
 assert.ok(!(await (await userApi.GET()).json()).deletedMembers.some(m=>m.id===target.id));before=auditCount();assert.equal((await restore(restoreBody)).status,409);assert.equal(auditCount(),before,'repeat restore cannot reset credentials again');
 cookie=liveCookie;await assert.rejects(()=>auth.session(),e=>e.status===401);cookie='';await assert.rejects(()=>load('lib/mcp/auth.ts').tokenPrincipal(liveToken.token));identity=null;
 assert.equal((await login.POST(request('/api/auth/login','POST',{username:'recovered-user',password:body.password}))).status,401);
 assert.equal((await login.POST(request('/api/auth/login','POST',{username:'recovered-user',password:restoreBody.password}))).status,200);identity=owner;
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes(restoreBody.password));
 // Repair previously deleted accounts without releasing disabled or active names.
 const archived=await createLocal('old-deleted'),disabled=await createLocal('still-disabled');
 const archivedEmail=sql.prepare('SELECT email FROM app_members WHERE id=?').get(archived.id).email;
 sql.prepare("UPDATE app_members SET status='deleted' WHERE id=?").run(archived.id);
 sql.prepare("UPDATE app_members SET subject='archived-subject' WHERE id=?").run(archived.id);
 sql.prepare("UPDATE app_members SET status='disabled' WHERE id=?").run(disabled.id);
 sql.prepare('UPDATE password_accounts SET password_ciphertext=? WHERE member_id=?').run('old-encrypted-secret',archived.id);
 const migration=fs.readFileSync(path.join(root,'drizzle/0021_release_deleted_usernames.sql'),'utf8');sql.exec(migration);
 assert.equal(sql.prepare('SELECT password_ciphertext FROM password_accounts WHERE member_id=?').get(archived.id).password_ciphertext,null);
 assert.equal(sql.prepare('SELECT email FROM app_members WHERE id=?').get(archived.id).email,'deleted+'+archived.id+'@deleted.invalid');
 assert.equal(sql.prepare('SELECT subject FROM app_members WHERE id=?').get(archived.id).subject,null);
 const version=sql.prepare('SELECT version FROM password_accounts WHERE member_id=?').get(archived.id).version;sql.exec(migration);
 assert.equal(sql.prepare('SELECT version FROM password_accounts WHERE member_id=?').get(archived.id).version,version,'migration retry is stable');
 assert.notEqual((await createLocal('old-deleted')).id,archived.id);
 const emailReplacement=await (await userApi.POST(request('/api/users','POST',{...body,username:undefined,email:archivedEmail}))).json();assert.ok(emailReplacement.member?.id);
 assert.equal((await userApi.POST(request('/api/users','POST',{...body,username:'still-disabled'}))).status,409,'disabled name remains reserved');
 assert.equal(sql.prepare('SELECT username FROM password_accounts WHERE member_id=?').get(replacement.id).username,'renamed-user');
 const legacy=(await (await userApi.POST(request('/api/users','POST',{email:'legacy@example.com',name:'Legacy',unit:'انبار',status:'active',permissions}))).json()).member;
 identity={userId:'legacy-subject',email:'legacy@example.com',displayName:'Legacy'};await auth.session();identity=owner;
 assert.equal((await userApi.DELETE(request('/api/users','DELETE',{id:legacy.id,revision:legacy.revision,confirmed:true}))).status,200);
 await assert.rejects(()=>auth.resolveIdentity({userId:'legacy-subject',email:'legacy@example.com',displayName:'Legacy'}),e=>e.status===403);
 const legacyArchive=(await (await userApi.GET()).json()).deletedMembers.find(m=>m.id===legacy.id);assert.equal(legacyArchive.localAccount,false);assert.equal(legacyArchive.email,'legacy@example.com');
 r=await restore({mode:'restore',id:legacy.id,revision:legacyArchive.revision,accountName:legacy.name,confirmed:true,email:'evil-substitution@example.com'});assert.equal(r.status,200);
 assert.equal(sql.prepare('SELECT email FROM app_members WHERE id=?').get(legacy.id).email,'legacy@example.com','audited email cannot be substituted');assert.equal((await auth.resolveIdentity({userId:'legacy-subject',email:'legacy@example.com',displayName:'Legacy'})).isAdmin,false);
 // MCP must enforce the same explicit confirmation and role checks.
 const ownerPrincipal={user:await auth.session(),scope:'read_write',tokenId:null};
 await assert.rejects(()=>catalog.executeTool('delete_user',{id:other.id,revision:other.revision,confirmed:false},base,ownerPrincipal));
 const updated=await catalog.executeTool('update_user',{id:other.id,revision:other.revision,email:'',name:'Via MCP',unit:other.unit,status:'active',permissions:other.permissions,confirmed:true},base,ownerPrincipal);assert.equal(updated.member.name,'Via MCP');
 assert.equal((await catalog.executeTool('delete_user',{id:other.id,revision:updated.member.revision,confirmed:true},base,ownerPrincipal)).deleted,true);
 const mcpArchive=(await catalog.executeTool('list_users',{},base,ownerPrincipal)).deletedMembers.find(m=>m.id===other.id);assert.ok(mcpArchive);
 await assert.rejects(()=>catalog.executeTool('restore_user',{id:other.id,revision:mcpArchive.revision,accountName:mcpArchive.name,username:'keep-me',password:'Mcp-restored-password-123',confirmed:false},base,ownerPrincipal));
 const viaRestore=await catalog.executeTool('restore_user',{id:other.id,revision:mcpArchive.revision,accountName:mcpArchive.name,username:'keep-me',password:'Mcp-restored-password-123',confirmed:true},base,ownerPrincipal);assert.equal(viaRestore.member.id,other.id);assert.equal(viaRestore.member.status,'active');
 assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM access_audit').all()).includes(body.password));
 // Role-based account creation must derive permissions on the same authenticated API/MCP path.
 const policy=load('lib/permissions.ts');
 const roleInput=roles=>({read:[],write:[],eventStages:[],roleAssignment:{roles}});
 for(const role of policy.jobRoles){const assignment={roles:[role.id]};if(role.scope==='warehouses')assignment.warehouses=role.id==='production_store_assistant'?['line']:['raw','quarantine'];if(['services','serviceAgent'].includes(role.scope))assignment.serviceDomains=['home'];if(role.scope==='salesAgent')assignment.salesAgentId='test-sales';if(role.scope==='serviceAgent')assignment.serviceAgentId='test-service';assert.doesNotThrow(()=>policy.validatePermissions({roleAssignment:assignment}),role.id);}
 assert.throws(()=>policy.validatePermissions(roleInput(['unknown'])));
 assert.throws(()=>policy.validatePermissions(roleInput(['inventory'])));
 assert.throws(()=>policy.validatePermissions(roleInput(['service_technician'])));
 assert.throws(()=>policy.validatePermissions({...roleInput(['sales_agent','ceo']),roleAssignment:{roles:['sales_agent','ceo'],salesAgentId:'test'}}));
 const combined=policy.validatePermissions(roleInput(['domestic','foreign']));assert.equal(combined.flowRoles.filter(x=>x==='procurement').length,1);
 const removed=policy.validatePermissions({...combined,roleAssignment:{roles:['foreign']}});assert.equal(removed.supplyRoles.includes('domestic'),false);assert.equal(removed.flowRoles.includes('procurement'),true);
 const responseRole=await userApi.POST(request('/api/users','POST',{email:'roles@example.com',name:'Roles',unit:'Office',status:'active',permissions:{...roleInput(['driver','custodian']),finance:'write',supplyRoles:['ceo'],write:['product']}}));assert.equal(responseRole.status,201);const roleMember=(await responseRole.json()).member;
 assert.equal(roleMember.permissions.finance,'none');assert.equal(roleMember.permissions.write.length,0);assert.equal(roleMember.permissions.supplyRoles.length,0);assert.equal(roleMember.permissions.assetRoles[0],'custodian');
 await assert.rejects(()=>catalog.executeTool('update_user',{id:roleMember.id,revision:roleMember.revision,email:roleMember.email,name:'Updated role',unit:'New unit',status:'active',permissions:{...roleMember.permissions,roleAssignment:{roles:['driver']}},confirmed:true},base,ownerPrincipal),e=>e.status===409);
 const changed=await catalog.executeTool('update_user',{id:roleMember.id,revision:roleMember.revision,email:roleMember.email,name:'Updated role',unit:'New unit',status:'active',confirmed:true},base,ownerPrincipal);
 assert.equal(changed.member.permissions.assetRoles[0],'custodian');assert.equal(changed.member.permissions.transportRoles[0],'driver');
 assert.equal((await userApi.PATCH(request('/api/users','PATCH',{id:roleMember.id,revision:roleMember.revision,email:roleMember.email,name:'Stale',unit:'Office',status:'active',permissions:roleMember.permissions}))).status,409);
 const persisted=JSON.parse(sql.prepare('SELECT permissions FROM app_members WHERE id=?').get(roleMember.id).permissions);assert.deepEqual(persisted.roleAssignment.roles.slice().sort(),['custodian','driver']);
 const guide=await catalog.executeTool('get_user_creation_guide',{},base,ownerPrincipal);assert.ok(guide.jobRoles.some(r=>r.id==='inventory'));
 console.log('Job roles passed: all policies, required scope, incompatible external roles, shared grants, blocked role removal via account editing, forged extra grants, HTTP/MCP parity, persistence and stale update.');
 console.log('Account restore passed: archive identity hints, missing/new password, duplicate login and stale/race rollback, exact personnel/history, revoked old sessions/tokens, legacy verified email, HTTP/MCP parity.\nAccount lifecycle passed: editing, rename/revocation, duplicate rollback, stale revision, deletion confirmation/roles/origin, protected admin, legacy accounts, retained history, failed-delete rollback, MCP parity and retry.');
 console.log('Bootstrap admin passed: no seed on bad password, administrator session and MCP, changed password persists.');
 console.log('Password accounts passed: creation, unique usernames, hashing, no secrets in audit, login, CSRF, permission enforcement, reset/session revocation, logout, disabling and rate limiting.');
})().catch(e=>{console.error(e);process.exit(1)});
