// Run with DOSSIER_BROWSER=1 node tests/warehouse-helpers.cjs. Browser requests go only to the in-memory handlers.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
module.exports=async({sql,insert,wh,context,api,plain,admin,load,a,stockReport,labelsApi,base})=>{
 const vite=await import(require('node:url').pathToFileURL(require.resolve('vite')));
 if(!a.actingRole){
  const memberId=await load('lib/duties.ts').memberId(a);
  insert('member-role-assignment:'+memberId,'member_role_assignment',{memberId,bindings:[{profileId:'central-store',warehouseIds:[wh.id,'a']}]});
  const stores=[wh.id,'a'].map(id=>({id,data:{name:id===wh.id?'انبار مرکزی':'مرجع پرند',active:true,warehouseType:'storage'}}));
  a={...a,permissions:load('lib/profile-review.ts').profileSession(admin,'central-store',stores).permissions};
 }
 const id=root+'/dossier-fixture.tsx';
 const src=`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {RoleOperationBanner} from './components/trace/role-operation-banner';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {WarehouseDossier} from './components/trace/warehouse-dossier';
 import {EmployeeHome} from './components/trace/employee-home';
 import {employeeWorkspaces} from './lib/employee-workspaces';
 import {centralWarehouseMenus} from './lib/central-warehouse-menu';
 import {MaterialFlow} from './components/trace/material-flow';
 import {WorkflowScanButton} from './components/trace/workflow-scan-button';
 import {WarehouseStockPanel} from './components/trace/warehouse-stock-panel';
 const params=new URLSearchParams(location.search);
 const actor=${JSON.stringify(a)};
 const store={id:'${wh.id}',name:'پرند',central:!params.has('other'),profileId:'central-store'};
 // Even a similarly named noncentral assignment must not select the new desk.
 if(params.has('other'))store.name='انبار مرکزی';
 const assignedWorkspaces=employeeWorkspaces(actor,['central-store'],[store]);
 window.expected=centralWarehouseMenus(actor,store.central).flatMap(menu=>menu.links);
 window.opened=[];
 window.addEventListener('nafasyar-workflow-scan',()=>window.scan=true);
 createRoot(document.querySelector('main')).render(params.has('profiles')
  ?<RoleTestingPanel user={{name:'مدیر آزمون',isAdmin:true,permissions:{}}} onProfile={()=>{}} onNavigate={()=>{}}/>
  :<>{actor.actingRole&&!params.has('helper')&&<RoleOperationBanner role={actor.actingRole} name={actor.name} exit={async()=>{window.exited=true}}/>}{params.has('desk')
  ?<><WorkflowScanButton title="اسکن بارکد"/><EmployeeHome user={{...actor,assignedWorkspaces}} apps={[]} onNavigate={(section,target)=>window.opened.push({section,target})}/></>
  :params.has('material')
  ?<MaterialFlow embedded demo={false} initialTab="materials" onSaved={()=>{}} onOpen={()=>{}}/>
  :params.has('stock')
  ?<WarehouseStockPanel demo={false} user={{isAdmin:false,permissions:{}}} onOpen={()=>{}}/>
  :<WarehouseDossier wid="${wh.id}" warehouse={params.has('keeper')?'پرند':'انبار مرکزی'}/>}</>);
 `;
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},
  plugins:[{name:'dossier',resolveId(v){if(v.endsWith('dossierFixture'))return id},load(v){if(v===id)return src}}],
  build:{write:false,minify:false,lib:{entry:'dossierFixture',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const css=process.env.DOSSIER_CSS||'dist/client/_next/static/css/';
 const styles=fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(css,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body warehouse-compact-pilot" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const output=process.env.DOSSIER_EVIDENCE;
 const capture=async(page,name)=>{
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  if(output)await page.screenshot({path:path.join(output,name+'.png'),fullPage:true,animations:'disabled'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' has horizontal overflow');
 };
 const errors=[];
 const button=(p,name)=>p.getByRole('button',{name,exact:true});
 try{for(const width of [1280,390]){
  const code=width===1280?'907123451280':'907123450390',mid='material:'+code;
  insert(mid,'material',{code,name:'زانویی مسی نمونه '+width,unit:'عدد',kind:'raw',stockCategory:'raw',fields:[]});
  const receipt='r-'+width;
  const otherBins=width===1280?['8-6-3-3','8-6-3-4']:['8-6-3-5','8-6-3-6'];
  sql.prepare("INSERT INTO records(id,kind,payload,created) VALUES(?,'batch',?,?)").run(receipt,JSON.stringify({code:receipt,partCode:code,warehouseId:wh.id,part:'زانویی مسی نمونه',unit:'عدد',quantity:'2'}),new Date().toISOString());
  insert(receipt,'receipt',{batchId:receipt,warehouseId:wh.id,materialId:mid,state:'stored',quantity:2000,accepted:2000});
  sql.prepare("INSERT INTO inventory_batches(batch_id,part_code,unit,created) VALUES(?,?,?,?)").run(receipt,code,'عدد',new Date().toISOString());
  if(a.actingRole||process.env.DESK_QUICK)sql.prepare("INSERT INTO inventory_balances(id,item_id,warehouse,quantity) VALUES(?,?,'raw',2000)").run(receipt+'@raw',receipt);
  for(const bin of otherBins)sql.prepare('INSERT INTO flow_slots(location,batch_id,quantity) VALUES(?,?,1000)').run(wh.id+'|'+bin,receipt);
  let polls=0;
  const open=async(actor)=>{
   const c=await browser.newContext({viewport:{width,height:930},serviceWorkers:'block'});
   await c.addInitScript(()=>{window.print=()=>{window.printCalled=true}});
   await c.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!==base)return route.abort();
    if(p==='/')return route.fulfill({contentType:'text/html',body:html});
    if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
    if(p==='/fonts/Vazirmatn.woff2')return route.fulfill({path:path.join(root,'public',p)});
    if(p==='/api/role-profiles'){
     if(req.method()==='POST'){
      const payload=req.postDataJSON();
      assert.equal(payload.operate,true);assert.equal(payload.profileId,'central-store');assert.equal(payload.buyerId,wh.id);
      return route.fulfill({json:{saved:true}});
     }
     return route.fulfill({json:{profiles:load('lib/role-profiles.ts').roleProfiles,centralWarehouseId:wh.id}});
    }
    if(p==='/api/tasks'&&url.searchParams.get('view')==='process-history'){
     assert(url.searchParams.get('workspace'));
     return route.fulfill({json:{rows:[
      {id:'done',process:'task:duty',date:'2026-10-12',status:'انجام‌شده',title:'رسید بسته',reference:'D',task:{data:{answer:'پاسخ ثبت‌شدهٔ نمونه'}}},
      {id:'submitted',date:'2026-10-12',status:'در انتظار بررسی',waiting:true,title:'منتظر پاسخ مسئول',reference:'W',section:'flow',process:'issue',target:'fixture-issue'}
     ]}});
    }
    if(p==='/api/tasks')return route.fulfill({json:{memberId:'keeper',tasks:[
    ],positionWork:[{id:'sample',title:'تحویل نمونه',sourceId:'order',section:'warehouse',state:'pending',priority:'urgent',due:'2020-03-12',target:'warehouse:{"source":"flow","target":"order","view":"requests"}',materialId:'material:90721000'+String(width).padStart(4,'0')}]}});
    if(p==='/api/inbox')return route.fulfill({json:{summary:{unread:0}}});
    if(p==='/api/sales/office')return route.fulfill({json:{enabled:false}});
    const handler=p==='/api/flow'?load('app/api/flow/route.ts'):p==='/api/warehouse/history'?load('app/api/warehouse/history/route.ts'):p==='/api/warehouse/helpers'?api:p==='/api/batch-labels'?labelsApi:p==='/api/warehouse/stock'?stockReport:null;
    if(p==='/api/flow'&&req.method()==='GET'&&!url.searchParams.has('view')){
     return route.fulfill({json:{roles:['inventory'],canEditMaterials:true,warehouseIds:['raw'],
      warehouses:[{id:'a',canReceive:true,data:{name:'انبار نمونه',active:true,warehouseType:'storage',locations:[]}}],
      entities:[{type:'material',id:'material:11',revision:1,data:{name:'زانویی آزمایشی',unit:'عدد',fields:[],kind:'raw',code:'11',defaultLocations:{a:'A-2-2-2'}}},
       {type:'receipt',id:'lot',data:{warehouseId:'a',materialId:'material:11',state:'stored'}}],
      balances:[],rows:[],slots:[{batch_id:'lot',location:'a|F-01-01',quantity:2000}]}});
    }
    if(!handler)return p.startsWith('/api/material-')?route.fulfill({json:{items:[],files:[],attachments:[]}}):route.abort();
    if(url.searchParams.get('view')==='review')polls++;
    const method=req.method(),request=new Request(req.url(),{method,headers:{...req.headers(),origin:base},body:req.postDataBuffer()});
    const r=await context.run(actor,()=>actor.actingRole&&(method==='POST'||p==='/api/batch-labels')
      ?load('lib/role-operation-audit.ts').auditedRoleRequest(request,p,()=>handler[method](request))
      :handler[method](request));
    const body=Buffer.from(await r.arrayBuffer());
    if(!r.ok)errors.push(p+' '+r.status+' '+body.toString().slice(0,140));
    await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers.entries()),body});
   });
   const page=await c.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.on('dialog',d=>d.accept());
   page.setDefaultTimeout(11000);
   await page.goto(base+'/?'+(actor===a?'keeper':'helper'));
   await page.locator('.wd-search input').fill(code);
   await capture(page,'catalog-'+(actor===a?'keeper-':'helper-')+width);
   await button(page,'باز کردن شناسنامه').click();
   return page;
  };
  const h=await open(plain);
  const kAdminOnly=!!process.env.DESK_ONLY;
  let k;
  if(!kAdminOnly&&!process.env.DESK_QUICK){
  await button(h,'ویرایش، عکس و جانمایی').click();
  for(const [idx,value] of ['8','6','3','2'].entries())await h.locator('input[pattern]').nth(idx).fill(value);
  await h.locator('input[type=file]').setInputFiles('tests/fixtures/material-reference.jpg');
  await button(h,'ارسال برای تأیید مسئول انبار').click();
  await h.getByText('پیشنهاد در انتظار تأیید مسئول انبار').waitFor();
  assert.equal(await h.getByRole('link',{name:'چاپ لیبل بچ'}).count(),0);
  assert.equal(await button(h,'تأیید و ثبت تغییرات').count(),0);
  await capture(h,'helper-pending-'+width);
  k=await open(a);
  await button(k,'تأیید و ثبت تغییرات').waitFor();
  await capture(k,'keeper-proposal-'+width);
  await button(k,'تأیید و ثبت تغییرات').click();
  await k.getByText('آمادهٔ ساخت بچ',{exact:true}).waitFor();
  await capture(k,'keeper-ready-'+width);
  await h.bringToFront();
  if(width===390)await h.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await h.getByText('آمادهٔ ساخت بچ',{exact:true}).waitFor({timeout:27000});
  assert(polls>0);
  const log=await h.locator('.wd-log').innerText();
  assert(log.includes(plain.name)&&log.includes(a.name)&&!log.includes('نامشخص'));
  assert(!(await h.locator('body').innerText()).includes('ارسال برای تأیید انباردار انجام شد'));
  await capture(h,'helper-ready-'+width);
  const available=p=>p.locator('.helper-opening-form article bdi').allTextContents();
  assert.deepEqual(await available(h),['8-6-3-2',...otherBins]);
  await h.locator('[name=bin0]').check();
  await h.locator('[name=lot0]').fill('LOT-A');
  await button(h,'ساخت بچ و آماده‌سازی لیبل').click();
  const link=h.getByRole('link',{name:'چاپ لیبل بچ',exact:true});
  await h.getByText('بعضی محل‌ها بدون بچ‌اند',{exact:true}).waitFor();
  await link.waitFor();
  assert.deepEqual(await available(h),otherBins);
  await capture(h,'helper-issued-'+width);
  const [label]=await Promise.all([h.waitForEvent('popup'),link.click()]);
  await label.waitForLoadState('domcontentloaded');
  const batch=sql.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.partCode')=?").all(code);
  assert.equal(batch.length,1);
  const data=JSON.parse(batch[0].payload);
  assert.equal(data.openingLocation,'8-6-3-2');
  assert.equal(data.openingLabel,true);
  assert.equal(sql.prepare('SELECT count(*) n FROM inventory_balances WHERE item_id=?').get(batch[0].id).n,0);
  assert((await label.content()).includes(data.code));
  assert((await label.content()).includes(data.openingLocation));
  assert(await label.locator('svg').count());
  const pdf=await label.pdf({preferCSSPageSize:true,printBackground:true});
  assert(pdf.length>1000);
  if(output)fs.writeFileSync(path.join(output,'print-'+width+'.pdf'),pdf);
  await k.reload();
  await k.locator('.wd-search input').fill(code);
  await button(k,'باز کردن شناسنامه').click();
  const reprint=k.getByRole('link',{name:'چاپ مجدد لیبل'});
  await reprint.waitFor();
  const [again]=await Promise.all([k.waitForEvent('popup'),reprint.click()]);
  await again.waitForLoadState('domcontentloaded');
  assert((await again.content()).includes(data.code));
  assert((await again.content()).includes(data.openingLocation));
  assert.equal(await reprint.getAttribute('href'),await link.getAttribute('href'));
  assert.deepEqual(await available(k),otherBins);
  await capture(k,'keeper-reprint-'+width);
  await k.locator('[name=bin0]').check();
  await k.locator('[name=lot0]').fill('LOT-A');
  await button(k,'ساخت بچ و آماده‌سازی لیبل').click();
  await k.getByRole('link',{name:'چاپ لیبل بچ',exact:true}).waitFor();
  await k.getByText(/لات LOT-A/).nth(1).waitFor();
  assert.deepEqual(await available(k),otherBins.slice(1));
  await h.reload();
  await h.locator('.wd-search input').fill(code);
  await h.getByRole('button',{name:/^بچ آغازین/}).click();
  await button(h,'انتخاب برای ساخت و چاپ لیبل').click();
  await h.locator('[name=bin0]').waitFor();
  assert.deepEqual(await available(h),otherBins.slice(1));
  await button(h,'ساخت بچ و آماده‌سازی لیبل').click();
  await h.getByText('بعضی محل‌ها بدون بچ‌اند',{exact:true}).waitFor({state:'hidden'});
  await link.waitFor();
  assert.deepEqual(await available(h),[]);
  const other=h.locator('details').filter({hasText:'8-6-3-2'}).last();
  await other.locator('summary').click();
  await other.locator('[name=manufacturerLot]').fill('LOT-B');
  await button(h,'آماده‌سازی لیبل این لات').click();
  await h.getByText(/لات LOT-B/).first().waitFor();
  const records=sql.prepare("SELECT id,payload FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.partCode')=?").all(code);
  assert.equal(records.length,4);
  assert.equal(new Set(records.map(b=>JSON.parse(b.payload).code)).size,4);
  assert(records.some(b=>b.id===batch[0].id&&b.payload===batch[0].payload));
  assert.equal(await h.getByRole('link',{name:'چاپ مجدد لیبل'}).count(),3);
  await capture(h,'helper-complete-'+width);
  // Keeper still has the old last bin on screen. A stale click must not issue twice.
  await button(k,'ساخت بچ و آماده‌سازی لیبل').click();
  await k.getByText(/وضعیت صدور این کالا تغییر کرده است/).waitFor();
  assert.equal(errors.length,1);
  assert.match(errors.shift(),/^\/api\/warehouse\/helpers 409 .*وضعیت صدور/);
  assert.equal(sql.prepare("SELECT count(*) n FROM records WHERE kind='batch' AND json_extract(payload,'$.openingLabel')=1 AND json_extract(payload,'$.partCode')=?").get(code).n,4);
  await button(k,'بازگشت به فهرست').first().click();
  await k.locator('.wd-search input').fill('Item 15');
  await button(k,'باز کردن شناسنامه').click();
  await k.getByText(/عکس فعال کالا برای ساخت بچ لازم است/).waitFor();
  const missing=await k.locator('.wd-card').last().innerText();
  assert(missing.includes('F-01-03')&&missing.includes('ثبت شده است'));
  assert(!missing.includes('جانمایی کالا را تکمیل'));
  await capture(k,'photo-only-'+width);
  }else k=await open(a);
  if(!process.env.DESK_QUICK){
  await k.goto(base+'/?stock');
  if(a.actingRole){
   await k.locator('button.warehouse-stock__code').filter({hasText:code}).first().waitFor();
   const quarantine=k.locator('button.warehouse-stock__code').filter({hasText:/^11$/});
   const scopedRow=await quarantine.locator('xpath=ancestor::tr').innerText();
   assert(scopedRow.includes('Quarantine')&&!scopedRow.includes('F-01-01')&&!scopedRow.includes('A-2-2-2'));
   await capture(k,'admin-stock-'+width);
  }else{
  await k.locator('button.warehouse-stock__code').filter({hasText:/^11$/}).first().click();
  const stock=k.getByRole('dialog');
  await stock.getByText('A-2-2-2',{exact:true}).first().waitFor();
  assert((await stock.innerText()).includes('F-01-01'));
  await stock.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))});
  await capture(k,'stock-'+width);
  if(output)await stock.screenshot({path:path.join(output,'stock-dialog-'+width+'.png'),animations:'disabled'});
  }
  await k.goto(base+'/?material');
  await k.getByLabel(/جست‌وجوی کالا/).first().fill('11');
  await button(k,'ویرایش و تکمیل اطلاعات').click();
  const placement=k.locator('.flow-card').filter({has:k.getByText('جانمایی در انبارهای مجاز',{exact:true})}).last();
  await placement.scrollIntoViewIfNeeded();
  assert((await placement.innerText()).includes('A-2-2-2'));
  assert((await placement.innerText()).includes('F-01-01'));
  assert(await placement.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(output)await placement.screenshot({path:path.join(output,'material-'+width+'.png')});
  }
  await require('./central-keeper-desk.cjs')({k,h,width,base,sql,insert,wh,capture,button,output});
  if(a.actingRole){
   await button(k,'خروج از نقش').click();assert(await k.evaluate(()=>window.exited));
   await k.goto(base+'/?profiles');
   await button(k,'عملیات واقعی مدیر').click();
   await k.getByRole('searchbox').fill('مرکزی');
   const central=k.getByRole('button',{name:/مسئول انبار مرکزی.*ورود به عملیات واقعی/});
   await central.waitFor();await capture(k,'profiles-'+width);
   await Promise.all([k.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/api/role-profiles')),central.click()]);
   const log=sql.prepare("select * from access_audit where action='role_operation_completed' and actor=? and json_extract(after,'$.ids.mode')='opening_labels' order by rowid desc").get(a.userId);
   assert(log);assert(JSON.parse(log.after).batchIds.length);
   const id=JSON.parse(log.after).batchIds[0];
   assert(sql.prepare("select 1 from access_audit where action='role_operation_completed' and actor=? and target=? and json_extract(after,'$.route')='/api/batch-labels'").get(a.userId,id));
  }
  await k.context().close();await h.context().close();
  if(!kAdminOnly&&!process.env.DESK_QUICK)console.log('PASS',width,'two sessions, photo and rack, review, auto-refresh, three bins, two lots, zero-stock opening, label PDF and reprint',polls);
  if(a.actingRole)console.log('PASS administrator audit: approval, batch IDs, label access, role selection and exit',width);
 }
 assert.deepEqual(errors,[]);
 }catch(e){
  console.error(errors);
  for(const c of browser.contexts())for(const p of c.pages())console.error((await p.locator('body').innerText().catch(()=>'' )).slice(-540));
  throw e;
 }finally{await browser.close()}
};
