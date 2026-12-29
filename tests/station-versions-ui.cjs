// Isolated browser. No real bridge, installer download, print or hardware calls.
const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {InstallerSource,StationVersion,releases} from './components/trace/station-version';
 import {FinanceBridge} from './components/trace/finance-bridge';
 createRoot(document.querySelector('main')).render(<>
 <StationVersion kind="board" installed="1.0.9"/>
 <StationVersion kind="board" installed={releases.board.version}/>
 <StationVersion kind="board" managed connected/>
 <StationVersion kind="board" installed="1.0.100"/>
 <StationVersion kind="board" installed="1.0.8" locked/>
 <StationVersion kind="support" installed="not-a-version"/>
 <StationVersion kind="print" installed="1.2.3"/>
 <InstallerSource/><FinanceBridge/></>);`;
 const id=path.resolve('versionsFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('versionsFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'versionsFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+'\n@source "../components/ui";\n@source "../components/trace/finance-bridge.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:890}});
  page.setDefaultTimeout(6000);
  let downloads=0;page.on('download',()=>downloads++);
  const unexpected=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.href==='http://127.0.0.1/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+css+'</style><main></main></html>'});
   if(url.pathname==='/version.json')return route.fulfill({json:{build:157}});
   if(url.pathname==='/brand/nafasyar-logo.png')return route.fulfill({path:'public/brand/nafasyar-logo.png'});
   if(url.pathname==='/fonts/Vazirmatn.woff2')return route.fulfill({path:'public/fonts/Vazirmatn.woff2'});
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'};
   if(route.request().method()==='OPTIONS')return route.fulfill({headers});
   if(url.port==='8765'&&url.pathname==='/health')return route.fulfill({headers,json:{version:'0.2.3',readOnly:true}});
   if(url.port==='18743'&&url.pathname==='/printers')return route.fulfill({headers,json:{version:'1.2.3',office:['Fixture']}});
   if(url.pathname==='/api/board-station/installer'){
    if(url.searchParams.has('status'))return route.fulfill({json:{ready:false}});
    if(route.request().method()==='POST'){assert.ok(process.env.HN_BOARD_SETUP);return route.fulfill({json:{ready:url.searchParams.get('part')==='4'}})}
    return route.fulfill({body:'fixture',contentType:'application/octet-stream'});
   }
   unexpected.push(url.pathname);return route.abort();
  });
  await page.goto('http://127.0.0.1/');
  await page.addScriptTag({content:js});
  const board=page.locator('[data-version-kind=board]'),finance=page.locator('[data-version-kind=finance]');
  await board.first().waitFor();
  assert.match(await board.first().innerText(),/به‌روزرسانی موجود/);
  assert.match(await board.nth(1).innerText(),/به‌روز است/);
  assert.match(await board.nth(2).innerText(),/1\.0\.12\+/);
  for(const n of [3,4])assert.equal(await board.nth(n).locator('a').count(),0);
  assert.match(await page.locator('[data-version-kind=support]').innerText(),/نامشخص/);
  for(const href of await page.locator('.hn-version-strip a').evaluateAll(nodes=>nodes.map(a=>a.pathname))){
   assert.ok(href==='/api/board-station/installer'?fs.existsSync('app'+href+'/route.ts'):fs.existsSync('public'+href),href);
  }
  assert.equal(downloads,0);
  const event=page.waitForEvent('download');
  await board.first().locator('a').click();
  const file=await event;assert.match(file.suggestedFilename(),/^HamNafas-Station-.*-Full-x64.exe$/);await file.cancel();
  assert.equal(downloads,1);
  await page.locator('input[type=password]').fill('fixture');
  await page.getByText('برقراری اتصال',{exact:true}).click();
  await finance.getByText('0.2.3',{exact:true}).waitFor();
  assert.match(await finance.innerText(),/0\.2\.4/);
  assert.ok(await page.locator('.hn-version-strip').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1&&el.getBoundingClientRect().left>=-1)));
  const shot=async(name)=>{if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,name+'-'+width+'.png')})};
  await page.evaluate(()=>scrollTo(0,0));await shot('versions');
  const source=page.getByLabel('انتخاب و ثبت نصاب خصوصی ۱٫۰٫۱۸');
  await source.setInputFiles({name:'invalid.exe',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
  await page.getByText(/فقط نصاب کامل/).waitFor();
  if(process.env.HN_BOARD_SETUP){
   await source.setInputFiles(process.env.HN_BOARD_SETUP);
   await page.getByText(/آمادهٔ دانلود است/).waitFor({timeout:30000});
   assert.equal(await source.count(),0);
  }
  await finance.scrollIntoViewIfNeeded();await shot('finance');
  await page.getByText('قطع و پاک‌کردن',{exact:true}).click();
  assert.match(await finance.innerText(),/نامشخص/);
  await page.addScriptTag({content:fs.readFileSync('public/label-printer/documents.js','utf8')});
  await page.evaluate(()=>window.hamnafasDocuments.open());
  assert.match(await page.locator('[data-version]').innerText(),/1\.2\.3.*1\.2\.4/);
  assert.ok(await page.locator('[data-send]').isEnabled());
  await shot('office-print');
  await page.locator('[data-close]').click();
  // Render the actual kiosk settings offline without any enrollment or device access.
  const kiosk=fs.readFileSync('public/attendance-station/index.html','utf8').replace(/<script[^>]*><\/script>|<link[^>]*>/g,'');
  await page.setContent(kiosk);
  await page.addStyleTag({content:fs.readFileSync('public/attendance-station/style.css','utf8')});
  const header=fs.readFileSync('public/attendance-station/station.js','utf8').split('const dateLabel=')[0];
  await page.addScriptTag({content:header+";let busy=true,installTicket=null,wakeSession=false,syncing=false,preparingWake=false,view='station';"});
  await page.locator('#show-tech').click();
  await page.locator('#check-update').click();
  await page.getByText(/بعد از پایان عملیات ایستگاه/).waitFor();
  await page.evaluate(()=>{busy=false});
  await page.locator('#check-update').click();
  await page.locator('#station-latest').filter({hasText:'به‌روز است'}).waitFor();
  assert.ok(await page.locator('#tech').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await shot('attendance');
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('PASS versions, disabled/downgrade, local package links, manual download, finance and office print',width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
