const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {LineManagerHome} from './components/trace/line-manager-home';
 import {BuildProjectsPanel} from './components/trace/build-projects-panel';
 import {MaterialFlow} from './components/trace/material-flow';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {roleProfiles} from './lib/role-profiles';
 import {resolveRoleAssignment} from './lib/permissions';
 import {RoutineProductionPanel} from './components/trace/routine-production-panel';
 const user={userId:'foreman',isAdmin:false,assignedProfileIds:['line-manager'],permissions:resolveRoleAssignment({roles:['production']})};
 const profile=roleProfiles.find(p=>p.id==='line-manager');
 const part={id:'m',name:'فیلتر ورودی',code:'01',unit:'عدد',accountingCode:'01234567',revision:1};
 const work=[{id:'one',title:'انبارگردانی دوره‌ای کارگر',context:'خط تولید',section:'routine-production',target:'worker-custody'}];
 const positions=[{id:'w',name:'ایستگاه مونتاژ'}];
 window.sent=[];
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href),p=url.pathname;
  if(opts.method==='POST'){window.sent.push(JSON.parse(opts.body));return Response.json({ok:true})}
  if(p==='/api/build-projects')return Response.json({roles:{production:true,foreman:true},help:[],members:positions,projects:[{id:'p',revision:2,data:{title:'پروژه آزمایشی',requests:[],executionVersion:2,units:[],issues:[],commitments:[],movements:[],budgets:[],times:[],stocks:[],history:[],expenses:[],costs:[]}}]});
  if(p==='/api/project-execution')return Response.json({roles:{foreman:true},positions,stock:[],project:{id:'p',revision:2,data:{units:[{id:'u',title:'تجهیز آزمایشی',executionState:'awaiting_line_approval',reconciliation:{state:'pending_approval',lines:[]}}]}}});
  if(p==='/api/warehouse/movements')return Response.json({warehouses:[],stock:[],transfers:[],historicalWarehouses:[]});
  if(p==='/api/flow')return Response.json({roles:['production'],warehouseIds:[],warehouses:[],entities:[{id:'m',data:part,type:'material'}],rows:[],balances:[],boms:[],lowStock:[],slots:[]});
  if(p==='/api/production')return Response.json({boms:[],effectiveBoms:[],initialized:[],orders:[],balances:[],materials:[part],openingHistory:[],warehouses:[]});
  if(p==='/api/routine-production')return Response.json({roles:{staff:true,foreman:true,canPlanFinished:true},line:[],movements:[],quality:[],jobs:[],lots:[],routes:[],materials:[part],salesDemand:[],policies:[],products:[],help:['راهنمای خط تولید'],members:positions,warehouses:[],dailyPlans:[],plans:[],inbox:{orders:[],jobs:[],quality:[]}});
  if(p==='/api/worker-inventory')return Response.json({supervision:true,positions,stock:[{warehouse:'worker:w',item_id:'b',batch:{code:'B1',partCode:'01',unit:'عدد'},quantity:1000}],needs:[],countRounds:[],materials:[part],nonconforming:[{id:'nc',revision:1,data:{state:'pending',reason:'عیب مونتاژ',remaining:1000}}]});
  if(p==='/api/project-work')return Response.json({projects:[],members:[],dailyWorks:[],me:'foreman'});
  throw Error('Unhandled fixture '+p);
 };
 function Fixture(){
  const [[section,id],go]=useState(['','']);
  const navigate=(s,t='')=>go([s,t]);
  window.home=()=>go(['','']);
  if(!section)return <LineManagerHome profile={profile} work={work} loading={false} onNavigate={navigate}/>;
  if(section==='build-projects')return <BuildProjectsPanel targetId={id}/>;
  if(section==='routine-production')return <RoutineProductionPanel targetId={id} finishedProduction={(plan,save,device)=><MaterialFlow demo={false} onOpen={()=>{}} onSaved={save} initialSourcingPlanId={plan} targetId={device||''} allowedTabs={['plans','builds','analysis']} initialTab="plans"/>}/>;
  return <WarehouseHub user={user} scanInHeader records={[]} demo={false} targetId={id} onSaved={()=>{}} onOpen={()=>{}} onNavigate={navigate}/>;
 }
 createRoot(document.querySelector('main')).render(<Fixture/>);`;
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
  const tools=page.locator('[data-foreman-tool]');
  await tools.first().waitFor();assert.equal(await tools.count(),4);await check('fore-home');
  const view=async name=>{if(['diagnosis','approve','correction','plan','count','reserve','cycle'].includes(name))await page.getByRole('dialog').waitFor();await page.waitForTimeout(240);assert.doesNotMatch(await page.locator('body').innerText(),/Unhandled fixture/);await check('fore-'+name)};
  const open=async key=>{await page.evaluate(()=>window.home());await page.locator('[data-foreman-tool="'+key+'"]').click();await view(key)};
  const use=async (label,key)=>{await page.getByText(label,{exact:true}).filter({visible:true}).last().click();await view(key)};
  await open('routine-production');
  for(const [label,key] of [['برنامه تولید روزانه','daily'],['محصول نهایی','finished'],['موجودی و سوابق','lots'],['تنظیمات و کارسنجی','settings'],['زمان مفید','time'],['برچسب محصول','labels'],['راهنما','help']]){await use(label,key);
    if(key==='finished'){await use('مونتاژ و آزمون','assembly');await use('گزارش کیفیت','qc')}
    if(key==='daily'){await use('برنامه جدید','plan');await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})}
  }
  await open('worker-custody');
  for(const [label,key] of [['تخصیص عیب‌یابی توسط مسئول خط','diagnosis'],['تنظیم دوره شمارش توسط مسئول خط','cycle'],['تعیین ذخیره قطعه','reserve'],['انبارگردانی مانده کارگر','count']]){await use(label,key);await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})}
  await open('build-projects');await page.locator('select').first().selectOption('p');await view('project');
  for(const [label,key] of [['تجهیزات و BOM','equipment'],['اجرای ساخت و دریافت','execution'],['زمان کار','labor'],['نواقص و پایان پروژه','completion']]){
   await use(label,key);
   if(key==='execution')for(const [title,screen] of [['تأیید مسئول خط','approve'],['درخواست اصلاح تطبیق','correction']]){await use(title,screen);await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})}
  }
  await open('warehouse');
  for(const [label,key] of [['ثبت بچ‌های مصرفی محصول','batches'],['درخواست و تحویل مواد به خط','request'],['برنامه و سریال محصول','serial']]){
   const select=page.locator('select').filter({has:page.locator('option',{hasText:label})}).first();
   await select.selectOption({label});await view(key);
  }
  await page.evaluate(()=>window.home());await button('باز کردن کار: انبارگردانی دوره‌ای کارگر').click();await button('تعیین ذخیره قطعه').waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes('Unhandled fixture'));
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
