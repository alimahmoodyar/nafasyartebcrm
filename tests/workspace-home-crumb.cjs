const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app/company-workspace.tsx'), 'utf8');
const page = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const handlers = [];
let homeButton;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && ['goHome', 'goBack', 'resetPageNavigation', 'navigate'].includes(node.name?.text)) handlers.push(node.getText(page));
  if (ts.isJsxElement(node) && node.openingElement.getText(page).includes('workspace-crumb-link') && node.openingElement.getText(page).includes('onClick={goHome}')) homeButton = node;
  ts.forEachChild(node, visit);
}
visit(page);
assert.match(homeButton.getText(page), /onClick=\{goHome\}/);
assert.match(homeButton.getText(page), /className="workspace-crumb-link"[^>]*>خانه<\/button>/);
handlers.push('const changingPreview={current:false};');
const script = ts.transpile(handlers.join('\n') + '\ngoHome();');
for (const [tab, identity, destination, target] of [
  ['warehouse', {userId:'employee'}, 'home', ''],
  ['home', {userId:'multi-role'}, 'home', ''],
  ['users', {isAdmin:true}, 'home', ''],
  ['warehouse', {profileReview:{id:'central-store'}}, 'role-testing', 'central-store']
]) {
  const state = {};
  const context = {tab,identity,selectedRole:identity.profileReview,workTarget:'',warehouseRoleWorkspace:false,warehouseRolePage:false,warehouseHistory:{current:[]},navigationHistory:{current:[{section:'home',target:''},{section:'warehouse',target:'stock'}]},visibleSections:[],
    sectionDestination:(user,section,target)=>({section,target}),window:{dispatchEvent(){}},CustomEvent:class {}};
  for (const key of ['HospitalCartableRestore','Tab','WorkTarget','EmployeeWorkspace','WarehouseMenu','AssistantWorkspace','Selected','Form','BreadcrumbSegments','Query','Filter','BatchScanPage']) {
    context['set'+key] = value => { state[key] = typeof value === 'function' ? value(null) : value; };
  }
  vm.runInNewContext(script, context);
  assert.equal(state.Tab,destination);
  assert.equal(state.WorkTarget,target);
  assert.equal(state.WarehouseMenu,'');
  assert.equal(state.EmployeeWorkspace,null);
  assert.equal(context.navigationHistory.current.length,0);
  assert.equal(state.BreadcrumbSegments.length,0);
}
console.log('PASS: shared home button, nested warehouse, employee home, admin and role preview');

const centralScript = ts.transpile(handlers.join('\n'));
for (const [origin, identity, homeTarget] of [
  ['home', {userId:'warehouse-user'}, ''],
  ['home', {userId:'line-warehouse-user'}, ''],
  ['role-testing', {userId:'manager',profileReview:{id:'line-store'}}, 'line-store'],
  ['role-testing', {userId:'manager',profileReview:{id:'central-store'}}, 'central-store']
]) {
  for (const menu of ['stock','operations','supply','dispatch','returns','counts','']) {
    const context = {
      tab:origin,workTarget:homeTarget,identity,centralWorkspace:true,warehouseRoleWorkspace:true,warehouseRolePage:false,warehouseMenu:menu,
      warehouseHistory:{current:[]},navigationHistory:{current:[]},visibleSections:[{key:'warehouse'},{key:'routine-production'}],
      sectionDestination:(_user,section,target)=>({section,target}),window:{dispatchEvent(){}},CustomEvent:class {}
    };
    context.setTab=value=>{context.tab=value;context.warehouseRolePage=!['home','role-testing'].includes(value)};
    context.setWorkTarget=value=>{context.workTarget=value};
    context.setWarehouseMenu=value=>{context.warehouseMenu=value};
    for (const key of ['HospitalCartableRestore','AssistantWorkspace','BreadcrumbSegments','Query','Filter','BatchScanPage']) context['set'+key]=()=>{};
    vm.createContext(context);
    vm.runInContext(centralScript,context);
    vm.runInContext('navigate("warehouse","first");navigate("warehouse","nested");navigate("routine-production","count");',context);
    context.goBack();
    assert.equal(context.tab,'warehouse');
    assert.equal(context.workTarget,'nested');
    context.goBack();
    assert.equal(context.workTarget,'first');
    context.goBack();
    assert.equal(context.tab,origin);
    assert.equal(context.workTarget,homeTarget);
    assert.equal(context.warehouseMenu,menu);
    if(menu){context.goBack();assert.equal(context.warehouseMenu,'')}
    assert.equal(context.navigationHistory.current.length,0);
  }
}
console.log('PASS: warehouse Back restores exact screen and home menu for both warehouse roles');

