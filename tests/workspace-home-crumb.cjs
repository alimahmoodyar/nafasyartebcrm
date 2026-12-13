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
