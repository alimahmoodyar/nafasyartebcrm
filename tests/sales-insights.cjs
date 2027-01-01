const assert=require('node:assert/strict'),path=require('path');
module.exports=async function checkReports({sql,load,base,rep,salesUser,other,browser,handle,folder,context,today,seed}){
 const actors={buyer:rep,sales:salesUser};
 const now=new Date().toISOString();
 for(const [id,role] of Object.entries({manager:'sales_manager','sales-finance':'sales_finance',treasurer:'treasurer','finance-director':'finance_director',ceo:'ceo'})){
  const permissions=load('lib/permissions.ts').accessPermissions({roleAssignment:{roles:[role]}});
  const u=actors[id]={userId:'local:test-'+id,name:id,email:'test-'+id+'@example.com',isAdmin:false,permissions};
  sql.prepare("INSERT INTO app_members(id,email,name,unit,status,subject,permissions,revision,created,updated) VALUES(?,?,?,'test','active',NULL,?,1,?,?)").run(u.userId.slice(6),u.email,u.name,JSON.stringify(permissions),now,now);
 }
 const get=async(who,id,suffix='',status=200)=>{
  const response=await context.run(who,()=>load('app/api/sales/monitor/route.ts').GET(new Request(base+'/api/sales/monitor?insight='+id+suffix,{headers:{origin:base}})));
  const r=await response.json();
  assert.equal(response.status,status,id+' '+who.name+' '+JSON.stringify(r).slice(0,180));
  return r;
 };
 const views=['ceo','finance-director','sales-finance','treasurer'];
 const {operationSession,profileSession}=load('lib/profile-review.ts');
 const root={userId:'local:test-admin',email:'admin@example.com',name:'test-admin',isAdmin:true,permissions:{}};
 const director=await operationSession(root,'finance-director','','local-test');
 assert.equal(director.permissions.roleAssignment,undefined);
 const details=await get(director,'finance-director','&metric=delivered');
 assert.deepEqual(details.rows,(await get(actors['finance-director'],'finance-director','&metric=delivered')).rows);
 await get({...director,permissions:{...director.permissions,financialRead:[]}},'finance-director','',403);
 await get(profileSession(root,'finance-director',[]),'finance-director','',403);
 await get(await operationSession(root,'ceo','','local-test'),'finance-director','',403);
 await get(director,'ceo','',403);
 for(const view of views)for(const u of [rep,other,salesUser,actors.manager,...views.filter(k=>k!==view).map(k=>actors[k])])await get(u,view,'',403);
 const ceo=await get(actors.ceo,'ceo','&metric=revenue');
 const value=(report,k)=>report.metrics.find(m=>m.key===k).value;
 console.log('CEO',ceo.metrics.map(m=>m.key+'='+m.value).join(' '),ceo.rows[0]);
 assert.equal(ceo.metrics.length,8);
 for(const [key,amount] of Object.entries({invoices:3000,transit:0,delivered:1000,revenue:1000}))assert.equal(value(ceo,key),String(amount));
 assert.ok(ceo.rows[0].journal);assert.equal(ceo.rows[0].serial,'SN1');assert.equal(ceo.rows[0].order,'SO-LEGACY');
 await get(actors.ceo,'ceo','&metric=bank',400);
 await get(actors.ceo,'ceo','&page=-1',400);
 assert.equal((await get(actors.ceo,'ceo','&metric=invoices&search=INV۱')).count,1);
 const finance=await get(actors['sales-finance'],'sales-finance','&metric=undelivered');
 assert.equal(value(finance,'undelivered'),'1');assert.equal(value(finance,'unposted'),'0');
 assert.match(finance.rows[0].note,/۱ از ۳/);
 const cash=await get(actors.treasurer,'treasurer','&metric=month');
 assert.equal(JSON.stringify(cash).includes('SO-LEGACY'),false);
 assert.deepEqual(cash.metrics.map(m=>m.value),['1000','0','2000']);
 const {reportPage}=load('lib/sales-insights.ts');
 const rows=Array.from({length:13},(_,i)=>({id:'o'+i,type:'sales_order',data:{code:'CODE'+i,agentId:'party',amount:'9007199254740993'}}));
 const results=reportPage('ceo',[...rows,{id:'party',type:'sales_agent',data:{name:'test'}}],[],[],today,new URLSearchParams('metric=orders&page=2'));
 assert.equal(results.count,13);assert.equal(results.rows.length,1);
 assert.equal(value(results,'orders'),String(BigInt(13)*BigInt('9007199254740993')));
 seed('report-bank-row','sales_bank_row',{day:today,direction:'in',kind:'transfer',reference:'BANK-731',accountId:'missing',amount:'1250000'});
 const before=sql.prepare('select total_changes() n').get().n;
 for(const [id,u] of [...Object.entries(actors),['finance-director',director]]){
  const p=await browser.newPage({viewport:{width:390,height:900}}),errors=[];
  try{
   p.setDefaultTimeout(5500);
   await p.addInitScript(user=>{window.testBuyer=user},u);
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',route=>route.request().method()==='GET'?handle(route,u):route.abort());
   await p.goto(base+'/report?'+id);
   const card=p.locator('[data-report="'+id+'"]');
   await card.waitFor();
   assert.equal(await p.locator('[data-report]').count(),1);
   if(views.includes(id)){
    await card.locator(':scope > summary').click();
    const select={ceo:'revenue','finance-director':'delivered',treasurer:'month','sales-finance':'undelivered'}[id];
    await card.locator('[data-metric="'+select+'"]').click();
    await card.locator('.si-detail').waitFor();
    if(id!=='treasurer')assert.match(await card.innerText(),/SN1/);
    if(id==='ceo'){
     await card.locator('input').fill('NO-SUCH-SERIAL');
     await card.locator('form button').click();await card.getByText('موردی پیدا نشد.').waitFor();
     await card.locator('input').fill('SN۱');await card.locator('form button').click();await card.locator('li').first().waitFor();
    }
    if(id==='treasurer'){await card.locator('details summary').first().click();assert.match(await card.innerText(),/BANK-731/)}
   }else if(id==='sales'){
    await card.locator('summary').nth(1).click();assert.match(await card.innerText(),/۲ دستگاه/);
   }else{
    assert.match(await card.innerText(),/۳٬۰۰۰/);assert.match(await card.innerText(),/۱ دستگاه/);
    if(id==='buyer')assert.doesNotMatch(await p.locator('body').innerText(),/SECRET REP B/);
   }
   for(const width of [390,1280]){
    await p.setViewportSize({width,height:940});await card.evaluate(e=>e.scrollIntoView({block:'start'}));await p.waitForTimeout(220);
    if(id==='buyer')assert.ok(await p.locator('.si-buyer-account').first().evaluate(e=>e.scrollWidth<=e.clientWidth+1),'buyer account width');
    await p.screenshot({path:path.join(folder,'report-'+id+(u===director?'-operation':'')+'-'+width+'.png')});
    assert.equal(await card.evaluate(e=>e.scrollWidth>e.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1),false,id+' '+width+' overflow');
   }
   assert.deepEqual(errors,[]);console.log(id,'390/1280 passed');
  }catch(e){console.log(id,errors,(await p.locator('body').innerText()).slice(0,490));throw e}finally{await p.close()}
 }
 assert.equal(sql.prepare('select total_changes() n').get().n,before);
};
