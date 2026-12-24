// Isolated keeper UI with fixture labels. No server writes.
const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {WarehouseStockPanel} from './components/trace/warehouse-stock-panel';
 const user={userId:'local:keeper',permissions:{flowRoles:['inventory'],warehouses:['finished'],warehouseResponsibilities:[{warehouseId:'central',role:'inventory'}]}};
 createRoot(document.querySelector('main')).render(<WarehouseStockPanel finishedOnly workspace="warehouse-role:central" user={user} demo={false} onOpen={()=>{}}/>);`;
 const items=[{"id":"product:30100012","name":"سوشیا 5 لیتری","code":"30100012"},{"id":"product:PRD-1001","name":"سوشیا 10 لیتری","code":"PRD-1001"},{"id":"product:PRD-1003","name":"اورفلو","code":"PRD-1003"},{"id":"product:PRD-1004","name":"ساکشن رومیزی","code":"PRD-1004"}];
 items.push({id:'extra',name:'سوشیا ۶ لیتری',code:'PRD-1002'});
 const id=path.resolve('openingFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('openingFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'openingFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+'\n@source "../components/ui";\n@source "../components/trace/period-opening.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:890}});
  page.setDefaultTimeout(6000);
  let sent=[],enabled=true;
  const unexpected=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.href==='http://127.0.0.1/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+css+'</style><main></main></html>'});
   if(url.pathname==='/api/warehouse/stock'){
    if(url.searchParams.has('serials')){
     const issues=url.searchParams.get('serials').split(',').flatMap(sn=>sn==='000001'?[{sn,reason:'issued'}]:sent.slice(1).some(b=>b.serials.includes(sn))?[{sn,reason:'existing'}]:[]);
     return route.fulfill({json:{issues}});
    }
    if(url.searchParams.has('opening'))return route.fulfill({json:{recent:[],items:items.filter(i=>i.name.includes(url.searchParams.get('query')||''))}});
    return route.fulfill({json:{entries:[],warehouses:[],assignedWarehouses:[{id:'central',name:'انبار مرکزی'}],
     openingWarehouses:enabled?[{id:'central',name:'انبار مرکزی',revision:2,finishedOpening:true}]:[]}});
   }
   if(url.pathname==='/api/flow'){
    sent.push(route.request().postDataJSON());
    if(sent.length===1)return route.fulfill({status:409,json:{error:'این سریال سابقه دارد.'}});
    return route.fulfill({json:{saved:true}});
   }
   if(url.pathname.endsWith('.woff2'))return route.fulfill({path:'public/fonts/Vazirmatn.woff2'});
   return route.abort();
  });
  const start=async()=>{await page.goto('http://127.0.0.1/');await page.addScriptTag({content:js})};
  await start();
  const panel=page.locator('details').first(),button=s=>page.getByRole('button',{name:s,exact:true});
  async function shot(stage){
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.QA_IMAGES)await panel.screenshot({path:path.join(process.env.QA_IMAGES,'opening-'+stage+'-'+width+'.png')});
  }
  await page.getByText('ثبت موجودی آغازین محصول نهایی',{exact:true}).click();
  const field=i=>page.getByLabel('سریال '+i.toLocaleString('fa-IR'),{exact:true});
  for(const [index,item] of items.entries()){
   await button('مدل محصول').click();
   await page.getByText(items[4].name,{exact:true}).waitFor();
   if(index===0){
    await shot('models');
    await page.getByLabel('جست‌وجوی مدل').fill('سوشیا');
    await page.getByText('اورفلو',{exact:true}).waitFor({state:'hidden'});
   }
   await page.getByText(item.name,{exact:true}).click();
   if(index===0){
    await field(1).fill('۰۰۰۰۰۱');
    await button('بررسی ثبت').click();await page.getByText(/هم‌نفس صادر کرده/).waitFor();
    await field(1).fill('00123');await field(1).press('Enter');
    await field(2).fill('۰۰۱۲۳');
    assert.ok(await button('بررسی ثبت').isDisabled());
    await button('حذف سریال ۲').click();
   }else{
    await field(1).fill('۰۰۱۲۳۴');await button('بررسی ثبت').click();
    await page.getByText(/قبلاً ثبت شده/).waitFor();
   }
   const serials=['00'+(1234+index*3),'00'+(1235+index*3),'00'+(1236+index*3)];
   if(index===0){
    await field(1).fill('۰۰۱۲۳۴');await button('افزودن سریال').click();
    await field(2).fill(serials[1]);await field(2).press('Enter');
    await field(3).fill(serials[2]);await shot('enter');
   }else await field(1).evaluate((el,v)=>{
    const data=new DataTransfer();data.setData('text',v.join('\n'));
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
   },serials);
   await button('بررسی ثبت').click();await page.getByText(serials[0],{exact:true}).waitFor();
   if(!index){
    assert.equal(sent.length,0);await shot('preview');
    await button('ویرایش').click();await button('بررسی ثبت').click();
    await button('تأیید و ثبت نهایی').click();await page.getByText('این سریال سابقه دارد.').waitFor();
   }
   await button('تأیید و ثبت نهایی').click();
   await page.getByText(/در انبار مرکزی ثبت شد/).waitFor();
   assert.deepEqual(sent.at(-1).serials,serials);
   assert.equal(sent.at(-1).itemId,item.id);assert.equal(sent.at(-1).finishedOpening,true);
   assert.equal(sent.at(-1).location,undefined);
   await button('ثبت نوبت بعدی').click();
   await page.getByText('نوبت '+(index+2).toLocaleString('fa-IR')+' در این صفحه').waitFor();
  }
  assert.equal(sent[0].id,sent[1].id);
  enabled=false;await start();await page.getByText('موجودی انبار مرکزی',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('ثبت موجودی آغازین محصول نهایی').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS keeper, five models, search, repeat batches, paste, issued serials, edit, duplicate digits, group preview, retry, no address, disabled store',width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
