// Node 24. Local data only. No raw samples or names are copied to the repository.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {SignalWindow,GasTest,observation,assess,response,stagedResponse,sampleCount}=require('../components/trace/oxygen-health.ts');
const w=Array(64).fill(0);
Object.assign(w,{8:1,10:0xffffff9c,11:805,12:260,39:0x52323854,61:48,62:0xffffff00,63:1024});
const initial=observation(w,0);
assert.equal(initial.x,-1);assert.equal(initial.edge,905);
const sample=(seq,x=500)=>({...initial,at:seq*125,seq,x});
const fill=(s,extra={})=>{for(let i=1;i<=sampleCount;i++)s.add({...sample(i),...extra});return s.stats()};
const s=new SignalWindow();
assert.equal(assess(fill(s)),'signal');
s.add(sample(24));assert.equal(s.samples.length,24);
s.add(sample(40));assert(!s.stats());
s.add(sample(1));assert.equal(s.samples.length,1);
for(const [i,v] of [[9,1],[9,2],[9,32],[61,47],[12,501],[39,0]]){
 const bad=w.slice();bad[i]=v;s.add(observation(bad,500));assert(!observation(bad,0).valid);
}
assert.equal(assess(fill(new SignalWindow(),{edge:-915})),'phase');
assert.equal(assess(fill(new SignalWindow(),{edge:-915,span:1830})),'phase');
assert.equal(assess(fill(new SignalWindow(),{edge:120,span:800})),'scatter');
assert.equal(assess(fill(new SignalWindow(),{span:120})),'settling');
assert.equal(assess(fill(new SignalWindow(),{span:6}),response(346,408,20.75,96.5)),'weak');
assert.equal(assess(fill(new SignalWindow()),response(100,756,21,96)),'clear');
assert.equal(assess(fill(new SignalWindow()),response(100,756,21,96),true),'return');
assert.equal(response(100,98,21,96).weak,true);assert.equal(response(20,40,21,22),undefined);
const points=w.slice();Object.assign(points,{6:5,23:2075,35:9650,25:346*256,37:408*256});
assert(stagedResponse(points).weak);points[6]=0;assert.equal(stagedResponse(points),undefined);
const test=new GasTest();test.begin(200,0);
for(let i=1;i<=40;i++)test.add(sample(i,i<8?200:850));
test.mark(850,5000);assert.equal(test.rise,1);
for(let i=41;i<=80;i++)test.add(sample(i,i<56?850:200));
test.mark(200,10000);assert.equal(test.fall,2);assert.equal(test.poorReturn,false);
const drop=new GasTest();drop.begin(150,0);drop.add(sample(13));assert.equal(drop.phase,'interrupted');
console.log('PASS mailbox, signed Q8, invalid data, interval, reboot, classifications, transient points, gas timing, interruption');
if(!process.argv[2])process.exit(0);
const dir=process.argv[2], groups=new Map();
const files=fs.readdirSync(dir).filter(x=>/^R28-[0-9a-f]{8}-.*\.csv$/i.test(x)).sort();
let empty=0,total=0;
function median(a){a=[...a].sort((a,b)=>a-b);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
for(const file of files){
 const [head,...lines]=fs.readFileSync(path.join(dir,file),'utf8').trim().split(/\r?\n/);
 if(!lines.length){empty++;continue}
 const id=file.split('-')[1];
 if(!groups.has(id))groups.set(id,{id,rows:0,n:0,states:{},outside:0,span:[],edge:[],windows:0,episodes:[],points:[],files:0,saves:0,firstBand:[],lastBand:[]});
 const g=groups.get(id);g.files++;
 const keys=head.split(','),signal=new SignalWindow();
 let prev,air,high,episode=null;
 for(const line of lines){
  const values=line.split(',');assert.equal(values.length,keys.length,file);
  const a=Object.fromEntries(keys.map((k,i)=>[k,k==='timestamp'?Date.parse(values[i]):Number(values[i])]));
  const b=Array(64).fill(0);
  Object.assign(b,{8:a.seq,9:a.flags,10:a.input1,11:a.input2,12:Math.round(a.tube_C*10),39:0x52323854,61:a.count,62:a.mean_X*256,63:a.span_X*256});
  if(prev&&a.generation>prev.generation)g.saves++;
  const p=observation(b,a.timestamp);assert(Object.values(p).every(x=>typeof x==='boolean'||Number.isFinite(x)),file);
  total++;g.rows++;signal.add(p);
  if(p.valid){if(g.firstBand.length<24)g.firstBand.push(p.x);g.lastBand.push(p.x);if(g.lastBand.length>24)g.lastBand.shift();g.n++;g.span.push(p.span);g.edge.push(p.edge);if(p.edge<850||p.edge>1000)g.outside++}
  // Older CSVs did not save point X. Only use the nearest fresh snapshot after a visible new capture.
  if(!a.mask||prev&&a.seq<=prev.seq){air=high=undefined}
  if(prev&&a.seq>prev.seq&&p.valid&&a.mask){
   const changed=(bit,key)=>(a.mask&bit)&&(!(prev.mask&bit)||a[key]!==prev[key]);
   if(changed(1,'air_pct'))air={x:p.x,ref:a.air_pct};
   if(changed(4,'high_pct'))high={x:p.x,ref:a.high_pct};
   if(air&&high&&(a.mask&5)===5&&(changed(1,'air_pct')||changed(4,'high_pct'))){
    const r=response(air.x,high.x,air.ref,high.ref);
    if(r)g.points.push({at:values[0],...r});
   }
  }
  prev=a;
  const stats=signal.stats(),state=assess(stats);
  if(stats)g.windows++;
  g.states[state]=(g.states[state]||0)+1;
  if(state==='scatter'||state==='phase'){
   if(!episode||episode.state!==state||p.at-episode.end>1300){
    episode={state,start:p.at,end:p.at,n:0};g.episodes.push(episode);
   }
   episode.n++;episode.end=p.at;
  }else episode=null;
 }
}
const results=Array.from(groups.values()).map(g=>{
 const longest=k=>Math.max(0,...g.episodes.filter(e=>e.state===k).map(e=>(e.end-e.start)/1000));
 const scatter=longest('scatter'),phase=longest('phase');
 const signals=g.points.map(x=>+x.delta.toFixed(1));
 const tag=!g.windows?'incomplete':scatter>=3?'scatter':phase>=3?'phase':g.points.some(r=>r.weak)&&!g.points.at(-1)?.weak?'repeated':g.points.some(r=>r.weak)?'weak':g.points.length?'no-warning':'signal-only';
 const {span,edge,firstBand,lastBand,...rest}=g;
 return {...rest,tag,signals,scatter,phase,firstX:median(firstBand),lastX:median(lastBand),medianSpan:median(span),medianEdge:median(edge)};
});
console.log({files:files.length,empty,total,uids:groups.size,eligible:results.reduce((n,x)=>n+x.n,0)});
for(const g of results)console.log(g.id,g.tag,g.rows,g.n,g.windows,g.states.scatter||0,g.states.phase||0,g.scatter,g.phase,g.signals.join('/'));
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(results,null,2));
assert.equal(groups.size,14);assert.equal(total,42795);
