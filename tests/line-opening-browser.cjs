// Isolated keeper UI with fixture labels. No server writes.
const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {RoutineProductionPanel} from './components/trace/routine-production-panel';
 import {WorkerCustodyPanel} from './components/trace/worker-custody-panel';
 import {WarehouseHistoryPanel} from './components/trace/warehouse-history-panel';
 import {WarehouseStockPanel} from './components/trace/warehouse-stock-panel';
 const user={userId:'local:keeper',permissions:{flowRoles:['inventory'],warehouses:['line'],warehouseResponsibilities:[{warehouseId:'line',role:'inventory'}]}};
 function Stock(){const [code,setCode]=React.useState('');return code?<WarehouseHistoryPanel workspace="warehouse-role:line" demo={false} initial={{code}}/>:<WarehouseStockPanel lineOnly workspace="warehouse-role:line" user={user} demo={false} onHistory={g=>setCode(g.itemCode)} onOpen={()=>{}}/>;}
 const central={userId:'local:central',permissions:{flowRoles:['inventory'],warehouses:['raw','finished'],warehouseResponsibilities:[{warehouseId:'central',role:'inventory'}]}};
 createRoot(document.querySelector('main')).render(location.hash==='#central'?<WarehouseStockPanel workspace="warehouse-role:central" user={central} demo={false} onOpen={()=>{}}/>:location.hash==='#history'?<Stock/>:location.hash==='#quality'?<RoutineProductionPanel targetId="inbox"/>:location.hash==='#receipt'?<WorkerCustodyPanel lineSection="outputs"/>:<WarehouseStockPanel lineOnly workspace="warehouse-role:line" user={user} demo={false} onOpen={()=>{}}/>);`;
 const items=[{id:'material:101',name:'کمپرسور',code:'101',unit:'عدد'},{id:'material:102',name:'شیر برقی',code:'102',unit:'عدد'}];
 const devices=['سوشیا ۱۰ لیتری','سوشیا ۵ لیتری','اورفلو'].map((name,i)=>({name,serial:'00004'+i,model:'',jobId:i+1,recordedAt:100,productId:'model'+i,templateId:'qc'}));
 const id=path.resolve('openingFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('openingFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'openingFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+'\n@source "../components/ui";\n@source "../components/trace/period-opening.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+fs.readFileSync('components/trace/material-thumbnail.css','utf8')+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:890}});
  page.setDefaultTimeout(6000);
  let sent=[],enabled=true;
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(['/api/material-photos','/api/product-photos'].includes(url.pathname))return require('./opening-photos.cjs').servePhoto(route,url);
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+css+'</style><main></main></html>'});
   const item={id:'batch:101-A',code:'101-A',name:'کمپرسور',unit:'عدد',itemCode:'101',originLabel:'موجودی آغازین خط',quantity:5000};
   if(url.pathname==='/api/warehouse/history'){
    const movements=[{id:'doc-01',at:'2026-01-01T10:00:00Z',from:'—',to:'خط',quantity:5000,label:'موجودی آغازین خط تولید',warehouses:'انبار خط تولید پرند'}];
    return route.fulfill({json:{items:[{...item,movements}]}});
   }
   if(url.pathname==='/api/warehouse/stock'){
    if(url.searchParams.has('previewSerial'))return route.fulfill({json:{signature:'example',version:2,materials:[{name:'شیر برقی',unit:'عدد',code:'102-050101-001',batchId:'x',quantity:2000}]}});
    if(url.searchParams.has('lineSession')){
     const started=sent.length>0;
     const decisions=sent.flatMap(s=>s.decisions||[]);
     const posted=sent.flatMap(s=>(s.parts||[]).map(p=>({...p,itemId:p.id,name:p.id,quantity:1000,held:0,nc:0})));
     const rows=devices.map(r=>{
      const d=decisions.find(d=>d.serial===r.serial);
      return {...r,state:d?d.complete||sent.some(s=>s.lineAction==='complete')?'assembled':'awaiting_line_assembly':null,nonconforming:d?.blocked};
     });
     const next=url.searchParams.get('after');
     return route.fulfill({json:{started,posted,editable:true,serials:next?rows.slice(2):rows.slice(0,2),more:!next}});
    }
    if(url.searchParams.has('semiBom'))return route.fulfill({json:{version:2,lines:[{name:'شیر برقی',unit:'عدد',quantity:2}]}});
    if(url.searchParams.get('partType')==='semi')return route.fulfill({json:{items:[{name:'مجموعه شیر',code:'201',kind:'semi_finished',revision:2,unit:'عدد',id:'material:201'}]}});
    if(url.searchParams.has('opening'))return route.fulfill({json:{recent:[],items:items.filter(i=>i.name.includes(url.searchParams.get('query')||''))}});
    return route.fulfill({json:{entries:enabled?[]:[{...item,item_id:item.id,kind:'material',warehouse:'line',warehouseId:'line',warehouseName:'انبار خط تولید پرند',row:{id:item.id,data:item},quality:{usable:5000,pending:0,rejected:0}}],warehouses:[],assignedWarehouses:[{id:'line',name:'انبار خط تولید پرند'}],
     openingWarehouses:enabled?[{id:'line',name:'انبار خط تولید پرند',revision:2,lineSession:true,line:true}]:[]}});
   }
   if(url.pathname==='/api/project-work')return route.fulfill({json:{projects:[],foreman:true}});
   if(url.pathname==='/api/routine-production'){
    if(route.request().method()==='POST'){
     sent.push(route.request().postDataJSON());return route.fulfill({json:{saved:true}});
    }
    return route.fulfill({json:{roles:{staff:true,quality:true},jobs:[],lots:[],routes:[],plans:[],line:[],members:[],qualityMembers:[],
      openingReviews:sent.length===4?[{id:'review1',revision:1,warehouse:'پرند',name:'مجموعه شیر',lot:'201-14051002-002',pending:2000,unit:'عدد'}]:[]}});
   }
   if(url.pathname==='/api/worker-inventory'){
    if(route.request().method()==='POST'){
     sent.push(route.request().postDataJSON());
     return route.fulfill({json:{saved:true}});
    }
    const builds=[{id:'device:000042',serial:'000042',revision:4,data:{productName:'اورفلو',origin:'line_opening',packagedAt:'fixture',latestQc:{verdict:'pass'},state:'assembled'}}];
    return route.fulfill({json:{builds,stock:[],positions:[],outputs:[],scrapTransfers:[],scrapWarehouses:[],nonconforming:[],lineReturns:[]}});
   }
   if(url.pathname==='/api/flow'){
    sent.push(route.request().postDataJSON());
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
  await page.getByText('موجودی اولیه و سریال‌های خط',{exact:true}).click();
  await page.getByText('000042',{exact:true}).waitFor();
  const tab=s=>page.getByRole('button',{name:new RegExp('^'+s+' ·')});
  const search=page.getByPlaceholder('حداقل دو حرف یا رقم');
  const confirm=button('تأیید نهایی');
  await tab('کالا').click();
  for(const p of items){
   await search.fill(p.name);
   const add=page.getByRole('button',{name:new RegExp('^'+p.name)}).first();
   await add.waitFor();
   if(p.code==='101')await require('./opening-photos.cjs').zoom(page,p.name,p.id,true);
   await add.click();
  }
  await page.getByLabel('کل شمارش').first().fill('۹');
  await page.getByLabel('نامنطبق',{exact:true}).first().fill('۱۰');
  assert.ok(await button('تأیید ردیف').first().isDisabled());
  await button('همه نامنطبق').first().click();
  await require('./opening-photos.cjs').zoom(page,items[0].name,items[0].id);
  assert.equal(await button('بزرگ‌نمایی عکس شیر برقی').count(),0);
  await shot('line-draft');
  await button('تأیید ردیف').first().click();
  await button('بازگشت به فرم').click();assert.equal(sent.length,0);
  await button('تأیید ردیف').first().click();await confirm.click();
  await page.getByText('۱ ردیف ثبت‌شده',{exact:true}).waitFor();
  assert.equal(sent[0].parts[0].nc,'۹');assert.equal(sent[0].decisions.length,0);
  assert.equal(await button('تأیید ردیف').count(),1,await panel.innerText());
  await page.getByLabel('کل شمارش').fill('۲۰');
  await tab('نیمه‌آماده').click();await search.fill('مجموعه');
  await page.getByRole('button',{name:/^مجموعه شیر/}).first().click();
  await page.getByLabel('کل شمارش').fill('۱۲');await page.getByLabel('منتظر کیفیت',{exact:true}).fill('۲');
  await page.getByLabel('نامنطبق',{exact:true}).fill('۱');
  await require('./opening-photos.cjs').zoom(page,'مجموعه شیر','material:201');
  await button('اجزای BOM').click();await page.getByText(/اجزای هر واحد/).waitFor();
  await shot('line-semi');
  await tab('محصول نهایی').click();
  await require('./opening-photos.cjs').zoom(page,devices[0].name,devices[0].productId);
  await button('تولید کامل').first().click();await page.getByLabel('نامنطبق',{exact:true}).check();
  await button('تولید کامل').nth(1).click();
  await page.getByLabel(/همهٔ ردیف/).check();
  await page.getByRole('button',{name:/مرور گروهی/}).click();assert.ok(await confirm.isDisabled());
  await button('حذف از انتخاب').last().click();assert.ok(await confirm.isEnabled());
  await button('بازگشت به فرم').click();
  await button('تولید نشده').nth(2).click();
  await shot('line-form');
  devices[2].recordedAt++;
  const refreshed=page.waitForResponse(r=>r.url().includes('after=000041'));
  await button('تازه‌سازی فهرست').click();await refreshed;
  await page.getByText('وضعیت تولید را انتخاب کنید.').waitFor();
  await button('تولید نشده').nth(2).click();
  await page.getByLabel(/همهٔ ردیف/).check();
  await tab('نامنطبق‌ها').click();assert.equal(await button('مرور ردیف').count(),2);
  await tab('محصول نهایی').click();await page.getByRole('button',{name:/مرور گروهی/}).click();
  await require('./opening-photos.cjs').zoom(page,items[0].name,items[0].id);
  await shot('line-review');await confirm.click();await button('بررسی مصرف و ثبت تولید').click();
  assert.deepEqual(sent[1].decisions.map(d=>d.complete),[true,true,false]);
  assert.ok(sent[1].decisions[0].blocked);assert.equal(sent[1].parts[1].nc,'');
  assert.equal(sent[1].parts[0].held,'۲');assert.equal(sent[1].lineAction,'post_rows');
  const apply=button('تأیید تولید و کسر قطعات');
  await apply.waitFor();await shot('line-preview');await button('انصراف').click();
  assert.equal(sent.length,2);await button('بررسی مصرف و ثبت تولید').click();await apply.click();
  await page.getByText('مصرف ثبت و دستگاه به کنترل کیفیت ارجاع شد.').waitFor();
  assert.equal(sent[2].lineAction,'complete');assert.equal(sent[2].serial,'000042');
  assert.equal(sent[2].signature,'example');
  enabled=false;await start();await page.getByRole('heading',{name:'موجودی خط'}).waitFor();
  assert.equal(await page.getByText('موجودی اولیه و سریال‌های خط').count(),0);
  await page.goto('about:blank');await page.goto('http://127.0.0.1/#receipt');await page.addScriptTag({content:js});
  await button('اسکن و تأیید دریافت انبار خط').click();
  await page.getByLabel('اسکن بارکد / سریال').fill('000042');
  await button('تأیید و ثبت').click();assert.equal(sent.length,3);
  await page.getByRole('checkbox').check();
  if(process.env.QA_IMAGES)await page.getByRole('dialog').screenshot({path:path.join(process.env.QA_IMAGES,'opening-line-receipt-'+width+'.png')});
  await button('تأیید و ثبت').click();await page.getByText('ثبت و گردش موجودی انجام شد.').waitFor();
  assert.ok(sent[3].labelVerified);assert.equal(sent[3].scannedCode,'000042');
  await page.goto('about:blank');await page.goto('http://127.0.0.1/#quality');await page.addScriptTag({content:js});
  await button('ثبت نتیجهٔ بررسی').click();const modal=page.getByRole('dialog');
  await modal.getByLabel('مقدار بررسی‌شده').fill('۱');
  await modal.getByRole('combobox').selectOption('pass');
  await modal.getByLabel('شماره / مرجع کنترل کیفیت').fill('QC-01');
  await modal.locator('textarea').fill('تأیید آزمایشی');
  if(process.env.QA_IMAGES)await modal.screenshot({path:path.join(process.env.QA_IMAGES,'opening-semi-qc-'+width+'.png')});
  await button('تأیید و ثبت').click();await page.getByText(/ثبت شد. گزارش کار/).waitFor();
  assert.equal(sent[4].quantity,1000);assert.equal(sent[4].mode,'opening_quality');
  await page.goto('about:blank');await page.goto('http://127.0.0.1/#history');await page.addScriptTag({content:js});
  await page.getByRole('button',{name:/بچ‌ها/}).click();
  await page.getByText('موجودی آغازین خط',{exact:true}).waitFor();
  await button('گردش کالا کمپرسور').click();await button('گردش').click();
  await page.getByText('منشأ · موجودی آغازین خط').waitFor();
  await page.getByText('موجودی آغازین خط تولید',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,'opening-history-'+width+'.png')});
  assert.deepEqual(errors,[]);
  console.log('PASS line keeper form, catalog, paging, editing, row & group validation, nonconforming, BOM confirmation, disabled store',width);
  await page.close();
  await require('./central-opening-browser.cjs')({browser,width,js,css,items});
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
