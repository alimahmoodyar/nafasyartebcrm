// node tests/sales.cjs --offers [--browser] — same in-memory migrations and authenticated routes as sales.
const assert=require('node:assert/strict');
module.exports=async({load,sql,actor,member,admin,manager,staff,viewer,finance,warehouse,seed,entity,all,op,post,request,quoteApi,sales,context,today,now,past,future,catalog})=>{
 const offers=load('app/api/sales/offers/route.ts'),path='/api/sales/offers';
 const home=id=>actor(id,[],{roleAssignment:{roles:['home_sales']}}),seller=home('sales-a'),other=home('sales-b');
 member(seller);member(other);
 const entry=(id,name,kind,ownerId='sales-a')=>seed(id,'sales_agent',{name,kind,ownerId,phone:'02155555555',city:'تهران',address:'آدرس نمونه',province:'تهران',partyNumber:'1234512345',mobile:'09123456000',termDays:0,creditLimit:'0',active:true,tradeName:'تجهیز '+name});
 entry('a','بحرینی آزمایشی','representative');entry('b','عامل آزمایشی','reseller');entry('c','فروشگاه آزمایشی','end_customer');entry('d','شعبه آزمایشی','branch');entry('e','معرف','referrer');entry('f','خریدار دیگر','representative','sales-b');
 for(const [kind,price,discountBps] of [['representative',1000000,500],['reseller',1200000,200],['end_customer',1500000,0],['branch',850000,0]]){
  seed('t-'+kind,'sales_template',{kind,version:1,discountBps,cashBps:10000,months:0,minCashBps:0,maxMonths:12,productPrices:[{productId:'product',unitPrice:String(price)}]});
 }
 sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES('product','product',?,?)").run(JSON.stringify({name:'اکسیژن‌ساز ۱۰ لیتری',model:'S10',code:'P1',productionMode:'routine',status:'فعال'}),now);
 const requestSource={channel:'phone',day:today,contactName:'فروش'},items=[{productId:'product',quantity:2}];
 const submit=(b,user=seller,status=200)=>post(offers,path,b,user,status);
 const preview=(agentId,extra={},user=seller,status=200)=>submit({mode:'preview',agentId,items,...extra},user,status);
 const history=async(user,query='',status=200)=>{const r=await context.run(user,()=>offers.GET(request(path+query)));assert.equal(r.status,status);return r.json()};
 const issue=(q,extra={})=>({mode:'issue',agentId:q.agentId,days:q.days,hash:q.hash,items,id:crypto.randomUUID(),confirmed:true,...extra});
 const mcp=(name,args,user=seller,scope='read')=>catalog.executeTool(name,args,'https://test.local',{user,scope,tokenId:null});
 const snapshot=()=>JSON.stringify(sql.prepare("SELECT * FROM flow_entities WHERE type!='price_offer' ORDER BY id").all());
 const before=snapshot();
 const a=await preview('a',{kind:'branch',discountBps:7500,unitPrice:'1'});
 assert.equal(a.amount,'1900000');assert.equal(a.kind,'representative');assert.equal(a.days,7);
 const {addDay}=load('lib/duties.ts');
 assert.equal(a.until,addDay(today,6));assert.equal(a.approval,false);
 assert.equal((await preview('b')).amount,'2352000');assert.equal((await preview('c')).amount,'3000000');assert.equal((await preview('d')).amount,'1700000');
 await preview('e',{},seller,400);await preview('f',{},seller,404);
 for(const u of [staff,viewer,finance,warehouse,actor('rep',['agent'],{salesAgentId:'a'})]){await history(u,'',403);await preview('a',{},u,403)}
 await preview('a',{items:items.concat(items)},seller,400);await preview('a',{days:0},seller,400);
 await preview('a',{items:[{...items[0],quantity:-1}]},seller,400);
 await submit(issue(a,{confirmed:false}),seller,400);
 await submit(issue(a,{days:6}),seller,409);
 await submit(issue(a,{days:31}),seller,400);
 for(const user of [seller,manager]){
  for(const days of [1,6,30]){
   const custom=await preview('a',{days},user);
   assert.equal(custom.until,addDay(today,days-1));assert.equal(custom.days,days);assert.equal(custom.amount,a.amount);
  }
  for(const days of [-1,1.5,31,365])await preview('a',{days},user,400);
 }
 assert.equal((await mcp('preview_price_offer',{agentId:'a',items,days:30})).until,addDay(today,29));
 await assert.rejects(mcp('preview_price_offer',{agentId:'a',items,days:31}));
 assert.doesNotMatch(JSON.stringify(a),/1234512345|09123456000/);
 const matches=await mcp('match_price_offer_buyer',{number:'1234512345'});
 assert.ok(matches.ids.includes('a')&&!matches.ids.includes('f'));
 const body=issue(a),saved=await submit(body);
 assert.equal(saved.state,'issued');assert.equal((await submit(body)).repeated,true);assert.equal(all('price_offer').length,1);
 assert.equal((await history(other)).offers.length,0);assert.equal((await history(manager)).offers.length,1);
 const q=await mcp('preview_price_offer',{agentId:'b',items});assert.equal(q.amount,'2352000');
 await assert.rejects(mcp('price_offer_apply',issue(q)));
 await mcp('price_offer_apply',issue(q),seller,'read_write');assert.equal((await mcp('get_price_offers',{})).offers.length,2);
 assert.equal(snapshot(),before);
 const create=async(kind,name)=>op('rep_application_create',{agentId:'',name,kind,mobile:'09125555555',partyType:'company',province:'تهران',city:'تهران',submitForReview:false},seller);
 const fresh=(await create('representative','نمایندگی نمونه')).id;
 assert.equal(entity(fresh).data.ownerId,'sales-a');
 const p=await preview(fresh,{days:30});assert.equal(p.approval,true);assert.equal(p.amount,a.amount);
 const pending=await submit(issue(p));assert.equal(pending.state,'pending');
 const review={id:crypto.randomUUID(),mode:'approve',revision:1,confirmed:true,offerId:pending.id};
 await submit(review,seller,403);await submit(review,manager);assert.equal(entity(pending.id).data.state,'issued');
 assert.equal(entity(pending.id).data.until,addDay(today,29));
 const existing=await submit(issue(p));
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.days',45,'$.until',?) WHERE id=?").run(addDay(today,44),existing.id);
 await submit({...review,id:crypto.randomUUID(),offerId:existing.id},manager);
 assert.equal(entity(existing.id).data.days,45);assert.equal(entity(existing.id).data.until,addDay(today,44));
 const todayOnly=await submit(issue(await preview('a',{days:1})));
 assert.equal(entity(todayOnly.id).data.until,today);
 assert.ok((await history(seller,'?filter=issued')).offers.some(o=>o.id===todayOnly.id));
 assert.equal(entity(saved.id).data.until,addDay(today,6));
 await submit({...review,id:crypto.randomUUID()},manager,409);
 assert.equal(entity(fresh).type,'sales_rep_application');assert.equal(entity(fresh).data.active,false);
 const administrative=await submit(issue(await preview(fresh,{},admin)),admin);
 assert.equal(administrative.state,'pending');
 assert.equal(entity(administrative.id).data.creator,admin.userId);
 await submit({...review,id:crypto.randomUUID(),offerId:administrative.id},admin,403);
 await submit({...review,id:crypto.randomUUID(),offerId:administrative.id},manager);
 assert.equal(entity(administrative.id).data.reviewer,manager.userId);
 const forAdmin=await submit(issue(p));
 await submit({...review,id:crypto.randomUUID(),offerId:forAdmin.id},admin);
 assert.equal(entity(forAdmin.id).data.reviewer,admin.userId);
 const retail=(await create('end_customer','خریدار آزمایشی')).id;
 assert.equal((await submit(issue(await preview(retail)))).state,'issued');
 const pending2=await submit(issue(p));await submit({...review,id:crypto.randomUUID(),mode:'reject',offerId:pending2.id},manager);
 assert.equal(entity(pending2.id).data.state,'rejected');
 const order=async(agentId,id,expected=200)=>{
  const {quoteHash}=await post(quoteApi,'/api/sales/quote',{agentId,items},seller);
  return op('order',{agentId,items,priceOfferId:id,requestSource,quoteHash},seller,expected);
 };
 await order('a',saved.id,409);assert.equal(entity(saved.id).data.state,'issued');
 assert.equal(all('sales_order').length,0);assert.equal(all('sale').length,0);
 const c=await submit(issue(await preview('c')));
 await order('c',saved.id,409);
 await order('c',c.id);
 assert.equal(entity(c.id).data.state,'converted');await order('c',c.id,409);assert.equal(all('sales_order').length,1);
 sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.until',?) WHERE id=?").run(past,saved.id);
 await order('a',saved.id,409);assert.ok((await history(seller,'?filter=history')).offers.some(o=>o.id===saved.id));
 const prev=await preview('d');sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.discountBps',200),revision=revision+1 WHERE id='t-branch'").run();
 await submit(issue(prev),seller,409);
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 const legacy={productId:'product',quantity:1,unitPrice:'50000',termDays:0};
 seed('cutover:b','sales_cutover',{agentId:'b',state:'approved',orders:[legacy],purchases:[],guarantees:[],balances:[],start:past,asOf:today});
 seed('cutover:b:order:0','sales_order',{agentId:'b',openingId:'cutover:b',code:'OLD',invoiceOnDispatch:true,deliveryMode:'sale',state:'approved',termDays:0,invoicedQuantity:0,amount:'50000',lines:[{...legacy,unitNet:legacy.unitPrice,net:'50000'}]});
 const intact=snapshot();const priced=await preview('b');assert.equal(priced.amount,'2352000');await submit(issue(priced));assert.equal(snapshot(),intact);
 const real=await post(quoteApi,'/api/sales/quote',{agentId:'b',items},seller); assert.equal(real.commitments[0].quantity,1);assert.equal(real.amount,'1226000');assert.equal(snapshot(),intact);
 const held=await submit(issue(priced));
 await order('b',held.id,409);assert.equal(entity(held.id).data.state,'issued');assert.equal(snapshot(),intact);
 const retry=await submit(issue(await preview('c')));
 const {quoteHash}=await post(quoteApi,'/api/sales/quote',{agentId:'c',items},seller);
 const race=()=>context.run(seller,()=>sales.POST(request('/api/sales',{mode:'order',id:crypto.randomUUID(),agentId:'c',items,priceOfferId:retry.id,requestSource,confirmed:true,quoteHash})));
 const count=all('sales_order').length;
 const responses=await Promise.all([race(),race()]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.equal(all('sales_order').length,count+1);
 assert.equal(entity(retry.id).data.state,'converted');
 const approval={productId:'product',pricingApprovalId:'approved',active:true,kind:'branch',effectiveFrom:today,unitPrice:'2000000'};
 seed('approved-branch','sales_price',approval);
 seed('later-branch','sales_price',{...approval,unitPrice:'3000000',effectiveFrom:future});
 await preview('d',{},seller,409);
 seed('approved','pricing_approval',{productId:'product',kind:'branch',calculation:{unitPrice:'2000000',minimumNet:'1950000'}});
 assert.equal((await preview('d')).amount,'3920000');assert.equal((await preview('a')).amount,a.amount);
 assert.equal(sql.prepare('PRAGMA foreign_key_check').all().length,0);
 console.log('PASS price offers: class prices, assignments, draft enrollment, authority, MCP, idempotency, expiry, order guards, isolation');
 if(process.argv.includes('--browser')){
  sql.prepare("UPDATE flow_entities SET data=json_set(data,'$.cashBps',3000,'$.days',45),revision=revision+1 WHERE id='t-representative'").run();
  assert.deepEqual((await preview('a')).terms,{cashBps:3000,days:45});
  await require('./price-offers-browser.cjs')({seller,manager,sales,quoteApi,offers,request,context,all,entity,load});
 }
};
