const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync,spawn} = require('node:child_process');
const {createServer} = require('node:http');
const {createRequire} = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname,'..');
const output = process.env.BATCH_PDF_QA_DIR || fs.mkdtempSync(path.join(os.tmpdir(),'batch-pdf-'));
const chrome = process.env.CHROME_BIN || [
 'C:/Program Files/Google/Chrome/Application/chrome.exe',
 '/usr/bin/chromium',
 '/usr/bin/google-chrome',
].find(fs.existsSync);
assert.ok(chrome,'Set CHROME_BIN');
fs.mkdirSync(output,{recursive:true});
const localRequire = createRequire(path.join(root,'package.json'));
const zx = createRequire(localRequire.resolve('@zxing/browser'))('@zxing/library');
const cache = new Map();
function load(file){
 if(cache.has(file))return cache.get(file);
 const exports = {};
 cache.set(file,exports);
 const code = ts.transpileModule(fs.readFileSync(file,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
 }).outputText;
 vm.runInNewContext(code,{exports,URLSearchParams,require:specifier=>{
  if(specifier==='./authorization')return {AccessError:Error};
  if(specifier==='@bwip-js/generic')return localRequire(path.join(root,'node_modules/@bwip-js/generic/dist/bwip-js-gen.mjs'));
  return specifier.startsWith('.')?load(path.resolve(path.dirname(file),specifier+'.ts')):localRequire(specifier);
 }});
 return exports;
}

function run(command,args){
 const result = spawnSync(command,args,{windowsHide:true,encoding:'utf8',timeout:60000,maxBuffer:20*1024*1024});
 assert.equal(result.status,0,String(result.error||result.stderr));
 return result.stdout;
}

function verifyCodes(file,expected,formats=[zx.BarcodeFormat.CODE_128,zx.BarcodeFormat.QR_CODE]){
 const prefix = path.join(output,'thermal-203dpi');
 run('pdftoppm',['-f','1','-l','1','-singlefile','-r','203',file,prefix]);
 const ppm = fs.readFileSync(prefix+'.ppm');
 const header = /^P6\s+(\d+)\s+(\d+)\s+255\r?\n/.exec(ppm.toString('latin1',0,100));
 assert.ok(header);
 const w = Number(header[1]), h = Number(header[2]);
 const gray = new Uint8ClampedArray(w*h);
 for(let pixel=0;pixel<gray.length;pixel++)gray[pixel]=ppm[header[0].length+pixel*3];
 const bitmap = new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(gray,w,h)));
 for(const format of formats){
  const hints = new Map([[zx.DecodeHintType.POSSIBLE_FORMATS,[format]],[zx.DecodeHintType.TRY_HARDER,true]]);
  assert.equal(new zx.MultiFormatReader().decode(bitmap,hints).getText(),expected);
 }
 // The last millimetre of the printed label is blank rather than carrying page furniture.
 assert.ok(gray.slice(w*(h-7)).every(pixel=>pixel>250));
}

async function verifyViewer(markup,test=false){
 const probe = `<script>
 const panel=document.getElementById('batch-pdf-viewer');
 const report=body=>fetch('/result',{method:'POST',body});
 window.print=()=>report('Unexpected browser print');
 document.querySelector('.direct-label').requestPrint=test=>{
  void report(panel.hidden&&test===${test}?'PASS':'PDF viewer did not send the correct print request');
 };
 new MutationObserver(()=>{
  if(panel.hidden)return;
  const canvas=panel.querySelector('canvas');
  const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  if(!panel.querySelector('[data-download]').href.startsWith('blob:')||
     !pixels.some((pixel,index)=>index%4===0&&pixel<80)){
   void report('PDF was not rendered');return;
  }
  panel.querySelector('[data-print]').click();
 }).observe(panel,{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(()=>{
  const status=document.getElementById('batch-pdf-status').textContent;
  if(status.startsWith('ساخت PDF لیبل انجام نشد'))void report(status);
 }).observe(document.getElementById('batch-pdf-status'),{childList:true});
 </script>`;
 const result=await runBrowserProbe(markup,probe,test?'viewer-test':'viewer',test?'test':'1');
 assert.equal(result.toString(),'PASS');
}

