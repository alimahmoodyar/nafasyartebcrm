const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';

 import {CompanySettings} from './components/trace/company-settings';
 import {MaterialFlow} from './components/trace/material-flow';
 const warehouse=location.search==='?admin';
 const store={id:'w',revision:1,data:{name:'انبار آزمایشی',active:true,warehouseType:'storage',stockCategories:['part','spare'],locations:[]}};
 const item={type:'material',id:'m',revision:2,data:{name:'شیر برقی',unit:'عدد',fields:[],kind:'raw',code:'11',stockCategory:'spare'}};
 window.saved=[];
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href);
  if(url.pathname==='/api/company-shipping'){
   if(opts.method==='POST'){window.saved.push(JSON.parse(opts.body));return Response.json({saved:true})}
   return Response.json({mobile:'09121111111',revision:2});
  }
  if(url.pathname!=='/api/flow')return Response.json({files:[],attachments:[],items:[]});
  if(opts.method==='POST'){window.saved.push(JSON.parse(opts.body));return Response.json({saved:true})}
  return Response.json({roles:['inventory'],canManageWarehouses:warehouse,canEditMaterials:true,warehouseIds:['raw'],warehouses:[store],entities:[item],balances:[],rows:[],slots:[]});
 };
 createRoot(document.querySelector('main')).render(location.search==='?company'?<CompanySettings demo={false}/>:<MaterialFlow embedded demo={false} initialTab={warehouse?'warehouses':'materials'} onSaved={()=>{}} onOpen={()=>{}}/>);`;
 const id=root+'/stock-groups-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('stockGroupsFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'stockGroupsFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body warehouse-compact-pilot" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(15000);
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

  const capture=async (key,locator)=>{
   await locator.scrollIntoViewIfNeeded();
   const box=await locator.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1,key+' overflow');
   assert.ok(await locator.evaluate(el=>el.scrollWidth<=el.clientWidth+2),key+' content overflow');
   if(process.env.WAREHOUSE_QA_DIR)await page.screenshot({path:path.join(process.env.WAREHOUSE_QA_DIR,key+'-'+width+'.png')});
  };
  await page.goto('https://local.test/?company');
  const mobile=page.getByLabel('موبایل رابط باربری');
  await page.waitForFunction(()=>document.querySelector('input[placeholder],input[type=tel]:last-of-type')&&[...document.querySelectorAll('input')].some(e=>e.value==='09121111111'));
  const save=button('تأیید و ذخیره مشخصات شرکت');
  await save.click();assert.equal(await page.evaluate(()=>window.saved.length),0);
  for(const [label,v] of [['نام شرکت','نفس‌یار طب'],['استان','تهران'],['شهر','پرند'],['تلفن ثابت شرکت','02111111111'],['نشانی کامل شرکت','شهرک صنعتی نمونه، خیابان تولید، پلاک ۲۷'],['نام و نام خانوادگی رابط باربری','سارا نمونه']])await page.getByLabel(label,{exact:true}).fill(v);
  await mobile.fill('09122222222');
  await capture('company',page.locator('form'));
  await save.click();
  await page.getByRole('status').waitFor();
  const req=await page.evaluate(()=>window.saved[0]);
  assert.equal(req.revision,2);assert.equal(req.mobile,'09122222222');assert.equal(req.confirmed,true);assert.equal(req.warehouseId,undefined);assert.equal(req.province,'تهران');assert.equal(req.city,'پرند');assert.equal(req.contactName,'سارا نمونه');assert.equal(req.phone,'02111111111');
  await page.goto('https://local.test/?admin');
  await button('ویرایش و تکمیل اطلاعات').click();
  const fieldset=page.locator('fieldset').filter({has:page.getByText('اقلام قابل نگهداری',{exact:true})}).last();
  const boxes=fieldset.getByRole('checkbox');assert.equal(await boxes.count(),4);
  assert.ok(await boxes.first().evaluate(input=>input.indeterminate));
  await capture('admin',fieldset);
  assert.equal(await page.getByRole('group',{name:'مشخصات فرستنده',exact:true}).count(),0);
  await boxes.nth(1).check();await button('تأیید و ثبت').click();
  await page.waitForFunction(()=>window.saved.length===1);
  assert.equal(await page.evaluate(()=>window.saved[0].shippingSender),undefined);
  assert.deepEqual(await page.evaluate(()=>window.saved[0].stockCategories),['part','spare','semi_finished']);
  await button('ویرایش و تکمیل اطلاعات').click();await boxes.first().click();
  assert.ok(await boxes.first().isChecked());await button('تأیید و ثبت').click();
  await page.waitForFunction(()=>window.saved.length===2);
  assert.deepEqual(await page.evaluate(()=>window.saved[1].stockCategories),['raw','part','spare']);
  await page.goto('https://local.test/?inventory');
  await page.getByLabel(/جست‌وجوی کالا/).first().fill('11');
  await button('ویرایش و تکمیل اطلاعات').click();
  const category=page.getByLabel('دسته نگهداری در انبار');
  await category.waitFor();assert.equal(await category.inputValue(),'materials');
  await capture('inventory',category);
  await category.selectOption('consumable');await category.selectOption('materials');
  await button('ذخیرهٔ شناسنامه').click();
  await page.waitForFunction(()=>window.saved.length===1);
  assert.equal(await page.evaluate(()=>window.saved[0].stockCategory),'spare');
  await button('تعریف کالا').click();
  assert.equal(await category.inputValue(),'materials');
  await category.selectOption('consumable');assert.equal(await category.inputValue(),'consumable');
  await page.getByLabel('نوع کالا').selectOption('semi_finished');
  assert.equal(await category.inputValue(),'semi_finished');assert.ok(await category.isDisabled());
  assert.deepEqual(errors,[]);await page.close();console.log('PASS grouped policy and legacy material edit',width);
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
