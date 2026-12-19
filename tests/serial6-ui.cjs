const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const dir=process.env.QA_IMAGES||fs.mkdtempSync(path.join(require('os').tmpdir(),'hn-serial6-'));
for(const [file,test] of [['activation.html','activation-code'],['device.svg','serials']]){
 if(!process.env.QA_IMAGES||!fs.existsSync(path.join(dir,file)))require('node:child_process').execFileSync(process.execPath,['tests/'+test+'.cjs'],{env:{...process.env,QA_IMAGES:dir},stdio:'pipe'});
}
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {SerialsPanel} from './components/trace/serials-panel';
 const items=[{kind:'product',id:'p',data:{name:'اکسیژن‌ساز سوشیا',model:'SA5',code:'12345678',status:'فعال'}}];
 createRoot(document.getElementById('root')).render(<SerialsPanel records={items} demo={false} write={true} productRead={true} onRegister={()=>{}} onOpen={()=>{}}/>);
 `;
 const id=path.resolve('stationFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('stationFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'stationFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../components/trace/material-select.tsx";\n@source "../components/trace/serials-panel.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const z=require(require.resolve('@zxing/library',{paths:[require.resolve('@zxing/browser')]}));
 const preview=await browser.newPage();
 const pixels=await preview.evaluate(async svg=>{
  const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await img.decode();
  const cv=document.createElement('canvas');cv.width=cv.height=384;const ctx=cv.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,384,384);ctx.drawImage(img,0,0,384,384);
  return Array.from(ctx.getImageData(0,0,384,384).data.filter((_,i)=>i%4===0));
 },fs.readFileSync(path.join(dir,'device.svg'),'utf8'));
 const source=new z.RGBLuminanceSource(Uint8ClampedArray.from(pixels),384,384);
 assert.equal(new z.QRCodeReader().decode(new z.BinaryBitmap(new z.HybridBinarizer(source))).getText(),'https://test.local/warranty/activate?q='+'1'.padStart(32,'0'));
 await preview.close();
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>console.error(e.message.slice(0,180)));

  const run={id:'run6',day:'2026-12-17',created:'2026-12-17T11:00:00Z',productId:'p',data:{name:'سوشیا',count:1,operator:'تولید',serialGeneration:'HN-SWD-2'}};
  let issued=false,ready=false,posted;
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(p==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><body><div id="root"></div></body></html>'});
   if(p==='/api/serials'){
    if(route.request().method()==='POST'){issued=true;assert.equal(route.request().postDataJSON().productId,'p');return route.fulfill({json:{run}})}
    return route.fulfill({json:url.searchParams.has('id')?{run,serials:[{serial:'123987',waitingForBoard:!ready}]}:{runs:issued?[run]:[]}});
   }
   if(p==='/api/public-warranty'){
    if(route.request().method()==='GET')return route.fulfill({json:{ready:true}});
    posted=route.request().postDataJSON();
    return route.fulfill({json:{codeStatus:'sent',deliveryStatus:'delivered',mobileLast4:'1234',welcomeStatus:'sent'}});
   }
   if(p==='/warranty/activate')return route.fulfill({path:path.join(dir,url.search?'activation.html':'old.html'),contentType:'text/html'});
   if(p.startsWith('/warranty-form/')||p==='/brand/nafasyar-logo.png')return route.fulfill({path:path.join(root,'public',p)});
   return route.abort();
  });
  async function shot(key){
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key+' overflow');
   await page.screenshot({path:path.join(dir,key+'-'+width+'.png'),fullPage:true});
  }
  await page.goto('https://test.local/');await page.addScriptTag({content:js});
  const field=page.getByPlaceholder('جست‌وجوی نام، مدل یا کد محصول');
  await field.fill('سوشیا');await field.press('Enter');
  await page.getByLabel('تعداد سریال',{exact:false}).first().fill('1');
  await page.getByText('تولید و رزرو سریال‌ها',{exact:true}).click();
  await page.getByText('در انتظار تأیید پروگرام',{exact:true}).waitFor();await shot('waiting');
  assert.equal(await page.locator('a[href*="/api/serials/print"]').count(),0);
  ready=true;await page.getByText('بررسی وضعیت پروگرام').click();
  await page.getByText('چاپ این سریال').waitFor();await shot('print');
  for(const six of [false,true]){
   await page.goto('https://test.local/warranty/activate'+(six?'?q='+'b'.repeat(32):''));
   const input=name=>page.locator('input[name="'+name+'"]');
   await page.locator('button[type=submit]:enabled').waitFor();
   assert.equal(await input('serial').isEditable(),!six);
   assert.equal(await input('deviceCode').isEditable(),!six);
   assert.equal(await input('serial').inputValue(),six?'123987':'');
   assert.equal(await input('deviceCode').inputValue(),six?'1239875087':'');
   await shot(six?'new-warranty':'old-warranty');
   if(!six)continue;
   for(const [name,value] of Object.entries({name:'شخص آزمایشی',nationalId:'0012409012',mobile:'09361001234'}))await input(name).fill(value);
   await page.locator('button[type=submit]').click();
   await page.locator('#result').waitFor({state:'visible'});
   assert.equal(posted.details.link,'b'.repeat(32));assert.equal(posted.details.deviceCode,'1239875087');
  }
  await page.close();console.log('PASS production serial booking, print gating, editable legacy and locked QR fields, submitted pair at',width);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
