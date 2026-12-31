// Synthetic Chrome only. The mailbox list is deliberately slower than the current message.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import('vite');
 const source=`import React from 'react';import {createRoot} from 'react-dom/client';
 import {MessengerLauncher} from './components/trace/messenger-launcher';
 import {ReleaseNotice} from './components/trace/release-notice';
 import {watchWorkspaceSession} from './lib/workspace-session';
 import {releaseNumber} from './lib/release-number';
 const notice=createRoot(document.querySelector('aside'));
 watchWorkspaceSession('local:alice',()=>false,()=>1,async()=>{},v=>notice.render(<ReleaseNotice version={v}/>));
 window.nextVersion=releaseNumber+1;
 createRoot(document.querySelector('main')).render(<MessengerLauncher accountId="local:alice" workspace=""/>);`;
 const id=path.resolve('freshnessFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture',resolveId(v){if(v.endsWith('freshnessFixture'))return id},load(v){if(v===id)return source}}],
  build:{write:false,lib:{entry:'freshnessFixture',formats:['iife'],name:'Fixture'}}});
 const js=(Array.isArray(res)?res[0]:res).output.find(x=>x.type==='chunk').code;
 const css=fs.readFileSync('app/globals.css','utf8').replace(/@import[^;]*;/g,'')+fs.readFileSync('components/trace/direct-message-reply.css','utf8')+
 '@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')}*{box-sizing:border-box}body{font-family:Vazirmatn;padding:10px}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:820}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><aside></aside><label>شرح کار <input id="draft"></label><main></main></html>'});
   if(['/brand/hamnafas-messenger.svg','/brand/nafasyar-icon.svg'].includes(url.pathname))return route.fulfill({contentType:'image/svg+xml',body:fs.readFileSync('public'+url.pathname)});
   return route.abort();
  });
  // Keep the synthetic fixture entirely local even when WebSockets are enabled.
  let stream,badge=false;
  const socketMode=process.env.QA_SOCKET==='1';
  await page.routeWebSocket('**/api/inbox/live*',ws=>{
   if(!socketMode)return ws.close();
   const url=new URL(ws.url());
   assert.equal(url.protocol,'wss:');
   assert.equal(url.searchParams.get('mailbox'),'alice');
   assert.equal(url.searchParams.get('transport'),'ws');
   if(url.searchParams.get('mode')==='badge')badge=true;
   else stream=ws;
   ws.send(JSON.stringify({scope:'mailbox',cursor:Math.max(1,Number(url.searchParams.get('cursor')))}));
  });
  await page.goto('https://fixture.invalid/');
  await page.evaluate(()=>{
   let rev=1,offline=false;
   const events=new EventTarget();
   const sleep=ms=>new Promise(r=>setTimeout(r,ms));
   const calls=window.calls=[];
   window.tick=()=>{rev++;events.dispatchEvent(new Event('tick'))};
   window.network=ok=>{offline=!ok;window.dispatchEvent(new Event(ok?'online':'offline'))};
   Object.defineProperty(navigator,'onLine',{get:()=>!offline});
   const nativeInterval=window.setInterval.bind(window);
   window.setInterval=(cb,ms,...a)=>{if(ms===60000)window.sessionTick=cb;return nativeInterval(cb,ms,...a)};
   window.fetch=async (input,opts={})=>{
    const url=new URL(input,location.href),p=url.searchParams;
    if(url.pathname==='/api/session'){
     calls.push(opts.method||'GET');
     return Response.json({},{headers:{'X-Hamnafas-Release':String(window.nextVersion)}});
    }
    const now=new Date(Date.now()+9*3600000).toISOString();
    const common={accountId:'local:alice',me:'alice',liveCursor:rev};
    const thread={id:'one',revision:rev,kind:'message',recipientType:'person',sender:'alice',isSender:true,recipientId:'bob',recipientName:'سارا احمدی',updated:now,peerReadRevision:0,unread:false};
    if(url.pathname.endsWith('/live')){
     calls.push('live');
     if(Number(p.get('cursor'))===rev)await new Promise(resolve=>{
      const finish=()=>{events.removeEventListener('tick',finish);opts.signal.removeEventListener('abort',finish);resolve()};
      events.addEventListener('tick',finish);opts.signal.addEventListener('abort',finish);
     });
     return Response.json({scope:'mailbox',cursor:rev});
    }
    if(p.get('view')==='directory')calls.push('directory');
    if(p.get('view')==='directory')return Response.json({...common,people:[{id:'bob',name:'سارا احمدی',positions:['مسئول فروش']}]});
    if(p.get('view')==='availability')return Response.json({available:false});
    if(p.get('view')==='unread-count'){
     calls.push('badge');
     return Response.json({...common,threads:rev===1?[]:[{id:'one',peer:'bob',revision:rev,unread:1}]});
    }
    if(p.has('thread')){
     calls.push('recent:'+opts.priority);
     return Response.json({...common,thread,messages:[{id:'message'+rev,author:'bob',body:'پیام '+rev,mode:'reply',created:now,sentRevision:rev}],files:[],nextOffset:null,peerReadRevision:0});
    }
    calls.push('list');
    if(rev===2)await sleep(2500);
    return Response.json({...common,threads:[thread],serverNowUtc:now});
   };
  });
  await page.addScriptTag({content:js});
  const snap=async label=>{if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,label+'-'+width+'.png')})};
  await page.locator('#draft').focus();
  await page.keyboard.type('draft');
  await page.locator('aside button').first().waitFor();
  await snap('release');
  page.once('dialog',d=>d.dismiss());
  await page.locator('aside button').last().click();
  assert.equal(await page.locator('#draft').inputValue(),'draft');
  await page.locator('aside button').first().click();
  await page.evaluate(()=>window.sessionTick());
  await page.waitForTimeout(100);
  await page.evaluate(()=>{
   document.dispatchEvent(new Event('input',{bubbles:true}));
   window.sessionTick();
  });
  await page.waitForTimeout(100);
  const session=await page.evaluate(()=>calls.filter(v=>['GET','POST'].includes(v)));
  assert.equal(session.at(-1),'GET');assert(session.includes('POST'));
  await page.locator('.workspace-messenger').click();
  const dialog=page.locator('.workspace-messenger-dialog[open]');
  const close=dialog.getByRole('button',{name:'بستن پیام‌رسان'});
  const refresh=dialog.getByRole('button',{name:'به‌روزرسانی پیام‌رسان'});
  await dialog.locator('button[data-pair-item]').first().waitFor();
  assert.deepEqual(await dialog.boundingBox(),{x:0,y:0,width,height:820});
  assert.equal(await dialog.getByText('ساعت هم‌نفس',{exact:false}).count(),0);
  await snap('list');
  await dialog.locator('button[data-pair-item]').first().click();
  await page.getByText('پیام 1',{exact:true}).first().waitFor();
  await page.locator('textarea').fill('پیش‌نویس پیام');
  await page.waitForTimeout(200);
  const start=await page.evaluate(()=>{calls.length=0;window.tick();return performance.now()});
  if(socketMode){
   assert(badge&&stream,'badge and dialog should each use a socket while active');
   stream.send(JSON.stringify({scope:'mailbox',cursor:2}));
  }
  await page.getByText('پیام 2',{exact:true}).first().waitFor();
  const elapsed=Math.round(await page.evaluate(()=>performance.now())-start);
  await page.waitForTimeout(Math.max(100,2750-elapsed));
  const reads=await page.evaluate(()=>calls.slice());
  console.log({width,elapsed,reads,session});
  assert(elapsed<2000,'recent page blocked by full list');
  assert.equal(reads.filter(r=>r.startsWith('recent')).length,1);
  assert(reads.includes('recent:high'));
  for(const name of ['list','badge'])assert.equal(reads.filter(r=>r===name).length,1);
  assert.equal(reads.filter(r=>r==='live').length,socketMode?0:1);
  if(socketMode){
   await page.evaluate(()=>{
    window.flicker=false;
    new MutationObserver(()=>{if(document.querySelector('.direct-connection.connecting'))window.flicker=true})
     .observe(document.body,{attributes:true,subtree:true,childList:true});
   });
   await stream.close();
   await page.waitForFunction(()=>calls.includes('live'));
   assert.equal(await page.evaluate(()=>window.flicker),false);
  }
  await page.locator('.direct-connection.online').waitFor();
  await snap('connected');
  await page.evaluate(()=>{window.network(false);window.tick()});
  await page.locator('.direct-connection.offline').waitFor();
  await snap('offline');
  await page.evaluate(()=>window.network(true));
  await page.getByText('پیام 3',{exact:true}).first().waitFor();
  await page.locator('.direct-connection.online').waitFor();
  await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{value:true,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
   window.tick();
   delete document.hidden;
   document.dispatchEvent(new Event('visibilitychange'));
   window.dispatchEvent(new Event('focus'));
  });
  await page.getByText('پیام 4',{exact:true}).first().waitFor();
  await page.locator('.direct-connection.online').waitFor();
  assert.equal(await page.locator('textarea').inputValue(),'پیش‌نویس پیام');
  assert.equal(await page.locator('#draft').inputValue(),'draft');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.evaluate(()=>{calls.length=0});
  await refresh.click();
  await page.waitForFunction(()=>calls.includes('directory')&&calls.includes('list')&&calls.includes('badge')&&calls.includes('recent:high'));
  await page.waitForFunction(()=>!document.querySelector('.workspace-messenger-refresh').disabled);
  assert.equal(await dialog.getByText('ساعت هم‌نفس',{exact:false}).count(),0);
  assert.equal(await dialog.locator('textarea').inputValue(),'پیش‌نویس پیام');
  await snap('refreshed');
  await close.click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.locator('#draft').inputValue(),'draft');
  assert(await page.locator('.workspace-messenger').evaluate(el=>document.activeElement===el));
  await page.locator('.workspace-messenger').click();
  assert.equal(await dialog.locator('textarea').inputValue(),'پیش‌نویس پیام');
  assert.equal(await page.locator('#draft').inputValue(),'draft');
  assert.deepEqual(errors,[]);
  console.log('PASS fullscreen, server time, refresh, draft retention and close',width);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
