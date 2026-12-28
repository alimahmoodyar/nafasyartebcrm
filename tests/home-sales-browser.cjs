const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {roleProfiles} from './lib/role-profiles';
 import {LayoutAccountProvider,WorkspaceBackButton} from './components/trace/program-workspace';
 import {SalesPanel} from './components/trace/sales-panel';
 import {SalesReturnPanel} from './components/trace/sales-return-panel';
 import {StaffMissionsPanel} from './components/trace/staff-missions-panel';
 const user={userId:'local:home-sales',name:'کارشناس نمونه',isAdmin:false,permissions:{read:[],write:[],salesRoles:['staff'],flowRoles:['sales'],roleAssignment:{roles:['home_sales']}}};
 const profile=roleProfiles.find(p=>p.id==='home-sales');
 const partners=[{name:'نمایندگی نمونه',id:'a',kind:'representative',active:true,city:'تهران',mobile:'09120000000'},{name:'عامل نمونه',id:'b',kind:'reseller',active:true,city:'کرج'},
  {name:'شعبه نمونه',id:'c',kind:'branch',active:true,city:'قم'},
  {name:'خریدار نمونه',id:'d',kind:'end_customer',active:true,city:'مشهد'},
  {name:'معرف نمونه',id:'e',kind:'referrer',active:true,city:'اصفهان'}];
 const agents=partners.map(data=>({id:data.id,revision:7,data:{...data,contact:'مسئول نمونه',mobile:'09000000000',creditLimit:'0',termDays:0},canOperate:true,type:'sales_agent'}));
 Object.assign(agents[0].data,{contact:'علی کریمی',tradeName:'تجهیز سپهر'});
 agents[0].orderNames=['سلامت پایدار','تجهیز سپهر','مریم کاویانی'];
 const account={balance:'0',debt:'0',credit:'0',overdue:'0',invoices:[],payments:[],returns:[],aging:[],credits:[],allocations:[]};
 const roles={manager:false,staff:true,homeSales:true,createConsumer:true,leads:true};
 const base={today:'2026-12-15',meName:'کارشناس نمونه',roles,agents,products:[],accounts:agents.map(a=>({...account,agentId:a.id})),
 pipeline:[],tasks:[],orders:[],deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[],records:[],cutovers:[],payments:[],returns:[],
 portfolio:agents.map(a=>({agentId:a.id,account,commission:{earned:'200000',paid:'100000',reserved:'0',available:'100000',invoices:[]}}))};
 window.buyerNames=Object.fromEntries(partners.map(p=>[p.id,p.name]));window.calls=[];window.saved=[];
 const mission={id:'travel',revision:4,returnReview:false,points:[],files:[],reports:[],reportPage:1,data:{
 kind:'sales',state:'completed',memberIds:['me'],startDay:'2026-11-18',plannedTime:'08:30',origin:'دفتر',returnPoint:'دفتر',destination:'قم، بیمارستان نمونه',goal:'نیازسنجی مشتری',expectedResult:'تعداد و مدل دستگاه',objectives:[{id:'one',title:'بررسی نیاز بیمارستان'}],
 source:{type:'sales_lead',id:'lead',revision:2,customer:'بیمارستان نمونه',city:'قم',purpose:'نیازسنجی'},startedAt:'2026-11-18T05:00:00Z',finishedAt:'2026-11-18T15:00:00Z',finishedByName:'کارشناس نمونه',finish:{returnLocation:'planned',fileIds:[]},reportCount:1}};
 mission.latestReport={id:'last',data:{authorName:'کارشناس نمونه',registeredAt:'2026-11-18T12:00:00Z',outcomes:[{objectiveId:'one',state:'done',result:'نیاز به دو دستگاه',reason:''}],nextAction:'ارسال پیشنهاد'}};
 mission.reports.push(mission.latestReport);
 window.fetch=async (input,options={})=>{
 const u=new URL(String(input),location.origin),p=u.pathname;
 window.calls.push(p+u.search);
 if(options.method==='POST'&&p==='/api/sales/office'){window.saved.push(JSON.parse(options.body));return Response.json({saved:true})}
 if(options.method==='POST')throw Error('Unexpected submission '+p);
 if(u.searchParams.has('partnerLookup'))return window.failLookup?Response.json({}, {status:503}):Response.json({partners});
 if(p==='/api/sales/office')return Response.json({seller:true,enabled:true,source:'انبار مرکزی',office:'انبار دفتر',officeId:'office',offices:[],items:[{id:'p',name:'دستگاه نمونه',physical:1,held:0,transit:0,free:1,revision:1}],orders:[],requests:[]});
 if(p==='/api/representative-identity')return Response.json({items:[],agents:[],rows:[],total:0});
 if(u.searchParams.has('enrollment'))return Response.json({state:'linked',canEditDetails:true,revision:7,fields:{}});
 if(p==='/api/sales/calls')return Response.json({name:user.name,open:[],products:[],today:base.today,agents:[],referrals:[],leads:[],calls:[],opportunities:[],contacts:[],tasks:[]});
 if(p==='/api/sales/expo-followup')return Response.json({today:base.today,rows:[],manager:false,areas:{},areaRevision:0,people:[],paths:[],memos:[]});
 if(p==='/api/sales'||p==='/api/sales/network')return Response.json(base);
 if(p==='/api/staff-missions')return Response.json({accountId:user.userId,members:[{id:'me',name:'کارشناس نمونه'}],records:[mission]});
 return Response.json({...base,manage:false,buyers:[],kinds:{representative:"نماینده"},contracts:[],accounts:[],items:[],roles:p==='/api/personnel'?[]:{...roles,sales:true},intakes:[],manager:false,agents:[],open:[],referrals:[],policy:{data:{enabled:true},dropPercent:10,behindPoints:10},credits:[],bounced:[],health:{managers:1,lastScan:'2026-12-10',lastBackground:'2026-12-10'},reportRead:false,terminals:[],statements:[],rows:[],rewards:[],balances:[],summaries:[],positions:[],me:'me',stages:{},losses:{},sources:{},dashboard:{total:0,converted:0,open:0,conversionRate:0,overdue:0,stalled:0,unknownEstimates:0,estimatedOpenRial:'0',byStage:[],byProduct:[],byOwner:[],bySource:[],bySegment:[],lossReasons:[],inactiveOwners:[]},leads:[],calls:[],canManage:false,plans:[],missions:[],reports:[],alerts:[],rules:[],summary:{},cases:[],users:[],surveys:[],requests:[],opportunities:[],permissions:{},data:[]});
 };
 const rows=[{id:'r',kind:'position',title:'پیگیری پرونده',context:'نمایندگی نمونه',source:{section:'sales',target:'sales-view:profiles:a'}},{id:'s',title:'درخواست داخلی',kind:'workflow',source:{data:{}}}];
 function App(){
 const [state,setState]=useState({});window.setState=setState;
 const [[section,target],go]=useState(['','']);const navigate=(s,t='')=>go([s,t]);window.home=()=>go(['','']);
 return <LayoutAccountProvider accountId={user.userId} onBack={window.home}>
 <WorkspaceBackButton visible={!!section}/>
 <div data-route={target||section}>
 {!section?<RoleTestingPanel user={user} assigned={{profile,count:2,tasks:rows,exit:()=>navigate('home'),...state}} onProfile={()=>{}} onNavigate={navigate}/>:
 section==='sales'?<SalesPanel targetId={target} demo={false} onNavigate={navigate}/>:
 section==='sales-returns'?<SalesReturnPanel targetId={target} demo={false}/>:
 section==='personnel'?<StaffMissionsPanel targetId={target} onNavigate={navigate}/>:null}
 </div></LayoutAccountProvider>
 }
 createRoot(document.querySelector('main')).render(<App/>);
