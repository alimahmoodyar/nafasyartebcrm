const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),React=require('react');
let slots=[],cursor=0,effects=[],calls=[],failure=false,removed=false;
const leaves={};const leaf=name=>leaves[name]||(leaves[name]=Object.defineProperty(()=>null,'name',{value:name}));
const react={...React,useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v]},useEffect:(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i][j]))effects.push(fn);slots[i]=deps}};
const owner={userId:'local:admin-id',name:'Owner',email:'owner@test.local',isAdmin:true};
const member=(id,name,canDelete)=>({id,name,username:id,email:'',unit:'staff',status:'active',revision:3,canDelete,permissions:{read:[],write:[],eventStages:[],roleAssignment:{roles:[]}}});
const members=[member('employee','Employee',true),member('admin','Administrator',false)];
const imports={react,'react/jsx-runtime':require('react/jsx-runtime'),'@/lib/permissions':{jobRoles:[],validatePermissions:p=>p,toManualPermissions:p=>p},'@/lib/account-change':{notifyAccountChange(){}}};
const exportsUI={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/trace/users-panel.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:exportsUI,require:n=>imports[n]||new Proxy({},{get:(_,k)=>leaf(k)}),crypto:globalThis.crypto,console,fetch:async(url,options={})=>{calls.push({url,...options});if(options.method==='DELETE'){if(!failure)removed=true;return{ok:!failure,status:failure?409:200,json:async()=>failure?(failure==='dependency'?{error:'LINKED_CONTRACT',code:'TEST_STAFF_HISTORY'}:{error:'STALE_ACCOUNT',code:'STALE_ACCOUNT'}):{deleted:true,id:'employee'}};}return{ok:true,json:async()=>url==='/api/users'?{members:removed?members.filter(m=>m.id!=='employee'):members,accountId:owner.userId,warehouses:[],personnelCandidates:[]}:{agents:[]}}},setTimeout,clearTimeout});
function tree(){cursor=0;return exportsUI.UsersPanel({owner})}
function nodes(x){if(Array.isArray(x))return x.flatMap(nodes);if(!React.isValidElement(x))return[];if(['Dialog','AlertDialog'].includes(x.type.name)&&!x.props.open)return[x];return[x,...nodes(x.props.children)]}
const text=x=>Array.isArray(x)?x.map(text).join(''):React.isValidElement(x)?text(x.props.children):x==null?'':String(x);
const button=(t,label)=>{const b=nodes(t).find(n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label));assert.ok(b,label);return b};
async function settle(){for(let i=0;i<4;i++){tree();effects.splice(0).forEach(f=>f());await new Promise(r=>setImmediate(r))}return tree()}
async function mount(){slots=[];effects=[];calls=[];failure=false;removed=false;return settle()}
(async()=>{
 let t=await mount();button(t,'ویرایش حساب Employee').props.onClick();t=tree();const name=nodes(t).find(n=>n.props.fieldKey==='name');name.props.onChange({target:{value:'UNSAVED NAME'}});t=tree();button(t,'حذف حساب کاربری').props.onClick();t=tree();assert.equal(calls.filter(c=>c.method==='DELETE').length,0,'opening confirmation never deletes');assert.equal(nodes(t).find(n=>n.type.name==='Dialog').props.open,false,'only confirmation modal is active');
 nodes(t).find(n=>n.type.name==='AlertDialog').props.onOpenChange(false);t=tree();assert.equal(nodes(t).find(n=>n.type.name==='Dialog').props.open,true);assert.equal(nodes(t).find(n=>n.props.fieldKey==='name').props.value,'UNSAVED NAME','cancel preserves unsaved edit');
 button(t,'حذف حساب کاربری').props.onClick();t=tree();const confirm=nodes(t).find(n=>n.type.name==='AlertDialogAction');await confirm.props.onClick({preventDefault(){}});t=await settle();const payload=JSON.parse(calls.find(c=>c.method==='DELETE').body);assert.deepEqual(payload,{id:'employee',revision:3,accountName:'Employee',confirmed:true});assert.equal(calls.find(c=>c.method==='DELETE').headers['x-assistant-account'],owner.userId);assert.equal(nodes(t).find(n=>n.type.name==='Dialog').props.open,false);assert.equal(nodes(t).find(n=>n.type.name==='AlertDialog').props.open,false);assert.ok(text(t).includes('سوابق فعالیت حفظ شدند'));assert.ok(!nodes(t).some(n=>n.props['aria-label']==='ویرایش حساب Employee'));
 t=await mount();button(t,'ویرایش حساب Administrator').props.onClick();t=tree();assert.equal(button(t,'حذف حساب کاربری').props.disabled,true,'owner/current-account protection comes from server');
 t=await mount();button(t,'ویرایش حساب Employee').props.onClick();t=tree();button(t,'حذف حساب کاربری').props.onClick();t=tree();failure=true;await nodes(t).find(n=>n.type.name==='AlertDialogAction').props.onClick({preventDefault(){}});t=await settle();assert.ok(text(t).includes('STALE_ACCOUNT'));assert.equal(nodes(t).find(n=>n.type.name==='AlertDialog').props.open,true);nodes(t).find(n=>n.type.name==='AlertDialog').props.onOpenChange(false);t=tree();assert.equal(button(t,'حذف حساب کاربری').props.disabled,true,'stale account must be refreshed before another confirmation');assert.ok(button(t,'دریافت آخرین اطلاعات حساب'));
 t=await mount();button(t,'ویرایش حساب Employee').props.onClick();t=tree();button(t,'حذف حساب کاربری').props.onClick();t=tree();

 failure='dependency';
 nodes(t).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
 t=tree();await nodes(t).find(n=>n.type.name==='AlertDialogAction').props.onClick({preventDefault(){}});
 t=await settle();assert.ok(text(t).includes('LINKED_CONTRACT'));
 const preserve=nodes(t).find(n=>n.type.name==='AlertDialogAction');
 assert.equal(text(preserve),'تأیید بایگانی با حفظ سوابق');
 assert.equal(calls.filter(c=>c.method==='DELETE').length,1,'The alternate archive requires its own confirmation');

 nodes(t).find(n=>n.type.name==='AlertDialog').props.onOpenChange(false);
 t=tree();assert.equal(button(t,'حذف حساب کاربری').props.disabled,false,'Dependency refusal does not lock the editor');
 failure=false;button(t,'حذف حساب کاربری').props.onClick();t=tree();
 const alert=nodes(t).find(n=>n.type.name==='AlertDialog');
 const cleanup=nodes(alert).find(n=>n.type==='input'&&n.props.type==='checkbox');
 assert.equal(cleanup.props.checked,false);cleanup.props.onChange({target:{checked:true}});t=tree();
 await nodes(t).find(n=>n.type.name==='AlertDialogAction').props.onClick({preventDefault(){}});
 t=await settle();assert.equal(JSON.parse(calls.find(c=>c.method==='DELETE').body).mode,'cleanup_test_staff');
 assert.ok(text(t).includes('پروندهٔ وابسته از فهرست اداری برداشته شد'));
 t=await mount();button(t,'ویرایش حساب Employee').props.onClick();t=tree();button(t,'حذف حساب کاربری').props.onClick();t=tree();
 nodes(t).find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
 failure='dependency';await nodes(tree()).find(n=>n.type.name==='AlertDialogAction').props.onClick({preventDefault(){}});
 t=await settle();failure=false;await nodes(t).find(n=>n.type.name==='AlertDialogAction').props.onClick({preventDefault(){}});
 assert.equal(JSON.parse(calls.filter(c=>c.method==='DELETE').at(-1).body).mode,'archive_test_staff');

 console.log('PASS account-edit delete UI: confirmation and exact account/revision, cancellation, ordinary deletion, explicit test cleanup, protected accounts and stale conflict reload.');
})().catch(e=>{console.error(e);process.exitCode=1});