async function runBrowserProbe(markup,probe,name,action='1'){
 const html = markup.replace('</body>',probe+'</body>');
 const assets = new Map([
  ['/label-pdf/batch-viewer.mjs','text/javascript'],
  ['/label-pdf/pdfjs-6.5.438/pdf.min.mjs','text/javascript'],
  ['/label-pdf/pdfjs-6.5.438/pdf.worker.min.mjs','text/javascript'],
  ['/fonts/Vazirmatn.woff2','font/woff2'],
  ['/brand/nafasyar-logo.png','image/png'],
 ]);
 let finish;
 const result = new Promise(resolve=>{finish=resolve;});
 const server = createServer((req,res)=>{
  const url = new URL(req.url,'http://localhost');
  if(url.pathname==='/batch'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; img-src blob: 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; worker-src 'self'; connect-src 'self'"});
   res.end(html);
  }else if(url.pathname==='/result'&&req.method==='POST'){
   const chunks=[];
   req.on('data',chunk=>chunks.push(chunk));
   req.on('end',()=>{res.writeHead(204).end();finish(Buffer.concat(chunks));});
  }else if(assets.has(url.pathname)){
   res.writeHead(200,{'Content-Type':assets.get(url.pathname)});
   res.end(fs.readFileSync(path.join(root,'public',url.pathname)));
  }else res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run',
  '--user-data-dir='+path.join(output,'chrome-'+name),
  'http://127.0.0.1:'+server.address().port+'/batch?print='+action],
 {windowsHide:true,stdio:'ignore'});
 const timeout=setTimeout(()=>finish(Buffer.from('ERROR Timed out waiting for rendered PDF')),25000);
 browser.once('error',error=>finish(Buffer.from('ERROR '+error.message)));
 try{
  return await result;
 }finally{
  clearTimeout(timeout);
  browser.kill();
  server.close();
  server.closeAllConnections();
 }
}

