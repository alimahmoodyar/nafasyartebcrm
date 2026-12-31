// Render the warehouse packing dialog with synthetic stock only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 import {FulfillmentPanel} from './components/trace/fulfillment-panel';
 createRoot(document.querySelector('main')).render(<LayoutAccountProvider accountId="fixture" onBack={()=>{}}>
 <FulfillmentPanel embedded initialTab="dispatch" demo={false} dispatchOrderId="order" onSaved={()=>{}}/>
 </LayoutAccountProvider>);`;
 const id=process.cwd()+'/quantityFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.SALES_CSS_DIR||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],page=await browser.newPage();page.setDefaultTimeout(7500);
 let legacy=false,posted=null,scenario='complete';
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:html});
  if(url.pathname==='/fixture.js')return r.fulfill({contentType:'application/javascript',body:js});
  if(url.pathname!=='/api/fulfillment')return r.fulfill({json:{}});
  if(req.method()==='POST'){posted=req.postDataJSON();return r.fulfill({json:{saved:true}})}
  const ids=['55000001','55000002','55000003','55000004','55000005','55000006','55000007','55000008',
   ...Array.from({length:300},(_,i)=>String(78100000+i)),'00001234','99001234'];
  const companySender=scenario==='absent'?undefined:{name:'نفس‌یار طب',province:'تهران',city:'پرند',address:'انبار نمونه، واحد ارسال',phone:scenario==='partial'?'':'02111111111',contactName:'رابط نمونه',mobile:'09121111111'};
  const snapshot={companySender,roles:{inventory:true},warehouses:[{id:'w',name:'انبار مرجع پرند',canReceive:true}],orders:[],handoffs:[],
   rows:[{kind:'product',id:'p',data:{name:'سوشیا ۵ لیتری',packageCapacity:2}},...ids.map((id,i)=>({kind:'device',id,data:{code:id,model:'SA5',product:i===4?'other':'p'}}))],
   builds:ids.map((id,i)=>({id,data:{warehouseId:i===5?'elsewhere':'w',state:i===6||legacy&&i<3?'reserved':'finished',saleId:i===6?'other':legacy&&i<3?'sale':null,latestQc:{verdict:i===7?'fail':'pass'}}})),
   sales:[{id:'sale',data:{state:'reserved',count:3,productId:'p',salesOrderId:'order',recipient:{name:'مشتری آزمایشی',province:legacy?'':'تهران',city:'تهران',phone:'۰۹۱۲',address:'تهران'},deviceIds:legacy?ids.slice(0,3):[],...legacy?{}:{quantityHolds:scenario==='multiple'?[{id:'w',count:1},{id:'x',count:2}]:[{id:'w',count:3}]}}}]};
  return r.fulfill({json:snapshot});
 });
 try{
 for(const width of [1366,390]){
  legacy=width===390;posted=null;
  await page.setViewportSize({width,height:width===390?844:900});
  await page.goto('http://localhost/pack');
  await page.locator('button[data-pair-open="fulfillment-panel:e39c3e3927a2"]').click();
  const dialog=page.getByRole('dialog'),scan=dialog.getByRole('searchbox',{name:'جست‌وجو یا اسکن سریال کارتن'});
  const list=dialog.locator('section.flow-card').filter({has:page.getByRole('searchbox')}),choices=list.locator('label.flow-check');
  const submit=dialog.getByText('تأیید و ثبت',{exact:true});
  await scan.waitFor();
  assert.equal(await dialog.locator('input[type=checkbox]:checked').count(),0);
  assert.ok(await submit.isDisabled());
  const enter=async v=>{await scan.fill(v);await scan.press('Enter')};
  assert.equal(await choices.count(),306);
  for(const n of [5,6,7,8]){
   await scan.fill('5500000'+n);
   assert.equal(await choices.count(),0);
   await list.getByText(/پیدا نشد/).waitFor();
   await scan.press('Enter');await dialog.getByText(/در فهرست این حواله نیست/).waitFor();
  }
  await scan.fill('۱۲۳۴');
  assert.deepEqual(await choices.allTextContents(),['00001234','99001234']);
  await scan.press('Enter');
  assert.ok(await list.getByRole('button',{name:'افزودن سریال اسکن‌شده'}).isDisabled());
  assert.equal(await list.getByRole('alert').count(),0);
  assert.equal(await list.locator(':checked').count(),0);
  await choices.first().click();
  await scan.fill('٠٠٠٠١٢٣٤');
  assert.equal(await choices.count(),1);
  assert.ok(await choices.first().locator('input').isChecked());
  await choices.first().click();
  await scan.fill('٧٨١٠٠٢٩٩');
  assert.deepEqual(await choices.allTextContents(),['78100299']);
  assert.equal(posted,null);
  await enter('55000004');await enter('55000004');await dialog.getByText(/قبلاً علامت/).waitFor();
  await scan.fill('۰۰۰۰۰۲');
  await scan.press('Enter');
  assert.deepEqual(await choices.allTextContents(),['55000002']);
  await dialog.getByText('انتخاب شده 1 از 3 دستگاه').waitFor();
  await dialog.evaluate(e=>{e.scrollTop=0});
  await page.screenshot({path:path.join(process.env.TEMP,'packing-search-'+width+'.png')});
  await choices.first().click();
  await scan.fill('55000003');
  await choices.first().click();
  await dialog.getByText('انتخاب شده 3 از 3 دستگاه').waitFor();
  await scan.fill('55000001');
  assert.ok(await choices.first().locator('input').isDisabled());
  await scan.fill('');
  assert.equal(await choices.count(),306);
  assert.equal(await list.locator(':checked').count(),3);
  assert.equal(posted,null);
  assert.ok(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await dialog.evaluate(e=>{e.scrollTop=0});
  await page.screenshot({path:path.join(process.env.TEMP,'packing-'+width+'.png')});
  const sender=dialog.locator('section.flow-card').filter({has:page.getByRole('heading',{name:/فرستنده/})});
  const summary=await sender.innerText();
  for(const v of ['رابط نمونه','09121111111','02111111111','پرند','تهران'])assert.ok(summary.includes(v));
  const province=dialog.getByLabel('استان گیرنده'),city=dialog.getByLabel('شهر گیرنده');
  assert.equal(await province.inputValue(),legacy?'':'تهران');
  assert.equal(await city.inputValue(),'تهران');
  await province.fill('هرمزگان');await city.fill('بندرعباس');
  await sender.evaluate(e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:path.join(process.env.TEMP,'sender-'+width+'.png')});
  await sender.getByRole('button',{name:'ویرایش برای همین ارسال'}).click();
  const liaison=sender.getByLabel('نام رابط باربری');
  assert.equal(await liaison.inputValue(),'رابط نمونه');
  await liaison.fill('سارا نمونه');
  assert.equal(await sender.getByLabel('استان فرستنده').inputValue(),'تهران');
  await sender.getByLabel('استان فرستنده').fill('البرز');
  await sender.getByLabel('شهر فرستنده').fill('کرج');
  assert.equal(await sender.getByLabel('نام فرستنده').inputValue(),'نفس‌یار طب');
  assert.equal(await sender.getByLabel('موبایل رابط باربری').inputValue(),'09121111111');
  if(legacy)await sender.getByLabel('موبایل رابط باربری').fill('09122222222');
  assert.ok(await sender.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  for(const [label,value] of [['نام فرستنده','انبار'],['تلفن فرستنده','02133333333'],['نشانی فرستنده','انبار مرکزی']])await dialog.getByLabel(label).fill(value);
  await dialog.getByText(/محتویات بسته‌ها را/).click();
  await submit.click();await dialog.waitFor({state:'hidden'});
  assert.deepEqual(posted.deviceIds,['55000004','55000002','55000003']);assert.equal(posted.confirmed,true);
  assert.equal(posted.senderMobile,legacy?'09122222222':'09121111111');
  assert.equal(posted.senderProvince,'البرز');assert.equal(posted.senderCity,'کرج');
  assert.equal(posted.recipientProvince,'هرمزگان');assert.equal(posted.recipientCity,'بندرعباس');
  assert.equal(posted.senderPhone,'02133333333');
  assert.equal(posted.senderContactName,'سارا نمونه');
  console.log('PASS warehouse packing',width,legacy?'legacy':'quantity');
 }
 legacy=false;
 for(scenario of ['absent','partial','multiple']){
  await page.goto('http://localhost/pack');
  await page.locator('button[data-pair-open="fulfillment-panel:e39c3e3927a2"]').click();
  const dialog=page.getByRole('dialog');
  if(scenario==='multiple'){
   await dialog.getByText(/نام انبار مبدأ هر کارتن/).waitFor();
   await dialog.getByRole('button',{name:'ویرایش برای همین ارسال'}).click();
  }
  assert.equal(await dialog.getByLabel('نام فرستنده').inputValue(),scenario==='absent'?'':'نفس‌یار طب');
  assert.equal(await dialog.getByLabel('موبایل رابط باربری').inputValue(),scenario==='absent'?'':'09121111111');
 }
 console.log('PASS missing, partial and multiple warehouse sender fallback');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
