const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const esbuild=require(require.resolve('esbuild',{paths:[require.resolve('wrangler')]}));
(async()=>{
 const build=await esbuild.build({stdin:{contents:"import {createRoot} from 'react-dom/client';import Page from './app/premises/page';createRoot(document.querySelector('main')).render(<Page/>)",loader:'tsx',resolveDir:process.cwd()},jsx:'automatic',write:false,bundle:true,outfile:'preview.js',loader:{'.css':'empty'}});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 for(const finance of [true,false]){
  const page=await browser.newPage({viewport:{width:finance?1280:410,height:860}});
  page.setDefaultTimeout(4500);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  const rows=['leased','owned'].map((ownership,i)=>({id:'place-'+i,revision:1,data:{title:i?'کارخانه':'دفتر ۴۳',address:'تهران',state:'active',ownership,usages:['office']},documents:[],links:[{type:'treasury_rent',reference:'LEASE-123',state:'active'}]}));
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<main></main>'});
   if(url.pathname!=='/api/premises')return route.abort();
   if(req.method()==='POST'){const body=req.postDataJSON();posts.push(body);return route.fulfill({json:{id:body.place||body.id}})}
   return route.fulfill({json:url.searchParams.has('place')?{assets:[{name:'میز',code:'AS-1'}],history:[]}:{rows,canEdit:!finance}});
  });
  await page.goto('http://localhost/premises'+(finance?'?from=finance-director':''));
  await page.addScriptTag({content:build.outputFiles[0].text});
  const btn=name=>page.getByRole('button',{name});
  if(finance)await btn(/شناسنامهٔ املاک/).click();
  await btn(/^استیجاری/).click();
  await page.getByText('جست‌وجوی پیشرفته').click();
  await page.locator('input[type=search]').fill('43');
  await btn(/مشاهدهٔ شناسنامه/).click();
  await btn('اجاره‌نامه‌ها').click();await page.getByText(/LEASE-123/).waitFor();
  await btn('اموال مستقر').click();await page.getByText('AS-1').waitFor();
  assert.equal(await btn('برداشتن ارتباط').count(),finance?0:1);
  if(!finance){
   const refreshed=page.waitForResponse(r=>r.url().includes('place='));await page.getByLabel('کد اموال').fill('AS-2');await btn('ثبت استقرار').click();
   await refreshed;
   assert.equal(posts[0].code,'AS-2');
  }
  await btn('مشخصات').click();
  assert.equal(await btn('ویرایش شناسنامه').count(),finance?0:1);
  if(!finance){
   await btn('ویرایش شناسنامه').click();
   assert.equal(await page.getByText('جزئیات اختیاری سند').count(),0);
   await btn('انصراف').click();
  }
  await btn(/بازگشت به فهرست/).click();await btn('پاک کردن فیلترها').click();
  await btn(/^ملکی/).click();await page.getByText('کارخانه',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS premises UI',finance?'finance director':'custodian');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
