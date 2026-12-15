const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..'),cache={},leaves={};let slots=[],cursor=0,effects=[],reply,calls=[];
const react={...React,useId:()=> 'fixture',useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i]},useEffect:(fn,deps)=>{const i=cursor++,old=slots[i];if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn);slots[i]=deps}};
function leaf(name){return leaves[name]||(leaves[name]=function TestLeaf(){return null})}
function load(file){file=path.resolve(root,file);if(cache[file])return cache[file];const exports={};cache[file]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>{if(n.endsWith('.css'))return {};if(n==='./hospital-cartable-navigation')return {useHospitalCartableNavigation:()=>null,useRestoreCartableRow:()=>{}};if(n==='./workflow-scan-button')return {};if(n==='cloudflare:workers')return {env:{}};if(n==='react')return react;if(n==='react/jsx-runtime')return require(n);if(n==='lucide-react')return new Proxy({},{get:(_,key)=>leaf(key)});if(n.includes('components/')||n.startsWith('./')&&/(warehouse-(hub|returns-panel|stock-panel)|personal-home|production-panel)\.tsx$/.test(file))return new Proxy({},{get:(_,key)=>leaf(key)});if(!n.startsWith('@/')&&!n.startsWith('.'))return require(n);const p=n.startsWith('@/')?path.join(root,n.slice(2)):path.resolve(path.dirname(file),n);return load(fs.existsSync(p+'.ts')?p+'.ts':p+'.tsx')},fetch:async (url,options={})=>{calls.push({url,...options});return reply},crypto:webcrypto,URLSearchParams,Date,Intl,JSON,Map,Set,BigInt,console,window:{dispatchEvent(){}},Event,localStorage:{getItem:()=>JSON.stringify(['sales','flow','inventory','batch','fulfillment','personnel']),setItem(){}}},{filename:file});return exports;}

