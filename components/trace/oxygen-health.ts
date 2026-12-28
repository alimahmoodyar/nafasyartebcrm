// R2.8 mailbox, read-only. Exploratory thresholds, not factory acceptance limits.
export const sampleCount=24;
export type Observation={at:number;seq:number;edge:number;span:number;x:number;t:number;valid:boolean};
export function observation(w:number[],at:number):Observation{
 return {at,seq:w[8],edge:(w[11]|0)-(w[10]|0),span:w[63]/256,x:(w[62]|0)/256,t:(w[12]|0)/10,
  valid:w[39]===0x52323854&&w[61]===48&&!(w[9]&35)&&w[12]>=0&&w[12]<=500&&w[8]>0};
}
function median(a:number[]){
 a.sort((x,y)=>x-y);
 const i=a.length>>1;
 return (a[i]+a[a.length-1-i])/2;
}
export function response(air:number,high:number,lowRef:number,highRef:number){
 if(![air,high,lowRef,highRef].every(Number.isFinite)||lowRef<18||lowRef>23||highRef<80||highRef>98)return;
 const delta=high-air,slope=delta/(highRef-lowRef);
 return {delta,slope,weak:slope<4};
}
// Use only the temporary points from this run. A saved table is not a new gas test.
export function stagedResponse(w:number[]){
 if((w[6]&5)===5)return response((w[25]|0)/256,(w[37]|0)/256,w[23]/100,w[35]/100);
}
type Reading=ReturnType<typeof response>;
export class SignalWindow{
 samples:Observation[]=[];
 reset(){this.samples=[]}
 add(p:Observation){
  const a=this.samples,last=a.at(-1);
  if(last&&p.seq===last.seq)return;
  if(!p.valid||![p.t,p.span,p.x,p.edge,p.seq,p.at].every(Number.isFinite)||p.span<0){
   this.reset();return;
  }
  if(last&&(p.seq<last.seq||p.at-last.at>1300||p.at<last.at||p.seq-last.seq>10))this.reset();
  this.samples.push(p);
  if(this.samples.length>sampleCount)this.samples.shift();
 }
 stats(){
  const a=this.samples,n=a.length;
  if(n<sampleCount)return;
  const outside=a.filter(p=>p.edge<850||p.edge>1000).length;
  const edge=median(a.map(p=>p.edge)),span=median(a.map(p=>p.span));
  const jumps=a.slice(1).filter((p,i)=>Math.abs(p.edge-a[i].edge)>1200).length;
  const t=a.map(p=>p.t),drift=Math.max(...t)-Math.min(...t);
  const inverted=a.filter(p=>p.edge>=-1000&&p.edge<=-850).length;
  const scatter=span>150&&outside>=n/2&&inverted<n/2,phase=outside>=n/5||jumps>=2;
  const stable=span<=40&&drift<=0.6+1e-6&&a.at(-1)!.span<=40;
  const seconds=(a[n-1].at-a[0].at)/1000;
  return {edge,span,drift,scatter,phase,stable,outside,jumps,rate:seconds>0?(n-1)/seconds:0,x:median(a.map(p=>p.x))};
 }
}
export function assess(s:ReturnType<SignalWindow['stats']>,r:Reading,poorReturn=false){
 if(!s)return 'wait';
 if(s.scatter)return 'scatter';
 if(s.phase)return 'phase';
 if(r?.weak)return 'weak';
 if(poorReturn)return 'return';
 if(!s.stable)return 'settling';
 return r?'clear':'signal';
}
type Phase='idle'|'rise'|'fall'|'done'|'interrupted';
export class GasTest{
 phase:Phase='idle';
 air=0;high=0;start=0;last=0;
 rise?:number;fall?:number;residual?:number;
 private path:Observation[]=[];
 begin(air:number,at:number){
  this.air=air;this.start=this.last=at;this.phase='rise';
 }
 get running(){return this.phase==='rise'||this.phase==='fall'}
 interrupt(){if(this.running)this.phase='interrupted'}
 add(p:Observation){
  if(!this.running)return;
  if(!p.valid||p.at-this.last>1300||p.at-this.start>180000||p.at<this.last){this.interrupt();return}
  this.path.push(p);this.last=p.at;
 }
 get ready(){return this.running&&this.path.length>=sampleCount&&this.last-this.start>=4000}
 private elapsed(target:number,dir:number){
  // First three successive observations beyond the 90% mark.
  const i=this.path.findIndex((_,j)=>j+2<this.path.length&&this.path.slice(j,j+3).every(p=>(p.x-target)*dir>=0));
  return i<0?undefined:(this.path[i].at-this.start)/1000;
 }
 mark(x:number,at:number){
  if(!this.ready||at-this.last>1300)return;
  if(this.phase==='rise'){
   this.high=x;
   if(x>this.air)this.rise=this.elapsed(this.air+.9*(x-this.air),1);
   this.phase='fall';this.start=this.last=at;this.path=[];
  }else if(this.phase==='fall'){
   if(this.high>this.air)this.fall=this.elapsed(this.air+.1*(this.high-this.air),-1);
   this.residual=x-this.air;this.phase='done';this.path=[];
  }
 }
 get result(){
  // Nominal references for the optional test only. Never used for calibration.
  return this.phase==='fall'||this.phase==='done'?response(this.air,this.high,21,95):undefined;
 }
 get poorReturn(){return this.phase==='done'&&(this.fall===undefined||Math.abs(this.residual!)>Math.max(40,Math.abs(this.high-this.air)*.1))}
}
