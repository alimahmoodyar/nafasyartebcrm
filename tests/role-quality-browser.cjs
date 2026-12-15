const fs=require('fs'),path=require('path'),root=process.cwd();
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
const vite=await import(require('url').pathToFileURL(require.resolve('vite',{paths:[root]})));
const src=`
import React from "react";import {createRoot} from "react-dom/client";
import {SalesEnrollmentReview} from "./components/trace/sales-enrollment-review";import {SalesRepresentativeEnrollment} from "./components/trace/sales-representative-enrollment";
import {UsersPanel} from "./components/trace/users-panel";
import {WarehouseDossier} from "./components/trace/warehouse-dossier";
import {SalesNetworkPanel} from "./components/trace/sales-network-panel";
const m={id:"m",name:"کالای آزمایشی",code:"10000001",revision:1,location:"F-01-03",photos:1,unit:"عدد"};
window.fetch=async (url,opt={})=>{
if(opt.method==='PATCH'){window.sent=JSON.parse(opt.body);return Response.json({saved:!window.missingConfirmation})}
if(url.startsWith('/api/users/roles'))return Response.json({people:[],roles:[],warehouses:[],total:0});
if(location.hash.startsWith('#reset'))return Response.json({accountId:'owner',members:[{id:'demo',name:'کاربر نمونه',personnelLink:{profile:location.hash==='#resetStaff'?{id:'p'}:null},unit:'فروش',username:'demo',revision:1,status:'active',permissions:{read:[],write:[],eventStages:[],...(location.hash==='#reset'?{salesRoles:['agent'],salesAgentId:'agent1'}:location.hash==='#resetService'?{serviceAgentId:'service1'}:{})}}],warehouses:[],deletedMembers:[],personnelCandidates:[]});
if(opt.method==='POST'){window.sent=JSON.parse(opt.body);return Response.json({batches:[{id:"b",code:"001"}]})}
return Response.json(url.includes("network")?{roles:{manager:true},today:"2026-12-15",products:[{...m,status:"فعال",model:"SA5"}],prices:[],templates:[],agents:[],portfolio:[],records:[]}:url.includes("enrollment")?{changes:[{label:"کد ملی مسئول",before:"0012345681",after:"0012345680"}],review:{queue:["a"],ownerId:"h",returnTo:"کارشناس نمونه",submittedBy:"فروش خانگی",submittedAt:"2026-12-15T00:00:00Z",experts:[{id:"h",name:"کارشناس نمونه"}],errors:[],phone:""},state:"pending",accountStatus:"active",revision:1,canEditDetails:false,canResubmit:true,detailsOnly:true,canCorrectId:true,fields:{mobile:"09121110431",name:"نمایندگی نمونه",kind:"representative",partyType:"person",partyNumber:"0012345680",nationalId:"0012345680",contact:"مسئول نمونه",address:"تهران"}}:url.includes("passport")?{...m,photos:[{id:"img"}],labels:[]}: {keeper:location.hash==="#keeper",locations:["A-1-2-3"],catalog:[m],pending:[],opening:{enabled:true,items:[{id:"m",locations:["F-01-03","F-01-04"]}]}})};
createRoot(document.querySelector("main")).render(location.hash.startsWith("#reset")?<UsersPanel owner={{userId:"owner",name:"مدیر",isAdmin:true,permissions:{read:[],write:[],eventStages:[]}}}/>:location.hash==="#manager"?<SalesEnrollmentReview initialId="a" onBack={()=>{}}/>:location.hash==="#sales"?<SalesNetworkPanel templatesOnly selected="" members={[]} onChange={()=>{}}/>:location.hash==="#id"?<SalesRepresentativeEnrollment agentId="a" onSaved={async()=>{}}/>:<WarehouseDossier wid="w" warehouse="انبار مرکزی"/>);`;
const id=root.replaceAll('\\','/')+'/fixture220.tsx';