const stockHelpers=load('lib/warehouse-stock.ts');
const nav=load('lib/navigation-access.ts'),policy=load('lib/permissions.ts'),contract=load('lib/warehouse-workspace.ts');
const {PersonalHome}=load('components/trace/personal-home.tsx'),{ProductionPanel}=load('components/trace/production-panel.tsx');
const {WarehouseHub}=load('components/trace/warehouse-hub.tsx'),{WarehouseReturnsPanel}=load('components/trace/warehouse-returns-panel.tsx'),{WarehouseStockPanel}=load('components/trace/warehouse-stock-panel.tsx');
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):React.isValidElement(x)?[x,...nodes(x.props.children)]:[],text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const admin={userId:'owner',email:'',name:'Admin',isAdmin:true,permissions:policy.allPermissions};
let actor=admin,target='',kind='hub',fixture={},opened=[],saved=0,historyTargets=[],navigationTargets=[];
function tree(){cursor=0;if(kind==='home')return PersonalHome({accountId:'fixture',name:'Test',apps:[{key:'warehouse',title:'انبار',icon:()=>null},{key:'sales',title:'فروش',icon:()=>null},{key:'personnel',title:'پرسنلی',icon:()=>null}],aliases:nav.warehouseHomeAliases(actor),onNavigate(){}});if(kind.startsWith('production:'))return ProductionPanel({view:'stock',stockMode:kind.split(':')[1],embedded:true,user:actor,records:[{id:'b1',kind:'batch',data:{code:'B1',part:'Initialized',unit:'عدد'}},{id:'b2',kind:'batch',data:{code:'B2',part:'New',unit:'عدد'}}],demo:false,onSaved(){}});if(kind==='returns')return WarehouseReturnsPanel({demo:false,onSaved(){saved++}});if(kind==='stock')return WarehouseStockPanel({demo:false,user:actor,onOpen:r=>opened.push(r),onHistory:g=>historyTargets.push(contract.stockHistoryTarget(g))});return WarehouseHub({demo:false,user:actor,records:[],onSaved(){},onOpen(){},onNavigate:(...args)=>navigationTargets.push(args),renderBatches:q=>React.createElement('div',null,'BATCH_LOOKUP '+q),targetId:target})}
async function mount(next,who=admin,value='',data={}){slots=[];effects=[];calls=[];opened=[];historyTargets=[];actor=who;target=value;kind=next;fixture=next==='stock'?{warehouses:(data.warehouses||[]).filter(w=>who.isAdmin||(w.inventoryMembers||[]).some(m=>['local:'+m.id,m.id,m.subject].includes(who.userId))),entries:data.entries||stockHelpers.materialStockEntries(data,who).concat(data.finishedStock||[])}:data;reply={ok:true,json:async()=>fixture};tree();effects.splice(0).forEach(fn=>fn());await new Promise(r=>setImmediate(r));tree()}
function menu(id){return nodes(tree()).find(n=>n.type===leaves.ProgramWorkspace&&n.props.programId===id)}
function go(id,key){return nodes(menu(id)).find(n=>n.type===leaves.SubprogramNavigation).props.onChange(key)}
(async()=>{
 const {DuplicateCleanup}=load('components/trace/duplicate-cleanup.tsx');
 function cleanup(){cursor=0;return nodes(DuplicateCleanup())}
 const twins=['9801','9802'].map(code=>({id:'material:'+code,name:'فن',unit:'عدد',code,revision:1,locations:0,photos:1}));
 reply={ok:true,json:async()=>({items:twins,nextOffset:null})};
 cleanup().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 await new Promise(r=>setImmediate(r));
 cleanup().find(n=>n.type==='button'&&text(n)==='بررسی حذف').props.onClick();
 const confirmButton=()=>cleanup().find(n=>n.type==='button'&&text(n).includes('حذف قطعی'));
 assert.equal(confirmButton().props.disabled,true);
 cleanup().filter(n=>n.type==='input').at(-1).props.onChange({target:{value:'۹۸۰۱'}});
 assert.equal(confirmButton().props.disabled,false);
 reply={ok:true,json:async()=>({deleted:true})};
 await confirmButton().props.onClick();
 assert.equal(calls.length,2);assert.equal(calls[1].method,'DELETE');
 assert.equal(JSON.parse(calls[1].body).duplicate.peerId,'material:9802');
 assert.equal(cleanup().filter(n=>n.type==='article').length,0);
 await mount('hub');let root=menu('warehouse');assert.equal(root.props.title,'انبار');let items=nodes(root).find(n=>n.type===leaves.SubprogramNavigation).props.items;assert.deepEqual(Array.from(items,([id])=>id),['tasks','stock','operations','dispatch','returns','settings','duplicate-cleanup']);assert.equal(calls.length,0,'Opening the hub never performs a write or loads hidden business pages');
 go('warehouse','duplicate-cleanup');assert.ok(nodes(tree()).some(n=>n.type===leaves.DuplicateCleanup));assert.equal(calls.length,0);
 await mount('hub',{...admin,rolePreview:true});assert.equal(go('warehouse','duplicate-cleanup'),false);assert.ok(!nodes(tree()).some(n=>n.type===leaves.DuplicateCleanup));
 await mount('hub');go('warehouse','tasks');assert.ok(nodes(tree()).some(n=>n.type===leaves.MaterialFlow&&n.props.embedded&&n.props.initialTab==='tasks'));assert.ok(!nodes(tree()).some(n=>n.type===leaves.FulfillmentPanel&&n.props.initialTab==='receive'),'Product receipt is not duplicated in tasks');go('warehouse','operations');assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseOperations),'One receiving and transfer workspace');
 go('warehouse','dispatch');assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseDispatchPanel),'Warehouse dispatch directly opens the simple queue');assert.ok(!nodes(tree()).some(n=>n.type===leaves.FulfillmentPanel),'Advanced product report is not the warehouse launcher');go('warehouse','stock');go('warehouse-stock','material-stock');assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseStockPanel));
 go('warehouse','settings');go('warehouse-settings','opening');let panel=nodes(tree()).find(n=>n.type===leaves.ProductionPanel);assert.equal(panel.props.stockMode,'opening');assert.equal(panel.props.embedded,true);
 go('warehouse','returns');go('warehouse-returns','sales-returns');assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseReturnsPanel),'Return shortcut opens physical receiving, never the full sales app');
 await mount('hub',admin,contract.warehouseTarget('flow','actual-receipt'));panel=nodes(tree()).find(n=>n.type===leaves.WarehouseOperations);assert.equal(panel.props.initial.view,'receipts');assert.equal(panel.props.renderSource(panel.props.initial).props.targetId,'actual-receipt');assert.equal(panel.props.renderSource(panel.props.initial).props.embedded,true,'Deep links preserve actual record focus');
 await mount('hub',admin,contract.warehouseTarget('inventory'));assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseStockPanel),'Old inventory links open the stock report, never a transfer or opening form');
 const treasury={...admin,userId:'treasury',isAdmin:false,permissions:policy.validatePermissions({roleAssignment:{roles:['treasurer']}})};await mount('hub',treasury);assert.ok(!nodes(tree()).some(n=>n.type===leaves.MaterialFlow||n.type===leaves.ProductionPanel));assert.equal(go('warehouse','settings'),false);
 kind='returns';await mount('returns',admin,'',{warehouseOnly:true,roles:{warehouse:true},agents:[{id:'buyer',data:{name:'Buyer'}}],returns:[{id:'return',revision:7,data:{agentId:'buyer',state:'requested',serials:['S-1'],reason:'Actual return'}}]});let tree1=tree();assert.ok(text(tree1).includes('Buyer'));assert.equal(calls.length,1);assert.ok(calls.every(c=>!c.method),'Mount is read-only');nodes(tree1).find(n=>n.type==='button'&&text(n)==='ثبت دریافت فیزیکی').props.onClick();let form=nodes(tree()).find(n=>n.type==='form');assert.ok(form);assert.ok(!nodes(tree()).some(n=>n.type==='button'&&/تأیید اعتبار/.test(text(n))),'Warehouse has no financial approval action');let field=nodes(form).find(n=>n.type==='input'&&n.props.value==='');field.props.onChange({target:{value:'RECEIPT-1'}});form=nodes(tree()).find(n=>n.type==='form');nodes(form).find(n=>n.type==='textarea').props.onChange({target:{value:'QUARANTINE-A'}});form=nodes(tree()).find(n=>n.type==='form');nodes(form).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});form=nodes(tree()).find(n=>n.type==='form');reply={ok:false,json:async()=>({error:'Concurrent change'})};await form.props.onSubmit({preventDefault(){}});let first=JSON.parse(calls.at(-1).body);assert.equal(first.mode,'return_receive');assert.equal(first.revision,7);assert.equal(first.physicallyReceived,true);assert.equal(first.receipt,'RECEIPT-1');assert.equal(first.notes,'QUARANTINE-A');assert.equal(first.confirmed,true);await nodes(tree()).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});assert.equal(JSON.parse(calls.at(-1).body).id,first.id,'Retry reuses the operation ID');assert.equal(saved,0,'A failed receive never reports success');
 const inv={...admin,userId:'local:inv',isAdmin:false,permissions:{...policy.allPermissions,warehouses:['raw'],flowRoles:['inventory']}};
 await mount('hub',inv);go('warehouse','tasks');
 const directMessages=nodes(tree()).find(n=>n.type==='button'&&text(n)==='پیام‌های مستقیم کاربران');
 assert.ok(directMessages,'A warehouse account sees a message shortcut in its own task queue');
 directMessages.props.onClick();assert.deepEqual(navigationTargets.pop(),['tasks','inbox']);
 assert.equal(calls.length,0,'The shortcut only navigates');

 await mount('stock',inv,'',{warehouseIds:['raw'],warehouses:[{id:'own',inventoryMembers:[{id:'inv',name:'Inventory'}],data:{name:'Own warehouse'}},{id:'other',inventoryMembers:[{id:'other',name:'Other'}],data:{name:'FORBIDDEN_WAREHOUSE'}}],entities:[{id:'b1',type:'receipt',data:{warehouseId:'own'}},{id:'b2',type:'receipt',data:{warehouseId:'other'}}],rows:[{id:'b1',kind:'batch',data:{code:'B1',part:'OWN_PART',unit:'عدد'}},{id:'b2',kind:'batch',data:{code:'B2',part:'FORBIDDEN_PART',unit:'عدد'}}],balances:[{item_id:'b1',warehouse:'raw',quantity:1500},{item_id:'b1',warehouse:'quarantine',quantity:9000},{item_id:'b2',warehouse:'raw',quantity:4000}],slots:[{batch_id:'b1',location:'own|A-1-1-1',quantity:1500}]});nodes(tree()).find(n=>n.type==='button'&&n.props['aria-expanded']===false).props.onClick();let content=text(tree());assert.ok(content.includes('OWN_PART'));assert.ok(content.includes('A-1-1-1'));assert.ok(!content.includes('FORBIDDEN_PART'));assert.ok(!content.includes('FORBIDDEN_WAREHOUSE'));assert.ok(!content.includes('۹'));
 const lineUser={...inv,permissions:{...inv.permissions,warehouses:['line']}};await mount('stock',lineUser,'',{warehouseIds:['line'],warehouses:[{id:'origin',data:{name:'OLD_SOURCE_WAREHOUSE',warehouseOwner:'other'}}],entities:[{id:'line-batch',type:'receipt',data:{warehouseId:'origin'}}],rows:[{id:'line-batch',kind:'batch',data:{part:'LINE_STOCK',code:'LINE-1',unit:'عدد'}}],balances:[{item_id:'line-batch',warehouse:'line',quantity:5000}],slots:[]});nodes(tree()).find(n=>n.type==='button'&&n.props['aria-expanded']===false).props.onClick();content=text(tree());assert.ok(content.includes('LINE_STOCK'),'Line custody is not lost because the raw receipt belonged to another warehouse owner');assert.ok(content.includes('محل فیزیکی جداگانه ثبت نشده'));assert.ok(!content.includes('OLD_SOURCE_WAREHOUSE'),'The original raw warehouse is never presented as the current physical line location');
 await mount('stock',admin,'',{warehouses:[],warehouseIds:['raw','finished'],entities:[{id:'r',type:'receipt',data:{materialId:'m'}},{id:'m',type:'material',data:{code:'20100040',name:'کاور پلاستیکی'}}],rows:[{id:'r',kind:'batch',data:{part:'کاور',partCode:'20100040',code:'BATCH-1',unit:'عدد'}}],balances:[{item_id:'r',warehouse:'raw',quantity:1000}],finishedStock:[{item_id:'d',kind:'product',row:{id:'d',kind:'device',data:{code:'SERIAL-1',model:'مدل'}},name:'اکسیژن ساز',itemCode:'OX-20',warehouseId:'',warehouse:'finished',warehouseName:'Finished',quantity:1000,unit:'دستگاه',locations:''}]});
 const linked=stockHelpers.materialStockEntries({warehouses:[],warehouseIds:['raw'],entities:[{id:'r',type:'receipt',data:{materialId:'exact'}},{id:'wrong',type:'material',data:{code:'old-code',name:'WRONG'}},{id:'exact',type:'material',data:{code:'new-code',name:'EXACT'}}],rows:[{id:'r',kind:'batch',data:{part:'Historical',partCode:'old-code',code:'LOT'}}],balances:[{item_id:'r',warehouse:'raw',quantity:1000}]},admin);assert.equal(linked[0].name,'EXACT','Exact material link wins over old code or name');assert.equal(linked[0].passport.materialId,'exact');
 const rowsNow=()=>nodes(tree()).filter(n=>n.type==='tbody').flatMap(n=>nodes(n).filter(x=>x.type==='tr'));
 const selectByOption=value=>nodes(tree()).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value===value));
 assert.equal(rowsNow().length,2);nodes(tree()).find(n=>n.type==='button'&&n.props['aria-label']==='گردش کالا کاور پلاستیکی').props.onClick();const historyRoute=contract.parseWarehouseTarget(historyTargets[0]);assert.equal(historyRoute.source,'batch');assert.equal(historyRoute.view,'batches');assert.equal(contract.parseStockHistory(historyRoute.target).code,'20100040');
 let nameButton=nodes(rowsNow()).find(n=>n.type==='button'&&n.props['aria-label']==='مشاهده شناسنامه کاور پلاستیکی');nameButton.props.onClick();let passportDialog=nodes(tree()).find(n=>n.type===leaves.Dialog&&n.props.open);assert.ok(passportDialog);assert.ok(text(passportDialog).includes('20100040'));assert.ok(!text(passportDialog).includes('BATCH-1'),'Common passport does not present the first batch as the whole item');assert.ok(!nodes(passportDialog).some(n=>n.type==='form'||n.props.type==='submit'),'Passport is read-only');assert.equal(nodes(passportDialog).find(n=>n.type===leaves.MaterialAttachments).props.write,false);passportDialog.props.onOpenChange(false);assert.ok(!nodes(tree()).some(n=>n.type===leaves.Dialog&&n.props.open));
 selectByOption('product').props.onChange({target:{value:'product'}});assert.equal(rowsNow().length,1);assert.ok(text(rowsNow()).includes('OX-20'));nodes(rowsNow()).find(n=>n.type==='button'&&n.props['aria-label']==='مشاهده شناسنامه اکسیژن ساز').props.onClick();passportDialog=nodes(tree()).find(n=>n.type===leaves.Dialog&&n.props.open);assert.ok(!text(passportDialog).includes('SERIAL-1')); passportDialog.props.onOpenChange(false);assert.ok(!nodes(rowsNow()).some(n=>n.type===leaves.BatchLabelLink),'Finished serials never use batch printing');
 nodes(tree()).find(n=>n.type==='button'&&n.props['aria-expanded']===false).props.onClick();nodes(tree()).find(n=>n.type==='button'&&text(n)==='SERIAL-1').props.onClick();passportDialog=nodes(tree()).find(n=>n.type===leaves.Dialog&&n.props.open);assert.ok(text(passportDialog).includes('SERIAL-1'));passportDialog.props.onOpenChange(false);nodes(tree()).find(n=>n.type==='button'&&n.props['aria-expanded']===true).props.onClick();
 const search=()=>nodes(tree()).find(n=>n.type==='input'&&n.props.type==='search');search().props.onChange({target:{value:'ox-20'}});assert.equal(rowsNow().length,1);search().props.onChange({target:{value:'ناموجود'}});assert.equal(rowsNow().length,0);selectByOption('material').props.onChange({target:{value:'material'}});search().props.onChange({target:{value:'۲۰۱۰۰۰۴۰'}});assert.equal(rowsNow().length,1);search().props.onChange({target:{value:'پلاستيكي'}});assert.equal(rowsNow().length,1);search().props.onChange({target:{value:'BATCH-1'}});assert.equal(rowsNow().length,1);assert.ok(calls.every(c=>!c.method),'Stock filters never write inventory');
 await mount('hub',admin,contract.stockHistoryTarget({kind:'material',itemCode:'11'}));const sharedHistory=nodes(tree()).find(n=>n.type===leaves.WarehouseHistoryPanel);assert.ok(sharedHistory);assert.equal(sharedHistory.props.initial.code,'11');assert.equal(sharedHistory.props.initial.kind,'material');assert.equal(nav.warehouseNavigation(admin).stock.find(e=>e.key==='batches').title,'گردش کالا');
 await mount('stock',admin,'',{warehouses:[{id:'root',data:{name:'Home services'}},{id:'child',data:{name:'Representative',parentId:'root'}}],entries:[{kind:'material',item_id:'lot',serviceLotId:'service-lot',itemCode:'11',name:'Service filter',quantity:5000,reserved:2000,unit:'عدد',warehouseId:'child',warehouse:'service:home:agent',warehouseName:'Representative',locations:'Representative',row:{id:'lot',data:{code:'LOT-1'}}}]});
 let warehouseSelect=()=>nodes(tree()).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value==='root'));assert.ok(text(warehouseSelect()).includes('Home services / Representative'));
 warehouseSelect().props.onChange({target:{value:'root'}});assert.ok(text(tree()).includes('Service filter'));assert.ok(text(tree()).includes('رزرو خدمات'));
 const children=()=>nodes(tree()).find(n=>n.type==='input'&&n.props.type==='checkbox');children().props.onChange({target:{checked:false}});assert.ok(!text(tree()).includes('Service filter'),'Exact parent has no direct stock');children().props.onChange({target:{checked:true}});assert.ok(text(tree()).includes('Service filter'));assert.ok(calls.every(c=>!c.method));
 const serviceActor={userId:'service',name:'Service',isAdmin:false,permissions:policy.validatePermissions({roleAssignment:{roles:['service_inventory'],serviceDomains:['home']}})};
 await mount('hub',serviceActor);go('warehouse','stock');go('warehouse-stock','material-stock');assert.ok(nodes(tree()).some(n=>n.type===leaves.WarehouseStockPanel),'Service-only inventory uses unified stock');
 await mount('home');assert.deepEqual(nodes(tree()).filter(n=>n.type==='button'&&n.props.className==='personal-app-open').map(n=>n.props.title),['فروش','انبار','پرسنلی'],'Existing personal order collapses four retired entries into one warehouse in place');
 const stockData={materialCatalog:[],boms:[],balances:[],initialized:[{batch_id:'b1'}],orders:[],materials:[],operations:[]};
 await mount('production:report',admin,'',stockData);assert.ok(!nodes(tree()).some(n=>n.type==='form'),'Stock report never shows opening or transfer forms');
 await mount('production:opening',admin,'',{...stockData,opening:{open:true},physicalWarehouses:[{id:'WH',canReceive:true}]});const choose=nodes(tree()).find(n=>n.type==='select'&&n.props.value==='new');assert.ok(choose);choose.props.onChange({target:{value:'existing'}});let options=nodes(tree()).flatMap(n=>n.props.title==='بچ کالا'?n.props.choices.map(c=>c.name):n.type==='option'?[text(n)]:[]);assert.ok(options.some(t=>t.includes('B2')));assert.ok(!options.some(t=>t.includes('B1')),'Opening excludes batches already initialized');
 await mount('production:transfer',inv,'',stockData);options=nodes(tree()).flatMap(n=>n.props.title==='بچ کالا'?n.props.choices.map(c=>c.name):n.type==='option'?[text(n)]:[]);assert.ok(options.some(t=>t.includes('B1')));assert.ok(!options.some(t=>t.includes('B2')),'Transfer cannot turn an uninitialized batch into opening stock');
 await mount('production:opening',inv,'',stockData);assert.ok(!nodes(tree()).some(n=>n.type==='form'),'Non-admin cannot open stock initialization');
 const profilePolicy=load('lib/profile-review.ts'),profiles=load('lib/role-profiles.ts').roleProfiles,physical=[{id:'central',data:{active:true,warehouseType:'storage'}},{id:'quarantine',data:{active:true,warehouseType:'quarantine'}},{id:'line',data:{active:true,warehouseType:'production_line'}}];
 const {centralWarehouseMenus}=load('lib/central-warehouse-menu.ts');
 const {CentralWarehouseMenu}=load('components/trace/central-warehouse-menu.tsx');
 const {OperationalRoleHome}=load('components/trace/line-manager-home.tsx');
 const keeper=profilePolicy.profileSession(admin,'central-store',physical);
 const menus=centralWarehouseMenus(keeper),allLinks=menus.flatMap(m=>m.links);
 assert.equal(menus.length,7);assert.equal(allLinks.length,21);
 assert.equal(centralWarehouseMenus(admin).flatMap(m=>m.links).length,22);
 let activeId='',last;
 const onNavigate=(section,target)=>{last=[section,target]};
 const renderMenu=(list=menus)=>CentralWarehouseMenu({menus:list,activeId,onSelect:v=>activeId=v,onNavigate});
 const buttons=t=>nodes(t).filter(n=>n.type==='button');
 const rootMenu=buttons(renderMenu());
 assert.equal(rootMenu.length,8);
 assert.equal(rootMenu.filter(b=>b.props['data-warehouse-entry']==='requests').length,1);
 for(const m of menus){
  const button=buttons(renderMenu()).find(b=>b.props['aria-label']===m.title);
  button.props.onClick();
  assert.equal(activeId,m.id);
  for(const l of m.links){
   if(l.entryKey==='requests'){
    assert.ok(!buttons(renderMenu()).some(b=>b.props['data-warehouse-entry']==='requests'));
    rootMenu.find(b=>b.props['data-warehouse-entry']==='requests').props.onClick();
   }else buttons(renderMenu()).find(b=>text(b)===l.title).props.onClick();
   assert.deepEqual(last,[l.section,l.target]);
  }
  buttons(renderMenu()).find(b=>text(b)==='بازگشت به ابزارها').props.onClick();
  assert.equal(activeId,'');
 }
 for(const key of ['requests','receipts','opening','dispatch','material-stock']){
  const reduced=menus.map(m=>({...m,links:m.links.filter(x=>x.entryKey!==key)}));
  for(const id of ['',...menus.map(m=>m.id)]){
   activeId=id;
   assert.ok(!buttons(renderMenu(reduced)).some(b=>b.props['data-warehouse-entry']===key));
  }
 }
 activeId='';
 const work=['dispatch','requests','supply','returns','other'].map((target,i)=>({id:String(i),title:target,section:'warehouse',target}));
 slots=[];
 const renderHome=()=>{cursor=0;return OperationalRoleHome({profile:{id:'central-store'},work,onNavigate,children:renderMenu()})};
 const jobs=()=>buttons(renderHome()).filter(b=>b.props['aria-label']?.startsWith('باز کردن کار'));
 assert.equal(jobs().length,5);
 buttons(renderHome()).find(b=>b.props['aria-pressed']===false&&text(b).startsWith('برگشتی')).props.onClick();
 assert.equal(jobs().length,1);jobs()[0].props.onClick();assert.deepEqual(last,['warehouse','returns']);
 buttons(renderHome()).find(b=>text(b).startsWith('همه ')).props.onClick();
 assert.equal(jobs().length,5);
 console.log('PASS central home: all groups, authorized leaves, unique entry points, filtered task routing and fallback.');
 for(const profile of profiles){const scoped=profilePolicy.profileSession(admin,profile.id,physical);for(const link of profile.links){assert.equal(nav.canOpenSection(scoped,link.section),true,profile.id+': '+link.title);if(link.section==='warehouse'){await mount('hub',scoped,link.target);assert.equal(menu('warehouse').props.direct,true,profile.id+': '+link.title+' resolves its real form');}}}
 console.log('PASS every role profile launcher: all declared sections authorized, warehouse stock/supply/shelving aliases, QC builds, production plans and line requests resolve to their actual form without admin grants.');
 console.log('PASS warehouse UI: five daily groups plus lower settings, combined tasks, correct leaf renderers, legacy deep links, treasury denial, stock owner/stage isolation, physical return confirmation and retry-safe revisions without financial actions.');
})().catch(e=>{console.error(e);process.exitCode=1});
