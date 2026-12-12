const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');

const root=path.resolve(__dirname,'..');
const jsx=(type,props)=>({type,props});
const react={useId:()=> 'home',useRef:value=>({current:value}),useState:value=>[value,()=>{}],useEffect(){}};
function load(file,dependencies){
 const exports={};
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},
 }).outputText;
 vm.runInNewContext(source,{exports,require(name){
  if(name==='react')return react;
  if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'Fragment'};
  if(name==='lucide-react')return new Proxy({},{get:(_,key)=>key});
  return dependencies[name]||{};
 }},{filename:file});
 return exports;
}

const layout=load('components/trace/line-manager-home.tsx',{
 './hospital-cartable-navigation':{useHospitalCartableNavigation:()=>null,useRestoreCartableRow(){}},
});
const routes=load('lib/role-profiles.ts',{
 './warehouse-workspace':{warehouseTarget:(...parts)=>parts.join(':')},
 './line-warehouse-home':{lineWarehouseLinks:[]},
 './hospital-role-home':{hospitalRoleTools:[],hospitalManagerRoleTools:[]},
});
const {RoleTestingPanel}=load('components/trace/role-testing-panel.tsx',{
 './line-manager-home':layout,'@/lib/role-profiles':routes,
 '@/lib/hospital-role-home':{isHospitalServiceProfile:()=>false},
 '@/lib/persian-date':{formatDate:day=>day},
});
const profile=routes.roleProfiles.find(item=>item.id==='treasurer');
const task={id:'task:rent',kind:'task',title:'منتظر تأیید بانک — اجاره',due:'2026-12-12T09:00:00+03:30',
 source:{data:{treasuryWorkflow:true,sourceSection:'treasury',sourceId:'rent-request-id'}}};
const guarantee={id:'task:guarantee',kind:'task',title:'پیگیری ضمانت‌نامه',
 source:{data:{guaranteeWorkflow:true,workflowRole:'treasury',sourceSection:'guarantees',sourceId:'guarantee-id'}}};
const {taskRoles}=load('lib/member-cartable.ts',{});
assert.equal(taskRoles(guarantee.source.data,[profile]).join(','),'treasurer');
const walk=node=>Array.isArray(node)?node.flatMap(walk):node?.props?[node,...walk(node.props.children)]:[];
let destination;
const role=RoleTestingPanel({user:{},assigned:{profile,tasks:[task,guarantee],count:2,exit(){}},targetId:profile.id,
 onNavigate:(...args)=>{destination=args;}});
assert.equal(role.type,layout.OperationalRoleHome);
const home=walk(role.type(role.props));
const text=node=>Array.isArray(node)?node.map(text).join(''):node?.props?text(node.props.children):typeof node==='string'?node:'';
const tiles=home.filter(node=>node.props.className==='line-manager-tile');
assert.ok(!walk(home.find(node=>node.props.className==='line-manager-hero')).some(node=>node.type==='img'));
assert.ok(home.some(node=>node.props.className==='line-manager-grid treasurer-tool-grid'));
const destinations=[
 ['تعهدات مالی و سررسیدها','treasury','treasury-obligations'],
 ['اکسل بانک و پوز','sales-bank',''],
 ['نرخ روز دلار','treasury','treasury-usd'],
 ['دریافت و پرداخت','treasury','treasury-requests'],
 ['حساب‌های بانکی و صندوق','treasury','treasury-accounts'],
 ['چک‌ها','treasury','treasury-checks'],
 ['تنخواه','treasury','treasury-expenses'],
 ['پیش‌بینی نقدینگی','treasury','treasury-forecast'],
];
assert.equal(tiles.length,destinations.length+1);
for(const [title,section,target] of destinations){
 const tile=tiles.find(node=>walk(node).some(el=>el.type==='strong'&&text(el)===title));
 assert.ok(tile,title);
 tile.props.onClick();
 assert.deepEqual(destination,[section,target]);
}
assert.ok(!tiles.some(tile=>walk(tile).some(el=>el.type==='strong'&&['خزانه‌داری','عملیات خزانه و بانک','تسهیلات بانکی','قبوض و ثبت هزینه'].includes(text(el)))));
assert.ok(!text(home[0]).includes('ثبت حساب مقصد آزمایشی'));
const queue=home.findIndex(node=>node.type==='h2'&&text(node)==='کارهای فرایندی باز');
assert.ok(queue>home.indexOf(tiles.at(-1)));
const taskButton=home.find(node=>node.props['aria-label']==='باز کردن کار: '+task.title);
taskButton.props.onClick();
assert.deepEqual(destination,['treasury','rent-request-id']);
home.find(node=>node.props['aria-label']==='باز کردن کار: '+guarantee.title).props.onClick();
assert.deepEqual(destination,['guarantees','guarantee-id']);
const data={roles:{treasury:true,write:true},requests:[],loans:[],accounts:[],checks:[],expenses:[],bankRows:[],unmatched:[],forecast:[],help:[],obligations:{records:[]}};
const {TreasuryPanel}=load('components/trace/treasury-panel.tsx',{
 '@/lib/role-profiles':routes,
 '@/lib/persian-date':{localDay:()=> '2026-12-12'},
 './daily-usd-panel':{DailyUsdPanel:'DailyUsdPanel'},
 './treasury-obligations-panel':{TreasuryObligationsPanel:'TreasuryObligationsPanel'},
});
assert.equal(TreasuryPanel({targetId:'treasury-usd'}).type,'DailyUsdPanel');
const initialState=react.useState;
for(const [title,section,target] of destinations.filter(([,section,target])=>section==='treasury'&&target!=='treasury-usd')){
 let first=true;
 react.useState=value=>{
  if(first){first=false;return [data,()=>{}];}
  return initialState(value);
 };
 const panel=TreasuryPanel({targetId:target});
 const content=panel.type(panel.props);
 assert.ok(walk(content).some(node=>node.type==='h2'&&text(node)===title));
 assert.ok(!walk(content).some(node=>node.props['aria-label']==='بخش‌های خزانه'));
}
react.useState=initialState;
const dates=load('lib/persian-date.ts',{});
const {dailyUsdSeries,dailyUsdHistory,averageUsdRate}=load('lib/daily-usd.ts',{'./persian-date':dates});
const rates=[
 {data:{day:'2026-12-13',rate:'120'}},
 {data:{day:'2026-12-12',rate:'115'}},
 {data:{day:'2026-12-08',rate:'110'}},
 {data:{day:'2026-11-13',rate:'105'}},
 {data:{day:'2026-11-12',rate:'100'}},
];
function plotted(days){return Array.from(dailyUsdSeries(rates,'2026-12-12',days),point=>point.rate);}
assert.deepEqual(plotted(30),[105,110,115]);
assert.deepEqual(plotted(5),[110,115]);
assert.deepEqual(plotted(1),[115]);
assert.equal(dailyUsdSeries([],'2026-12-12',30).length,0);
assert.equal(dailyUsdHistory(rates,'2026-12-08','')[0].data.rate,'110');
assert.equal(dailyUsdHistory(rates,'','۱٬۱۵')[0].data.day,'2026-12-12');
assert.equal(dailyUsdHistory(rates,'2026-12-06','').length,0);
assert.equal(averageUsdRate(dailyUsdSeries(rates,'2026-12-12',5)),113n);
assert.equal(averageUsdRate([]),null);
console.log('PASS treasury role home: distinct tools and scoped pages, role queue navigation, and date-based USD chart ranges.');
