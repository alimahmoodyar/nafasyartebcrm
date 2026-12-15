const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');
const root=process.cwd();
const out=fs.mkdtempSync(path.join(os.tmpdir(),'sales-review-qa-'));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
 const entry=path.join(out,'fixture.tsx');
 fs.writeFileSync(entry,`
import {createRoot} from 'react-dom/client';
import {SalesEnrollmentReview} from '@/components/trace/sales-enrollment-review';
const ids=['a','b','c'],done=[];
window.fetch=async(url,init)=>{
 if(init?.method==='POST'){
  const b=JSON.parse(init.body);
  done.push(b);
  ids.splice(ids.indexOf(b.agentId),1);
  return Response.json({saved:true});
 }
 if(url.includes('reviewQueue'))return Response.json({queue:ids});
 const id=url.split('=')[1];
 return Response.json({revision:1,...(id==='b'?{detailsOnly:true,sharedAccount:true,accountStatus:'active',changes:[{label:'موبایل مسئول',before:'قدیمی',after:'جدید'}]}:{}),fields:{name:'نمایندگی '+id,kind:'representative',contact:'مسئول'},review:{submittedBy:'کارشناس',queue:ids,submittedAt:'2026-12-12',returnTo:'کارشناس',experts:[{id:'one',name:'اول'},{id:'two',name:'دوم'}],ownerId:'one',errors:id==='c'?['موبایل تکراری']:[]}});
};
let back=false;
createRoot(document.querySelector('#root')!).render(<SalesEnrollmentReview initialId="a" onBack={()=>back=true}/>);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const q=(sel:string)=>document.querySelector(sel);
async function poll(check){
 for(let attempt=0;attempt<80;attempt++){if(check())return;await delay(35);}
 throw Error('Timed out '+String(check)+' / '+document.body.innerText.slice(0,600));
}
function write(v){
 const el=q('textarea');
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,v);
 el.dispatchEvent(new Event('input',{bubbles:true}));
}
const button=t=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes(t));
const check=(v,m)=>{if(!v)throw Error(m)};
async function run(){
 for(const id of ['a','b','c']){
  await poll(()=>document.body.innerText.includes('نمایندگی '+id)&&!!q('select'));
  check(document.documentElement.scrollWidth<=innerWidth,'overflow');
  check(q('textarea').value==='','note leaked');
  if(id==='a'){
   q('select').value='two';q('select').dispatchEvent(new Event('change',{bubbles:true}));
   write('credit');await delay(60);
  }
  if(id!=='c'){
   if(id==='b')check(document.body.innerText.includes('ورود مشترک فروش و خدمات'),'missing login notice');
   const approve=button(id==='b'?'تأیید تغییرات':'تأیید و پایان');
   check(approve&&!approve.disabled,'valid approval disabled');
   approve.click();approve.click();
   await poll(()=>button('پرونده بعدی'));
   check(done.at(-1).agentId===id&&done.at(-1).ownerId===(id==='a'?'two':'one')&&done.at(-1).creditNote===(id==='a'?'credit':''),'incorrect assignment');
   button('پرونده بعدی').click();
  }else{
   check(button('تأیید و پایان').disabled&&q('[role=alert]').textContent.includes('موبایل'),'missing conflict');
   button('برگشت برای اصلاح').click();await poll(()=>button('انصراف'));button('انصراف').click();
   await poll(()=>button('برگشت برای اصلاح'));button('برگشت برای اصلاح').click();await poll(()=>button('ارسال برای اصلاح'));
   check(button('ارسال برای اصلاح').disabled,'missing reason allowed');
   write('correct');await poll(()=>!button('ارسال برای اصلاح').disabled);
   button('ارسال برای اصلاح').click();
   await poll(()=>document.body.innerText.includes('تمام پرونده'));
   check(done.length===3&&done[2].notes==='correct'&&!button('پرونده بعدی'),'queue not empty');
   button('بازگشت به کارتابل').click();check(back,'cartable');
  }
 }
}
run().then(()=>q('#result')!.textContent='PASS').catch(e=>q('#result')!.textContent=e.stack);
`);
 const {build}=await import('vite');
 await build({configFile:false,root,publicDir:false,oxc:{jsx:{runtime:'automatic'}},
  resolve:{alias:{'react-dom/client':require.resolve('react-dom/client'),'react/jsx-runtime':require.resolve('react/jsx-runtime'),'react':require.resolve('react'),'@':root}},
  define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'silent',
  build:{outDir:out,emptyOutDir:false,lib:{entry,formats:['iife'],name:'ReviewFixture',fileName:()=> 'fixture.js'}}});
 const css=fs.readFileSync(path.join(root,'components/trace/line-manager-home.css'),'utf8')+'.tools{display:flex;gap:8px;align-items:end;flex-wrap:wrap}'+fs.readFileSync(path.join(root,'app/globals.css'),'utf8').replace(/^@import.*$/gm,'');
 const server=http.createServer((req,res)=>{
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(out,'fixture.js')));}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><body><div id="root"></div><pre id="result" hidden></pre><script src="/fixture.js"></script></body></html>');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const child=spawn(chrome,['--headless','--disable-gpu','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+out,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let ws;
 try{
  const marker=path.join(out,'DevToolsActivePort');
  let port;
  for(let i=0;i<150&&!port;i++){
    try{
      const lines=fs.readFileSync(marker,'utf8').split(/\r?\n/);
      if(lines[1]&&/^\d+$/.test(lines[0]))port=lines[0];
    }catch(error){if(!['ENOENT','EBUSY'].includes(error.code))throw error;}
    if(!port)await wait(60);
  }
  if(!port)throw new Error('Browser did not finish writing its startup marker');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail;});
  let id=0;
  const pending=new Map();
  ws.onmessage=e=>{const reply=JSON.parse(e.data),p=pending.get(reply.id);if(p){pending.delete(reply.id);reply.error?p.fail(reply.error):p.ok(reply.result);}};
  const call=(method,params)=>new Promise((ok,fail)=>{pending.set(++id,{ok,fail});ws.send(JSON.stringify({id,method,params}));});
  for(const width of [390,1280]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
   await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?width='+width});
   let result;
   for(let i=0;i<65&&!result;i++){await wait(90);result=(await call('Runtime.evaluate',{expression:"document.getElementById('result')?.textContent"})).result.value;}
   if(result!=='PASS')throw Error('Browser '+width+'px '+result);
   console.log('PASS '+width+'px: review, two approvals, private note, correction and empty queue');
  }
 }finally{ws?.close();child.kill();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 if(path.dirname(out)===os.tmpdir()&&path.basename(out).startsWith('sales-review-qa-')){
  await wait(300);try{fs.rmSync(out,{recursive:true,force:true,maxRetries:3});}catch{}
 }
});
