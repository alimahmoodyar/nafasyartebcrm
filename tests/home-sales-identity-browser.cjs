const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {HomeSalesDashboard} from './components/trace/home-sales-dashboard';
 import {HomeSalesPartner} from './components/trace/home-sales-partner';
 const partners=[{name:'نمایندگی نمونه',id:'a',kind:'representative',active:true,city:'تهران'},{name:'عامل نمونه',id:'b',kind:'reseller',active:true,city:'کرج'}];
 window.calls=[];
 window.fetch=async (url,options={})=>{
  window.calls.push(options.method||'GET');
  if(url.includes('partnerLookup'))return Response.json({partners});
  if(url.includes('enrollment='))return Response.json({sharedAccount:true,accountStatus:"active",canEditDetails:true,detailsOnly:true,canCorrectId:true,revision:7,state:'linked',fields:{partyType:'company',partyNumber:'10000000001',kind:'representative',name:'نمایندگی نمونه',contact:'مسئول نمونه',mobile:'09000000000',nationalId:'0000000002',address:'خیابان آزمایشی'}});
  if(options.method==='POST'){const body=JSON.parse(options.body);if(body.mode==='rep_enrollment_submit')window.submitted=body;return Response.json({saved:true})}
  const id=new URL(url,location.href).searchParams.get('agentId');
  return Response.json({id,canEdit:true,state:'incomplete',sales:{...partners.find(p=>p.id===id),partyType:id==='a'?'company':'person',partyNumber:id==='a'?'10000000001':'0000000003',mobile:'09000000000',nationalId:'0000000002',contact:'مسئول نمونه',address:'خیابان آزمایشی'}})
 };
 const profile={id:'home-sales',title:'مسئول فروش محصولات خانگی',group:'فروش',links:['profiles','consumer_order','leads','home','resources'].map(n=>({section:'sales',target:'sales-view:'+n})).concat({section:'personnel',target:'missions:'})};
 createRoot(document.querySelector('main')).render(location.hash==='#profile'?<HomeSalesPartner buyer={{id:'a',data:partners[0]}} data={{accounts:[],orders:[]}}/>:<HomeSalesDashboard profile={profile} work={[]} count={0} onNavigate={()=>{}}/>);
 `;
 const id=root+'/identity-fixture.tsx';
 const build=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'identity',resolveId(v){if(v.endsWith('identityFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'identityFixture',formats:['iife'],name:'Fixture'}}});
 const script=[build].flat()[0].output.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.|personnel-admin-panel\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('')+fs.readFileSync('components/trace/home-sales.css','utf8')+'</style><body><main class="trace" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4500);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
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
  await page.goto('https://fixture.local/profile#profile');await button('اطلاعات هویتی').click();await page.getByText('10000000001').waitFor();
  await button('ویرایش اطلاعات خریدار').click();
  await page.getByLabel('موبایل مسئول',{exact:true}).fill('09121110431');
  await page.getByLabel('شناسه ملی شرکت',{exact:true}).fill('10701234561');
  await page.getByText('تغییر ورود اولیه برای هر دو نقش',{exact:false}).waitFor({state:'attached'});
  await page.getByText('اگر رمز اولیه هنوز تغییر نکرده باشد',{exact:false}).evaluate(e=>e.scrollIntoView({block:'center'}));
  await check('identity-login');
  await page.getByLabel('شناسه ملی شرکت',{exact:true}).focus();
  await check('identity-edit');
  await page.getByLabel('نوع شخصیت نمایندگی').selectOption('person');
  await page.getByLabel('کد ملی صاحب نمایندگی',{exact:true}).fill('0018834802');
  await button('ارسال به مدیر فروش').click();
  await page.getByText('تغییرات برای تأیید مدیر فروش ارسال شد.').waitFor();
  assert.equal(await page.evaluate(()=>window.submitted.identityEdit),true);
  assert.equal(await page.evaluate(()=>window.submitted.mobile),'09121110431');
  assert.equal(await page.evaluate(()=>window.submitted.partyType),'person');
  assert.deepEqual(errors,[]);await page.close();console.log('PASS home sales identity '+width);
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
