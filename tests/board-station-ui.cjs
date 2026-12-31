const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {BoardTools} from './components/trace/board-job';
 import {FirmwarePanel} from './components/trace/firmware-panel';
 import {OxygenStation} from './components/trace/oxygen-station';
 const role=location.search.slice(1);
 window.legacyTest=()=>{
  const node=document.createElement('div');document.body.appendChild(node);
  const old=createRoot(node);old.render(<OxygenStation preview={false}/>);
  window.endLegacy=()=>{old.unmount();node.remove()};
 };
 createRoot(document.getElementById('root')).render(role==='firmware-engineer'?<FirmwarePanel demo={false} write={true} onSaved={()=>{}}/>:<BoardTools role={role} bank={()=>window.bank=true} users={()=>window.opened=true}/>);`;
 const id=path.resolve('stationFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('stationFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'stationFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const bundle=out.find(x=>x.type==='chunk').code;
 // Never invoke an installed OS protocol handler from a browser fixture.
 const js=process.env.HN_O213_UI?bundle.replace(/window\.location\.href\s*=\s*(?=["']hn-o213:)/g,'window.fixtureURL = '):bundle;
 if(process.env.HN_O213_UI)assert(js.includes('window.fixtureURL = '));
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../components/trace/firmware-panel.tsx";\n@source "../components/trace/board-job.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
  const calls=[],actions=[],queries=[],chip='0102030405060708090a0b0c',agent='a'.repeat(512);
  let sensor='normal',sensorRun='',recycle=false,exchange=null,upgrade=false;
  let exchangeFail=true,freeReplacement=false,conflict;
  const priorJob={state:'registered',body:'000042',operatorName:'اپراتور قبلی',at:Date.now()};
  const production={version:'NEW-5600',revision:2,board:'B1'};
  const proposal={id:'844da0d3-3342-41cb-a1f9-86e1538a21c8',state:'pending',body:'112233',name:'اپراتور نمونه',model:'SA10',oldUid:'b'.repeat(24),uid:chip,oldCode:'1122331234',version:'۵۶۰۰',requested:Date.now(),reason:'خرابی برد کنترل',revision:1};
  const calibrating=()=>['cal','badRead'].includes(sensor);
  const programs=[{id:'lab1',name:'نسخهٔ قبلی',selected:true,available:true,hash:'6'.repeat(64)},
   {id:'lab2',name:'QC Reset R1 · میانبر صفر کردن ساعت',requiresUpdate:true,selected:false,available:true,hash:'2'.repeat(64)}];
  let entries=[],seq=0,calibrationRun='',liveIndex=0;
  const supported=()=>calibrating()||['released','error','mismatch'].includes(sensor);
  const fingerprint=require('node:crypto').createHash('sha256').update(agent).digest('hex');
  let lookups=0,printerMode="ok",loseJobReply=false;
  let labErase=true,retryLab=false,labStop='',failure='',phase='idle',lastRun='',usb=true,prints=[],blocked=null,dropStatus=false;
  let managedModels=false,reportedVersion;
  const sa5=require('../lib/board-station-lab.json').find(v=>v.deviceModel==='SA5');
  const five={notes:'میانبر ریست ساعت برای بررسی روی میز',id:'test',managed:true,requiresUpdate:true,name:sa5.label,hash:sa5.sha256,available:true,selected:false};
  page.on('download',()=>{throw Error('unexpected ticket download')});
  await page.addInitScript(()=>{window.print=()=>{
   const pages=[...document.querySelectorAll('section')];
   parent.lastLabel={text:document.body.textContent,svg:!!document.querySelector('svg'),html:document.documentElement.outerHTML,
    count:pages.length,identical:pages.every(p=>p.outerHTML===pages[0].outerHTML)};
  }});
  const o83=process.env.HN_O213_UI?require('./oxygen213-ui.cjs')(page,width):process.env.HN_O83_UI?require('./oxygen83-ui.cjs')(page,width):null;
  await page.route('**/*',route=>{
   if(o83?.matches(route.request()))return o83.reply(route);
   const url=new URL(route.request().url());
   if(url.port==='18746'){
    const c=route.request().postDataJSON();actions.push(c);
    if(dropStatus&&c.action==='status'){dropStatus=false;return route.abort()}
    if(c.action.startsWith('oxygen-')){
     if(['oxygen-live','oxygen-capture','oxygen-commit'].includes(c.action)){
      assert.ok(calibrating());assert.equal(c.lab,true);assert.equal(c.protocol,'HN-O2-1');
      assert.equal(c.run,calibrationRun);
      const commit=c.action==='oxygen-commit',i=c.index??liveIndex;
      const wire=[207,744,943][i],normal=[46000,134000,219000][i];
      if(c.action==='oxygen-capture'){
       assert.equal(c.source,i?2:1);assert.equal(c.stable,true);
       entries[i]={temp:226,normal,reference:c.reference,source:c.source};
      }
      if(commit){
       assert.equal(c.confirm,true);assert.equal(c.generation,3);assert.equal(c.checksum,3456789012);
       assert.deepEqual(entries.map(p=>p.reference),[209,753,948]);
       if(sensor==='badRead')entries[2].reference++;
      }
      return route.fulfill({json:{action:c.action,chip,run:c.run,protocol:c.protocol,
       result:{seq:++seq,flags:0,temp:226,raw:wire*10+3,normal,wire,verified:commit,
        mask:(1<<entries.length)-1,points:[0,1,2].map(j=>entries[j]??null),
        generation:commit?4:3,checksum:entries.length===3?3456789012:0}}});
     }
     if(c.action==='oxygen-start'||c.action==='oxygen-progress'){
      assert.ok(supported());assert.equal(c.run,sensorRun);assert.equal(c.protocol,'HN-O2-1');
      const result={protocol:c.protocol,run:c.run,chip};
      if(c.action==='oxygen-start'){
       if(calibrating()){calibrationRun=c.run;entries=[];seq=0}
       assert.equal(c.lab,true);assert.equal(c.envelope,'sealed-oxygen');
       return route.fulfill({json:{...result,phase:'running',step:2}});
      }
      return route.fulfill({json:sensor==='error'?{...result,phase:'failed',step:2,message:'خطای شبیه‌سازی پروگرام'}:
       {...result,phase:'done',step:6,chip:sensor==='mismatch'?'f'.repeat(24):chip}});
     }
     assert.ok(['oxygen-probe','oxygen-status'].includes(c.action));
     if(sensor==='legacy')return route.fulfill({status:409});
     sensorRun=c.run;
     return route.fulfill({json:{calibration:calibrating()?'R2-3PT':null,...(supported()?{release:'R2.1',agent:'a'.repeat(511)+'1'}:{}),stationVersion:'1.0.13',protocol:'HN-O2-1',run:c.run,phase:sensor==='busy'?'busy':c.action==='oxygen-probe'?'probing':'ready',chip,usb:true,tool:true}});
    }
    if(c.action==='confirm-return'){
     assert.equal(c.run,blocked.interruptedRef);blocked=null;
     return route.fulfill({json:{agent,phase:'idle',returned:true}});
    }
    if(c.action==='status'&&c.run&&c.run===lastRun&&phase==='failed'&&failure.startsWith('پروگرام و تطبیق حافظه')){
     blocked={busyReason:'production-unverified',beforeSerial:true,interruptedRef:'b'.repeat(64),retryCapable:true,autoQueue:true};
     return route.fulfill({json:{agent,chip,usb,tool:true,phase:'uncertain',message:failure,step:2,...blocked}});
    }
    if(blocked&&c.action!=='start')return route.fulfill({json:{agent,chip,usb,tool:true,phase:'busy',step:0,labErase,...blocked}});
    if(c.action==='start'){assert.equal(c.envelope,'sealed');assert.ok(c.run);lastRun=c.run;phase=failure?'failed':'pending'}
    return route.fulfill({json:{stationVersion:reportedVersion,swdKHz:400,swdReported:true,autoQueue:upgrade,managedModels,retryCapable:upgrade,labErase,retryLab,agent,chip:usb?chip:null,usb,tool:true,phase:lastRun&&c.run===lastRun?phase:retryLab?'busy':'idle',step:phase==='failed'?0:phase==='pending'?5:6,message:failure||(phase==='pending'?'ثبت رسید · HTTP 503 · سرور نتوانست درخواست را انجام دهد.':'')}});
   }
   if(url.port==='18742'&&url.pathname==='/printers')return route.abort();
   if(url.port==='18743'&&url.pathname==='/printers'){
    lookups++;
    if(printerMode==='offline')return route.abort();
    if(printerMode==='other')return route.fulfill({json:{printers:['Other'],labels:[{name:'Other',model:'g500'}],version:'1.2.4'}});
    return route.fulfill({json:{printers:['GoDEX G500','Zebra GX430t (USB007)','2120T(Label)'],labels:[{model:'g500',name:'GoDEX G500'},{model:'gx430t',name:'Zebra GX430t (USB007)'},{model:'2120t',name:'2120T(Label)'}],version:'1.2.4'}});
   }
   if(url.port==='18743'&&url.pathname==='/jobs'){prints.push(route.request().postDataJSON());if(loseJobReply)return route.abort();return route.fulfill({json:{queued:true}})}
   if(url.pathname==='/api/firmware')return route.fulfill({json:{records:[{id:'firmware:x',created:'2026-12-16T13:00:00Z',kind:'firmware',data:{name:'برد آزمایشی',version:'DEMO',deviceModel:'PERSIA',board:'STM32F030C8',fileHash:'a'.repeat(64),fileName:'Test.hex',fileUploadedAt:'2026-12-16T12:00:00Z',fileSize:'42051'}}]}});
   if(url.pathname==='/api/board-station/installer'&&url.searchParams.has('status'))return route.fulfill({json:{ready:true}});
   if(url.pathname==='/api/board-station/oxygen/managed')return route.fulfill({json:{policy:{revision:1,lab:[{version:'R2.1'}],production:null},items:[]}});
   if(url.pathname==='/api/board-station/oxygen'){
    queries.push(url.searchParams);
    if(route.request().method()==='POST'){
     assert.ok(supported());
     assert.deepEqual(route.request().postDataJSON(),{action:'issue',release:'R2.1',confirmBench:true,chip,agent:'a'.repeat(511)+'1'});
     return route.fulfill({json:{envelope:'sealed-oxygen'}});
    }
    return route.fulfill({status:sensor==='forbidden'?403:200,json:{protocol:'HN-O2-1',target:'STM32F030K6',release:supported()||sensor==='old'?'R2.1':null}});
   }
   if(url.pathname==='/api/board-station'){
    const q=url.searchParams;queries.push(q);
    assert.ok(!['agent','stations'].includes(q.get('view')));
    if(route.request().method()==='POST'){
     const payload=route.request().postDataJSON();calls.push(payload);
     if(payload.action==='return-interrupted'){
      assert.equal(payload.ref,blocked.interruptedRef);assert.equal(payload.confirm,'return');assert.equal(payload.agent,agent);
      assert.equal(payload.body,undefined);
      return route.fulfill({json:{body:'123987',returned:true}});
     }
     if(payload.action==='lab-result'){
      assert.equal(q.get('role'),'board-operator');assert.equal(payload.job,'2');
      return route.fulfill({json:{...payload,by:'کارشناس نمونه',at:Date.now()}});
     }
     if(payload.action==='set-trials'){
      assert.equal(q.get('role'),'admin');assert.equal(payload.ids,payload.product==='five'?(payload.revision==='0'?'test':''):'lab1,lab2');
      return route.fulfill({json:{revision:Number(payload.revision)+1,at:Date.now(),by:'مدیر نمونه'}});
     }
     if(payload.action==='cancel-exchange'){
      assert.equal(payload.id,exchange.id);assert.equal(payload.chip,exchange.uid);assert.equal(payload.agent,agent);
      assert.equal(payload.body,proposal.body);exchange=null;
      return route.fulfill({json:{cancelled:true}});
     }
     if(payload.action==='request-exchange'){
      assert.equal(payload.chip,chip);assert.equal(payload.reason,proposal.reason);
      if(exchangeFail){exchangeFail=false;return route.fulfill({status:503,json:{error:'پاسخ سرور نرسید'}})}
      exchange=freeReplacement?{...proposal,state:'approved',direct:true,production}:{...proposal,review:priorJob};return route.fulfill({json:{swap:exchange}});
     }
     if(payload.action==='continue-exchange'){
      assert.equal(payload.chip,chip);assert.equal(payload.id,proposal.id);assert.equal(payload.agent,agent);
      assert.equal(payload.releaseKey,exchange.review.releaseKey);assert.equal(payload.previous,priorJob.body);
      assert.equal(payload.confirm,'separated');assert.ok(['failed','retired','registered','unresolved'].includes(exchange.review.state));
      exchange={...proposal,state:'approved',direct:true,production,released:exchange.review};
      return route.fulfill({json:{swap:exchange}});
     }
     if(payload.action==='decide-exchange'){
      assert.equal(q.get('role'),'admin');assert.equal(payload.chip,chip);assert.equal(payload.id,proposal.id);
      assert.equal(payload.releaseKey,conflict?.releaseKey);
      exchange=null;return route.fulfill({json:{decided:true}});
     }
     if(payload.action==='reserve'&&recycle){
      assert.equal(payload.agent,agent);assert.equal(payload.resume,'1');
      if(recycle==='unused')return route.fulfill({json:{body:'000009',unused:true,claim:payload.requestId,requiresErase:true,model:'SA10',product:'q',revision:2,version:'fixed-5600-500-889db2e4',board:'SOSHYA STM32F030C8'}});
      return route.fulfill({json:{body:'123987',claim:payload.requestId,requiresErase:true,model:'SA5',product:'p',revision:1,version:'۲.۴',board:'B1'}});
     }
     assert.ok(['issue','reserve','approve'].includes(payload.action));
     if(q.has('lab')&&labStop)return route.fulfill({status:labStop.startsWith('سرور')||labStop.startsWith('ثبت سریال')?503:409,json:{error:labStop}});
     if(q.has('lab'))return route.fulfill({json:{lab:true,protocol:'HN-SWD-2',body:'990002',serial:'990002',sealed:'sealed',fingerprint}});
     if(payload.action==='issue'&&payload.body==='000009'){
      assert.ok(payload.claim);assert.equal(payload.memory,'erase');assert.equal(payload.product,'q');
      return route.fulfill({json:{body:'000009',protocol:'HN-SWD-2',serial:'000009',sealed:'sealed',fingerprint}});
     }
     if(payload.action==='reserve')return route.fulfill({json:{body:'123988',model:'SA5',product:'p',revision:1,version:'۲.۴',board:'B1'}});
     return route.fulfill({json:payload.action==='approve'?{revision:2,by:'مدیر نمونه',at:Date.now()}:{body:'123987',protocol:'HN-SWD-2',serial:'123987',sealed:'sealed',fingerprint}});
    }
    if(q.get('view')==='decisions')return route.fulfill({json:{items:[{lab:true,by:'مدیر نمونه',at:new Date().toISOString(),cursor:1,previous:[],next:['test']}]}});
    if(q.get('view')==='history'&&q.get('firmware'))return route.fulfill({json:{jobs:[{id:2,body:'990002',operatorName:'کارشناس نمونه',state:'done',issued_at:1785066666000,report:{by:'کارشناس نمونه',at:1785066666000,verdict:'pass',note:'میانبر بررسی شد'}}]}});
    if(q.get('view')==='exchanges')return route.fulfill({json:{items:q.get('all')==='1'?[
     {...proposal,state:'rejected',cancelledBy:'operator'},
     {...proposal,id:'completed',state:'done',version:production.version,previousProduction:{version:proposal.version}}
    ]:exchange?[{...proposal,review:conflict}]:[],after:null}});
    if(q.get('view')==='history'&&q.has('lab'))return route.fulfill({json:{jobs:[{id:2,serial:'990002',body:'990002',state:'done',issued_at:1785066666000,code:'9900022747',activation:'00431',model:'سوشیا ۵ لیتری sa5',labelModel:'SA5',version:'۲.۴'}]}});
    if(q.get('view')==='warranty')return route.fulfill({json:{body:q.get('body'),warranty:{day:'2026-12-17',months:24},total:1,dates:['2026-12-18T07:15:00Z']}});
    if(q.get('view')==='resolve'&&(q.get('body')==='112233'||(q.get('body')==='123987'&&phase==='done'&&actions.filter(x=>x.action==='start').length===2)))return route.fulfill({json:{product:'p',body:q.get('body'),model:'SA5',version:'۲.۴',board:'B1',protocol:'HN-SWD-2',swap:exchange,ownSwap:true,printedOnly:true,labelName:'سوشیا 5 لیتری',labelModel:'SA5',qr:'https://newcrm.nafasyar.com/warranty/activate?q='+'a'.repeat(32)}});
    if(q.get('view')==='models')return route.fulfill({json:{models:[{productId:'p',model:'SA5',trial:'test',...(q.has('lab')?{trials:[five]}:{}),name:'اکسیژن‌ساز سوشیا',revision:1},{productId:'q',model:'SA10',active:'v10',activeVersion:'fixed-5600-500-889db2e4',trialCount:1,trials:programs,name:'اکسیژن‌ساز سوشیا',revision:2},...(q.get('role')==='admin'?[{productId:'five',model:'SA5',name:'سوشیا 5 لیتری',revision:0}]:[])]}});
    if(q.get('view')==='versions'&&q.get('product')==='five')return route.fulfill({json:{adminManaged:true,versions:[],candidates:[{id:'test',version:'R1',model:'SA5',name:'QC',board:sa5.board,hash:sa5.sha256}],trials:{revision:0,items:[five]}}});
    if(q.get('view')==='versions')return route.fulfill({json:q.get('product')==='q'?{adminManaged:true,...(q.get('role')==='admin'?{trials:{revision:0,items:programs}}:{}),versions:[{id:'v10',model:'SA10',version:'fixed-5600-500-889db2e4',board:'SOSHYA STM32F030C8'}]}:{versions:[{id:'v',model:'SA5',version:'۲.۴',board:'B1'}]}});
    if(q.get('view')==='resolve')return q.get('product')==='q'?route.fulfill({status:409,json:{error:'مدل انتخابی با سریال بدنه مطابقت ندارد.'}}):route.fulfill({json:{product:'p',model:'SA5',body:q.get('body'),board:'B1',version:'۲.۴',revision:1}});
    return route.fulfill({json:{jobs:[{id:1,...(q.get('role')==='admin'?{issuerName:'صادرکننده نمونه',operatorName:'مسئول نمونه'}:{}),serial:"00001",body:'123987',state:'done',issued_at:1785066666000,code:'0000105088',model:'SA5',version:'۲.۴'}]}});
   }
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><body><div id="root"></div></body></html>'});
   return route.abort();
  });
  for(const role of ['board-operator','technical','line-manager','quality','admin','firmware-engineer']){
   await page.goto('http://127.0.0.1/?'+role);
   await page.addScriptTag({content:js});
   const by=t=>page.getByText(t,{exact:true});
   const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),role+' overflow '+width);
    if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,label+'-'+width+'.png'),fullPage:true});
   };
   if(o83){await o83.test(role,shot);continue}
   if(role==='firmware-engineer'){
    await by('جزئیات').click();await by('دانلود فایل HEX').waitFor();
    await page.getByRole('dialog').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
    const bounds=await page.getByRole('dialog').boundingBox();
    assert.ok(bounds.x>=-1&&bounds.x+bounds.width<=width+1&&bounds.y>=-1&&bounds.y+bounds.height<=845);
    assert.equal(await page.locator('.hn-board').count(),0);await shot(role);continue;
   }
   if(role!=='board-operator')await page.locator('.hn-board-open').click();
   if(role!=='board-operator'){
    assert.equal(await by('آزمایشی').count(),0);
    assert.equal(await by('سنسور اکسیژن').count(),0);
   }
   if(role==='board-operator'){
    await page.locator('.hn-devices span[data-ok=true]').nth(3).waitFor();
    assert.match(await page.locator('[data-swd]').innerText(),/STM32F030C8.*۶۴.*گزارش‌شده.*SWD 400 kHz/);
    assert.equal(await by('درخواست تأیید از مدیر').count(),0);await shot('operator-ready');
    assert.equal(actions.some(c=>c.action==='start'),false);
    assert.equal(await page.locator('a[download]:not([href^="/api/board-station/installer?"])').count(),0);
    await page.locator('[data-version-kind="board"] a[download]').waitFor();
    await by('سنسور اکسیژن').click();
    await page.getByText(/هنوز نسخهٔ مجاز تولید سنسور/).waitFor();
    assert.equal(await by('آزمایشی سنسور').count(),0);
    assert.equal(await by('تمرین بدون برد').count(),0);
    assert.equal(await by('آزمون قدیمی R2.1').count(),0);
    assert.equal(await by('پروگرام با حفظ تنظیمات').count(),0);
    await shot('oxygen-production-missing');
    await page.evaluate(()=>window.legacyTest());
    const oxygen=page.locator('.hn-oxygen');
    const check=oxygen.getByText('بررسی دوبارهٔ اتصال');
    await oxygen.getByText('STM32F030K6',{exact:true}).first().waitFor();
    await oxygen.getByText(/تراشهٔ ۳۲/).waitFor();
    assert.ok(await by('شروع پروگرام سنسور').isDisabled());
    await oxygen.locator('[data-version-kind="board"]').getByText('1.0.13',{exact:true}).first().waitFor();
    await shot('oxygen-live');
    sensor='legacy';await check.click();await oxygen.getByText(/واسط فعلی/).waitFor();
    sensor='busy';await check.click();await oxygen.getByText(/ایستگاه مشغول است/).waitFor();
    const before=actions.length;
    sensor='forbidden';await check.click();await oxygen.getByText(/دسترسی مسئول پروگرام/).waitFor();
    assert.equal(actions.length,before);
    sensor='old';await check.click();await oxygen.getByText(/برای پروگرام سنسور، واسط/).waitFor();
    const program=by('شروع پروگرام سنسور');
    assert.ok(await program.isDisabled());
    for(const mode of ['released','error','mismatch']){
     sensor=mode;await check.click();
     const bench=oxygen.getByRole('checkbox');await bench.waitFor();
     assert.ok(await program.isDisabled());assert.ok(!await bench.isChecked());
     await bench.check();
     if(mode==='released')await shot('oxygen-ready');
     await program.click();await oxygen.getByText(/پروگرام در حال انجام است/).waitFor();
     assert.ok(await program.isDisabled());assert.ok(await check.isDisabled());
     await oxygen.getByText(mode==='released'?/پاسخ سنسور پس از ریست/:mode==='error'?/خطای شبیه‌سازی/:/نتیجهٔ پروگرام مشخص نیست/).waitFor();
     assert.ok(await program.isDisabled());
     if(mode==='released')await shot('oxygen-done');
     assert.equal(actions.filter(a=>a.action==='oxygen-start'&&a.run===sensorRun).length,1);
    }
    console.log('PASS simulated R2.1 lab confirmation, success, failure and changed chip',width);
    for(const mode of ['cal','badRead']){
     sensor=mode;liveIndex=0;await check.click();await oxygen.getByRole('checkbox').check();
     await program.click();await oxygen.getByText('پایش زندهٔ سنسور',{exact:true}).waitFor();
     const input=oxygen.getByLabel('عدد شاهد (٪)'),recordLive=by('ثبت دستی نقطه');
     const capture=async (i,v)=>{
      await oxygen.getByText(/شماره نمونه/).waitFor();
      await input.fill('۱۰۱');assert.ok(await recordLive.isDisabled());
      await oxygen.locator('select').selectOption('other');await input.fill(v);
      assert.ok(await recordLive.isDisabled());
      await oxygen.locator('select').selectOption(i?'psa':'air');
      assert.ok(await recordLive.isDisabled());
      await oxygen.getByRole('checkbox').check();
      if(mode==='cal'&&i===1)await shot('calibration-live');
      await recordLive.click();await oxygen.getByText(/موقتاً ثبت شد/).waitFor();
     };
     for(const [i,v] of ['۲۰٫۹','٧٥٫١','94.8'].entries()){
      liveIndex=i;await capture(i,v);
      await by(i===2?'بازبینی سه نقطه':'رفتن به نقطهٔ بعدی').click();
     }
     liveIndex=1;await by('اصلاح').nth(1).click();await capture(1,'۷۵٫۳');await by('بازبینی سه نقطه').click();
     const save=by('ذخیره، ریست و بازخوانی');assert.ok(await save.isDisabled());
     await oxygen.getByRole('checkbox').check();
     if(mode==='cal')await shot('calibration-review');
     await save.click();
     if(mode==='cal'){
      await oxygen.getByText(/سه نقطه پس از ریست/).waitFor();await shot('calibration-verified');
      assert.ok((await oxygen.getByRole('status').last().innerText()).includes('۷۵٫۳'));
      await by('سنسور بعدی').click();
     }else{
      await oxygen.getByText(/تطبیق نهایی تأیید نشده/).waitFor();
      assert.equal(await save.count(),0);await shot('calibration-uncertain');
      page.once('dialog',d=>d.accept());await by('خروج از کالیبراسیون').click();
     }
     assert.equal(actions.filter(a=>a.action==='oxygen-commit'&&a.run===calibrationRun).length,1);
     await oxygen.getByText(/تراشهٔ ۳۲ کیلوبایتی شناسایی شد/).waitFor();
     await oxygen.getByRole('checkbox').waitFor();
    }
    console.log('PASS real calibration UI on simulated V2, three points, source, edit, consent and post-reset mismatch',width);
    sensor='normal';await check.click();await oxygen.getByText(/فایل آزمایشی سازگار/).waitFor();
    await oxygen.getByText(/تراشهٔ ۳۲ کیلوبایتی شناسایی شد/).waitFor();
    const count=actions.length,requests=queries.length;
    assert.equal(await by('تمرین بدون برد').count(),0);
    assert.equal(await by('شروع پروگرام نمایشی').count(),0);
    assert.equal(actions.length,count,JSON.stringify(actions.slice(count).map(x=>x.action)));assert.equal(queries.length,requests);assert.equal(calls.length,0);
    await page.evaluate(()=>window.endLegacy());
    console.log('PASS oxygen preflight, old agent, busy, denied, no practice action, no ticket/USB writes',width);
    await by('آزمایشی').click();assert.equal(await page.locator('a[download]:not([href^="/api/board-station/installer?"])').count(),0);
    await page.locator('[data-version-kind="board"] a[download]').waitFor();
    const model=page.getByLabel('مدل دستگاه'),labButton=by('دریافت سریال و پروگرام آزمایشی');
    await model.selectOption('q');assert.ok(await labButton.isDisabled());
    const labChoice=page.getByLabel('برنامهٔ آزمایشی',{exact:true});
    await labChoice.selectOption('lab2');await page.getByText(/یک بار واسط مجهز/).waitFor();assert.ok(await labButton.isDisabled());
    upgrade=true;await by('بررسی دوبارهٔ اتصال').click();
    await page.getByText(/یک بار واسط مجهز/).waitFor({state:'detached'});
    await shot('operator-programs');assert.ok(await labButton.isEnabled());
    await model.selectOption('p');await page.getByText(/پشتیبانی از همهٔ مدل‌های سازگار/).waitFor();
    assert.ok(await labButton.isDisabled());await shot('sa5-old-agent');
    managedModels=true;upgrade=false;await by('بررسی دوبارهٔ اتصال').click();
    await page.getByText(/پشتیبانی از همهٔ مدل‌های سازگار/).waitFor({state:'detached'});
    await page.locator('[data-version-kind="board"]').getByText('1.0.12+',{exact:true}).waitFor();
    await shot('trial');
    await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('دریافت سریال و پروگرام آزمایشی')&&!b.disabled));
    await by('پاک‌کردن کامل').click();await labButton.click();
    await page.getByText(/یک سریال آزمایشی جدید/).waitFor();await shot('erase-confirm');
    await by('انصراف').click();assert.equal(calls.length,0);
    assert.equal(await by('حفظ اطلاعات').getAttribute('aria-pressed'),'true');
    await labButton.click();await page.getByText(/رسید در صف.*HTTP 503/).waitFor();await shot('pending');
    assert.equal(calls.at(-1).catalog,'models');assert.equal(calls.at(-1).trial,'test');
    assert.equal(await by('00431').count(),0);
    phase='done';
    await by('00431').waitFor();await shot('trial-done');
    const copies=page.getByLabel('تعداد لیبل',{exact:true});
    const more=page.getByRole('button',{name:'افزایش تعداد لیبل'}),less=page.getByRole('button',{name:'کاهش تعداد لیبل'});
    assert.equal(await copies.inputValue(),'1');assert.ok(await less.isDisabled());
    await more.click();await more.click();await less.click();
    assert.equal(await copies.inputValue(),'2');
    await page.getByText('چاپ ۲ لیبل آزمایشی').click();
    await page.waitForFunction(()=>window.lastLabel?.svg===true);
    const printed=await page.evaluate(()=>window.lastLabel.text);
    assert.deepEqual(await page.evaluate(()=>[window.lastLabel.count,window.lastLabel.identical]),[2,true]);
    assert.ok(printed.includes('990002')&&!printed.includes('00431'));
    assert.match(printed,/آزمایشی.*سوشیا.*SA5/);assert.ok(!printed.includes('اسکن کنید'));
    await by('سوابق پروگرام').click();await by('سوابق آزمایشی').click();await by('00431').waitFor();
    await page.getByLabel('تاریخ شمسی').fill('۱۴۰۵/۰۹/۲۸');
    const [filter]=await Promise.all([page.waitForRequest(r=>r.url().includes('day=1405')),by('جست‌وجو و تازه‌سازی').click()]);
    assert.equal(new URL(filter.url()).searchParams.get('day'),'1405/09/28');
    await by('00431').waitFor();await shot('trial-history');
    await by('ثبت نتیجهٔ کارکرد برد').click();
    await page.getByLabel('نتیجهٔ کارکرد').selectOption('fail');
    assert.ok(await by('ثبت نهایی نتیجه').isDisabled());
    await page.getByLabel(/شرح آزمون/).fill('نمونهٔ تست');
    await shot('operator-result');await by('ثبت نهایی نتیجه').click();await by('دارای ایراد').waitFor();
    assert.equal(calls.at(-1).action,'lab-result');
    assert.equal(await copies.inputValue(),'1');
    await by('پروگرام برد').click();await by('تولید سریال جدید').click();await model.selectOption('p');
    await by('دریافت سریال تولید').click();await by('123988').waitFor();await shot('new-serial');
    await page.getByLabel('سریال بدنه').fill('112233');await by('بررسی سریال').click();
    await by('گارانتی و تعویض برد').click();await page.getByText(/شروع گارانتی/).waitFor();
    assert.equal(await by('شروع پروگرام').count(),0);
    await shot('reprint');
    upgrade=true;
    await by('بررسی دوبارهٔ اتصال').click();
    const reason=page.getByLabel('دلیل تعویض'),send=by('بررسی و ادامه');
    const hint=page.locator('.hn-exchange-hint');
    const expectBlocked=async text=>{
     await hint.filter({hasText:text}).waitFor();
     assert.ok(await send.isDisabled());
     assert.equal(await send.getAttribute('aria-describedby'),await hint.getAttribute('id'));
    };
    const blockedAt=actions.length,postedAt=calls.length;
    await reason.fill('   ');await expectBlocked(/دلیل تعویض را/);
    await reason.fill(proposal.reason);await hint.waitFor({state:'hidden'});
    assert.ok(await send.isEnabled());
    await page.context().setOffline(true);await expectBlocked(/آفلاین/);
    await page.context().setOffline(false);await hint.waitFor({state:'hidden'});
    for(const [fields,text] of [
     [{phase:'idle',tool:false,usb:false,chip:null},/هنوز بررسی نشده/],
     [{phase:'idle',tool:false,usb:false,chip:null,advice:'ابزار پیدا نشد.'},/STM32CubeProgrammer/],
     [{phase:'idle',usb:false,chip:null},/کابل USB/],
     [{phase:'idle',chip:null},/تغذیه و سیم‌های برد جایگزین/],
     [{phase:'idle',chip:null,advice:'فقط یک پروگرامر متصل کنید.'},/فقط یک پروگرامر/],
     [{busyReason:'programming',chip:null},/اجرای سفارش دیگری/],
     [{busyReason:'finishing'},/پنل سنسور/],
     [{busyReason:'syncing'},/در حال ارسال/],
     [{busyReason:'fetch-failed'},/ارسال گزارش خطا/],
     [{busyReason:'lab-unverified'},/آزمون قبلی/],
     [{busyReason:'production-unverified'},/نامشخص/],
     [{busyReason:'production-unverified',retryCapable:true,interruptedRef:'b'.repeat(64)},/ثبت سریال برد قبلی قطعی نیست/],
     [{busyReason:'production-unverified',retryCapable:true,interruptedRef:'b'.repeat(64),beforeSerial:true},/آزاد کردن ایستگاه/],
     [{},/جزئیات نداده/],
     [{busyReason:'receipt',chip:null},/فقط ارسال رسید/]
    ]){
     blocked={autoQueue:true,...fields};
     await by('بررسی دوبارهٔ اتصال').click();
     if(fields.interruptedRef){
      await page.getByText(/نتیجهٔ پروگرام قبلی این ایستگاه نامشخص/).waitFor();
      assert.ok(await send.isEnabled());assert.equal(await page.locator('.hn-exchange button').count(),1);
      continue;
     }
     await expectBlocked(text);
     assert.equal(await reason.inputValue(),proposal.reason);
     if(fields.busyReason==='receipt'){
      await shot('exchange-receipt');
      if(process.env.QA_IMAGES)await page.locator('.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,'receipt-hint-'+width+'.png')});
     }
    }
    const beforeDrop=actions.length;
    dropStatus=true;
    await hint.filter({hasText:/پاسخ واسط قطع شد/}).waitFor({timeout:8500});
    assert.equal(await send.count(),0);
    await hint.filter({hasText:/فقط ارسال رسید/}).waitFor({timeout:8500});
    assert.ok(await send.isDisabled());
    blocked=null;
    await hint.waitFor({state:'hidden',timeout:8500});
    assert.deepEqual(actions.slice(beforeDrop).map(a=>a.action),['status','status','status']);
    assert.ok(await send.isEnabled());assert.equal(await reason.inputValue(),proposal.reason);
    assert.equal(calls.length,postedAt);
    assert.ok(actions.slice(blockedAt).every(a=>['probe','status'].includes(a.action)));
    assert.equal(actions.at(-1).action,'status');
    blocked={busyReason:'production-unverified',retryCapable:true,autoQueue:true,interruptedRef:'b'.repeat(64)};
    await by('بررسی دوبارهٔ اتصال').click();await page.getByText(/نتیجهٔ پروگرام قبلی این ایستگاه نامشخص/).waitFor();
    await send.click();await reason.waitFor();assert.equal(await reason.inputValue(),proposal.reason);
    assert.equal(actions.filter(a=>a.action==='confirm-return').length,1);
    await send.click();
    await page.getByText(/ثبت درخواست تأیید نشد/).waitFor();
    assert.equal(await reason.inputValue(),proposal.reason);await shot('operator-send-error');
    await send.click();
    await page.locator('.hn-exchange-result').getByText(proposal.id).waitFor();
    await page.getByText(/قبلاً با موفقیت پروگرام/).waitFor();
    if(process.env.QA_IMAGES)await page.locator('.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,'result-'+width+'.png')});
    console.log('PASS exchange reasons, offline, busy and automatic recovery without writes',width);
    await page.getByText(/نیاز به بررسی برد جایگزین/).waitFor();await shot('operator-exchange');
    const releaseFailed=by('بررسی و ادامه');
    assert.equal(await releaseFailed.count(),0);
    exchange.review={...priorJob,state:'unresolved'};await by('بررسی وضعیت تعویض').click();
    await page.getByText(/نتیجهٔ سفارش قبلی قطعی نیست/).waitFor();assert.equal(await releaseFailed.count(),0);
    for(const state of ['registered','retired','unresolved']){
     exchange={...proposal,review:{...priorJob,state,releaseKey:state+'-8'}};
     await by('بررسی وضعیت تعویض').click();
     await page.getByText(/با «بررسی و ادامه» جداسازی/).waitFor();
     assert.equal(await send.count(),1);
     if(process.env.QA_IMAGES)await page.locator('.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,state+'-'+width+'.png')});
     await send.click();await page.getByText(/برد برای تعویض آزاد شد/).waitFor();
     assert.ok(await by('ادامهٔ تعویض برد').isEnabled());
    }
    exchange={...proposal,review:{...priorJob,state:'failed',releaseKey:'4-8'}};await by('بررسی وضعیت تعویض').click();
    await releaseFailed.waitFor();
    if(process.env.QA_IMAGES)await page.locator('.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,'release-'+width+'.png')});
    await releaseFailed.click();await page.getByText(/برد از سفارش ناموفق آزاد شد/).waitFor();
    assert.ok(await by('ادامهٔ تعویض برد').isEnabled());
    exchange={...proposal,review:priorJob};await by('بررسی وضعیت تعویض').click();await page.getByText(/قبلاً با موفقیت پروگرام/).waitFor();
    assert.equal(await by('ادامهٔ تعویض برد').count(),0);
    exchange={...proposal,uid:'c'.repeat(24),state:'approved',blocked:'این برد در اختیار سریال 112234 است. برد جایگزین را تغییر دهید.'};
    await by('بررسی وضعیت تعویض').click();await page.getByText(/در اختیار سریال 112234/).waitFor();
    assert.equal(await by('ادامهٔ تعویض برد').count(),0);
    const change=by('تغییر برد جایگزین');
    page.once('dialog',dialog=>dialog.dismiss());await change.click();assert.ok(exchange);
    page.once('dialog',dialog=>dialog.accept());await change.click();
    await reason.waitFor();assert.equal(exchange,null);assert.equal(await reason.inputValue(),proposal.reason);
    freeReplacement=true;
    await reason.fill(proposal.reason);await send.click();
    await page.getByText(/برد برای این تعویض رزرو شده است/).waitFor();
    await page.getByText(/نسخهٔ مصوب از زمان درخواست تغییر کرده/).waitFor();
    assert.equal(await page.getByText(/در انتظار تأیید مدیر/).count(),0);
    if(process.env.QA_IMAGES)await page.locator('.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,'direct-'+width+'.png')});
    await by('ادامهٔ تعویض برد').click();
    await page.locator('.hn-board-receipt').getByText(production.version).waitFor();
    await by('شروع پروگرام').click();await by('پاک‌کردن کامل حافظهٔ برد؟').waitFor();
    await page.locator('.hn-erase').getByText(production.version).waitFor();
    await by('انصراف').click();upgrade=false;
    await by('بررسی دوبارهٔ اتصال').click();await by('بررسی سریال').click();
    assert.equal(await copies.inputValue(),'1');
    await copies.fill('۳');
    await page.getByRole('button',{name:/چاپ مجدد ۳ لیبل/}).click();
    await page.waitForFunction(()=>window.lastLabel?.text.includes('112233'));
    const browserLabel=await page.evaluate(()=>window.lastLabel);
    assert.match(browserLabel.text,/نفس‌یار طب.*اکسیژن‌ساز سوشیا.*۵ لیتری.*SA5.*شماره سریال.*112233.*برای فعال‌سازی گارانتی، اسکن کنید/);
    assert.equal(browserLabel.count,3);assert.ok(browserLabel.identical);
    assert.equal(prints.length,0);
    const previewPage=await browser.newPage();
    await previewPage.setContent(browserLabel.html);
    const pdf=await previewPage.pdf({preferCSSPageSize:true});
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,3);
    if(process.env.QA_IMAGES){
     fs.writeFileSync(path.join(process.env.QA_IMAGES,'activation-'+width+'.pdf'),pdf);
     await previewPage.locator('section').first().screenshot({path:path.join(process.env.QA_IMAGES,'activation-'+width+'.png')});
    }
    await previewPage.close();
    await shot('copies-preview');
    await page.getByLabel('سریال بدنه').fill('');

    const select=page.getByLabel('مدل دستگاه'),serial=page.getByLabel('سریال بدنه'),btn=by('شروع پروگرام');
    await select.selectOption('q');await serial.fill('123987');await serial.press('Enter');
    await page.getByRole('alert').waitFor();assert.ok(await btn.isDisabled());
    await select.selectOption('p');await by('بررسی سریال').click();await page.locator('.hn-board-receipt').waitFor();
    await serial.fill('۱۲۳۹۸۷');assert.ok(await btn.isDisabled());
    await select.selectOption('');await serial.press('Enter');await page.locator('.hn-board-receipt').waitFor();
    assert.equal(await select.inputValue(),'p');assert.equal(await serial.inputValue(),'123987');
    const ordersBefore=calls.length,requestsBefore=queries.length,actionCount=actions.length;
    const reasonBox=page.locator('.hn-station-busy');
    // Another window acquires the station after the operator has confirmed.
    await by('پاک‌کردن کامل').click();await btn.click();
    blocked={busyReason:'production-unverified'};
    await by('تأیید پاک‌کردن و پروگرام').click();
    await reasonBox.getByText(/برد تولیدی قبلی/).waitFor();
    assert.ok(await btn.isDisabled());assert.equal(await serial.inputValue(),'123987');
    assert.equal(await by('حفظ اطلاعات').getAttribute('aria-pressed'),'true');
    assert.ok(await reasonBox.evaluate(el=>el.nextElementSibling?.textContent==='شروع پروگرام'));
    await shot('operator-busy');
    for(const [fields,text] of [[{},/جزئیات نداده/],[{busyReason:'programming'},/اجرای سفارش دیگری/],
      [{busyReason:'syncing'},/در حال ارسال/],[{retryLab:true},/آزمون قبلی در این ایستگاه/],
      [{busyReason:'receipt'},/۱۵ ثانیه/]]){
      blocked=fields;await by('بررسی دوبارهٔ اتصال').click();
      await reasonBox.getByText(text).waitFor();assert.ok(await btn.isDisabled());
    }
    const afterManual=actions.length;
    blocked=null;
    await reasonBox.waitFor({state:'detached',timeout:8500});
    assert.ok(await btn.isEnabled());assert.equal(await serial.inputValue(),'123987');
    assert.deepEqual(actions.slice(afterManual).map(a=>a.action),['status']);
    assert.ok(!actions.slice(actionCount).some(a=>a.action==='start'));
    assert.equal(calls.length,ordersBefore);assert.equal(queries.length,requestsBefore);
    console.log('PASS production busy reasons, no issue/start, local status recovery',width);
    blocked={busyReason:'production-unverified',autoQueue:true,retryCapable:true,interruptedRef:'a'.repeat(64)};
    await by('بررسی دوبارهٔ اتصال').click();
    await by('برد قبلی را جدا نگه داشتم، ادامه').waitFor();
    assert.equal(await page.getByLabel('سریال سفارش ناتمام').count(),0);
    await shot('unknown');await by('برد قبلی را جدا نگه داشتم، ادامه').click();
    await page.getByText(/هیچ بردی پاک نشد/).waitFor();
    blocked={busyReason:'production-unverified',autoQueue:true,retryCapable:true,beforeSerial:true,interruptedRef:'b'.repeat(64)};
    await by('بررسی دوبارهٔ اتصال').click();await by('آزاد کردن ایستگاه').waitFor();
    recycle=true;await select.selectOption('p');await by('دریافت سریال تولید').click();
    await page.getByText(/سریال ناموفق قبلی انتخاب شد/).waitFor();
    assert.equal(await serial.inputValue(),'123987');
    assert.equal(actions.filter(a=>a.action==='confirm-return').length,3);
    assert.ok(!actions.slice(actionCount).some(a=>a.action==='start'));
    assert.ok(await by('حفظ اطلاعات').isDisabled());assert.equal(await by('پاک‌کردن کامل').getAttribute('aria-pressed'),'true');
    await shot('returned');console.log('PASS automatic retry, unknown checkpoint and exchange request without flash',width);
    recycle=false;
    await serial.fill('');
    const zx=require(require.resolve('@zxing/library',{paths:[require.resolve('@zxing/browser')]}));
    const qr=new zx.QRCodeWriter().encode('123987',zx.BarcodeFormat.QR_CODE,0,0,new Map());
    const pixels=Array.from({length:qr.getHeight()},(_,y)=>Array.from({length:qr.getWidth()},(_,x)=>qr.get(x,y)));
    await page.evaluate(rows=>{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=rows.length*12;
      const ctx=canvas.getContext('2d');
      navigator.mediaDevices.getUserMedia=async()=>{
       const paint=()=>rows.forEach((row,y)=>row.forEach((cell,x)=>{ctx.fillStyle=cell?'black':'white';ctx.fillRect(x*12,y*12,12,12)}));
       const stream=canvas.captureStream(10);paint();
       const timer=setInterval(()=>{if(stream.active)paint();else clearInterval(timer)},100);
       window.testCamera=stream;return stream;
      };
    },pixels);
    await by('اسکن با دوربین').click();
    await page.locator('.hn-board-receipt').waitFor();
    assert.equal(await serial.inputValue(),'123987');assert.equal(await select.inputValue(),'p');
    await page.waitForFunction(()=>window.testCamera&&!window.testCamera.active);
    await shot(role);
    await by('پاک‌کردن کامل').click();await btn.click();
    assert.equal(await page.getByText(/یک سریال آزمایشی جدید/).count(),0);
    await by('تأیید پاک‌کردن و پروگرام').click();
    await page.getByText(/رسید در صف/).waitFor();await shot('issued');
    assert.deepEqual(calls.at(-1),{action:'issue',product:'p',body:'123987',revision:'1',agent,chip,memory:'erase',catalog:'models'});
    phase='done';await page.getByRole('button',{name:/چاپ مجدد لیبل/}).waitFor();
    assert.equal(await copies.inputValue(),'1');
    await by('شناسایی چاپگر').click();await page.getByLabel('چاپگر لیبل').selectOption({label:'GoDEX G500'});
    await page.getByRole('button',{name:/چاپ مجدد لیبل/}).click();await page.getByText(/یک لیبل به صف/).waitFor();
    await shot('label-sent');
    assert.equal(prints.length,1);assert.equal(prints[0].pages.length,1);assert.equal(prints[0].pages[0].length,21600);
    assert.equal(prints[0].width,360);assert.equal(prints[0].height,240);
    const bits=Buffer.from(prints[0].pages[0],'hex');
    const light=Uint8ClampedArray.from({length:360*240},(_,i)=>bits[i>>3]&(128>>(i%8))?0:255);
    const bitmap=new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(light,360,240)));
    assert.equal(new zx.QRCodeReader().decode(bitmap).getText(),'https://newcrm.nafasyar.com/warranty/activate?q='+'a'.repeat(32));
    const reprint=page.getByRole('button',{name:/چاپ مجدد .*لیبل/});
    for(const invalid of ['','۰','-1','1.5','2e1','501']){
     await copies.fill(invalid);assert.ok(await reprint.isDisabled());
    }
    await copies.fill('500');assert.ok(await more.isDisabled());assert.ok(await reprint.isEnabled());
    await page.getByLabel('چاپگر لیبل').selectOption({label:'Zebra GX430t (USB007)'});
    assert.ok(await reprint.isDisabled());
    await copies.fill('256');assert.ok(await more.isDisabled());assert.ok(await reprint.isEnabled());
    await copies.fill('٢');await reprint.click();await page.getByText(/۲ لیبل به صف Zebra/).waitFor();
    const z=prints[1];assert.deepEqual([z.width,z.height,z.model,z.pages.length,z.pages[0].length],[540,360,'gx430t',2,48960]);assert.equal(z.pages[0],z.pages[1]);
    const raw=Buffer.from(z.pages[0],'hex');
    const lum=Uint8ClampedArray.from({length:540*360},(_,i)=>raw[Math.floor(i/540)*68+((i%540)>>3)]&(128>>((i%540)%8))?0:255);
    assert.equal(new zx.QRCodeReader().decode(new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(lum,540,360)))).getText(),'https://newcrm.nafasyar.com/warranty/activate?q='+'a'.repeat(32));
    await page.getByLabel('چاپگر لیبل').selectOption({label:'Delta 2120T · 2120T(Label)'});
    await copies.fill('4');await reprint.click();await page.getByText(/۴ لیبل به صف/).waitFor();
    const lastLookup=lookups;
    assert.equal(prints[2].model,'2120t');assert.equal(prints[2].pages.length,4);
    assert.ok(prints[2].pages.every(p=>p===prints[0].pages[0]));
    await by('سوابق پروگرام').click();await by('سوابق تولید').waitFor();
    await page.getByLabel('جست‌وجوی برد').fill('123987');await by('جست‌وجو و تازه‌سازی').click();
    await copies.waitFor();assert.equal(await copies.inputValue(),'1');
    const printer=page.getByLabel('چاپگر لیبل');
    assert.equal(await printer.inputValue(),'2120T(Label)');
    assert.equal(lookups,lastLookup);
    await printer.selectOption({label:'GoDEX G500'});
    await copies.fill('۳');await reprint.click();await page.getByText(/۳ لیبل به صف GoDEX/).waitFor();
    assert.equal(prints.length,4);assert.equal(prints[3].pages.length,3);
    assert.ok(prints[3].pages.every(p=>p===prints[0].pages[0]));
    await shot('copies-history');
    // Disconnect after accepting a job. Only the directory may be retried.
    printerMode='offline';loseJobReply=true;
    await reprint.click();await page.getByText(/ارسال تأیید نشد/).waitFor();
    await page.getByText(/چاپگر انتخاب‌شده در دسترس نیست/).waitFor();
    assert.ok(await reprint.isDisabled());assert.equal(prints.length,5);
    assert.equal(await printer.inputValue(),'GoDEX G500');
    await shot('printer-disconnected');
    printerMode='ok';loseJobReply=false;
    await reprint.click({trial:true,timeout:6500});
    assert.equal(await copies.inputValue(),'3');
    assert.equal(await printer.inputValue(),'GoDEX G500');
    assert.equal(prints.length,5);assert.ok(lookups>=lastLookup+3);
    await page.getByText(/ارسال تأیید نشد/).waitFor();
    await by('سوابق آزمایشی').click();await by('00431').waitFor();
    assert.equal(await printer.inputValue(),'GoDEX G500');
    await page.getByText('چاپ لیبل آزمایشی').click();
    await page.getByText(/یک لیبل به صف GoDEX/).waitFor();
    assert.equal(prints.length,6);assert.equal(prints[5].printer,'GoDEX G500');
    const trialBits=Buffer.from(prints[5].pages[0],'hex');
    const trialLight=Uint8ClampedArray.from({length:360*240},(_,i)=>trialBits[i>>3]&(128>>(i%8))?0:255);
    assert.equal(new zx.QRCodeReader().decode(new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(trialLight,360,240)))).getText(),'HN:TEST:990002:9900022747');
    assert.equal(prints[5].pages.length,1);
    console.log('PASS printer reused across history and trial, outage, auto reconnect, no job replay',width);
    console.log('PASS production, history, trial, copy limits, browser PDF and identical direct labels',width);
    assert.equal(actions.filter(a=>a.action==='start').length,2);
    upgrade=true;recycle='unused';failure='پروگرام و تطبیق حافظه · پاک‌شدن کامل فلش تأیید نشد.';
    await by('پروگرام برد').click();await by('تولید سریال جدید').click();await select.selectOption('q');
    await by('دریافت سریال تولید').click();await page.getByText(/سریال رزروشدهٔ بدون سفارش/).waitFor();
    assert.equal(await serial.inputValue(),'000009');assert.ok(await by('حفظ اطلاعات').isDisabled());
    await shot('unused');await btn.click();await by('انصراف').click();
    assert.equal(actions.filter(a=>a.action==='start').length,2);
    await by('پاک‌کردن کامل').click();await btn.click();await by('تأیید پاک‌کردن و پروگرام').click();
    await page.getByText(/سریال 000009.*پاک‌شدن کامل فلش تأیید نشد/).waitFor();
    await by('آزاد کردن ایستگاه').waitFor();await shot('erase-failure');
    await by('آزاد کردن ایستگاه').click();await page.getByText(/هیچ بردی پاک نشد/).waitFor();
    assert.equal(actions.filter(a=>a.action==='start').length,3);
    upgrade=false;recycle=false;failure='';phase='idle';
    console.log('PASS SA10 unused reservation, consent, failure reason, recovery without another write',width);
    reportedVersion='1.0.19';
    await by('تنظیمات ایستگاه').click();
    const installer=page.locator('a[download][href*="board-station"]');
    await page.locator('[data-version-kind="board"] [data-state="ok"]').waitFor();
    await shot('station-versions');
    await page.locator('a[download][href*="HamnafasPrintSetup-1.2.4.exe"]').waitFor();
    assert.equal(await installer.getAttribute('href'),'/api/board-station/installer?v=1.0.19-3c7455fb');
    assert.equal(await installer.getAttribute('download'),'HamNafas-Station-1.0.19-Full-x64.exe');
    assert.ok(fs.readFileSync('app/api/board-station/installer/route.ts','utf8').includes('3c7455fb614ddecbb308d4bbe6fdc25b4424f259d283e1a044dad76015a37ad2'));
    await page.getByText(/نصب درایور ST-LINK خودکار است/).waitFor();
    await page.getByLabel('چاپگر لیبل').selectOption({label:'Zebra GX430t (USB007)'});
    await shot('settings');
    for(const [msg,expected,screen] of [
     ['بررسی سفارش · HTTP 200 · صفحهٔ وب (HTML) دریافت شد.',/نوشتن روی برد شروع نشد.*HTTP 200.*HTML/,'response-error'],
     ['پاسخ ایستگاه معتبر نیست.',/واسط قدیمی.*۱٫۰٫۱۳/,'old-station']
    ]){
     failure=msg;
     await by('آزمایشی').click();await model.selectOption('p');
     const starts=actions.filter(a=>a.action==='start').length;
     await labButton.click();await page.getByRole('status').filter({hasText:expected}).waitFor();
     assert.equal(await page.locator('.hn-steps [data-current=true]').count(),0);
     await shot(screen);
     assert.equal(actions.filter(a=>a.action==='start').length,starts+1);
     await by('پیگیری از سوابق و بازگشت').click();
    }
    failure='';labErase=false;
    await by('بررسی دوبارهٔ اتصال').click();await model.selectOption('p');
    await by('پاک‌کردن کامل').click();
    await page.getByText(/برای جایگزینی سریال/).waitFor();assert.ok(await labButton.isDisabled());
    labErase=true;retryLab=true;
    await by('بررسی دوبارهٔ اتصال').click();await page.getByText(/آزمون قبلی این برد/).waitFor();
    await by('حفظ اطلاعات').click();assert.ok(await labButton.isDisabled());
    await shot('unfinished-lab');
    const beforeStop=actions.filter(a=>a.action==='start').length;
    for(const [label,msg] of [
     ['guard','سرور نتوانست سوابق برد را برای پاک‌کردن کامل بررسی کند. سریال آزمایشی صادر نشد و برد پاک نشد. اگر خطا تکرار شد، به مدیر سامانه اطلاع دهید.'],
     ['issue','ثبت سریال آزمایشی در سرور قطعی نیست. فرمان پروگرام ارسال نشد. پیش از درخواست مجدد، «سوابق پروگرام» و سپس «سوابق آزمایشی» را بررسی کنید.'],
     ['registered','این برد برای سریال 000001 ثبت موفق تولید دارد. حافظه پاک نشد. پاک‌کردن این برد به تأیید مدیر سیستم نیاز دارد.'],['active','عملیات این برد برای سریال 990015 هنوز باز است. حافظه پاک نشد. ابتدا نتیجهٔ عملیات قبلی را مشخص کنید.']]){
     labStop=msg;
     await by('پاک‌کردن کامل').click();await labButton.click();
     await by('تأیید پاک‌کردن و پروگرام').click();
     await page.getByRole('alert').filter({hasText:msg}).waitFor();await shot('lab-stop-'+label);
     assert.equal(await page.getByText(/برای دریافت سریال آزمایشی جدید/).count(),0);
     assert.equal(calls.at(-1).retryLab,'1');
     assert.equal(actions.filter(a=>a.action==='start').length,beforeStop);
    }
    labStop='';
    await by('پاک‌کردن کامل').click();await labButton.click();
    const starts=actions.filter(a=>a.action==='start').length;
    await by('تأیید پاک‌کردن و پروگرام').click();
    await page.getByText(/رسید در صف/).waitFor();
    assert.equal(calls.at(-1).memory,'erase');assert.equal(actions.filter(a=>a.action==='start').length,starts+1);
    assert.equal(actions.filter(a=>a.action==='start').at(-1).lab,true);
    retryLab=false;phase='done';await by('00431').waitFor();
    assert.equal(await printer.inputValue(),'Zebra GX430t (USB007)');
    // A cold start with another printer online must not silently reroute a label.
    printerMode='other';
    await page.reload();await page.addScriptTag({content:js});
    await by('سوابق پروگرام').click();
    await page.getByText(/در حال اتصال دوباره به چاپگر/).waitFor();
    assert.equal(await printer.inputValue(),'Zebra GX430t (USB007)');
    assert.ok(await reprint.isDisabled());
    printerMode='ok';
    await reprint.click({trial:true,timeout:6500});
    assert.equal(await printer.inputValue(),'Zebra GX430t (USB007)');
    await shot('printer-restored');
    await printer.selectOption({value:''});
    await by('سوابق آزمایشی').click();await by('00431').waitFor();
    assert.equal(await printer.inputValue(),'');
    assert.equal(prints.length,6);
    await by('سوابق تولید').click();
    console.log('PASS cold start, exact preferred printer, explicit browser choice',width);
   }else if(role==='technical'){
    await page.getByLabel('مدل دستگاه').selectOption('p');
    await page.locator('select').nth(1).selectOption('v');
    await by('تأیید نسخه برای تولید').click();await page.getByText(/نسخهٔ مصوب برای سفارش/).waitFor();
    assert.equal(calls.at(-1).action,'approve');await shot(role);
    await page.getByLabel('مدل دستگاه').selectOption('q');
    await page.locator('option[value="v10"]').waitFor({state:'attached'});
    assert.ok(await page.getByLabel('نسخه و برد برای تولید').isDisabled());
    assert.equal(await page.locator('.hn-trial').count(),0);continue;
   }else if(role==='quality'){
    assert.ok(await by('جست‌وجو و تازه‌سازی').isDisabled());await page.getByLabel('جست‌وجوی برد').fill('123987');await by('جست‌وجو و تازه‌سازی').click();
   }else if(role==='admin'){
    const before=actions.length;
    await by('مدیریت پروگرام بردها').waitFor();
    await by('بانک برنامه‌ها').click();assert.ok(await page.evaluate(()=>window.bank));
    await by('مدیریت ایستگاه').click();await by('تأیید یک‌بارمصرف تعویض').waitFor();
    await shot('admin-exchange');assert.ok(await by('تأیید یک‌بارمصرف تعویض').isEnabled());
    conflict=priorJob;await by('تازه‌سازی درخواست‌ها').click();await page.getByText(/قبلاً با موفقیت پروگرام/).waitFor();
    assert.ok(await by('تأیید یک‌بارمصرف تعویض').isDisabled());assert.ok(await by('رد درخواست').isEnabled());
    await shot('admin-registered');
    conflict={...priorJob,state:'failed',releaseKey:'4-8'};await by('تازه‌سازی درخواست‌ها').click();
    const approveFailed=by('آزادسازی از سفارش ناموفق و تأیید یک‌بارمصرف تعویض');
    await approveFailed.waitFor();await shot('admin-failed');
    if(process.env.QA_IMAGES)await page.locator('article.hn-exchange').screenshot({path:path.join(process.env.QA_IMAGES,'decision-'+width+'.png')});
    await approveFailed.click();await by('درخواستی در این فهرست نیست.').waitFor();
    await by('همهٔ درخواست‌ها').click();
    await page.getByText(/لغو توسط مسئول پروگرام/).waitFor();
    await page.getByText(/نسخهٔ هنگام درخواست/).waitFor();
    assert.equal(await page.locator('article.hn-exchange button').count(),0);
    if(process.env.QA_IMAGES)await page.locator('.hn-exchanges').screenshot({path:path.join(process.env.QA_IMAGES,'exchange-history-'+width+'.png')});
    console.log('PASS operator cancellation and prior version in admin history',width);
    await page.getByText(/تخصیص مسئول پروگرام/).click();assert.ok(await page.evaluate(()=>window.opened));
    await by('مجوزهای آزمایشی').click();
    await by('مدیریت').waitFor();await shot('admin-overview');await by('مدیریت').click();
    const writes=calls.length;
    await by('فعال‌سازی آزمایشی').click();assert.equal(await by('انتقال به تولید').count(),0);
    await by('انصراف').click();assert.equal(calls.length,writes);
    await by('فعال‌سازی آزمایشی').click();await shot('admin-approval');
    await by('تأیید و فعال‌سازی آزمایشی').click();
    await page.getByText(/فعال‌سازی آزمایشی انجام شد/).waitFor();
    assert.equal(calls.at(-1).ids,'lab1,lab2');
    await page.getByLabel('مدل دستگاه').selectOption('five');await by(five.notes).waitFor();
    await by('فعال‌سازی آزمایشی').click();await shot('sa5-admin');
    await by('تأیید و فعال‌سازی آزمایشی').click();await page.getByText(/فعال‌سازی آزمایشی انجام شد/).waitFor();
    assert.equal(calls.at(-1).action,'set-trials');assert.equal(calls.at(-1).labHashes,five.hash);
    await shot('admin-receipt');await by('لغو مجوز آزمایشی').click();await by('تأیید و لغو مجوز آزمایشی').click();
    await page.getByText(/لغو مجوز آزمایشی انجام شد/).waitFor();assert.equal(calls.at(-1).ids,'');
    await by('برنامه‌های تولید').click();await by('انتقال به تولید').click();
    await page.getByText(/میانبر بررسی شد/).waitFor();
    assert.ok(await by('تأیید و انتقال به تولید').isDisabled());
    assert.equal(await by('فعال‌سازی آزمایشی').count(),0);
    await page.getByLabel(/آزمون این فایل روی برد/).check();await shot('admin-both');
    await by('تأیید و انتقال به تولید').click();await page.getByText(/انتقال به تولید انجام شد/).waitFor();
    assert.equal(calls.at(-1).action,'approve');assert.equal(calls.at(-1).productionHash,five.hash);
    await by('سوابق و نتایج').click();await by('تاریخچهٔ مجوزها').click();
    await page.getByText(/آزمایشی · مدیر نمونه/).waitFor();await shot('admin-decisions');
    await by('برنامه‌های تولید').click();await page.getByLabel('مدل دستگاه').selectOption('p');
    await by('انتقال به تولید').click();await page.getByLabel(/آزمون این فایل روی برد/).check();
    await by('تأیید و انتقال به تولید').click();await page.getByText(/انتقال به تولید انجام شد/).waitFor();
    assert.deepEqual(calls.at(-1),{action:'approve',product:'p',firmware:'v',revision:'1'});
    assert.equal(actions.length,before);
    await by('سوابق و نتایج').click();await by('صادرکننده نمونه').waitFor();await by('مسئول نمونه').waitFor();
   }
   // The operator can reprint after history finishes loading. Check permissions after the async switch.
   await by('0000105088').waitFor();await by('00001').waitFor();
   assert.equal(await page.locator('.hn-label-quantity').count(),role==='board-operator'?1:0,role);
   assert.equal(await by('شروع پروگرام').count(),0);await shot('history-'+role);
  }
  console.log('PASS model, keyboard and QR video, mismatch, approval, role controls, download, lookup, layout',width);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1});