`;
 const id=root+'/home-sales-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('roleReviewFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'roleReviewFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=(process.env.OFFER_CSS||'dist/client/_next/static/css')+'/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',()=>page.close().catch(()=>{}));
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,250))});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();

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
   if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,screen+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  }
  await page.goto('https://local.test/');
  const tiles=page.locator('.hs-home-tools button');
  const route=()=>page.locator('[data-route]').getAttribute('data-route');
  const home=async()=>{await page.evaluate(()=>window.home());await tiles.first().waitFor();await button('اطلاعات هویتی').waitFor()};
  const inspect=async name=>{
   await page.waitForTimeout(200);
   await check(name);
  };
  const hit=async (label,file)=>{await button(label).first().click();await inspect(file)};
  await home();await check('dashboard');
  assert.equal(await tiles.count(),15);
  const searchBox=page.getByLabel('جست‌وجوی خریدار',{exact:true});
  await searchBox.fill('۰۹۱۲۰۰۰۰۰۰۰');await page.getByText('۱ نتیجه').waitFor();await check('phone');
  await searchBox.fill('بدون نتیجه');assert.equal(await button('اطلاعات هویتی').count(),0);
  await hit('پاک کردن جست‌وجو','search-reset');await page.getByLabel('نوع خریدار').selectOption('branch');
  await page.getByText('۱ نتیجه').waitFor();await check('filtered');await searchBox.press('Escape');
  await button('باز کردن کار: پیگیری پرونده').click();await page.locator('.hs-actions').waitFor();
  assert.equal(await route(),'sales-view:profiles:a');
  await button('پیشنهاد قیمت').first().click();await page.locator('.po-choice').waitFor();
  assert.equal(await route(),'sales-view:offers:a');await inspect('offer-from-profile');await home();
  await button('باز کردن کار: درخواست داخلی').click();assert.equal(await route(),'s');await home();
  await button('مشاهده همهٔ کارها').click();assert.equal(await route(),'tasks');
  await page.evaluate(()=>{window.failLookup=true;window.home()});await button('تلاش دوباره').waitFor();await check('retry');
  await page.evaluate(()=>window.failLookup=false);await button('تلاش دوباره').click();await button('اطلاعات هویتی').waitFor();
  await page.evaluate(()=>window.setState({tasks:[],count:0,loading:true}));await page.getByText('در حال دریافت کارتابل…').waitFor();
  await page.evaluate(()=>window.setState({tasks:[],count:0,error:'خطای آزمایشی کارتابل'}));await page.getByRole('alert').waitFor();await check('error');
  await page.evaluate(()=>window.setState({tasks:[],count:0}));await page.getByText('کاری در انتظار اقدام نیست.').waitFor();await check('empty');
  await page.evaluate(()=>window.setState({}));await button('بازگشت به خانهٔ من').click();assert.equal(await route(),'home');await home();
  const routes=new Set();
  for(let i=0;i<15;i++){
   await tiles.nth(i).click();
   const key=await route();assert(key&&!routes.has(key));routes.add(key);
   await inspect(key.replace('sales-view:','').replaceAll(':','-'));
   if(key==='sales-view:custody')await page.getByLabel('نماینده یا عامل فروش',{exact:false}).first().waitFor();
   if(key==='sales-view:consumer_order'){
    await page.getByLabel('موبایل مشتری').fill('09000000000');
    await page.getByText('مشتری قبلاً ثبت شده است').waitFor();
    await page.locator('label').filter({hasText:/^تعداد دستگاه/}).locator('select').selectOption('3');
    await hit('درخواست تأمین 2 دستگاه کسری','shortage');
    await hit('ارسال درخواست به انبار مرکزی','requested');
    await page.getByText('ثبت شد.',{exact:true}).waitFor();
    const [post]=await page.evaluate(()=>window.saved);
    assert.deepEqual([post.mode,post.productId,post.officeId,post.quantity,post.confirmed],['request','p','office',2,true]);
    await hit('موجودی دفتر','stock');
   }
   if(key==='sales-view:new_order'){
    const dialog=page.getByRole('dialog'),buyer=dialog.getByRole('combobox',{name:'خریدار',exact:true});
    assert.equal(await buyer.inputValue(),'');
    await buyer.click();
    const options=dialog.getByRole('option');
    assert.equal(await dialog.getByRole('listbox').getByRole('option').count(),4);
    assert(!((await dialog.getByRole('listbox').innerText()).includes('معرف نمونه')));
    for(const text of ['نمايندگي','كريمي','سپهر','پایدار','کاویانی','سپهر علی']){
     await buyer.fill(text);
     const results=dialog.getByRole('listbox').getByRole('option');
     assert.equal(await results.count(),1,text);
     assert.match(await results.first().innerText(),/نمایندگی نمونه/);
    }
    await inspect('order-buyer-results');
    await buyer.press('Enter');
    assert.equal(await buyer.inputValue(),'نمایندگی نمونه');
    await buyer.fill('بدون نتیجه');
    assert.equal(await buyer.evaluate(el=>el.checkValidity()),false);
    assert.match(await dialog.innerText(),/خریداری با این نام پیدا نشد/);
    await buyer.fill('عامل');
    await options.filter({hasText:'عامل نمونه'}).first().click();
    assert.match(await dialog.innerText(),/ثبت از طرف عامل نمونه/);
    await buyer.fill('سپهر');
    await dialog.getByRole('listbox').getByRole('option').click();
    assert.equal(await buyer.evaluate(el=>el.checkValidity()),true);
    await hit('افزودن کالا','order-two');
    await hit('حذف ردیف','order-one');await hit('انصراف','order-dismiss');
   }
   if(key==='sales-view:orders'){await hit('سوابق سفارش‌ها','history');await hit('سفارش‌های باز','open')}
   if(key==='sales-view:calls'){await hit('نماینده یا عامل فروش','call-agent');await hit('تماس بازاریابی','call-marketing');await hit('تماس ورودی','call-inbound')}
   if(key==='sales-view:expo'){await page.getByLabel('جست‌وجوی سرنخ').fill('آزمون');await inspect('expo-staff')}
   if(key==='sales-view:leads'){await page.locator('summary').filter({hasText:'گزارش تفکیکی تیم'}).first().click();await inspect('lead-report');await hit('سرنخ جدید','new-lead')}
   if(key==='missions:'){await page.locator('.mission-list-item').first().click();await inspect('mission-detail')}
   if(key==='sales-view:targets'){await hit('پیشرفت اهداف مصوب','goals');await home();await tiles.nth(i).click();await hit('پلکان تخفیف','discount');assert.equal(await button('تعریف تخفیف پلکانی').count(),0)}
   if(key==='sales-view:profiles')await hit('ثبت خریدار جدید','create-buyer');
   if(key==='sales-view:resources'){await page.locator('select').first().selectOption({index:1});await inspect('resources-filter')}
   if(key==='sales-returns')await hit('تازه‌سازی','return-reload');
   if(key==='sales-view:home')await hit('تحویل عقب‌افتاده: ۰','delivery-late');
   await home();
  }
  for(const [id,kind,size] of [['a','representative',10],['b','reseller',10],['c','branch',10],['d','consumer',9],['e','referrer',4]]){
   const search=page.getByLabel('جست‌وجوی خریدار',{exact:true});
   await search.fill(['نمایندگی نمونه','عامل نمونه','شعبه نمونه','خریدار نمونه','معرف نمونه'][id.charCodeAt(0)-97]);
   if(id==='a')await search.press('Enter');else await page.locator('.hs-box .tools button').filter({hasText:await search.inputValue()}).first().click();
   await page.locator('.hs-actions').waitFor();assert.equal(await route(),'sales-view:profiles:'+id);
   const actions=page.locator('.hs-actions button');await actions.first().waitFor();assert.equal(await actions.count(),size);
   await inspect(kind);await hit('مشخصات کامل و سوابق همکاری',kind+'-details');await button('بستن جزئیات').click();
   for(let j=0;j<size;j++){
    await actions.nth(j).click();await inspect(kind+'-'+j);
    if(kind!=='referrer'&&j===0){
     await page.getByRole('dialog').getByText(/ثبت از طرف/).waitFor();
     assert((await page.getByRole('dialog').innerText()).includes(await page.evaluate(id=>window.buyerNames[id],id)));
    }
    if(kind!=='referrer'&&j===2)assert.equal(await button('اعلام پرداخت یا چک').count(),0);
    if(kind!=='referrer'&&j===3)await hit('اعلام پرداخت یا چک',kind+'-payment');
    if(kind!=='referrer'&&j===7)await hit('درخواست مرجوعی',kind+'-return');
    if(await page.getByRole('dialog').count()){await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'})}
   }
   await home();
  }
  assert.deepEqual(errors,[]);console.log('PASS',width,'home sales');await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