(async()=>{
 const {batchLabelHtml,batchLabelOptions} = load(path.join(root,'lib/batch-labels.ts'));
 const batch = {id:'test-batch',data:{code:'991002-14050812-001',part:'ابر آکوستیک',partCode:'991002'}};
 const longName='فیلتر ورودی هوای تقویت‌شده مدل بزرگ مخصوص دستگاه اکسیژن‌ساز خانگی سری جدید';
 const samples = [
  {name:'thermal-45x30',query:'layout=thermal&copies=2',width:45,height:30,pages:2},
  {name:'roll-test-row',query:'layout=roll&rollWidth=94&columns=2&gapX=2&gapY=2&left=1&top=1&copies=5&print=test',width:94,height:32,pages:1,part:longName},
  {name:'roll',query:'layout=roll&rollWidth=94&columns=2&gapX=2&gapY=2&left=1&top=1&copies=5',width:94,height:32,pages:3},
  {name:'a4',query:'layout=a4&copies=35',width:210,height:297,pages:2},
  {name:'compact-long-name',query:'layout=thermal',size:'width=45&height=30&symbol=qr',width:45,height:30,pages:1,part:longName,truncated:true},
  {name:'compact-unbroken-name',query:'layout=thermal',size:'width=45&height=30&symbol=qr',width:45,height:30,pages:1,part:'اکسیژن‌ساز'.repeat(18),truncated:true},
  {name:'opening-long-name',query:'layout=thermal&location=show',size:'width=60&height=75&symbol=qr',width:60,height:75,pages:1,part:longName,truncated:false},
 ];
 for(const sample of samples){
  const query = new URLSearchParams(sample.query+'&'+(sample.size||'width=45&height=30&symbol=both'));
  const data = {...batch.data,part:sample.part||batch.data.part};
  const markup = await batchLabelHtml({...batch,data},batchLabelOptions(query),false,batch.data.code,'قفسه ۲');
  assert.ok(!markup.includes('window.print()'));
  const probe = `<script>
window.addEventListener('load',async()=>{
 const report=body=>fetch('/result',{method:'POST',body});
 try{
  await batchNamesReady;
  const labels=Array.from(document.querySelectorAll('.label'));
  const visibleNames=labels.map(label=>{
   const name=label.querySelector('.name'),slot=name.getBoundingClientRect();
   const lines=Array.from(name.querySelectorAll('.name-line'));
   if(label.querySelector('.part')||label.textContent.includes('کد کالا'))throw Error('Part code still takes print space');
   if(${sample.name.startsWith('compact-')?'lines.length!==3':sample.part?'lines.length<2||lines.length>3':'lines.length!==1'}){
    throw Error('Unexpected number of product name lines');
   }
   for(const line of lines){
    const range=document.createRange();
    range.selectNodeContents(line);
    const box=line.getBoundingClientRect(),text=range.getBoundingClientRect();
    if(box.top<slot.top-.1||box.bottom>slot.bottom+.1||text.left<slot.left-.1||text.right>slot.right+.1){
     throw Error('Product name overflowed its print area');
    }
   }
   for(const other of label.querySelectorAll('.product-logo,.brand-rule,.symbols,.batch,.part,.storage')){
    const box=other.getBoundingClientRect();
    const overlap=Math.min(box.right,slot.right)-Math.max(box.left,slot.left)>.1&&
     Math.min(box.bottom,slot.bottom)-Math.max(box.top,slot.top)>.1;
    if(overlap)throw Error('Name overlaps '+other.className);
   }
   return lines.map(line=>line.textContent);
  });
  const expectedName=${JSON.stringify(data.part)};
  const name=visibleNames[0].join(' ');
  const truncated=${JSON.stringify(sample.truncated??null)};
  if(truncated===true&&(!name.endsWith('…')||!expectedName.replaceAll(' ','').startsWith(name.slice(0,-1).replaceAll(' ','')))){
   throw Error('Long name should end with an ellipsis');
  }
  if(truncated===false&&name!==expectedName)throw Error('The full name fits this label');
  const printed=[];
  const originalFill=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(text,...args){
   if(visibleNames[0].includes(text))printed.push(text);
   return originalFill.call(this,text,...args);
  };
  const pdf=await buildBatchLabelPdf();
  if(printed.join('|')!==visibleNames.flat().join('|'))throw Error('PDF and preview product names differ');
  printed.length=0;
  const bitmap=await buildBatchLabelPdf(labels[0]);
  if(!bitmap.width||!bitmap.height||printed.join('|')!==visibleNames[0].join('|')){
   throw Error('Direct print and preview product names differ');
  }
  CanvasRenderingContext2D.prototype.fillText=originalFill;
  await report(pdf);
 }catch(error){await report('ERROR '+error.message)}
});
</script>`;
  const content=await runBrowserProbe(markup,probe,sample.name);
  assert.equal(content.subarray(0,5).toString(),'%PDF-',content.subarray(0,300).toString());
  assert.doesNotMatch(content.toString('latin1'),/\/(URI|Annots|CreationDate|Metadata)\b/);
  const pdf = path.join(output,sample.name+'.pdf');
  fs.writeFileSync(pdf,content);
  const info = run('pdfinfo',[pdf]);
  assert.match(info,new RegExp('Pages:\\s+'+sample.pages+'\\b'));
  const dimensions = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info);
  assert.ok(dimensions);
  for(const [i,mm] of [sample.width,sample.height].entries()){
   assert.ok(Math.abs(Number(dimensions[i+1])*25.4/72-mm)<.03,info);
  }
  if(sample.name==='thermal-45x30')verifyCodes(pdf,batch.data.code);
  if(sample.name==='compact-long-name'||sample.name==='opening-long-name')verifyCodes(pdf,batch.data.code,[zx.BarcodeFormat.QR_CODE]);
  console.log('PASS',sample.name,sample.pages+' page(s)',sample.width+'×'+sample.height+' mm');
 }
 const viewerQuery = new URLSearchParams('layout=thermal&width=45&height=30&copies=2');
 await verifyViewer(await batchLabelHtml(batch,batchLabelOptions(viewerQuery),true));
 const testQuery = new URLSearchParams('layout=roll&width=45&height=30&copies=3&columns=2&rollWidth=92&print=test');
 await verifyViewer(await batchLabelHtml(batch,batchLabelOptions(testQuery),true),true);
 console.log('PASS print request opens the generated PDF in the site viewer and routes printing to the direct thermal printer');
 console.log('PASS Code 128 and QR at 203 dpi from the actual 45×30 PDF. Footer is blank.');
 console.log(output);
})().catch(error=>{console.error(error);process.exitCode=1});
