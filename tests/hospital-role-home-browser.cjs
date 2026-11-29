const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-role-qa-'));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function run(){
 const entry=path.join(out,'fixture.tsx');
 fs.writeFileSync(entry,String.raw`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HospitalSpecialistHome} from '@/components/trace/hospital-specialist-home';
import {HospitalPanel} from '@/components/trace/hospital-panel';
import {LayoutAccountProvider,WorkspaceBackButton} from '@/components/trace/program-workspace';
import {roleProfiles} from '@/lib/role-profiles';
const profile=roleProfiles.find(p=>p.id==='hospital-service')!;
const rows:any[]=[],centers:any[]=[],submissions:any[]=[];
const snapshot=()=>({roles:{registry:true,manager:false,request:true,tech:true},memberId:'expert',
 centers,rows,balances:[],devices:[],products:[{id:'oxygen',name:'اکسیژن‌ساز',model:'O-1'}],projects:[],maintenance:[],
 serviceCatalog:{parts:[{code:'F1',name:'فیلتر',unit:'عدد'}],templates:[]},states:{}});
window.fetch=async(input:any,init?:RequestInit)=>{
 if(input!=='/api/hospital')throw Error('Unexpected request '+input);
 if(init?.method!=='POST')return Response.json(snapshot());
 const b=JSON.parse(String(init.body));
 const centerId='hospital-center:'+b.id;
 const a=b.installations[0];
 submissions.push(b);
 centers.push({id:centerId,revision:1,data:{...b.center,contacts:[]}});
 rows.push({id:b.id,revision:1,type:'hospital_asset',data:{...a,centerId,name:'اکسیژن‌ساز',model:'O-1',servicePlans:a.services}});
 return Response.json({saved:true,centerId,assetId:b.id});
};
function Fixture(){
 const [route,setRoute]=useState({section:'home',target:''});
 const back=()=>setRoute({section:'home',target:''});
 return <LayoutAccountProvider accountId="local:expert" activeSection={route.section} onBack={back}>
  <WorkspaceBackButton visible={route.section!=='home'}/>
  {route.section==='home'?<HospitalSpecialistHome profile={profile} work={[]} loading={false}
   onNavigate={(section,target='')=>setRoute({section,target})}/>:
   route.section==='hospital'?<HospitalPanel key={route.target} targetId={route.target}/>:
   <div data-other-route={route.target}>{route.section}</div>}
 </LayoutAccountProvider>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
const check=(value:unknown,message:string)=>{if(!value)throw Error(message)};
const poll=async<T,>(read:()=>T)=>{for(let i=0;i<160;i++){const found=read();if(found)return found;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+read.toString());};
const text=(label:string)=>[...document.querySelectorAll('button')].find(b=>!b.closest('[hidden]')&&b.textContent?.replace(/\s+/g,' ').trim()===label);
const tile=(label:string)=>[...document.querySelectorAll('.line-manager-tile')].find(b=>b.querySelector('strong')?.textContent===label) as HTMLButtonElement;
const field=(label:string)=>[...document.querySelectorAll('label')].find(el=>el.textContent?.startsWith(label))?.querySelector<HTMLInputElement|HTMLSelectElement>('input,select');
const fill=async(el:HTMLInputElement|HTMLSelectElement|undefined,value:string)=>{
 check(el,'Field was not visible for '+value);
 const select=el instanceof HTMLSelectElement;
 Object.getOwnPropertyDescriptor(select?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value')!.set!.call(el,value);
 el!.dispatchEvent(new Event(select?'change':'input',{bubbles:true}));
 await new Promise(r=>setTimeout(r,30));
};
const set=async(label:string,value:string)=>fill(field(label),value);
const click=async(label:string)=>(await poll(()=>text(label))).click();
const back=async()=>(await poll(()=>[...document.querySelectorAll<HTMLButtonElement>('[data-workspace-header-back]')].find(b=>!b.disabled))).click();
async function verify(){
 await poll(()=>tile('مراکز و شناسنامه دستگاه'));
 check(document.querySelectorAll('.line-manager-tile').length===12,'All twelve tools should be present');
 tile('مراکز و شناسنامه دستگاه').click();
 await click('مرکز جدید');
 await poll(()=>document.querySelector('[role=dialog]'));
 await set('نام بیمارستان / مرکز','بیمارستان آزمایشی');
 await set('تلفن مرکز','02112345678');
 await set('نشانی مرکز','تهران');
 await set('مدل / محصول دستگاه','oxygen');
 await set('سریال دستگاه','HOSP-101');
 await set('گارانتی دارد؟','no');
 await set('قرارداد خدمات دارد؟','no');
 await fill(document.querySelector('input[aria-label="بازه سرویس 1"]') as HTMLInputElement,'2000');
 await fill(document.querySelector('select[aria-label="کالا سرویس 1 ردیف 1"]') as HTMLSelectElement,'F1');
 await fill(document.querySelector('input[aria-label="کد فنی سرویس 1 ردیف 1"]') as HTMLInputElement,'TECH1');
 const form=document.querySelector<HTMLFormElement>('[role=dialog] form')!;
 check(form.checkValidity(),[...form.querySelectorAll<HTMLInputElement>(':invalid')].map(el=>[el.getAttribute('aria-label'),el.closest('label')?.textContent,el.value,el.validationMessage].join(' / ')).join('; '));
 await click('تأیید و ثبت');
 await poll(()=>submissions.length&&document.body.textContent?.includes('HOSP-101')&&!document.querySelector('[role=dialog]')).catch(error=>{
  throw Error(error.message+' / posted '+submissions.length+' / '+document.body.innerText.slice(-1300));
 });
 check(submissions[0].mode==='register_installation'&&submissions[0].center.name==='بیمارستان آزمایشی','Registry submits the real form shape');
 check(!text('حساب مسئول مرکز'),'Registry does not display the manager account tool');
 await click('قطعات و ساعت کارکرد');
 await poll(()=>document.body.textContent?.includes('برنامه سرویس دستگاه'));
 await back();
 await poll(()=>text('ویرایش شناسنامه')&&document.body.textContent?.includes('HOSP-101'));
 await click('ویرایش شناسنامه');
 await poll(()=>document.querySelector('[role=dialog]'));
 await back();
 await poll(()=>!document.querySelector('[role=dialog]')&&text('ویرایش شناسنامه'));
 await back();
 await poll(()=>tile('مراکز و شناسنامه دستگاه'));
 for(const link of profile.links.filter(link=>link.target!=='hospital-view:devices')){
  tile(link.title).click();
  await poll(()=>!document.querySelector('.line-manager-tile'));
  await back();
  await poll(()=>tile(link.title));
 }
 check(document.documentElement.scrollWidth<=innerWidth+1,'Horizontal overflow');
}
verify().then(()=>document.getElementById('result')!.textContent='PASS').catch(error=>document.getElementById('result')!.textContent=String(error.stack||error));
`);
 const {build}=await import('vite');
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:{'lucide-react':require.resolve('lucide-react'),'react-dom/client':require.resolve('react-dom/client'),'react/jsx-runtime':require.resolve('react/jsx-runtime'),'react':require.resolve('react'),'@':root}},
  define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'silent',
  build:{outDir:out,emptyOutDir:false,lib:{entry,formats:['iife'],name:'HospitalFixture',fileName:()=> 'fixture.js'}}});
 const fixtureCss=fs.readdirSync(out).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(out,f),'utf8')).join('\n');
 const appCss=path.join(root,'dist/client/_next/static/css');
 const commonCss=fs.existsSync(appCss)?fs.readdirSync(appCss).filter(f=>f.endsWith('.css')).map(f=>fs.readFileSync(path.join(appCss,f),'utf8')).join('\n'):'';
 const server=http.createServer((req,res)=>{
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(out,'fixture.js')));return;}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+commonCss+fixtureCss+'</style><body><div id="root"></div><pre id="result" hidden></pre><script src="/fixture.js"></script></body></html>');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=spawn(chrome,['--headless','--disable-gpu','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+out,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let socket;
 try{
  const portFile=path.join(out,'DevToolsActivePort');
  for(let i=0;i<100&&!fs.existsSync(portFile);i++)await wait(70);
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map();let next=0;
  socket.onmessage=event=>{const reply=JSON.parse(event.data),promise=pending.get(reply.id);if(promise){pending.delete(reply.id);reply.error?promise.reject(reply.error):promise.resolve(reply.result);}};
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  for(const width of [320,1280]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
   await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?width='+width});
   let result;
   for(let i=0;i<200&&!result;i++){
    await wait(100);
    const observed=await call('Runtime.evaluate',{expression:"document.getElementById('result')?.textContent"});
    result=observed.result.value;
   }
   assert.equal(result,'PASS',width+'px '+result);
   console.log('PASS hospital role '+width+'px: 12 tools, register center and device, role-specific buttons, nested and modal back.');
  }
  await call('Browser.close');
 }finally{socket?.close();browser.kill();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