for (const identity of [{userId:'foreign-user'}, {isAdmin:true,profileReview:{id:'foreign'}}]) {
  for (const target of ['', 'inbox', 'role-tools:inbox-workflow']) {
    const context = {
      tab:'tasks',workTarget:target,identity,foreignWorkspace:true,warehouseRoleWorkspace:false,
      warehouseRolePage:false,centralWorkspace:false,navigationHistory:{current:[]},
      visibleSections:[{key:'tasks'},{key:'sourcing'}],
      sectionDestination:(_user,section,target)=>({section,target}),window:{dispatchEvent(){}},CustomEvent:class {}
    };
    context.setTab=value=>{context.tab=value};
    context.setWorkTarget=value=>{context.workTarget=value};
    for (const key of ['HospitalCartableRestore','AssistantWorkspace','BreadcrumbSegments','Query','Filter','BatchScanPage']) context['set'+key]=()=>{};
    vm.runInNewContext(centralScript,context);
    assert.equal(context.navigate('sourcing','foreign:CASE-EXAMPLE'),true);
    context.goBack();
    assert.deepEqual([context.tab,context.workTarget],['tasks',target]);
  }
}
console.log('PASS: Back from a foreign purchase restores the originating cartable view for the assigned user and role preview');

for (const [origin, identity, target] of [
  ['home', {userId:'sales'}, ''],
  ['home', {isAdmin:true}, ''],
  ['role-testing', {isAdmin:true,profileReview:{id:'home-sales'}}, 'home-sales']
]) {
  const context = {
    tab:origin,workTarget:target,identity,warehouseRoleWorkspace:false,warehouseRolePage:false,
    centralWorkspace:false,selectedRole:null,navigationHistory:{current:[]},
    visibleSections:[{key:'sales'},{key:'tasks'}],
    sectionDestination:(_user,section,target)=>({section,target}),window:{dispatchEvent(){}},CustomEvent:class {}
  };
  context.setTab=value=>{context.tab=value};
  context.setWorkTarget=value=>{context.workTarget=value};
  for(const key of ['HospitalCartableRestore','AssistantWorkspace','BreadcrumbSegments','Query','Filter','BatchScanPage']) context['set'+key]=()=>{};
  vm.runInNewContext(centralScript,context);
  context.navigate('sales','sales-view:profiles');
  context.navigate('sales','sales-view:orders');
  context.navigate('tasks','inbox');
  for(const expected of [['sales','sales-view:orders'],['sales','sales-view:profiles'],[origin,target]]){
    context.goBack();
    assert.deepEqual([context.tab,context.workTarget],expected);
  }
}
console.log('PASS: sales, administrator and role preview restore visited destinations in reverse order');


