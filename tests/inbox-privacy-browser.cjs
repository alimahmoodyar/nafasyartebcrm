const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
module.exports=async({staff,other,manager,buyer,a,run,api,request})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {DirectMessages} from './components/trace/direct-messages';
 createRoot(document.querySelector('main')).render(<DirectMessages accountId={window.fixture.userId}/>);`;
 const id=root+'/privacy-fixture.tsx';
 const output=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('privacyFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'privacyFixture',formats:['iife'],name:'Fixture'}}});
 const out=[output].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=(process.env.INBOX_CSS||'dist/client/_next/static/css')+'/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body messenger-fixture" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390])for(const u of [buyer,staff,other,manager,a]){
  const page=await browser.newPage({viewport:{width,height:860}});page.setDefaultTimeout(7500);
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:'window.fixture='+JSON.stringify({userId:u.userId})+';'+js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   if(p==='/')return route.fulfill({contentType:'text/html',body:html});
   if(p==='/api/inbox/live')return;
   if(p==='/api/inbox'){
    const res=await run(u,()=>api[req.method()](request(p+url.search,req.method(),req.postData()?req.postDataJSON():undefined)));
    if(!res.ok)errors.push(url.search+' '+res.status);
    return route.fulfill({status:res.status,contentType:res.headers.get('Content-Type'),body:Buffer.from(await res.arrayBuffer())});
   }
   return route.abort();
  });
  const dir=process.env.INBOX_BROWSER;
  const shot=what=>page.screenshot({path:path.join(dir,u.userId+'-'+width+'-'+what+'.png')});
  try{
   await page.goto('https://local.test/');
   const list=page.locator('.chat-thread-hit'),search=page.getByRole('searchbox');
   await list.first().waitFor();
   const names=()=>list.evaluateAll(els=>els.map(e=>JSON.parse(e.dataset.pairItem)[0]).sort());
   if(u===buyer)assert.deepEqual(await names(),[staff.userId,manager.userId]);
   const query=u===buyer?'expert-b':'buyer';
   const complete=page.waitForResponse(r=>r.url().includes('view=directory')&&!r.url().includes('page=first'));
   await search.fill(query);await complete;
   const expected=u===manager?7:u===staff?4:u===other?2:0;
   await page.waitForFunction(n=>document.querySelectorAll('.chat-thread-hit').length===n,expected);
   const contacts=await names();
   assert.equal(contacts.includes(buyer.userId),u===staff||u===manager);
   if(u===buyer)await search.fill('');
   await page.evaluate(()=>document.fonts.ready);
   await shot('search');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(u===buyer||u===staff||u===manager){
    const target=u===buyer?staff.userId:buyer.userId;
    await page.locator('.chat-thread-hit[aria-label^="'+target+'"]').first().click();
    const composer=page.locator('.direct-chat-input textarea');
    await composer.fill('پیام آزمایشی '+width);
    const sent=page.waitForResponse(r=>r.request().method()==='POST'&&['reply','create'].includes(r.request().postDataJSON().mode));
    await page.locator('.direct-chat-send').click();
    assert.equal((await sent).status(),200);
    await page.getByText('پیام آزمایشی '+width,{exact:true}).last().waitFor();
    await shot('conversation');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS messenger UI',width,u.userId,contacts.length);
  }catch(e){console.error(width,u.userId,errors);await shot('failed');throw e}
  finally{await page.close()}
 }}finally{await browser.close()}
};
