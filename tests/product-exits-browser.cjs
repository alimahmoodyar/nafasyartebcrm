// Real React panels against intercepted local fixtures. Never connect to a company host.
const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {warehouseTarget} from './lib/warehouse-workspace';
 const workspace="warehouse-role:central",root=createRoot(document.querySelector('main'));
 window.renderRole=role=>{
 const admin=role==='admin',central=role!=='other';
 const user={isAdmin:admin,userId:admin?'admin':'keeper',assignedWorkspaces:[{id:workspace,centralDesk:central}],permissions:{read:[],write:[],eventStages:[],flowRoles:['inventory'],warehouses:['raw','finished','quarantine'],warehouseResponsibilities:[{warehouseId:'central',role:'inventory'}]}};
 const targetId=admin?warehouseTarget('flow','','warehouses'):role==='stock'?warehouseTarget('flow','','stock'):warehouseTarget('fulfillment','','dispatch');
 root.render(<WarehouseHub key={role} targetId={targetId} workspace={admin?'':workspace} user={user} demo={false} records={[]} onSaved={()=>{}} onOpen={()=>{}} onNavigate={()=>{}}/>)};
 window.renderRole('stock');`;
 const id=path.resolve('exitFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('exitFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'exitFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+'\n@source "../components/ui";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:890}});
  page.setDefaultTimeout(5500);
  const errors=[],writes=[],warehouse={id:'central',name:'انبار مرکزی',data:{name:'انبار مرکزی',warehouseType:'storage',active:true}},product='سوشیا ۵ لیتری',now='2026-12-27T06:00:00Z';
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200))});
  let rows=[];
  const data={warehouses:[warehouse],assignedWarehouses:[warehouse],entries:[0,1].map(i=>({item_id:'d'+i,kind:'product',name:product,itemCode:'SA5',unit:'دستگاه',warehouse:'finished',warehouseId:'central',warehouseName:warehouse.name,quantity:1000,available:1000-i*1000,reserved:i*1000,row:{id:'d'+i,kind:'device',data:{code:'P-0'+i}},quality:{usable:1000,pending:0,rejected:0}}))};
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),send=json=>route.fulfill({json});
   if(url.href==='http://127.0.0.1/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+css+'</style><main class="trace workspace-body warehouse-compact-pilot"></main></html>'});
   if(url.pathname==='/api/warehouse/stock')return send(data);
   if(url.pathname==='/api/warehouse/dispatch')return send({rows:[]});
   if(url.pathname==='/api/flow')return send({warehouses:[],entities:[],rows:[],roles:['inventory'],balances:[],canManageWarehouses:true});
   if(url.pathname==='/api/warehouse/product-exits'){
    if(url.searchParams.has('view'))return send({rows:[{id:'m',product,serial:'TR-1',from:'مرکزی',to:'دفتر',at:now,state:'pending'}]});
    if(route.request().method()==='POST'){
     const b=route.request().postDataJSON();writes.push(b);
     if(b.mode==='request')rows=[{id:'e',revision:1,data:{...b,warehouseName:warehouse.name,product,state:'pending',requestedBy:'انباردار',requestedAt:now}}];
     if(b.mode==='approve'){rows[0].revision++;rows[0].data.state='approved'}
     if(b.mode==='issue'){rows[0].data.state='issued';data.entries.shift()}
     return send({saved:true,state:rows[0].data.state});
    }
    return send({rows,warehouses:[warehouse]});
   }
   if(url.pathname==='/api/fulfillment/report')return send({rows:['in_transit','partial','closed','reserved'].map((status,i)=>({status,id:'s'+i,productName:product,orderCode:'ORDER-'+i,serials:['SALE-'+i],sources:[warehouse],destinationName:'مقصد آزمایشی',timeline:[],carrier:'راننده آزمایشی',dispatchDay:'2026-12-27'}))});
   if(url.pathname.endsWith('.woff2'))return route.fulfill({path:'public/fonts/Vazirmatn.woff2'});
   return route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const render=role=>page.evaluate(r=>window.renderRole(r),role);
  const shot=async label=>{
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),'page overflow '+label);
   if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,'exit-'+label+'-'+width+'.png'),fullPage:true});
  };
  try{
   await page.goto('http://127.0.0.1/');await page.addScriptTag({content:js});
   await page.getByLabel('نوع موجودی').selectOption('product');
   await page.getByText('موجودی فیزیکی',{exact:true}).waitFor();
   await button(/سریال‌ها/).click();
   await page.getByText('P-01').waitFor();
   const cells=await page.locator('.warehouse-stock__row .warehouse-stock__number').allTextContents();
   assert.deepEqual(cells,['۲','۱','۱']);
   assert.ok(await page.locator('.finished-balances').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'stock overflow');await shot('stock');
   await page.getByLabel('جست‌وجو با نام یا کد').fill('P-01');
   assert.deepEqual(await page.locator('.warehouse-stock__row .warehouse-stock__number').allTextContents(),['۱','۱','۰']);
   await page.getByLabel('نوع موجودی').selectOption('material');
   assert.equal(await page.getByText('رزرو فروش').count(),0);
   async function keeper(){
    await render('keeper');await page.getByLabel('دسته‌بندی').selectOption('product');
    await button(/خروج خاص/).click();await page.getByLabel('سریال دستگاه').waitFor();
   }
   await render('other');await page.getByLabel('دسته‌بندی').selectOption('product');
   assert.equal(await button(/خروج خاص/).count(),0);
   await keeper();
   await page.getByLabel('سریال دستگاه').fill('P-00');
   await page.getByLabel('تحویل‌گیرنده').fill('واحد آزمایش');
   await page.getByLabel('علت خروج').fill('مصرف داخلی');
   await shot('request');await button('درخواست مجوز خروج').click();
   await page.getByText('منتظر بررسی مدیر',{exact:true}).waitFor();
   assert.equal(await button('تأیید مجوز').count(),0);
   await render('admin');await button(/کنترل خروج محصولات/).click();
   await button('تأیید مجوز').waitFor();await shot('approve');
   await button('تأیید مجوز').click();
   await page.getByText('مجوز صادر شد',{exact:true}).waitFor();
   await button('موجودی انبار').click();await page.getByText('موجودی فیزیکی',{exact:true}).waitFor();
   await button('در مسیر').click();await page.getByText('SALE-0').waitFor();await page.getByText('TR-1').waitFor();
   assert.equal(await page.getByText('SALE-2').count(),0);await shot('transit');
   await button('مغایرت‌ها').click();await page.getByText('SALE-1').waitFor();assert.equal(await page.getByText('SALE-0').count(),0);
   await button('سوابق خروج').click();await page.getByText('SALE-2').waitFor();assert.equal(await page.getByText('SALE-3').count(),0);
   await keeper();await page.getByLabel('سریال روی بدنه').fill('P-00');
   await page.getByLabel('شماره رسید تحویل').fill('R-123');await button('ثبت خروج یک دستگاه').click();assert.equal(writes.length,2);
   await page.getByLabel(/تحویل به واحد آزمایش/).check();await shot('issue');await button('ثبت خروج یک دستگاه').click();
   await page.getByText(/یک دستگاه از موجودی کم شد/).waitFor();
   assert.deepEqual(writes.map(x=>x.mode),['request','approve','issue']);assert.equal(writes[2].revision,2);assert.equal(writes[2].warehouseId,'central');
   assert.deepEqual(errors,[]);console.log('PASS warehouse hub, stock, keeper request, admin decision, transit, discrepancies, history, receipt',width);
   await render('stock');await page.getByLabel('نوع موجودی').selectOption('product');await page.getByText('موجودی فیزیکی',{exact:true}).waitFor();
   await page.waitForFunction(()=>document.querySelector('.warehouse-stock__row .warehouse-stock__number')?.textContent==='۱');
   assert.deepEqual(await page.locator('.warehouse-stock__row .warehouse-stock__number').allTextContents(),['۱','۱','۰']);
  }catch(e){console.error((await page.locator('body').innerText()).slice(0,540));throw e}
  await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack).slice(0,1100));process.exitCode=1});
