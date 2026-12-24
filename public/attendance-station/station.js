'use strict';
const stationBuild=157;
const workerUrl=new URL('./sw.js?v='+stationBuild,location.href).href;
let checkingVersion=false;
async function checkStationUpdate(manual=false){
 if(checkingVersion)return;
 const note=el('station-latest'),button=el('check-update');
 const linking=installTicket&&(!manual||!installation);
 if(linking||!navigator.onLine||!navigator.serviceWorker){
  note.textContent=linking?'پس از پایان راه‌اندازی دوباره بررسی کنید.':'آخرین نسخه مشخص نیست. ارتباط ایستگاه را بررسی کنید.';
  return;
 }
 if(manual&&(busy||wakeSession||view!=='station'||syncing||preparingWake)){
  note.textContent='بعد از پایان عملیات ایستگاه دوباره بررسی کنید.';return;
 }
 checkingVersion=true;button.disabled=true;note.textContent='در حال بررسی آخرین نسخه…';
 try{
  const response=await fetch('./version.json',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!response.ok)throw Error();
  const {build}=await response.json();
  if(!Number.isSafeInteger(build)||build<1)throw Error();
  const latest='آخرین نسخه '+build.toLocaleString('fa-IR');
  note.textContent=latest+(build===stationBuild?' · به‌روز است':build<stationBuild?' · نسخهٔ نصب‌شده جدیدتر است':' · در حال دریافت…');
  if(build<=stationBuild)return;
  const expected=new URL('./sw.js?v='+build,location.href).href;
  await navigator.serviceWorker.register(expected,{updateViaCache:'none'});
  await new Promise(resolve=>{
   const check=()=>{
    if(navigator.serviceWorker.controller?.scriptURL===expected)finish(true);
   };
   const timer=setTimeout(()=>finish(false),120000);
   function finish(ready){
    clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',check);resolve(ready);
   }
   navigator.serviceWorker.addEventListener('controllerchange',check);check();
  }).then(active=>{
   if(active&&!busy&&!wakeSession&&view==='station'&&(!manual||(!syncing&&!preparingWake)))location.replace('./index.html?v='+build);
   else note.textContent=latest+(active?' · پس از پایان کار ایستگاه را دوباره باز کنید.':' · دریافت کامل نشد. دوباره بررسی کنید.');
  });
 }catch{note.textContent='بررسی یا دریافت آخرین نسخه ممکن نشد. دوباره تلاش کنید.'}
 finally{checkingVersion=false;button.disabled=false}
}
const el=id=>document.getElementById(id),fail=message=>{throw new Error(message)};
el('show-tech').onclick=()=>el('tech').showModal();
el('tech').addEventListener('close',()=>el('show-tech').focus());
el('version').textContent='نسخهٔ نصب‌شدهٔ ایستگاه '+stationBuild.toLocaleString('fa-IR')+' · MiniFASNetV2';
el('check-update').onclick=()=>void checkStationUpdate(true);
const dateLabel=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',weekday:'long',day:'numeric',month:'long',year:'numeric'});
const poses=['روبه‌رو','کمی به راست','کمی به چپ'],video=el('live');
const time=new Intl.DateTimeFormat('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const stationCameraWindow=120000;
let installation,ready=false,view='station',stream=null,job=0,busy=false,samples=[],roster=[],syncing=false,stopWake,installPrompt;
const say=(message,error=false)=>{el('message').textContent=message;el('message').classList.toggle('error',error)};
function draw(){
 const enrolling=view==='enroll',mode=installation?.station.mode;
 el('station').hidden=enrolling;el('enroll').hidden=!enrolling;el('title').textContent=enrolling?'ثبت چهره پرسنل':'ایستگاه تردد';
 for(const key of ['enroll','station']){el(key+'-tab').classList.toggle('on',key===view);el(key+'-tab').setAttribute('aria-pressed',String(key===view));el(key+'-tab').disabled=!ready}
 el('enroll-tab').hidden=installation?.station.faceEnrollment!==true;
 el('in').hidden=mode==='out';el('out').hidden=mode==='in';
 for(const key of ['in','out','listen'])el(key).disabled=!ready||busy;
 el('capture').disabled=!ready||busy||!el('consent').checked||!el('name').value;
 const selectedFace=roster.find(p=>p.id===el('name').value);
 el('share-face').hidden=!selectedFace?.hasFace||!!selectedFace.faceRevision||samples.length>0||!!stream;
 el('share-face').disabled=busy||!el('consent').checked;
 el('face-search').disabled=el('name').disabled=busy||samples.length>0;el('redo').hidden=!samples.length;el('redo').disabled=busy;
 el('pose').textContent=samples.length===3?'سه نما آماده ثبت است':'نمای '+poses[samples.length];
 el('capture').textContent=samples.length===3?'تأیید و ذخیرهٔ سه نما':stream?'گرفتن نمای '+poses[samples.length]:roster.find(p=>p.id===el('name').value)?.hasFace?'گرفتن دوبارهٔ تصاویر':'روشن کردن وب‌کم';
 el('camera-stop').hidden=!stream&&!busy;
}
async function perform(action){
 if(busy||!ready)return;busy=true;const ticket=++job;draw();
 try{await action(ticket)}catch(e){if(ticket===job)say(({NotAllowedError:'اجازه استفاده از دوربین یا میکروفن را در مرورگر بدهید.',NotFoundError:'دوربین یا میکروفن در دسترس نیست.'})[e.name]||e.message,true)}
 finally{if(ticket===job){busy=false;if(view==='station')stopCamera();draw()}}
}
async function api(path,options={},connection=installation){
 const url='/api/personnel/stations/'+path;
 const response=await fetch(url,{cache:'no-store',...options,headers:await stationDeviceHeaders(connection,url,options)});
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result||result.error){const error=new Error(result?.error||'پاسخ معتبر از هم‌نفس دریافت نشد.');error.status=response.status;throw error;}
 return result;
}
const installParams=new URLSearchParams(location.hash.slice(1)),installTicket=installParams.get('ticket');
if(installTicket)history.replaceState(null,'',location.pathname);
async function link(ticket){
 const current=await read('station','connection');
 if(!ticket){
  if(!current)fail('از پروفایل اداری، ایستگاه را انتخاب و نصب را ادامه دهید.');
  if(current.station.deviceBound){
   if(!current.deviceFingerprint)fail('اتصال ایستگاه را از پروفایل اداری به‌روز کنید.');
   await stationDeviceProof(current);
  }
  if(navigator.onLine){
   try{const result=await api('link',{credentials:'same-origin',mode:'same-origin',headers:{Authorization:'Bearer '+current.token}},current);
    if(result.station){
     const updated={...current,station:result.station};
     await saveConnection(current,updated);return updated;
    }}
   catch(e){if(e.status===401)fail('اتصال این مرورگر معتبر نیست. از فهرست ایستگاه‌های اداری، اتصال مجدد را بزنید.')}
  }
  return current;
 }
 if(current&&current.station.id!=='station:'+ticket.split('.')[0]){
  const response=await fetch('/api/personnel/stations?stationId='+encodeURIComponent(current.station.id),{cache:'no-store'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||result?.station?.state!=='revoked')fail('این مرورگر به «'+current.station.name+'» متصل است. برای ایستگاه دیگر از نمایهٔ دیگری استفاده کنید.');
  if(await queueCount())fail('ترددهای ارسال‌نشدهٔ ایستگاه قبلی باید با واحد اداری بررسی شوند.');
 }
 const device=installParams.get('device')==='1'?await deviceProof(['hamnafas-tpm-link-v1',ticket]):null;
 const result=await api('link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket,...(device?{certificate:device.certificate,proof:device.signature}:{})})});
 if(!result.station?.id||!result.token)fail('اتصال کامل نشد.');
 await saveConnection(current,result);
 return result;
}
async function loadRoster(){
 const people=[],seen=new Set();let after='';
 do{
  const query=new URLSearchParams({stationId:installation.station.id});if(after)query.set('after',after);
  const page=await api('roster?'+query);
  if(!Array.isArray(page.people))fail('فهرست پرسنل فعال دریافت نشد.');
  people.push(...page.people);after=page.next||'';
  if(after&&seen.has(after))fail('دریافت فهرست پرسنل کامل نشد.');seen.add(after);
 }while(after);
 return people;
}
function filterRoster(){
 const select=el('name'),previous=select.value;
 const normalize=s=>s.trim().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c]+/g,'').toLocaleLowerCase();
 const query=normalize(el('face-search').value),matches=roster.filter(p=>normalize(p.name).includes(query));
 select.replaceChildren(new Option(matches.length?'انتخاب فرد':'همکاری پیدا نشد',''),...matches.map(p=>new Option(p.name+' — '+(p.faceRevision?'ثبت‌شده در شرکت':p.hasFace?'ثبت‌شده فقط در این ایستگاه':'بدون الگوی چهره'),p.id)));
 select.value=matches.some(p=>p.id===previous)?previous:'';
 if(previous!==select.value)el('consent').checked=false;
 draw();
}
el('face-search').oninput=filterRoster;
async function enrollment(){
 await perform(async ticket=>{
  if(installation.station.faceEnrollment!==true)fail('ثبت و ویرایش چهره برای این ایستگاه غیرفعال است.');
  const [staff,local]=await Promise.all([loadRoster(),people()]);assertCurrent(ticket);
  const localIds=new Set(local.map(p=>p.id));roster=staff.map(p=>({...p,hasFace:!!p.faceRevision||localIds.has(p.id)}));
  el('name').value='';el('face-search').value='';filterRoster();
  await turnOffWake();discard();stopCamera();el('consent').checked=false;view='enroll';say('فرد را انتخاب کنید و سه نما بگیرید.');
 });
}
async function publishFace(person,vectors,ticket){
 const linked=await api('faces',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+installation.token},body:JSON.stringify({memberId:person.id,vectors,consent:true,revision:person.faceRevision||0})});
  assertCurrent(ticket);if(linked.enrolled!==true)fail('ثبت چهره روی ایستگاه تأیید نشد.');
  await storeSharedFaces(installation.station.id,[{id:person.id,name:person.name,vectors,revision:linked.revision}],[]);assertCurrent(ticket);discard();view='station';say('چهره '+person.name+' ثبت شد. ایستگاه‌های دیگر در همگام‌سازی بعدی آن را دریافت می‌کنند.');return;
}
el('share-face').onclick=()=>perform(async ticket=>{
 const person=roster.find(p=>p.id===el('name').value);
 if(view!=='enroll'||!person||!el('consent').checked||person.faceRevision)return;
 const local=await read('people',person.id);assertCurrent(ticket);
 if(!local||local.revision)fail('فهرست را دوباره باز کنید.');
 await publishFace(person,local.vectors,ticket);
});
el('capture').onclick=()=>perform(async ticket=>{
 if(view!=='enroll'||!el('consent').checked)return;
 const person=roster.find(p=>p.id===el('name').value);if(!person)fail('فرد را انتخاب کنید.');
 if(samples.length===3){
  const active=await loadRoster();assertCurrent(ticket);
  if(!active.some(p=>p.id===person.id))fail('پروندهٔ فعال یا دسترسی اداری تأیید نشد.');
  const known=await people();assertCurrent(ticket);
  if(known.some(p=>p.id!==person.id&&samples.filter(v=>score(v,p)<.50).length>=2))fail('این چهره قبلاً برای فرد دیگری ثبت شده است.');
  await publishFace(person,samples.slice(),ticket);return;
 }
 if(!stream){await camera(ticket);say('نمای '+poses[samples.length]+' را بگیرید.');return}
 const shot=frame(),vector=await describe(shot);assertCurrent(ticket);
 if(samples.some(v=>distance(v,vector)>.56))fail('نما با تصاویر قبلی همخوانی ندارد.');
 const fig=document.createElement('figure'),cap=document.createElement('figcaption');fig.className='thumb';cap.textContent=poses[samples.length];fig.append(shot,cap);el('previews').append(fig);samples.push(vector);
 if(samples.length===3){stopCamera();say('سه نما را بررسی و ثبت کنید.')}else say('نمای '+poses[samples.length]+' را بگیرید.');
});
function syncQueue(){
 if(!installation)return Promise.resolve();
 if(!syncing)syncing=sendPending().finally(()=>{syncing=null});
 return syncing;
}
async function sendPending(){
 try{
  const conflict=navigator.onLine?await flushQueue(event=>sendStationEvent(installation.token,event)):'';
  const count=await queueCount();
  el('queue').classList.toggle('pending',count>0);
  el('queue').textContent=count?count.toLocaleString('fa-IR')+' تردد در انتظار ارسال'+(conflict?' · نیازمند بررسی اداری: '+conflict:''):'همه ترددهای این ایستگاه ارسال شده‌اند.';
 }catch(e){
  el('queue').classList.add('pending');
  el('queue').textContent='تردد در صف باقی ماند. '+e.message;
  if(e.status===401){ready=false;cancel();void turnOffWake();draw();say('اعتبار اتصال تغییر کرده است. صفحه را دوباره باز کنید یا از فهرست اداری اتصال مجدد را بزنید.',true);el('return-admin').hidden=false;}
 }
}
async function savePunch(ticket,registered,id,direction){
  assertCurrent(ticket);
  const event={id:crypto.randomUUID(),at:new Date().toISOString(),memberId:id,direction};
  if(installation.station.deviceBound){
   event.deviceFingerprint=installation.deviceFingerprint;
   event.proof=await stationDeviceProof(installation,['hamnafas-tpm-punch-v1',installation.station.id,event.id,id,event.at,direction]);
  }
  assertCurrent(ticket);
  await record(installation.station.id,id,direction,event);
  const name=registered.find(p=>p.id===id).name;
  if(navigator.serviceWorker?.controller)navigator.serviceWorker.ready.then(registration=>registration.sync?.register('attendance-send')).catch(()=>{});
  const sending=syncQueue();
  const clock=time.format(new Date(event.at));
  say(name+'، تردد ساعت '+clock+' روی ایستگاه ثبت شد.');
  if(navigator.onLine)await Promise.race([sending,pause(3000)]);
  assertCurrent(ticket);
  const saved=await read('events',event.id);assertCurrent(ticket);
  const sound=saved?.state==='sent'?saved.direction:'pending';
  if(sound==='pending')say(name+'، تردد ساعت '+clock+' روی ایستگاه ثبت شد و در صف ارسال است.');
  else say(name+'، '+(sound==='in'?'ورود':'خروج')+' شما ساعت '+clock+' ثبت شد.');
  try{await window.stationVoice?.announce(installation.station.id,sound,id)}catch{}
}
async function punch(direction,windowMs=0){
 await perform(async ticket=>{
  let registered=await people();
  if(!registered.length&&navigator.onLine){await refreshFaces();registered=await people()}assertCurrent(ticket);if(!registered.length)fail('ابتدا اداری چهرهٔ فرد را روی این ایستگاه ثبت کند.');
  say('در حال آماده‌سازی تصویر وب‌کم…');await camera(ticket);
  if(!windowMs){
   const id=await recognizePunch(ticket,registered);stopCamera();
   await savePunch(ticket,registered,id,direction);return;
  }
  const until=performance.now()+windowMs;
  const timer=setTimeout(()=>{if(ticket===job)stopCamera()},windowMs);
  const checked=new Map();
  const stillRecent=async id=>{
   if(!checked.has(id))checked.set(id,await lastRecordedAt(id));
   return Date.now()-checked.get(id)<stationCooldown;
  };
  try{
   while(ticket===job&&performance.now()<until){
    const id=await recognizePunch(ticket,registered,{until,stillRecent});
    if(!id||performance.now()>=until)break;
    await savePunch(ticket,registered,id,direction);
    checked.set(id,await lastRecordedAt(id));
    direction=installation.station.mode==='both'?'auto':installation.station.mode;
    await pause(1700);
   }
  }finally{clearTimeout(timer)}
 });
}
async function windowCommand(action,cycle){
 if(!window.chrome?.runtime?.sendMessage)return false;
 try{return await chrome.runtime.sendMessage(stationWindowHelperId,{action,cycle})===true}catch{return false}
}
let wakeSession,preparingWake=false;
async function onWake(){
 if(!stopWake||!ready||busy||view!=='station')return;
 const requestedBy=stopWake,cycle=crypto.randomUUID();
 let restored=false;
 try{
  if(document.hidden){
   restored=await windowCommand('restore',cycle);
   if(!restored){say('فرمان شنیده شد. برای باز شدن دوربین، ایستگاه را در پنجرهٔ جدا باز کنید و اتصال افزونهٔ پنجرهٔ ایستگاه را بررسی کنید.',true);return;}
   const until=performance.now()+5000;
   while(document.hidden&&performance.now()<until&&stopWake===requestedBy)await pause(100);
  }
  if(document.hidden||stopWake!==requestedBy||!ready||busy||view!=='station')return;
  await punch(installation.station.mode==='both'?'auto':installation.station.mode,stationCameraWindow);
 }finally{
  if(restored)await windowCommand('finish',cycle);
 }
}
async function turnOffWake(){
 const session=wakeSession,stop=stopWake;
 wakeSession=null;stopWake=null;
 el('listen').textContent='فعال کردن «منو ببین»';
 if(session){
  clearTimeout(session.retry);
  session.controller.abort();
  await Promise.all([stop?.(),windowCommand('release-awake')]);
 }
}
async function startWakeListener(session){
 const stop=await session.start(onWake,()=>retryWake(session),session.controller.signal);
 if(wakeSession!==session){await stop();return false}
 stopWake=stop;
 el('listen').textContent='توقف شنیدن';
 return true;
}
function retryWake(session){
 if(wakeSession!==session)return;
 stopWake=null;
 el('listen').textContent='توقف بازیابی شنیدن';
 say('شنیدن موقتاً قطع شد. در حال اتصال دوبارهٔ میکروفن…');
 session.retry=setTimeout(async()=>{
  try{
   if(await startWakeListener(session))say('شنیدن دوباره فعال شد. بگویید «منو ببین».');
  }catch(error){
   if(wakeSession!==session)return;
   if(error.name==='NotAllowedError'){
    await turnOffWake();say('اجازهٔ میکروفن را در مرورگر بررسی کنید و دوباره شنیدن را فعال کنید.',true);
   }else retryWake(session);
  }
 },3000);
}
el('listen').onclick=()=>perform(async ticket=>{
 if(wakeSession){await turnOffWake();say('شنیدن «منو ببین» متوقف شد.');return}
 window.stationVoice?.prepare();say('در حال آماده‌سازی شنیدن…');
 const session={controller:new AbortController()};
 wakeSession=session;
 preparingWake=true;try{
 await prepareSpeech();assertCurrent(ticket);
 const {startWake}=await import('./speech/wake.js?v='+stationBuild);
 session.start=startWake;
 assertCurrent(ticket);
 if(!await startWakeListener(session))return;
 assertCurrent(ticket);
 const keepAwake=await windowCommand('keep-awake'),helper=keepAwake||await windowCommand('available');
 if(ticket===job&&wakeSession===session&&stopWake)say(keepAwake
  ?'شنیدن فعال است. می‌توانید پنجره را مینیمایز کنید. Sleep خودکار تا توقف شنیدن غیرفعال است.'
  :helper?'می‌توانید پنجره را مینیمایز کنید. برای جلوگیری از Sleep خودکار، افزونهٔ ایستگاه را به‌روز کنید.'
  :'بگویید «منو ببین». برای مینیمایز و جلوگیری از Sleep خودکار، افزونهٔ پنجرهٔ ایستگاه را نصب کنید.');
 }catch(error){
  if(wakeSession===session)await turnOffWake();
  throw error;
 }finally{preparingWake=false}
});
for(const dir of ['in','out'])el(dir).onclick=()=>{window.stationVoice?.prepare();void punch(dir,stationCameraWindow)};
el('redo').onclick=()=>{samples.pop();el('previews').lastElementChild?.remove();draw()};
el('station-tab').onclick=()=>{cancel();discard();view='station';draw();say('نوع تردد را انتخاب کنید.')};
el('enroll-tab').onclick=enrollment;el('camera-stop').onclick=()=>{cancel();say('دوربین خاموش شد.')};
el('consent').onchange=()=>{if(!el('consent').checked){cancel();discard()}draw()};el('name').onchange=()=>{el('consent').checked=false;draw()};
let faceRefresh;
async function syncFaces(){
 const station=installation,headers={Authorization:'Bearer '+station.token};
 const existing=await people(),known=new Map(existing.map(p=>[p.id,p]));
 const ids=new Set(),changes=[];let after='';
 do{
  const page=await api('faces?after='+encodeURIComponent(after),{headers});
  if(!Array.isArray(page.people))throw Error('فهرست الگوها دریافت نشد.');
  for(const row of page.people){
   ids.add(row.id);
   const local=known.get(row.id);
   if(local?.revision===row.revision&&local.name===row.name)continue;
   const updated=await api('faces?member='+encodeURIComponent(row.id),{headers});
   if(updated.id!==row.id||!Number.isInteger(updated.revision)||!Array.isArray(updated.vectors)||updated.vectors.length!==3)throw Error('الگوی چهره ناقص است.');
   changes.push(updated);
  }
  if(page.next&&page.next<=after)throw Error('دریافت فهرست کامل نشد.');
  after=page.next||'';
 }while(after);
 const removed=existing.filter(p=>p.revision&&!ids.has(p.id));
 if(changes.length||removed.length)await storeSharedFaces(station.station.id,changes,removed);
}
function refreshFaces(){
 if(!faceRefresh&&installation&&navigator.onLine)faceRefresh=syncFaces().then(()=>{el('face-sync').textContent='الگوهای چهره به‌روزند.'}).catch(e=>{el('face-sync').textContent='دریافت الگوهای چهره کامل نشد. '+e.message}).finally(()=>{faceRefresh=null});
 return faceRefresh;
}
async function refreshStationSettings(){
 const current=installation;
 if(!current||!navigator.onLine)return;
 try{
  const result=await api('link',{headers:{Authorization:'Bearer '+current.token}},current);
  if(installation!==current||!result.station||result.station.faceEnrollment===current.station.faceEnrollment)return;
  const updated={...current,station:result.station};
  await saveConnection(current,updated);
  if(installation!==current)return;
  installation=updated;
  if(view==='enroll'&&!updated.station.faceEnrollment){
   cancel();discard();view='station';say('دسترسی ثبت و ویرایش چهرهٔ این ایستگاه غیرفعال شد.');
  }
  draw();
 }catch{}
}
function refreshStation(){void refreshFaces();void syncQueue();if(installation&&navigator.onLine){void refreshStationSettings();void window.stationVoice?.refresh(installation)}}
el('sync').onclick=refreshStation;window.addEventListener('online',refreshStation);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!preparingWake){cancel();discard();if(view==='enroll'){view='station';draw()}}});
window.addEventListener('pagehide',()=>{cancel();window.stationVoice?.stop();void turnOffWake()});
let installed=window.matchMedia('(display-mode: standalone)').matches;
function installedStatus(){
 installed=true;installPrompt=null;el('install').hidden=true;el('install-help').hidden=true;
 el('setup-app').textContent='نصب شد';
 el('install-status').textContent='برنامهٔ ایستگاه روی این سیستم نصب شده است.';
}
window.addEventListener('appinstalled',installedStatus);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event});
el('install').onclick=async()=>{
 if(!installPrompt){el('install-help').hidden=false;el('setup-app').textContent='نصب را از منوی مرورگر انجام دهید. راهنما پایین صفحه است.';return}
 const prompt=installPrompt;installPrompt=null;el('install').disabled=true;
 try{
  await prompt.prompt();
  const choice=await prompt.userChoice;
  if(choice.outcome==='accepted'){
   if(!installed)el('install-status').textContent='درخواست نصب در مرورگر پذیرفته شد.';
   void navigator.storage?.persist?.().catch(()=>{});
  }else el('install-help').hidden=false;
 }catch{el('install-help').hidden=false}
 finally{el('install').disabled=false}
};
const clock=()=>{const now=new Date();el('clock').textContent=time.format(now);el('date').textContent=dateLabel.format(now)};clock();setInterval(clock,1000);
let shellError='',offlineSetup=null,shellVerified=false,lastProgress=0;
navigator.serviceWorker?.addEventListener('message',event=>{
 if(event.source?.scriptURL!==workerUrl)return;
 if(event.data?.type==='station-file'){
  lastProgress=Date.now();el('setup-files').textContent=event.data.index+' / '+event.data.total+' · '+event.data.file;return;
 }
 if(event.data?.type!=='station-shell-error'||typeof event.data.detail!=='string')return;
 shellError=event.data.detail;
 el('offline').textContent='دریافت فایل‌های آفلاین کامل نشد. '+shellError;
});
function offlineReady(retry=false){
 if(!offlineSetup)offlineSetup=verifyOffline(retry).finally(()=>{offlineSetup=null});
 return offlineSetup;
}
async function verifyOffline(retry){
 el('show-tech').classList.remove('attention');el('show-tech').setAttribute('aria-label','تنظیمات و وضعیت ایستگاه');
 shellVerified=false;shellError='';el('offline-retry').hidden=true;
 el('offline').textContent='در حال دریافت فایل‌های اصلی ایستگاه برای کار آفلاین…';
 let step='setup-worker';el(step).textContent='در حال بررسی sw.js';
 el('setup-files').textContent='در انتظار بررسی';el('setup-check').textContent='در انتظار بررسی';
 try{
  if(!navigator.serviceWorker)throw Error('مرورگر امکان آماده‌سازی آفلاین را در این صفحه ندارد.');
  const registration=(!navigator.onLine&&await navigator.serviceWorker.getRegistration(location.href))||await navigator.serviceWorker.register(workerUrl,{updateViaCache:'none'});
  if(!registration.installing&&!registration.waiting&&navigator.onLine&&(retry||!registration.active))await registration.update();
  const worker=registration.installing||registration.waiting||registration.active;
  if(!worker)throw Error('فایل راه‌اندازی آفلاین در دسترس نیست.');
  el(step).textContent='سرویس ایستگاه پیدا شد';step='setup-files';lastProgress=Date.now();
  await new Promise((resolve,reject)=>{
   function finish(error){clearInterval(timer);worker.removeEventListener('statechange',state);if(error)reject(error);else resolve()}
   function state(){
    if(worker.state==='activated')finish();
    if(worker.state==='redundant')finish(Error('دریافت فایل‌های آفلاین کامل نشد.'));
   }
   const timer=setInterval(()=>{if(Date.now()-lastProgress>120000)finish(Error('دریافت فایل طول کشید. '+el('setup-files').textContent))},1000);
   worker.addEventListener('statechange',state);state();
  });
  el(step).textContent='دریافت کامل شد';step='setup-check';
  await new Promise((resolve,reject)=>{
   const container=navigator.serviceWorker;
   const finish=()=>{clearTimeout(timer);container.removeEventListener('controllerchange',check)};
   function check(){if(container.controller?.scriptURL===workerUrl){finish();resolve()}}
   const timer=setTimeout(()=>{finish();reject(Error('کنترل صفحه به سرویس ایستگاه منتقل نشد. صفحهٔ ایستگاه را دوباره باز کنید.'))},12000);
   container.addEventListener('controllerchange',check);check();
  });
  await new Promise((resolve,reject)=>{
   const channel=new MessageChannel();
   const timer=setTimeout(()=>{channel.port1.close();reject(Error('سرویس ایستگاه پاسخ نداد. هنگام اتصال به اینترنت دوباره تلاش کنید.'))},10000);
   channel.port1.onmessage=({data})=>{
    clearTimeout(timer);channel.port1.close();
    if(data?.ready)resolve();else reject(Error('فایل ذخیره‌شده پیدا نشد. '+(data?.missing||'')));
   };
   navigator.serviceWorker.controller.postMessage({type:'station-check-shell',repair:retry},[channel.port2]);
  });
  el(step).textContent='پاسخ سرویس و فایل‌های ذخیره‌شده تأیید شد';
  el('offline').textContent='ایستگاه برای کار آفلاین آماده است.';
  shellVerified=true;return true;
 }catch(e){
  el(step).textContent='ناموفق · '+(shellError||e.message);
  el('offline').textContent=shellError?'دریافت فایل‌های آفلاین کامل نشد. '+shellError:e.message;
  el('show-tech').classList.add('attention');el('show-tech').setAttribute('aria-label','تنظیمات ایستگاه؛ بررسی خطای آماده‌سازی آفلاین');
  el('offline-retry').hidden=false;
  return false;
 }
}
el('offline-retry').onclick=()=>void offlineReady(true);
async function prepareSpeech(){
 if(!shellVerified||navigator.serviceWorker?.controller?.scriptURL!==workerUrl){
  say('در حال آماده‌سازی آفلاین ایستگاه برای فرمان صوتی…');
  if(!await offlineReady(true))throw Error(el('offline').textContent+' · برای تلاش دوباره، تنظیمات و وضعیت ایستگاه را باز کنید.');
 }
 const worker=navigator.serviceWorker.controller;
 say('در اولین استفاده، فایل‌های فرمان صوتی دریافت می‌شوند…');
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel();
  function finish(error){clearTimeout(timer);channel.port1.close();if(error)reject(Error(error));else resolve()}
  const timer=setTimeout(()=>finish('دریافت فایل‌های فرمان صوتی طول کشید. دوباره تلاش کنید.'),180000);
  channel.port1.onmessage=({data})=>finish(data?.ready?null:'فایل فرمان صوتی آماده نشد. '+(data?.error||''));
  try{worker.postMessage({type:'prepare-station-speech'},[channel.port2])}catch{finish('برقراری ارتباط برای آماده‌سازی فرمان صوتی انجام نشد.')}
 });
}
async function start(){
 el('retry').hidden=true;el('return-admin').hidden=true;draw();
 say(installation?'در حال آماده‌سازی تشخیص چهره…':'در حال بررسی اتصال ایستگاه…');
 try{
  if(!installation){
   installation=await link(installTicket);
   el('setup-link').textContent='متصل به '+installation.station.name;
   el('location').textContent=installation.station.name+' · '+installation.station.location;
   if(installed)installedStatus();else{
    el('install').hidden=false;
    el('install-status').textContent='ایستگاه به این مرورگر وصل است. برای باز کردن آن در پنجرهٔ مستقل، نصب برنامه را انتخاب کنید.';
   }
   void offlineReady().finally(()=>void checkStationUpdate());
  }
  await Promise.all([faceapi.nets.tinyFaceDetector,faceapi.nets.faceLandmark68TinyNet,faceapi.nets.faceRecognitionNet].map(net=>net.loadFromUri('./models')));
  ready=true;draw();say('آماده ثبت تردد.');refreshStation();setInterval(refreshStation,30000);
 }catch(e){
  if(!installation)el('setup-link').textContent='ناموفق · '+e.message;
  say(installation?'ایستگاه متصل است. بارگیری فایل‌های تشخیص چهره کامل نشد.':e.status?e.message:e instanceof TypeError?'ارتباط با هم‌نفس برقرار نشد. دوباره تلاش کنید.':e.message,true);
  el('retry').hidden=!installation&&(!installTicket||e.status===401);
  el('return-admin').hidden=false;
 }
}
el('retry').onclick=()=>void start();
window.addEventListener('online',()=>void checkStationUpdate());
el('return-admin').onclick=()=>{if(history.length>1)history.back();else location.assign('/')};
void start();
