const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {HomeSalesDashboard} from './components/trace/home-sales-dashboard';
 import {SalesBuyerDirectory} from './components/trace/sales-buyer-directory';
 import {SalesPanel} from './components/trace/sales-panel';
 const partners=[{name:'نمایندگی نمونه',id:'a',kind:'representative',active:true,city:'تهران'},{name:'عامل نمونه',id:'b',kind:'reseller',active:true,city:'کرج'},
  {name:'شعبه نمونه',id:'c',kind:'branch',active:true,city:'قم'},
  {name:'خریدار نمونه',id:'d',kind:'end_customer',active:true,city:'مشهد'},
  {name:'معرف نمونه',id:'e',kind:'referrer',active:true,city:'اصفهان'}];
 window.calls=[];
 window.fetch=async (url,options={})=>{
  window.calls.push(options.method||'GET');
  if(url==='/api/sales/returns')return Response.json({items:[]});
  if(options.method!=='POST'&&(url==='/api/sales'||url==='/api/sales/network')){
   const account={balance:'0',debt:'0',credit:'0',overdue:'0',invoices:[],payments:[],returns:[],aging:[],allocations:[]};
   return Response.json({today:'2026-12-15',meName:'کارشناس نمونه',roles:{staff:true,homeSales:true},agents,products:[],accounts:agents.map(a=>({...account,agentId:a.id})),
    pipeline:[],tasks:[],orders:[],deliveries:[],targets:[],prices:[],openings:[],members:[],files:[],goals:[],templates:[],allocationPlans:[],help:[],records:[],cutovers:[],
    portfolio:agents.map(a=>({agentId:a.id,account,commission:{earned:'200000',paid:'100000',reserved:'0',available:'100000',invoices:[]}}))});
  }
  if(url.includes('partnerLookup'))return Response.json({partners});
  if(url.includes('enrollment=')){
   const agent=partners.find(p=>p.id===new URL(url,location.href).searchParams.get('enrollment'));
   return Response.json({sharedAccount:agent.id==='a',accountStatus:"active",canEditDetails:true,detailsOnly:true,canCorrectId:true,revision:7,state:'linked',fields:{partyType:'company',partyNumber:'10000000001',kind:agent.kind,name:agent.name,contact:'مسئول نمونه',mobile:'09000000000',nationalId:'0000000002',address:'خیابان آزمایشی'}})}
  if(options.method==='POST'){const body=JSON.parse(options.body);if(body.mode==='rep_enrollment_submit')window.submitted=body;return Response.json({saved:true})}
  const id=new URL(url,location.href).searchParams.get('agentId');
  return Response.json({id,canEdit:true,state:'incomplete',sales:{...partners.find(p=>p.id===id),partyType:id==='a'?'company':'person',partyNumber:id==='a'?'10000000001':'0000000003',mobile:'09000000000',nationalId:'0000000002',contact:'مسئول نمونه',address:'خیابان آزمایشی'}})
 };
 const profile={id:'home-sales',title:'مسئول فروش محصولات خانگی',group:'فروش',links:['profiles','consumer_order','leads','home','resources'].map(n=>({section:'sales',target:'sales-view:'+n})).concat({section:'personnel',target:'missions:'})};
 const [id,scope]=location.hash.slice(1).split('/');
 const agents=partners.map(data=>({id:data.id,revision:7,data:{...data,contact:'مسئول نمونه',mobile:'09000000000',creditLimit:'0',termDays:0},canOperate:scope!=='readonly',directoryOnly:scope==='directory',type:scope==='application'?'sales_rep_application':'sales_agent'}));
 createRoot(document.querySelector('main')).render(id&&!scope?<SalesPanel demo={false} targetId={'sales-view:profiles:'+id} onNavigate={()=>{}}/>:id?<SalesBuyerDirectory agents={agents} members={[]} initialBuyerId={id} showIdentity={scope!=='other'} renderDossier={buyer=><h3>{buyer.data.name}</h3>}/>: <HomeSalesDashboard profile={profile} work={[]} count={0} onNavigate={()=>{}}/>);
 `;
 const id=root+'/identity-fixture.tsx';
 const build=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'identity',resolveId(v){if(v.endsWith('identityFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'identityFixture',formats:['iife'],name:'Fixture'}}});
 const script=[build].flat()[0].output.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.|personnel-admin-panel\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('')+fs.readFileSync('components/trace/home-sales.css','utf8')+'</style><body><main class="trace" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  await page.route('**/*',route=>{
   const p=new URL(route.request().url()).pathname;
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});
   if(p==='/fonts/Vazirmatn.woff2')return route.fulfill({path:path.join(root,'public',p)});
   return route.fulfill({contentType:'text/html',body:html});
  });
  const button=name=>page.getByRole('button',{name});
  async function check(name){
   await page.evaluate(()=>document.fonts.ready);
   assert(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('[role=dialog]')].every(el=>el.scrollWidth<=el.clientWidth+1)));
   if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+width+'.png'),animations:'disabled'});
  }
  await page.goto('https://fixture.local/');
  await button('اطلاعات هویتی').waitFor();await check('identity-home');
  await button('اطلاعات هویتی').click();
  await page.getByRole('dialog').getByRole('button',{name:/نمایندگی نمونه/}).click();
  await page.getByText('10000000001').waitFor();await page.getByText('09000000000').waitFor();await check('identity-company');
  await button('انتخاب پرونده دیگر').click();await page.getByRole('dialog').getByRole('button',{name:/عامل نمونه/}).click();
  await page.getByText('0000000003').waitFor();assert.equal(await page.getByText('10000000001').count(),0);
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByLabel('جست‌وجوی خریدار').fill('کرج');await button('اطلاعات هویتی').click();await page.getByText('0000000003').waitFor();
  assert(await page.evaluate(()=>window.calls.every(method=>method==='GET')));
  for(const [id,kind] of Object.entries({a:'representative',b:'reseller',c:'branch',d:'end_customer',e:'referrer'})){
  await page.goto('https://fixture.local/profile-'+id+'#'+id);
  await button('اطلاعات هویتی').waitFor();assert.equal(await button('اطلاعات هویتی').count(),1);
  const full=button('مشخصات کامل و سوابق همکاری');await full.waitFor();
  await check('profile-'+kind);
  if(id==='e'){assert.equal(await button('ثبت سفارش').count(),0);await button('درخواست تسویه پورسانت').waitFor()}
  if(id==='c'){await button('اعتبار و ضمانت‌ها').click();await page.getByText('ضمانت‌های شعبه',{exact:true}).waitFor()}
  if(id==='d'){assert.equal(await button('انتقال سوابق').count(),0);await button('اعتبار خرید').waitFor()}
  await full.click();
  const tabs=page.getByRole('navigation',{name:'بخش‌های پرونده خریدار'});
  await tabs.getByRole('button',{name:'شناسنامه و حساب ورود'}).waitFor();
  await check('details-'+kind);
  if(['c','d','e'].includes(id)){
   await tabs.getByRole('button',{name:'قرارداد و مدارک'}).click();
   await page.getByText('افزودن قرارداد / مدرک',{exact:true}).first().waitFor();
   assert.equal(await button('ثبت و تمدید قرارداد').count(),0);
  }
  await tabs.getByRole('button',{name:'سابقه پرونده'}).click();await page.getByText(/سوابق اقدامات/).first().waitFor();
  await button('بستن جزئیات').click();
  if(id==='e'){
   await button('تماس و پیگیری').click();await button('ثبت تماس یا بازدید').waitFor();
   await button('سوابق اقدامات').click();await page.getByText(/سوابق اقدامات/).first().waitFor();
   await button('پورسانت و تسویه').click();await button('درخواست تسویه پورسانت').waitFor();
  }
  await button('اطلاعات هویتی').click();await page.getByText(id==='a'?'10000000001':'0000000003').waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'ویرایش اطلاعات خریدار'}).click();
  await page.getByLabel('موبایل مسئول',{exact:true}).fill('09121110431');
  await page.getByLabel('شناسه ملی شرکت',{exact:true}).fill('10701234561');
  assert.equal(await page.getByRole('combobox',{name:'نوع خریدار'}).inputValue(),kind);
  for(const [label,value] of Object.entries({'نام خریدار یا مجموعه':'شرکت نمونه','شماره ثبت شرکت':'12345','کد ملی مسئول':'0018834802','تلفن ثابت':'02100000000','نام مسئول تماس':'مسئول تست','تلفن جایگزین':'09350000000','کد پستی':'1234567890','ایمیل':'test@example.com','سمت مسئول':'مدیر','نام تجاری':'نفس','نشانی':'تهران'}))await page.getByLabel(label,{exact:true}).fill(value);
  if(id==='a'){
  await page.getByText('تغییر ورود اولیه برای هر دو نقش',{exact:false}).waitFor({state:'attached'});
  await page.getByText('اگر رمز اولیه هنوز تغییر نکرده باشد',{exact:false}).evaluate(e=>e.scrollIntoView({block:'center'}));
  await check('identity-login');
  await page.getByLabel('شناسه ملی شرکت',{exact:true}).focus();
  await check('identity-edit');
  await page.getByLabel('نوع شخصیت خریدار').selectOption('person');
  await page.getByLabel('کد ملی صاحب پرونده',{exact:true}).fill('0018834802');
  }else if(id==='e')await check('identity-referrer');
  await button('ارسال به مدیر فروش').click();
  await page.getByText('تغییرات برای تأیید مدیر فروش ارسال شد.').waitFor();
  assert.equal(await page.evaluate(()=>window.submitted.identityEdit),true);
  assert.equal(await page.evaluate(()=>window.submitted.mobile),'09121110431');
  const submitted=await page.evaluate(()=>window.submitted);
  assert.equal(submitted.partyType,id==='a'?'person':'company');assert.equal(submitted.kind,kind);
  assert.equal(submitted.agentId,id);assert.equal(submitted.email,'test@example.com');assert.equal(submitted.postalCode,'1234567890');
  }
  for(const scope of ['other','readonly','directory','application']){
   await page.goto('https://fixture.local/test-'+scope+'#c/'+scope);await button('فهرست خریداران و نمایندگان').waitFor();
   assert.equal(await button('اطلاعات هویتی').count(),0,scope);
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS home sales identity '+width);
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
