const assert=require('node:assert/strict');
module.exports=async({sql,load,auth,http,request,rpc,existing})=>{
 const oauth=load('lib/dot-oauth.ts'),dot=load('app/dot/mcp/route.ts');
 const issuer=oauth.issuer,redirect='https://chatgpt.com/connector_platform_oauth_redirect';
 const metadata=await load('app/.well-known/oauth-protected-resource/dot/mcp/route.ts').GET().json();
 assert.equal(metadata.resource,issuer+'/dot/mcp');
 const endpoints=await load('app/.well-known/oauth-authorization-server/route.ts').GET().json();
 const register=async uri=>oauth.register(request('/dot/register','POST',{redirect_uris:[uri]}));
 assert.equal((await register('https://example.net')).status,400);
 const {client_id}=await (await register(redirect)).json();
 const verifier='x'.repeat(60),challenge=require('crypto').createHash('sha256').update(verifier).digest('base64url');
 const query=new URLSearchParams({response_type:'code',client_id,redirect_uri:redirect,resource:metadata.resource,state:'opaque',
  code_challenge_method:'S256',code_challenge:challenge,scope:'hamnafas.reports.read offline_access'});
 const url=endpoints.authorization_endpoint+'?'+query;
 const post=(path,b,headers={})=>new Request(path,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(b)});
 const call=(name,token,args={})=>dot.POST(request('/dot/mcp','POST',rpc('tools/call',{name,arguments:args}),{origin:issuer,authorization:'Bearer '+token}));
 const list=await (await dot.POST(request('/dot/mcp','POST',rpc('tools/list'),{origin:issuer}))).json();
 assert.deepEqual(Array.from(list.result.tools,t=>t.name),['dot_warehouses','dot_purchase_decisions','dot_find_reports','dot_read_report']);
 assert.equal((await call('dot_warehouses',existing)).status,401);
 assert.equal((await oauth.authorize(new Request(url))).status,403);
 assert.equal((await oauth.authorize(new Request(url+'&state=another'))).status,400);
 assert.equal((await oauth.authorize(new Request(url.replace('hamnafas.reports.read','read_write')))).status,400);
 const old=auth.requireAdmin;
 const now=new Date().toISOString();

 try{
  sql.prepare("INSERT INTO app_members(id,email,name,unit,status,permissions,created,updated) VALUES('dotowner','dot@example.com','Admin','test','active','{}',?,?)").run(now,now);
  sql.exec("INSERT INTO password_accounts(member_id,username,password_hash,must_change) VALUES('dotowner','dotowner','test',0); INSERT INTO app_identity(id,subject) VALUES('local_admin','dotowner')");
  auth.requireAdmin=async()=>load('lib/password-auth.ts').localPrincipal('dotowner');
  const admin=auth.requireAdmin;
  auth.requireAdmin=async()=>{throw new auth.AccessError('no session',401)};
  const landing=await oauth.authorize(new Request(url,{headers:{'sec-fetch-site':'cross-site'}}));
  assert.equal(landing.status,200);
  assert.equal(landing.headers.get('set-cookie'),null);
  const html=await landing.text();
  assert.doesNotMatch(html,/<form|nonce|<script/);
  const resume=new URL(html.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'),issuer);
  assert.equal(resume.href,url);
  assert.equal((await oauth.authorize(post(url,{choice:'allow'},{origin:issuer}))).status,401);
  auth.requireAdmin=admin;
  const page=await oauth.authorize(new Request(resume));
  assert.equal(page.status,200);
  assert.equal(page.headers.get('referrer-policy'),'strict-origin');
  const nonce=(await page.text()).match(/name="nonce" value="([^"]+)"/)[1],cookie=page.headers.get('set-cookie').split(';')[0];
  const approve=(origin,choice='allow')=>oauth.authorize(post(url,{nonce,choice},{origin,cookie}));
  assert.equal((await approve('null')).status,403);
  assert.equal((await approve('https://evil.test')).status,403);
  async function callback(response){
   assert.equal(response.status,200);
   assert.equal(response.headers.get('location'),null);
   assert.equal(response.headers.get('cache-control'),'no-store');
   assert.match(response.headers.get('set-cookie'),/Max-Age=0/);
   const html=await response.text();
   const target=html.match(/http-equiv="refresh" content="0;url=([^"]+)"/)[1];
   assert.equal(html.match(/rel="noreferrer" href="([^"]+)"/)[1],target);
   const next=new URL(target.replaceAll('&amp;','&'));
   assert.equal(next.origin+next.pathname,redirect);
   return next;
  }
  const rejected=await callback(await approve(issuer,'deny'));
  assert.equal(rejected.searchParams.get('error'),'access_denied');
  assert.equal(rejected.searchParams.has('code'),false);
  const approved=await approve(issuer);
  assert.equal(approved.headers.get('referrer-policy'),'no-referrer');
  const location=await callback(approved);
  assert.equal(location.searchParams.get('iss'),issuer);
  assert.equal(location.searchParams.get('state'),'opaque');
  const redeem=b=>oauth.exchange(post(endpoints.token_endpoint,{client_id,...b}));
  const params={grant_type:'authorization_code',code:location.searchParams.get('code'),code_verifier:verifier,redirect_uri:redirect};
  assert.equal((await redeem({...params,code_verifier:'a'.repeat(60)})).status,400);
  assert.equal((await redeem({...params,resource:issuer+'/mcp'})).status,400);
  const grant=await (await redeem(params)).json();
  assert.ok(grant.access_token&&grant.refresh_token);
  assert.equal((await redeem(params)).status,400);
  const insert=sql.prepare('INSERT INTO flow_entities(id,type,data,created,updated) VALUES(?,?,?,?,?)');
  insert.run('dot-wh','material_warehouse',JSON.stringify({name:'Test WH',active:true,privateNote:'sensitive'}),now,now);
  insert.run('dot-plan','sourcing_plan',JSON.stringify({state:'pending',lines:[],productName:'Demo',privateNote:'sensitive',exceptions:[{id:'choice',state:'pending',title:'Test exception'}]}),now,now);
  const read=async name=>(await (await call(name,grant.access_token)).json()).result;
  for(const name of ['dot_warehouses','dot_purchase_decisions']){
   const result=await read(name);
   assert.ok(!result.isError,name);
   const body=JSON.parse(result.content[0].text);
   assert.equal(body.count,1);
   assert.ok(!result.content[0].text.includes('sensitive'));
   if(name==='dot_warehouses')assert.equal(body.warehouses[0].name,'Test WH');
   else assert.match(body.decisions[0].decision,/Test exception/);
  }
  for(const name of ['save_material_warehouse','get_session','get_warehouse_settings']){
   assert.equal((await (await call(name,grant.access_token)).json()).error.code,-32602);
  }
  assert.equal((await (await call('dot_warehouses',grant.access_token,{write:true})).json()).error.code,-32602);
  const dotRow=sql.prepare("SELECT id,token_hash FROM mcp_tokens WHERE subject='local:dotowner'").get();
  assert.ok(!dotRow.token_hash.includes(grant.access_token)&&!dotRow.token_hash.includes(grant.refresh_token));
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM access_audit WHERE action='dot_read'").get().n,2);
  sql.exec("UPDATE app_members SET status='disabled' WHERE id='dotowner'");
  assert.equal((await call('dot_warehouses',grant.access_token)).status,401);
  sql.exec("UPDATE app_members SET status='active' WHERE id='dotowner'");
  const invoke=async(name,args)=>await (await call(name,grant.access_token,args)).json();
  const report=async args=>JSON.parse((await invoke('dot_find_reports',args)).result.content[0].text);
  const known=require('../lib/dot-reports.json');
  assert.equal((await report({})).total,known.length);
  for(const name of ['get_payroll_workspace','get_personnel','get_accounting','get_treasury','get_warehouse_settings','get_inventory_activity_counts','get_supplier_link_counts'])
   assert.equal((await report({query:name})).name,name);
  await require('./ceo-inbox-grant.cjs')({load,sql,invoke,dotRow,now,insert,request,auth});
  const session=await invoke('dot_read_report',{report:'get_session'});
  assert.equal(JSON.parse(session.result.content[0].text).userId,'local:dotowner');
  for(const name of ['save_material_warehouse','test_llm_connection','get_system_reset_backup_links','ask_assistant','unknown'])
   assert.equal((await invoke('dot_read_report',{report:name})).error.code,-32602);
  sql.prepare("UPDATE mcp_tokens SET id='dot:legacy' WHERE id=?").run(dotRow.id);
  assert.equal((await call('dot_read_report',grant.access_token,{report:'get_session'})).status,401);
  assert.equal((await call('dot_warehouses',grant.access_token)).status,200);
  sql.prepare("UPDATE mcp_tokens SET id=? WHERE id='dot:legacy'").run(dotRow.id);
  const rotate={grant_type:'refresh_token',refresh_token:grant.refresh_token};
  const fresh=await (await redeem(rotate)).json();
  assert.equal((await redeem(rotate)).status,400);
  assert.equal((await call('dot_warehouses',grant.access_token)).status,401);
  assert.equal((await call('dot_warehouses',fresh.access_token)).status,200);
  const revoked=await load('app/api/mcp-tokens/route.ts').DELETE(request('/api/mcp-tokens?id='+encodeURIComponent(dotRow.id),'DELETE'));
  assert.equal(revoked.status,200);
  assert.equal((await call('dot_warehouses',fresh.access_token)).status,401);
  assert.equal((await redeem({...rotate,refresh_token:fresh.refresh_token})).status,400);
  assert.equal((await http.POST(request('/mcp','POST',rpc('tools/list'),{authorization:'Bearer '+existing}))).status,200);
  console.log('Dot OAuth passed: consent, PKCE, read allowlist, isolation, refresh rotation, revocation');
 }finally{auth.requireAdmin=old;sql.exec("DELETE FROM flow_entities WHERE id IN ('dot-wh','dot-plan'); DELETE FROM access_audit WHERE actor='local:dotowner'; DELETE FROM mcp_tokens WHERE subject='local:dotowner'; DELETE FROM app_identity WHERE id='local_admin'; DELETE FROM password_accounts WHERE member_id='dotowner'; DELETE FROM app_members WHERE id='dotowner'");}
};
