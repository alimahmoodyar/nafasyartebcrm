// Use the same SQLite migrations, in-memory bucket and TypeScript loader as asset onboarding.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const host=fs.readFileSync(path.join(__dirname,'onboarding-assets.cjs'),'utf8').split('const auth=load(')[0];
const env={NODE_ENV:'test'};
const {load,sql}=new Function('require','__dirname','process',host.replace('source,{exports,require:', 'source,{process,exports,require:')+';return {load,sql}')(require,__dirname,{env});
const auth=load('lib/authorization.ts'),api=load('app/api/assets/service-custody/route.ts');
const {pledge}=load('lib/service-custody-contract.ts');
const base='https://test.local/api/assets/service-custody';
const users={
 coordinator:{serviceDomains:['home'],serviceRoles:['coordinator']},
 custodian:{assetRoles:['custodian']},
 representative:{serviceDomains:['home'],serviceRoles:['agent'],serviceAgentId:'a'},
 other:{serviceDomains:['home'],serviceRoles:['agent'],serviceAgentId:'b'},
 hospital:{serviceDomains:['hospital'],serviceRoles:['agent'],serviceAgentId:'a'}
};
let user='coordinator';
auth.requireAccess=async()=>({userId:user,name:user,permissions:users[user]});
for(const id of ['a','b'])sql.prepare("INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,'as_agent',?,1,'x','x')").run(id,JSON.stringify({name:'نمایندگی '+id,domain:'home',active:true}));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const defaults={name:'سوشیا',device:true,opening:true,location:'دفتر',condition:'good',day:'۱۴۰۳/۰۶/۱۱',serial:'SA-۱',agency:'a',hours:'۰',action:'submit',accepted:true,version:pledge.version};
async function post(as,fields={},status=200,photo=false){
 user=as;const form=new FormData();
 form.set('meta',JSON.stringify({...defaults,id:crypto.randomUUID(),account:as,seat:as,...fields}));
 if(photo)form.set('photo',new Blob([png],{type:'image/png'}),'demo.png');
 const r=await api.POST(new Request(base,{method:'POST',body:form,headers:{Origin:'https://test.local'}}));
 const j=await r.json();assert.equal(r.status,status,JSON.stringify(j));return j;
}
async function get(as,q=''){user=as;return api.GET(new Request(base+'?seat='+(['other','hospital'].includes(as)?'representative':as)+q))}
async function run(){
 const {id:record}=await post('coordinator');
 await post('coordinator',{serial:'sa-1'},409);
 const a={record,revision:1};
 assert.equal((await get('hospital')).status,403);
 assert.equal((await (await get('other','&agency=a')).json()).rows.length,0);
 await post('other',{...a,seat:'representative'},403,true);
 await post('representative',{...a,seat:'custodian'},403);
 await post('custodian',a,409);
 await post('representative',a,400);
 for(const invalid of [{hours:''},{serial:''},{accepted:false},{version:'stale'}])await post('representative',{...a,...invalid},invalid.serial===''?409:400,true);
 env.NODE_ENV='production';await post('representative',a,409,true);env.NODE_ENV='test';
 assert.equal((await post('representative',a,200,true)).state,'custodian');
 assert.equal((await get('other','&photo='+record)).status,403);
 assert.equal((await get('custodian','&photo='+record)).status,200);
 const catalog=load('lib/mcp/tools.ts');
 const tool=(name,args)=>catalog.tools.find(t=>t.name===name).run(args,'https://test.local',{});
 const listed=await tool('get_service_custody',{seat:'custodian'});
 assert.equal(listed.rows[0].id,record);
 const chunk=await tool('get_service_custody_photo',{seat:'custodian',record});
 assert.equal(chunk.base64,png.toString('base64'));
 user='other';
 await assert.rejects(()=>tool('get_service_custody_photo',{seat:'representative',record}));
 await assert.rejects(()=>tool('apply_service_custody',{seat:'custodian',account:'other',record,revision:2,id:crypto.randomUUID(),action:'submit',confirmed:true}));
 await post('custodian',{record,revision:2,action:'return',reason:'اصلاح'});
 assert.ok(!(await (await get('representative')).json()).rows[0].data.signed);
 await post('representative',{record,revision:3,action:'return',reason:'اشتباه'});
 await post('coordinator',{record,revision:4});
 await post('representative',{record,revision:5},200,true);
 const ok=await post('custodian',{record,revision:6});
 assert.ok(ok.code);await post('custodian',{record,revision:6},409);
 await post('representative',{serial:'SA-١'},409,true);
 const assets=sql.prepare("SELECT data FROM flow_entities WHERE type='asset_item'").all();
 assert.equal(assets.length,1);const asset=JSON.parse(assets[0].data);
 assert.equal(asset.holderId,'a');assert.equal(asset.serial,'SA-1');assert.equal(asset.meters.hours,0);assert.equal(asset.handedDay,'2024-09-01');
 const second=await post('representative',{device:false},200,true);
 assert.equal(second.state,'coordinator');
 await post('coordinator',{record:second.id,revision:1});
 await post('custodian',{record:second.id,revision:2});
 console.log('service custody API passed');
 if(process.argv.includes('--ui'))await ui();
}
async function ui(){
 const {chromium}=require('playwright');
 const esbuild=require('../node_modules/.pnpm/esbuild@0.27.3/node_modules/esbuild');
 const js=esbuild.buildSync({stdin:{contents:`import {createRoot} from 'react-dom/client';import {ServiceCustody} from './components/trace/service-custody'; const root=createRoot(document.getElementById('root'));window.view=seat=>root.render(<ServiceCustody key={seat} seat={seat} agency={seat==='coordinator'?'a':''} onBack={()=>{}}/>);`,resolveDir:path.resolve(__dirname,'..'),loader:'tsx'},define:{'process.env.NODE_ENV':'"production"'},bundle:true,jsx:'automatic',write:false,loader:{'.css':'empty'}}).outputFiles[0].text;
 const css=fs.readFileSync('components/trace/service-custody.css','utf8');
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{for(const width of [1100,360]){
 const p=await browser.newPage({viewport:{width,height:820}});p.setDefaultTimeout(4500);
 p.on('pageerror',e=>console.error(e));p.on('dialog',d=>d.dismiss());
 await p.route('**/*',async r=>{
  const req=r.request();
  if(req.url()==='https://test.local/')return r.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><style>body{margin:0;font:15px Tahoma}'+css+'</style><div id="root"></div>'});
  if(!req.url().startsWith(base))return r.abort();
  const response=req.method()==='POST'?await api.POST(new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postDataBuffer()})):await api.GET(new Request(req.url()));
  if(!response.ok)console.error(await response.clone().text());
  await r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 await p.goto('https://test.local');await p.addScriptTag({content:js});
 const view=async s=>{user=s;await p.evaluate(s=>window.view(s),s);await p.getByText('نیازمند اقدام من').waitFor()};
 const click=name=>p.getByRole('button',{name,exact:true}).click();
 const snap=async s=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:path.join(require('os').tmpdir(),'sc-'+width+'-'+s+'.png'),fullPage:true})};
 const name='دستگاه '+width;
 await view('coordinator');await click('ثبت مال برای نماینده');await p.getByLabel('نام و مدل مال').fill(name);await p.getByLabel('محل استقرار').fill('کارگاه');await snap('office');await click('ارسال برای نماینده');await p.getByText('ثبت شد ·',{exact:false}).waitFor();
 await view('representative');await click('عکس و تأیید');await p.getByLabel('سریال روی دستگاه').fill('d-'+width);await p.getByLabel('ساعت کارکرد فعلی').fill('۱۲۵');await p.locator('input[type=file]').last().setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});await p.getByRole('checkbox').check();await snap('rep');await click('پذیرش و ارسال به اموال‌دار');await p.getByText('ثبت شد ·',{exact:false}).waitFor();
 await view('custodian');await p.locator('.sc-row').filter({hasText:name}).getByRole('button').click();await p.locator('img').waitFor();await snap('cust');await click('تأیید نهایی و صدور رسید');await p.getByText('رسید ثبت شد',{exact:false}).waitFor();
 await view('representative');await click('اعلام مال نزد من');
 const other='کیف ابزار '+width;
 await p.getByLabel('نوع مال').selectOption('0');await p.getByLabel('نام و مدل مال').fill(other);
 await p.getByLabel('محل استقرار').fill('کارگاه');await p.getByLabel('تاریخ واقعی').fill('۱۴۰۳/۰۶/۱۱');
 assert.equal(await p.getByLabel('ساعت کارکرد فعلی').count(),0);
 await p.locator('input[type=file]').last().setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});
 await p.getByRole('checkbox').check();await click('پذیرش و ارسال به مسئول');await p.getByText('ثبت شد ·',{exact:false}).waitFor();
 for(const [role,label] of [['coordinator','تأیید و ارجاع به اموال‌دار'],['custodian','تأیید نهایی و صدور رسید']]){
  await view(role);await p.locator('.sc-row').filter({hasText:other}).getByRole('button').click();await click(label);
  await p.getByText(role==='coordinator'?'ثبت شد ·':'رسید ثبت شد',{exact:false}).waitFor();
 }
 await p.close();console.log(width,'passed');
 }}finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
