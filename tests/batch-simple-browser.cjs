const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vm = require('node:vm');
const ts = require('typescript');

const root=path.resolve(__dirname,'..');
function load(file) {
  const exports={};
  let code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{exports,URLSearchParams,require(name){
    if(name==='./authorization')return {AccessError:Error};
    if(name==='@bwip-js/generic')return require(path.join(root,'node_modules/@bwip-js/generic/dist/bwip-js-gen.mjs'));
    return name.startsWith('.')?load(path.resolve(path.dirname(file),name+'.ts')):require(name);
  }});
  return exports;
}
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const {batchLabelHtml,batchLabelOptions}=load(path.join(root,'lib/batch-labels.ts'));
 const code='907046694235-14050925-001',loc='A-1-1-2';
 const html=await batchLabelHtml({id:'fake',data:{code,part:'شیرکنترل فلو (بال ولو)',openingLocation:loc}},batchLabelOptions(new URLSearchParams()),false,code,loc,'scan',{templates:[],admin:false,manageUrl:'',selected:''});
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const jobs=[];let connected=true;
  const errors=[];page.on('pageerror',err=>errors.push(err.message));page.setDefaultTimeout(5000);
  let mixed=false,conflict=false;
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url()), pathname=url.pathname;
    if(pathname==='/printers'&&!connected)return r.abort();
    if(pathname==='/printers')return r.fulfill({json:mixed?{version:'1.2.4',printers:['GoDEX G500','Zebra GX430t (USB007)','2120T(Label)'],labels:[{name:'GoDEX G500',model:'g500'},{name:'Zebra GX430t (USB007)',model:'gx430t'},{name:'2120T(Label)',model:'2120t'}]}:{printers:['GoDEX G500'],version:'1.1.0'},headers:{'Access-Control-Allow-Origin':'*'}});
    if(pathname==='/jobs'&&conflict)return r.fulfill({status:412,json:{code:'delta_usb'}});
    if(pathname==='/jobs'){jobs.push(r.request().postDataJSON());return r.fulfill({json:{queued:true},headers:{'Access-Control-Allow-Origin':'*'}})}
    if(pathname==='/')return r.fulfill({contentType:'text/html;charset=utf-8',body:html});
    if(['/fonts/Vazirmatn.woff2','/brand/nafasyar-logo.png','/label-printer/direct.js'].includes(pathname))return r.fulfill({path:path.join(root,'public',pathname)});
    return r.abort()
  });
  await page.addInitScript(()=>{const f=window.fetch;window.fetch=(url,args)=>f(String(url).replace(/^http:\/\/127\.0\.0\.1:1874[23]/,''),args)});
  await page.goto('http://127.0.0.1:18885/');
  await page.waitForFunction(()=>!document.querySelector('[data-send]').disabled,null,{timeout:5000});
  await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);
  const check=await page.evaluate(()=>{const l=document.querySelector('.label'),n=l.querySelector('.batch');return [document.documentElement.scrollWidth,innerWidth,n.scrollWidth,n.clientWidth,l.innerText]});
  console.log(width,check);
  assert(check[0]<=check[1]+1);assert(!check[4].includes('A-1-1-2'));
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/label-'+width+'.png',fullPage:true});
  assert.equal(await page.locator('[name=symbol],[name=location],[name=qrContent],option[value=a4],#save-roll-preset').count(),0);
  assert.equal(await page.locator('[data-printer-settings]').evaluate(d=>d.open),false);
  await page.locator('[data-printer-settings]>summary').click();
  assert.equal(await page.locator('[data-install]').evaluate(d=>d.open),false);
  await page.locator('[name=copies]').fill('3');
  assert.equal(await page.locator('.sheet .label').count(),3);
  await page.locator('[name=copies]').fill('1');
  assert.equal(await page.locator('.sheet .label').count(),1);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/options-'+width+'.png',fullPage:true});
  await page.locator('[data-send]').click({timeout:3000});await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('صف'));
  assert.deepEqual(jobs.map(j=>[j.width,j.height,j.pages.length]),[[360,240,1]]);
  await page.locator('[data-controls] summary').click();
  await page.locator('[data-x]').fill('15');
  await page.locator('[data-test]').click();
  await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('بیرون محدوده'));
  assert.equal(jobs.length,1);
  await page.locator('[data-x]').fill('0.125');
  await page.locator('[data-test]').click();
  await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('صف'));
  assert.equal(jobs.length,2);
  assert.equal(jobs[1].pages.length,1);
  await page.reload();await page.waitForFunction(()=>!document.querySelector('[data-send]').disabled);
  assert.equal(await page.locator('[data-x]').inputValue(),'0.125');
  assert.equal(await page.locator('[data-printer]').inputValue(),'GoDEX G500');
  assert.match(await page.locator('[data-install] a').getAttribute('href'),/HamnafasPrintSetup-1\.2\.4\.exe$/);
  connected=false;await page.reload();
  await page.locator('[data-install] a').waitFor({state:'visible'});
  assert.ok(await page.locator('[data-send]').isDisabled());
  assert.ok(await page.locator('#batch-pdf-submit').isVisible());
  connected=true;await page.locator('[data-connect]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-send]').disabled);
  assert.equal(await page.locator('[data-install]').evaluate(d=>d.open),false);
  assert.equal(jobs.length,2);assert.deepEqual(errors,[]);
  mixed=true;await page.reload();
  await page.waitForFunction(()=>document.querySelector('[data-printer]').options.length===3);
  assert.equal(await page.locator('[data-printer]').inputValue(),'GoDEX G500');
  await page.locator('[data-printer-settings]>summary').click();
  await page.locator('[data-printer]').selectOption('Zebra GX430t (USB007)');
  await page.locator('[data-install]>summary').click();
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/zebra-'+width+'.png',fullPage:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('[data-test]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('صف Zebra'));
  assert.deepEqual([jobs.length,jobs[2].width,jobs[2].height,jobs[2].model,jobs[2].pages.length],[3,540,360,'gx430t',1]);
  await page.reload();await page.waitForFunction(()=>document.querySelector('[data-printer]').value.startsWith('Zebra'));
  await page.locator('[data-printer-settings]>summary').click();
  await page.locator('[data-printer]').selectOption('2120T(Label)');
  await page.locator('[data-test]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('صف 2120T'));
  assert.deepEqual([jobs.length,jobs[3].width,jobs[3].height,jobs[3].model,jobs[3].pages.length],[4,360,240,'2120t',1]);
  conflict=true;
  await page.locator('[data-test]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('وضعیت چاپگر دلتا'));
  assert.equal(jobs.length,4);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/delta-'+width+'.png',fullPage:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS three-printer selection and 45x30 test',width);
  await page.close()
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
