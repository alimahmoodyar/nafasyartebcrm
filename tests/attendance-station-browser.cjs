// Browser integration test with two supplied public sample portraits, in a fresh Chrome profile.
const fs=require('node:fs'), os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'hn-face-qa-'));
const root=path.resolve(process.argv[2]),sent=new Map();let deny=false,failSync=true,links=0;let base,audioVersion=1;const audioRequests=[];
const setupOnly=process.argv[3]==='--setup-only',offlineAssets=process.argv[3]==='--offline-assets',firstKey='11111111-1111-4111-8111-111111111111',secondKey='22222222-2222-4222-8222-222222222222';
let activeTestKey=firstKey;
let faceEnrollment=true,upgradeShell=false;
const stationFeatures=process.argv[3]==='--station-features',deviceOffline=process.argv[3]==='--device-offline';
let testDeviceJwk;
const firstStationId='station:'+firstKey;
let setupFailure=setupOnly,linksAttempted=0,oldRevoked=false;
let missingCore=offlineAssets,missingSpeech=offlineAssets,speechRequests=0;
let resumeCore;
const sharedFaces=new Map();
const firstCoreDownload=new Promise(resolve=>{resumeCore=resolve});
function wav(frequency){
 const n=16000,buf=Buffer.alloc(44+n*2);
 buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);
 buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(8000,24);buf.writeUInt32LE(16000,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)buf.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*frequency*i/8000)),44+2*i);return buf;
}
const server=require('node:http').createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),route=url.pathname;
 // Model the company's same-origin gateway. A browser must retain its gateway
 // cookie on station-token requests, including background sync in the worker.
 if(route==='/attendance-station/')res.setHeader('Set-Cookie','station_gateway=test; Path=/; HttpOnly; SameSite=Lax');
 if(route.startsWith('/api/personnel/stations/')&&req.headers.authorization&&!req.headers.cookie?.includes('station_gateway=test')){
  res.writeHead(307,{Location:route});return res.end();
 }
 if(route==='/attendance-station/index.html'){res.writeHead(307,{Location:'/attendance-station/'+url.search});return res.end();}
 if(route.startsWith('/attendance-station/speech/')&&!route.endsWith('/wake.js'))speechRequests++;
 if((missingCore&&route==='/brand/hamnafas-512.png')||(missingSpeech&&route==='/attendance-station/speech/fa-0.42.1.bin')){
  if(missingCore&&route==='/brand/hamnafas-512.png')await firstCoreDownload;
  res.statusCode=404;return res.end('fixture asset missing');
 }
 if(route==='/api/personnel/stations')return res.end(JSON.stringify({station:{state:oldRevoked?'revoked':'active'}}));
 if(route.startsWith('/api/personnel/stations/')){
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};res.setHeader('Content-Type','application/json');
  if(route.endsWith('/faces')){
   if(req.headers.authorization!=='Bearer station-test'){res.statusCode=401;return res.end('{}')}
   if(req.method==='POST'){
    if(deny||!body.consent){res.statusCode=403;return res.end('{}')}
    const revision=(sharedFaces.get(body.memberId)?.revision||0)+1;
    sharedFaces.set(body.memberId,{id:body.memberId,name:'Sample A',revision,vectors:body.vectors});
    return res.end(JSON.stringify({enrolled:true,revision}));
   }
   if(url.searchParams.has('member'))return res.end(JSON.stringify(sharedFaces.get(url.searchParams.get('member'))));
   return res.end(JSON.stringify({people:[...sharedFaces.values()].map(({id,name,revision})=>({id,name,revision})),next:null}));
  }
  if(route.endsWith('/audio/sound')){
   if(req.headers.authorization!=='Bearer station-test'){res.statusCode=401;return res.end('{}')}
   if(url.searchParams.has('list'))return res.end(JSON.stringify(setupOnly?[{id:'sample1',hash:'tone1'},{id:'sample2',hash:'tone2'}]:[]));
   if(url.searchParams.has('id')){const second=url.searchParams.get('id')==='sample2';res.setHeader('ETag',second?'"tone2"':'"tone1"');res.setHeader('Content-Type','audio/wav');return res.end(wav(second?500:400))}
   if(url.searchParams.get('kind')==='out'||!audioVersion){res.statusCode=204;return res.end()}
   const etag='"voice-'+audioVersion+'"';audioRequests.push({etag,request:req.headers['if-none-match']||''});
   res.setHeader('ETag',etag);if(req.headers['if-none-match']===etag){res.statusCode=304;return res.end()}
   res.setHeader('Content-Type','audio/wav');return res.end(wav(200+audioVersion*100));
  }
  if(route.endsWith('/link')){
   if(req.method==='GET'){
    if(oldRevoked){res.statusCode=401;return res.end(JSON.stringify({error:'connection revoked'}));}
    return res.end(JSON.stringify({station:{id:'station:'+activeTestKey,name:'ایستگاه یک',location:'کارخانه',mode:'both',faceModel:'standard',faceEnrollment}}));
   }
   linksAttempted++;
   if(setupFailure){setupFailure=false;res.statusCode=503;return res.end(JSON.stringify({error:'ارتباط موقتاً برقرار نشد.'}));}
   activeTestKey=body.ticket.split('.')[0];const stationId='station:'+activeTestKey;links++;
   return res.end(JSON.stringify({token:'station-test',station:{id:stationId,name:'ایستگاه یک',location:'کارخانه',mode:'both',faceModel:'standard',faceEnrollment}}));
  }
  if(route.endsWith('/roster')){if(deny){res.statusCode=403;return res.end('{}')}if(req.method==='POST')return res.end(JSON.stringify({enrolled:body.memberId==='Alice'}));return res.end(JSON.stringify(url.searchParams.has('after')?{people:[{id:'Alice',name:'Sample A',faceRevision:sharedFaces.get('Alice')?.revision}],next:null}:{people:[{id:'Bob',name:'Sample B'}],next:'n'}))}
  if(body.memberId==='Slow')await pause(4500);
  if(failSync){res.statusCode=503;return res.end('{}')}
  if(deviceOffline){
   const crypto=require('node:crypto');
   const signed=JSON.stringify(['hamnafas-tpm-punch-v1','station:'+activeTestKey,body.id,body.memberId,body.at,body.direction]);
   if(!body.proof||!crypto.verify('sha256',Buffer.from(signed),crypto.createPublicKey({key:testDeviceJwk,format:'jwk'}),Buffer.from(body.proof,'base64'))){
    res.statusCode=403;return res.end(JSON.stringify({error:'Fixture rejected unsigned event'}));
   }
  }
  if(req.headers.authorization!=='Bearer station-test')throw Error('bearer');sent.set(body.id,body);return res.end(JSON.stringify({saved:true,id:body.id,...(body.direction==='auto'?{direction:'out'}:{})}));
 }
 const f=path.join(root,decodeURIComponent(route),route==='/attendance-station/'?'index.html':'');if(!fs.existsSync(f)||!fs.statSync(f).isFile()){res.statusCode=404;return res.end('missing')}
 res.setHeader('Content-Type',({'.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'})[path.extname(f)]||'application/octet-stream');
 if(upgradeShell&&(route.endsWith('/version.json')||route.endsWith('/sw.js')||route.endsWith('/station.js')||route==='/attendance-station/'))return res.end(fs.readFileSync(f,'utf8').replaceAll('157','158'));
 fs.createReadStream(f).pipe(res);
});
const windowWake=process.argv[3]==='--window-wake';
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--mute-audio',...(windowWake?['--enable-unsafe-extension-debugging']:[]),'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking','--disable-gpu','--remote-debugging-port=0','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
function pipeCommands(process){
 let next=0,pending=new Map(),rest='';
 process.stdio[4].setEncoding('utf8');
 process.stdio[4].on('data',chunk=>{
  const frames=(rest+chunk).split('\0');rest=frames.pop();
  for(const frame of frames){const message=JSON.parse(frame);pending.get(message.id)?.(message);pending.delete(message.id)}
 });
 return (method,params,sessionId)=>new Promise((resolve,reject)=>{
  const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error('Timeout: '+method))},15000);
  pending.set(id,message=>{clearTimeout(timer);resolve(message)});
  process.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
 });
}
let ws;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const file=path.join(profile,'DevToolsActivePort');
 let port='';
 for(let i=0;i<150&&!port;i++){
  try{port=fs.readFileSync(file,'utf8').split('\n')[0].trim()}catch(error){if(!['ENOENT','EBUSY','EPERM'].includes(error.code))throw error;}
  if(!port)await pause(80);
 }
 if(!port)throw Error('Chrome DevTools did not start');
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let n=0;const calls=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){calls.get(m.id)?.(m);calls.delete(m.id)}};
 const cmd=(method,params)=>new Promise(r=>{calls.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const m=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(m.result.exceptionDetails)throw Error(m.result.exceptionDetails.exception?.description||m.result.exceptionDetails.text);return m.result.result.value};
 const wait=async q=>{for(let i=0;i<150;i++){if(await ev(q))return;await pause(200)}throw Error(q+' : '+await ev("document.querySelector('#message')?.textContent"))};
 const check=(ok,reason)=>{if(!ok)throw Error(reason);console.log('PASS '+reason)};
 const open=async key=>{
  await cmd('Page.navigate',{url:base+'/attendance-station/index.html?qa='+Math.random()+(key?'#ticket='+key+'.'+('a'.repeat(64)):'')});
  await wait("document.readyState==='complete'&&typeof installTicket!=='undefined'");
 };
 await open(firstKey);
 if(deviceOffline){
  await wait("ready&&shellVerified");
  testDeviceJwk=await ev(`(async()=>{
   window.signingKey=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['sign','verify']);
   installation.station.deviceBound=true;installation.deviceFingerprint='original-fixture';
   await saveConnection(installation,installation);
   people=async()=>[{id:'Alice',name:'Alice'},{id:'Bob',name:'Bob'}];
   window.person='Alice';camera=async()=>{};recognizePunch=async()=>person;
   deviceProof=async parts=>{
    if(!window.signingKey)throw Error('کلید دستگاه در دسترس نیست.');
    const bytes=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',signingKey.privateKey,new TextEncoder().encode(JSON.stringify(parts)));
    return {fingerprint:'original-fixture',signature:btoa(String.fromCharCode(...new Uint8Array(bytes)))};
   };
   return crypto.subtle.exportKey('jwk',signingKey.publicKey);
  })()`);
  await cmd('Network.enable',{});
  await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await wait('!navigator.onLine');
  await ev("punch('auto')");
  check(await ev("pending().then(events=>events.length===1&&events[0].proof&&events[0].memberId==='Alice')"),'the device creates and stores a signed punch while offline');
  await ev("window.signingKey=null;window.person='Bob';punch('auto')");
  check(await ev("queueCount().then(n=>n===1&&el('message').textContent.includes('کلید دستگاه'))"),'same local profile cannot record a fresh offline punch after the signing key is removed');
  failSync=false;
  await cmd('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await wait("queueCount().then(n=>navigator.onLine&&n===0)");
  check(sent.size===1&&[...sent.values()][0].memberId==='Alice','reconnecting uploads the signed original once without the native host');
  return;
 }
 if(stationFeatures){
  await wait("ready&&shellVerified");
  check(await ev("!el('enroll-tab').hidden"),'an enabled station displays face registration');
  faceEnrollment=false;await ev('refreshStationSettings()');
  check(await ev("el('enroll-tab').hidden"),'station hides face registration when administration withdraws access');
  await ev(`people=async()=>[{id:'Alice',name:'A'},{id:'Bob',name:'B'}];
   window.capturedPeople=[];
   recognizePunch=async (_ticket,_people,session)=>{
    for(const id of ['Alice','Bob'])if(!await session.stillRecent(id))return id;
    await pause(Math.max(0,session.until-performance.now()));return null;
   };
   savePunch=async (ticket,_people,id,dir)=>{
    assertCurrent(ticket);capturedPeople.push({id,dir,cameraOpen:!!stream});
    await record(installation.station.id,id,dir);
   };
   punch('in',4200)`);
  check(await ev("capturedPeople.length===2&&capturedPeople[0].id==='Alice'&&capturedPeople[0].dir==='in'&&capturedPeople[1].id==='Bob'&&capturedPeople[1].dir==='auto'&&capturedPeople.every(p=>p.cameraOpen)&&!stream"),'one camera window captures two colleagues, skips repeats and closes at the end');
  check(await ev("(async()=>{try{await record(installation.station.id,'Alice','out');return false}catch{return true}})()"),'local cache blocks the opposite direction inside the cooldown');
  const exact=await ev("(async()=>{const at=new Date((await lastRecordedAt('Alice'))+300000).toISOString();return !!await record(installation.station.id,'Alice','out',{at,id:crypto.randomUUID()})})()");
  check(exact,'local cache accepts a fresh event five minutes after the last punch');
  upgradeShell=true;
  await open();
  await wait("typeof stationBuild!=='undefined'&&stationBuild===158&&ready&&shellVerified");
  check(await ev("navigator.serviceWorker.controller.scriptURL.endsWith('v=158')"),'opening the station applies the new verified app shell without relinking');
  check(links===1,'updating the station preserves its installation');
  return;
 }
 if(windowWake){
  // Use only an isolated local station and a fresh browser profile.
  const callBrowser=pipeCommands(chrome);
  async function browser(method,params,sessionId){
   const response=await callBrowser(method,params,sessionId);
   if(response.error)throw Error(method+': '+response.error.message);
   return response.result;
  }
  const helper=path.resolve('tools/station-window'),dir=path.join(profile,'window-helper');
  fs.mkdirSync(dir);
  const manifest=JSON.parse(fs.readFileSync(path.join(helper,'manifest.json')));
  manifest.externally_connectable.matches=['http://127.0.0.1/*'];
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));
  fs.writeFileSync(path.join(dir,'window.js'),fs.readFileSync(path.join(helper,'window.js'),'utf8').replace('https://newcrm.nafasyar.com',base));
  const extension=await browser('Extensions.loadUnpacked',{path:dir});
  check(extension.id==='kloniieifgpiopchnggjglmcdkbggkde','packaged helper identity');
  const manifestId=base+'/attendance-station/index.html';
  await browser('PWA.install',{manifestId,installUrlOrBundleUrl:base+'/attendance-station/'});
  await browser('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'});
  const app=await browser('PWA.launch',{manifestId});
  await pause(1200);
  const list=await(await fetch('http://127.0.0.1:'+port+'/json')).json();
  const target=list.find(row=>row.id===app.targetId)||list.find(row=>row.type==='page'&&row.url.startsWith(base)&&row.id!==tabs.find(t=>t.type==='page').id);
  if(!target)throw Error(JSON.stringify({app,list:list.map(row=>({id:row.id,type:row.type,url:row.url}))}));
  const previous=ws;ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolve=>ws.onopen=resolve);ws.onmessage=previous.onmessage;previous.close();
  await wait("typeof ready!=='undefined'&&ready");
  check(await ev("windowCommand('available')"),'installed station reaches the window helper');
  check(await ev(`(async()=>{
   const {isWakePhrase}=await import('./speech/wake.js');
   const result=(text,conf)=>({text,result:text.split(' ').map(word=>({word,conf}))});
   return ['منو ببین','من رو ببین','من را ببین'].every(s=>isWakePhrase(result(s,0.97))) &&
    ['بیا ببین','منو بگیر','لطفاً منو ببین','منو ببین بعد برو'].every(s=>!isWakePhrase(result(s,1))) &&
    !isWakePhrase(result('منو ببین',0.60))&&!isWakePhrase({text:'منو ببین'});
  })()`),'only a whole, confident wake phrase can trigger capture');
  const {windowId}=await browser('Browser.getWindowForTarget',{targetId:target.id});
  const minimize=()=>browser('Browser.setWindowBounds',{windowId,bounds:{windowState:'minimized'}});
  const state=async()=>(await browser('Browser.getWindowBounds',{windowId})).bounds.windowState;
  // Keep the real microphone pipeline and offline decoder. Inject confident
  // final results at the worker boundary, without writing attendance events.
  await ev(`window.audioChunks=0;window.recognizers=0;
   const getMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=async constraints=>{
    const stream=await getMedia(constraints);
    if(constraints.audio)window.wakeTrack=stream.getAudioTracks()[0];
    return stream;
   };
   const post=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(message,...args){
    if(message.action==='create'&&message.recognizerId){
     window.speechWorker=this;window.recognizerId=message.recognizerId;recognizers++;
    }
    if(message.action==='audioChunk'&&message.recognizerId===window.recognizerId)audioChunks++;
    return post.call(this,message,...args);
   };
   window.sendPhrase=()=>speechWorker.dispatchEvent(new MessageEvent('message',{data:{
    event:'result',recognizerId,result:{text:'منو ببین',result:[{word:'منو',conf:1},{word:'ببین',conf:1}]}
   }}));
   window.captures=[];
   punch=direction=>perform(async ticket=>{
    const before=audioChunks;
    await camera(ticket);
    await pause(900);
    captures.push({direction,visible:!document.hidden,width:video.videoWidth,audioContinued:audioChunks>before});
   });
   el('listen').click()`);
  await wait("!!stopWake&&!busy&&audioChunks>0");
  check(await ev("el('message').textContent.includes('Sleep خودکار تا توقف شنیدن')"),'station requests system wakefulness from the helper');
  const {targetInfos}=await browser('Target.getTargets',{});
  const helperWorker=targetInfos.find(info=>info.type==='service_worker'&&info.url===`chrome-extension://${extension.id}/window.js`);
  check(!!helperWorker,'helper service worker is active');
  const {sessionId}=await browser('Target.attachToTarget',{targetId:helperWorker.targetId,flatten:true});
  async function listeningTabs(){
   const {result}=await browser('Runtime.evaluate',{
    expression:"chrome.storage.session.get('station-listening').then(data=>Object.keys(data['station-listening']||{}).length)",
    awaitPromise:true,returnByValue:true
   },sessionId);
   return result.value;
  }
  check(await listeningTabs()===1,'power request belongs to exactly one listening station');
  await minimize();await wait('document.hidden');
  const firstFrame=await ev('audioChunks');
  await wait('audioChunks>'+firstFrame);
  check(await ev('!!stopWake'),'minimizing preserves microphone input to the wake recognizer');
  await pause(9000);
  check(await ev('!!stopWake&&recognizers===1&&audioChunks>'+firstFrame),'idle listening stays active in a minimized window');
  await ev('sendPhrase()');
  await wait('document.hidden&&captures.length===1');
  check(await state()==='minimized','wake restores, captures and minimizes the same installed window');
  check(await ev("captures[0].visible&&captures[0].width>0&&!stream&&captures[0].direction==='auto'"),'one visible capture with automatic direction');
  check(await ev('captures[0].audioContinued'),'the decoder keeps receiving audio during capture');
  await pause(2500);await ev('sendPhrase()');
  await wait('document.hidden&&captures.length===2');
  check(await state()==='minimized'&&await ev('recognizers===1'),'the next command restores and captures again without resetting the listener');
  await ev('const realNow=Date.now.bind(Date);Date.now=()=>realNow()+12000');
  await wait("document.hidden&&recognizers===2&&!!stopWake");
  await ev('sendPhrase()');
  await wait('document.hidden&&captures.length===3');
  check(await state()==='minimized','listening recovers automatically after a simulated sleep gap while minimized');
  await ev('wakeTrack.stop()');
  await wait('document.hidden&&recognizers===3&&!!stopWake');
  check(await ev("wakeTrack.readyState==='live'"),'listening reconnects when the microphone track ends');
  await browser('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});
  await wait('!document.hidden');await ev('sendPhrase()');
  await wait('captures.length===4');
  check(await state()!=='minimized','already visible station stays open');
  await wait('!busy');await ev("el('listen').click()");
  await wait("!busy&&el('message').textContent.includes('متوقف شد')");
  await minimize();await ev('sendPhrase()');
  check(await ev('captures.length===4&&!wakeSession')&&await state()==='minimized','stop listening disables background capture');
  check(await listeningTabs()===0,'stopping the last listening station releases the power request');
  return;
 }
 if(offlineAssets){
  await wait("el('setup-files').textContent.includes('hamnafas-512.png')&&!el('listen').disabled");
  await ev("el('listen').click()");
  check(await ev("el('message').textContent.includes('آماده‌سازی آفلاین')&&el('listen').disabled"),'voice waits for the pending station installation');
  resumeCore();
  await wait("el('message').textContent.includes('hamnafas-512.png · HTTP 404')&&!el('listen').disabled");
  check(await ev("!document.getElementById('install').hidden&&!document.getElementById('offline-retry').hidden"),'connected station shows an install action and a separate offline retry after a missing file');
  check(await ev("!document.getElementById('tech').open&&document.getElementById('show-tech').classList.contains('attention')"),'technical details are collapsed with an offline warning on the settings icon');
  await ev("document.getElementById('show-tech').click()");
  check(await ev("document.getElementById('tech').open&&document.getElementById('offline-retry').getBoundingClientRect().height>0"),'settings dialog exposes the offline repair action');
  await ev("installPrompt=null;document.getElementById('install').click()");
  check(await ev("!document.getElementById('install-help').hidden"),'install action explains the browser menu when no prompt is offered');
  await ev("document.querySelector('#tech form button').click();el('listen').click()");
  await wait("el('message').textContent.includes('hamnafas-512.png · HTTP 404')&&!el('listen').disabled");
  check(speechRequests===0,'voice activation reports the actual missing core file before requesting speech');
  missingCore=false;
  await ev("el('listen').click()");
  await wait("el('message').textContent.includes('fa-0.42.1.bin · HTTP 404')&&!el('listen').disabled");
  await ev("el('show-tech').click()");
  await wait("document.getElementById('offline')?.textContent.includes('برای کار آفلاین آماده است')&&!!navigator.serviceWorker.controller");
  check(links===1&&speechRequests>0,'voice retries the offline shell and advances to speech without relinking');
  check(await ev("location.pathname==='/attendance-station/'&&el('setup-check').textContent.includes('تأیید شد')"),'canonical redirected kiosk verifies its own worker and cached files');
  await wait("!checkingVersion&&!busy&&!syncing&&!preparingWake&&view==='station'");
  await ev("el('check-update').click()");
  await wait("!checkingVersion");
  check(await ev("el('version').textContent.includes('۱۵۷')&&el('station-latest').textContent.includes('به‌روز است')"),'manual version check confirms the installed kiosk release');
  await ev("caches.open('attendance-station-shell-r157').then(cache=>cache.delete('/attendance-station/style.css'));");
  await ev("offlineReady()");
  check(await ev("el('setup-check').textContent.includes('style.css')&&!el('offline-retry').hidden"),'missing cached file identified after worker activation');
  await ev("offlineReady(true)");
  check(await ev("el('setup-check').textContent.includes('تأیید شد')"),'retry restores a missing cached file');
  await ev("document.querySelector('#tech form button').click()");
  await wait("!el('tech').open && document.activeElement===el('show-tech')");
  check(true,'closing technical details restores keyboard focus');
  const {result:manifest}=await cmd('Page.getAppManifest',{});
  check(!manifest.errors.some(error=>error.critical)&&JSON.parse(manifest.data).start_url==='/attendance-station/index.html','Chrome reads the dedicated station app manifest');
  await ev(`window.promptCount=0;const offer=new Event('beforeinstallprompt',{cancelable:true});offer.prompt=async()=>{promptCount++};offer.userChoice=Promise.resolve({outcome:'accepted'});window.dispatchEvent(offer);document.getElementById('install').click()`);
  await wait("document.getElementById('install-status')?.textContent.includes('درخواست نصب')");
  await ev("window.dispatchEvent(new Event('appinstalled'))");
  check(await ev("promptCount===1&&document.getElementById('install').hidden&&document.getElementById('install-status').textContent.includes('نصب شده است')"),'install button uses the offered browser prompt and shows installation confirmation');
  const speechError=await ev("prepareSpeech().then(()=>'',error=>error.message)");
  check(speechError.includes('fa-0.42.1.bin · HTTP 404')&&await ev("!document.getElementById('in').disabled"),'an unavailable speech model is reported separately and leaves entry and exit enabled');
  missingSpeech=false;
  await ev("prepareSpeech()");
  await cmd('Network.enable',{});
  await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await cmd('Page.reload',{});
  await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
  check(await ev("!navigator.onLine&&installation.station.id==='station:"+firstKey+"'"),'station reopens offline with the same connection');
  check(await ev("prepareSpeech().then(async()=>{const model=await fetch('/attendance-station/speech/fa-0.42.tar.gz');await model.body?.cancel();return model.ok&&model.headers.get('content-type')==='application/gzip'})"),'previously downloaded speech is available offline');
  await ev("el('listen').click()");
  await wait("el('message').textContent.includes('بگویید')&&!el('listen').disabled");
  await ev("el('listen').click()");
  await wait("!stopWake&&!el('listen').disabled");
  check(true,'voice listener starts offline with the cached Persian model and can be stopped');
  await cmd('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  const manifestId=base+'/attendance-station/index.html';
  let sequence=0;
  function browserCommand(method,params){return new Promise((resolve,reject)=>{
   let buffer='',id=++sequence;
   const pipe=chrome.stdio[4],timer=setTimeout(()=>{pipe.off('data',receive);reject(Error('Browser timed out: '+method))},30000);
   function receive(chunk){
    buffer+=chunk;let end;
    while((end=buffer.indexOf('\0'))!==-1){
     const reply=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
     if(reply.id===id){clearTimeout(timer);pipe.off('data',receive);reply.error?reject(Error(method+' '+reply.error.message)):resolve(reply.result);return;}
    }
   }
   pipe.on('data',receive);chrome.stdio[3].write(JSON.stringify({id,method,params})+'\0');
  });}
  try{
   await browserCommand('PWA.install',{manifestId,installUrlOrBundleUrl:base+'/attendance-station/'});
   const launch=await browserCommand('PWA.launch',{manifestId});
   check(!!launch.targetId,'Chrome installs and launches the station as a web app in the temporary profile');
   const pages=await(await fetch('http://127.0.0.1:'+port+'/json')).json();
   const appPage=pages.find(t=>t.type==='page'&&!tabs.some(old=>old.id===t.id)&&t.url.startsWith(base+'/attendance-station/'));
   check(!!appPage,'installed station has a dedicated page');
   const receive=ws.onmessage;ws.close();ws=new WebSocket(appPage.webSocketDebuggerUrl);
   await new Promise(resolve=>ws.onopen=resolve);ws.onmessage=receive;
   await cmd('Network.enable',{});
   await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
   await cmd('Page.reload',{});
   await wait("!navigator.onLine&&document.getElementById('in')?.disabled===false&&document.getElementById('setup-check')?.textContent.includes('تأیید شد')").catch(async error=>{
    throw Error(error.message+' '+JSON.stringify(await ev("({online:navigator.onLine,mode:matchMedia('(display-mode: standalone)').matches,offline:el('offline').textContent,worker:el('setup-worker').textContent,check:el('setup-check').textContent,controller:navigator.serviceWorker.controller?.scriptURL})")));
   });
   check(true,'installed app reopens offline, verifies the stored files and enables punches');
  }finally{await browserCommand('PWA.uninstall',{manifestId})}
  return;
 }
 if(setupOnly){
  await wait("!document.getElementById('retry').hidden");
  check(!links&&await ev("!location.hash&&!document.getElementById('return-admin').hidden"),'failed setup offers retry and return without leaking its ticket');
  await ev("document.getElementById('retry').click()");
  await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
  check(links===1&&linksAttempted===2,'retry connects the existing station');
  await ev(`record('${firstStationId}','employee-test','in')`);
  await open(firstKey);
  await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
  check(links===2&&await ev('queueCount()')===1,'reconnecting the same station keeps unsent events');
  await open(secondKey);
  await wait("document.querySelector('#message')?.textContent.includes('نمایهٔ دیگری')");
  check(linksAttempted===3,'another active station cannot claim this browser');
  oldRevoked=true;
  await open('');
  await wait("document.querySelector('#message')?.textContent.includes('اتصال این مرورگر معتبر نیست')");
  check(await ev("document.getElementById('in').disabled"),'an online station with invalid credentials cannot take new punches');
  await open(secondKey);
  await wait("document.querySelector('#message')?.textContent.includes('ترددهای ارسال‌نشدهٔ ایستگاه قبلی')");
  check(linksAttempted===3&&await ev('queueCount()')===1,'revoked station with unsent events blocks replacement');
  await ev("pending().then(rows=>acknowledge(rows[0].id))");
  await open(secondKey);
  await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
  sharedFaces.set('Alice',{id:'Alice',name:'Sample A',revision:1,vectors:Array.from({length:3},()=>Array(128).fill(.1))});
  await ev('refreshFaces()');await wait("people().then(rows=>rows.some(p=>p.id==='Alice'&&p.revision===1))");
  await ev("el('enroll-tab').click()");await wait("!el('enroll').hidden");
  await ev("el('face-search').value='sample a';el('face-search').dispatchEvent(new Event('input'))");
  check(await ev("el('name').options.length===2&&el('name').options[1].text.includes('ثبت‌شده در شرکت')"),'staff search shows shared enrollment at second station');
  await ev("el('name').value='Alice';el('name').dispatchEvent(new Event('change'))");
  check(await ev("el('capture').textContent.includes('دوباره')"),'existing employee can start replacement capture');
  await ev("el('station-tab').click()");
  await ev("stationVoice.prepare();stationVoice.refresh(installation)");
  await ev("window.rotate=async(direction,person)=>{await stationVoice.announce(installation.station.id,direction,person);return read('station','sound:'+installation.station.id+':'+direction+':last:'+person)}");
  check(await ev("rotate('in','one')")==='default'&&await ev("rotate('in','one')")==='sample1'&&await ev("rotate('in','two')")==='default','each member advances independently');
  check(await ev("rotate('out','one')")==='sample1'&&await ev("rotate('in','one')")==='sample2'&&await ev("rotate('in','one')")==='default','separate exit sequence and entry wraparound');
  failSync=false;
  await ev("camera=async()=>{};recognizePunch=async()=> 'Alice';punch('auto')");
  check(await ev("el('message').textContent.includes('خروج')")&&[...sent.values()].some(e=>e.memberId==='Alice'&&e.direction==='auto'),'recognized voice punch confirms server direction without another selection');
  check(links===3&&await ev(`installation.station.id==='station:${secondKey}'`)&&await ev('queueCount()')===0,'revoked station with an empty queue can be replaced');
  await wait("document.getElementById('offline')?.textContent.includes('برای کار آفلاین آماده است')");
  await cmd('Network.enable',{});
  await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await cmd('Page.reload',{});
  await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
  check(await ev(`!navigator.onLine&&installation.station.id==='station:${secondKey}'`),'the replacement station opens from its updated shell offline');
  await ev("stationVoice.prepare();stationVoice.announce(installation.station.id,'in','one')");
  check(await ev("read('station','sound:'+installation.station.id+':in:last:one')")==='sample1','offline reload preserves next clip for the returning employee');
  await ev("camera=async()=>{};people=async()=>[{id:'Bob',name:'Sample B'}];recognizePunch=async()=> 'Bob';window.sounds=[];stationVoice.announce=async(_,kind)=>sounds.push(kind);punch('auto')");
  check(await ev("sounds.join() === 'pending' && el('message').textContent.includes('در صف ارسال')"),'offline punch announces queued receipt');
  await cmd('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await ev("syncQueue()");
  await ev("people=async()=>[{id:'Slow',name:'Slow'}];recognizePunch=async()=> 'Slow';punch('auto')");
  check(await ev("sounds.join() === 'pending,pending'"),'slow server announces queued receipt after the deadline');
  await wait("queueCount().then(n=>n===0)");
  check(await ev("sounds.length===2"),'delayed sync does not announce again');
  return;
 }
 await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
 check(await ev("installation.station.faceModel==='standard'"),'fixture contains the old saved model preference');
 await cmd('Page.reload',{});
 await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
 check(await ev("installation.station.faceModel==='standard'&&document.getElementById('version').textContent.includes('MiniFASNetV2')"),'an older connection opens with MiniFASNetV2 without relinking');
 const setup="window.id=n=>document.getElementById(n);window.c=document.createElement('canvas');c.width=640;c.height=480;window.ctx=c.getContext('2d');navigator.mediaDevices.getUserMedia=async()=>{const s=c.captureStream(10);const track=s.getVideoTracks()[0];const pulse=setInterval(()=>{if(track.readyState==='ended')clearInterval(pulse);else ctx.fillRect(0,0,1,1)},90);return s};";
 await ev(setup);
 await ev(`window.played=[]; const originalStart=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer)played.push({seconds:this.buffer.duration,audible:this.buffer.getChannelData(0).some(x=>Math.abs(x)>.02)});return originalStart.apply(this,args)};`);
 const [one,two]=process.argv.slice(3).map(f=>fs.readFileSync(f).toString('base64'));
 const loadImg=async(data,type,crop,lowContrast=false)=>{
   await ev(`(async()=>{
     const im=new Image();im.src='data:image/${type};base64,${data}';await im.decode();
     const original=document.createElement('canvas');original.width=640;original.height=480;
     const source=original.getContext('2d');source.fillStyle='#333';source.fillRect(0,0,640,480);
     source.drawImage(im,${crop},70,0,500,480);
     // Publish one frame after transforming it, so a clean frame cannot confirm the punch.
     ctx.fillStyle='#aaa';ctx.fillRect(0,0,640,480);
     if(${lowContrast}){
       ctx.filter='contrast(0.08)';ctx.drawImage(original,90,65,495,371);ctx.filter='none';
     }else ctx.drawImage(original,0,0);
   })()`);
 };
 const enroll=async name=>{
   await ev("id('enroll-tab').click()");await wait("!id('enroll').hidden");
   await ev("id('name').value="+JSON.stringify(name)+";id('name').dispatchEvent(new Event('change'));id('consent').click();id('capture').click()");
   await wait("!id('capture').disabled&&id('live').videoWidth>0");
   for(let i=1;i<=3;i++){await ev("id('capture').click()");await wait("id('previews').children.length==="+i+"&&!id('capture').disabled")}
   await ev("id('capture').click()");await wait("!id('station').hidden");
 };
 const punch=async dir=>{await ev("id('"+dir+"').click()");await wait("!id('in').disabled")};

 check(await ev("!location.hash")&&links===1,'single-use ticket removed from address');
 check(await ev(`(() => {
  const sample=(liveScore,level)=>({liveScore,pixels:new Uint8Array(64).fill(level)});
  return supportsLiveFace([sample(.96,10),sample(.57,12),sample(.82,20),sample(.94,30)])
   && !supportsLiveFace([sample(.96,10),sample(.98,10),sample(.97,10)])
   && !supportsLiveFace([sample(.63,10),sample(.71,20),sample(.65,30)]);
 })()`),'liveness tolerates variable confidence and rejects frozen or weak evidence');
 check(await ev("loadStationPad('minifasnet-v2').then(s=>s.inputNames[0]==='face_bgr')"),'the packaged MiniFASNetV2 model loads in the station');
 await loadImg(one,'png','95,8,275,265');await enroll('Alice');
 await enroll('Alice');check(sharedFaces.get('Alice').revision===2&&await ev("people().then(rows=>rows.length===1&&rows[0].revision===2)"),'recapture replaces three poses without duplicating employee');

 const multiple=await ev(`(async()=>{
   const pair=document.createElement('canvas');pair.width=640;pair.height=480;
   const pairCtx=pair.getContext('2d');pairCtx.fillStyle='#aaa';pairCtx.fillRect(0,0,640,480);
   for(const x of [0,320])pairCtx.drawImage(c,x,85,320,300);
   try{await describe(pair);return ''}catch(error){return error.message}
 })()`);
 check(multiple.includes('چند چهره'),'two faces cannot confirm a single employee');
 await ev("ctx.fillRect(0,0,640,480);id('in').click()");
 await wait("id('message').textContent.includes('چهره پیدا نشد')");
 await pause(1500);
 check(await ev("!id('live').hidden&&id('in').disabled")&&await ev("queueCount()")===0,'camera stays on after an empty initial frame');
 await loadImg(one,'png','95,8,275,265');
 await wait("id('message').textContent.includes('زنده‌بودن')");
 await wait("!id('in').disabled");
 check(await ev("queueCount()")===0,'recognized static portrait cannot create an attendance record');
 await loadImg(one,'png','95,8,275,265',true);
 // Exercise the attendance path with one inconclusive frame between positive observations.
 await ev("window.originalPad=assessMiniFasNet;window.sample=0;assessMiniFasNet=async()=>({liveScore:[.96,.57,.82,.94,.96][sample%5],spoofScore:.01,pixels:new Uint8Array(64).fill(++sample*10)})");
 await punch('in');
 check(await ev("queueCount()")===1,'recognized enrolled employee in a shifted low-contrast frame, local pending event · '+await ev("id('message').textContent"));
 await wait("played.length===1");check(await ev("played[0].audible"),'selected recorded audio played after durable punch');
 await ev("stationVoice.refresh(installation)");check(audioRequests.some(r=>r.request===r.etag),'unchanged pushed recording reused through 304');
 await ev("stationVoice.announce('station:11111111-1111-4111-8111-111111111111','out')");check(await ev("played.length===1"),'no fallback sound when direction has no recording');
 audioVersion=2;await ev("stationVoice.refresh(installation)");check(await ev("read('station','sound:station:11111111-1111-4111-8111-111111111111:in').then(x=>x.etag)")==='"voice-2"','replacement written to local cache');
 await punch('in');check(await ev("queueCount()")===1,'duplicate nearby detection suppressed');
 await ev("assessMiniFasNet=originalPad;ctx.fillRect(0,0,640,480);id('out').click()");
 await wait("id('message').textContent.includes('چهره پیدا نشد')");
 await ev("id('camera-stop').click()");
 check(await ev("id('live').hidden&&!id('in').disabled")&&await ev("queueCount()")===1,'cancelling a scan closes the camera without a punch');
 await loadImg(two,'jpeg','0,0,512,550',true);await punch('out');
 check(await ev("queueCount()")===1&&await ev("id('message').textContent.includes('تطبیق مطمئن ندارد')&&id('live').hidden"),'unregistered person rejected after the scan expires');
 await wait("document.getElementById('offline').textContent.includes('آماده است')&&!!navigator.serviceWorker.controller");
 check(await ev("(async()=>{await prepareSpeech();const r=await fetch('./speech/fa-0.42.tar.gz');return (await r.blob()).size>50000000})()"),'full local bundled wake model available');
 await cmd('Network.enable',{});
 await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await cmd('Page.reload',{});await wait("document.querySelector('#message')?.textContent.includes('آماده ثبت')");
 check(await ev("queueCount()")===1&&links===1,'relaunch preserved connection and queue');
 await ev("window.offlinePlays=0;const originalPlay=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer)offlinePlays++;return originalPlay.apply(this,args)};stationVoice.prepare();stationVoice.announce('station:11111111-1111-4111-8111-111111111111','in')");
 check(await ev('offlinePlays')===1,'cached recorded sound plays offline after cold relaunch');
 check(await ev("loadStationPad('minifasnet-v2').then(s=>s.inputNames[0]==='face_bgr')"),'MiniFASNetV2 initializes from cache after reopening offline');
 check(await ev("caches.open('attendance-station-shell-r157').then(cache=>cache.match('./pad/anti-spoof-mn3.onnx')).then(value=>!value)"),'the new offline shell does not download the retired model');
 check(await ev("!navigator.onLine"),'cold offline reopening of the installed shell and recognition models');
 await cmd('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 audioVersion=0;await ev("stationVoice.refresh(installation)");await ev("stationVoice.refresh(installation)");check(await ev("read('station','sound:station:11111111-1111-4111-8111-111111111111:in')")==null,'deleted recording removed locally on reconnect');
 await ev("stationVoice.announce('station:11111111-1111-4111-8111-111111111111','in')");check(await ev("offlinePlays")===1,'visual-only confirmation after removal');
 deny=true;await ev("document.getElementById('enroll-tab').click()");await wait("document.getElementById('message').classList.contains('error')");check(await ev("document.getElementById('enroll').hidden"),'HR gate blocks enrollment');
 failSync=false;await ev('syncQueue()');check(sent.size===1&&await ev('queueCount()')===0,'queued event acknowledged after reconnect');
 check([...sent.values()][0].memberId==='Alice'&&[...sent.values()][0].direction==='in','correct personnel ID and direction');
 await ev('syncQueue()');check(sent.size===1,'retry does not duplicate');
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{ws?.close();chrome.kill();server.closeAllConnections();server.close()});
