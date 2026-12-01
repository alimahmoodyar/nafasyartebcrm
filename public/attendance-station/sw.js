importScripts('./storage.js');
const CACHE='attendance-station-shell-r123';
const SPEECH_CACHE='attendance-station-speech-v1';
const scope=new URL(self.registration.scope);
const local=name=>new URL(name,scope).href;
const speechParts=[0,1,2].map(i=>'speech/fa-0.42.'+i+'.bin');
const speechFiles=['speech/wake.js','speech/vosk.js',...speechParts];
const files=['index.html','station.js','storage.js','camera.js','acknowledge.js','face-api.min.js','style.css','manifest.webmanifest','/brand/nafasyar-logo.png','/brand/hamnafas-192.png','/brand/hamnafas-512.png'];
for(const name of ['tiny_face_detector','face_landmark_68_tiny','face_recognition']){
 files.push('models/'+name+'_model-weights_manifest.json','models/'+name+'_model-shard1');
}
files.push('models/face_recognition_model-shard2');
async function download(cache,file){
 const url=local(file);let response;
 try{response=await fetch(url,{cache:'reload'});}catch{throw Error(file+' · ارتباط برقرار نشد');}
 if(!response.ok)throw Error(file+' · HTTP '+response.status);
 if(response.redirected||(!file.endsWith('.html')&&response.headers.get('content-type')?.includes('text/html')))throw Error(file+' · پاسخ سرور فایل مورد انتظار نبود');
 if(file==='index.html'&&!(await response.clone().text()).includes('id="offline"'))throw Error(file+' · صفحهٔ ایستگاه دریافت نشد');
 try{await cache.put(url,response)}catch{throw Error(file+' · ذخیره در مرورگر کامل نشد');}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 try{
  const cache=await caches.open(CACHE);
  for(const file of files)await download(cache,file);
  await self.skipWaiting();
 }catch(error){
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows)if(client.url.startsWith(scope.href))client.postMessage({type:'station-shell-error',detail:error.message});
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
 const reply=event.ports[0];
 if(event.data?.type!=='prepare-station-speech'||!reply)return;
 event.waitUntil(prepareSpeech().then(()=>reply.postMessage({ready:true}),error=>reply.postMessage({error:error.message})));
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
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
