const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),leaves={};let slots=[],cursor=0,effects=[],response,inboxResponse,navigation=[],profileRequests=[];
const leaf=n=>leaves[n]||(leaves[n]=function Leaf(){}),react={...React,useMemo:fn=>fn(),useId:()=>String(cursor++),useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>n==='react'?react:n==='react/jsx-runtime'?require(n):n==='@/lib/cartable-view'?load('lib/cartable-view.ts'):n==='@/lib/cartable-url'?load('lib/cartable-url.ts'):new Proxy({},{get:(_,key)=>leaf(key)}),fetch:async(url,options)=>{profileRequests.push({url,options});return {ok:true,headers:{get:()=>null},json:async()=>url.startsWith('/api/inbox')?inboxResponse:response}},crypto:globalThis.crypto,Date,Intl,console,window:{addEventListener(){},removeEventListener(){},dispatchEvent(){}},Event,CustomEvent:class{},AbortController,document:{hidden:false,addEventListener(){},removeEventListener(){}},setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout});return exports;}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
async function mount(render){slots=[];effects=[];render();for(let i=0;i<5;i++){for(const fn of effects.splice(0))fn();await new Promise(r=>setImmediate(r));render();}}
const navigate=(...args)=>navigation.push(args),{RoleTestingPanel:TestPanel}=load('components/trace/role-testing-panel.tsx'),RoleTestingPanel=props=>TestPanel({user:{userId:'fixture',permissions:{}},...props}),{TasksPanel}=load('components/trace/tasks-panel.tsx');
(async()=>{
for(const allowed of [true,false]){response={accountId:'fixture',memberId:'me',isAdmin:false,tasks:[],positionWork:[],notifications:[],definitions:[],ownPositions:[],canPurchaseServices:allowed};const direct=()=>{cursor=0;return TasksPanel({demo:false,onNavigate:navigate,targetId:'role-tools:purchase-services'})};await mount(direct);const frame=nodes(direct()).find(n=>n.type===leaves.CartableFrame);assert.equal(frame.props.tab,allowed?'purchase-services':'mine','Deep-linked authorized tool waits for capability loading; denied scope returns to the cartable');assert.equal(nodes(direct()).some(n=>n.type===leaves.PurchaseServicesPanel),allowed);}
response={activeProfile:'personnel-hr',profile:{id:'personnel-hr',title:'مسئول اداری',operational:true,links:[],gaps:[]},work:[],unverified:[]};const renderHR=()=>{cursor=0;return RoleTestingPanel({targetId:'personnel-hr',onNavigate:navigate,onProfile(){}})};await mount(renderHR);const hr=nodes(renderHR()).find(n=>n.type===leaves.PersonnelAdminPanel);assert.ok(hr,'Administrative role opens the existing HR home');assert.equal(hr.props.onNavigate,navigate,'Role home retains the shared application navigation');hr.props.onNavigate('tasks');assert.deepEqual(navigation.pop(),['tasks']);
const driver={id:'driver',title:'راننده تدارکات',operational:true,missionScope:true,links:[],gaps:[]};
response={profiles:[driver]};const renderDrivers=()=>{cursor=0;return RoleTestingPanel({onNavigate:navigate,onProfile(){}})};await mount(renderDrivers);profileRequests=[];nodes(renderDrivers()).find(n=>n.type==='button'&&text(n).includes(driver.title)).props.onClick();await new Promise(r=>setImmediate(r));assert.equal(profileRequests[0].options.method,'POST');assert.equal(JSON.parse(profileRequests[0].options.body).buyerId,'');assert.ok(!text(renderDrivers()).includes('ورود بدون مأموریت'));
response={activeProfile:'driver',profile:driver,work:[],unverified:[],buyerChoices:[{id:'mission-1',name:'Mission 1'}]};const renderDriver=()=>{cursor=0;return RoleTestingPanel({targetId:'driver',onNavigate:navigate,onProfile(){}})};await mount(renderDriver);assert.ok(nodes(renderDriver()).some(n=>n.type===leaves.DriverDashboard),'Driver opens unified operational dashboard');assert.ok(!text(renderDriver()).includes('انتخاب مأموریت برای بررسی'));assert.ok(!text(renderDriver()).includes('جایگاه مستقل از شخص'));

for(const operational of [true,false]){response={activeProfile:'central-store',profile:{id:'central-store',title:'مسئول انبار مرکزی',operational,links:[],gaps:[]},work:[{id:'shelf',title:'جانمایی'}],unverified:[]};const render=()=>{cursor=0;return RoleTestingPanel({targetId:'central-store',onNavigate:navigate,onProfile(){}})};await mount(render);const shell=render();assert.equal(shell.type,leaves.OperationalRoleHome);const tree=load('components/trace/line-manager-home.tsx').OperationalRoleHome(shell.props);assert.ok(text(tree).includes('جانمایی'));const button=nodes(tree).find(n=>n.type==='button'&&text(n)==='مشاهده همهٔ کارها');assert.ok(button);button.props.onClick();assert.deepEqual(navigation.pop(),['tasks']);const mailbox=nodes(tree).find(n=>n.type==='button'&&text(n)==='صندوق پیام آزمایشی');assert.equal(mailbox,undefined,'Direct messages are accessed from the shared cartable');assert.equal(nodes(tree).filter(n=>n.type==='h3'&&text(n).includes('کارتابل فرایندی')).length,0,'One shared cartable, no parallel task list');}

for(const roleId of ['home-service-customer-support','home-service-technician']){response={activeProfile:roleId,profile:{id:roleId,title:'خدمات دفتر',operational:true,workflowRoles:[],links:[],gaps:[]},work:[],unverified:[]};const officeDashboard=React.createElement(leaf('ServiceOfficeWorkspace'),{}),render=()=>{cursor=0;return RoleTestingPanel({targetId:roleId,onNavigate:navigate,onProfile(){},officeServiceDashboard:officeDashboard})};await mount(render);assert.ok(nodes(render()).some(n=>n.type===leaves.ServiceOfficeWorkspace));assert.ok(!text(render()).includes('فیش حقوقی'));}


const internalService={id:'home-service',title:'کارشناس خدمات پس از فروش خانگی (مسئول نمایندگی‌ها)',operational:true,links:[],gaps:[]};
response={activeProfile:internalService.id,profile:internalService,work:[],unverified:[]};
const renderInternalService=()=>{cursor=0;return RoleTestingPanel({targetId:internalService.id,onNavigate:navigate,onProfile(){}})};await mount(renderInternalService);assert.ok(nodes(renderInternalService()).some(n=>n.type===leaves.ServiceExpertDashboard),'Coordinator opens scan-first dashboard');assert.ok(!text(renderInternalService()).includes('انتخاب / تغییر نمایندگی آزمایشی'));
const serviceRep={id:'home-service-representative',title:'نماینده خدمات پس از فروش خانگی',operational:true,buyerScope:'optional',serviceScope:true,links:[{title:'سفارش قطعه',section:'after-sales',target:'service-parts:'},{title:'قرارداد و تمدید',section:'after-sales',target:'service-contract:'}],gaps:[]};
response={activeProfile:serviceRep.id,profile:serviceRep,work:[],unverified:[],buyerId:'training-service-agent-1'};
const renderServiceRep=()=>{cursor=0;return RoleTestingPanel({targetId:serviceRep.id,onNavigate:navigate,onProfile(){}})};await mount(renderServiceRep);
assert.ok(!nodes(renderServiceRep()).some(n=>n.type==='select'),'No agency selector for role-only preview');
assert.ok(!text(renderServiceRep()).includes('بدون انتخاب نمایندگی'));
for(const item of serviceRep.links){const button=nodes(renderServiceRep()).find(n=>n.type==='button'&&text(n).startsWith(item.title));assert.equal(button.props.disabled,false);button.props.onClick();assert.deepEqual(navigation.pop(),[item.section,item.target]);}
assert.equal(nodes(renderServiceRep()).find(n=>n.type==='button'&&text(n).startsWith('کارتابل')).props.disabled,false);

const hospital={id:'hospital-sales',title:'کارشناس فروش بیمارستانی',operational:true,buyerScope:'optional',links:[],gaps:[]};
response={profiles:[hospital]};const renderCatalog=()=>{cursor=0;return RoleTestingPanel({onNavigate:navigate,onProfile(){}})};await mount(renderCatalog);
profileRequests=[];nodes(renderCatalog()).find(n=>n.type==='button'&&text(n).includes(hospital.title)).props.onClick();await new Promise(r=>setImmediate(r));
assert.equal(profileRequests[0].options.method,'POST','Opening a role with optional buyer scope enters it directly');
assert.equal(JSON.parse(profileRequests[0].options.body).buyerId,'');
assert.deepEqual(navigation.pop(),['role-testing','hospital-sales']);
response={activeProfile:hospital.id,profile:hospital,work:[],unverified:[],buyerChoices:[{id:'buyer',name:'بیمارستان نمونه'}]};
const renderHospital=()=>{cursor=0;return RoleTestingPanel({targetId:hospital.id,onNavigate:navigate,onProfile(){}})};await mount(renderHospital);
assert.ok(nodes(renderHospital()).some(n=>n.type==='button'&&text(n).startsWith('کارتابل')));
nodes(renderHospital()).find(n=>n.type==='button'&&text(n)==='انتخاب پرونده خریدار').props.onClick();await new Promise(r=>setImmediate(r));
assert.ok(nodes(renderHospital()).some(n=>n.type==='option'&&n.props.value==='buyer'));
const home={...hospital,id:'home-sales',title:'کارشناس فروش خانگی'};
response={activeProfile:home.id,profile:home,work:[],unverified:[],buyerChoices:[{id:'sepehr',name:'نمایندگی آزمایشی سپهر'}]};
const renderHome=()=>{cursor=0;return RoleTestingPanel({targetId:home.id,onNavigate:navigate,onProfile(){}})};
await mount(renderHome);
assert.ok(!nodes(renderHome()).some(n=>n.type==='select'),'Home sales opens directly');
const homeHeader=nodes(renderHome()).find(n=>n.type===leaves.HomeSalesDashboard).props.headerActions;
assert.equal(text(homeHeader),'انتخاب پرونده برای آزمون');
homeHeader.props.onClick();
await new Promise(r=>setImmediate(r));
nodes(renderHome()).find(n=>n.type==='select').props.onChange({target:{value:'sepehr'}});
profileRequests=[];
nodes(renderHome()).find(n=>n.type==='button'&&text(n)==='ورود به پروفایل').props.onClick();
await new Promise(r=>setImmediate(r));
assert.equal(JSON.parse(profileRequests[0].options.body).buyerId,'sepehr');
// A stale history destination must not silently set a new role cookie.
profileRequests=[];response={activeProfile:'',profile:hospital,work:[]};
await mount(()=>{cursor=0;return RoleTestingPanel({targetId:hospital.id,onNavigate:navigate,onProfile(){}})});
assert.ok(profileRequests.some(r=>!r.options?.method||r.options.method==='GET'));
assert.ok(!profileRequests.some(r=>r.options?.method==='POST'));
// Layout back can reach the role catalog while the server still has the previous role cookie.
for(const activeProfile of ['home-sales','central-store']){
 response={profiles:[hospital],activeProfile};
 const roles=[];
 const renderExitedCatalog=()=>{cursor=0;return RoleTestingPanel({onNavigate:navigate,onProfile:p=>roles.push(p)})};
 await mount(renderExitedCatalog);
 const writes=profileRequests.filter(r=>r.options?.method==='POST').map(r=>JSON.parse(r.options.body));
 assert.equal(writes.at(-1)?.mode,'exit_profile');
 assert.equal(roles.at(-1),null);
 assert.deepEqual(navigation.pop(),['role-testing','']);
 assert.ok(nodes(renderExitedCatalog()).some(n=>n.type==='button'&&text(n).includes(hospital.title)));
}
const representative={id:'sales-representative',title:'نماینده فروش',operational:true,buyerScope:'required',links:[{title:'ثبت درخواست خرید',section:'sales',target:'rep-new-order'},{title:'پیگیری ارسال و دریافت',section:'transport',target:'rep-shipments'}],gaps:[]};
response={profiles:[representative]};await mount(renderCatalog);
profileRequests=[];nodes(renderCatalog()).find(n=>n.type==='button'&&text(n).includes(representative.title)).props.onClick();await new Promise(r=>setImmediate(r));
assert.equal(profileRequests[0].options.method,'POST');
assert.equal(JSON.parse(profileRequests[0].options.body).buyerId,'');
assert.deepEqual(navigation.pop(),['role-testing','sales-representative']);
response={activeProfile:representative.id,profile:representative,work:[],unverified:[],sample:true};
const renderRepresentative=()=>{cursor=0;return RoleTestingPanel({targetId:representative.id,onNavigate:navigate,onProfile(){}})};
await mount(renderRepresentative);
assert.ok(!nodes(renderRepresentative()).some(n=>n.type==='select'));
assert.equal(nodes(renderRepresentative()).find(n=>n.type==='button'&&text(n).startsWith('کارتابل')).props.disabled,false);
assert.ok(!nodes(renderRepresentative()).some(n=>n.type==='button'&&text(n)==='ورود به پروفایل'));
for(const item of representative.links){
 const button=nodes(renderRepresentative()).find(n=>n.type==='button'&&text(n)===item.title);
 assert.ok(button);
 button.props.onClick();
 assert.deepEqual(navigation.pop(),[item.section,item.target]);
}
response={profileReview:{id:'central-store',title:'مسئول انبار مرکزی'},positionWork:[],pendingQuality:2,tasks:[],notifications:[],definitions:[],ownPositions:[],isAdmin:false};const render=()=>{cursor=0;return TasksPanel({demo:false,onNavigate:navigate})};await mount(render);assert.ok(nodes(render()).find(n=>n.type===leaves.CartableRows).props.emptyMessage.includes('پس از تأیید، کار جانمایی همین‌جا ظاهر می‌شود'));assert.equal(nodes(render()).find(n=>n.type===leaves.CartableFrame).props.tab,'mine');
response={...response,positionWork:[{id:'shelf',title:'جانمایی محموله تأییدشده',section:'warehouse',target:'specific-receipt'}],pendingQuality:0};await mount(render);const work=nodes(render()).find(n=>n.type===leaves.CartableRows);assert.ok(work);work.props.onOpen(work.props.rows[0]);assert.deepEqual(navigation.pop(),['warehouse','specific-receipt']);assert.ok(!text(render()).includes('تعیین و برنامه‌ها را فعال کنید'));
const renderInbox=()=>{cursor=0;return TasksPanel({demo:false,onNavigate:navigate,targetId:'inbox'})};
await mount(renderInbox);
assert.equal(nodes(renderInbox()).find(n=>n.type===leaves.CartableFrame).props.tab,'inbox','Direct navigation opens the inbox tab for the role profile');
assert.ok(nodes(renderInbox()).some(n=>n.type===leaves.DirectMessages));
const {TaskNotifier}=load('components/trace/task-notifier.tsx');
const scope={id:'home-sales'},callTarget='sales-view:calls:sample-buyer';
response={accountId:'admin',profileReview:scope,positionWork:[{title:'تماس دوره‌ای',section:'sales',target:callTarget}],tasks:[]};
inboxResponse={accountId:'admin',me:'@profile:home-sales',threads:[{kind:'message',recipientType:'person',isRecipient:true,unread:true}]};
const renderNotice=()=>{cursor=0;return TaskNotifier({accountId:'admin',profile:scope,onOpen:navigate})};
await mount(renderNotice);
const noticeButtons=nodes(renderNotice()).filter(n=>n.type==='button');
assert.equal(noticeButtons.length,1);
noticeButtons[0].props.onClick();
assert.deepEqual(navigation.pop(),['sales',callTarget]);

const renderOtherNotice=()=>{cursor=0;return TaskNotifier({accountId:'admin',profile:{id:'central-store'},onOpen:navigate})};
await mount(renderOtherNotice);
assert.equal(renderOtherNotice(),null,'A different role cannot display the sales work or message count');
response={accountId:'bob',profileReview:null,positionWork:[],tasks:[],memberId:'bob'};
inboxResponse={accountId:'bob',me:'bob',threads:[{kind:'message',recipientType:'person',isRecipient:true,unread:true}]};
for(const workspace of ['personal','technical','custodian']){
 profileRequests=[];
 const renderAssignedNotice=()=>{cursor=0;return TaskNotifier({accountId:'bob',workspace,onOpen:navigate})};
 await mount(renderAssignedNotice);
 assert.equal(renderAssignedNotice(),null,'Unread direct messages belong on the messenger icon');
 assert.ok(profileRequests.some(r=>r.url==='/api/tasks?workspace='+workspace));
 assert.ok(!profileRequests.some(r=>r.url.startsWith('/api/inbox')));
}


// Root remounts its children when refreshed permissions change. It must already
// point at the selected role, or the catalog mount exits the selected cookie.
let routeDuringAccessRefresh;navigation=[];profileRequests=[];const selectedRole={id:'central-store',title:'مسئول انبار مرکزی',operational:true,links:[],gaps:[]};response={profiles:[selectedRole],centralWarehouseId:'central'};const renderSelection=()=>{cursor=0;return RoleTestingPanel({onNavigate:navigate,onProfile(){},onAccessChanged:async()=>{routeDuringAccessRefresh=navigation.at(-1);await Promise.resolve();}})};await mount(renderSelection);nodes(renderSelection()).find(n=>n.type==='button'&&text(n).includes(selectedRole.title)).props.onClick();await new Promise(r=>setImmediate(r));assert.deepEqual(routeDuringAccessRefresh,['role-testing','central-store'],'Access refresh/remount already sees selected role instead of a catalog that exits it');assert.equal(profileRequests.filter(x=>x.options?.body&&JSON.parse(x.options.body).mode==='exit_profile').length,0);
const selectedRequest=profileRequests.find(x=>x.options?.body&&JSON.parse(x.options.body).mode==='select_profile');
assert.equal(JSON.parse(selectedRequest.options.body).buyerId,'central');
console.log('PASS clear cartable entry for operational/personal profiles, no duplicate role queue, shared direct/process tabs, useful pending-QC empty state, exact domain task navigation.');
})().catch(e=>{console.error(e);process.exitCode=1});
