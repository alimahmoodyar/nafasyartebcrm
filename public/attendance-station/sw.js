importScripts('./storage.js?v=156');
const CACHE='attendance-station-shell-r156';
const SPEECH_CACHE='attendance-station-speech-v1';
const scope=new URL(self.registration.scope);
const local=name=>new URL(name,scope).href;
const speechParts=[0,1,2].map(i=>'speech/fa-0.42.'+i+'.bin');
const speechFiles=['speech/vosk.js',...speechParts];
let setupObserver,lastSetupMessage;
async function reportSetup(message){
 lastSetupMessage=message;
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 for(const client of windows)if(client.url.startsWith(scope.href)||client.id===setupObserver)client.postMessage(message);
}
const files=['liveness.js','mini-liveness.js','pad/ort.wasm.min.js','pad/ort-wasm-simd.wasm','pad/minifasnet-v2.onnx','speech/wake.js','index.html','station.js','storage.js','device.js','camera.js','acknowledge.js','face-api.min.js','style.css','/fonts/Vazirmatn.woff2','manifest.webmanifest','/brand/nafasyar-logo.png','/brand/hamnafas-192.png','/brand/hamnafas-512.png'];
for(const name of ['tiny_face_detector','face_landmark_68_tiny','face_recognition']){
 files.push('models/'+name+'_model-weights_manifest.json','models/'+name+'_model-shard1');
}
files.push('models/face_recognition_model-shard2');
async function download(cache,file){
 const url=local(file),versioned=['liveness.js','mini-liveness.js','speech/wake.js','index.html','station.js','storage.js','device.js','camera.js','acknowledge.js','style.css'].includes(file);
 const requestUrl=versioned?url+'?v=156':url;let response;
 try{response=await fetch(requestUrl,{cache:'reload',signal:AbortSignal.timeout(120000)});}
 catch(error){throw Error(file+(error.name==='TimeoutError'?' · مهلت دریافت فایل پایان یافت':' · ارتباط برقرار نشد'));}
 if(!response.ok)throw Error(file+' · HTTP '+response.status);
 const target=new URL(response.url),canonicalPage=file==='index.html'&&target.origin===scope.origin&&target.pathname===scope.pathname;
 if((response.redirected&&response.url!==requestUrl&&!canonicalPage)||(!file.endsWith('.html')&&response.headers.get('content-type')?.includes('text/html')))throw Error(file+' · پاسخ سرور فایل مورد انتظار نبود');
 if(file==='index.html'&&!(await response.clone().text()).includes('id="show-tech"'))throw Error(file+' · صفحهٔ نصب جدید ایستگاه دریافت نشد');
 if(file==='station.js'&&!(await response.clone().text()).includes('const stationBuild=156;'))throw Error(file+' · نسخهٔ فایل ایستگاه قدیمی است');
 if(file==='camera.js'&&!(await response.clone().text()).includes('await assessMiniFasNet('))throw Error(file+' · فایل تشخیص چهره به‌روز نیست');
 // Navigations with redirect mode "manual" cannot use a cached redirected Response.
 if(response.redirected)response=new Response(response.body,{headers:response.headers,status:response.status});
 try{await cache.put(url,response)}catch(error){throw Error(file+(error.name==='QuotaExceededError'?' · فضای مرورگر کافی نیست':' · دریافت یا ذخیرهٔ فایل کامل نشد'));}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 try{
  const cache=await caches.open(CACHE);
  for(const [index,file] of files.entries()){
   await reportSetup({type:'station-file',file,index:index+1,total:files.length});
   await download(cache,file);
  }
  await self.skipWaiting();
 }catch(error){
  await reportSetup({type:'station-shell-error',detail:error.message});
  throw error;
 }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const oldShells=(await caches.keys()).filter(key=>key.startsWith('attendance-station-shell-')&&key!==CACHE);
 if(oldShells.length){
  // Retain a previously downloaded speech model when upgrading the shell.
  try{
   const stored=await caches.open(SPEECH_CACHE);
   for(const key of oldShells){
    const previous=await caches.open(key);
    for(const file of speechFiles){
     const url=local(file),asset=await previous.match(url);
     if(asset&&!await stored.match(url))await stored.put(url,asset);
    }
   }
  }catch(error){console.warn('Station speech cache could not be retained',error);}
  for(const key of oldShells)await caches.delete(key);
 }
 await self.clients.claim();
})()));
let speechDownload;
function prepareSpeech(){
 if(!speechDownload)speechDownload=(async()=>{
  const cache=await caches.open(SPEECH_CACHE);
  for(const file of speechFiles)if(!await cache.match(local(file)))await download(cache,file);
 })().finally(()=>{speechDownload=undefined});
 return speechDownload;
}
self.addEventListener('message',event=>{
 if(event.data?.type==='observe-station-install'&&event.source?.type==='window'){
  setupObserver=event.source.id;if(lastSetupMessage)event.source.postMessage(lastSetupMessage);return;
 }
 const reply=event.ports[0];
 if(event.data?.type==='station-check-shell'&&reply){
  event.waitUntil((async()=>{
   const cache=await caches.open(CACHE);
   for(const file of files)if(!await cache.match(local(file))){
    if(event.data.repair===true)await download(cache,file);
    else{reply.postMessage({missing:file});return;}
   }
   reply.postMessage({ready:true});
  })().catch(error=>reply.postMessage({missing:error.message})));return;
 }
 if(event.data?.type!=='prepare-station-speech'||!reply)return;
 event.waitUntil(prepareSpeech().then(()=>reply.postMessage({ready:true}),error=>reply.postMessage({error:error.message})));
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.pathname===new URL('version.json',scope).pathname)return;
 if(event.request.method!=='GET'||url.origin!==scope.origin||!(url.pathname.startsWith(scope.pathname)||files.includes(url.pathname)))return;
 if(url.href===local('speech/fa-0.42.tar.gz')){
  event.respondWith((async()=>{
   const cache=await caches.open(SPEECH_CACHE);
   const parts=await Promise.all(speechParts.map(file=>cache.match(local(file))));
   if(parts.some(part=>!part?.body))return new Response('Offline model unavailable',{status:503});
   const stream=new ReadableStream({async start(controller){try{for(const part of parts){const reader=part.body.getReader();try{for(;;){const r=await reader.read();if(r.done)break;controller.enqueue(r.value)}}finally{reader.releaseLock()}}controller.close()}catch(error){controller.error(error)}}});
   return new Response(stream,{headers:{'Content-Type':'application/gzip'}});
  })());return;
 }
 if(speechFiles.some(file=>url.href===local(file))){
  event.respondWith((async()=>(await (await caches.open(SPEECH_CACHE)).match(url.href))||fetch(event.request))());return;
 }
 const target=url.pathname===scope.pathname?local('index.html'):url.origin+url.pathname;
 event.respondWith((async()=>{const response=await (await caches.open(CACHE)).match(target);return response||fetch(event.request)})());
});

self.addEventListener('sync',event=>{
 if(event.tag!=='attendance-send')return;
 event.waitUntil((async()=>{
  const installation=await read('station','connection');
  if(installation)await flushQueue(event=>sendStationEvent(installation.token,event));
 })());
});
