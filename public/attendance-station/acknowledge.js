// Cache only the audio chosen for this station's company, keyed by installation.
let audioContext,source,refreshing;
function prepare(){
 audioContext||=new AudioContext();
 if(audioContext.state!=='running')audioContext.resume().catch(()=>{});
}
function stop(){
 if(source){const previous=source;source=null;previous.onended=null;try{previous.stop()}catch{}previous.disconnect();}
}
const soundKey=(stationId,direction)=>'sound:'+stationId+':'+direction;
async function refreshDirection(installation,direction){
 const key=soundKey(installation.station.id,direction),old=await read('station',key);
 const headers={Authorization:'Bearer '+installation.token};
 if(old?.etag)headers['If-None-Match']=old.etag;
 const url='/api/personnel/stations/audio/sound?kind='+direction;
 const response=await fetch(url,{headers:await stationDeviceHeaders(installation,url,{headers}),credentials:'same-origin',mode:'same-origin',cache:'no-store'});
 if(response.status===304)return;
 if(response.status===204){
  if(old)await transaction(['station'],'readwrite',tx=>tx.objectStore('station').delete(key));
  return;
 }
 if(response.status!==200)throw new Error('دریافت فایل صدا ممکن نشد.');
 const etag=response.headers.get('etag'),blob=await response.blob();
 if(!blob.size||!blob.type.toLowerCase().startsWith('audio/'))throw new Error('فایل صدا معتبر نیست.');
 await transaction(['station'],'readwrite',tx=>tx.objectStore('station').put({etag,blob},key));
}
async function refreshList(installation,direction){
 const key=soundKey(installation.station.id,direction)+':list';
 const options={headers:{Authorization:'Bearer '+installation.token},credentials:'same-origin',cache:'no-store'};
 const url='/api/personnel/stations/audio/sound?kind='+direction;
 const fetchSound=async path=>fetch(path,{...options,headers:await stationDeviceHeaders(installation,path,options)});
 const response=await fetchSound(url+'&list=1');
 if(!response.ok)throw Error('دریافت فهرست صداها انجام نشد.');
 const list=await response.json(),old=await read('station',key)||[];
 if(list.length===old.length&&list.every((item,i)=>item.id===old[i].id&&item.hash===old[i].hash))return;
 const clips=[];
 for(const item of list){
  const cached=old.find(clip=>clip.id===item.id&&clip.hash===item.hash);
  if(cached){clips.push(cached);continue}
  const download=await fetchSound(url+'&id='+encodeURIComponent(item.id));
  if(download.status!==200||download.headers.get('etag')!=='"'+item.hash+'"')throw Error('دریافت فایل صدا انجام نشد.');
  clips.push({id:item.id,hash:item.hash,blob:await download.blob()});
 }
 await transaction(['station'],'readwrite',tx=>tx.objectStore('station').put(clips,key));
}
async function refresh(installation){
 if(refreshing)return refreshing;
 refreshing=Promise.allSettled([...['in','out','pending'].map(direction=>refreshDirection(installation,direction)),...['in','out'].map(direction=>refreshList(installation,direction))]).finally(()=>{refreshing=null});
 return refreshing;
}
async function announce(stationId,direction,memberId){
 const base=soundKey(stationId,direction),rotating=direction!=='pending'&&!!memberId;
 const [first,extras,last]=await Promise.all([read('station',base),rotating?read('station',base+':list'):[],rotating?read('station',base+':last:'+memberId):null]);
 const clips=[...(first?[{...first,id:'default'}]:[]),...(extras||[])];
 if(!clips.length)return;
 const cached=clips[(clips.findIndex(clip=>clip.id===last)+1)%clips.length];
 if(!cached||document.hidden)return;
 if(!audioContext||audioContext.state!=='running')throw new Error('پخش صدا در دسترس نیست.');
 const buffer=await audioContext.decodeAudioData(await cached.blob.arrayBuffer());
 if(document.hidden)return;stop();const player=audioContext.createBufferSource();
 player.buffer=buffer;player.connect(audioContext.destination);source=player;
 player.onended=()=>{player.disconnect();if(source===player)source=null;};
 player.start();
 if(rotating)await transaction(['station'],'readwrite',tx=>tx.objectStore('station').put(cached.id,base+':last:'+memberId));
}
window.stationVoice={prepare,stop,announce,refresh};
