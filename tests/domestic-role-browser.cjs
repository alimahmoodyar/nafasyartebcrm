const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {DomesticSupplyHome} from './components/trace/domestic-supply-home';
 import {roleProfiles} from './lib/role-profiles';
 const profile=roleProfiles.find(p=>p.id==='domestic');
 const part={id:'m',name:'فیلتر ورودی',code:'01',unit:'عدد',accountingCode:'01234567',revision:1};
 const row={id:'case',planId:'p',partCode:'01',name:part.name,reference:'D-01',supplier:'تأمین نمونه',state:'issued',needBy:'2026-12-24'};
 const need={...row,quote:{partCode:'01',round:1,supplierLinkId:''}};
 const supplier={id:'s',revision:1,canEditIdentity:true,canLink:true,data:{active:true,name:row.supplier,route:'domestic',supplierCode:'S01',status:'active',kind:'seller',legalType:'حقوقی',contact:'واحد فروش',phones:[],documents:[],lifecycleHistory:[]}};
 const line={...part,partCode:'01',materialId:'m',required:1000,shortage:1000,routes:['domestic'],round:1,stock:0,pipeline:0,pending:0};
 const plan={id:'p',revision:1,data:{reference:'D-01',productName:'محصول نمونه',state:'sourcing',needBy:row.needBy,finance:{status:'approved'},history:[],origin:"replenishment",bom:{version:1,lines:[]},count:1}};
 window.sent=[];window.nav=[];
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href),p=url.pathname,q=url.searchParams;
  if(opts.method==='POST'){window.sent.push(JSON.parse(opts.body));return Response.json({ok:true})}
  if(p==='/api/sourcing/domestic')return Response.json({tasks:[need],needs:[need],quotes:[row],cases:[row],orders:[row]});
  if(p==='/api/suppliers')return Response.json({canManage:true,suppliers:[supplier],links:[],materials:[part],orders:[],help:[],technicalAuthorities:[],canWriteHistory:true,roles:['domestic']});
  if(p==='/api/sourcing')return Response.json({roles:['domestic'],boms:[],receipts:[],work:[],staffingWarnings:[],materials:[part],warehouses:[],plans:q.has('id')?[]:[{...plan.data,id:plan.id,origin:'replenishment'}],products:[],plan,lines:[line],quotes:[],orders:[],suppliers:[supplier],links:[],supplierLinks:[],help:[],history:[],members:[],files:[]});
  throw Error('Unhandled fixture '+p);
 };
 const work=[{id:'one',title:'پیگیری خرید داخلی',context:part.name,section:'sourcing',target:'domestic:p'}];
 createRoot(document.querySelector('main')).render(<DomesticSupplyHome profile={location.hash==='#limited'?{...profile,links:[]}:profile} work={work} loading={false} onNavigate={(...args)=>window.nav.push(args)}/>);`;
 const id=root+'/role-review-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('roleReviewFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'roleReviewFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',()=>page.close().catch(()=>{}));
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,250))});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/api/warehouse/helpers'&&url.searchParams.has('thumb'))return route.fulfill({path:path.join(root,'tests/fixtures/material-reference.jpg')});
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   return p==='/'?route.fulfill({contentType:'text/html',body:html}):route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:true});

  async function check(screen){console.log(width,screen);
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),screen+' overflow '+width);
   if(await page.getByRole('dialog').count()){
    const overlap=await page.getByRole('dialog').evaluate(el=>{
     const title=el.querySelector('[data-slot="dialog-title"]'),close=el.querySelector('[data-slot="dialog-close"]');
     if(!title||!close)return false;
     const range=document.createRange();range.selectNodeContents(title);
     const rect=close.getBoundingClientRect();
     return Array.from(range.getClientRects()).some(r=>r.left<rect.right&&r.right>rect.left&&r.top<rect.bottom&&r.bottom>rect.top);
    });
    assert.ok(!overlap,screen+' close button overlaps title');
   }
   if(process.env.CENTRAL_SCREEN_DIR)await page.screenshot({path:path.join(process.env.CENTRAL_SCREEN_DIR,screen+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  }
  await page.goto('https://local.test/');
  const tool=key=>page.locator('[data-domestic-tool="'+key+'"]');
  const view=async name=>{await page.waitForTimeout(300);const txt=await page.locator('body').innerText();if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))console.log(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().left<0&&!e.closest('.tablewrap')).slice(0,10).map(e=>[e.tagName,e.className,e.clientWidth])));assert.doesNotMatch(txt,/Unhandled fixture/);await check('dom-'+name)};
  await tool('suppliers').waitFor();await view('home');
  await button('باز کردن کار: پیگیری خرید داخلی').click();await button('مشاهده همهٔ کارها').click();
  assert.deepEqual(await page.evaluate(()=>window.nav.map(x=>x[0])),['sourcing','tasks']);
  for(const key of ['suppliers','inbox','needs','quotes','orders','history']){
   await tool(key).click();await view(key);
   if(key==='suppliers'){await button('ثبت تأمین‌کننده').click();await page.getByRole('dialog').waitFor();await view('create');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
    await button('مشاهدهٔ پرونده').first().click();await view('detail');
    for(const [label,name] of [['ویرایش پرونده','edit'],['اتصال کالا','link'],['حذف تأمین‌کننده','retire']]){
     await button(label).first().click();await view(name);if(await page.getByRole('dialog').count()){await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})}
    }}
   if(key!=='suppliers'){
    const search=page.getByLabel('جست‌وجوی کالا، تأمین‌کننده یا مرجع');await search.fill('XX');await page.locator('article').first().waitFor({state:'hidden'});await search.fill('01');await page.locator('article').first().waitFor();
   }
   if(key==='inbox'){await button('ثبت پاسخ استعلام').click();await page.getByRole('dialog').waitFor();await view('response');await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})}
   if(key==='orders'||key==='history'||key==='quotes'){await button('باز کردن پرونده و انجام کار').click();await view(key+'-case')}
   if(key==='needs'){await button('مقایسه استعلام‌های این نیاز').click();await view('compare')}
   await button('خانهٔ نقش').click();
  }
  await tool('needs').click();await button('افزودن استعلام تأمین‌کننده').click();await view('new-quote');
  await page.getByText('افزودن یا تازه‌سازی تأمین‌کننده',{exact:true}).click();await view('quote-tools');
  await page.getByText('پاسخ منفی یا نیاز به پیگیری',{exact:true}).click();await page.getByRole('dialog').getByText('پیشنهاد نداد',{exact:true}).click();await view('unavailable');await page.getByRole('dialog').getByText('جست‌وجوی جایگزین',{exact:true}).click();await view('alternative');await page.getByRole('dialog').getByText('ارجاع فنی',{exact:true}).click();await view('technical');
  await page.goto('https://local.test/?scope#limited');await tool('inbox').waitFor();assert.equal(await tool('suppliers').count(),0);
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
