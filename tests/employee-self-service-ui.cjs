const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],calls=[],navigate=[],replies={};
const leaf=name=>leaves[name]||(leaves[name]=function Leaf(){}),react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n.endsWith('.css'))return {};if(n==='lucide-react')return new Proxy({},{get:(_,k)=>leaf(k)});if(n==='./employee-home-policy')return load('components/trace/employee-home-policy.ts');if(n==='@/lib/permissions')return {accessPermissions:p=>p};if(n==='@/lib/role-profiles')return {roleProfiles:[{id:'personnel-hr'},{id:'custodian'},{id:'central-store'}]};if(n==='@/lib/cartable-view')return load('lib/cartable-view.ts');if(n==='@/lib/personnel-contract')return{personnelKinds:{leave:'مرخصی'},personnelStates:{manager:'بررسی مدیر'}};if(n==='@/lib/persian-date')return{formatDate:v=>v};return new Proxy({},{get:(_,k)=>leaf(k)})},fetch:async(url,options={})=>{calls.push({url,options});const value=replies[url];if(value instanceof Error)throw value;return {ok:true,json:async()=>value}},AbortController,Date,Intl,console,window:{addEventListener(){},removeEventListener(){}}},{filename:file});return exports;}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x),go=(...args)=>navigate.push(args),idle=()=>new Promise(r=>setImmediate(r));
const {personnelWorkEntry}=load('components/trace/employee-home-policy.ts');
const {EmployeeHome}=load('components/trace/employee-home.tsx'),{PersonnelNavigation,PersonnelRequestPicker}=load('components/trace/personnel-navigation.tsx'),{PersonalRequestsList}=load('components/trace/personal-requests-list.tsx'),{employeeHomeAvailable}=load('components/trace/employee-home-policy.ts');
const user={userId:'local:me',name:'مریم',isAdmin:false,permissions:{read:[],write:[],eventStages:[]}},apps=['tasks','personnel','reminders','development','mobile-install'].map(key=>({key,title:key,icon:leaf('icon')}));
let render;async function mount(fn){slots=[];cursor=0;effects=[];calls=[];navigate=[];render=()=>{cursor=0;return fn()};render();effects.splice(0).forEach(f=>f());await idle();return render()}
(async()=>{
 assert.equal(employeeHomeAvailable(user),true);for(const overrides of [{isAdmin:true},{profileReview:{id:'central-store'}},{permissions:{hospitalCenterId:'h'}},{permissions:{salesAgentId:'s'}},{permissions:{serviceAgentId:'s'}}])assert.equal(employeeHomeAvailable({...user,...overrides}),false);
 replies={'/api/tasks':{accountId:user.userId,memberId:'me',tasks:[{id:'own',assignee:'me',state:'open',data:{title:'Own work'}},{id:'other',assignee:'other',state:'open',data:{title:'OTHER_SECRET'}}]},'/api/inbox':{summary:{unread:2}}};
 let t=await mount(()=>EmployeeHome({user,apps,onNavigate:go}));assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2);assert.ok(!text(t).includes('OTHER_SECRET'));assert.match(text(t),/Own work/);assert.match(text(t),/نقش سازمانی هنوز تخصیص/);assert.ok(!nodes(t).some(n=>n.type===leaves.PersonalHome));assert.ok(calls.every(c=>!c.options.method));
 for(const [title,target]of [['منتظر اقدام',''],['پیام‌ها','inbox'],['ارسالی‌ها','sent'],['یادآورها','personal-reminders']]){const b=nodes(t).find(n=>n.type==='button'&&text(n)===title);assert.ok(b);b.props.onClick();assert.deepEqual(navigate.pop(),['tasks',target]);}
 t=await mount(()=>EmployeeHome({user,apps:[...apps,{key:'warehouse',title:'انبار',icon:leaf('icon')}],onNavigate:go}));const jobs=nodes(t).find(n=>n.type===leaves.PersonalHome);assert.deepEqual(jobs.props.apps.map(a=>a.key),['warehouse']);assert.ok(nodes(t).some(n=>n.type===leaves.RoleTaskTools));
 const hrUser={...user,assignedProfileIds:['personnel-hr'],permissions:{...user.permissions,personnelRoles:['hr'],manualPrograms:[]}};
 t=await mount(()=>EmployeeHome({user:hrUser,apps,onNavigate:go}));let hrWork=nodes(t).find(n=>n.type===leaves.PersonalHome);assert.deepEqual(hrWork.props.apps.map(a=>[a.key,a.shortTitle]),[['personnel','امور اداری و پرسنلی']]);hrWork.props.onNavigate('personnel');assert.deepEqual(navigate.pop(),['personnel','hr-admin:']);assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2,'personal services stay separate');
 const hrWorkspace={id:'personnel-hr',title:'مسئول اداری',group:'اداری و اموال',programs:['personnel'],links:[{title:'پرسنل، مدارک و قراردادها',section:'personnel',target:'hr-admin:'}]};
 const assetWorkspace={id:'custodian',title:'اموال‌دار',group:'اداری و اموال',programs:['assets'],links:[{title:'مدیریت اموال، تحویل و پیگیری',section:'assets'}]};
 const assigned={...hrUser,assignedWorkspaces:[hrWorkspace]};
 t=await mount(()=>EmployeeHome({user:assigned,apps,onNavigate:go}));assert.equal(nodes(t).find(n=>n.type===leaves.RoleTestingPanel).props.assigned.profile.id,'personnel-hr');
 assert.ok(calls.some(c=>c.url==='/api/tasks?workspace=personnel-hr'));
 nodes(t).find(n=>n.type==='button'&&text(n)==='بازگشت به خانهٔ من').props.onClick();t=render();assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2);
 const multi={...assigned,assignedWorkspaces:[hrWorkspace,assetWorkspace]};
 t=await mount(()=>EmployeeHome({user:multi,apps,onNavigate:go}));assert.equal(nodes(t).filter(n=>n.props.className==='employee-workspace-tile').length,2);assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2);
 nodes(t).find(n=>n.type==='button'&&text(n)==='مسئول اداریاداری و اموال').props.onClick();t=render();assert.ok(!nodes(t).some(n=>n.props.className==='employee-home-card'),'role page has no duplicate cartable/personnel tiles');assert.ok(!nodes(t).some(n=>n.props.className==='employee-home-summary'));assert.equal(nodes(t).find(n=>n.type===leaves.RoleTestingPanel).props.assigned.profile.id,'personnel-hr');
 nodes(t).find(n=>n.type==='button'&&text(n)==='بازگشت به خانهٔ من').props.onClick();t=render();assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2);
 const stores=['قطعات','بسته‌بندی'].map((name,index)=>({id:'warehouse-role:store'+index,profileId:'central-store',title:'مسئول انبار '+name,group:'انبار',warehouse:{id:'store'+index,name},programs:['warehouse'],links:[],menus:[{id:'stock',links:[{section:'warehouse',target:'stock'}]}]}));
 const keeper={...user,assignedWorkspaces:stores};
 for(const store of stores)replies['/api/tasks?workspace='+encodeURIComponent(store.id)]={accountId:user.userId,memberId:'me',tasks:[{id:store.id,assignee:'me',state:'open',data:{title:store.title}}]};
 t=await mount(()=>EmployeeHome({user:keeper,apps,onNavigate:go,onWarehouseMenuChange(){}}));
 assert.equal(nodes(t).filter(n=>n.props.className==='employee-workspace-tile').length,2);
 for(const store of stores){
  nodes(render()).find(n=>n.type==='button'&&text(n).startsWith(store.title)).props.onClick();
  render();effects.splice(0).forEach(f=>f());await idle();
  const home=nodes(render()).find(n=>n.type===leaves.RoleTestingPanel);
  assert.equal(home.props.targetId,'central-store');
  assert.equal(home.props.assigned.profile.title,store.title);
  assert.equal(home.props.assigned.tasks[0].title,store.title);
  assert.ok(home.props.centralWarehouseTools.props.assigned);
  assert.ok(calls.some(c=>c.url==='/api/tasks?workspace='+encodeURIComponent(store.id)));
  home.props.assigned.exit();
 }
 // Controlled selection persists across forms, but never crosses accounts or removed bindings.
 t=await mount(()=>EmployeeHome({user:multi,apps,onNavigate:go,workspace:{accountId:multi.userId,id:'custodian'},onWorkspaceChange:()=>{}}));assert.equal(nodes(t).find(n=>n.type===leaves.RoleTestingPanel).props.assigned.profile.id,'custodian');assert.ok(calls.some(c=>c.url==='/api/tasks?workspace=custodian'));assert.ok(!nodes(t).some(n=>n.props.className==='employee-home-card'));
 cursor=0;t=EmployeeHome({user:{...multi,userId:'local:someone-else'},apps,onNavigate:go,workspace:{accountId:multi.userId,id:'custodian'},onWorkspaceChange:()=>{}});assert.equal(nodes(t).filter(n=>n.props.className==='employee-home-card').length,2);assert.ok(!text(t).includes('مدیریت اموال، تحویل و پیگیری'));
 cursor=0;t=EmployeeHome({user:{...user,assignedProfileIds:['personnel-hr']},apps,onNavigate:go});assert.ok(!nodes(t).some(n=>n.type===leaves.PersonalHome),'metadata cannot grant HR launcher after role removal');
 for(const role of ['payroll','approver','finance','treasury','executive_viewer','reporter'])assert.equal(personnelWorkEntry({...user,permissions:{...user.permissions,personnelRoles:[role]}}).target,'management:');
 assert.equal(personnelWorkEntry({...hrUser,permissions:{...hrUser.permissions,salesAgentId:'external'}}),null);assert.equal(personnelWorkEntry(user),null);
 replies['/api/tasks']={accountId:'local:other',memberId:'other',tasks:[{id:'secret',assignee:'other',state:'open',data:{title:'OTHER_SECRET'}}]};t=await mount(()=>EmployeeHome({user,apps,onNavigate:go}));assert.match(text(t),/حساب ورود تغییر کرده/);assert.ok(!text(t).includes('OTHER_SECRET'));
 for(const value of ['personal_documents','personal_payroll','personal_requests','personal_assets']){
  t=PersonnelNavigation({value,onChange:v=>navigate.push(v),contact:true,onTrack:()=>go('tasks','sent')});assert.equal(nodes(t).filter(n=>n.type==='button'&&n.props.className?.startsWith('employee-personnel-group')).length,4);assert.ok(!text(t).includes('حکم'));assert.ok(!nodes(t).some(n=>n.type==='button'&&/حکم/.test(text(n))));
 }
 t=PersonnelNavigation({value:'personal_payroll',onChange:v=>navigate.push(v),contact:true});assert.deepEqual(nodes(t).filter(n=>n.type==='button'&&'aria-pressed'in n.props).map(n=>text(n)),['فیش‌های حقوقی','کارکرد و تردد']);
 t=PersonnelRequestPicker({onChange:v=>navigate.push(v)});
 assert.ok(nodes(t).some(n=>n.type==='button'&&text(n)==='تغییر وضعیت خانوادگی'));
 nodes(t).find(n=>n.type==='button'&&text(n)==='وام').props.onClick();assert.equal(navigate.pop(),'personal_loan');
 replies['/api/personnel']={accountId:user.userId,me:'me',members:[],records:[{id:'own-request',type:'hr_request',created:'2026-11-21',data:{memberId:'me',title:'My leave',state:'manager',kind:'leave'}},{id:'other',type:'hr_request',data:{memberId:'other',title:'OTHER_PRIVATE_REQUEST'}}]};
 t=await mount(()=>PersonalRequestsList({accountId:user.userId,onNavigate:go}));assert.match(text(t),/My leave/);assert.ok(!text(t).includes('OTHER_PRIVATE_REQUEST'));nodes(t).find(n=>n.type==='button'&&text(n)==='جزئیات، مدارک و پاسخ‌ها').props.onClick();assert.deepEqual(navigate.pop(),['personnel','own-request']);assert.ok(calls.every(c=>!c.options.method));cursor=0;t=PersonalRequestsList({accountId:'local:changed',onNavigate:go});assert.ok(!text(t).includes('My leave'),'account change cannot flash the old personal request');
 console.log('PASS employee self-service: two home cards, allowed work apps, no duplicate development/reminder tiles, live read-only summary, account isolation, four personnel groups without rulings, request routing and own-only cartable tracking');
})().catch(e=>{console.error(e);process.exitCode=1});
