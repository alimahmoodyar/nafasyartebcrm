const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {BoardTools} from './components/trace/board-job';
 import {FirmwarePanel} from './components/trace/firmware-panel';
 const role=location.search.slice(1);
 createRoot(document.getElementById('root')).render(role==='firmware-engineer'?<FirmwarePanel demo={false} write={true} onSaved={()=>{}}/>:<BoardTools role={role} users={()=>window.opened=true}/>);`;
 const id=path.resolve('stationFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('stationFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'stationFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../components/trace/firmware-panel.tsx";\n@source "../components/trace/board-job.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>console.error(e.message.slice(0,180)));
  const calls=[];
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/firmware')return route.fulfill({json:{records:[{id:'firmware:x',created:'2026-12-16T13:00:00Z',kind:'firmware',data:{name:'برد آزمایشی',version:'DEMO',deviceModel:'PERSIA',board:'STM32F030C8',fileHash:'a'.repeat(64),fileName:'Test.hex',fileUploadedAt:'2026-12-16T12:00:00Z',fileSize:'42051'}}]}});
   if(url.pathname==='/api/board-station'){
    const q=url.searchParams;
    if(route.request().method()==='POST'){
     const payload=route.request().postDataJSON();calls.push(payload);
     return route.fulfill({json:payload.action==='approve'?{revision:2}:{body:'DEMO-123',protocol:'HN-SWD-1',serial:'00001',secret:'synthetic'}});
    }
    if(q.get('view')==='models')return route.fulfill({json:{models:[{productId:'p',model:'SA5',name:'اکسیژن‌ساز سوشیا',revision:1},{productId:'q',model:'SA10',name:'اکسیژن‌ساز سوشیا',revision:2}]}});
    if(q.get('view')==='versions')return route.fulfill({json:{versions:[{id:'v',model:'SA5',version:'۲.۴',board:'B1'}]}});
    if(q.get('view')==='resolve')return q.get('product')==='q'?route.fulfill({status:409,json:{error:'مدل انتخابی با سریال بدنه مطابقت ندارد.'}}):route.fulfill({json:{product:'p',model:'SA5',body:q.get('body'),board:'B1',version:'۲.۴',revision:1}});
    return route.fulfill({json:{jobs:[{id:1,serial:"00001",body:'DEMO-123',state:'done',issued_at:1785066666000,code:'0000105088',model:'SA5',version:'۲.۴'}]}});
   }
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><body><div id="root"></div></body></html>'});
   return route.abort();
  });
  for(const role of ['board-operator','technical','line-manager','quality','admin','firmware-engineer']){
   await page.goto('http://127.0.0.1/?'+role);
   await page.addScriptTag({content:js});
   const by=t=>page.getByText(t,{exact:true});
   const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),role+' overflow '+width);
    if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,label+'-'+width+'.png'),fullPage:true});
   };
   if(role==='firmware-engineer'){
    await by('جزئیات').click();await by('دانلود فایل HEX').waitFor();
    await page.getByRole('dialog').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
    const bounds=await page.getByRole('dialog').boundingBox();
    assert.ok(bounds.x>=-1&&bounds.x+bounds.width<=width+1&&bounds.y>=-1&&bounds.y+bounds.height<=845);
    assert.equal(await page.locator('.hn-board').count(),0);await shot(role);continue;
   }
   if(role!=='board-operator')await page.locator('.hn-board-open').click();
   if(role==='board-operator'){
    const select=page.getByLabel('مدل دستگاه'),serial=page.getByLabel('سریال بدنه'),btn=by('دریافت مجوز پروگرام');
    await select.selectOption('q');await serial.fill('DEMO-123');await serial.press('Enter');
    await page.getByRole('alert').waitFor();assert.ok(await btn.isDisabled());
    await select.selectOption('p');await by('بررسی سریال').click();await page.locator('.hn-board-receipt').waitFor();
    await serial.fill('demo-۱۲۳');assert.ok(await btn.isDisabled());
    await select.selectOption('');await serial.press('Enter');await page.locator('.hn-board-receipt').waitFor();
    assert.equal(await select.inputValue(),'p');assert.equal(await serial.inputValue(),'DEMO-123');
    await serial.fill('');
    const zx=require(require.resolve('@zxing/library',{paths:[require.resolve('@zxing/browser')]}));
    const qr=new zx.QRCodeWriter().encode('DEMO-123',zx.BarcodeFormat.QR_CODE,0,0,new Map());
    const pixels=Array.from({length:qr.getHeight()},(_,y)=>Array.from({length:qr.getWidth()},(_,x)=>qr.get(x,y)));
    await page.evaluate(rows=>{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=rows.length*12;
      const ctx=canvas.getContext('2d');
      navigator.mediaDevices.getUserMedia=async()=>{
       const paint=()=>rows.forEach((row,y)=>row.forEach((cell,x)=>{ctx.fillStyle=cell?'black':'white';ctx.fillRect(x*12,y*12,12,12)}));
       const stream=canvas.captureStream(10);paint();
       const timer=setInterval(()=>{if(stream.active)paint();else clearInterval(timer)},100);
       window.testCamera=stream;return stream;
      };
    },pixels);
    await by('اسکن با دوربین').click();
    await page.locator('.hn-board-receipt').waitFor();
    assert.equal(await serial.inputValue(),'DEMO-123');assert.equal(await select.inputValue(),'p');
    await page.waitForFunction(()=>window.testCamera&&!window.testCamera.active);
    await shot(role);
    const [download]=await Promise.all([page.waitForEvent('download'),btn.click()]);
    await page.getByText(/00001.*رزرو شد/).waitFor();await shot('issued');
    assert.equal(download.suggestedFilename(),'HamNafas.hnjob');
    assert.deepEqual(calls.at(-1),{action:'issue',product:'p',body:'DEMO-123',revision:'1'});
    await by('تنظیمات ایستگاه').click();
    const installer=page.locator('[download]');
    assert.equal(await installer.getAttribute('href'),'/board-station/HamNafasStationSetup.exe?v=0.5-5d77f0a1');
    assert.equal(await installer.getAttribute('download'),'HamNafas-Station-0.5-Full-x64.exe');
    const packageFile=fs.readFileSync('public/board-station/HamNafasStationSetup.exe');
    assert.equal(require('node:crypto').createHash('sha256').update(packageFile).digest('hex'),'5d77f0a1e3e7948b36a73434c50940201bea54a1c5af440aef2fd6d53eee9d37');
    await page.getByText(/نصب درایور ST-LINK خودکار است/).waitFor();
    await shot('settings');await by('سوابق پروگرام').click();
   }else if(role==='technical'){
    await page.getByLabel('مدل دستگاه').selectOption('p');
    await page.locator('select').nth(1).selectOption('v');
    await by('تأیید نسخه برای تولید').click();await page.getByText(/نسخهٔ مصوب برای سفارش/).waitFor();
    assert.equal(calls.at(-1).action,'approve');await shot(role);continue;
   }else if(role==='quality'){
    assert.ok(await by('جست‌وجو و تازه‌سازی').isDisabled());await page.getByLabel('جست‌وجوی برد').fill('DEMO-123');await by('جست‌وجو و تازه‌سازی').click();
   }else if(role==='admin'){
    await page.getByText(/تخصیص مسئول پروگرام/).click();assert.ok(await page.evaluate(()=>window.opened));
   }
   await by('0000105088').waitFor();await by('00001').waitFor();assert.equal(await by('دریافت مجوز پروگرام').count(),0);await shot('history-'+role);
  }
  console.log('PASS model, keyboard and QR video, mismatch, approval, role controls, download, lookup, layout',width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1});
