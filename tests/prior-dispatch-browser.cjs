const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
module.exports=async({keeper,admin,rep,finance,other,old,recent,request,context,fulfillment,sales,entity,day,count,debt})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 import {SalesPanel} from './components/trace/sales-panel';
 import {FulfillmentPanel} from './components/trace/fulfillment-panel';
 import {ProductExits} from './components/trace/product-exits';
 const [who,order]=location.pathname.slice(1).split('/');
 createRoot(document.querySelector('main')).render(<LayoutAccountProvider accountId="fixture" onBack={()=>{}}>
 {who==='warehouse'?<FulfillmentPanel embedded initialTab="dispatch" demo={false} dispatchOrderId={order} onSaved={()=>{}}/>:
 who==='admin'?<ProductExits user={{isAdmin:true}} onSaved={()=>{}}/>:
 <SalesPanel demo={false} targetId={who==='finance'?'sales-view:orders':'rep-orders'} onNavigate={()=>{}}/>}
 </LayoutAccountProvider>);`;
 const id=process.cwd()+'/agreementFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.SALES_CSS_DIR||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],page=await browser.newPage();page.setDefaultTimeout(7500);

 const dirOut=fs.mkdtempSync(path.join(require('os').tmpdir(),'prior-qa-'));console.log('evidence',dirOut);
 let user,size,routeName;
 page.on('pageerror',e=>{errors.push(e.message);console.log('page error',e.message)});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!=='https://test.local')return route.abort();
  if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:html});
  if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
  const handler=url.pathname==='/api/fulfillment'?fulfillment:url.pathname==='/api/sales'?sales:null;
  if(!handler)return route.fulfill({json:{photos:[],accounts:[],rows:[],warehouses:[]}});
  const response=await context.run(user,()=>handler[req.method()](request(url.pathname+url.search,req.postDataJSON()||undefined)));
  const json=await response.json();
  if(!response.ok)console.error('API',response.status,json.error);
  return route.fulfill({status:response.status,json});
 });
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 const field=page.locator('.prior-form').first();
 const snapshot=async(label,area=field)=>{
  await area.scrollIntoViewIfNeeded();
  await area.screenshot({path:path.join(dirOut,size+'-'+label+'.png')});
  const overflow=await area.evaluate(el=>({content:el.scrollWidth-el.clientWidth,body:document.body.scrollWidth-innerWidth,
   left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right-innerWidth}));
  console.log(size,label,overflow);
  assert.ok(overflow.content<=2&&overflow.body<=2&&overflow.left>=-1&&overflow.right<=1,JSON.stringify(overflow));
 };
 const visit=async(who,route)=>{user=who;routeName=route;await page.goto('https://test.local/'+route)};
 try{
 const reverse=process.argv.includes('--reverse');
 for(const [width,height,order,input] of [[reverse?390:1440,reverse?844:920,'order-A',old],[reverse?1440:390,reverse?920:844,'order-B',recent]]){
  size=String(width);await page.setViewportSize({width,height});
  const initial=await debt();
  await visit(keeper,'warehouse/'+order);
  await button('ثبت خروج قبلی').click();
  await field.locator('textarea').first().fill(input.serials.join('\n'));
  const jalali=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Tehran'});
  await field.locator('input').first().fill(jalali.format(new Date(input.day+'T12:00:00Z')));
  await field.locator('input').nth(2).fill(input.reference);
  await field.locator('textarea').last().fill(input.reason);
  await snapshot('keeper');
  await button('بررسی سریال‌ها').click();
  await field.locator('.prior-impact').waitFor();
  await snapshot('preview');
  assert.ok(await button('ارسال برای بررسی مدیر').isDisabled());
  await field.getByRole('checkbox').check();
  await button('ارسال برای بررسی مدیر').click();
  await page.getByText(/در انتظار بررسی مدیر/).first().waitFor();
  await visit(admin,'admin');
  await page.getByRole('button',{name:/کنترل خروج محصولات/}).click();
  await field.waitFor();
  if(order==='order-A'){
   await field.locator('select').selectOption('excluded');
   await field.locator('input:not([type=checkbox])').first().fill('سند تطبیق نمونه');
  }
  for(const check of await field.getByRole('checkbox').all())await check.check();
  await snapshot('admin');
  await button('تأیید خروج و ارجاع به نماینده').click();
  await page.getByText(/در انتظار تأیید دریافت نماینده/).first().waitFor();
  assert.equal(await debt(),initial);
  await visit(finance,'finance');
  const pending=page.getByText('خروج قبلی · در انتظار تأیید نمایندهٔ مقصد',{exact:true}).first();
  await pending.waitFor();assert.equal(await field.count(),0);
  await snapshot('finance',pending.locator('..'));
  await visit(other,'other');
  await page.getByText('سفارش بازی ندارید.',{exact:true}).waitFor();assert.equal(await field.count(),0);
  await visit(rep,'rep');
  await page.locator('summary.rep-order-overview').filter({hasText:'SO-TEST-'+order.slice(-1)}).click();
  await field.waitFor();
  assert.ok(await button('تأیید دریافت سریال‌ها').isDisabled());
  for(const sn of input.serials)await field.getByLabel(sn).check();
  await field.getByRole('checkbox').last().check();
  await snapshot('rep');
  await button('تأیید دریافت سریال‌ها').click();
  await page.getByText(/دریافت خروج قبلی تأیید شد/).first().waitFor({state:'attached',timeout:1200}).catch(()=>{});
  assert.equal(entity(input.saleId).data.state,'delivered');
  assert.equal(await debt(),String(Number(initial)+input.serials.length*1000000));
  await visit(finance,'finance');
  const complete=page.getByText(/دریافت خروج قبلی تأیید شد/).first();
  await complete.waitFor();await snapshot('finance-after',complete.locator('..'));
  console.log('PASS UI',width,order);
 }
 assert.deepEqual(errors,[]);
 }catch(e){console.error('failure',routeName,(await page.locator('body').innerText()).slice(0,830));throw e}
 finally{await browser.close()}
};
