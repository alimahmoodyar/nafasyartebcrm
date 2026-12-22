const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
const {api,request,run,sql,user,admin,fields,post}=require('./development.cjs');
(async()=>{
 // Optional two-row, read-only snapshot comes from stdin only, never saved in source.
 const rows=process.argv.includes('--snapshot')?JSON.parse(fs.readFileSync(0,'utf8').trim()):['درخواست فرم قیمت','پیگیری درخواست ثبت‌شده'].map((title,i)=>({
  id:crypto.randomUUID(),owner:'person:sample',created:new Date().toISOString(),title,state:'new',kind:i?'bug':'feature',section:'آزمایش'
 }));
 assert.equal(rows.length,2);assert(rows.every(r=>r.owner===rows[0].owner&&r.state==='new'));
 const staff=user(rows[0].owner);staff.userId='local:'+rows[0].owner;
 for(const r of rows){
  const data={...fields,owner:r.owner,title:r.title,state:r.state,section:r.section,requester:'درخواست‌کنندهٔ نمونه',source:'direct',kind:r.kind,unit:'کارکنان',adminAttention:true,requesterAttention:false,history:[]};
  sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'development_request',?,1,?,?)").run(r.id,JSON.stringify(data),r.created,r.created);
 }
 const stranger=await post(user('another'),{mode:'create',...fields,title:'فقط برای همکار دیگر'});
 assert.equal(stranger.status,200);
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const id=root+'/development-fixture.tsx';
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {DevelopmentPanel} from './components/trace/development-panel';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 createRoot(document.getElementById('root')).render(<LayoutAccountProvider accountId={window.account} activeSection="development"><DevelopmentPanel accountId={window.account} demo={false} onReal={()=>{}}/></LayoutAccountProvider>);
 `;
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('developmentFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'developmentFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.DEVELOPMENT_CSS||'dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(css,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:840}}),errors=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  let actor=staff;
  await page.route('**/*',async route=>{
   const call=route.request(),url=new URL(call.url()),p=url.pathname;
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+styles+'</style><body><main class="company-workspace" id="root"></main><script>window.process={env:{NODE_ENV:"production"}};window.account='+JSON.stringify(actor.userId)+'</script><script src="/fixture.js"></script></body></html>'});
   if(p==='/api/development'){
    const method=call.method(),headers={'x-assistant-account':call.headers()['x-assistant-account']};
    const response=await run(actor,()=>api[method](request(p+url.search,method,call.postDataJSON(),headers)));
    return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
   }
   return route.abort();
  });
  const controls=page.locator('.development-queues button'),cards=page.locator('.development-row');
  async function shot(label){
   if(process.env.DEVELOPMENT_SHOTS)await page.screenshot({fullPage:true,path:path.join(process.env.DEVELOPMENT_SHOTS,label+'-'+width+'.png')});
  }
  const idle=async()=>{await page.getByText('در حال دریافت درخواست‌ها…',{exact:true}).waitFor({state:'hidden'});};
  async function changeFilter(click){
   const response=page.waitForResponse(r=>r.url().includes('/api/development?view=panel'));
   await click();assert.equal((await response).status(),200);await idle();
  }
  async function select(i){
   await changeFilter(()=>controls.nth(i).click());
   assert.equal(await controls.nth(i).getAttribute('aria-pressed'),'true');
  }
  await page.goto('https://test.local/');
  await controls.first().waitFor();await idle();await shot('mine');
  assert.deepEqual(await controls.locator('b').allTextContents(),['۲','۲','۰','۰']);
  assert.equal(await controls.first().getAttribute('aria-pressed'),'true');
  assert(await page.locator('.development-queues').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1&&el.getBoundingClientRect().bottom<innerHeight/2));
  const expectMine=async()=>{
   assert.equal(await cards.count(),2);
   for(const r of rows)assert.equal(await cards.getByText(r.title,{exact:true}).count(),1);
   assert(!(await page.locator('body').innerText()).includes('فقط برای همکار دیگر'));
  };
  await expectMine();await select(1);await expectMine();
  await shot('pending');
  for(const r of rows){
   await cards.getByText(r.title,{exact:true}).click();
   await page.locator('.development-detail h2').getByText(r.title,{exact:true}).waitFor();
   assert((await page.locator('.development-detail').innerText()).includes(r.id));
  }
  await select(2);assert.equal(await cards.count(),0);
  await select(3);assert.equal(await cards.count(),0);
  await select(0);await expectMine();
  const query=page.getByPlaceholder('عنوان، نام همکار یا بخش');
  await query.fill(rows[0].title);await changeFilter(()=>query.press('Enter'));
  assert.equal(await cards.count(),1);
  await select(1);assert.equal(await query.inputValue(),'');await expectMine();
  if(width===1280){
   await select(3);
   await page.getByText('درخواست جدید',{exact:true}).first().click();
   const form=page.locator('form').filter({hasText:'ثبت نیاز یا اشکال'});
   for(const [i,value] of ['درخواست تازه برای آزمون','نمونه','شرح مشکل','راه حل'].entries())await form.locator('input[required], textarea[required]').nth(i).fill(value);
   await form.getByText('تأیید متن و ارسال برای مدیر').click();
   await page.locator('.development-detail h2').getByText('درخواست تازه برای آزمون',{exact:true}).waitFor();await idle();
   assert.equal(await controls.first().getAttribute('aria-pressed'),'true');
   assert.equal(await cards.count(),3);
  }
  actor=admin;await page.reload();
  await page.locator('select option[value=inbox]').waitFor({state:'attached'});await idle();
  assert.equal(await controls.count(),0);
  assert.equal(await page.locator('select').first().inputValue(),'inbox');
  assert.equal(await cards.count(),width===1280?4:3);
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS',width,'both personal records, counts, details, privacy, filter reset and admin inbox');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
