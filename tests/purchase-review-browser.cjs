// Run with BOOK pointing to the original xlsx. No real API, private data or credentials in the fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const X=require('xlsx'),wb=X.readFile(process.env.BOOK);
 const grid=X.utils.sheet_to_json(wb.Sheets['1405'],{header:1});
 const [,a,b]=grid,first=grid[1354];
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const id=root+'/review-screen-fixture.tsx';
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {MaterialFlow} from './components/trace/material-flow';
 createRoot(document.getElementById('root')).render(<MaterialFlow initialTab="materials" onWarehouseReceipt={()=>{}} embedded allowedTabs={['materials']} onSaved={()=>{}} onOpen={()=>{}}/>);
 `;
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v==='next/dynamic')return 'dynamic-mock';if(v.endsWith('reviewTest'))return id},load(v){if(v==='dynamic-mock')return 'export default function dynamic(){return function Placeholder(){return null}}';if(v===id)return src}}],build:{write:false,minify:false,rollupOptions:{output:{inlineDynamicImports:true}},lib:{entry:'reviewTest',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.MATERIAL_CSS||'dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(css,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true});
 try{
 for(const width of [1280,390,320]){
  const page=await browser.newPage({viewport:{width,height:930}});
  const errors=[],posts=[];let admin=false,stale=false;
  page.setDefaultTimeout(11000);page.on('pageerror',e=>errors.push(e.message));
  const materials=[first,a,b,['','','','','','','','','نمونه بدون کد'],first].map((r,i)=>({name:i===2?'مدل دیگر':r[8].trim(),code:String(907000000001+i),id:'material:test'+i,account:['77777777',a[7],b[7],'',''][i],unit:'عدد',revision:1,archived:0}));
  const html='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+styles+'</style><body><main class="company-workspace" id="root"></main><script>window.process={env:{NODE_ENV:"production"}};</script><script src="/fixture.js"></script></body></html>';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/')return route.fulfill({contentType:'text/html',body:html});
   if(p==='/api/flow')return route.fulfill({json:{roles:['inventory'],canReviewPurchases:admin,canImportAccountingMaterials:admin,entities:[]}});
   if(p==='/api/purchase-review'){
    if(route.request().method()==='GET')return route.fulfill({json:{items:url.searchParams.get('page')==='materials'?materials:[],next:null}});
    const input=route.request().postDataJSON();posts.push(input);
    if(stale)return route.fulfill({status:409,json:{error:'شناسنامه تغییر کرده است.'}});
    const material=materials.find(m=>m.id===input.id);
    return route.fulfill({json:{decision:{...input,material,changed:input.before!==input.after,kind:input.before===input.after?'description':'code',by:'مدیر آزمون',revision:material.revision+Number(input.before!==input.after),at:new Date().toISOString()}}});
   }
   return route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  async function shot(n){
   const el=page.locator('.purchase-review');
   await el.evaluate(async node=>{await Promise.all(node.getAnimations().map(anim=>anim.finished.catch(()=>{})))});
   const bounds=await el.boundingBox();assert(bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=width+1,JSON.stringify(bounds));
   assert(await el.evaluate(r=>r.scrollWidth<=r.clientWidth+1),'overflow');
   if(process.env.MATERIAL_SHOTS)await page.screenshot({path:path.join(process.env.MATERIAL_SHOTS,'purchase-'+n+'-'+width+'.png')});
  }
  await page.goto('https://local.test/');await page.locator('.material-catalog-search').waitFor();
  assert.equal(await button('تطبیق خرید حسابداری').count(),0);
  admin=true;await page.reload();await button('تطبیق خرید حسابداری').click();await shot('start');
  await page.locator('.purchase-review input[type=file]').setInputFiles(process.env.BOOK);
  const approve=button('تأیید تغییر کد');await approve.waitFor();await shot('preview');
  assert.equal(posts.length,0);assert((await page.locator('.pr-change').innerText()).includes(first[7]));
  await approve.click();await page.locator('.pr-receipt').waitFor();
  assert.equal(posts.length,1);assert.equal(posts[0].confirmed,true);assert.equal(posts[0].after,first[7]);
  assert.equal(await button('تأیید افزودن کد').isDisabled(),true);
  await button('بازگردانی').click();await button('تأیید بازگردانی').click();await approve.waitFor();assert.equal(posts[1].action,'undo');
  await button('رد پیشنهاد').click();await page.locator('.pr-receipt').waitFor();assert.equal(posts[2].action,'reject');
  const group=i=>page.locator('.pr-tabs button').nth(i).click();
  await group(1);await button('تأیید یکسان بودن کالا').waitFor();await group(2);
  await page.getByLabel('جست‌وجوی کد خرید').fill(first[7]);await page.locator('.pr-grid section button').filter({hasText:first[7]}).first().click();await button('تأیید افزودن کد').waitFor();
  await group(3);await button('تأیید سابقهٔ خرید').waitFor();await shot('supplier');
  stale=true;await button('تأیید سابقهٔ خرید').click();await page.locator('.purchase-review [role=alert]').waitFor();assert.equal(await button('تأیید سابقهٔ خرید').count(),0);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',width,'admin only, local file, approval, duplicate, reversal, rejection, all queues, stale data');
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
