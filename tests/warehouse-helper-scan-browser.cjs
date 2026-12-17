const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const code='10245-14050907-021';
 const qr=(await import('@bwip-js/generic')).toSVG({bcid:'qrcode',text:code,scale:6,padding:12,backgroundcolor:'FFFFFF'});
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import CompanyWorkspace from './app/company-workspace';


 import {roleProfiles} from './lib/role-profiles';
 import {helperScanWorkspace} from './lib/workflow-scan-contract';
 const profile=roleProfiles.find(p=>p.id===helperScanWorkspace);
 const review=location.search==='?preview';
 const user={userId:'local:helper',name:'کاربر آزمایشی',isAdmin:false,permissions:{read:[],write:[],eventStages:[],manualPrograms:[]},
   ...review?{profileReview:{id:profile.id,title:profile.title,warehouseIds:[]}}:{assignedWorkspaces:[{...profile,programs:[]}]}};
 navigator.mediaDevices.getUserMedia=async()=>{
  const canvas=document.createElement('canvas'),img=new Image();
  canvas.width=canvas.height=600;img.src='/qr.svg';await img.decode();
  const ctx=canvas.getContext('2d');const draw=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,600,600);ctx.drawImage(img,75,75,450,450)};
  draw();const stream=canvas.captureStream(10);
  const t=setInterval(()=>stream.active?draw():clearInterval(t),90);window.camera=stream;return stream;
 };
 createRoot(document.querySelector("main")).render(<CompanyWorkspace initialAccount={user}/>);`;
 const id=root+'/helper-scan-fixture.tsx';
 // The role homes and scanner are mounted by CompanyWorkspace. Skip unrelated lazy-loaded panels.
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v==='next/dynamic')return 'dynamic-mock';if(v.endsWith('helperScanFixture'))return id},load(v){if(v==='dynamic-mock')return 'export default function dynamic(){return function Placeholder(){return null}}';if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'helperScanFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main ></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:850}});page.setDefaultTimeout(9000);
  const errors=[],scans=[],writes=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const passport={name:'فیلتر ورودی',code:'10245',unit:'عدد',batchCode:code,materialId:'m',photoId:'p1',labelPhoto:true,specs:'فیلتر هوای ورودی',warehouses:[{id:'w',name:'انبار مرکزی',batchQuantity:2,materialQuantity:25,locations:[{location:'A-10',quantity:2}]}]};
  const action={kind:'helper',sourceId:'lot',warehouseId:'w'};
  const receive={...action,id:'receive:t',target:'t',section:'receive',title:'ثبت دریافت انتقال برای بررسی انباردار'};
  const correction={...action,id:'job:j',target:'j',title:'شمارش · برگشت برای اصلاح'};
  let actions=[];
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/api/records')return route.fulfill({json:{records:[]}});
   if(p==='/api/tasks')return route.fulfill({json:{tasks:[],positionWork:[]}});
   if(p==='/api/inbox')return route.fulfill({json:{summary:{unread:0}}});
   if(p==='/api/role-profiles'){
    const profile={id:'central-store-helper',group:'انبار',title:'کمک‌انباردار انبار مرکزی',operational:true,links:[]};
    return route.fulfill({json:url.searchParams.has('profile')?{activeProfile:profile.id,profile,work:[]}:{profiles:[profile]}});
   }
   if(req.method()!=='GET'&&p!=='/api/warehouse/helpers')return route.abort();
   if(req.method()!=='GET'){writes.push(req.postDataJSON());return route.fulfill({json:{saved:true}})}
   if(p==='/api/workflow-scan'){
    scans.push([url.searchParams.get('workspace'),url.searchParams.get('code')]);
    return route.fulfill({json:{message:'کارهای مرتبط با این بچ',kind:'batch',passport,actions}});
   }
   if(p==='/api/warehouse/helpers')return route.fulfill({json:{warehouses:[{id:'w',name:'انبار مرکزی',helper:true,keeper:false}],keepers:['انباردار'],locations:['A-10'],items:[{key:'one',itemId:'lot',name:passport.name,location:'w|A-10',quantity:2000,code},{key:'two',itemId:'other',name:'دیگر',quantity:3000,code:'other'}],work:[{id:'j',own:true,kind:'count',state:'returned',sourceLocation:'w|A-10',itemId:'lot',feedback:'دوباره بشمارید'}],incoming:[{id:'t',code,name:passport.name,quantity:2000,unit:'عدد'},{id:'other',code:'other',name:'دیگر'}],pending:[],catalog:[],destinations:[]}});
   if(p==='/b/'+code&&url.searchParams.get('photo')==='p1')return route.fulfill({path:path.join(root,'tests/fixtures/material-reference.jpg')});
   if(p==='/qr.svg')return route.fulfill({contentType:'image/svg+xml',body:qr});
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   return p==='/'?route.fulfill({contentType:'text/html',body:html}):route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:![correction.title,receive.title].includes(name)});
  const modal=page.getByRole('dialog'),snap=async tag=>{
   assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().width<=innerWidth+1));
   if(process.env.SCAN_SHOTS)await page.screenshot({path:path.join(process.env.SCAN_SHOTS,tag+width+'.png')});
  };
  for(const preview of [true,false]){
   await page.goto('https://local.test/'+(preview?'?preview':''));
   await page.locator('.helper-groups').waitFor().catch(async e=>{console.log((await page.locator('body').innerText()).slice(0,600));throw e});
   await page.evaluate(()=>document.fonts.ready);
   const scan=button('اسکن لیبل بچ');
   assert.equal(await scan.count(),1);
   assert.equal(await button('اسکن').count(),0);
   assert.ok(await scan.isVisible()&&await scan.isEnabled());
   assert.ok(await scan.evaluate(e=>{const r=e.getBoundingClientRect();return !!e.querySelector('svg')&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth}));
   if(process.env.SCAN_SHOTS)await page.screenshot({path:path.join(process.env.SCAN_SHOTS,(preview?'preview-home':'home')+width+'.png'),fullPage:true});
   await scan.click();
   if(preview){
    await page.waitForFunction(()=>document.querySelector('[role=dialog] img')?.naturalWidth>0&&!window.camera.active);
    await snap('preview-passport');
    assert.deepEqual(scans.splice(0),[['central-store-helper',code]]);
    assert.deepEqual(writes,[]);
   }
  }
  await modal.locator('img').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('[role=dialog] img')?.naturalWidth>0&&!window.camera.active);
  assert.ok((await modal.innerText()).includes(code));
  await snap('passport');
  await modal.getByRole('button',{name:'بستن',exact:true}).first().click();
  await page.getByText('کنترل موجودی',{exact:false}).first().click();
  await button('اسکن لیبل').waitFor();
  await button('بازگشت به خانهٔ نقش').click();
  actions=[receive,correction];await button('اسکن لیبل بچ').click();
  await button(correction.title).waitFor();await snap('choices');
  await button(correction.title).click();
  await modal.getByText(/دوباره بشمارید/).waitFor();
  assert.equal(await modal.getByText('تأیید نهایی').count(),0);
  await button('ثبت مجدد با اصلاح').click();
  assert.equal(await modal.locator('select[name=key]').inputValue(),'one');
  await button('مشاهدهٔ شناسنامه و موجودی').click();
  await modal.locator('img').first().waitFor();await snap('correction');
  await button('بازگشت به فهرست فرایندها').click();
  await button(receive.title).click();
  assert.equal(await modal.locator('select[name=transferId]').inputValue(),'t');
  assert.equal(await modal.locator('select[name=transferId] option').count(),2);
  assert.deepEqual(scans,Array(2).fill(['central-store-helper',code]));
  assert.deepEqual(writes,[]);await snap('receive');
  await modal.locator('select[name=location]').selectOption('A-10');
  page.once('dialog',d=>d.accept());await button('ارسال برای بررسی').click();
  await modal.getByText('برای بررسی انباردار ثبت شد.').waitFor();
  assert.equal(writes.length,1);assert.equal(writes[0].mode,'submit');assert.equal(writes[0].transferId,'t');
  assert.deepEqual(errors,[]);console.log('PASS helper camera, photo, scoped actions, correction and submit for review',width);
  await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
