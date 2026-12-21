export type Mode='view'|'control';
export type Session={id:string;member:string;member_name:string;helper_name:string;state:string;here:boolean;mode:Mode;area:string;reason:string;created:number;closed:number;connected:number};
export type Person={account:string;label:string;seen:number;version:string|null;verified:number|null;profile:{roles:string[];read:string[];write:string[]}};
export type Snapshot={current:Session|null;queue:Session[];people:Person[];history:Session[];now:number;ticket?:string;sdp?:string};
type Fields=Record<string,string>;
type Call=(action:string,data?:Fields)=>Promise<Snapshot>;
export async function bridge(action:string,fields:Fields={}){
 const response=await fetch('http://127.0.0.1:18748/',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{'Content-Type':'application/json','X-HamNafas':'1'},body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(action==='share'?95000:action==='status'?2500:11000)});
 const body=await response.json() as {version?:string;state?:string;invite?:string;error?:string};
 if(!response.ok||body.error)throw Error(body.error||'واسط پاسخ نداد.');
 return body;
}
async function gather(peer:RTCPeerConnection){
 if(peer.iceGatheringState!=='complete')await new Promise<void>((resolve)=>{
  const finish=()=>{clearTimeout(timer);peer.removeEventListener('icegatheringstatechange',changed);resolve();};
  const changed=()=>{if(peer.iceGatheringState==='complete')finish();};
  const timer=setTimeout(finish,5500);peer.addEventListener('icegatheringstatechange',changed);
 });
 const sdp=peer.localDescription?.sdp;
 if(!sdp?.includes('a=candidate:'))throw Error('مسیر اتصال مستقیم پیدا نشد. شبکهٔ شرکت یا VPN را بررسی کنید.');
 return sdp;
}
export class SupportPeer {
 private peer=new RTCPeerConnection({iceServers:[]});
 private key=crypto.randomUUID();
 private media?:MediaStream;
 private channel?:RTCDataChannel;
 private invite='';
 private stopped=false;
 private native=false;
 private reported=false;
 private received=false;
 private sent=false;
 private busy=false;
 private timer=0;
 private lastContact=Date.now();
 constructor(readonly session:Session,private manager:boolean,private call:Call,private show:(m:MediaStream)=>void,private done:(message:string,decline?:boolean)=>void){
  const peer=this.peer;
  peer.onconnectionstatechange=()=>{if(['closed','disconnected','failed'].includes(peer.connectionState))this.fail('اتصال مستقیم قطع شد.');};
  peer.ontrack=e=>{if(manager&&session.mode==='view'&&e.track.kind==='video'&&!this.stopped)this.show(new MediaStream([e.track]));};
  peer.ondatachannel=e=>{if(manager)this.attach(e.channel);else e.channel.close();};
  this.timer=window.setInterval(()=>void this.tick(),3500);
 }
 private fail(message:string,decline=false){
  if(this.stopped)return;
  this.close();this.done(message,decline);
 }
 close(){
  this.stopped=true;clearInterval(this.timer);
  this.media?.getTracks().forEach(t=>t.stop());
  this.channel?.close();this.peer.close();
  if(this.native)void bridge('end',{key:this.key}).catch(()=>{});
 }
 private async openNative(host:boolean,invite=''){
  const id=this.session.id;
  const {ticket}=await this.call('pair',{id});
  if(!ticket||this.stopped)return;
  this.native=true;
  const result=await bridge(host?'share':'viewer',{id,key:this.key,ticket,invite});
  if(this.stopped){this.close();return;}
  if(host){
   if(!result.invite)throw Error('دعوت ویندوز دریافت نشد.');
   this.invite=result.invite;
  }
 }
 private attach(ch:RTCDataChannel){
  if(this.stopped||this.channel||ch.label!=='support'){ch.close();return;}
  this.channel=ch;
  ch.onclose=()=>this.fail('جلسه قطع شد.');
  ch.onopen=()=>{
   if(this.manager||this.stopped)return;
   if(this.session.mode==='control'){ch.send(this.invite);this.invite='';}
   else void this.report();
  };
  if(this.manager&&this.session.mode==='control')ch.onmessage=event=>{
   if(this.received||this.stopped||typeof event.data!=='string'||event.data.length>27000)return;
   this.received=true;
   void this.openNative(false,event.data).catch(e=>this.fail(e.message));
  };
 }
 private async report(){
  if(this.reported||this.manager||this.stopped)return;
  this.reported=true;
  try{await this.call('connected',{id:this.session.id});}catch{this.fail('ثبت شروع جلسه ممکن نشد.');}
 }
 private async tick(){
  if(this.stopped||!this.native||this.busy)return;
  if(Date.now()-this.lastContact>18000){this.fail('ارتباط با هم‌نفس قطع شد.');return;}
  this.busy=true;
  try{
   const {state}=await bridge('beat',{key:this.key});
   if(state==='ended')this.fail('جلسهٔ ویندوز پایان یافت.');
   if(state==='live'&&this.channel?.readyState==='open')await this.report();
  }catch{this.fail('ارتباط با واسط ویندوز قطع شد.');}finally{this.busy=false;}
 }
 async start(){
  try{
   if(this.session.mode==='view'){
    if(!navigator.mediaDevices?.getDisplayMedia)throw Error('اشتراک پنجره در این مرورگر در دسترس نیست.');
    const media=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'browser',frameRate:12},audio:false,monitorTypeSurfaces:'exclude',preferCurrentTab:true} as DisplayMediaStreamOptions);
    this.media=media;
    if(this.stopped){this.close();return;}
    const track=media.getVideoTracks()[0];
    if(!track||!['browser','window'].includes(track.getSettings().displaySurface||''))throw Error('فقط زبانه یا پنجرهٔ مورد نظر را انتخاب کنید.');
    track.onended=()=>this.fail('نمایش پنجره متوقف شد.');
    this.peer.addTrack(track,media);
   }else await this.openNative(true);
   if(this.stopped)return;
   this.attach(this.peer.createDataChannel('support'));
   await this.peer.setLocalDescription(await this.peer.createOffer());
   const sdp=await gather(this.peer);
   if(!this.stopped)await this.call('offer',{id:this.session.id,sdp});
  }catch(e){
   const refused=(e as Error).name==='NotAllowedError';
   this.fail(refused?'اجازهٔ نمایش پنجره داده نشد.':(e as Error).message,refused||(e as Error).message==='درخواست کنترل رد شد.');
  }
 }
 async update(){
  const id=this.session.id;
  try{
   const {current,sdp}=await this.call('sync',{id});
   if(this.stopped)return;
   if(!current?.here){this.fail('جلسه در پنجرهٔ دیگری است.');return;}
   this.lastContact=Date.now();
   if(sdp&&!this.sent){
    this.sent=true;
    await this.peer.setRemoteDescription({type:this.manager?'offer':'answer',sdp});
    if(this.manager){
     await this.peer.setLocalDescription(await this.peer.createAnswer());
     const answer=await gather(this.peer);
     if(!this.stopped)await this.call('answer',{id,sdp:answer});
    }
   }
   return current;
  }catch(e){this.fail((e as Error).message);}
 }
}