// Passive session checks and full workspace loads share a generation.
(async()=>{
 const start=source.indexOf(' useEffect(()=>{\n  let pending:AbortController',source.indexOf('async function loadWorkspace('));
 const end=source.indexOf('\n },[]);',start);
 assert.ok(start>0&&end>start);
 const compile=code=>ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const doc=new EventTarget(),win=new EventTarget(),navigator={onLine:true};
 let cleanup,tick,expire,finish,signal,calls=0,loaded=0,loading=true;
 const user={userId:'keeper',permissions:{},profileReview:{id:'line-store',warehouseId:'parand'}};
 const principal={current:user},sessionRequest={current:4};
 Object.assign(win,{setInterval(fn){tick=fn},clearInterval(){},setTimeout(fn){expire=fn},clearTimeout(){}});
 const context={window:win,document:doc,navigator,AbortController,sessionRequest,principal,
  useEffect:fn=>{cleanup=fn()},changingPreview:{current:false},
  setIdentity:v=>principal.current=v,setLive(){},setLoading:v=>loading=v,
  loadWorkspace:v=>{loaded++;principal.current=v;sessionRequest.current++},
  fetch:(_,options)=>new Promise((resolve,reject)=>{
   calls++;signal=options.signal;signal.addEventListener('abort',()=>reject(signal.reason));finish=resolve;
  })};
 vm.runInNewContext(compile(source.slice(start,end+8)),context);
 let result=tick();win.dispatchEvent(new Event('focus'));assert.equal(calls,1);
 finish(Response.json(user));await result;assert.equal(sessionRequest.current,4);assert.ok(loading);
 result=tick();finish(new Response('',{status:503}));await result;assert.equal(principal.current.userId,'keeper');
 result=tick();expire();await result;assert.ok(signal.aborted);
 result=tick();sessionRequest.current++;finish(new Response('',{status:401}));await result;
 assert.equal(principal.current.userId,'keeper');
 result=tick();finish(Response.json({...user,profileReview:{id:'line-store',warehouseId:'other'}}));await result;
 assert.equal(loaded,1);
 navigator.onLine=false;const prior=calls;await tick();assert.equal(calls,prior);
 navigator.onLine=true;win.dispatchEvent(new Event('online'));assert.equal(calls,prior+1);
 finish(new Response('',{status:403}));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(principal.current,null);assert.equal(loading,false);
 cleanup();win.dispatchEvent(new Event('online'));assert.equal(calls,prior+1);
 const lib={};let status=503;
 vm.runInNewContext(compile(fs.readFileSync(path.join(__dirname,'../lib/read-session.ts'),'utf8')),
  {exports:lib,fetch:async()=>Response.json({error:'test'},{status})});
 await assert.rejects(lib.readSession(),e=>!(e instanceof lib.SessionResponseError));
 status=401;await assert.rejects(lib.readSession(),lib.SessionResponseError);
 console.log('PASS session wake, timeout, role switch, offline recovery and confirmed expiry');
})().catch(error=>{console.error(error);process.exitCode=1});

const switches=[];
ts.forEachChild(page,function collect(node){
 if(ts.isFunctionDeclaration(node)&&['changePreview','leavePreview'].includes(node.name?.text))switches.push(node.getText(page));
 ts.forEachChild(node,collect);
});
(async()=>{
 for(const role of ['home-sales','central-store','sales-manager']){
  const admin={userId:'admin',isAdmin:true},preview={...admin,isAdmin:false,profileReview:{id:role}};
  let resolveExit,posts=0;
  const c={identity:preview,principal:{current:preview},sessionRequest:{current:0},tab:'role-testing',workTarget:role,
   warehouseRolePage:false,centralWorkspace:false,warehouseRoleWorkspace:false,selectedRole:null,
   navigationHistory:{current:[{section:'role-testing',target:'other-role'}]},warehouseHistory:{current:[{section:'warehouse',target:'old'}]},
   postRolePreview:id=>{assert.equal(id,'');posts++;return new Promise(done=>resolveExit=done)},
   readSession:async()=>admin,loadWorkspace:a=>{c.identity=a;c.principal.current=a},setMessage:m=>c.warning=m,
   sectionDestination:(_,section,target)=>({section,target}),window:{dispatchEvent(){}},CustomEvent:class{}};
  for(const key of ['HospitalCartableRestore','Tab','WorkTarget','EmployeeWorkspace','WarehouseMenu','AssistantWorkspace','Selected','Form','BreadcrumbSegments','Query','Filter','BatchScanPage','RestoredRoute','Loading'])
   c['set'+key]=v=>{c[key[0].toLowerCase()+key.slice(1)]=v};
  vm.runInNewContext(centralScript+'\n'+ts.transpile(switches.join('\n')),c);
  c.goBack();c.goBack();
  assert.equal(posts,1);assert.equal(c.navigate('home'),false);assert.equal(c.workTarget,role);
  resolveExit();await new Promise(r=>setImmediate(r));
  assert.deepEqual([c.tab,c.workTarget,c.navigationHistory.current.length,c.warehouseHistory.current.length],['role-testing','',0,0]);
  c.goBack();assert.equal(c.tab,'home');assert.equal(posts,1);
  c.identity=c.principal.current=preview;c.tab='role-testing';c.workTarget=role;
  c.readSession=async()=>preview;
  const failed=c.changePreview('','','home');resolveExit();await assert.rejects(failed);
  assert.equal(c.workTarget,role);
  c.readSession=async()=>admin;
  const direct=c.changePreview('','','home');resolveExit();await direct;
  assert.deepEqual([c.tab,c.workTarget],['home','']);
 }
 console.log('PASS role exit, rapid back, failed session verification and direct admin home');
})().catch(e=>{console.error(e);process.exitCode=1});
