const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');

const root=path.resolve(__dirname,'..');
const jsx=(type,props)=>({type,props});
const react={useId:()=> 'home',useRef:value=>({current:value}),useState:value=>[value,()=>{}],useEffect(){}};
const routes={treasuryObligationsTarget:'treasury-obligations',treasuryTestTarget:'treasury-test:',salesBankTestTarget:'sales-bank-test:'};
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
const {RoleTestingPanel}=load('components/trace/role-testing-panel.tsx',{
 './line-manager-home':layout,'@/lib/role-profiles':routes,
 '@/lib/hospital-role-home':{isHospitalServiceProfile:()=>false},
 '@/lib/persian-date':{formatDate:day=>day},
});
const profile={id:'treasurer',title:'خزانه‌دار',group:'مالی',links:[
 {title:'قبوض و ثبت هزینه',section:'treasury',target:'treasury-bills'},
 {title:'تعهدات مالی و سررسیدها',section:'treasury',target:routes.treasuryObligationsTarget},
 {title:'خزانه‌داری',section:'treasury'},
 {title:'ثبت و تطبیق اکسل بانک',section:'sales-bank'},
 {title:'ثبت حساب مقصد آزمایشی',section:'treasury',target:routes.treasuryTestTarget},
]};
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
assert.equal(tiles.length,3);
assert.ok(tiles.some(tile=>text(tile).includes('عملیات خزانه و بانک')));
assert.ok(!text(home[0]).includes('ثبت حساب مقصد آزمایشی'));
const queue=home.findIndex(node=>node.type==='h2'&&text(node)==='کارهای فرایندی باز');
assert.ok(queue>home.indexOf(tiles.at(-1)));
const taskButton=home.find(node=>node.props['aria-label']==='باز کردن کار: '+task.title);
taskButton.props.onClick();
assert.deepEqual(destination,['treasury','rent-request-id']);
home.find(node=>node.props['aria-label']==='باز کردن کار: '+guarantee.title).props.onClick();
assert.deepEqual(destination,['guarantees','guarantee-id']);
console.log('PASS treasury role home: consolidated tiles, role queue below tools and exact treasury record navigation.');
