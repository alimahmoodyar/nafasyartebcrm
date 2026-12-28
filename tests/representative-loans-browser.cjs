const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
module.exports=async({load,a,context,request,staff,manager,rep,other,finance,keeper,admin,workspace})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {SalesPanel} from './components/trace/sales-panel';
 import {WarehouseDispatchPanel} from './components/trace/warehouse-dispatch-panel';
 import {ProductExits} from './components/trace/product-exits';
 const root=createRoot(document.querySelector('main'));
 window.openDesk=(role,user,workspace)=>{
  const props={user,workspace,demo:false,onSaved:()=>{},onNavigate:()=>{}};
  root.render(role==='keeper'?<WarehouseDispatchPanel key={role} central {...props}/>:role==='admin'?<ProductExits key={role} {...props}/>:<SalesPanel key={role} {...props} targetId="sales-view:custody"/>);
 };`;
 const id=path.resolve('exitFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('exitFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'exitFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+'\n@source "../components/ui";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const roles={staff,manager,rep,other,finance,keeper,admin},api=load('app/api/sales/custody/route.ts'),sales=load('app/api/sales/route.ts');
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  page.setDefaultTimeout(5000);
  let u=staff,role='staff';
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(String(e).slice(0,200))});
  await page.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());
   if(req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><body><main></main></body></html>'});
   const handler=url.pathname==='/api/sales/custody'?api:url.pathname==='/api/sales'?sales:null;
   if(!handler)return r.fulfill({json:{rows:[],agents:[],warehouses:[]}});
   const res=await context.run(u,()=>handler[req.method()](request(url.pathname+url.search,req.postDataJSON()||undefined)));
   const data=await res.json();
   if(!res.ok)errors.push([url.pathname,res.status,data.error]);
   return r.fulfill({status:res.status,json:data});
  });
  const button=(name)=>page.getByRole('button',{name,exact:typeof name==='string'}).first();
  const click=async name=>button(name).click();
  const open=async key=>{
   role=key;u=roles[key];await page.goto('https://test.local');await page.addScriptTag({content:js});
   await page.evaluate(([key,u,w])=>window.openDesk(key,u,w),[key,u,workspace]);
   if(key==='keeper'){await page.getByLabel('دسته‌بندی').selectOption('product');await click(/امانت‌های نمایندگان/)}
   if(key==='admin'){await click(/کنترل خروج محصولات/);await click(/امانت‌های نمایندگان/)}
   if(['staff','finance'].includes(key))await page.getByLabel('نماینده یا عامل فروش',{exact:false}).first().selectOption(a);
  };
  const shot=async label=>{
   await page.evaluate(()=>document.fonts.ready);
   const area=page.locator('.loan-desk').first();
   if(process.env.SHOTS)await area.screenshot({path:path.join(process.env.SHOTS,label+width+'.png')});
   assert.ok(await area.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().left>=-1&&el.getBoundingClientRect().right<=innerWidth+1),label+' overflow');
  };
  const done=async()=>{await click(/ثبت نهایی ·/);await page.locator('.loan-done').waitFor()};
  const serial=width===390?'LN-1':'LN-2';
  try{
   await open('staff');await click('درخواست امانت');
   await page.locator('input[name=name]').fill('دستگاه نمایشی');
   await page.locator('input[name=serial]').fill(serial);
   await page.locator('input[name=reference]').fill('DEMO-1');
   await shot('submit');await done();
   await open('manager');await button('تأیید مدیر فروش').waitFor();await shot('manager');await click('تأیید مدیر فروش');await done();
   await open('keeper');await click('ثبت تحویل انبار');
   const physical=async label=>{
    await page.locator('input[name=serial]').fill(serial);
    await page.locator('input[name=receipt]').fill('WH-1');
    await page.locator('.loan-check input').check();await shot(label);await done();
   };
   await physical('issue');
   await open('other');await page.locator('.loan-desk').getByText('درخواست جدیدی ثبت نشده است.').waitFor();assert.ok(!(await page.locator('body').innerText()).includes(serial));
   await open('rep');await button('تأیید دریافت').waitFor();await shot('agent');await click('تأیید دریافت');await done();
   await open('staff');await click('درخواست جمع‌آوری');await done();
   await open('keeper');await click('ثبت دریافت در انبار');await page.locator('select[name=condition]').selectOption('good');await physical('receive');
   await open('finance');await page.getByText(serial,{exact:true}).first().waitFor();assert.equal(await page.locator('.loan-desk').count(),0);
   await open('admin');await page.locator('.loan-desk article').first().waitFor();await shot('audit');
   assert.deepEqual(errors,[]);
   console.log('PASS sales staff, manager, central custodian, representative isolation, receipt, recovery, finance, admin '+width);
  }catch(e){console.error(role,errors,(await page.locator('body').innerText()).slice(-680));throw e}
  finally{await page.close()}
 }}finally{await browser.close()}
};
