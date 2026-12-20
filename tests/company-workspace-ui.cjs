const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
const root=path.resolve(__dirname,'..'),leaves={};let slots=[],cursor=0,effects=[],calls=[],search='';
const leaf=name=>leaves[name]||(leaves[name]=function Leaf(){return null});
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;return slots[i]||(slots[i]={current:init})},useMemo:fn=>fn(),useCallback:fn=>fn,useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||!deps||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
const user={userId:'real-user',name:'Company user',username:'user',isAdmin:true,authType:'password',permissions:{read:['product','batch'],write:['product'],eventStages:[]}};
const nav=[{key:'product',title:'Products'},{key:'warehouse',title:'Warehouse'},{key:'device',title:'Devices'}];
const modules={
 '@/components/trace/activation-center':{ActivationCenter:leaf('ActivationCenter'),activationEntries:['activation-code','phone-activation','activation-history','activation-report','analytics'].map(id=>({id}))},
 '@/lib/hospital-import-review':{hospitalImportEnabled:true,hospitalImportTarget:'hospital-legacy-review'},
 '@/lib/daily-work-contract':{dailyWorkTitle:'کارکرد روزانه'},
 '@/lib/save-product-edit':{saveProductEdit:()=>{throw Error('Unexpected product edit')}},
 '@/lib/release-number':{releaseNumber:136},
 '@/lib/accounting-contract':{accountingRoles:()=>({})},
 '@/lib/device-pair-scope':{pairScopeKey:()=>'',pairWorkspaceAvailable:()=>false,pairRoleLabel:()=>''},
 '@/lib/workflow-scan-contract':{},'@/lib/role-profiles':{},
 '@/lib/permissions':{isUnscopedRepresentative:()=>false,internalWarehouseUser:()=>true},
 '@/lib/warehouse-workspace':{warehouseTarget:()=>''},'@/lib/incoming-qc-contract':{incomingQcCode:()=>''},
 '@/lib/sales-access':{salesManager:()=>false,salesStaff:()=>false},'@/lib/sales-manager-navigation':{salesEventEntry:()=>false},
 '@/lib/line-warehouse-home':{lineCustodySection:()=>null},'@/lib/central-warehouse-menu':{centralWarehouseMenus:()=>[]},'@/lib/hospital-role-home':{},

 '@/lib/finance-workspace':{financeHomeApps:a=>a,financeHomeAliases:()=>({})},
 '@/lib/manual-permissions-catalog':{manualPermissionSections:nav},
 '@/lib/navigation-access':{warehouseHomeApps:a=>a,warehouseHomeAliases:()=>({}),canOpenSection:()=>true,sectionDestination:(_u,section,target)=>({section,target}),workflowSectionTitle:(_u,_key,title)=>title},
 '@/lib/service-navigation':{serviceHomeApps:a=>a},'@/lib/financial-access':{financialAccess:()=>false},
 '@/lib/model':{names:{product:'Product',batch:'Batch',device:'Device'},fields:{product:[],batch:[],device:[]},editable:{product:[],device:[]},adminBatchEditable:[],label:r=>r.data.name||r.data.code,recordFields:()=>[],productProductionMode:()=> 'routine'},
 '@/lib/persian-date':{formatDate:s=>s,localDay:()=> '2026-11-03',calendarDisplay:x=>x},
 '@/lib/account-change':{notifyAccountChange:()=>{}},'@/lib/product-families':{productFamilyValues:()=>[]},
};
let sessionAuthorized=false;
let sessionStatus=200;const events={};
const win={setTimeout,clearTimeout,dispatchEvent(){},location:{get search(){return search},href:'http://localhost/',hostname:'localhost'},addEventListener(k,fn){events[k]=fn},removeEventListener(){},setInterval(){return 1},clearInterval(){}};
let now=Date.now();
class FixtureDate extends Date {static now(){return now}}
function loadTestModule(file,all=false){const pageExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:pageExports,require:n=>{
 if(n==='@/lib/workspace-session')return loadTestModule('lib/workspace-session.ts',true);
 if(n==='./release-number')return modules['@/lib/release-number'];
 if(n==='next/dynamic')return {default:()=>leaf('LazyWorkspace')};if(n==='@/lib/read-session')return {readSession:async()=>{calls.push({url:'/api/session',options:{}});if(!sessionAuthorized)throw Error('sign in');return user}};if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(modules[n])return modules[n];
 if(n.startsWith('@/components/')||n==='lucide-react')return new Proxy({},{get:(_,key)=>leaf(key)});
 throw Error('Company workspace must not import sample data or training transport: '+n);
},navigator:{onLine:true},window:win,location:win.location,document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}},fetch:async(url,options={})=>{calls.push({url,options});if(url==='/api/session'&&sessionStatus!==200)return {ok:false,headers:new Headers(),status:sessionStatus,json:async()=>({error:'failure'})};return {ok:true,headers:new Headers(),json:async()=>url==='/api/session'?user:{accountId:user.userId,records:[{id:'real-product',kind:'product',data:{name:'Real product'},created:'2026-11-03'}]}}},URLSearchParams,AbortController,Date:FixtureDate,Headers,Intl,Set,Map,console,URL,CustomEvent,Event,performance,Error});return all?pageExports:pageExports.default}
const Home=loadTestModule('app/page.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const render=fn=>{cursor=0;return fn()},tick=async()=>{effects.splice(0).forEach(f=>f());for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r))};
(async()=>{
 // Existing practice bookmarks stop before mounting a company session.
 search='?training=role-8';render(Home);await tick();let tree=render(Home);
 assert.equal(tree.type,'main');assert.ok(nodes(tree).some(n=>n.type==='a'&&n.props.href==='/'));assert.equal(calls.length,0);
 // Ordinary navigation fetches company records and contains neither old marker.
 slots=[];effects=[];search='';render(Home);await tick();
 const login=render(Home);assert.equal(login.type,leaf('LoginScreen'));assert.equal(login.props.checking,false);
 assert.equal(login.props.error,'sign in');assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/session');
 sessionAuthorized=true;await login.props.onLogin();const entry=render(Home);assert.equal(entry.type,leaf('LazyWorkspace'));const component=loadTestModule('app/company-workspace.tsx');const Workspace=()=>component(entry.props);slots=[];effects=[];
 tree=render(Workspace);await tick();tree=render(Workspace);await tick();tree=render(Workspace);
 for(const section of ['home','product','warehouse']){
  if(section!=='home'){nodes(tree).find(n=>n.type===leaf('Tabs')).props.onValueChange(section);tree=render(Workspace)}
  assert.ok(!/اطلاعات نمونه و آزمایش نقش‌ها|اطلاعات شرکت —|محیط نمونه/.test(text(tree)),section);
  assert.ok(!nodes(tree).some(n=>String(n.props.className||'').includes('workspace-mode')),section);
 }
 assert.equal(calls.filter(c=>c.url==='/api/session').length,2,'workspace uses the session checked at sign in');assert.ok(calls.some(c=>c.url==='/api/records'));assert.ok(calls.every(c=>!c.url.includes('/training')&&(!c.options.method||c.options.method==='GET'||(c.url==='/api/legacy-activations'&&JSON.parse(c.options.body).mode==='initialize-serials'))));
 // Opening a product passport is read-only even for an administrator with write access.
 user.permissions.read.push('device');user.permissions.write.push('device');
 nodes(tree).find(n=>n.type===leaf('Tabs')).props.onValueChange('product');tree=render(Workspace);
 nodes(tree).find(n=>n.type==='button'&&n.props.className==='link'&&text(n).includes('Real product')).props.onClick();tree=render(Workspace);
 let passport=nodes(tree).find(n=>n.type===leaf('Dialog')&&nodes(n).some(c=>c.type===leaf('ProductionPanel')));
 assert.ok(passport);assert.equal(nodes(passport).find(n=>n.type===leaf('ProductionPanel')).props.readOnly,true);assert.equal(nodes(passport).find(n=>n.type===leaf('QualityPanel')).props.write,false);assert.ok(!nodes(passport).some(n=>n.type==='form'));assert.ok(nodes(passport).some(n=>n.type==='button'&&text(n).startsWith('حذف')),'Admin sees the product deletion action');assert.ok(!text(passport).includes('ثبت راهنمای مرحله‌ای'));
 nodes(passport).find(n=>n.type==='button'&&text(n)==='ویرایش شناسنامه').props.onClick();tree=render(Workspace);
 let editor=nodes(tree).find(n=>n.type===leaf('Dialog')&&text(n).includes('ویرایش شناسنامه محصول'));
 assert.ok(editor,'Passport edit action opens the full editor, not a link back to the view');let nav=nodes(editor).find(n=>n.type===leaf('SubprogramNavigation'));assert.equal(nav.props.value,'basics');assert.deepEqual(Array.from(nav.props.items,item=>item[0]),['basics','photos','bom','quality']);assert.notEqual(nodes(editor).find(n=>n.type===leaf('ProductionPanel')).props.readOnly,true);assert.equal(nodes(editor).find(n=>n.type===leaf('ProductionPanel')).props.productId,'real-product');assert.equal(nodes(editor).find(n=>n.type===leaf('QualityPanel')).props.write,true);
 nav.props.onChange('photos');tree=render(Workspace);
 const gallery=nodes(tree).find(n=>n.type===leaf('ProductPhotoGallery'));
 assert.equal(gallery.props.productId,'real-product');assert.ok(gallery.props.write);
 nav.props.onChange('basics');tree=render(Workspace);editor=nodes(tree).find(n=>n.type===leaf('Dialog')&&text(n).includes('ویرایش شناسنامه محصول'));assert.equal(nodes(editor).find(n=>n.type==='div'&&nodes(n).some(c=>c.type==='form')&&n.props.hidden!==undefined).props.hidden,false,'Basic metadata form remains available in its own section');
 nodes(editor).find(n=>n.type===leaf('SubprogramNavigation')).props.onChange('quality');tree=render(Workspace);editor=nodes(tree).find(n=>n.type===leaf('Dialog')&&text(n).includes('ویرایش شناسنامه محصول'));assert.ok(nodes(editor).some(n=>n.type===leaf('ProductionPanel')),'Changing edit sections preserves the mounted BOM draft');assert.ok(!text(editor).includes('مواد، ورود اکسل و تاریخچه BOM محصول'),'No loop from edit back into the display-only passport');editor.props.onOpenChange(false);tree=render(Workspace);
 nodes(tree).find(n=>n.type==='button'&&text(n)==='ویرایش شناسنامه').props.onClick();tree=render(Workspace);editor=nodes(tree).find(n=>n.type===leaf('Dialog')&&text(n).includes('ویرایش شناسنامه محصول'));assert.ok(editor,'Catalog edit action uses the same editor');nodes(editor).find(n=>n.type==='button'&&text(n)==='راهنماهای عیب‌یابی این محصول').props.onClick();tree=render(Workspace);assert.ok(!nodes(tree).some(n=>n.type===leaf('Dialog')&&text(n).includes('ویرایش شناسنامه محصول')),'Opening the guide workspace closes the passport editor');nodes(tree).find(n=>n.type===leaf('Tabs')).props.onValueChange('product');tree=render(Workspace);
 user.isAdmin=false;user.permissions.write=[];nodes(tree).find(n=>n.type==='button'&&n.props.className==='link'&&text(n).includes('Real product')).props.onClick();tree=render(Workspace);passport=nodes(tree).find(n=>n.type===leaf('Dialog')&&nodes(n).some(c=>c.type===leaf('ProductionPanel')));assert.equal(nodes(passport).find(n=>n.type===leaf('ProductionPanel')).props.readOnly,true);assert.ok(!nodes(passport).some(n=>n.type==='button'&&text(n)==='ویرایش شناسنامه'),'Read-only account never receives edit action');assert.ok(!nodes(passport).some(n=>n.type==='button'&&text(n).startsWith('حذف')));passport.props.onOpenChange(false);user.isAdmin=true;user.permissions.write=['product','device'];tree=render(Workspace);
 nodes(tree).find(n=>n.type===leaf('Tabs')).props.onValueChange('device');tree=render(Workspace);
 const legacy=nodes(tree).find(n=>n.type==='details'&&nodes(n).some(c=>c.type==='summary'&&text(c)==='ثبت دستگاه‌های قبلی'));assert.ok(legacy);assert.ok(!legacy.props.open,'Historical entry is collapsed by default');
 const create=nodes(legacy).find(n=>n.type==='button'&&text(n)==='ثبت دستگاه قبلی');assert.ok(create);assert.ok(!nodes(tree).some(n=>n.type==='button'&&text(n)==='ثبت Device'),'No generic new-device toolbar or empty-list shortcut');
 create.props.onClick();tree=render(Workspace);assert.ok(nodes(tree).some(n=>n.type===leaf('DialogTitle')&&text(n)==='ثبت دستگاه قبلی'));
 nodes(tree).find(n=>n.type===leaf('Dialog')).props.onOpenChange(false);user.permissions.write=['product'];tree=render(Workspace);assert.ok(!nodes(tree).some(n=>n.type==='summary'&&text(n)==='ثبت دستگاه‌های قبلی'),'Read-only device users never receive the entry control');
 assert.ok(calls.every(c=>!c.options.method||c.options.method==='GET'||(c.url==='/api/legacy-activations'&&JSON.parse(c.options.body).mode==='initialize-serials')),'Opening legacy entry never writes data');
 nodes(tree).find(n=>n.type===leaf('Tabs')).props.onValueChange('warehouse');render(Workspace);await tick();
 user.isAdmin=true;
 for(sessionStatus of [503,502,200,401,403]){
  now+=1000;await events.focus();tree=render(Workspace);await tick();tree=render(Workspace);
  if([401,403].includes(sessionStatus)){
   assert.equal(tree.type,leaf('LoginScreen'));
   if(sessionStatus===401){
    sessionStatus=200;now+=1000;await events.focus();tree=render(Workspace);await tick();tree=render(Workspace);
    assert.ok(nodes(tree).some(n=>n.type===leaf('Tabs')));
   }
  }
  else assert.equal(nodes(tree).find(n=>n.type===leaf('Tabs'))?.props.value,'warehouse','resume '+sessionStatus);
 }
 console.log('Company workspace: old links stop safely; home, catalog and warehouse have no training section/company badge; reads only, no sample import.');
})().catch(e=>{console.error(e);process.exitCode=1});
