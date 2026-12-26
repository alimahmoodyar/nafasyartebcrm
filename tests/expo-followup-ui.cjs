// Run from the repository root with Playwright, Chrome and esbuild installed.
// EXPO_PREVIEW optionally points to the owner's local masked snapshot. No network access.
const {mgr,users,call,visit,seed,original}=require('./expo-followup.cjs');
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const esbuild=require(require.resolve('esbuild',{paths:[process.cwd(),path.resolve('node_modules/.pnpm/esbuild@0.25.12/node_modules')]}));
const bundle=esbuild.buildSync({stdin:{contents:`import{createRoot}from'react-dom/client';
import{ExpoFollowup}from './components/trace/expo-followup';
createRoot(document.getElementById('root')).render(<ExpoFollowup openLead={()=>{}}/>);`,loader:'tsx',resolveDir:process.cwd()},bundle:true,jsx:'automatic',write:false,outdir:'out',define:{'process.env.NODE_ENV':'"production"'},tsconfig:'tsconfig.json'}).outputFiles;
const css=['warehouse-pilot','globals'].map(n=>fs.readFileSync('app/'+n+'.css','utf8').replace(/^@import.*$/gm,'')).join('\n')+bundle.find(f=>f.path.endsWith('.css')).text;
const js=bundle.find(f=>f.path.endsWith('.js')).text;
const shots=process.env.EXPO_SHOTS;
if(shots)fs.mkdirSync(shots,{recursive:true});
if(!process.env.EXPO_PREVIEW)users.forEach((u,i)=>visit('آزمایش '+i,'staff'+i,{company:'کلینیک',city:'تهران'}));
seed('clinic','sales_agent',{name:'بیمارستان آزمایشی بهار',contact:'دکتر کیانی',ownerId:'staff2'});
seed('ord','sales_order',{agentId:'clinic',code:'OR-120',state:'draft'});
seed('offer','sales_proforma_document',{orderId:'ord'});
const raw=original();
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [1220,360]){
 const page=await browser.newPage({viewport:{width,height:850},locale:'fa-IR'});page.setDefaultTimeout(12000);
 let user,errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><body><div style="padding:12px" id="root"></div></body></html>'});
 if(u.pathname==='/fonts/Vazirmatn.woff2')return route.fulfill({path:'public/fonts/Vazirmatn.woff2'});
 if(u.pathname!=='/api/sales/expo-followup')return route.abort();
 const data=await call(user,req.method()==='POST'?req.postDataJSON():undefined,u.search);
 if(data.status>=400)errors.push(data.error);
 return route.fulfill({status:data.status||200,json:data});
 });
 async function login(who){user=who;await page.goto('https://test.local');await page.addStyleTag({content:css});await page.addScriptTag({content:js});await page.locator('.ef-desk').waitFor()}
 const button=name=>page.getByRole('button',{name,exact:true});
 const click=async n=>button(n).first().click();
 const view=async name=>{
 await page.evaluate(()=>document.fonts.ready);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width);
 if(shots)await page.screenshot({path:path.join(shots,width+'-'+name+'.png')});
 };
 for(let i=0;i<4;i++){
 await login(users[i]);assert.equal(await button('جست‌وجوی پیشرفته').count(),0);
 if(!i)await view('staff');
 await click('پرونده');
 await click('تکمیل فرم نمایشگاه');
 const edit=page.locator('form textarea');await edit.fill('پیگیری آزمایشی '+width+'-'+i);
 if(!i)await view('edit');
 await click('ذخیرهٔ فرم');
 await click('ثبت پیگیری');
 await page.locator('[name=result]').fill('هماهنگی جلسه '+width);
 if(!i)await view('follow');
 await click('ثبت نتیجه');await page.getByText('هماهنگی جلسه '+width,{exact:true}).first().waitFor();
 assert.equal(await button('ثبت مذاکره و پیگیری برای خودم').count(),0);
 }
 await login(mgr);await view('manager');
 await click('منطقه‌بندی');await page.locator('form select').first().selectOption('staff1');await click('ذخیرهٔ منطقه‌بندی');
 await click('جست‌وجوی پیشرفته');
 for(const [name,value] of [['نام مرکز','بهار'],['نام کارشناس',users[2].name],['فرد مرتبط','کیانی']])await page.getByLabel(name,{exact:true}).fill(value);
 const found=page.locator('.ef-recent').filter({hasText:'OR-120'});assert.equal(await found.count(),1);
 await view('search');await found.click();
 await page.getByText('صدور پیش‌فاکتور',{exact:true}).waitFor();await click('ثبت مذاکره و پیگیری برای خودم');
 await page.locator('[name=party]').fill('مهندس موسوی');await page.locator('[name=notes]').fill('بازبینی پیشنهاد '+width);await view('memo');
 await click('ذخیره در همین پرونده');await page.getByText('بازبینی پیشنهاد '+width,{exact:true}).waitFor();
 await view('journey');
 await click('ثبت مذاکره و پیگیری برای خودم');
 await page.locator('form select').first().selectOption('staff2');
 await page.locator('[name=notes]').fill('گفت‌وگو با کارشناس');
 await page.locator('[name=next]').fill('تأیید برآورد');
 await page.getByLabel('موعد خودم — روز',{exact:true}).click();
 await page.getByRole('option').last().click();
 await click('ذخیره در همین پرونده');
 await click('انجام شد');await page.getByText(/^انجام شد ·/).first().waitFor();
 await click('بازگشت');assert.equal(await found.count(),1);
 await login(users[2]);assert.equal(await page.getByText('تأیید برآورد').count(),0);
 await click('پرونده');await click('برگشت به مدیر فروش');await click('ارسال به صف مدیر');
 await page.getByRole('status').first().waitFor();
 await login(mgr);await page.getByRole('button',{name:/نیاز به تعیین مسئول/}).first().click();await click('پرونده');
 await click('ارجاع به همکار');await page.locator('[name=owner]').selectOption('staff2');await click('تأیید ارجاع');
 await page.getByRole('status').first().waitFor();
 assert.deepEqual(errors,[]);await page.close();console.log(width,'PASS 4 staff + manager, search, notes and history');
 }
 assert.equal(raw,original());
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
