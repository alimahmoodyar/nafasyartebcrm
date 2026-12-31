const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('node:url').pathToFileURL(require.resolve('vite')));
 const id=process.cwd()+'/cutoverFixture.tsx';
 const src="import React from 'react'; import {createRoot} from 'react-dom/client'; import {SalesPanel} from './components/trace/sales-panel'; createRoot(document.querySelector('main')).render(<SalesPanel demo={false} onNavigate={()=>{}} targetId='sales-view:cutover:a'/>);";
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},esbuild:{jsx:'automatic'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.CUTOVER_CSS||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const folder=fs.mkdtempSync(path.join(require('os').tmpdir(),'cutover-send-'));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true});
 try{
  const receipt={agentId:'a',state:'finance',revision:6,acceptedAt:'2026-12-31T13:03:35.798Z'};
  const data={today:'2026-12-31',roles:{agent:true},products:[{id:'p',model:'SA5',name:'سوشیا ۵ لیتری'}],agents:[{id:'a',data:{name:'نماینده نمونه',kind:'representative',active:true}}],cutovers:[{id:'cutover:a',revision:5,data:{agentId:'a',asOf:'2026-12-29',state:'buyer',orders:[{productId:'p',quantity:2,unitPrice:'150000',termDays:30}],balances:[],purchases:[],guarantees:[]}}],accounts:[],orders:[],prices:[],applications:[],tasks:[]};
  for(const width of [390,1366]){
   const page=await browser.newPage({viewport:{width,height:width===390?844:800}});
   const errors=[];
   page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
   page.setDefaultTimeout(4500);
   let scenario,posts,checks,loads,release;
   await page.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!=='https://test.local')return r.abort();
    if(url.pathname==='/fixture.js')return r.fulfill({contentType:'text/javascript',body:js});
    if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:html});
    if(url.pathname!=='/api/sales')return r.abort();
    if(req.method()==='POST'){
     posts.push(req.postDataJSON());
     if(scenario==='ok')await new Promise(resolve=>{release=resolve});
     if(scenario==='replay')return r.fulfill({json:{saved:true,repeated:true}});
     if(scenario==='timeout')return;
     if(scenario==='ok'||posts.length>1)return r.fulfill({json:{saved:true,cutoverReceipt:receipt,followupPending:true}});
     if(scenario==='offline'){
      await page.context().setOffline(true);
      return r.abort('internetdisconnected');
     }
     return r.abort('failed');
    }
    if(!url.search){loads++;return r.fulfill({json:data})}
    assert.equal(url.search,'?cutoverStatus=a');
    checks++;
    if(scenario==='offline'&&checks===1)return r.abort('internetdisconnected');
    if(scenario==='changed')return r.fulfill({json:{agentId:'a',state:'buyer',revision:7}});
    if(scenario==='retry')return r.fulfill({json:{agentId:'a',state:'buyer',revision:5}});
    return r.fulfill({json:receipt});
   });
   const button=name=>page.getByRole('button',{name,exact:true});
   const shot=async label=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+width);
    await page.screenshot({path:path.join(folder,label+width+'.png')});
   };
   for(scenario of ['ok','lost','offline','retry','changed','replay','timeout']){
    posts=[];checks=0;loads=0;
    await page.goto('https://test.local/');
    const send=button('تأیید و ارسال به مالی');
    await send.scrollIntoViewIfNeeded();
    if(scenario==='timeout')await page.clock.install();
    await send.evaluate(b=>{b.click();b.click()});
    if(scenario==='timeout'){
     await button('در حال ارسال به مالی…').waitFor();
     await page.clock.fastForward(21000);
    }
    if(scenario==='ok'){
     await button('در حال ارسال به مالی…').waitFor();
     assert.ok(await button('در حال ارسال به مالی…').isDisabled());
     await shot('pending');release();
    }
    if(scenario==='offline'){
     const verify=button('بررسی نتیجه ارسال');
     await verify.waitFor();assert.ok(await verify.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight+1));await shot('offline');
     assert.ok(await button('برگشت برای اصلاح').isDisabled());
     assert.equal(await page.evaluate(()=>navigator.onLine),false);
     await page.context().setOffline(false);
     assert.equal(await page.evaluate(()=>navigator.onLine),true);
     await verify.click();
    }
    if(scenario==='retry'){
     await button('تلاش مجدد برای ارسال').click();
    }
    if(scenario==='changed'){
     await button('پرونده تغییر کرده است').waitFor();
     assert.ok(await button('پرونده تغییر کرده است').isDisabled());
    }else{
     const done=page.getByText('ارسال به مالی ثبت شد',{exact:true});
     await done.waitFor();
     if(scenario==='ok')await shot('success');
     assert.match(await done.locator('..').innerText(),/۱۶:۳۳/);
     assert.equal(await send.count(),0);
    }
    assert.equal(loads,1);
    assert.equal(checks,scenario==='offline'?2:scenario==='ok'?0:1);
    assert.equal(posts.length,scenario==='retry'?2:1);
    assert.equal(posts[0].decision,'agree');
    if(posts.length===2)assert.deepEqual(posts[0],posts[1]);
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('PASS cutover send, lost response, offline verification, same-ID retry, revision conflict at 390 and 1366',folder);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
