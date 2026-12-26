const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {CentralWarehouseMenu} from './components/trace/central-warehouse-menu';
 import {CentralKeeperDesk,CentralWarehousePreview} from './components/trace/central-keeper-desk';
 import {employeeWorkspaces} from './lib/employee-workspaces';
 import {centralWarehouseMenus} from './lib/central-warehouse-menu';
 import {OfficePickup} from './components/trace/office-pickup';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {roleProfiles} from './lib/role-profiles';
 import {resolveRoleAssignment} from './lib/permissions';
 import {AfterSalesHub} from './components/trace/after-sales-hub';
 import {RoutineProductionPanel} from './components/trace/routine-production-panel';
 const {roleAssignment,...grants}=resolveRoleAssignment({roles:['inventory','service_inventory'],serviceDomains:['home'],warehouses:['raw','finished','quarantine','nonconforming'],warehouseResponsibilities:[{warehouseId:'central',role:'inventory'}]});
 const permissions={...grants,warehouseResponsibilities:[{warehouseId:'central',role:'inventory'}],manualPrograms:['flow','routine-production','after-sales','inventory','fulfillment','sourcing','build-projects']};
 const user={userId:'keeper',isAdmin:false,assignedProfileIds:['central-store'],permissions};
 const profile={...roleProfiles.find(p=>p.id==='central-store'),title:'مسئول انبار مرکزی'},central=location.hash==='#desk';
 if(central)user.assignedWorkspaces=employeeWorkspaces(user,['central-store'],[{id:'central',central:true,name:'مرجع پرند',profileId:'central-store'}]);
 const menus=central?user.assignedWorkspaces[0].menus:centralWarehouseMenus(user);
 window.previousMenus=menus;
 const target='office-supply:req:delivery',part={id:'m',name:'فیلتر ورودی',code:'01',unit:'عدد',accountingCode:'01234567',revision:1,location:'A-1-2-3',photos:1};
 const order={id:'office-repair:office-supply:req',source:'office-repair',sourceId:'office-supply:req',category:'home',reference:'12345678',created:'2026-12-15',destination:'تأمین انبار خدمات خانگی',state:'منتظر تحویل قطعه',lines:[{...part,quantity:2}]};
 const work=[{id:'one',title:'تأمین انبار خدمات خانگی',context:'فیلتر ورودی',section:'warehouse',target:'warehouse:'+JSON.stringify({view:'dispatch',source:'fulfillment',target:order.id})}];
 window.calls=[];window.sent=[];
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href),p=url.pathname,q=url.searchParams;
  window.calls.push(p);
  if(p==='/api/role-profiles')return Response.json({profile,work,activeProfile:profile.id,unverified:[]});
  if(opts.method==='POST'){
   const body=JSON.parse(opts.body);window.sent.push(body);
   return Response.json({saved:true,complete:true,batches:[{code:'B1',id:'b',location:'A-1-2-3'}]});
  }
  if(p==='/api/after-sales/parts')return Response.json({items:[{requestId:'office-supply:req',deliveryId:'delivery',code:'B1',name:part.name,unit:'عدد',quantity:2000,partCode:'01',sentAt:'2026-12-15T10:00:00Z',revision:2}]});
  if(p==='/api/warehouse/dispatch')return Response.json({rows:[order]});
  if(p==='/api/warehouse/service-repairs')return Response.json({supply:true,requestId:'req',revision:1,partCode:'01',lines:[{partCode:'01',name:part.name,quantity:2000,delivered:0,unit:'عدد',stock:[{id:'b',code:'B1',location:'central|A-1-2-3',quantity:3000}]}]});
  if(p==='/api/warehouse/helpers'){
   if(!q.has('warehouseId'))return Response.json({warehouses:[{id:'central',name:'انبار مرکزی',keeper:true}]});
   if(q.get('view')==='passport')return Response.json({...part,description:'',note:'',photos:[{id:'img'}],labels:[]});
   return Response.json({keeper:true,catalog:[part],pending:[],locations:['A-1-2-3'],opening:{enabled:true,items:[{id:'m',locations:['A-1-2-3']}]}});
  }
  if(p==='/api/flow')return Response.json({roles:['inventory'],warehouseIds:['raw'],warehouses:[{id:'central',data:{name:'مرکزی',active:true,warehouseType:'storage'},canIssue:true,canReceive:true}],entities:[
    {type:'material',id:'m',data:part},
    {type:'request',id:'line-req',revision:1,created:'2026-12-15',data:{materialId:'m',quantity:2000,warehouseId:'central',state:'pending'}},
    {type:'receipt',id:'b',data:{materialId:'m',warehouseId:'central',state:'stored'}}
   ],rows:[{id:'b',kind:'batch',data:{code:'01-14050914-0002',partCode:'01'}}],balances:[],boms:[],lowStock:[],slots:[{batch_id:'b',location:'central|A-1-2-3',quantity:3000}]});
  const store={id:'central',name:'انبار مرکزی',data:{name:'انبار مرکزی',active:true,warehouseType:'storage'},keeper:true};
  if(p==='/api/warehouse/floor')return Response.json({warehouses:[store],stock:[]});
  if(central&&['/api/warehouse/stock','/api/warehouse/history'].includes(p)){
   if(q.get('workspace')!=='warehouse-role:central')throw Error('Missing keeper scope');
   if(p.endsWith('history')){
    const batch={id:'batch:01',name:part.name,code:'01-001',itemCode:'01',originLabel:'موجودی آغازین انبار مرکزی',quantity:2000,unit:'عدد'};
    if(q.has('itemId'))batch.movements=[{id:'doc-01',at:'2026-01-01T10:00:00Z',from:'خارج از موجودی',to:'مواد اولیه',warehouses:store.name,label:'موجودی آغازین',quantity:7000,actorName:'مسئول نمونه'}];
    return Response.json({items:[batch]});
   }
   if(q.has('opening'))return Response.json({items:[],recent:[]});
   const units=window.scanDevice?[{item_id:'unit-1',warehouseId:'central',warehouse:'finished',warehouseName:store.name,name:'دستگاه نمونه',kind:'product',unit:'دستگاه',itemCode:'SA10',row:{id:'unit-1',kind:'device',data:{code:'NF-LOCAL'}},quantity:1000,quality:{usable:1000,pending:0,rejected:0},passport:{title:'شناسنامه محصول',details:[{label:'مدل',value:'SA10'}]}}]:[];
   return Response.json({warehouses:[store],assignedWarehouses:[store],entries:units,openingWarehouses:window.closedPeriod?[]:[{...store,centralOpening:true,finishedOpening:true,revision:1}]});
  }
  if(p==='/api/warehouse/stock')return Response.json({warehouses:[store],assignedWarehouses:[store],entries:[],unassignedLineStock:[]});
  if(p==='/api/warehouse/history')return Response.json({items:[],warehouses:[store]});
  if(p==='/api/warehouse/movements')return Response.json({warehouses:[store],stock:[],transfers:[],historicalWarehouses:[]});
  if(p==='/api/sales/office')return Response.json({enabled:true,officeId:'central',store:true,configured:true,office:store.name,items:[],orders:[],dispatches:[{id:'p',code:'P-1',codes:['SER-1'],product:'دستگاه نمونه',name:'مشتری آزمایشی',address:'تهران',channel:'phone'}],postalSales:[],requests:[{id:'st',data:{name:'دستگاه نمونه',state:'requested',quantity:1}}],offices:[store],accounts:[]});
  if(p==='/api/production')return Response.json({boms:[],effectiveBoms:[],initialized:[],orders:[],balances:[],materials:[part],openingHistory:[],warehouses:[store]});
  if(p==='/api/fulfillment')return Response.json({roles:{inventory:true},rows:[],builds:[],handoffs:[],sales:[],orders:[],warehouses:[store],shortages:[],dispatches:[]});
  if(p==='/api/after-sales')return Response.json({domain:'home',roles:{inventory:true},cases:[],claims:[],orders:[],shipments:[],agents:[],account:[],coverage:[],tariffs:[],lots:[],members:[],products:[],materials:[],history:[],stock:[],payments:[]});
  if(p==='/api/sales')return Response.json({roles:{inventory:true},warehouseOnly:true,returns:[],agents:[],accounts:[]});
  if(p==='/api/purchase-returns')return Response.json({returns:[],history:[],invoices:[],roles:{inventory:true}});
  if(p==='/api/sourcing')return Response.json({materials:[part],warehouses:[store],plans:[],roles:{inventory:true}});
  if(p==='/api/routine-production')return Response.json({roles:{inventory:true},jobs:[],lots:[],routes:[],materials:[],salesDemand:[],policies:[],products:[],help:[],members:[],warehouses:[store],inbox:[]});
  if(p==='/api/worker-inventory'&&q.get('view')==='central')return Response.json({stock:[{item_id:'b',warehouse:'scrap:sc',batch:{code:'B1',part:'فیلتر ورودی',partCode:'01'}}],scrapTransfers:[],scrapSaleRequests:[],centralWarehouses:[store],lineReturns:[{id:'lr',revision:1,data:{warehouseId:'central',warehouseName:'انبار مرکزی',state:'pending',quantity:2000}}],scrapWarehouses:[{id:'sc',name:'انبار داغی'}]});
  if(p==='/api/inventory-counts')return Response.json({roles:{inventory:true},warehouses:[store],stock:[],cases:[],policies:[]});
  if(p==='/api/project-work')return Response.json({projects:[],members:[],dailyWorks:[],me:'keeper'});
  if(p==='/api/after-sales/part-repairs')return Response.json({units:[],agents:[],materials:[],technicians:[],lots:[],rows:[],page:1,hasMore:false});
  throw Error('Unhandled fixture '+p);
 };
 function Fixture(){
  const [active,set]=useState(''),[[section,id],go]=useState(['','']);
  const navigate=(s,t)=>go([s,t]);
  window.goToDevice=()=>navigate('warehouse','warehouse:'+JSON.stringify({view:'sales',source:'fulfillment',target:'device-passport:unit-1'}));
  window.home=()=>{set('');go(['','']);window.calls=[]};
  if(location.hash==='#pickup')return <OfficePickup target={target} onBack={()=>{}}/>;
  if(location.hash==='#preview'){
   const params=new URLSearchParams(location.search),other=params.has('other');
   const review={...user,userId:'admin',assignedProfileIds:[],profileReview:{id:profile.id,title:profile.title,
    warehouseId:other?'other':'central',warehouseIds:[other?'other':'central'],centralDesk:other?undefined:true}};
   const links=centralWarehouseMenus(review).map(m=>({...m,links:m.links.filter(l=>!params.has('limited')||l.entryKey!=='materials')}));
   const select=(section,target)=>{window.picked={section,target}};
   window.reviewLinks=links.flatMap(m=>m.links);
   return <RoleTestingPanel user={review} targetId={profile.id} onProfile={()=>{}} onNavigate={select}
     centralWarehouseTools={<CentralWarehousePreview user={review} menus={links} activeId={active} onSelect={set} onNavigate={select}/>}/>;
  }
  if(!section&&location.hash==='#desk')return <CentralKeeperDesk user={user} menus={menus} warehouse={{id:'central',name:'انبار مرکزی'}} activeId={active} onSelect={set} onNavigate={navigate}/>;
  if(!section)return <RoleTestingPanel user={{...user,profileReview:{id:profile.id,warehouseId:'central',title:profile.title}}} targetId={profile.id}
    onProfile={()=>{}} onNavigate={navigate} centralWarehouseTools={<CentralWarehouseMenu menus={menus} activeId={active} onSelect={set} assigned onNavigate={navigate}/>}/>;
  if(section==="after-sales")return <AfterSalesHub target={id} user={user} demo={false} onNavigate={navigate}/>;
  if(section==="routine-production")return <RoutineProductionPanel targetId={id}/>;
  return <WarehouseHub workspace={central?user.assignedWorkspaces[0].id:'warehouse:central'} user={user} scanInHeader records={[]} demo={false} targetId={id} onSaved={()=>{}} onOpen={()=>{}} onNavigate={navigate}/>;
 }
 createRoot(document.querySelector('main')).render(<Fixture/>);`;
 const id=root+'/central-store-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('centralStoreFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'centralStoreFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.DOSSIER_CSS||'dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body warehouse-compact-pilot" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',()=>page.close().catch(()=>{}));
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,250))});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/api/warehouse/helpers'&&url.searchParams.has('thumb'))return route.fulfill({path:path.join(root,'tests/fixtures/material-reference.jpg')});
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   return p==='/'?route.fulfill({contentType:'text/html',body:html}):route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:true});

  async function check(screen){console.log(width,screen);
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),screen+' overflow '+width);
   if(await page.getByRole('dialog').count()){
    const overlap=await page.getByRole('dialog').evaluate(el=>{
     const title=el.querySelector('[data-slot="dialog-title"]'),close=el.querySelector('[data-slot="dialog-close"]');
     if(!title||!close)return false;
     const range=document.createRange();range.selectNodeContents(title);
     const rect=close.getBoundingClientRect();
     return Array.from(range.getClientRects()).some(r=>r.left<rect.right&&r.right>rect.left&&r.top<rect.bottom&&r.bottom>rect.top);
    });
    assert.ok(!overlap,screen+' close button overlaps title');
   }
   if(process.env.CENTRAL_SCREEN_DIR)await page.screenshot({path:path.join(process.env.CENTRAL_SCREEN_DIR,screen+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  }
  await page.goto('https://local.test/');
  const group=k=>page.locator('[data-warehouse-group="'+k+'"]');
  const entry=k=>page.locator('[data-warehouse-entry="'+k+'"]');
  await entry('requests').waitFor();
  assert.equal(await page.locator('[data-warehouse-group]').count(),7);
  assert.equal(await page.locator('[data-line-tool]').count(),0);
  assert.equal(await page.locator('h1').innerText(),'مسئول انبار مرکزی');
  await check('home');
  const screens={dispatch:['orders-list','agencies'],locations:['passport','floor'],operations:['receipts','finished-receive','shelving','move','opening'],stock:['stock','batches','finished'],supply:['direct','needs','history'],returns:['line-return','sales-return','service-return','scrap'],counts:['open-count','history-count']};
  const goHome=async()=>{await page.evaluate(()=>window.home());await entry('requests').waitFor()};
  const endpoints=['warehouse/dispatch','after-sales','warehouse/helpers','warehouse/floor','flow','fulfillment','flow','production','production','warehouse/stock','warehouse/history','warehouse/stock','sourcing','sourcing','sourcing','worker-inventory','sales','after-sales/part-repairs','worker-inventory','inventory-counts','inventory-counts'];
  for(const [key,names] of Object.entries(screens)){
   await group(key).click();
   await button('بازگشت به ابزارها').waitFor();
   const tiles=page.locator('[data-warehouse-entry]');
   assert.equal(await tiles.count(),names.length,key);
   if(key==='dispatch')await page.getByLabel('کد رهگیری پست').waitFor();
   await check('menu-'+key);
   if(key==='dispatch'){
    const postal=page.locator('fieldset.office-sales').filter({hasText:'ارسال پستی فروش مستقیم'}).first();
    await postal.getByLabel('کد رهگیری پست').fill('12345');
    await postal.getByLabel('سریال دستگاه').fill('SER-1');
    await postal.getByText('ثبت سریال',{exact:true}).click();
    await postal.getByRole('button',{name:/ثبت خروج و ارسال پستی/}).click();
    await page.waitForFunction(()=>window.sent.some(r=>r.mode==='post'&&r.codes[0]==='SER-1'));
    const store=page.locator('fieldset.office-sales').filter({hasText:'در انتظار انبار مبدأ'}).first();
    await store.getByLabel('سریال دستگاه').fill('SER-2');await store.getByText('ثبت سریال',{exact:true}).click();
    await store.getByRole('button',{name:/خروج به مقصد دفتر/}).click();
    await page.waitForFunction(()=>window.sent.some(r=>r.mode==='ship'&&r.codes[0]==='SER-2'));
   }
   await button('بازگشت به ابزارها').click();
   await group(key).waitFor();
   for(const [i,name] of names.entries()){
    await group(key).click();await tiles.nth(i).click();
    await page.waitForFunction(p=>window.calls.includes(p),'/api/'+endpoints.shift());
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    assert.ok((await page.locator('body').innerText()).trim().length>20,name+' blank');
    if(name==='shelving')assert.ok(await page.locator('option:checked').allTextContents().then(labels=>labels.some(l=>l.includes('آماده جانمایی'))));
    if(name==='scrap')await page.getByRole('dialog').waitFor();
    if(name==='direct')await page.getByText('بررسی درخواست',{exact:true}).waitFor();
    await check(name);
    if(name==='line-return'){
     assert.equal(await button('ارسال مواد از خط به مرکزی').count(),0);
     await button('اسکن و تأیید دریافت مرکزی').click();
     await page.getByLabel('اسکن بارکد بچ').fill('B1');await check('return-scan');
     await page.keyboard.press('Escape');
    }
    if(name==='needs')await page.getByText('نیاز بازی برای بررسی نیست.').waitFor();
    if(name==='history')await page.getByText('سابقهٔ تأمینی ثبت نشده است.').waitFor();
    await goHome();
   }
  }
  await group('dispatch').click();await entry('dispatch').click();
  await page.getByText('تأمین انبار خدمات خانگی',{exact:true}).first().waitFor();
  await check('orders');
  if(width===390)assert.ok(await button('بررسی و انجام').evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth),'order action clipped');
  await page.goto('https://local.test/?task');
  await page.getByRole('button',{name:/باز کردن کار/}).first().click();
  await page.getByLabel('بچ و محل برداشت').selectOption('0');
  await page.getByLabel('کد روی لیبل بچ').fill('B1');
  await page.getByLabel(/بهای واحد/).fill('1000');
  await page.getByRole('checkbox').check();
  await check('dispatch');
  await button('ثبت تحویل قطعه').click();
  const issue=await page.evaluate(()=>window.sent[0]);
  assert.equal(issue.batchId,'b');assert.equal(issue.scannedCode,'B1');assert.equal(issue.quantity,'2');
  await page.goto('https://local.test/?role=logistics#pickup');
  await button('ثبت تحویل‌گیری').waitFor();assert.ok(await button('ثبت تحویل‌گیری').isDisabled());
  await page.getByRole('checkbox').check();await check('pickup');await button('ثبت تحویل‌گیری').click();
  await page.getByText(/تحویل‌گیری ثبت شد/).waitFor();
  const pickup=await page.evaluate(()=>window.sent[0]);assert.equal(pickup.mode,'office_collect');assert.equal(pickup.deliveryId,'delivery');
  await page.goto('https://local.test/?dossier');
  await group('locations').click();await entry('materials').click();
  await button('باز کردن شناسنامه').click();
  await button('ویرایش، عکس و جانمایی').waitFor();
  await check('dossier');
  await page.locator('input[name=lot0]').fill('Lot1');page.once('dialog',d=>d.accept());
  await button('ساخت بچ و آماده‌سازی لیبل').click();
  await page.locator('a[href="/api/batch-labels?id=b"]').waitFor();await check('label');
  const issued=await page.evaluate(()=>window.sent[0]);assert.equal(issued.mode,'opening_labels');
  assert.deepEqual(issued.locations,[{location:'A-1-2-3',manufacturerLot:'Lot1'}]);
  await page.goto('https://local.test/?edit');await group('locations').click();await entry('materials').click();await button('باز کردن شناسنامه').click();await button('ویرایش، عکس و جانمایی').click();await button('ذخیره در شناسنامه').waitFor();await check('placement');
  await page.getByLabel('نوع محل نگهداری').selectOption('floor');await page.getByRole('button',{name:/خانهٔ F-01-03/}).first().click();await check('floor-choice');
  page.once('dialog',d=>d.accept());await button('ذخیره در شناسنامه').click();await page.waitForFunction(()=>window.sent.some(r=>r.location==='F-01-03'));
  await page.goto('https://local.test/?line');
  await entry('requests').click();await page.waitForFunction(()=>window.calls.includes('/api/flow'));
  await button('برداشت و اسکن بچ‌های پیشنهادی').click();
  const scan=page.getByLabel(/اسکن لیبل بچ برداشت/);
  await scan.fill('01-14050914-0001');await page.getByText('لیبل با بچ انتخاب‌شده مطابقت ندارد.').waitFor();
  await scan.fill('01-14050914-0002');await page.getByText('لیبل با بچ انتخاب‌شده مطابقت دارد.').waitFor();
  await page.getByLabel(/مقدار واقعی برداشت/).fill('2');
  for(const field of [scan,page.getByLabel(/مقدار واقعی برداشت/)])assert.ok((await field.boundingBox()).width>190,'scan or quantity too narrow');
  await check('line');await button('تأیید و ثبت').click();
  await page.waitForFunction(()=>window.sent.some(r=>r.mode==='issue'));
  const line=await page.evaluate(()=>window.sent.find(r=>r.mode==='issue'));
  assert.equal(line.requestId,'line-req');assert.equal(line.allocations[0].scannedCode,'01-14050914-0002');assert.equal(Number(line.allocations[0].quantity),2);
  await page.goto('https://local.test/?new#desk');
  const original=await page.evaluate(()=>window.previousMenus.flatMap(g=>g.links));
  const stockMenu=page.locator('.ck-group').filter({hasText:'موجودی و گردش کالا'});
  await page.locator('.ck-bar').getByRole('button',{name:'همهٔ ابزارها'}).click();
  assert.deepEqual(await stockMenu.locator('button').allTextContents(),['موجودی انبار','گردش کالا','ثبت موجودی آغازین']);
  assert.equal(await stockMenu.locator('button svg:first-child').count(),3);
  assert.equal(await page.locator('.ck-directory').getByRole('button',{name:/موجودی آغازین/}).count(),1);
  await check('three-tools');
  await page.evaluate(()=>{window.scanDevice=true;window.goToDevice()});
  await page.getByRole('dialog').getByText('NF-LOCAL',{exact:true}).waitFor();
  await check('scan-product');
  await page.evaluate(()=>{window.scanDevice=false;window.home()});
  for(const link of original){
   await page.evaluate(()=>window.home());
   await page.locator('.ck-body').getByRole('button',{name:'همهٔ ابزارها',exact:true}).click();
   const name=link.entryKey==='requests'?'تحویل مواد به خط':link.title;
   await page.locator('.ck-directory').getByRole('button',{name,exact:true}).click();
   await page.locator('.ck-desk').waitFor({state:'hidden'});
   await page.waitForFunction(()=>window.calls.some(p=>p!=='/api/warehouse/helpers')||window.calls.filter(p=>p==='/api/warehouse/helpers').length>1);
   if(link.entryKey==='material-stock'){
    await page.getByLabel('نوع موجودی').selectOption('product');
    await page.getByLabel('نوع موجودی').selectOption('material');
    await page.getByLabel('نوع موجودی').selectOption('');
    assert.equal(await page.getByText('موجودی آغازین انبار مرکزی').count(),0);
   }
   if(link.entryKey==='central-opening'){
    await page.getByText('شمارش آغازین انبار مرکزی').waitFor();
    for(const tab of ['کالا','نیمه‌آماده','داغی','محصول نهایی'])await button(tab).click();
    await button('مدل محصول').waitFor();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.central-count-page [aria-pressed=true]')).backgroundColor==='rgb(238, 241, 250)');
    await check('central-product');
    const old=page.getByText('ورود به قرنطینه و اصلاح سوابق قبلی');
    await old.click();await page.getByLabel('ثبت و اصلاح موجودی آغازین',{exact:true}).waitFor();await old.click();
   }
   if(link.entryKey==='batches'){
    await page.getByRole('searchbox').fill('01');
    await button('گردش').click();
    await page.getByText('ثبت‌کننده · مسئول نمونه').waitFor();
    assert.match(await page.locator('[data-col="مقدار"]').innerText(),/۷ عدد/);
    assert.match(await page.locator('[data-col="تاریخ"]').innerText(),/۱۴۰۴/);
    await check('opening-history');
   }
   await check('desk-'+name);
  }
  await page.evaluate(()=>window.home());
  await page.locator('.ck-body').getByRole('button',{name:'همهٔ ابزارها',exact:true}).click();
  await button('فروش پستی و تحویل فروشگاه').click();
  await page.getByLabel('کد رهگیری پست').waitFor();
  await check('desk-office');
  await page.evaluate(()=>{window.closedPeriod=true;window.home()});
  await page.locator('.ck-bar').getByRole('button',{name:'همهٔ ابزارها'}).click();
  await button('ثبت موجودی آغازین').click();
  await page.getByText(/دورهٔ باز با مجوز/).waitFor();
  assert.equal(await button('کالا').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.sent),[]);
  console.log('PASS central stock, opening, legacy, signer and closed period',original.length,width);
  await page.goto('https://local.test/?admin#preview');
  const desk=page.locator('.ck-desk'),board=desk.locator('.ck-board');
  await board.getByText(/در پیش‌نمایش/).waitFor();
  assert.equal(await page.locator('.cw-main').count(),0);
  assert.equal(await desk.locator('.ck-row').count(),0);
  assert.deepEqual(await board.locator('.ck-stages strong').allTextContents(),['—','—','—','—']);
  await check('preview-home');
  for(const [i,name] of ['در انتظار تأیید','آمادهٔ ساخت بچ','بچ صادرشده','نیاز به تکمیل'].entries()){
   const stage=board.locator('.ck-stages button').nth(i);
   await stage.click();
   assert.equal(await stage.getAttribute('aria-pressed'),'true');
   assert.equal(await board.locator('[aria-live]').innerText(),name);
  }
  await board.getByRole('button',{name:'جانمایی‌شده‌ها'}).click();
  assert.equal(await board.locator('[aria-live]').innerText(),'جانمایی‌شده‌ها');
  await desk.getByLabel('جست‌وجوی ابزار').fill('چاپ مجدد');
  await desk.locator('.ck-matches button').first().click();
  assert.equal(await board.locator('[aria-live]').innerText(),'بچ صادرشده');
  await desk.locator('.ck-body').getByRole('button',{name:'همهٔ ابزارها',exact:true}).click();
  await check('preview-tools');
  const reviewLinks=await page.evaluate(()=>window.reviewLinks);
  assert.equal(reviewLinks.length,21);
  for(const link of reviewLinks){
   const name=link.entryKey==='requests'?'تحویل مواد به خط':link.title;
   await desk.locator('.ck-directory').getByRole('button',{name,exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>window.picked),{section:link.section,target:link.target});
  }
  assert.deepEqual(await page.evaluate(()=>window.calls),['/api/role-profiles']);
  assert.deepEqual(await page.evaluate(()=>window.sent),[]);
  for(const scope of ['other','limited']){
   await page.goto('https://local.test/?'+scope+'#preview');
   await page.locator('.cw-main').waitFor();
   assert.equal(await desk.count(),0);
   assert.ok(!await page.evaluate(()=>window.calls.includes('/api/warehouse/helpers')));
  }
  console.log('PASS central admin preview: queues, search, 21 approved targets, no keeper reads/writes, other/limited fallback',width);
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS central menu, dispatch, pickup, opening and line routing',width);
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
