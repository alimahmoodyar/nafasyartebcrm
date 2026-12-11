const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const React=require('react');

const state=[];
let cursor=0,effects=[];
const hooks={
 useRef:()=>({current:null}),
 useEffect:effect=>effects.push(effect),
 useState(initial){
  const index=cursor++;
  if(!(index in state))state[index]=initial;
  return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];
 },
};
const chart={};
for(const name of ['Bar','BarChart','CartesianGrid','LabelList','Legend','Line','LineChart','ResponsiveContainer','Tooltip','XAxis','YAxis']){
 chart[name]=()=>null;
}
function load(file,resolve=require){
 const exports={};
 const script=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
 }}).outputText;
 vm.runInNewContext(script,{exports,require:resolve,AbortController,setInterval:()=>1,clearInterval(){}},{filename:file});
 return exports;
}
const calendar=load('lib/persian-date.ts');
const {ActivationReportPanel}=load('components/trace/activation-report-panel.tsx',name=>{
 if(name==='react')return hooks;
 if(name==='recharts')return chart;
 if(name==='lucide-react')return {ArrowRight:()=>null,RefreshCw:()=>null};
 if(name==='./activation-dossier')return {ActivationDossier:()=>null};
 if(name==='@/lib/persian-date')return calendar;
 return require(name);
});
const elements=node=>Array.isArray(node)?node.flatMap(elements):React.isValidElement(node)?[node,...elements(node.props.children)]:[];
const text=node=>Array.isArray(node)?node.map(text).join(''):React.isValidElement(node)?text(node.props.children):typeof node==='string'?node:'';
const fixture={
 today:'2026-03-23',
 daily:[{day:'2026-03-20',site:0,staff:0},{day:'2026-03-21',site:2,staff:0},{day:'2026-03-22',site:0,staff:3},{day:'2026-03-23',site:0,staff:0}],
 monthDays:Array.from({length:31},(_,index)=>({day:new Date(Date.UTC(2026,2,21+index)).toISOString().slice(0,10),site:index===0?2:index<3?0:null,staff:index===1?3:index<3?0:null})),
 monthly:[
  {start:'2026-02-20',end:'2026-03-20',site:0,staff:0,total:0,partial:false},
  {start:'2026-03-21',end:'2026-04-20',site:2,staff:3,total:5,partial:true},
 ],
};

(async()=>{
 const requested=[];
 const props={active:true,load:async()=>fixture,loadDay:async(day,source)=>{
  requested.push({day,source});return {rows:[{id:'one',serial:'SERIAL-1',customer:{name:'مشتری آزمون',mobile:'09000000001'}}],more:false};
 },onBack(){}};
 const render=()=>{cursor=0;effects=[];return elements(ActivationReportPanel(props));};
 render();effects.forEach(effect=>effect());
 await new Promise(resolve=>setImmediate(resolve));
 const check=(nodes,total,bars)=>{
  const lineChart=nodes.find(node=>node.type===chart.LineChart);
  const points=lineChart.props.data;
  assert.equal(points[0].selectedTotal,0);
  assert.equal(points[1].selectedTotal,total);
  assert.equal(points[1].reportedThrough,fixture.today);
  assert.equal(nodes.find(node=>node.type===chart.Line).props.dataKey,'selectedTotal');
  const [daily,monthly]=nodes.filter(node=>node.props.className==='activation-report-totals');
  const expected=total.toLocaleString('fa-IR');
  assert.ok(text(daily).startsWith(expected));
  assert.ok(text(monthly).startsWith(expected));
  assert.ok(text(monthly).includes(calendar.formatMonth(points[1].start)));
  assert.deepEqual(nodes.filter(node=>node.type===chart.Bar).map(node=>node.props.dataKey),bars);
 };
 let nodes=render();
 check(nodes,5,['site','staff']);
 nodes.find(node=>node.type==='select'&&node.props.value==='all').props.onChange({target:{value:'site'}});
 nodes=render();
 check(nodes,2,['site']);
 nodes.find(node=>node.type==='select'&&node.props.value==='site').props.onChange({target:{value:'staff'}});
 check(render(),3,['staff']);
 const current=render().find(node=>node.type===chart.BarChart);
 assert.equal(current.props.data.length,31);
 assert.equal(current.props.data.at(-1).site,null);
 current.props.onClick({activeLabel:'2026-03-22'});
 render();effects.forEach(effect=>effect());
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(requested.at(-1),{day:'2026-03-22',source:'staff'});
 assert.ok(render().some(node=>node.props.record?.customer.mobile==='09000000001'));

 console.log('PASS activation report UI: current Jalali month with a zero previous month and the same channel filter on both charts.');
})().catch(error=>{console.error(error);process.exitCode=1;});
