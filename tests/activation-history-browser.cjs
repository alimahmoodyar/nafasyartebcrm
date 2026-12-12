const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('wrangler')]}));
(async()=>{
 const build=await esbuild.build({stdin:{contents:"import {createRoot} from 'react-dom/client';import {ActivationHistoryPanel as Page} from './components/trace/activation-history-panel';createRoot(document.querySelector('main')).render(<Page accountId='test'/>)",loader:'tsx',resolveDir:process.cwd()},jsx:'automatic',write:false,bundle:true,outfile:'preview.js',loader:{'.css':'empty'}});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{

 const page=await browser.newPage();
 page.setDefaultTimeout(5000);
 const latest={serial:'TEST-01',id:'now',customer:{name:'Current'},kind:'first',at:'2026-10-10T00:00:00Z'};
 let posts=0,send=false;
 await page.route('**/*',route=>{
  const req=route.request(),q=new URL(req.url()).searchParams;
  if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<main></main>'});
  if(req.method()==='POST')posts++;
  const data=q.get('view')==='history-agencies'?{agencies:[]}:
   q.has('grouped')?{groups:[{latest,key:latest.serial,count:2,staffCount:2}],more:false}:
   q.get('view')==='resend'?{token:'abc',last4:'1234',attempts:[]}:
   {rows:send?[latest,{...latest,id:'old',customer:{name:'Earlier'}}]:[],more:false};
  return route.fulfill({json:{...data,accountId:'test'}});
 });
 await page.goto('http://localhost/');
 await page.addScriptTag({content:build.outputFiles[0].text});
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await page.locator('input[type=search]').fill(latest.serial);
 await click('جست‌وجو با این فیلترها');
 for(const available of [false,true]){
  send=available;
  await click(latest.serial);
  await page.getByText('Current',{exact:true}).waitFor();
  await click('ارسال مجدد پیامک کد فعال‌سازی');
  await page.getByText('1234',{exact:true}).waitFor();
  if(available){await click('مشاهدهٔ این نوبت');await page.getByText('Earlier',{exact:true}).waitFor()}
  await click('بازگشت به نتایج جست‌وجو');
  assert.equal(await page.locator('input[type=search]').inputValue(),latest.serial);
 }
 assert.equal(posts,0);
 console.log('PASS direct dossier, empty and multiple attempts, resend preview and search return');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