const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('entry220'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'entry220',formats:['iife'],name:'Fixture'}}});
const script=[result].flat()[0].output.find(x=>x.type==='chunk').code
const css='dist/client/_next/static/css/';
if(!fs.readdirSync(css).some(n=>n.startsWith('index.'))) throw Error('Build client CSS first');
const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+fs.readdirSync(css).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(css+n,'utf8')).join('\n')+'</style><body><main class="trace" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{for(const width of [1280,390]){
 const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(4000);
 page.on('dialog',d=>d.accept());page.on('pageerror',e=>{console.error(e.stack?.slice(0,390));process.exitCode=1});
 await page.route('**/*',r=>{let u=new URL(r.request().url());return u.pathname==='/'?r.fulfill({contentType:'text/html',body:html}):u.pathname==='/fixture.js'?r.fulfill({contentType:'text/javascript; charset=utf-8',body:script}):u.pathname==='/fonts/Vazirmatn.woff2'?r.fulfill({path:'public/fonts/Vazirmatn.woff2'}):r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect x="8" y="6" width="48" height="52" fill="teal"/></svg>'})});
 for(const type of ['helper','keeper','sales','id','manager','reset','resetStaff','resetService','resetManual']){
 try{
 await page.goto('http://localhost/?'+type+'#'+type);
 const click=t=>page.getByRole('button',{name:t}).first().click();
 if(type.startsWith('reset')){
  await page.locator('.role-login-management > summary').click();
  await page.getByRole('searchbox',{name:/جست‌وجوی اشخاص/}).fill('نمونه');
  await click(/بازنشانی رمز/);
  await click(/انصراف/);await page.waitForFunction(()=>!window.sent);await click(/بازنشانی رمز/);
 }else if(type==='manager')await page.getByText(/موارد ویرایش/).first().scrollIntoViewIfNeeded();else if(type==='id')await click(/ویرایش اطلاعات/);
 else if(type==='sales')await click(/تعریف نسخه/);
 else {await click(/بچ آغازین/);await click(/انتخاب برای ساخت/);if(type==='keeper')await click(/ویرایش، عکس/)}
 await page.waitForTimeout(400);
 if(type==='sales'){
 await page.locator('input[type=search]').first().click();await page.getByRole('option',{name:/کالای آزمایشی/}).first().click();
 await page.getByLabel('عنوان',{exact:true}).fill('الگوی آزمایشی');
 await page.getByLabel(/قیمت مصرف‌کننده، ریال/).fill('150000');
 await page.getByLabel(/تخفیف دسته/).fill('10');
 await page.getByRole('button',{name:'تأیید و ثبت'}).scrollIntoViewIfNeeded();
 }
 if(type==='id')await page.getByRole('button',{name:/ارسال مجدد/}).scrollIntoViewIfNeeded();
 if(type==='helper')await page.getByRole('button',{name:/ساخت بچ و آماده/}).scrollIntoViewIfNeeded();
 if(type==='keeper')await page.getByText('نقشهٔ کف سالن',{exact:false}).first().scrollIntoViewIfNeeded();

 console.log(type,width,await page.evaluate(()=>document.documentElement.scrollWidth));
 require('node:assert/strict').ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');
 if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,type+width+'.png')});
 if(type.startsWith('reset')){
  if(type==='resetManual')await page.locator('[name=temporaryPassword]').fill('Synthetic-Test-Temp');
  else await page.getByText(type==='resetStaff'?/موبایل ثبت‌شده کارمند/:/شماره موبایل فعلی او در پرونده نمایندگی/).waitFor();
  if(type==='reset'){
   await page.evaluate(()=>window.missingConfirmation=true);
   await click(/تأیید بازنشانی/);
   await page.getByRole('dialog').getByRole('alert').getByText(/تأیید بازنشانی از سرور دریافت نشد/).waitFor();
   await page.evaluate(()=>window.missingConfirmation=false);
  }
  await click(/تأیید بازنشانی/);await page.waitForFunction(()=>window.sent?.mode==='reset_password'&&window.sent.confirmed&&window.sent.id==='demo'&&document.body.innerText.includes('بازنشانی شد'));
  const done=page.getByRole('dialog',{name:/رمز کاربر نمونه بازنشانی شد/});
  await done.getByRole('status').waitFor();
  const bounds=await done.getByRole('button',{name:'بازگشت به فهرست'}).boundingBox();
  require('node:assert/strict').ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=900&&bounds.x>=0&&bounds.x+bounds.width<=width);
  if(process.env.QA_IMAGES)await done.screenshot({path:path.join(process.env.QA_IMAGES,type+'Done'+width+'.png')});
  await done.getByRole('button',{name:'بازگشت به فهرست'}).click();
  await done.waitFor({state:'hidden'});
 }
 if(type==='sales'){await click(/تأیید و ثبت/);await page.waitForFunction(()=>window.sent?.mode==='template'&&window.sent.discountBps===1000&&window.sent.productPrices[0].unitPrice==='150000')}
 if(type==='manager'){await click(/تأیید تغییرات/);await page.waitForFunction(()=>window.sent?.mode==='rep_enrollment_approve')}
 if(type==='id'){await page.getByLabel('کد ملی مسئول',{exact:true}).fill('0012345681');await click(/ارسال مجدد/);await page.waitForFunction(()=>window.sent?.mode==='rep_enrollment_submit'&&window.sent.nationalId==='0012345681')}
 if(type==='helper'){await page.locator('[name=bin0]').check();await click(/ساخت بچ و آماده/);await page.waitForFunction(()=>window.sent?.mode==='opening_labels')}
 }catch(e){console.log('FAIL',type,e.message.slice(0,160),(await page.locator('body').innerText()).slice(0,140));process.exitCode=1}
 }
 await page.close()
}}finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,650));process.exitCode=1})
