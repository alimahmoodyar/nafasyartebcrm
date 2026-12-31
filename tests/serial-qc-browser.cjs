const fs=require("fs"),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import {SerialQueue} from './components/trace/serial-qc';
 import {LineStoreCustody} from './components/trace/worker-custody-panel';
 import {WarehouseHub} from './components/trace/warehouse-hub';
 import {WorkflowScanner} from './components/trace/workflow-scanner';
 function Test(){
 const [target,setTarget]=React.useState('');
 const receive=s.startsWith('receive');
 return <><WorkflowScanner accountKey="mock" workspace={receive?'central-store':'line-store'} user={{userId:'mock',permissions:{}} as any} onNavigate={(section,t)=>{setTarget(t||'');return true}}/>
 {target&&(receive?<WarehouseHub workspace="warehouse-role:raw" records={[]} user={{userId:'local:mock',name:'انبار',isAdmin:false,permissions:{read:[],write:[],eventStages:[],flowRoles:['inventory'],warehouses:['finished','raw'],warehouseResponsibilities:[{warehouseId:'raw',role:'inventory'}]}} as any} targetId={target} onOpen={()=>{}} onNavigate={()=>{}} demo={false} onSaved={async()=>{}}/>:<LineStoreCustody focus={target.slice(15)}/> )}</>
 }
 const s=location.pathname.slice(1);
 createRoot(document.querySelector('main')).render(['send','receive'].includes(s)?<Test/>:s==='line'?<LineStoreCustody focus="section:outputs"/>:<SerialQueue target={s} onSaved={()=>{}} legacy={()=>false}/>);`;
 const id=process.cwd()+'/localFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},esbuild:{jsx:'automatic'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.QC_STYLES||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true});
 try {
 const errors=[],page=await browser.newPage();page.setDefaultTimeout(14000);
 const folder=process.env.QC_SHOTS||fs.mkdtempSync(path.join(require('os').tmpdir(),'serial-qc-')); const posts=[];let scenario=0;
 const zx=require(require.resolve('@zxing/library',{paths:[path.dirname(require.resolve('@zxing/browser'))]}));
 const make=s=>{const mat=new zx.QRCodeWriter().encode('https://test.local/warranty/activate?key='+s,zx.BarcodeFormat.QR_CODE,300,300,new Map());return Array.from({length:300},(_,i)=>Array.from({length:300},(_,j)=>mat.get(j,i)?'1':'0').join(''))};
 await page.addInitScript(({a,b})=>{
 const can=document.createElement('canvas');can.width=can.height=300;
 const ctx=can.getContext('2d');window.setLabel=i=>{const pixels=i===1?a:i===2?b:[];ctx.fillStyle='white';ctx.fillRect(0,0,300,300);ctx.fillStyle='black';pixels.forEach((s,y)=>{for(let x=0;x<s.length;x++)if(s[x]==='1')ctx.fillRect(x,y,1,1)})};
 window.setLabel(0);setInterval(()=>{ctx.fillStyle='white';ctx.fillRect(0,0,2,2)},100);
 navigator.mediaDevices.getUserMedia=async()=>can.captureStream(10);
 },{a:make('000005'),b:make('000010')});
 page.on('pageerror',e=>{errors.push(e.message);console.log('page error',e.message)});
 await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),p=url.pathname;
 if(url.origin!=='https://test.local')return route.abort();
 if(req.method()==='POST'){posts.push(req.postDataJSON());return route.fulfill({json:{saved:true,stage:'done'}})}
 if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:html});
 if(p==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:js});
 if(p.startsWith('/serial-qc/'))return route.fulfill({path:'public'+p});
 if(p==='/api/workflow-scan'){
 const code=url.searchParams.get('code').slice(-6),recv=url.searchParams.get('workspace')==='central-store';
 return route.fulfill({json:{kind:'device',message:'ok',actions:[{kind:'navigate',id:recv?'serial-in:grp':'serial-out',code,title:'sample',section:recv?'warehouse':'routine-production',target:recv?'warehouse:'+JSON.stringify({target:'grp',view:'handoff-receive',source:'fulfillment'}):'worker-custody:finished:device:'+code}]}})}
 if(p==='/api/fulfillment')return route.fulfill({json:{roles:{inventory:true},handoffs:[{id:'grp',data:{serialTransfer:true,received:[],deviceIds:['device:000005','device:000010'],pending:['device:000005','device:000010'],state:'pending',warehouseId:'raw',history:[]}}],rows:['000005','000010'].map((code,i)=>({kind:'device',id:'device:'+code,data:{code,model:i?'SA10':'SA5'}})),warehouses:[{canReceive:true,id:'raw',name:'انبار مواد اولیه'}]}});
 if(p==='/api/worker-inventory')return route.fulfill({json:{stock:[],builds:[],outputs:[],lineReturns:[],waiting:[['before_count','bom:abc','before_bom'][scenario]].map((materialPolicy,i)=>({serial:'00000'+(scenario+1),model:scenario===1?'SA10':'SA5',revision:2,warehouseId:'sample',materialPolicy})),lineFinished:[{id:'device:000005',revision:1,serial:'000005',model:'SA5'},{id:'device:000010',revision:1,serial:'000010',model:'SA10'}],productDestinations:[{id:'raw',name:'انبار مواد اولیه'}]}});
 if(p==='/api/quality/reports'){
 if(url.searchParams.get('before'))return route.fulfill({json:{history:[]}});
 const serial=url.searchParams.get('serial'),stage=serial==='000001'?'device':'pack';
 const first=stage==='pack'?{by:'بازرس نمونه',at:new Date(Date.now()-(serial==='000002'?296500:301000)).toISOString(),stage:'device',result:'pass'}:undefined;
 return route.fulfill({json:{rows:[],serverNow:new Date().toISOString(),history:[],more:'2026-01-01T00:00:00.000Z',inspector:'بازرس نمونه',row:{serial,model:serial==='000001'?'SA5':'SA10',stage,revision:1,buildRevision:0,generation:'1-1',first}}})}
 return route.fulfill({json:{}})});
 for(const width of [1366,390]){
 const shot=async n=>{await page.screenshot({animations:'disabled',path:folder+'/local-cam-'+n+width+'.png'});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(overflow<=1,'overflow '+width+' '+n+' '+overflow)};
 await page.setViewportSize({width,height:840});
 const go=async p=>page.goto('https://test.local/'+p);
 scenario=0;await go('line');const receive=page.getByText('اسکن و دریافت دستگاه',{exact:true});await receive.first().waitFor();await shot('line');
 for(const i of [0,1,2]){
 scenario=i;if(i)await go('line');await receive.first().click();
 const dlg=page.getByRole('dialog');await dlg.waitFor();
 const policy=['before_count','bom:abc','before_bom'][i];
 assert.match(await dlg.innerText(),i===1?/مشترک/:/بعداً/);
 await dlg.evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished))});await shot(['receipt','after','no-bom'][i]);
 await dlg.locator('input[type="checkbox"]').check();
 await dlg.locator('input:not([type="checkbox"])').last().fill('00000'+(i+1));
 await dlg.getByText('تأیید و ثبت').click();await dlg.waitFor({state:'hidden'});
 assert.equal(posts.at(-1).materialPolicy,policy);
 }
 const trigger=async code=>{await page.evaluate(code=>window.dispatchEvent(new CustomEvent('nafasyar-workflow-scan',{detail:{code}})),code);await page.waitForTimeout(330)};
 for(const dest of ['send','receive']){
 await go(dest);await page.waitForTimeout(540);const before=posts.length;
 await page.evaluate(()=>{window.setLabel(1);window.dispatchEvent(new CustomEvent('nafasyar-workflow-scan'))});await page.locator('.sl-ok').waitFor({timeout:18000}).catch(async e=>{console.log((await page.locator('body').innerText()).slice(0,480));throw e});await page.waitForTimeout(1250);await page.locator('.sl-ok').waitFor();await page.evaluate(()=>window.setLabel(0));await page.waitForTimeout(230);
 await shot(dest);assert.equal(posts.length,before+(dest==='receive'?1:0));
 await trigger('000005');await page.getByText(/قبلاً شمارش/).waitFor();
 const input=page.getByLabel('سریال کارتن');await input.fill('000099');await input.press('Enter');
 await page.getByText(/کارتن بعدی|موجودی آماده/).waitFor();
 assert.equal(posts.length,before+(dest==='receive'?1:0));
 await page.evaluate(()=>window.setLabel(2));await page.waitForTimeout(800);
 if(dest==='send'){
 await page.getByText(/ارسال به انبار · ۲/).click();await page.locator('.serial-load').waitFor({state:'detached'});
 assert.equal(posts.at(-1).items.length,2);assert.equal(posts.at(-1).mode,'dispatch_finished')
 }else{await page.getByText('دریافت بار کامل شد').waitFor();await shot('closed');assert.equal(posts.length,before+2)}
 }
 await go('000001');await page.locator('.sqc-choice').first().waitFor();await shot('body');await page.locator('summary').first().click();await page.getByText('سوابق بیشتر').click();await page.getByText('سوابق بیشتر').waitFor({state:'detached'});
 await go('000002');await page.locator('.sqc-wait').waitFor();await shot('wait');assert.equal(await page.locator('fieldset').count(),0);
 await page.locator('.sqc-choice').first().waitFor();await shot('pack');
 for(const el of await page.locator('.sqc-choice button:first-child').all())await el.click();
 const codes=page.locator('input[inputmode=numeric]');await codes.first().fill('000002');await codes.last().fill('000003');
 await page.getByText(/تطبیق ندارد/).waitFor();assert.equal(await page.getByText('تأیید لوازم و پایان کنترل کیفیت').count(),0);
 await codes.last().fill('000002');await page.getByText('تأیید لوازم و پایان کنترل کیفیت').click();await page.getByText(/از صف خارج شد/).waitFor();
 console.log(width,posts.length,errors);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
