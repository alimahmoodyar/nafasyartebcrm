const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {ServiceExpertDashboard} from './components/trace/service-expert-dashboard';
 import {OfficeRepairDispatch} from './components/trace/office-repair-dispatch';
 const user={userId:'demo',assignedProfileIds:['home-service'],permissions:{serviceRoles:['coordinator','support'],serviceDomains:['home']}};
 const item={code:'10000001',accountingCode:'009652',photoId:'demo-photo',name:'فیلتر ورودی دستگاه',unit:'عدد',revision:2,central:12_000,available:4_000,pending:2000};
 const agency={id:'a',code:'A01',name:'آزمایشی',contactName:'مسئول نمونه',salesAgentId:'linked-sales',city:'تهران',status:'active',active:true,coverage:[],training:[],evaluations:[],history:[]};
 const requests=[{id:'office-supply:abcdef12',revision:3,at:new Date().toISOString(),lines:[{partCode:item.code,name:item.name,unit:'عدد',quantity:2000,received:0,delivered:1000}],deliveries:[{id:'waiting',awaitingLogistics:true,code:'B2',quantity:1000,partCode:item.code},{id:'d',code:'B1',quantity:1000,partCode:item.code}]}];
 window.sent=[];
 window.fetch=async (path,options={})=>{
  const url=new URL(path,location.href),params=url.searchParams;
  if(params.get('desk')==='overview')return Response.json({debt:'220000',credit:'550000',orders:1,repairs:0,cartons:1,recent:[{type:'as_order',id:'order-1',at:'2026-12-10',state:'requested'}]});
  if(params.get('view')==='report'){
   const days=[{day:'2026-12-15',staff:2,site:4}];
   return Response.json({accountId:'demo',today:'2026-12-15',daily:days,monthDays:days,monthly:[{...days[0],start:'2026-11-22',end:'2026-12-21',partial:true}]});
  }
  if(params.get('view')==='history'){window.historyQuery=params.get('q');window.historyAgency=params.get('agency');return Response.json({accountId:'demo',groups:[],more:false});}
  if(options.method==='POST'){const body=JSON.parse(options.body);window.sent.push(body);return Response.json({saved:true,complete:true})}
  if(url.pathname.endsWith('/agencies'))return Response.json({warnings:[],rights:{manager:false},agency,agencies:[agency],page:1,pages:1});
  if(url.pathname.endsWith('/service-repairs'))return Response.json({supply:true,id:'office-supply:abcdef12',revision:3,requestId:'abcdef12',partCode:item.code,lines:[{partCode:item.code,name:item.name,unit:'عدد',quantity:2000,delivered:0,stock:[{id:'b',code:'B1',location:'A',quantity:10000}]}]});
  if(params.has('desk'))return Response.json(params.get('desk')==='requests'?{requests}:params.get('desk')==='agents'?{agents:[agency]}:{items:[{...item,...(params.get('desk')==='agency'?{priceRial:'50000',tariffId:'t',tariffRevision:4}:{})}],more:false});
  return Response.json({rows:[],materials:[],technicians:[],lots:[],orders:[],agents:[],shipments:[],claims:[],cases:[],parts:[],tariffs:[],users:[],members:[],files:[],products:[],requests:[]});
 };
 createRoot(document.querySelector('main')).render(location.hash==='#warehouse'?<OfficeRepairDispatch caseId="office-supply:abcdef12" workspace="" onSaved={()=>{}}/>:<ServiceExpertDashboard phoneActivation headerScan user={user} onNavigate={()=>{}}/>);
 `;
 const id=root+'/desk-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'desk',resolveId(v){if(v.endsWith('deskFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'deskFixture',formats:['iife'],name:'Fixture'}}});
 const script=[result].flat()[0].output.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.|personnel-admin-panel\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+fs.readFileSync('components/trace/home-parts-desk.css','utf8')+fs.readFileSync('components/trace/home-service-agency.css','utf8')+'</style><body><main class="trace" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 await page.route('**/*',route=>{
  const p=new URL(route.request().url()).pathname;
  if(p==='/api/after-sales/parts'&&new URL(route.request().url()).searchParams.get('photo')==='demo-photo')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect x="17" y="12" width="46" height="56" rx="6" fill="#466586"/><path d="M25 21h30v38H25z" fill="#e1ecf5" stroke="#fff"/><path d="M31 22v36m6 0V22m6 0v36m6 0V22" stroke="#9eafbf" stroke-width="3"/></svg>'});
  if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});
  if(p.startsWith('/brand/')||p==='/fonts/Vazirmatn.woff2')return route.fulfill({path:path.join(root,'public',p)});
  return route.fulfill({contentType:'text/html',body:html});
 });
 const button=name=>page.getByRole('button',{name,exact:typeof name==='string'});
 const click=name=>button(name).click();
 const check=async name=>{
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow at '+width);
  if(process.env.DESK_SCREEN)await page.screenshot({path:path.join(process.env.DESK_SCREEN,name+'-'+width+'.png'),fullPage:true});
 };
 await page.goto('https://local.test/');
 await button('درخواست و سفارش قطعه').waitFor();
 assert.equal(await button('درخواست و سفارش قطعه').count(),1);
 await button(/مسئول نمونه/).waitFor();await check('home');
 await click('پروندهٔ جدید');await page.locator('.home-service-agency form').first().waitFor();await check('new');
 await click('فهرست نمایندگی‌ها');await click('بازگشت به خانه');
 await click('فعال‌سازی دستگاه');
 await page.getByText('مجموع ثبت گارانتی ماه‌ها').waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('.recharts-bar-rectangle path')].filter(p=>p.getBBox().height>15).length>=2);
 await check('activation');
 for(const [label,purpose] of [[/فعال‌سازی اولیه/,'activate'],[/تعویض برد/,'board'],[/اصلاح سامانه قدیم/,'legacy-correction']]){
  await click(label);assert.equal(await page.locator('.phone-activation-purpose select').inputValue(),purpose);await click('بازگشت');
 }
 await click(/فعال‌سازی گروهی/);await click('افزودن دستگاه');await check('group');await click('بازگشت به صدور کد');
 await click('بازگشت');
 if(width===1280)assert.equal((await button('درخواست و سفارش قطعه').boundingBox()).y,(await button('گزارش عملکرد شبکه').boundingBox()).y);
 await click('درخواست و سفارش قطعه');
 await page.getByLabel('نام قطعه یا کد حسابداری').fill('۰۰۹۶۵۲');await click('جست‌وجو');
 await page.getByText('009652',{exact:true}).waitFor();
 const photo=page.getByRole('img',{name:'فیلتر ورودی دستگاه'});
 await photo.evaluate(img=>img.decode());await photo.click();
 assert.ok(await page.getByLabel('تعداد فیلتر ورودی دستگاه').evaluate(el=>el===document.activeElement));
 await click('افزایش فیلتر ورودی دستگاه');
 await check('office');
 await click('ارسال درخواست به انبار مرکزی');
 await page.getByText('درخواست در سفارش‌های باز انبار مرکزی ثبت شد.').waitFor();
 await click('پیگیری و تأیید دریافت');await button('تأیید دریافت').waitFor();assert.equal(await button('تأیید دریافت').count(),1);await page.getByText('منتظر تحویل‌گیری تدارکات').waitFor();await check('delivery');
 page.once('dialog',d=>d.accept());await click('تأیید دریافت');
 await page.getByText('دریافت ثبت و موجودی انبار خدمات به‌روز شد.').waitFor();
 await click('نمایندگی خدمات');await click(/آزمایشی/);
 await click('انتخاب فیلتر ورودی دستگاه');
 assert.ok(await page.getByLabel('تعداد فیلتر ورودی دستگاه').evaluate(el=>el===document.activeElement));
 await page.getByLabel('تعداد فیلتر ورودی دستگاه').fill('۲');
 await check('agency');await click('ثبت سفارش و صدور فاکتور');
 await page.getByText(/سفارش و فاکتور برای/).waitFor();
 const sent=await page.evaluate(()=>window.sent);
 assert.deepEqual(sent.map(s=>s.mode),['office_supply','office_receive','order']);
 assert.equal(sent[2].agentId,'a');assert.equal(sent[2].lines[0].quantity,'2');assert.equal(sent[2].lines[0].tariffId,'t');
 await click('بازگشت');await click(/نمایندگی‌های خدمات خانگی/);await click(/آزمایشی/);
 await button(/مانده بدهی/).waitFor();await check('dossier');
 await click('سفارش قطعه');await page.getByText('قطعات تعمیری نمایندگان',{exact:true}).first().waitFor({state:'attached'});
 assert.equal(await button('درخواست قطعه و صدور فاکتور').count(),0);
 await click('ثبت سفارش قطعه');await button('انتخاب فیلتر ورودی دستگاه').waitFor();
 assert.equal(await button('تغییر نمایندگی').count(),0);
 await click('بازگشت');await click('داغی قطعات');await check('returns');
 await click('سوابق فعال‌سازی این نمایندگی');await page.getByLabel(/کد ملی یا تلفن مشتری/).waitFor();
 for(const query of ['۰۰۱۲۳۴۵۶۷۸','۰۹۱۲۱۲۳۴۵۶۷']){
  const field=page.getByLabel(/کد ملی یا تلفن مشتری/);
  await field.fill(query);await field.press('Enter');
  await page.waitForFunction(q=>window.historyQuery===q,query);
  assert.equal(await page.evaluate(()=>window.historyAgency),'sales:linked-sales');
 }
 await check('history');
 assert.equal(await page.evaluate(()=>window.historyAgency),'sales:linked-sales');
 await click('ارتباط و پیگیری');await page.getByText('سوابق اخیر نمایندگی').click();await check('contact');
 await click('فهرست نمایندگی‌ها');await click('بازگشت به خانه');
 await page.getByLabel('جست‌وجوی نماینده').fill('مسئول نمونه');await click(/مسئول نمونه/);await button('اطلاعات هویتی').waitFor();
 await page.goto('https://local.test/warehouse#warehouse');
 await page.getByText('تحویل به تدارکات برای انبار خدمات خانگی').waitFor();
 await page.getByLabel('بچ و محل برداشت').selectOption('0');
 await page.getByLabel('کد روی لیبل بچ').fill('B1');
 await page.getByLabel(/بهای واحد/).fill('1000');
 await page.getByRole('checkbox').check();
 await check('dispatch');await click('ثبت تحویل قطعه');
 assert.equal(await page.evaluate(()=>window.sent[0].batchId),'b');
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS home, requests, receipt, agency, tracking, warehouse '+width);
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
