// Local fixtures only. Set SALES_CSS_DIR to the built workspace CSS directory.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require('playwright');
const {users,call,visit,original,load}=require('./expo-followup.cjs');
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const v=visit('سمیه شریفی','staff0',{city:'تهران',company:'بیمارستان نمونه'});
 visit('متعلق به همکار','staff1');
 visit('غرفه‌دار','helper');
 const before=original();
 const desk=await call(users[0]);
 assert.equal(desk.rows.length,1);assert.equal(desk.rows[0].id,v);
 const {hospitalLeadList}=load('lib/hospital-lead-list.ts');
 const linked={id:'lead-id',data:{exhibition:{visitId:v}}};
 const joined=hospitalLeadList([linked],desk,'','');
 assert.equal(joined.length,1);assert.equal(joined[0].origins[0],'نمایشگاه هاسپیتکس');
 assert.equal(hospitalLeadList([],desk,'2999-01-01','').length,0);
 const checkFixture={name:'نماینده نمونه',reference:'4567',amount:'9000000',day:'2026-09-06',...JSON.parse(process.env.SALES_CHECK_FIXTURE||'{}')};
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {SalesPanel} from './components/trace/sales-panel';
 import {WarehouseDispatchPanel} from './components/trace/warehouse-dispatch-panel';
 import {productDispatchRows} from './lib/warehouse-dispatch';
 import {roleProfiles} from './lib/role-profiles';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 const role=location.pathname.slice(1),orderTest=role.startsWith('order-'),hospital=role==='hospital',agent=role==='buyer'||role==='order-rep',manager=role==='manager',finance=role==='finance';
 const roles={agent,manager,finance,staff:!agent&&!finance,homeSales:role==='staff'||role==='approved'||role==='order-home',hospitalSales:hospital,leads:hospital||manager};
 const agents=[{id:'a',revision:7,data:{kind:'representative',name:'نماینده نمونه',active:true,city:'تهران',contact:'مسئول نمونه',mobile:'09000000000',creditLimit:'0',termDays:0},canOperate:true,type:'sales_agent'}];
 const account={balance:'0',debt:'0',credit:'0',overdue:'0',invoices:[],payments:[],returns:[],aging:[],credits:[],allocations:[]};
 const state=role==='approved'||orderTest?'approved':agent?'buyer':finance?'finance':'draft';
 const today='2026-12-26',schedule=[{day:'2026-12-27',quantity:10}];
 const transfer={id:'cutover:a',revision:4,data:{agentId:'a',asOf:today,stageSince:'2026-12-25T10:00:00Z',state,orders:[{productId:'p',quantity:35,unitPrice:'788998000',termDays:20,schedule}],purchases:[],guarantees:[],balances:[]}};
 if(finance){
  transfer.data.balances=[{kind:'debt',amount:'1854800000',due:today,checks:[{reference:'00123',amount:'1000000',due:today}]},{kind:'credit',amount:'4800000'},{kind:'check',amount:'2000000',due:today}];
  const check=window.checkFixture;
  agents[0].data.name=check.name;
  transfer.data.guarantees=[{kind:'check',amount:check.amount,reference:check.reference,until:check.day},{kind:'note',reference:'A12',amount:'3000000',until:'2026-10-10'}];
 }
 const base={today,roles,agents,me:'staff0',products:[{id:'p',name:'اکسیژن‌ساز نمونه',model:'N1'}],accounts:[{...account,agentId:'a'}],
 pipeline:[],tasks:[],orders:state==='approved'?[{id:'cutover:a:order:0',revision:2,data:{agentId:'a',state,lines:[],invoicedQuantity:0}}]:[],
 deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[],records:[],cutovers:[transfer],cutoverFree:roles.staff?{p:7}:{},payments:[],returns:[],
 portfolio:[{agentId:'a',account,commission:{earned:'0',paid:'0',reserved:'0',available:'0',invoices:[]}}]};
 if(orderTest){
  agents[0].data.name='باران سلامت · خلیلی';
  base.products=[{id:'p',name:'اورفلو',model:'everflo',status:'فعال'}];
  base.orders[0].created='2026-12-25';
  Object.assign(base.orders[0].data,{code:'MID-TEST-1',openingId:'cutover:a',deliveryMode:'sale',invoiceOnDispatch:true,
   lines:[{productId:'p',quantity:35,unitNet:'788998000',unitPrice:'788998000'}],termDays:20,invoicedQuantity:30});
 }
 const profile=roleProfiles.find(p=>p.id==='hospital-sales');
 window.links=profile.links;
 window.saved=[]; window.fetch=async(url,init={})=>{
  const p=new URL(url,location.href).pathname;
  if(p==='/api/warehouse/dispatch'){
   const source={orderId:'MID-fixture',orderCode:'MID-TEST-1',destinationName:'باران سلامت · خلیلی',productName:'اورفلو',orderDay:today};
   return Response.json({rows:productDispatchRows({rows:[{...source,status:'reserved',quantity:20},{...source,status:'in_transit',quantity:10}]},
    {orders:[{id:source.orderId,data:{commitment:true,lines:[{quantity:35}]}}]})});
  }
  if(orderTest&&p==='/api/sales/quote'){
   const q=JSON.parse(init.body).items[0].quantity,quantity=Math.min(5,q),extra=q-quantity;
   return Response.json({quoteHash:'hash-'+q,day:today,amount:String(788998000*quantity+900000000*extra),currentAmount:String(900000000*extra),discount:'0',
    commitments:[{productId:'p',orderId:'cutover:a:order:0',code:'MID-TEST-1',total:35,held:0,sent:30,available:5,quantity,net:String(788998000*quantity),unitPrice:'788998000',termDays:20}],
    lines:extra?[{productId:'p',name:'اورفلو',quantity:extra,net:String(extra*900000000),unitNet:'900000000',discountBps:0}]:[],recipient:{address:'تهران'},termDays:0});
  }
  if(init.method==='POST'){window.saved.push(JSON.parse(init.body));return Response.json({ok:true})}
  if(p==='/api/sales/expo-followup')return Response.json(window.fixtureDesk);
  if(p==='/api/sales/leads')return Response.json({me:'staff0',records:[{id:'manual',data:{stage:'new',ownerId:'staff0',title:'مرکز مستقل',source:'phone',nextDue:today,segment:'hospital'}}],
  members:[{id:'staff0',name:'کارشناس نمونه'}],sources:{phone:'تماس'},today,stages:{new:'جدید'},dashboard:{total:1,open:1,estimatedOpenRial:'0',byStage:{},bySource:{},bySegment:{},byProduct:[],lossReasons:{}}});
  return Response.json(base);
 };
 const target=orderTest?(agent?'rep-new-order':'sales-view:new_order'):hospital?profile.links.find(l=>l.title==='سرنخ‌ها').target:'sales-view:cutover'+(manager?'':':a');
 createRoot(document.querySelector('main')).render(<LayoutAccountProvider accountId="fixture" onBack={()=>{}}>
 {role==='warehouse'?<WarehouseDispatchPanel demo={false} user={{isAdmin:false,permissions:{flowRoles:['inventory']}}} onSaved={()=>{}} onNavigate={()=>{}}/>:
 <SalesPanel targetId={target} demo={false} bankAccess={false} onNavigate={(s,t)=>window.last=t}/>}</LayoutAccountProvider>);
 `;
 const id=root+'/sales-ui-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.SALES_CSS_DIR||'dist/client/_next/static/css';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(css,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390])for(const role of ['warehouse','order-home','order-rep','hospital','staff','manager','buyer','finance','approved']){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(d=>window.fixtureDesk=d,desk);
  await page.addInitScript(f=>window.checkFixture=f,checkFixture);
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:html}):r.request().url().endsWith('fixture.js')?r.fulfill({contentType:'text/javascript',body:js}):r.abort());
  await page.goto('https://local.test/'+role);
  const button=name=>page.getByRole('button',{name,exact:true}).first();
  const shot=async label=>{if(process.env.SALES_SHOTS)await page.screenshot({path:path.join(process.env.SALES_SHOTS,label+'-'+width+'.png')})};
  if(role==='warehouse'){
   const list=page.getByRole('table',{name:'فهرست سفارش‌های باز'});
   await list.getByText(/۲۰ آماده ارسال/).waitFor();
   assert.match(await list.innerText(),/۱۰ در مسیر/);assert.doesNotMatch(await list.innerText(),/۳۵ دستگاه|منتظر رزرو/);
   assert.equal(await list.getByRole('button',{name:'بررسی و انجام'}).count(),1);
   await list.getByText(/۲۰ آماده ارسال/).scrollIntoViewIfNeeded();
   await shot(role);
  }else if(role.startsWith('order-')){
   const dialog=page.getByRole('dialog'),rep=role==='order-rep';
   if(!rep){
    await dialog.getByRole('combobox',{name:'خریدار',exact:true}).fill('خلیلی');
    await dialog.getByRole('option').filter({hasText:'خلیلی'}).click();
   }
   const product=dialog.getByRole(rep?'searchbox':'combobox',{name:'محصول',exact:true});
   await product.fill('اورفلو');await product.press('Enter');
   const count=dialog.getByLabel(rep?/تعداد دستگاه ردیف/:/^تعداد$/).first();
   await count.fill('۳');
   const summary=dialog.getByLabel('محاسبهٔ تعهد قبلی');
   await summary.getByText(/۳ دستگاه/).waitFor();
   assert.doesNotMatch(await summary.innerText(),/قیمت روز/);
   await count.fill('۸');
   if(!rep)await button('محاسبه و نمایش پیش‌فاکتور').click();
   await summary.getByText(/۵ دستگاه/).waitFor();
   await dialog.getByText(/۶٬۶۴۴٬۹۹۰٬۰۰۰/).first().waitFor();
   assert.match(await summary.innerText(),/۷۸۸٬۹۹۸٬۰۰۰/);
   assert.match(await summary.innerText(),/اورفلو × ۳/);
   await summary.evaluate(el=>el.scrollIntoView({block:'center'}));
   assert.ok(await summary.evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth&&el.scrollWidth<=el.clientWidth+1));
   await shot(role);
   await button(rep?'ارسال درخواست خرید':'تأیید و ثبت').click();
   await page.waitForFunction(()=>window.saved.length===1);
   const [sent]=await page.evaluate(()=>window.saved);
   assert.equal(sent.mode,'order');assert.equal(sent.agentId,'a');assert.equal(sent.quoteHash,'hash-8');
   assert.deepEqual(sent.items,[{productId:'p',quantity:8}]);
   assert.ok(!sent.commitments&&!sent.unitPrice);
  }else if(role==='hospital'){
   await page.getByText('نمایشگاه هاسپیتکس',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.links.filter(l=>l.target==='sales-view:expo').length),0);
   assert.equal(await page.getByText('مرکز مستقل',{exact:true}).count(),1);
   await shot(role);
   await page.getByLabel('جست‌وجوی پرونده').fill('هاسپیتکس');
   assert.equal(await page.getByText('مرکز مستقل',{exact:true}).count(),0);
   await page.locator('tr').filter({hasText:'هاسپیتکس'}).getByRole('button').click();
   await button('تکمیل فرم نمایشگاه').click();
   await page.getByText('نام و نام خانوادگی',{exact:false}).first().waitFor();
   await button('بازگشت').click();await button('بازگشت').click();
   await page.getByText('نمایشگاه هاسپیتکس',{exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.saved),[]);
  }else{
   if(role==='manager'){await button('ادامهٔ پرونده').waitFor();await shot('manager-overview');await button('ادامهٔ پرونده').click()}
   await page.getByText('برنامهٔ تحویل',{exact:true}).first().waitFor();
   await shot(role);
   await page.getByText('برنامهٔ تحویل',{exact:true}).first().evaluate(n=>n.scrollIntoView({block:'start'}));
   await shot(role+'-plan');
   if(role==='buyer'||role==='finance'){
    assert.equal(await button('افزودن نوبت').count(),0);
    await button(role==='buyer'?'تأیید و ارسال به مالی':'تأیید نهایی و انتقال سوابق').waitFor();
    if(role==='finance'){
     const approve=button('تأیید نهایی و انتقال سوابق'),back=button('برگشت برای اصلاح');
     const amount=page.getByLabel('مانده در سیستم قبلی (ریال)'),tick=page.locator('#sc-balance input[type=checkbox]');
     assert.ok(await approve.isDisabled()&&await tick.isDisabled());
     await back.click();await page.getByText('شرح مغایرت را بنویسید.').waitFor();
     assert.deepEqual(await page.evaluate(()=>window.saved),[]);
     await amount.fill('۱۸۵۴۸۰۰۰۰۰');assert.ok(await tick.isDisabled());
     await amount.fill('۱۸۵۰۰۰۰۰۰۰');await tick.check();
     await page.getByLabel('ماهیت مانده').selectOption('credit');assert.ok(!(await tick.isChecked())&&await tick.isDisabled());
     await page.getByLabel('ماهیت مانده').selectOption('debt');await tick.check();
     await page.locator('#sc-balance').evaluate(n=>n.scrollIntoView({block:'start'}));await shot('balance');
     await button('۲ چک بررسی نشده').click();
     assert.equal(await page.evaluate(()=>document.activeElement.closest('section')?.id),'sc-checks');
     const checks=page.locator('#sc-checks input');
     await checks.first().check();assert.ok(await approve.isDisabled());await checks.last().check();
     await button('۲ تضمین بررسی نشده').click();
     const docs=page.locator('#sc-guarantees .sc-review-line');
     assert.ok((await docs.first().innerText()).includes(checkFixture.reference));
     assert.match(await docs.first().innerText(),/تاریخ چک/);
     assert.doesNotMatch(await docs.first().innerText(),/منقضی شده|پایان اعتبار/);
     assert.ok(await docs.first().getByRole('radio').first().isEnabled());
     assert.match(await docs.last().innerText(),/منقضی شده/);
     assert.ok(await docs.last().getByRole('radio').first().isDisabled());
     await docs.last().getByRole('radio').last().check();assert.ok(await approve.isDisabled());
     await docs.first().getByRole('radio').first().check();assert.ok(await approve.isEnabled());
     const amountText=Number(checkFixture.amount).toLocaleString('fa-IR');
     await page.getByText('تضمین منظورشده در اعتبار خرید '+amountText+' ریال').waitFor();
     await docs.first().getByRole('radio').nth(1).check();
     await page.getByText(/تضمین منظورشده در اعتبار خرید ۰ ریال/).waitFor();
     await docs.first().getByRole('radio').first().check();
     await page.getByText('تضمین منظورشده در اعتبار خرید '+amountText+' ریال').waitFor();
     await page.locator('#sc-guarantees').evaluate(n=>n.scrollIntoView({block:'start'}));await shot('guarantees');
     await button('رفتن به تصمیم نهایی').click();await shot('decision');
     await approve.click();await page.waitForFunction(()=>window.saved.length===1);
     const [body]=await page.evaluate(()=>window.saved);
     assert.equal(body.decision,'approve');assert.equal(body.amount,'1850000000');assert.equal(body.balanceConfirmed,true);
     assert.deepEqual(body.reviewedChecks,[true,true]);assert.deepEqual(body.registryChecks,[true,false]);
     assert.deepEqual(body.guaranteeDecisions,['approve','exclude']);
     await page.reload();await amount.fill('۱۸۵۰۰۰۰۰۰۰');await tick.check();
     await checks.first().check();await checks.last().check();
     await docs.first().getByRole('radio').nth(1).check();await docs.last().getByRole('radio').last().check();
     await approve.click();await page.waitForFunction(()=>window.saved.length===1);
     const [registered]=await page.evaluate(()=>window.saved);
     assert.deepEqual(registered.registryChecks,[false,false]);
     assert.deepEqual(registered.guaranteeDecisions,['registered','exclude']);
     await page.reload();await page.getByLabel('شرح مغایرت در صورت برگشت').fill('اختلاف در شماره چک');
     await back.click();await page.waitForFunction(()=>window.saved.length===1);
     const [sent]=await page.evaluate(()=>window.saved);
     assert.equal(sent.decision,'return');assert.equal(sent.notes,'اختلاف در شماره چک');assert.ok(!sent.balanceConfirmed);
    }
   }else{
    await button('افزودن نوبت').click();
    await page.getByLabel('تعداد نوبت ۲').fill('۲۶');
    await page.getByText(/تاریخ‌ها را به ترتیب/).waitFor();
    await button('حذف نوبت ۲').click();
    if(role==='approved'){
     await page.getByLabel('تعداد نوبت ۱').fill('۱۱');
     await button('ذخیرهٔ برنامهٔ تحویل').click();
     await page.waitForFunction(()=>window.saved.length===1);
     const [body]=await page.evaluate(()=>window.saved);assert.equal(body.decision,'plan');assert.equal(body.schedule[0].quantity,11);assert.ok(!body.unitPrice);
     await button('مشاهدهٔ سفارش و رزرو').click();assert.equal(await page.evaluate(()=>window.last),'order:cutover:a:order:0');
    }
   }
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),role+' overflow '+width);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',role,width);
 }}finally{await browser.close()}
 assert.equal(original(),before);
})().catch(e=>{console.error(e);process.exitCode=1});
