const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
module.exports=async({seller,manager,sales,quoteApi,offers,request,context,all,entity,load})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {roleProfiles} from './lib/role-profiles';
 import {LayoutAccountProvider,WorkspaceBackButton} from './components/trace/program-workspace';
 import {SalesPanel} from './components/trace/sales-panel';
 const user=window.fixture;
 const profile=roleProfiles.find(p=>p.id===(user.manager?'sales-manager':'home-sales'));
 function App(){
 const [[section,target],go]=useState(['','']);const navigate=(s,t='')=>go([s,t]);window.home=()=>go(['','']);
 return <LayoutAccountProvider accountId={user.userId} onBack={window.home}>
 <WorkspaceBackButton visible={!!section}/>
 <div data-route={target||section}>
 {!section?<RoleTestingPanel user={user} assigned={{profile,count:0,tasks:[],exit:window.home}} onProfile={()=>{}} onNavigate={navigate}/>:
 <SalesPanel targetId={target} demo={false} onNavigate={navigate}/>}
 </div></LayoutAccountProvider>
 }
 createRoot(document.querySelector('main')).render(<App/>);`;
 const id=root+'/offer-fixture.tsx';
 const output=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('offerFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'offerFixture',formats:['iife'],name:'Fixture'}}});
 const out=[output].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=(process.env.OFFER_CSS||'dist/client/_next/static/css')+'/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  let u=seller;
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,300))});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:'window.fixture='+JSON.stringify({...u,manager:u===manager})+';'+js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   if(p==='/')return route.fulfill({contentType:'text/html',body:html});
   const api={'/api/sales':sales,'/api/sales/quote':quoteApi,'/api/sales/offers':offers}[p];
   if(api){
    const res=await context.run(u,()=>api[req.method()](request(p+url.search,req.postData()?req.postDataJSON():undefined)));
    const body=await res.text();if(!res.ok)console.log(p,body.slice(0,170));
    return route.fulfill({status:res.status,contentType:'application/json',body});
   }
   if(req.method()!=='GET')errors.push('unexpected post '+p);
   return route.fulfill({json:{items:[],agents:[],accounts:[],rows:[],total:0,records:[],tasks:[],roles:{},dashboard:{},terminals:[],data:[]}});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const snap=async name=>{
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width);
   if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  };
  const home=async()=>{await page.goto('https://local.test/');await page.getByText('پیشنهاد قیمت',{exact:true}).first().click();await page.locator('.po').waitFor()};
  const product=async()=>{
   await page.locator('.po-row select').first().selectOption('product');
   await page.getByLabel('تعداد',{exact:true}).fill('2');
   await button('محاسبه قیمت').click();await page.locator('.po-total').first().waitFor();
  };
  try{
   await home();await snap('search');
   const search=page.locator('.po input[type=search]');
   for(const v of ['۰۹۱۲۳۴۵۶۰۰۰','۱۲۳۴۵۱۲۳۴۵','تجهيز بحريني']){
    await search.fill(v);await page.waitForTimeout(360);await page.locator('.po-search b').filter({hasText:'بحرینی'}).waitFor();
   }
   await page.locator('.po-search button').first().click();await product();
   const validity=page.getByLabel('اعتبار قیمت',{exact:true});
   const {dayAt,addDay}=load('lib/duties.ts');
   const end=days=>new Date(addDay(dayAt(),days-1)+'T12:00Z').toLocaleDateString('fa-IR');
   const checkUntil=async days=>assert.ok((await page.locator('.po-summary').first().innerText()).includes(end(days)));
   assert.equal(await validity.inputValue(),'7');assert.equal(await validity.locator('option').count(),30);
   const preview=await page.locator('.po-summary').first().locator('..').innerText();
   assert.doesNotMatch(preview,/نقدی|تسویه مانده|برنامه پرداخت تولید/);
   assert.match(preview,/تعهدی بابت تأمین یا تحویل کالا ایجاد نمی‌کند/);
   assert.match(await page.locator('.po-total').innerText(),/۱٬۹۰۰٬۰۰۰/);await checkUntil(7);await snap('preview');
   const issueDays=width===1280?7:30;
   for(const days of [1,30]){
    await validity.selectOption(String(days));assert.equal(await button('صدور پیشنهاد قیمت').count(),0);
    await button('محاسبه قیمت').click();await page.locator('.po-total').waitFor();await checkUntil(days);
   }
   await snap('month');await validity.selectOption(String(issueDays));await product();
   await page.getByLabel('تعداد',{exact:true}).fill('3');assert.equal(await button('صدور پیشنهاد قیمت').count(),0);
   await product();await button('صدور پیشنهاد قیمت').click();await button('چاپ / PDF').first().waitFor();
   assert.match(await page.locator('.po article').first().innerText(),/نقدی ۳۰٪.*تسویه مانده طی ۴۵ روز/);
   await snap('issued');
   await page.evaluate(()=>{window.print=()=>{window.logoReady=document.querySelector('.po-print img')?.naturalWidth>0;window.printed=document.querySelector('.po-print')?.innerText;window.copy=document.querySelector('.po-print').cloneNode(true)}});
   await button('چاپ / PDF').first().click();await page.waitForFunction(()=>window.printed);
   assert.match(await page.evaluate(()=>window.printed),/پیش‌فاکتور پیشنهادی/);
   await page.evaluate(()=>document.body.appendChild(window.copy));await page.emulateMedia({media:'print'});
   assert.equal(await page.locator('main').isVisible(),false);assert.equal(await page.locator('.po-print').isVisible(),true);
   assert.ok(await page.evaluate(()=>window.logoReady));
   const paper=page.locator('.po-print');
   assert.match(await paper.locator('header').innerText(),/P-[0-9A-F]{8}/);
   assert.equal(await paper.locator('header dd').last().innerText(),end(issueDays));
   assert.ok((await paper.locator('.po-settlement').innerText()).includes(end(issueDays)));
   assert.match(await paper.locator('.po-parties').innerText(),/بحرینی/);
   assert.deepEqual(await paper.locator('.po-sums bdi').allTextContents(),['۲٬۰۰۰٬۰۰۰','۱۰۰٬۰۰۰','۱٬۹۰۰٬۰۰۰']);
   assert.match(await paper.locator('.po-disclaimer').innerText(),/تعهدی/);
   assert.doesNotMatch(await paper.innerText(),/نقدی|تسویه مانده|برنامه پرداخت تولید/);
   assert.equal(await paper.locator('.po-settlement p').count(),1);
   const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true});assert.equal(pdf.subarray(0,4).toString(),'%PDF');
   if(process.env.SHOTS)fs.writeFileSync(path.join(process.env.SHOTS,'proposal-'+width+'.pdf'),pdf);
   if(width===1280){
    await paper.locator('tbody').evaluate(t=>{
     for(let i=2;i<=30;i++){
      const row=t.rows[0].cloneNode(true);row.cells[0].textContent=String(i);t.append(row);
     }
    });
    const pages=await page.pdf({format:'A4',printBackground:false,preferCSSPageSize:true});
    assert.ok((pages.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length>1);
    if(process.env.SHOTS)fs.writeFileSync(path.join(process.env.SHOTS,'layout-stress.pdf'),pages);
   }
   await page.evaluate(()=>window.copy.remove());await page.emulateMedia({media:'screen'});
   await button('تبدیل به سفارش').first().click();await page.getByRole('dialog').waitFor();await snap('order');
   await button('انصراف').click();await button('پیشنهاد جدید').click();
   await button('تعریف مشتری جدید').click();await page.getByLabel('نام خریدار یا مجموعه').fill('نماینده فرضی '+width);
   await page.getByLabel('شماره همراه').fill('۰۹۱۲۰۰۰۱۱۲۲');
   await page.locator('[name=province]').selectOption('تهران');await page.locator('[name=city]').selectOption('تهران');
   await page.getByLabel('طبقهٔ مشتری').selectOption('representative');await snap('new');
   await button('ثبت و انتخاب مشتری').click();await product();assert.equal(await validity.inputValue(),'7');await checkUntil(7);await button('ارسال برای تأیید مدیر فروش').click();
   await page.locator('.po article').filter({hasText:'نماینده فرضی '+width}).waitFor();
   const first=page.locator('.po article').filter({hasText:'نماینده فرضی '+width});
   assert.equal(await first.getByText('چاپ / PDF').count(),0);
   u=manager;await home();await button('فهرست پیشنهادها').click();await button('بررسی مدیر').click();
   await first.waitFor();await snap('review');await first.getByText('تأیید و صدور پیشنهاد').click();await first.getByText('چاپ / PDF').waitFor();
   u=seller;await home();await button('فهرست پیشنهادها').click();await first.getByText('تکمیل پرونده خریدار').waitFor();
   assert.deepEqual(errors,[]);console.log('PASS price proposal browser '+width);
  }catch(e){console.error((await page.locator('body').innerText()).slice(0,920));throw e}
  await page.close();
 }}finally{await browser.close()}
};
