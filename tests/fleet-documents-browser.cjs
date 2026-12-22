// Render actual components against the authenticated handlers and isolated SQL fixtures.
const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
module.exports=async({load,ctx,office,traveller,admin,costTest})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {FleetCosts} from './components/trace/fleet-costs'; import Fleet from './app/fleet/page';import {RemindersPanel,ReminderNotifier} from './components/trace/reminders-panel';
 createRoot(document.getElementById('root')).render(location.pathname==='/finance'?<FleetCosts view="finance"/>:location.pathname==='/fleet'?<Fleet/>:<><RemindersPanel accountId="local:office-test"/><ReminderNotifier accountId="local:office-test" onOpen={()=>{}}/></>);`;
 const id=path.resolve('fleetFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fleetFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fleetFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../app/fleet";\n@source "../components/trace/reminders-panel.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true});
 const dates=load('lib/persian-date.ts'),image=costTest?process.env.COST_QA_IMAGES:process.env.FLEET_QA_IMAGES;
 const day=n=>dates.solarDateText(dates.localDay(new Date(Date.now()+n*86400000)));
 try{
 for(const width of [390,1280]){
  const user=office, page=await browser.newPage({viewport:{width,height:890}});
  let who=user;
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(r.isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<html lang="fa" dir="rtl"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="root"></div><script src="/app.js"></script></html>'});
   if(u.pathname==='/brand/nafasyar-icon.svg')return route.fulfill({contentType:'image/svg+xml',body:fs.readFileSync('public/brand/nafasyar-icon.svg')});
   if(u.pathname==='/app.js')return route.fulfill({contentType:'application/javascript',body:js});
   if(!['/api/fleet','/api/fleet/costs','/api/reminders','/api/reminders/check'].includes(u.pathname))return route.abort();
   const handler=load('app'+u.pathname+'/route.ts');
   const resp=await ctx.run(who,()=>handler[r.method()](new Request(r.url(),{method:r.method(),headers:{...r.headers(),origin:u.origin},body:r.postData()||undefined})));
   const body=await resp.text();
   if(!resp.ok)errors.push(u.pathname+' '+resp.status+' '+body.slice(0,170));
   return route.fulfill({status:resp.status,body,contentType:'application/json'});
  });
  const url='http://127.0.0.1/fleet?from=office-manager';
  const btn=name=>page.getByRole('button',{name,exact:true});
  const field=s=>page.locator('form input[name="'+s+'"]');
  const capture=async name=>{
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:path.join(image,name+width+'.png'),fullPage:true});
   assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1),name+' horizontal overflow');
  };
  try{
   if(costTest){
    await costTest({page,btn,capture,url,width,errors,as:u=>{who=u},image});
    await page.close();continue;
   }
   await page.goto(url);
   await btn('ثبت خودرو').click();
   const car='پژو '+width;
   await field('name').fill(car);
   await field('plate').fill('۱۲ ب '+width+' ایران ۴۴');
   await field('km').fill('8900');
   const file={name:'sample.png',mimeType:'image/png',buffer:await page.screenshot()};
   await field('photo').setInputFiles(file);
   await btn('تأیید و ثبت').click();
   await btn('ثبت اولیه بیمه شخص ثالث').waitFor();
   await capture('initial');
   async function fill(kind,ref,start,end,renew=false){
    await btn((renew?'تمدید ':'ثبت اولیه ')+kind).click();
    if(renew)assert.equal(await field('issuer').inputValue(),'نمونه');
    else await field('issuer').fill('نمونه');
    await field('ref').fill(ref);
    await page.locator('form input[inputmode=numeric]').nth(0).fill(start.replaceAll('/','').replace(/[0-9]/g,n=>'۰۱۲۳۴۵۶۷۸۹'[+n]));
    await page.locator('form input[inputmode=numeric]').nth(1).fill(end);
    await field('amount').fill('1100000');
    if(kind!=='معاینه فنی')await field('discount').fill('15');
    if(ref==='A1')await field('photo').setInputFiles(file);
    if(renew)await capture('form');
    await btn('تأیید و ثبت').click();
    await page.locator('.fd-docs').getByText(new RegExp(ref+'$')).waitFor();
   }
   await fill('بیمه شخص ثالث','A1',day(-350),day(7));
   await fill('معاینه فنی','I1',day(-370),day(-5));
   await fill('بیمه بدنه','B1',day(-5),day(360));
   await page.locator('.fd-near.fd-count').click();
   await page.locator('.fd-result').filter({hasText:car}).first().click();
   await capture('desk');
   await page.goto('http://127.0.0.1/reminders');
   const alerts=page.getByRole('region',{name:'سررسید خودروها'});
   const mine=alerts.locator('.notice').filter({hasText:car});
   await mine.nth(1).waitFor();
   assert.equal(await mine.count(),2);
   await mine.filter({hasText:'معاینه فنی'}).getByText('دیدم').click();
   await capture('alerts');
   assert.ok((await mine.first().boundingBox()).height<200);
   assert.equal(await page.locator('.fleet-notifier:visible').count(),0);
   await mine.filter({hasText:'شخص ثالث'}).getByRole('link').click();
   await fill('بیمه شخص ثالث','A2',day(8),day(370),true);
   await btn('سوابق بیمه شخص ثالث').click();
   await page.locator('.fd-history').getByText(/A1/).waitFor();
   await capture('history');
   await btn('تصویر مدرک').click();
   await page.locator('.fd-history img').waitFor();
   await page.goto('http://127.0.0.1/reminders');
   await mine.first().waitFor();
   assert.equal(await mine.count(),1);
   assert.match(await mine.innerText(),/معاینه فنی/);
   who=admin;await page.goto(url);
   await page.locator('.fd-count').first().waitFor();
   who=traveller;await page.goto(url);
   await page.getByRole('region',{name:'فهرست خودروها'}).waitFor();
   assert.equal(await page.locator('.fd-count, .fd-docs').count(),0);
   assert.deepEqual(errors,[]);
   console.log('PASS real fleet UI + SQL, reminders, renewal, photo, role checks',width);
  }catch(e){console.error(errors, (await page.locator('body').innerText()).slice(0,980));await page.screenshot({path:path.join(image,'failure.png'),fullPage:true});throw e;}
  await page.close();
 }
 }finally{await browser.close();}
};
