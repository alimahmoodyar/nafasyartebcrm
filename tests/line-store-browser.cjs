const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {RoleAssignmentWorkspace} from './components/trace/role-assignment-workspace';
 import {WarehouseKeeperField,WarehouseReceiptPolicyFields} from './components/trace/warehouse-receipt-fields';
 import {LineWarehouseHome} from './components/trace/line-manager-home';
 import {LineStoreCustody} from './components/trace/worker-custody-panel';
 import {BuildProjectsPanel} from './components/trace/build-projects-panel';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {roleProfiles} from './lib/role-profiles';
 import {warehouseRoleCatalog} from './lib/employee-workspaces';
 import {warehouseEditData} from './lib/warehouse-tree';
 const legacy={id:'line',data:{active:true,name:'انبار پای کار تولید پرند'}};
 const roots=warehouseRoleCatalog([{id:'central',data:{active:true,name:'انبار مرجع پرند'}},legacy]);
 import {resolveRoleAssignment} from './lib/permissions';
 const permissions=resolveRoleAssignment({roles:['production_store_assistant'],warehouses:['line'],warehouseResponsibilities:[{warehouseId:'line',role:'inventory'}]});
 const user={userId:'keeper',isAdmin:false,assignedProfileIds:['line-store'],permissions};
 const profile={...roleProfiles.find(p=>p.id==='line-store'),title:'مسئول انبار خط تولید پرند'};
 const work=[{id:'one',title:'اصلاح مغایرت برگشت مواد',context:'خط مونتاژ',section:'routine-production',target:'worker-custody:line-return:r:1'},
 {id:'two',title:'دریافت و شمارش خروجی کارگر',section:'routine-production',target:'worker-custody:output:o:2'}];
 window.scans=0;window.calls=[];
 window.addEventListener('nafasyar-workflow-scan',()=>window.scans++);
 window.fetch=async (input,opts={})=>{
  const url=new URL(input,location.href);
  window.calls.push([url.pathname,opts.method||'GET']);
  if(url.pathname==='/api/role-profiles'&&url.searchParams.get('profile')==='line-store')
    return Response.json({profile,activeProfile:'line-store',work:[...work,{...work[0],id:'excluded',state:'awaiting_other_reviewer'}],unverified:[]});
  if(url.pathname==='/api/role-profiles')return Response.json({profiles:[profile,roleProfiles.find(p=>p.id==='central-store')],centralWarehouseId:roots.find(w=>w.central).warehouseId,warehouseRoles:roots.filter(w=>!w.central).map(w=>({...w,id:w.warehouseId}))});
  if(url.pathname==='/api/users/roles'&&location.hash==='#assign'){
   const person={id:'a',name:'کاربر آزمایشی',code:'123',internal:true,ready:true,status:'active',bindings:[{profileId:'line-store',warehouseIds:['line']}],history:[],permissionTokens:[],permissions:{},legacyPermissions:{}};
   return Response.json({accountId:'admin',people:[person],total:1,selected:person,warehouseRoles:[{id:'warehouse-role:line',warehouseId:'line',active:true,profileId:'line-store',title:profile.title}],profiles:[],agents:[],warehouses:[{id:'line',name:'خط تولید پرند'}]});
  }
  if(url.pathname==='/api/users/roles')return Response.json({selected:{name:'کاربر آزمایشی',memberRevision:1,assignmentRevision:1}});
  if(url.pathname==='/api/flow'&&opts.method==='POST'&&location.hash==='#opening'){
   window.lastCount=JSON.parse(opts.body);return Response.json({saved:true});
  }
  if(opts.method==='POST')return Response.json({error:'fixture is read only'},{status:403});
  if(url.pathname==='/api/worker-inventory')return Response.json({
   positions:[],stock:[],needs:[],builds:[],outputs:[{id:'o:2',revision:1,data:{state:'awaiting_receipt',positionName:'مونتاژ',good:3}}],
   lineReturns:[{id:'r:1',revision:2,data:{state:'discrepancy',warehouseName:'مرکزی',quantity:2000}},{id:'r:2',data:{state:'pending',warehouseName:'مرکزی',quantity:3000}}],
   centralWarehouses:[],scrapTransfers:[],scrapSaleRequests:[],nonconforming:[]});
  if(url.pathname==='/api/build-projects')return Response.json({roles:{engineering:true,manager:true,financial:true},members:[],projects:[{id:'p',revision:2,data:{title:'پروژه آزمایشی',requests:[],executionVersion:2,units:[]}}]});
  if(url.pathname==='/api/project-execution')return Response.json({roles:{inventory:true,foreman:true},positions:[],stock:[],project:{id:'p',revision:2,data:{units:[{id:'u',title:'تجهیز آزمایشی',executionState:'awaiting_finalization',lineActions:{finalize:true},reconciliation:{state:'approved'}}]}}});
  if(url.pathname==='/api/flow')return Response.json({roles:['inventory'],warehouseIds:['line'],warehouses:[],entities:[],rows:[],balances:[],boms:[],lowStock:[],slots:[]});
  if(url.pathname==='/api/warehouse/stock'){
   if(url.searchParams.has('opening'))return Response.json({items:url.searchParams.get('query')?[{id:'sample',name:'قطعه نمونه',code:'12345678',unit:'عدد'}]:[],recent:[]});
   const entries=window.lastCount?[{
    item_id:'batch:12345678-14050925-001',warehouse:'line',warehouseId:'line',warehouseName:'خط تولید پرند',locations:'',quantity:4000,
    row:{id:'batch:12345678-14050925-001',kind:'batch',data:{code:'12345678-14050925-001',part:'قطعه نمونه',partCode:'12345678',unit:'عدد',origin:'period_opening'}},
    quality:{usable:4000,pending:0,rejected:0},kind:'material',name:'قطعه نمونه',itemCode:'12345678',unit:'عدد'
   }]:[];
   return Response.json({entries,warehouses:[],openingWarehouses:location.hash==='#opening'?[{id:'line',revision:2,line:true,name:'خط تولید پرند'}]:[]});
  }
  return Response.json({},{status:404});
 };
 function Fixture(){
  const [[section,target],navigate]=useState(['','']);
  const go=(s,t='')=>navigate([s,t]);
  const [draft,setDraft]=useState({...warehouseEditData(legacy),warehouseId:'line'});
  const admin={userId:'admin',name:'مدیر',isAdmin:true,permissions:{}};
  if(location.hash==='#profiles')return <RoleTestingPanel user={admin} changePreview={async (id,wid)=>{window.preview=[id,wid]}}/>;
  if(location.hash==='#assign')return <RoleAssignmentWorkspace owner={admin} onSaved={()=>{}}/>;
  if(location.hash==='#settings'){
   const fields={draft,onChange:patch=>setDraft(old=>({...old,...patch})),warehouses:[{id:'line',data:{active:true,name:'خط تولید پرند'},inventoryMembers:[{id:'a',name:'کاربر آزمایشی'}]}]};
   return <div className="panel inside formgrid"><WarehouseReceiptPolicyFields {...fields}/><WarehouseKeeperField {...fields}/></div>
  }
  if(!section&&location.hash==='#preview')return <RoleTestingPanel user={{...admin,profileReview:{id:'line-store',title:profile.title,warehouseId:'line'}}}
    targetId="line-store" onNavigate={go} onProfile={()=>{}}/>;
  if(!section&&location.hash==='#many')return <LineWarehouseHome profile={profile} limited loading={false} onNavigate={go}
    work={[...work,{id:'three',title:'درخواست مواد',section:'warehouse',target:profile.links[0].target},
      {id:'four',title:'تحویل پروژه',section:'build-projects',target:'p'},
      ...Array.from({length:4},(_,i)=>({id:'extra'+i,title:'پیگیری '+i,section:'tasks'}))]}/>;
  if(!section)return <RoleTestingPanel user={user} targetId="line-store" onProfile={()=>{}} onNavigate={go}
    assigned={{profile:location.hash==='#limited'?{...profile,links:profile.links.filter(x=>x.section!=='build-projects')}:profile,
     tasks:['#empty','#error','#loading'].includes(location.hash)?[]:work.map(item=>({...item,kind:'position',source:item})),loading:location.hash==='#loading',
     error:location.hash==='#inbox'?'خطای خلاصهٔ پیام‌ها':location.hash==='#error'?'خطا در دریافت کارها':undefined,exit:()=>go('personal')}}/>;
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
  const search=page.getByLabel('جست‌وجوی ابزارهای خط'), jobs=page.locator('.line-manager-job');
  const stages=page.getByRole('group',{name:'فیلتر کارهای خط'}).getByRole('button');
  assert.equal(await button('مشاهده همهٔ کارها').count(),1);
  assert.deepEqual(await stages.locator('strong').allTextContents(),['۰','۱','۱','۰']);
  await stages.nth(1).click();assert.equal(await jobs.count(),1);assert.match(await jobs.innerText(),/شمارش خروجی/);
  await stages.nth(2).click();assert.match(await jobs.innerText(),/مغایرت/);
  await stages.nth(2).click();assert.equal(await jobs.count(),2);
  if(width>980)await page.locator('.ls-desk nav').getByText('مواد و موجودی خط').click();
  else await page.locator('.ls-select').selectOption('materials');
  assert.equal(await page.locator('[data-line-tool]').count(),3);
  assert.equal(await jobs.count(),2);
  await search.fill('بسته بندی');assert.equal(await page.locator('[data-line-tool]').count(),1);await tile('output').waitFor();
  await search.fill('كسري');await tile('inbound').waitFor();
  await search.fill('نام ناموجود');await page.getByText('ابزاری با این عبارت پیدا نشد.').waitFor();
  await button('پاک کردن جست‌وجو').click();
  assert.equal(await page.locator('[data-line-tool]').count(),6);
  assert.deepEqual(await page.evaluate(()=>window.calls),[]);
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
  for(const scope of ['empty','error','loading','many','preview','inbox']){
   await page.goto('https://local.test/?scope='+scope+'#'+scope);await tile('stock').waitFor();
   if(scope==='preview'){
    assert.equal(await page.locator('[data-line-tool]').count(),6);
    assert.equal(await jobs.count(),2);
    await check('admin-home');
    await stages.nth(1).click();await jobs.locator('button').click();
    await page.getByRole('dialog').getByText('تأیید دریافت خروجی و مصرف مواد',{exact:true}).waitFor();
   }else if(scope==='inbox'){
    await page.getByRole('alert').waitFor();assert.equal(await jobs.count(),2);
   }else if(scope==='many'){
    await page.getByText(/تعدادها فقط برای/).waitFor();
    assert.deepEqual(await stages.locator('strong').allTextContents(),['۱','۱','۱','۱']);
    assert.equal(await jobs.count(),6);await page.getByText(/نمایش بیشتر/).click();assert.equal(await jobs.count(),8);
    await page.getByText(/سایر کارها/).click();assert.equal(await jobs.count(),4);
   }else if(scope==='empty'){
    await page.getByText('کاری در انتظار اقدام نیست.').waitFor();
   }else{
    await page.getByRole(scope==='error'?'alert':'status').waitFor();
    assert.equal(await stages.count(),0);assert.equal(await jobs.count(),0);
   }
   assert.ok((await page.evaluate(()=>window.calls)).every(([,method])=>method==='GET'));
  }
  await page.goto('https://local.test/?scope=admin#profiles');
  const named=page.getByRole('button',{name:/مسئول انبار خط تولید پرند/});
  await named.waitFor();assert.equal(await named.count(),1);
  const central=page.getByRole('button',{name:/مسئول انبار مرکزی/});
  assert.equal(await central.count(),1);
  assert.equal(await page.getByText(/پای کار/).count(),0);
  await check('profiles');await central.click();
  assert.deepEqual(await page.evaluate(()=>window.preview),['central-store','central']);
  await named.click();
  assert.deepEqual(await page.evaluate(()=>window.preview),['line-store','line']);
  await page.goto('https://local.test/?scope=keeper#assign');
  await page.locator('.role-person').click();
  const choice=page.locator('.role-choice').filter({hasText:'مسئول انبار خط تولید پرند'}).locator('input');
  await choice.waitFor();assert.ok(await choice.isChecked());await choice.uncheck();await choice.check();
  await check('assign');
  await page.goto('https://local.test/?scope=admin#settings');
  assert.equal(await page.getByLabel('نوع انبار').inputValue(),'production_line');
  await page.getByLabel('ثبت موجودی ابتدای دوره در همین انبار').check();
  await page.getByRole('button',{name:/تغییر ابزار کاربر/}).click();
  await page.getByText(/تغییر ابزار با ذخیره/).waitFor();
  await check('settings');
  await page.goto('https://local.test/?scope=line#opening');
  await page.getByText('مسئول انبار خط تولید پرند',{exact:true}).first().waitFor();
  await tile('stock').click();
  await page.locator('summary').filter({hasText:'ثبت موجودی ابتدای دوره'}).click();
  await page.getByPlaceholder('حداقل دو حرف یا رقم').fill('۱۲۳');
  await page.getByRole('button',{name:/قطعه نمونه/}).click();
  await page.getByLabel('مقدار کل به عدد').fill('۴');
  await check('opening');
  await button('بررسی ثبت').click();await button('تأیید و ثبت نهایی').click();
  await page.getByText(/در خط تولید پرند ثبت شد/).waitFor();
  assert.equal(await page.evaluate(()=>window.lastCount.quantity),'4');
  await page.getByRole('button',{name:/بچ‌ها/}).click();
  const link=page.getByRole('link',{name:'چاپ لیبل بچ'});
  await link.scrollIntoViewIfNeeded();
  assert.equal(await link.getAttribute('href'),'/api/batch-labels?id=batch%3A12345678-14050925-001');
  await check('opening-batch');
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close()}
 console.log('PASS line-store desktop and mobile, cards, forms, task focus, reduced access and scanner event');
})().catch(e=>{console.error(e);process.exitCode=1});
