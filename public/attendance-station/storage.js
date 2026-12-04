// Templates and the station credential never enter the service-worker cache.
let database;
function openDatabase(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('hamnafas-attendance-station',1);
  request.onupgradeneeded=()=>{
   const db=request.result;
   db.createObjectStore('station');
   db.createObjectStore('people',{keyPath:'id'});
   const events=db.createObjectStore('events',{keyPath:'id'});
   events.createIndex('at','at');events.createIndex('pending',['state','at','id']);
   events.createIndex('member',['memberId','at']);
  };
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
async function transaction(names,mode,operation){
 database||=openDatabase();const db=await database;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(names,mode);let result,problem;
  const set=value=>{result=value},abort=message=>{problem=new Error(message);tx.abort()};
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(problem||tx.error||new Error('ذخیره روی ایستگاه کامل نشد.'));
  operation(tx,set,abort);
 });
}
function read(store,key){
 return transaction([store],'readonly',(tx,set)=>{const r=tx.objectStore(store).get(key);r.onsuccess=()=>set(r.result)});
}
function saveConnection(current,next){
 return transaction(['station','people','events'],'readwrite',(tx,set,abort)=>{
  const settings=tx.objectStore('station'),connection=settings.get('connection');
  const retirement=settings.get('retiring');
  retirement.onsuccess=()=>{if(retirement.result)abort('حذف این ایستگاه را از پروفایل اداری کامل کنید.')};
  connection.onsuccess=()=>{
   if(connection.result?.token!==current?.token)return abort('اتصال این مرورگر در زبانهٔ دیگری تغییر کرده است. صفحه را دوباره باز کنید.');
   if(!current||current.station.id===next.station.id){settings.put(next,'connection');return}
   const events=tx.objectStore('events');
   const pending=events.index('pending').count(IDBKeyRange.bound(['pending',''],['pending','\uffff']));
   pending.onsuccess=()=>{
    if(pending.result)return abort('ترددهای ارسال‌نشدهٔ ایستگاه قبلی باید با واحد اداری بررسی شوند.');
    tx.objectStore('people').clear();events.clear();settings.clear();settings.put(next,'connection');
   };
  };
 });
}
function people(){
 return transaction(['people'],'readonly',(tx,set)=>{const r=tx.objectStore('people').getAll();r.onsuccess=()=>set(r.result)});
}
function storeSharedFaces(stationId,updates,removed){
 return transaction(['station','people'],'readwrite',(tx,set,abort)=>withStation(tx,stationId,abort,()=>{
  const store=tx.objectStore('people');
  for(const row of updates){
   const current=store.get(row.id);
   current.onsuccess=()=>{if((current.result?.revision||0)<=row.revision)store.put(row)};
  }
  for(const row of removed){
   const current=store.get(row.id);
   current.onsuccess=()=>{if(current.result?.revision===row.revision)store.delete(row.id)};
  }
 }));
}
function withStation(tx,id,abort,action){
 const connection=tx.objectStore('station').get('connection');
 connection.onsuccess=()=>{
  if(connection.result?.station?.id!==id)return abort('ایستگاه این مرورگر تغییر کرده است. صفحه را دوباره باز کنید.');
  action(connection.result);
 };
}
const stationCooldown=5*60*1000;
function lastRecordedAt(memberId){
 return transaction(['events'],'readonly',(tx,set)=>{
  const range=IDBKeyRange.bound([memberId,''],[memberId,'\uffff']);
  const request=tx.objectStore('events').index('member').openCursor(range,'prev');
  request.onsuccess=()=>set(request.result?Date.parse(request.result.value.at):-Infinity);
 });
}
function record(stationId,memberId,direction,prepared){
 return transaction(['station','events'],'readwrite',(tx,set,abort)=>{
  const events=tx.objectStore('events'),at=prepared?.at||new Date().toISOString(),range=IDBKeyRange.bound([memberId,''],[memberId,'\uffff']);
  const previous=events.index('member').openCursor(range,'prev');
  previous.onsuccess=()=>{
   const last=previous.result?.value;
   if(last&&Date.parse(at)-Date.parse(last.at)<stationCooldown)return abort('تردد این فرد در پنج دقیقهٔ اخیر روی این ایستگاه ثبت شده است.');
   const automatic=direction==='auto';
   const event={id:prepared?.id||crypto.randomUUID(),at,memberId,direction,...(prepared?.proof?{proof:prepared.proof}:{}),...(automatic?{automatic:true}:{}),state:'pending'};
   withStation(tx,stationId,abort,current=>{
    if(current.station.deviceBound&&(!event.proof||current.deviceFingerprint!==prepared?.deviceFingerprint))
     return abort('امضای سخت‌افزاری برای اتصال فعلی ایستگاه لازم است.');
    events.add(event);set(event);
   });
  };
 });
}
async function pending(cursor){
 return transaction(['events'],'readonly',(tx,set)=>{
  const r=tx.objectStore('events').index('pending').getAll(IDBKeyRange.bound(cursor||['pending',''],['pending','\uffff'],!!cursor),40);
  r.onsuccess=()=>set(r.result);
 });
}
async function queueCount(){
 return transaction(['events'],'readonly',(tx,set)=>{
  const r=tx.objectStore('events').index('pending').count(IDBKeyRange.bound(['pending',''],['pending','\uffff']));
  r.onsuccess=()=>set(r.result);
 });
}
async function acknowledge(id,direction){
 return transaction(['events'],'readwrite',(tx)=>{
  const events=tx.objectStore('events'),r=events.get(id);
  r.onsuccess=()=>{if(r.result){events.put({...r.result,direction:direction||r.result.direction,state:'sent'});const expire=new Date(Date.now()-86400000*7).toISOString();
   const old=events.index('pending').openCursor(IDBKeyRange.bound(['sent',''],['sent',expire]));
   old.onsuccess=()=>{if(old.result){old.result.delete();old.result.continue()}};}};
 });
}


async function flushQueue(send){
  const held=new Set();let conflict='',cursor;
  while(true){
   const batch=await pending(cursor);if(!batch.length)break;
   for(const event of batch){
    cursor=[event.state,event.at,event.id];
    const {id,memberId,at,direction}=event;
    if(held.has(memberId))continue;
    try{
     const result=await send({id,memberId,at,direction:event.automatic?'auto':direction,...(event.proof?{proof:event.proof}:{})});
     if(result.saved!==true||result.id!==id){throw new Error('ثبت تردد در سرور تأیید نشد.')};
     if(event.automatic&&!['in','out'].includes(result.direction))throw new Error('سرور نوع تردد خودکار را تأیید نکرد.');
     await acknowledge(id,result.direction);
    }catch(e){if(e.status!==409&&e.status!==400&&e.status!==422)throw e;held.add(memberId);conflict=e.message;}
   }
  }
 return conflict;
}

async function sendStationEvent(token,event){
 let response;
 try{
  // The gateway uses its own cookie. The API still authenticates the station token.
  response=await fetch('/api/personnel/stations/sync',{
   method:'POST',mode:'same-origin',credentials:'same-origin',cache:'no-store',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(event)
  });
 }catch(error){
  if(!(error instanceof TypeError))throw error;
  throw new Error('از سرور شرکت پاسخ نگرفتیم. اتصال به '+location.host+' را بررسی کنید و «همگام‌سازی» را بزنید.');
 }
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result){const error=new Error(result?.error||'هم‌نفس در دسترس نیست.');error.status=response.status;throw error;}
 return result;
}
