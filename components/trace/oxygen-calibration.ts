import {sensorPolicy,type SensorLink} from './oxygen-connection';

type Point={reference:number;normal:number;source:number;temp:number};
export type Frame={seq:number;flags:number;raw:number;wire:number;normal:number;temp:number;mask:number;generation:number;checksum:number;verified:boolean;points:(Point|null)[]};
type Input={action:'oxygen-live'}|{action:'oxygen-capture';index:number;source:number;stable:true;reference:number}|{action:'oxygen-commit';confirm:true;generation:number;checksum:number};
export class Unconfirmed extends Error{}
const uint=(n:number)=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
function valid(b:Frame){
 return b&&uint(b.seq)&&b.seq>0&&uint(b.flags)&&Number.isInteger(b.raw)&&Number.isInteger(b.wire)&&
  Number.isInteger(b.normal)&&Number.isInteger(b.temp)&&uint(b.generation)&&uint(b.checksum)&&
  uint(b.mask)&&b.mask<8&&typeof b.verified==='boolean'&&Array.isArray(b.points)&&b.points.length===3&&
  b.points.every((p,i)=>(b.mask&(1<<i))?p&&uint(p.reference)&&p.reference>0&&p.reference<=1000&&
   uint(p.temp)&&p.temp<=500&&Number.isInteger(p.normal)&&p.source===(i?2:1):p===null);
}
export function matches(a:Frame,b:Frame,except=-1){
 return a.points.every((p,i)=>{
  const q=b.points[i];
  return i===except||(!p&&!q)||!!(p&&q&&p.reference===q.reference&&p.source===q.source&&p.normal===q.normal&&p.temp===q.temp);
 });
}
export async function exchange(link:SensorLink,input:Input,signal:AbortSignal,prior?:Frame):Promise<Frame>{
 const {chip,run}=link;
 const commit=input.action==='oxygen-commit',live=input.action==='oxygen-live';
 if(!chip||!run||!link.calibration)throw Error('واسط سازگار برای کالیبراسیون در دسترس نیست.');
 if(!live){
  const authorized=await sensorPolicy(signal).catch(()=>false);
  if(!authorized)throw Error('مجوز مسئول پروگرام یا ارتباط هم‌نفس تأیید نشد. دستوری ارسال نشد.');
 }
 const uncertain=()=>new Unconfirmed('نتیجهٔ درخواست مشخص نیست. ارتباط و وضعیت سنسور را بررسی کنید. دستور تکرار نشد.');
 let data:Record<string,unknown>;
 try{
  const res=await fetch('http://127.0.0.1:18746/hn/',{
   method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   signal:AbortSignal.any([signal,AbortSignal.timeout(commit?65000:12000)]),
   headers:{'Content-Type':'application/json','X-HamNafas':'1'},
   body:JSON.stringify({protocol:'HN-O2-1',lab:true,run,...input})
  });
  if(!res.ok)throw Error();
  const body:unknown=await res.json();
  if(!body||typeof body!=='object')throw Error();
  data=body as Record<string,unknown>;
  if(data?.protocol!=='HN-O2-1'||data.run!==run||data.chip!==chip||data.action!==input.action)throw Error();
 }catch{
  if(live)throw Error('ارتباط با همین سنسور تأیید نشد. اتصال را بررسی کنید.');
  throw uncertain();
 }
 if(typeof data.error==='string'&&data.error){
  if(data.uncertain)throw new Unconfirmed(data.error.slice(0,200)+' نتیجه قطعی نیست. پیش از هر اقدام وضعیت را بررسی کنید.');
  throw Error(data.error.slice(0,240));
 }
 const b=data.result as Frame;
 if(!valid(b)||b.verified!==commit)throw uncertain();
 if(!prior){
  if(!live||b.mask!==0)throw uncertain();
 }else{
  const i=input.action==='oxygen-capture'?input.index:-1;
  if(!matches(prior,b,i)||b.generation!==prior.generation+(commit?1:0)||
    b.mask!==(prior.mask|(i>=0?1<<i:0))||(i<0&&prior.checksum!==b.checksum))throw uncertain();
  if(input.action==='oxygen-capture'&&(b.points[i]?.reference!==input.reference||
    b.points[i]?.normal!==b.normal||b.points[i]?.temp!==b.temp))throw uncertain();
  if(commit&&b.mask!==7)throw uncertain();
 }
 return b;
}
