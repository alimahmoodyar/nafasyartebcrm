const assert=require('node:assert/strict');

module.exports=async({load,sql,db,user,seed,entity,run,request,api,files,get,post,act,upload,unread,directPost,receiptFor,admin,a,agent,coord,objects})=>{
 const {resolveRoleAssignment}=load('lib/permissions.ts');
 const staff=user('expert-a',resolveRoleAssignment({roles:['home_sales']}));
 const other=user('expert-b',{salesRoles:['staff']});
 const manager=user('manager-sales',{roleAssignment:{roles:['sales_manager']}});
 const unassigned=[admin,a,agent,coord,
  user('financial',{salesRoles:['finance']}),user('reports',{salesRoles:['viewer','report_viewer']}),
  user('assistant-sales',resolveRoleAssignment({roles:['sales_manager_assistant']})),
  user('other-sales',resolveRoleAssignment({roles:['hospital_sales']})),
  user('transport',{transportRoles:['manager']}),
  user('unrelated',{roleAssignment:{roles:['custodian']},salesRoles:['manager']})];
 const makeBuyer=(id,kind,ownerId,extra={})=>{
  const salesAgentId='dossier:'+id;
  seed(salesAgentId,'sales_agent',{name:id,kind,ownerId,active:true});
  seed('member-role-assignment:'+id,'member_role_assignment',{bindings:[{profileId:'sales-representative',agentId:salesAgentId}]});
  return user(id,{salesRoles:['agent'],salesAgentId,...extra});
 };
 const buyers=Object.keys(load('lib/sales-network-contract.ts').partnerKinds)
  .map((kind,i)=>makeBuyer('buyer-'+kind,kind,i%2?other.userId:staff.userId));
 assert.ok(buyers.length>=5);
 const dual=makeBuyer('buyer-dual','representative',staff.userId,resolveRoleAssignment({roles:['sales_agent','service_agent'],salesAgentId:'dossier:buyer-dual',serviceAgentId:'service-dual',serviceDomains:['home']}));
 const unknown=makeBuyer('buyer-unassigned','unknown','');
 const directory=async(u,q='&channel=direct')=>{
  const r=await get(u,'','&view=directory'+q);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;
 };
 const ids=async(u,q)=>(await directory(u,q)).people.map(p=>p.id).sort();
 const message=id=>({mode:'create',kind:'message',recipientType:'person',recipientId:id,body:'private text',title:'private',priority:'normal'});
 const send=(u,id)=>directPost(u,'personal',message(id));
 const alias=id=>'@role:sales-representative:'+id;
 const buyer=buyers[0],id=buyer.userId,key=buyer.permissions.salesAgentId;
 seed('profile:'+id,'account_profile',{image:'/9j/2Q=='});
 seed('position:privacy','position',{name:'Only customer',active:true,members:[id]});
 assert.deepEqual(await ids(unknown),[manager.userId]);
 assert.deepEqual(await ids(dual),[staff.userId,manager.userId]);
 for(const [i,customer] of buyers.entries()){
  const owner=i%2?other:staff,foreign=i%2?staff:other;
  const expected=[owner.userId,manager.userId].sort();
  for(const q of ['','&channel=direct','&channel=direct&page=first']){
   const dir=await directory(customer,q);
   assert.deepEqual(dir.people.map(x=>x.id).sort(),expected);
   assert.deepEqual(dir.positions,[]);
  }
  for(const u of [owner,manager,foreign,...unassigned]){
   const allowed=u===owner||u===manager;
   assert.equal((await ids(u)).includes(customer.userId),allowed,u.userId+' -> '+customer.userId);
   assert.equal((await ids(u,'')).includes(alias(customer.userId)),allowed);
   if(!allowed){
    assert.equal((await send(u,customer.userId)).status,400);
    assert.equal((await send(customer,u===admin?'@owner':u.userId)).status,400);
   }
  }
  for(const peer of buyers)if(peer!==customer)assert.equal((await send(customer,peer.userId)).status,400);
  assert.equal((await post(customer,message('@role:sales-manager'))).status,400);
  assert.equal((await post(foreign,message(alias(customer.userId)))).status,400);
  assert.equal((await send(manager,customer.userId)).status,200);
  assert.equal((await send(customer,manager.userId)).status,200);
 }
 seed('position:vacant','position',{name:'Vacant',active:true,members:[]});
 const positions=(await directory(a,'')).positions;
 assert.equal(positions.some(x=>x.id==='position:privacy'),false);
 assert.equal(positions.some(x=>x.id==='position:vacant'),true);
 const photo='/api/inbox?channel=direct&avatar='+id;
 const lookup=(u,path)=>run(u,()=>api.GET(request(path)));
 assert.equal((await lookup(staff,photo)).status,200);
 assert.equal((await lookup(other,photo)).status,404);
 const saved=await send(staff,id);assert.equal(saved.status,200);
 const thread=(await saved.json()).threadId;
 assert.equal((await act(buyer,thread,'reply')).status,200);
 const attachment=await upload(buyer,thread);assert.equal(attachment.status,201);
 const download=()=>run(staff,()=>files.GET(request('/api/inbox/files?thread='+thread+'&id='+attachment.data.file.id)));
 const listing=()=>run(staff,()=>files.GET(request('/api/inbox/files?channel=direct&peer='+id)));
 assert.equal((await download()).status,200);
 assert.equal((await listing()).status,200);
 const history=await post(staff,message(alias(id)));assert.equal(history.status,200);
 const available=async()=> (await get(staff,'','&channel=history&view=availability')).data.available;
 assert.equal(await available(),true);
 const snapshot=()=>JSON.stringify(sql.prepare("SELECT * FROM flow_entities WHERE type LIKE 'inbox_%' ORDER BY id").all());
 const before=snapshot(),fileSnapshot=Array.from(objects,([k,v])=>[k,Buffer.from(v).toString('base64')]);
 const assign=owner=>sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.ownerId',?) WHERE id=?").run(owner,key);
 const oldUnread=await unread(staff);assert.ok(oldUnread>0);
 assign(other.userId);
 assert.equal(await available(),false);
 for(const u of [buyer,staff,other,manager]){
  for(const q of ['','&channel=direct']){
   assert.equal((await get(u,thread,q)).status,404);
   assert.ok(!(await get(u,'',q)).data.threads.some(t=>t.id===thread));
  }
  assert.equal((await act(u,thread,'read')).status,404);
  assert.equal((await act(u,thread,'reply')).status,404);
 }
 assert.equal((await get(staff,history.data.threadId,'&channel=history')).status,404);
 assert.equal((await lookup(staff,photo)).status,404);
 assert.equal((await download()).status,404);
 assert.equal((await listing()).status,404);
 assert.equal((await upload(staff,thread)).status,404);
 assert.equal((await receiptFor(staff,staff.userId,thread)).status,404);
 assert.equal((await run(staff,()=>load('app/api/inbox/live/route.ts').GET(request('/api/inbox/live?channel=direct&peer='+id)))).status,404);
 assert.equal(await unread(staff),0);
 assert.equal((await get(staff,'','&channel=direct&view=badge')).data.count,0);
 assert.equal((await send(staff,id)).status,400);
 assert.equal((await send(buyer,staff.userId)).status,400);
 assert.deepEqual(await ids(buyer),[other.userId,manager.userId]);
 assert.equal(snapshot(),before);
 assert.deepEqual(Array.from(objects,([k,v])=>[k,Buffer.from(v).toString('base64')]),fileSnapshot);
 assign(staff.userId);
 assert.equal(await unread(staff),oldUnread);
 assert.equal((await download()).status,200);
 assert.equal(await available(),true);
 assert.equal((await get(staff,thread)).data.messages[0].body,'private text');
 const original=db.batch;
 try{
  db.batch=stmts=>{assign(other.userId);return original(stmts)};
  assert.ok((await send(staff,id)).status>=400);
  assert.equal(snapshot(),before);
 }finally{db.batch=original;assign(staff.userId)}
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.active',0) WHERE id=?").run(key);
 assert.deepEqual(await ids(buyer),[]);
 assert.ok(!(await ids(manager)).includes(id));
 assert.equal((await get(staff,thread)).status,404);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.active',1) WHERE id=?").run(key);
 const retired=makeBuyer('retired-buyer','branch',staff.userId);
 const oldMessage=await send(staff,retired.userId);
 assert.equal(oldMessage.status,200);
 const oldId=(await oldMessage.json()).threadId;
 sql.prepare("UPDATE app_members SET permissions='{}',status='disabled' WHERE id=?").run(retired.userId);
 sql.prepare("INSERT INTO password_accounts(member_id,username,password_hash) VALUES(?,?,'disabled')").run(retired.userId,'@replaced:'+retired.userId);
 assert.equal((await get(staff,oldId)).status,404);
 assert.ok(entity(oldId));
 // Filtering must happen before the first-page and thread limits.
 for(let i=0;i<30;i++)makeBuyer('000-hidden-'+i,'reseller',other.userId);
 const first=await directory(staff,'&channel=direct&page=first');
 assert.equal(first.people.length,24);assert.equal(first.hasMore,true);
 assert.ok(first.people.every(p=>!p.id.startsWith('000-hidden-')));
 for(let i=0;i<305;i++)seed('000-old-'+i,'inbox_thread',{kind:'message',recipientType:'person',sender:id,recipientId:a.userId,senderName:id});
 const visible=(await get(a,'','&channel=direct')).data;
 assert.equal(visible.limited,false);
 assert.ok(visible.threads.length>0&&visible.threads.every(t=>t.sender!==id));
 console.log('PASS customer privacy across '+buyers.length+' classes, dual and unassigned accounts, role aliases, directory, direct, live, receipt, unread, reassignment, transaction race, retained messages and files.');
 if(process.env.INBOX_BROWSER)await require('./inbox-privacy-browser.cjs')({staff,other,manager,buyer,a,run,api,request});
};
