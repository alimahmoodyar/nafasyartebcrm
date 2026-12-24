const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {OnlineSupport} from './components/trace/online-support';
 import {UserProfile} from './components/trace/user-profile';
 import {UserProfile as Prior} from './components/trace/prior-support';
 const [user,old]=location.search.slice(1).split('-'),admin=user==='admin';
 const Profile=old?Prior:UserProfile;
 createRoot(document.getElementById('root')).render(<><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><strong>هم‌نفس</strong><Profile accountId={user} name={admin?'مدیر سامانه':'همکار نمونه'} onPersonnel={()=>{}} onAssets={()=>{}} support={admin?'مرکز پشتیبانی':'پشتیبانی آنلاین'}/></div>
 <main><h1>خانهٔ من</h1><button className="btn primary">انبار</button></main>
 {!old&&<OnlineSupport account={user} manager={admin}/>}</>);`;
 const id=path.resolve('supportFixture.tsx');
 const prior=require('node:child_process').execFileSync('git',['show','6faa9c05:components/trace/user-profile.tsx'],{encoding:'utf8'});
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('/prior-support'))return path.resolve('components/trace/prior-support.tsx');if(v.endsWith('supportFixture'))return id},load(v){if(v.endsWith("prior-support.tsx"))return prior;if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'supportFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../components/trace/online-support.tsx";\n@source "../components/trace/user-profile.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const capture=process.env.SUPPORT_QA;
 const btn=(p,name)=>p.getByRole('button',{name,exact:true});
 const errors=[];
 try{
 for(const width of [390,1280]){
  const {post,sql}=require('./online-support.cjs')(),native=new Map();
  async function visit(role){
   const account=role.split('-')[0];
   const p=await browser.newPage({viewport:{width,height:820}});
   p.setDefaultTimeout(15500);
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
   await p.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><div id="root"></div><script src="/app.js"></script></html>'});
    if(url.pathname==='/app.js')return r.fulfill({contentType:'application/javascript',body:js});
    if(url.hostname==='127.0.0.1'){
     const headers={'access-control-allow-origin':'https://test.local','access-control-allow-headers':'x-hamnafas,content-type','access-control-allow-private-network':'true','access-control-allow-methods':'POST, OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({headers,status:200});
     const b=req.postDataJSON();
     if(b.action==='status')return r.fulfill({headers,json:{version:'1.0.0'}});
     if(b.action==='share'||b.action==='viewer'){
      const side=b.action==='share'?'host':'viewer';
      const res=await post('',{}, {'x-hn-support-pair':b.ticket},'?side='+side+'&id='+b.id);
      assert.equal(res.status,200);native.set(account,b.key);
      if(side==='viewer')assert.equal(b.invite,'fixture-only');
      return r.fulfill({headers,json:side==='host'?{invite:'fixture-only'}:{state:'waiting'}});
     }
     if(b.action==='end')native.delete(account);
     return r.fulfill({headers,json:{state:native.size===2?'live':'waiting'}});
    }
    if(url.pathname==='/api/online-support'){
     const res=await post(account,req.postDataJSON());
     return r.fulfill({status:res.status,json:await res.json()});
    }
    if(url.pathname==='/api/profile')return r.fulfill({json:{accountId:account,revision:1,hasPhoto:false}});
    return r.fulfill({status:404,json:{}});
   });
   await p.addInitScript(()=>{
    const timeout=window.setTimeout.bind(window);
    window.setTimeout=(fn,n,...a)=>timeout(fn,[1300,2200,6000,10000,30000,45000].includes(n)?350:n,...a);
    navigator.mediaDevices.getDisplayMedia=async()=>{
     const c=document.createElement('canvas');c.width=320;c.height=180;
     const ctx=c.getContext('2d');setInterval(()=>{ctx.fillStyle='teal';ctx.fillRect(0,0,320,180);ctx.fillStyle='white';ctx.fillText('test '+Date.now(),20,40);},100);
     const stream=c.captureStream(10);window.fakeTrack=stream.getVideoTracks()[0];window.fakeTrack.getSettings=()=>({displaySurface:'browser'});return stream;
    };
   });
   await p.goto('https://test.local/?'+role);
   await btn(p,'پروفایل من').waitFor();
   await p.evaluate(()=>document.fonts.ready);
   return p;
  }
  async function shot(p,label){
   assert(await p.evaluate(()=>!Array.from(document.querySelectorAll('dialog,.hs-body,body')).some(d=>d.scrollWidth>d.clientWidth+1)));
   if(capture)await p.screenshot({path:path.join(capture,width+'-'+label+'.png')});
  }
  const rects=p=>p.evaluate(()=>[...document.querySelectorAll('main,.user-profile-button,main button')].map(e=>e.getBoundingClientRect().toJSON()));
  const old=await visit('member-old'),member=await visit('member');
  assert.deepEqual(await rects(old),await rects(member));await old.close();
  await btn(member,'پروفایل من').click();await shot(member,'menu');
  await btn(member,'پشتیبانی آنلاین').click();await member.locator('[data-version-kind="support"] [data-state="ok"]').waitFor();assert.deepEqual(await member.locator('[data-version-kind="support"] bdi').allTextContents(),['1.0.0','1.0.0']);
  await member.locator('textarea').fill('خطا هنگام چاپ لیبل');
  await shot(member,'employee');
  const admin=await visit('admin');
  await btn(member,'ارسال درخواست به مدیر سامانه').click();
  await admin.locator('.hs-badge').waitFor();
  await shot(admin,'alert');await admin.locator('.hs-badge button').click();
  await btn(admin,'رسیدگی و درخواست اجازه').waitFor();await shot(admin,'queue');
  await btn(admin,'رسیدگی و درخواست اجازه').click();
  await btn(member,'رد درخواست').waitFor();await shot(member,'invite');
  assert.equal(await member.evaluate(()=>!!window.fakeTrack),false);
  await btn(member,'رد درخواست').click();
  await admin.locator('.hs-current').waitFor({state:'hidden'});
  await btn(admin,'همکاران').click();await admin.locator('summary').first().click();
  await admin.getByText(/مسئول آزمایش/).waitFor();await shot(admin,'people');
  for(const control of [false,true]){
   await btn(admin,'همکاران').click();
   await btn(admin,'دعوت').click();await admin.locator('textarea').fill('بررسی کارتابل');
   if(control)await btn(admin,'کنترل رایانه').click();
   await btn(admin,'ارسال دعوت').click();
   await btn(member,control?'بررسی در ویندوز':'انتخاب پنجره').click();
   await admin.getByText(/جلسه برقرار است/).waitFor();
   if(control)assert.equal(native.size,2);
   else await admin.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
   await shot(admin,control?'control':'view');
   await btn(control?admin:member,'قطع جلسه').click();
   await admin.locator('.hs-current').waitFor({state:'hidden'});
   await member.locator('.hs-badge').waitFor({state:'hidden'});
   if(!control){assert.equal(await member.evaluate(()=>window.fakeTrack.readyState),'ended');await btn(member,'پروفایل من').click();await btn(member,'پشتیبانی آنلاین').click();}
  }
  await btn(admin,'سوابق').click();await admin.getByText(/رد شد/).waitFor();await shot(admin,'history');
  assert.equal(sql.prepare("SELECT count(*) n FROM support_sessions WHERE state='ended' AND connected IS NOT NULL").get().n,2);
  assert.equal(native.size,0);
  await member.close();await admin.close();console.log(width,'passed: geometry, queue, role, decline, view WebRTC, simulated Windows, stop, history');
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e.stack).slice(0,1050));process.exitCode=1;});
