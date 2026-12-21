const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const id=root+'/material-code-fixture.tsx';
 const src=`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {MaterialFlow} from './components/trace/material-flow';
 import {WarehouseDossier} from './components/trace/warehouse-dossier';
 createRoot(document.getElementById('root')).render(location.search.includes('keeper')?<WarehouseDossier wid="w" warehouse="مرکزی"/>:<MaterialFlow initialTab="materials" onWarehouseReceipt={()=>{}} embedded allowedTabs={['materials']} onSaved={()=>{}} onOpen={()=>{}}/>);
 `;
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v==='next/dynamic')return 'dynamic-mock';if(v.endsWith('materialCodeFixture'))return id},load(v){if(v==='dynamic-mock')return 'export default function dynamic(){return function Placeholder(){return null}}';if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'materialCodeFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.MATERIAL_CSS||'dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(css,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:840}});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>console.error('PAGE',e.stack.slice(0,320)));
  let saved=false,commits=0,admin=true,failAccess=true,failIndex=true,failDetail=true;
  const reads=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const items=Array.from({length:81},(_,i)=>({name:'قطعهٔ نمونه '+(i+1),code:String(907100000000+i),oldCode:String(10000000+i),accountingCode:String(10000000+i)}));
  const first=items[0],key='material:'+first.oldCode;
  const html='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+styles+'</style><body><main class="company-workspace" id="root"></main><script>window.process={env:{NODE_ENV:"production"}};</script><script src="/fixture.js"></script></body></html>';
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/')return route.fulfill({contentType:'text/html',body:html});
   if(p==='/api/material-import'){
    const b=route.request().postDataJSON();
    assert.equal(b.catalog,'public-codes');assert(admin);
    if(b.mode==='preview')return route.fulfill({json:{items,snapshot:'preview'}});
    assert.deepEqual(b,{catalog:'public-codes',mode:'commit',snapshot:'preview',confirmed:true});commits++;saved=true;
    return route.fulfill({json:{saved:true,count:81}});
   }
   if(p==='/api/flow'){
    assert.equal(route.request().method(),'GET');
    const view=url.searchParams.get('view');reads.push(view);
    const material={id:key,type:'material',revision:1,data:{name:first.name,code:first.oldCode,accountingCode:first.accountingCode,hamnafasCode:saved?first.code:undefined,specs:'آلیاژ ۱۲'}};
    if(view==='material-catalog'){
     if(failAccess){failAccess=false;return route.abort('failed')}
     return route.fulfill({json:{roles:['inventory'],canImportAccountingMaterials:admin,canRegisterMaterialCodes:admin&&!saved,entities:[]}});
    }
    if(view==='material-index'){
     if(failIndex){failIndex=false;return route.fulfill({status:502,contentType:'text/html',body:'gateway'})}
     return route.fulfill({json:{entities:[material]}});
    }
    if(view==='material-detail'){
     assert.equal(url.searchParams.get('materialId'),key);
     if(failDetail){failDetail=false;return route.abort('failed')}
     return route.fulfill({json:{material:{...material,data:{...material.data,fields:[],unit:'عدد',kind:'raw',defaultLocations:{w:'8-6-3-2'}}},
      warehouses:[{id:'w',canReceive:true,data:{name:'مرکزی',active:true,locations:[]}}],bins:[{warehouseId:'w',location:'w|8-6-3-3'}],openingLabelsOpen:true}});
    }
    errors.push('unexpected full flow');return route.abort();
   }
   if(p.startsWith('/api/material-'))return route.fulfill({json:{photos:[],files:[],items:[],attachments:[]}});
   if(p==='/api/warehouse/helpers')return route.fulfill({json:{catalog:[{id:key,name:first.name,revision:1,unit:'عدد',code:first.code,legacyCode:first.oldCode,accountingCode:first.accountingCode,photos:1,location:'A'}],locations:[],pending:[],keeper:true}});
   return route.abort();
  });
  async function shot(name){
   if(process.env.MATERIAL_SHOTS)await page.screenshot({path:path.join(process.env.MATERIAL_SHOTS,name+'-'+width+'.png')});
  }
  await page.goto('https://local.test/');
  const review=page.getByText('بررسی کدهای یکسان',{exact:true});
  const retry=page.getByRole('button',{name:'تلاش مجدد',exact:true});
  await retry.waitFor();
  assert(!(await page.locator('body').innerText()).includes('Failed to fetch'));
  await shot('retry');
  await retry.click();await review.waitFor();
  assert.deepEqual(reads,['material-catalog','material-catalog']);
  const search=page.locator('.material-catalog-search input').first();
  await search.fill('آلیاژ 12');
  await page.getByText(/خطای 502/).waitFor();
  await review.click();
  const approve=page.getByText('تأیید و ثبت ۸۱ کد جدید',{exact:true});
  await approve.waitFor();
  assert.equal(await page.getByRole('dialog').locator('strong').count(),81);
  assert(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().width<=innerWidth&&e.getBoundingClientRect().bottom<=innerHeight));
  await page.waitForTimeout(320);
  await shot('review');
  await page.getByText('انصراف',{exact:true}).click();assert.equal(commits,0);
  await retry.click();
  await page.getByText(first.name,{exact:false}).first().waitFor();
  assert(!reads.includes('material-detail'));
  await page.getByText('مشاهده شناسنامه کالا',{exact:true}).click();
  await retry.click();
  await page.getByText(/مسیر تأمین/).first().waitFor();
  assert.equal(reads.filter(r=>r==='material-detail').length,2);
  await shot('detail');
  await page.getByText('ویرایش و تکمیل اطلاعات',{exact:true}).click();
  await page.getByText(/محل موجودی فیزیکی/).first().waitFor();
  const dialog=page.getByRole('dialog').first();
  assert((await dialog.innerText()).includes('8-6-3-3'));
  assert((await dialog.innerText()).includes('8-6-3-2'));
  await shot('edit');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await review.click();await approve.click();await review.waitFor({state:'hidden'});assert.equal(commits,1);
  await page.getByText(first.code,{exact:true}).first().waitFor();
  assert.equal(await review.count(),0);
  admin=false;
  await page.goto('https://local.test/?inventory');
  await page.getByText('تعریف کالا',{exact:true}).first().waitFor();
  assert.equal(await review.count(),0);
  for(const v of [first.code,first.oldCode]){
   await page.locator('.material-catalog-search input').first().fill(v);
   await page.getByText(first.code,{exact:true}).first().waitFor();
  }
  await shot('inventory');
  await page.goto('https://local.test/?keeper');
  for(const v of [first.code,first.oldCode]){
   await page.getByLabel('جست‌وجوی کالا').first().fill(v);
   await page.getByText(first.code,{exact:true}).first().waitFor();
   await page.getByText(first.oldCode,{exact:true}).first().waitFor();
  }
  await shot('keeper');
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',width,'admin preview / cancel / confirm, inventory and keeper dual search');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
