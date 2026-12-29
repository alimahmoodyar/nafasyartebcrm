// Browser fixture for node tests/partner-order-flow.cjs --agreement --browser
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
module.exports=async({sales,context,request,staff,manager,finance,rep,keys,entity})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 import {SalesPanel} from './components/trace/sales-panel';
 createRoot(document.querySelector('main')).render(<LayoutAccountProvider accountId="fixture" onBack={()=>{}}>
 <SalesPanel demo={false} targetId={location.pathname.slice(1)} onNavigate={()=>{}}/>
 </LayoutAccountProvider>);`;
 const id=process.cwd()+'/agreementFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.SALES_CSS_DIR||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],page=await browser.newPage();page.setDefaultTimeout(7500);
 let person,posts=0;
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:html});
  if(url.pathname==='/fixture.js')return r.fulfill({contentType:'text/javascript',body:js});
  if(url.pathname!=='/api/sales')return r.fulfill({json:{photos:[],accounts:[]}});
  if(req.method()==='POST')posts++;
  const response=await context.run(person,()=>sales[req.method()](request(url.pathname+url.search,req.postDataJSON()||undefined)));
  await r.fulfill({status:response.status,json:await response.json()});
 });
 const confirm=page.getByRole('button',{name:'تأیید توافق با مشتری',exact:true});
 async function visit(who){
  person=who;await page.goto('https://local.test/'+(who===rep?'rep-orders':'sales-view:orders'));
  await page.locator('.partner-flow article').first().waitFor();
 }
 try{
  for(const [i,width] of [1280,390].entries()){
   await page.setViewportSize({width,height:900});
   for(const role of [manager,finance,rep]){
    await visit(role);assert.equal(await confirm.count(),0);
    if(role===rep)assert.ok(await page.getByText('مشاهده قیمت و شرایط روز',{exact:true}).count());
   }
   await visit(staff);assert.equal(await confirm.count(),9-i);
   const item=page.locator('.partner-flow article').filter({hasText:entity(keys[i]).data.code});
   const button=item.getByRole('button',{name:'تأیید توافق با مشتری',exact:true});
   await button.scrollIntoViewIfNeeded();
   if(process.env.AGREEMENT_SHOTS)await item.screenshot({path:path.join(process.env.AGREEMENT_SHOTS,'card'+width+'.png')});
   assert.ok(await item.evaluate(el=>el.scrollWidth<=el.clientWidth+2&&el.getBoundingClientRect().right<=innerWidth+2&&el.getBoundingClientRect().left>=-2),'overflow '+width);
   await button.click();await page.getByText(/توافق سفارش .*کالا رزرو شد/).first().waitFor();
   assert.equal(await confirm.count(),8-i);assert.equal(posts,i+1);
   assert.equal(entity(keys[i]).data.state,'allocated');
   console.log('PASS sales expert agreement, buyer, manager, finance',width);
  }
  assert.deepEqual(errors,[]);
 }catch(e){console.error(person?.name,(await page.locator('body').innerText()).slice(0,380));throw e}
 finally{await browser.close()}
};
