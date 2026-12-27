const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {SalesManagerHome} from './components/trace/sales-manager-home';
 import {roleProfiles} from './lib/role-profiles';
 import {LayoutAccountProvider,WorkspaceBackButton} from './components/trace/program-workspace';
 import {salesEventEntry} from './lib/sales-manager-navigation';
 import {EventDirectory} from './components/trace/event-directory';
 import {SalesPanel} from './components/trace/sales-panel';
 import {SalesReturnPanel} from './components/trace/sales-return-panel';
 import {HospitalGasWorkspace} from './components/trace/hospital-gas-survey-panel';
 import {StaffMissionsPanel} from './components/trace/staff-missions-panel';
 import {BuildIntakePanel} from './components/trace/build-intake-panel';
 import './app/events/events.css';
 const user={userId:'local:sales-manager',name:'مدیر فروش',isAdmin:false,permissions:{read:[],write:[],eventStages:[],salesRoles:['manager']}};
 const profile=roleProfiles.find(p=>p.id==='sales-manager');
 const agents=[{id:'a',revision:7,data:{kind:'representative',name:'نماینده نمونه',active:true,city:'تهران',contact:'مسئول نمونه',mobile:'09000000000',creditLimit:'0',termDays:0},canOperate:true,type:'sales_agent'}];
 const account={balance:'0',debt:'0',credit:'0',overdue:'0',invoices:[],payments:[],returns:[],aging:[],credits:[],allocations:[]};
 const roles={manager:true,staff:true,reportRead:true,leads:true};
 const base={today:'2026-12-15',meName:'مدیر نمونه',roles,agents,products:[],accounts:[{...account,agentId:'a'}],
 pipeline:[],tasks:[],orders:[],deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[],records:[],cutovers:[],payments:[],returns:[],
 portfolio:[{agentId:'a',account,commission:{earned:'200000',paid:'100000',reserved:'0',available:'100000',invoices:[]}}]};
 window.calls=[];window.saved=[];
 const buyer={id:'a',kind:'representative',name:'نماینده نمونه',revision:7,ownerId:'',ownerName:''};
 const mission={id:'travel',revision:4,returnReview:true,points:[],files:[],reports:[],reportPage:1,data:{
 kind:'sales',state:'return_review',memberIds:['worker'],startDay:'2026-11-18',plannedTime:'08:30',origin:'دفتر',returnPoint:'دفتر',destination:'قم، بیمارستان نمونه',goal:'نیازسنجی مشتری',expectedResult:'تعداد و مدل دستگاه',objectives:[{id:'one',title:'بررسی نیاز بیمارستان'}],
 source:{type:'sales_lead',id:'lead',revision:2,customer:'بیمارستان نمونه',city:'قم',purpose:'نیازسنجی'},startedAt:'2026-11-18T05:00:00Z',finishedAt:'2026-11-18T15:00:00Z',finishedByName:'کارشناس نمونه',finish:{returnLocation:'planned',fileIds:[]},reportCount:1}};
 mission.latestReport={id:'last',data:{authorName:'کارشناس نمونه',registeredAt:'2026-11-18T12:00:00Z',outcomes:[{objectiveId:'one',state:'done',result:'نیاز به دو دستگاه',reason:''}],nextAction:'ارسال پیشنهاد'}};
 mission.reports.push(mission.latestReport);
 window.fetch=async (input,options={})=>{
 const u=new URL(String(input),location.origin),p=u.pathname;
 window.calls.push(p+u.search);
 if(options.method==='POST'){
  const body=JSON.parse(options.body);window.saved.push(body);
  if(p==='/api/staff-missions'&&body.mode==='review_finish'&&body.revision===4&&body.decision==='request_completion'&&body.reviewNote==='مدرک بازگشت لازم است'){
   mission.returnReview=false;mission.revision++;mission.data.state='return_completion';
   mission.data.returnReviews=[{id:body.id,note:body.reviewNote,decision:body.decision,at:'2026-11-18T17:00:00Z'}];return Response.json({saved:true});
  }
  if(p==='/api/sales/network'&&body.mode==='assign'&&body.ownerId==='seller'&&body.agentId==='a'&&body.revision===buyer.revision&&body.confirmed){
   buyer.ownerId=body.ownerId;buyer.ownerName='کارشناس نمونه';buyer.revision++;
   return Response.json({saved:true});
  }
  throw Error('Unexpected submission '+p);
 }
 if(p==='/api/sales/network'&&u.searchParams.has('assignments'))return Response.json({buyers:[buyer],members:[{id:'seller',name:'کارشناس نمونه'}]});
 if(p==='/api/sales/expo-followup')return Response.json({today:base.today,rows:[],manager:true,areas:{},areaRevision:0,people:[],paths:[],memos:[]});
 if(p==='/api/sales'||p==='/api/sales/network')return Response.json(base);
 if(p==='/api/staff-missions')return Response.json({accountId:user.userId,members:[{id:'worker',name:'کارشناس نمونه'}],records:[mission]});
 if(p==='/api/sales/bank')return Response.json({today:base.today,roles:{manage:true,bank:true},canAssign:true,accounts:[],agents:[],rows:[],statements:[],terminals:[]});
 if(p==='/api/events')return Response.json({manager:true,events:[{id:'event-test',revision:1,name:'نمایشگاه نمونه',brief:'غرفه تست',place:'تهران',managerName:'مسئول',team:['me'],start:'2026-11-29',end:'2026-11-30'}],visits:[],drafts:[],members:[],me:'me',supervise:true});
 return Response.json({...base,manage:true,buyers:[],kinds:{representative:"نماینده"},contracts:[],accounts:[],items:[],roles:p==='/api/personnel'?[]:{...roles,sales:true},intakes:[],manager:true,agents:[],open:[],referrals:[],policy:{data:{enabled:true},dropPercent:10,behindPoints:10},credits:[],bounced:[],health:{managers:1,lastScan:'2026-12-10',lastBackground:'2026-12-10'},reportRead:true,terminals:[],statements:[],rows:[],rewards:[],balances:[],summaries:[],positions:[],me:'me',stages:{},losses:{},sources:{},dashboard:{total:0,converted:0,open:0,conversionRate:0,overdue:0,stalled:0,unknownEstimates:0,estimatedOpenRial:'0',byStage:[],byProduct:[],byOwner:[],bySource:[],bySegment:[],lossReasons:[],inactiveOwners:[]},leads:[],calls:[],canManage:true,plans:[],missions:[],reports:[],alerts:[],rules:[],summary:{},cases:[],users:[],surveys:[],requests:[],opportunities:[],permissions:{},data:[]});
 };
 const work=[{id:'r',title:'تأیید پرونده نماینده',context:'نماینده نمونه',review:true,section:'sales',target:'r'},{id:'s',title:'پیگیری سفارش',context:'خریدار نمونه',review:false,section:'tasks',target:'s'}];
 function App(){
 const [state,setState]=useState({});window.setState=setState;window.withFinance=()=>setState({user:{...user,permissions:{...user.permissions,salesRoles:['manager','finance']}}});
 const [[section,target],go]=useState(['','']);const navigate=(s,t='')=>go([s,t]);window.home=()=>go(['','']);
 const entry=salesEventEntry(target);
 return <LayoutAccountProvider accountId={user.userId} onBack={window.home}>
 <WorkspaceBackButton visible={!!section}/>
 <div data-route={target||section}>
 {!section?<SalesManagerHome {...{user,profile,work,count:2,onNavigate:navigate,onExit:()=>navigate("home"),...state}}/>:
 entry?<EventDirectory entry={entry}/>:section==='sales'?<SalesPanel targetId={target} demo={false} bankAccess={!!state.user} onNavigate={navigate}/>:
 section==='sales-returns'?<SalesReturnPanel targetId={target} demo={false}/>:section==='build-intake'?<BuildIntakePanel targetId={target} demo={false} onNavigate={navigate}/>:
 section==='oxygen-capacity'?<HospitalGasWorkspace canSurvey/>:section==='personnel'?<StaffMissionsPanel targetId={target} onNavigate={navigate}/>:null}
 </div></LayoutAccountProvider>
 }
 createRoot(document.querySelector('main')).render(<App/>);
