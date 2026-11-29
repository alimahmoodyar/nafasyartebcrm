const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');

const base = 'http://127.0.0.1:18998';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-reload-'));
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
 ['--headless=new','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
 {stdio:'ignore',windowsHide:true});
let socket;
async function waitFor(fn) {
 for(let i=0;i<120;i++){const result=await fn();if(result)return result;await delay(100);}
 throw Error('Timed out: '+fn);
}
async function run(){
 const portFile=path.join(profile,'DevToolsActivePort');
 const port=await waitFor(()=>fs.existsSync(portFile)&&fs.readFileSync(portFile,'utf8').split('\n')[0]);
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
 const pending=new Map();let seq=0;
 socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
 await call('Page.enable');
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`
 const originalFetch=window.fetch.bind(window);
 window.fetch=async(resource,opts)=>{
  const url=new URL(typeof resource==='string'?resource:resource.url,location.href);
  if(!url.pathname.startsWith('/api/'))return originalFetch(resource,opts);
  const id=sessionStorage.getItem('test-user')||'test-admin';
  const data=url.pathname==='/api/session'?{userId:id,name:'مدیر آزمایشی',isAdmin:true,authType:'password',permissions:{read:['device','batch'],write:['device','batch'],eventStages:[],flowRoles:['inventory'],warehouses:['raw'],manualPrograms:[]}}:
   {accountId:id,records:[],entities:[],roles:[],tasks:[],members:[],profiles:[],warehouses:[],canManageWarehouses:true};
  return Response.json(data);
 };
 `});
 const click=label=>evaluate(`[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(label)})?.click()===undefined && [...document.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(label)})`);
 const visible=label=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(label)})`);
 const reload=async()=>{const before=await evaluate('performance.timeOrigin');await call('Page.reload');await waitFor(()=>evaluate('performance.timeOrigin!== '+before));};
 await call('Page.navigate',{url:base});
 for(const label of ['انبار','تنظیمات انبار','انبارها و محل‌های نگهداری']){
  await waitFor(()=>visible(label));await click(label);
 }
 await waitFor(()=>visible('تعریف انبار'));
 // Prove that the common reload path works without the older warehouse hash.
 await evaluate("history.replaceState(history.state,'',location.pathname)");
 await reload();
 await waitFor(()=>visible('تعریف انبار'));
 assert.equal(await evaluate("performance.getEntriesByType('navigation')[0].type"),'reload');
 await evaluate("sessionStorage.setItem('test-user','other-admin')");
 await reload();
 await waitFor(()=>visible('انبار'));
 assert.equal(await visible('تعریف انبار'),false);
 await waitFor(()=>visible('کاربران'));
 await click('کاربران');
 const userPage=()=>evaluate("!document.querySelector('main.personal-home-shell')&&document.body.innerText.includes('افراد و نقش‌ها')");
 await waitFor(userPage);
 await reload();
 await waitFor(userPage);
 await call('Browser.close');
 console.log('PASS actual Chrome reload restores admin warehouse submenus and isolates accounts.');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{socket?.close();chrome.kill();});
