const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {LineWarehouseHome} from './components/trace/line-manager-home';
 import {LineStoreCustody} from './components/trace/worker-custody-panel';
 import {BuildProjectsPanel} from './components/trace/build-projects-panel';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {roleProfiles} from './lib/role-profiles';
 import {resolveRoleAssignment} from './lib/permissions';
 const permissions=resolveRoleAssignment({roles:['production_store_assistant'],warehouses:['line'],warehouseResponsibilities:[{warehouseId:'line',role:'inventory'}]});
 const user={userId:'keeper',isAdmin:false,assignedProfileIds:['line-store'],permissions};
 const profile=roleProfiles.find(p=>p.id==='line-store');
 const work=[{id:'one',title:'اصلاح مغایرت برگشت مواد',context:'خط مونتاژ',section:'routine-production',target:'worker-custody:line-return:r:1'},
 {id:'two',title:'دریافت و شمارش خروجی کارگر',section:'routine-production',target:'worker-custody:output:o:2'}];
 window.scans=0;window.calls=[];
 window.addEventListener('nafasyar-workflow-scan',()=>window.scans++);
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href);
  window.calls.push([url.pathname,opts.method||'GET']);
  if(opts.method==='POST')return Response.json({error:'fixture is read only'},{status:403});
  if(url.pathname==='/api/worker-inventory')return Response.json({
   positions:[],stock:[],needs:[],builds:[],outputs:[{id:'o:2',revision:1,data:{state:'awaiting_receipt',positionName:'مونتاژ',good:3}}],
   lineReturns:[{id:'r:1',revision:2,data:{state:'discrepancy',warehouseName:'مرکزی',quantity:2000}},{id:'r:2',data:{state:'pending',warehouseName:'مرکزی',quantity:3000}}],
   centralWarehouses:[],scrapTransfers:[],scrapSaleRequests:[],nonconforming:[]});
  if(url.pathname==='/api/build-projects')return Response.json({roles:{engineering:true,manager:true,financial:true},members:[],projects:[{id:'p',revision:2,data:{title:'پروژه آزمایشی',requests:[],executionVersion:2,units:[]}}]});
  if(url.pathname==='/api/project-execution')return Response.json({roles:{inventory:true,foreman:true},positions:[],stock:[],project:{id:'p',revision:2,data:{units:[{id:'u',title:'تجهیز آزمایشی',executionState:'awaiting_finalization',lineActions:{finalize:true},reconciliation:{state:'approved'}}]}}});
  if(url.pathname==='/api/flow')return Response.json({roles:['inventory'],warehouseIds:['line'],warehouses:[],entities:[],rows:[],balances:[],boms:[],lowStock:[],slots:[]});
  if(url.pathname==='/api/warehouse/stock')return Response.json({entries:[],warehouses:[]});
  return Response.json({},{status:404});
 };
 function Fixture(){
  const [[section,target],navigate]=useState(['','']);
  const go=(s,t='')=>navigate([s,t]);
  if(!section)return <LineWarehouseHome profile={location.hash==='#limited'?{...profile,links:profile.links.filter(x=>x.section!=='build-projects')}:profile}
    work={work} loading={false} onNavigate={go} onExit={()=>go('personal')}/>;
  return <><button type="button" onClick={()=>go('')}>خانه نقش</button>
    {section==='routine-production'?<LineStoreCustody focus={target.slice('worker-custody:'.length)}/>:
     section==='build-projects'?<BuildProjectsPanel lineStore initialTab="execution" targetId={target}/>:
     section==='warehouse'?<WarehouseHub lineOnly user={user} scanInHeader records={[]} demo={false} targetId={target} onSaved={()=>{}} onOpen={()=>{}} onNavigate={go}/>:<p>{section}</p>}
  </>;
 }
 createRoot(document.querySelector('main')).render(<Fixture/>);`;
 const id=root+'/line-store-fixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('lineStoreFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'lineStoreFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css='dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body warehouse-compact-pilot" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,250))});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),p=url.pathname;
   if(url.host!=='local.test')return route.abort();
   if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
   if(p==='/fonts/Vazirmatn.woff2'||p.startsWith('/brand/'))return route.fulfill({path:path.join(root,'public',p)});
   return p==='/'?route.fulfill({contentType:'text/html',body:html}):route.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const tile=name=>page.locator('[data-line-tool="'+name+'"]');
  async function check(screen){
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
   if(process.env.LINE_SCREEN_DIR)await page.screenshot({path:path.join(process.env.LINE_SCREEN_DIR,screen+'-'+width+'.png'),fullPage:true,animations:'disabled'});
  }
  await page.goto('https://local.test/');
  await tile('stock').waitFor();
  assert.equal(await page.locator('[data-line-tool]').count(),6);
  await check('home');
  await button('اسکن لیبل').click();assert.equal(await page.evaluate(()=>window.scans),1);
  for(const [key,label] of [['workers','تحویل مواد به کارگر'],['returns','ارسال مواد از خط به مرکزی'],['output','بررسی و تأیید دریافت'],['projects','قطعات و تحویل پروژه'],['stock','موجودی'],['inbound','درخواست مواد از انبار']]){
   console.log(width,key);
   await tile(key).click();
   await page.getByText(label,{exact:false}).first().waitFor().catch(async e=>{console.error((await page.locator('body').innerText()).slice(0,320),await page.evaluate(()=>window.calls.slice(-3)));throw e});
   if(key==='stock')await page.getByRole('table').waitFor();
   if(key==='projects'){
    await page.locator('select').first().selectOption('p');
    await button('نهایی‌سازی توسط انباردار خط').waitFor();
   }
   await check(key);
   assert.doesNotMatch((await page.getByRole('button').allTextContents()).join(' '),/تعیین ذخیره قطعه|تنظیم دوره شمارش|تأیید دریافت مرکزی|تعریف جایگاه تولید|پروژه جدید|هزینه و تعهدات|تأیید مسئول خط|اعلام پایان ساخت|زمان کار|کارتابل تولید/);
   if(['workers','returns','output','projects','inbound'].includes(key)){
    await button(key==='projects'?'نهایی‌سازی توسط انباردار خط':label).click();
    await page.getByRole('dialog').waitFor();await check('form-'+key);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
   }
   await button('خانه نقش').click();
  }
  for(const [i,title] of ['اصلاح مغایرت برگشت','تأیید دریافت خروجی و مصرف مواد'].entries()){
   await page.locator('.line-manager-job button').nth(i).click();
   await page.getByRole('dialog').getByText(title,{exact:true}).waitFor();await check('work'+i);
   await page.keyboard.press('Escape');
   assert.doesNotMatch(await page.locator('body').innerText(),/تنظیم دوره شمارش|تأیید دریافت مرکزی|درخواست فروش ضایعات/);
   await button('خانه نقش').click();
  }
  await button('مشاهده همهٔ کارها').click();await page.getByText('tasks',{exact:true}).waitFor();
  assert.ok((await page.evaluate(()=>window.calls)).every(([,method])=>method==='GET'));
  await page.goto('https://local.test/?scope=restricted#limited');await tile('stock').waitFor();
  assert.equal(await tile('projects').count(),0);
  await button('بازگشت به خانهٔ من').click();await page.getByText('personal',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
 console.log('PASS line-store desktop and mobile, cards, forms, task focus, reduced access and scanner event');
})().catch(e=>{console.error(e);process.exitCode=1});
