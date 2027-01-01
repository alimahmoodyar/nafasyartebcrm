const fs=require("fs"),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
module.exports=async function checkDriver({sql,balance,staff,admin,today,load,entity,move,shipmentId,seed,driver,rep,other,all,context,base,dispatchView}){
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src="import {FulfillmentPanel} from './components/trace/fulfillment-panel';\nimport {SalesPanel} from './components/trace/sales-panel';\nimport {EmployeeHome} from './components/trace/employee-home';\nimport React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {DriverDashboard} from './components/trace/driver-dashboard';\nimport {WorkflowScanner} from './components/trace/workflow-scanner';\nimport {TransportPanel} from './components/trace/transport-panel';\nconst user={userId:'local:driver',name:'راننده نمونه',isAdmin:false,assignedWorkspaces:[{id:'driver',title:'راننده تدارکات',links:[],programs:['transport']}],permissions:{transportRoles:['driver'],read:[],write:[],eventStages:[],flowRoles:[],warehouses:[]}};\nfunction Test(){const [target,set]=React.useState('');const nav=(s,id)=>{if(s==='transport')set(id||'');return true};return <><WorkflowScanner accountKey=\"mock\"  user={user} onNavigate={nav}/>{target?<TransportPanel onNavigate={nav} targetId={target} user={user} demo={false}/>:<EmployeeHome onNavigate={nav} user={user} apps={[]} workspace={{id:\"driver\",accountId:user.userId}} onWorkspaceChange={()=>{}}/>}</>}\nimport {RoleTestingPanel} from './components/trace/role-testing-panel';\nimport {roleProfiles} from './lib/role-profiles';\nimport {SalesBankPanel} from './components/trace/sales-bank-panel';\nfunction Insight(){const id=location.search.slice(1);if(['ceo','finance-director'].includes(id))return <RoleTestingPanel targetId={id} assigned={{profile:roleProfiles.find(p=>p.id===id),tasks:[],exit:()=>{}}} user={buyer} onNavigate={()=>true}/>;if(id==='treasurer')return <SalesBankPanel/>;return <SalesPanel demo={false} onNavigate={()=>true} targetId={id==='buyer'?'rep-account':id==='sales-finance'?'':'sales-view:home'}/>}\nfunction Buyer(){const [key,setKey]=React.useState('');return key?<TransportPanel user={buyer} demo={false} targetId={key} onNavigate={()=>{}}/>:<SalesPanel demo={false} onNavigate={(tab,id)=>{if(tab==='transport')setKey(id)}} targetId={location.search.includes('sales')?'sales-view:orders':'rep-dashboard'}/>}\nconst buyer=(window as any).testBuyer;\ncreateRoot(document.querySelector('main')).render(location.pathname==='/report'?<Insight/>:location.pathname==='/warehouse'?<FulfillmentPanel demo={false} initialTab=\"dispatch\" embedded dispatchOrderId={location.search.slice(1)} onSaved={()=>{}}/>:location.pathname==='/buyer'?<Buyer/>:<Test/>);";
 const id=process.cwd()+'/localFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},esbuild:{jsx:'automatic'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.QC_STYLES||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true});
 try {
 const errors=[],page=await browser.newPage();page.setDefaultTimeout(9500);
 const folder=process.env.QC_SHOTS||fs.mkdtempSync(path.join(require('os').tmpdir(),'driver-')); const posts=[];let scenario=0;
 const zx=require(require.resolve('@zxing/library',{paths:[path.dirname(require.resolve('@zxing/browser'))]}));
 const sale=entity(shipmentId).data, mission=entity(move.id).data;
const qr=load('lib/shipping-packages.ts').shippingQr(shipmentId,sale.shippingPackages[0].id),device=qr;
 const make=s=>{const mat=new zx.QRCodeWriter().encode(s,zx.BarcodeFormat.QR_CODE,300,300,new Map());return Array.from({length:300},(_,i)=>Array.from({length:300},(_,j)=>mat.get(j,i)?'1':'0').join(''))};
 await page.addInitScript(({a,b})=>{
 const can=document.createElement('canvas');can.width=can.height=300;
 const ctx=can.getContext('2d');let active=0;window.setLabel=i=>{active=i;const pixels=i===1?a:i===2?b:[];ctx.fillStyle='white';ctx.fillRect(0,0,300,300);ctx.fillStyle='black';pixels.forEach((s,y)=>{for(let x=0;x<s.length;x++)if(s[x]==='1')ctx.fillRect(x,y,1,1)})};
 window.setLabel(0);let turns=0;setInterval(()=>{if(!active)return;ctx.setTransform(1,0,0,1,0,0);ctx.translate(150,150);ctx.rotate(++turns*Math.PI/2);ctx.translate(-150,-150);window.setLabel(active)},1000);setInterval(()=>{ctx.fillStyle='white';ctx.fillRect(0,0,2,2)},100);
 navigator.mediaDevices.getUserMedia=async()=>can.captureStream(10);
 },{a:make(qr),b:make(device)});
const second=crypto.randomUUID();
seed(second,'transport',{...mission,salesAgentId:'',sourceId:'other-sale',sourceIds:['other-sale'],orderCode:'SO-SECOND',recipient:'گیرنده دوم',destination:'شیراز',code:'TR-SECOND',items:[{deviceId:'other-device',serial:'000144',quantity:1}],state:'collected',collectedDeviceIds:['other-device']});
console.log('shots',folder);
const wait=ms=>page.waitForTimeout(ms||300),shot=async n=>{await wait();await page.screenshot({path:path.join(folder,n+'.png')});console.log(n,'overflow',await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))};
const desc=async()=>console.log((await page.locator('body').innerText()).replace(/\s+/g,' ').slice(-650));
const btn=(name,root=page)=>root.getByRole('button',{name,exact:typeof name==='string'}).first();
const home=async()=>{await page.goto(base+'/');await wait(480)};
let who=driver;
await page.addInitScript(u=>{window.testBuyer=u},rep);
page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,260));const num=Number(e.stack?.match(/fixture.js:(\d+):/)?.[1]);if(num)console.log(js.split('\n').slice(num-2,num+1).join(' ').slice(0,350))});
const handle=async(route,who)=>{
 const req=route.request(),url=new URL(req.url()),p=url.pathname;
 if(url.origin!==base)return route.abort();if(p==='/fonts/Vazirmatn.woff2'&&fs.existsSync('public'+p))return route.fulfill({path:'public'+p});
 if(req.isNavigationRequest()&&!p.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:html});
 if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
 if(p==='/api/fulfillment'&&req.method()==='GET'&&page.url().includes('/warehouse?'))return route.fulfill({json:dispatchView});
 const supported=['/api/sales/bank','/api/sales/monitor','/api/transport/driver-workspace','/api/transport','/api/transport/files','/api/finished-packages','/api/workflow-scan','/api/fulfillment','/api/sales','/api/sales/returns','/api/sales/rewards','/api/sales/custody'];
 if(!supported.includes(p)&&who===rep)console.log('other',p);if(!supported.includes(p))return route.fulfill({json:{tasks:[],threads:[],items:[]}});
 const method=req.method(),body=req.postDataBuffer()||undefined;
 const r=await context.run(who,()=>load('app'+p+'/route.ts')[method](new Request(url.href,{headers:{origin:base,'content-type':req.headers()['content-type']||'application/json'},body,method})));
 if(method==='POST')posts.push(p);
 if(!r.ok)console.log(p,r.status,(await r.clone().text()).slice(0,140));
 return route.fulfill({status:r.status,contentType:r.headers.get('content-type')||'application/json',body:Buffer.from(await r.arrayBuffer())});
};
await page.route('**/*',route=>handle(route,who));
const salesUser={...staff,permissions:{...staff.permissions,roleAssignment:{roles:['home_sales']},flowRoles:['sales']}};
let originalDebt;
async function inspect(stage){
 const {debt,credit}=await balance();
 const entries=sql.prepare("SELECT e.kind,e.state,json_extract(e.payload,'$.amount') amount,j.state journal FROM economic_events e LEFT JOIN accounting_journals j ON j.event_id=e.id WHERE e.kind='sale_revenue'").all();
 console.log('impact',stage,debt,credit,JSON.stringify(entries));
 if(stage==='assigned'||stage==='done'){
  const response=await context.run(admin,()=>load('app/api/sales/monitor/route.ts').GET(new Request(base+'/api/sales/monitor?insight=finance-director')));
  assert.equal(response.status,200);
  const metrics=Object.fromEntries((await response.json()).metrics.map(m=>[m.key,m.value]));
  assert.equal(metrics.transit,stage==='assigned'?'1000':'0');
  assert.equal(metrics.delivered,stage==='assigned'?'0':'1000');
  assert.equal(metrics.unposted,stage==='assigned'?'0':'1');
  assert.equal(metrics.revenue,'0');
 }
 originalDebt??=debt;assert.equal(debt,originalDebt);
 assert.equal(entries.length,stage==='done'?1:0);
 if(entries.length)assert.equal(String(entries[0].amount),'1000');
 for(const [label,user] of [['rep',rep],['sales',salesUser]]){
  const v=await browser.newPage({viewport:{width:label==='sales'?1280:390,height:850}});
  try{
   v.setDefaultTimeout(9500);
   await v.addInitScript(u=>{window.testBuyer=u},user);
   v.on('pageerror',e=>{errors.push(e.message);console.log('review error',e.message)});
   await v.route('**/*',route=>route.request().method()==='GET'?handle(route,user):route.abort());
   const response=v.waitForResponse(r=>new URL(r.url()).pathname==='/api/sales');
   await v.goto(base+'/buyer?'+label);
   const data=await (await response).json(),t=data.deliveries.find(s=>s.id===shipmentId).transport;
   assert.equal(data.roles.homeSales,label==='sales');
   assert.equal(Boolean(t.driverName),label==='sales');
   const row=v.locator('.representative-order-row').filter({hasText:mission.orderCode}).first();
   await row.waitFor();
   if(!await row.evaluate(e=>e.open))await row.locator('summary').first().click();
   const trace=row.locator('.shipment-trace');await trace.waitFor();
   assert.equal(await trace.locator('li[data-done=true]').count(),{assigned:2,collected:3,carrier:4,done:5}[stage]);
   assert.equal((await trace.innerText()).includes('تحویل مستقیم'),false);
   assert.equal((await trace.innerText()).includes('توقف تا آخرین بررسی'),label==='sales'&&stage!=='done');
   assert.deepEqual(await row.locator('.order-totals strong').allTextContents(),['۳','۱',stage==='done'?'۱':'۰','۲']);
   if(stage==='carrier'){
    await trace.getByText(/سریال‌های محموله/).click();
    assert.match(await trace.innerText(),/SN1/);assert.match(await trace.innerText(),/904211/);
    await trace.getByText('مشاهده عکس بارنامه').click();
    await trace.locator('img').evaluate(img=>img.decode());
   }
   for(const width of [1280,390]){
    await v.setViewportSize({width,height:900});
    await trace.evaluate(e=>e.scrollIntoView({block:'center'}));await v.waitForTimeout(130);
    assert.equal(await trace.evaluate(e=>e.scrollWidth>e.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1),false);
    await v.screenshot({path:path.join(folder,label+'-'+stage+'-'+width+'.png')});
   }
   if(stage==='collected'){
    await row.getByRole('button',{name:'جزئیات ارسال'}).first().click();
    await v.getByText(/در اختیار راننده/).first().waitFor();
    assert.equal((await v.locator('body').innerText()).includes('راننده\nتعیین نشده'),false);
   }
  }catch(e){console.log(label,stage,(await v.locator('body').innerText()).slice(-460));await v.screenshot({path:path.join(folder,'failed-view.png')});throw e}
  finally{await v.close()}
 }
}
const modal=page.getByRole('dialog').last();
try{
await page.setViewportSize({width:1280,height:850});await page.goto(base+'/warehouse?'+shipmentId);await wait(700);await desc();
await btn('آماده‌سازی و تحویل به تدارکات').click();await page.getByText('روش تحویل',{exact:false}).first().waitFor();await shot('dispatch-desktop');await page.setViewportSize({width:390,height:850});const routeField=page.locator('label').filter({hasText:'روش تحویل'}).last();await routeField.scrollIntoViewIfNeeded();await shot('dispatch-mobile');await routeField.getByRole('combobox').click();await page.getByRole('option',{name:'تحویل مستقیم به مقصد'}).click();assert.ok((await routeField.innerText()).includes('تحویل مستقیم'));await page.setViewportSize({width:1280,height:850});await home();await shot('home-desktop');
await page.setViewportSize({width:390,height:850});await shot('home-mobile');
await page.locator('.driver-dashboard-scan').click();await wait();await page.evaluate(()=>window.setLabel(1));
const pickup=btn('تأیید دریافت از انبار');await pickup.waitFor({timeout:15500});assert.equal(posts.length,0);assert.equal(await pickup.isDisabled(),true);
await shot('pickup');await inspect('assigned');for(const c of await modal.getByRole('checkbox').all())await c.check();
await pickup.click();await btn('ثبت تحویل به باربری').waitFor();await shot('continue');await inspect('collected');
assert.equal(entity(move.id).data.state,'collected');await btn('ثبت تحویل به باربری').click();await modal.getByLabel('نام باربری').waitFor();await wait();
const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=720;c.height=280;const x=c.getContext('2d');x.fillStyle='#f3f6f8';x.fillRect(0,0,720,280);x.fillStyle='#144253';x.font='bold 32px Tahoma';x.textAlign='center';x.fillText('بارنامه آزمایشی',360,75);x.fillText('WB-9042',360,148);x.fillText('باربری نمونه · تهران',360,220);return c.toDataURL().split(',')[1]}),'base64');
const choose=async(camera=false)=>{
 const selector=camera?'input[capture="environment"]':'input[type=file]:not([capture])';
 const input=modal.locator(selector).first();
 assert.ok((await input.getAttribute('accept')).includes(camera?'image/*':'.pdf'));
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),input.locator('..').click()]);
 await chooser.setFiles({name:camera?'camera.png':'example.png',mimeType:'image/png',buffer:png});
 await modal.getByAltText('پیش‌نمایش بارنامه').waitFor();
};
await shot('camera');await choose();await choose(true);await modal.getByText('camera.png').waitFor();await shot('preview');await page.setViewportSize({width:1280,height:850});await shot('preview-desktop');await page.setViewportSize({width:390,height:850});await btn('انصراف',modal).click();await home();await btn(/^نزد من/).click();await shot('orders');await page.locator('.driver-dashboard-row').filter({hasText:'SO-SECOND'}).click();await modal.getByLabel('نام باربری').waitFor();
assert.equal(await modal.getByAltText('پیش‌نمایش بارنامه').count(),0);assert.equal(all('transport_file').length,0);
await home();await btn(/^نزد من/).click();await page.locator('.driver-dashboard-row').filter({hasText:mission.orderCode}).click();
await modal.getByLabel('نام باربری').waitFor();await choose(true);await btn(/ثبت فایل برای/,modal).click();
await modal.getByText(/فایل بارنامهٔ.*ثبت شده است/).waitFor();assert.equal(all('transport_file')[0].data.missionId,move.id);
const scanner=modal.getByLabel('ورود دستی سریال، کد کالا یا بچ');
await scanner.fill(qr);await scanner.press('Enter');await modal.getByText(/۱ قلم تطبیق داده شده/).waitFor();
await scanner.fill(qr);await scanner.press('Enter');await modal.getByText(/قبلاً تطبیق داده شده/).waitFor();await scanner.fill('');await btn('برداشتن از فهرست',modal).click();await scanner.fill(qr);await scanner.press('Enter');await modal.getByText(/۱ قلم تطبیق داده شده/).waitFor();
await modal.getByLabel('نام باربری').fill('باربری نمونه');await modal.getByLabel('شماره بارنامه').fill('WB-9042');await modal.getByLabel('کد رهگیری').fill('904211');await modal.locator('textarea').last().fill('تحویل به باربری انجام شد');
await modal.getByLabel('نام باربری').evaluate(e=>e.scrollIntoView());await shot('carrier');await btn('تأیید و ثبت',modal).click();await modal.waitFor({state:'hidden'});assert.equal(entity(move.id).data.state,'carrier');assert.equal(entity(second).data.state,'collected');
await inspect('carrier');who=rep;await page.goto(base+'/buyer');await wait(800);
const order=page.locator('.representative-order-row').filter({hasText:mission.orderCode}).first();await order.waitFor();
if(!await order.count())console.log(await page.locator('summary').allTextContents());
if(!await order.evaluate(e=>e.open))await order.locator('summary').first().click();await wait();await order.evaluate(e=>e.scrollIntoView());await shot('buyer-mobile');
console.log((await order.innerText()).slice(-540));await page.setViewportSize({width:1280,height:850});await order.evaluate(e=>e.scrollIntoView());await shot('buyer-desktop');
const bill=order.getByRole('link',{name:'بارنامه',exact:true}).first();const href=await bill.getAttribute('href');
const getProof=user=>context.run(user,()=>load('app/api/transport/files/route.ts').GET(new Request(base+href)));
const proof=await getProof(rep);assert.equal(proof.status,200);assert.deepEqual(Buffer.from(await proof.arrayBuffer()),png);assert.ok([403,404].includes((await getProof(other)).status));console.log("correct buyer only, exact PNG");
await btn('جزئیات ارسال',order).click();await page.getByText('904211',{exact:true}).first().waitFor();await shot('shipment');
await page.setViewportSize({width:390,height:850});await page.goto(base+'/buyer');await order.waitFor();await order.locator('summary').first().click();await bill.evaluate(e=>e.scrollIntoView({block:'center'}));await shot('bill-mobile');
await btn('تأیید دریافت سریال‌ها',order).click();await shot('receipt');assert.ok((await modal.innerText()).includes(mission.items[0].serial));for(const box of await modal.getByRole('checkbox').all())await box.check();
await btn('تأیید و ثبت',modal).click();await modal.waitFor({state:'hidden'});await wait(600);await shot('done');await inspect('done');assert.equal(entity(shipmentId).data.state,'delivered');assert.equal(entity('device1').data.state,'delivered');assert.deepEqual(errors,[]);console.log('PASS buyer receipt and serials');
const ledger=load('lib/accounting.ts'),start=today.slice(0,4)+'-01-01';
const postLedger=(mode,values)=>ledger.accountingApply(mode==='post_journal'?{...admin,userId:'independent-reviewer'}:admin,{id:crypto.randomUUID(),confirmed:true,mode,...values});
await postLedger('setup',{companyName:'Shipping fixture',start});
await postLedger('period',{title:'Fixture',start,end:today.slice(0,4)+'-12-31'});
const revenue=sql.prepare("SELECT id FROM economic_events WHERE kind='sale_revenue'").get();
const result=await ledger.processEconomicEvent(admin,revenue.id);
const journal=sql.prepare('SELECT id,state FROM accounting_journals WHERE event_id=?').get(revenue.id);
assert.ok(journal,JSON.stringify(result));
if(journal.state==='draft')await postLedger('post_journal',{journalId:journal.id});
await ledger.processEconomicEvent(admin,revenue.id);
const check=sql.prepare("SELECT count(distinct j.id) entries,sum(l.debit) dr,sum(l.credit) cr FROM accounting_journals j JOIN accounting_lines l ON j.id=l.journal_id WHERE j.event_id=? AND j.state='posted'").get(revenue.id);
console.log('Posted journal in micro-IRR',JSON.stringify(check));
assert.equal(check.entries,1);assert.equal(check.dr,1000*1e6);assert.equal(check.cr,check.dr);
assert.equal((await balance()).debt,originalDebt);
await require('./sales-insights.cjs')({sql,load,all,base,rep,salesUser,other,browser,handle,folder,context,today,seed});
} catch(e){await desc();await shot('error');throw e}
}finally{await browser.close()}}