`;
 const id=root+'/role-review-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('roleReviewFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'roleReviewFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=(process.env.OFFER_CSS||'dist/client/_next/static/css')+'/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(12000);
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
  const tiles=page.locator('.sales-manager-tile');
  await tiles.first().waitFor();
  await check('manager');
  assert.equal(await tiles.count(),30);
  const search=page.locator('.sales-manager-search input'),category=page.locator('.sales-manager-search select');
  const titles=()=>tiles.locator('strong').allTextContents();
  const all=await titles();
  assert.equal(all.some(t=>t.includes('تطبیق بانکی')),false);
  const grouped=[];
  for(let i=1;i<=7;i++){await category.selectOption({index:i});grouped.push(...await titles());await check('group-'+i);}
  assert.deepEqual(grouped.sort(),all.sort());
  await button('نمایش همه').click();await search.fill('قيمت فروش');assert.equal(await tiles.count(),1);
  await tiles.first().click();await button('سوابق قیمت‌ها').waitFor();
  await button('بازگشت').click();await search.waitFor();assert.equal(await search.inputValue(),'قيمت فروش');
  await search.fill('بدون نتیجه');assert.equal(await tiles.count(),0);await button('پاک‌کردن جست‌وجو').click();
  await page.evaluate(()=>window.setState({loading:true}));await page.getByText('در حال دریافت کارها…').waitFor();
  await page.evaluate(()=>window.setState({error:'آزمون خطای کارتابل'}));await page.getByRole('alert').waitFor();
  await page.evaluate(()=>window.setState({work:[],count:0}));await page.getByText('کاری در انتظار اقدام شما نیست.').waitFor();
  await page.evaluate(()=>window.setState({}));await button('باز کردن پیگیری سفارش').click();await page.locator('[data-route="s"]').waitFor({state:'attached'});await page.evaluate(()=>window.home());
  await button('مشاهدهٔ همهٔ کارها').click();await page.locator('[data-route="tasks"]').waitFor({state:'attached'});await page.evaluate(()=>window.home());await tiles.first().waitFor();
  await page.evaluate(()=>window.withFinance());await page.getByText('تطبیق بانکی و کارت‌خوان‌ها',{exact:true}).click();
  await page.getByText('ثبت اتصال و تحویل امانی پوز').waitFor();await check('permitted-bank');
  await page.evaluate(()=>{window.setState({});window.home()});await tiles.first().waitFor();
  const visited=new Set();
  for(let i=0;i<30;i++){
    await page.evaluate(()=>window.calls=[]);
    await tiles.nth(i).click();
    await page.waitForTimeout(250);
    if(!await page.locator('[data-route]').count())throw Error('render failed');const route=await page.locator('[data-route]').getAttribute('data-route');
    assert(!visited.has(route));visited.add(route);console.log('MENU',i,route,await page.evaluate(()=>JSON.stringify([window.calls,[...document.querySelectorAll('button,summary,[role=alert]')].filter(e=>e.getClientRects().length).map(e=>e.innerText.trim()||e.ariaLabel)])));
    await check(route.replace('sales-view:','').replaceAll(':','-'));
    const hit=async (label,file)=>{
     await button(label).first().click();await page.waitForTimeout(180);await check(file);
    };
    const expand=async (label,file)=>{
     await page.locator('summary').filter({hasText:label}).first().click();await check(file);
    };
    const chooseBuyer=async()=>{
      await page.getByRole('combobox').first().fill('نمونه');
      await page.getByRole('option').filter({hasText:'نماینده نمونه'}).first().click();
    };
    switch(route){
     case 'sales-view:new_order':
      await hit('افزودن کالا','order-two');await hit('حذف ردیف','order-one');await hit('انصراف','order-dismiss');break;
     case 'sales-view:orders':
      await hit('سوابق سفارش‌ها','order-history');await hit('سفارش‌های باز','order-open');
      await expand('سهمیه‌بندی ماهانه فروش','quota');break;
     case 'build-intake':await hit('سفارش ساخت جدید','build-create');break;
     case 'sales-returns':await hit('تازه‌سازی','return-reload');break;
     case 'sales-view:profiles':await hit('تعریف خریدار / نماینده','buyer-create');break;
     case 'sales-view:assignments':
      await hit('تأیید و ثبت تخصیص','assignment-error');
      await page.getByRole('button',{name:/انتخاب کارشناس.*نماینده نمونه/}).click();
      await page.getByLabel('کارشناس مسئول').first().selectOption('seller');
      await hit('تأیید و ثبت تخصیص','assignment-ok');
      await page.getByText(/تخصیص ثبت شد/).first().waitFor();await page.getByText(/مسئول فعلی نماینده نمونه.*کارشناس نمونه/).first().waitFor();break;
     case 'sales-view:custody':await page.locator('select').first().selectOption('a');await check('custody-agency');break;
     case 'sales-view:account':await hit('پرداخت‌ها و چک‌ها','account-payments');break;
     case 'sales-view:new_payment':await chooseBuyer();await check('payment-buyer');break;
     case 'sales-view:cutover':assert.equal(await page.locator('.sc-top span').innerText(),'مدیر فروش');await chooseBuyer();await check('cutover-buyer');break;
     case 'sales-view:opening':await page.locator('select').first().selectOption('a');await hit('پیش‌نویس افتتاحیه','opening-edit');break;
     case 'sales-events:directory':await hit('تعریف رویداد جدید','event-create');break;
     case 'sales-events:visits':await hit('باز کردن بازدیدها','event-visits');break;
     case 'sales-events:materials':await hit('باز کردن کاتالوگ و کارت','event-catalog');break;
     case 'sales-view:terms':
      await expand('تنظیم حدود مذاکره فروش مستقیم','negotiation');await hit('سوابق قیمت‌ها','price-history');await hit('بازگشت به قیمت‌گذاری و شرایط فروش','pricing-back');await hit('فهرست الگوها','templates');await hit('بازگشت به قیمت‌گذاری و شرایط فروش','templates-back');await hit('تعریف نسخه جدید الگوی فروش','new-template');break;
     case 'sales-view:targets':
      await hit('پلکان تخفیف','discount');await hit('تعریف تخفیف پلکانی','discount-create');await page.getByText('تعریف و انتشار تخفیف پلکانی',{exact:true}).waitFor();break;
     case 'sales-view:reward-quarter':case 'sales-view:reward-year':await hit('تعریف هدف و پاداش',route.slice(11)+'-create');break;
     case 'sales-view:resources':await page.locator('select').first().selectOption({index:1});await check('file-filter');await hit('بارگذاری فایل','resource-upload');break;
     case 'sales-view:home':await hit('تحویل عقب‌افتاده: ۰','delivery-late');break;
     case 'sales-view:monitor':case 'sales-view:periodic':case 'sales-view:monitor_settings':await expand('روش محاسبه و حدود گزارش',route.slice(11)+'-help');break;
     case 'sales-view:monitor_goals':await hit('تعریف هدف مصوب','goal-create');break;
     case 'sales-view:calls':
      await hit('نماینده یا عامل فروش','call-agent');await hit('تماس بازاریابی','call-marketing');await hit('تماس ورودی','call-inbound');break;
     case 'sales-view:expo':await hit('جست‌وجوی پیشرفته','expo-search');await page.getByLabel('فرد مرتبط',{exact:true}).waitFor();break;
     case 'sales-view:leads':await expand('گزارش تفکیکی تیم','leads-report');await hit('سرنخ جدید','lead-create');break;
     case 'missions:':
      await page.locator('.mission-list-item').first().click();await page.locator('.mission-manager-review').waitFor();
      await page.locator('input[name=mission-manager-decision][value=approve]').check();await check('mission-approve');
      await page.locator('input[name=mission-manager-decision][value=request_completion]').check();await check('mission-request');
      await page.locator('.mission-manager-review textarea').fill('مدرک بازگشت لازم است');
      await page.locator('.mission-manager-review button[type=submit]').click();
      await page.getByText('درخواست تکمیل برای اعلام‌کننده بازگشت ارسال شد.').waitFor();await check('mission-returned');break;
     case 'oxygen-capacity':await hit('تطبیق کپسولی اکسیژن','oxygen-cylinders');await hit('روش HTM','oxygen-method');await hit('لینک پرسش‌نامه و پاسخ‌ها','oxygen-survey');break;
    }
    await page.evaluate(()=>window.home());
    await tiles.first().waitFor();
  }
  assert.equal(visited.size,30);
  assert.deepEqual(await page.evaluate(()=>window.saved.map(b=>b.mode)),['assign','review_finish']);
  assert.deepEqual(errors,[]);console.log('PASS',width,'sales manager role');await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
