const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const ts = require('typescript');
const zx = createRequire(require.resolve('@zxing/browser'))('@zxing/library');
const root = path.resolve(__dirname,'..');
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
(async()=>{
  const {batchLabelHtml,batchLabelOptions}=load(path.join(root,'lib/batch-labels.ts'));
  let code='991002-14050812-001';
  const query=new URLSearchParams('layout=thermal&symbol=both&width=45&height=30&copies=2');
  const zebra=process.argv.includes('--zebra'),delta=process.argv.includes('--delta');
  const multi=process.argv.includes('--multi');
  if(multi){query.set('layout','roll');query.set('columns','2');query.set('rollWidth','92');query.set('copies','3');}
  const opening=process.argv.includes('--opening');
  const largeOpening=opening&&process.argv.includes('--large');
  if(opening){
    for(const key of ['width','height','symbol','copies'])query.delete(key);
    code='907046694235-14050925-001';
    if(largeOpening){query.set('width','60');query.set('height','75');query.set('location','show');query.set('copies','2');}
  }
  const changedCopies=process.argv.includes('--changed-copies');
  if(changedCopies)query.set('copies','1');
  const location=opening?'راهرو ۲، قفسه ۳، طبقه ۱':'';
  const part=opening?'فیلتر ورودی هوای تقویت‌شده مدل بزرگ مخصوص دستگاه اکسیژن‌ساز خانگی':'ابر آکوستیک';
  let html=await batchLabelHtml({id:'sample',data:{code,part,partCode:'991002',openingLocation:location}},batchLabelOptions(query),false,code,location);
  const receipt=process.argv.includes('--receipt');
  if(receipt){
    const {directLabelPanel}=load(path.join(root,'lib/direct-label.ts'));
    const {qrcode,drawingSVG}=require(path.join(root,'node_modules/@bwip-js/generic/dist/bwip-js-gen.mjs'));
    const qr=qrcode({bcid:'qrcode',text:code,scale:2,padding:4},drawingSVG());
    html='<html><style>article{width:60mm;height:40mm;}article svg{width:28mm;height:28mm}</style><body>'+directLabelPanel(60,40,'article')+'<article>'+qr+'</article></body></html>';
  }
  const asset=process.argv.includes('--asset');
  if(asset){
    for(const key of ['width','height','layout'])query.delete(key);
    const id='00000000-0000-4000-8000-000000000001';
    code='NAFASYAR-ASSET/1:'+id;
    html=await load(path.join(root,'lib/asset-print.ts')).assetPrintHtml({id,name:'چاپگر لیبل',code:'AM-001245',registrationNumber:3},query,[],false,false);
    assert.ok(html.includes('class="label approved-asset"'));
  }
  const device=process.argv.includes('--device');
  if(device){
    const {serviceDeviceQr}=load(path.join(root,'lib/service-device-contract.ts'));
    code=serviceDeviceQr('LEGACY-01');
    html=await load(path.join(root,'lib/device-label-print.ts')).deviceLabelHtml('اکسیژن‌ساز خانگی','LEGACY-01',code,true);
  }
  let finish;
  const done=new Promise(resolve=>finish=resolve);
  const probe=`<script>
  const originalFetch=window.fetch;
  window.fetch=(url,args)=>String(url).startsWith('http://127.0.0.1:18743/')?originalFetch('/mock/'+url.split('/').pop(),args):originalFetch(url,args);
  window.addEventListener('load',async()=>{
    if(${asset}){
      document.querySelector('#label-options button[name="print"][value="1"]').click();
    }else if(${device}){
      const viewer=document.getElementById('batch-pdf-viewer');
      new MutationObserver(()=>{
        if(viewer.hidden)return;
        const download=viewer.querySelector('[data-download]');
        if(download.download!=='device-label.pdf'||!download.href.startsWith('blob:')){
          void originalFetch('/status',{method:'POST',body:'Device label did not open the shared PDF viewer'});
          return;
        }
        viewer.querySelector('[data-print]').click();
      }).observe(viewer,{attributes:true,attributeFilter:['hidden']});
      const status=document.getElementById('batch-pdf-status');
      new MutationObserver(()=>{
        if(status.textContent.startsWith('ساخت PDF لیبل انجام نشد'))void originalFetch('/status',{method:'POST',body:status.textContent});
      }).observe(status,{childList:true});
    }else{
      if(${opening&&!largeOpening}){
        await batchNamesReady;
        const code=document.querySelector('.compact-product .batch');
        if(!code||code.scrollWidth>code.clientWidth||document.querySelector('.sheet .storage')){
          await originalFetch('/status',{method:'POST',body:'Clipped opening code or unexpected location'});
          return;
        }
      }
      await document.querySelector('[data-connect]').onclick();
      const reported=document.querySelector('[data-version-text]'),update=document.querySelector('[data-get-update]');
      if(!reported?.getClientRects().length||!reported.textContent.includes('آخرین نسخه 1.2.4')||!reported.textContent.includes('${zebra||delta?process.env.LABEL_BRIDGE_VERSION||"1.2.4":"1.0.0"}')||!update?.hasAttribute('download'))throw Error('Missing local print version or installer');
      const send=document.querySelector('[data-send]');
      if(document.querySelector('[data-printer-settings]')){
        const settings=document.querySelector('[data-printer-settings]');
        if(send.closest('details')||!send.getClientRects().length||!settings.querySelector('[data-install]')||!settings.querySelector('[data-printer]')||!settings.querySelector('[data-test]')||!settings.querySelector('[data-x]')||!settings.querySelector('[data-y]'))throw Error('Missing direct print controls');
        if(!document.querySelector('.settings #roll-settings')||!document.querySelector('.pdf-options #batch-pdf-submit'))throw Error('Missing roll or PDF controls');
      }
      if(${changedCopies}){
        const form=document.getElementById('label-options');
        const copies=form.elements.namedItem('copies'),width=form.elements.namedItem('width');
        const originalWidth=width.value;
        copies.value='0';
        send.click();
        copies.value='${multi?3:2}';
        width.value='46';
        send.click();
        if(!document.querySelector('[data-status]').textContent.startsWith('تنظیمات تغییر کرده')){
          await originalFetch('/status',{method:'POST',body:'Changed width must still require a preview'});
          return;
        }
        width.value=originalWidth;
      }
      send.click();
    }
    new MutationObserver(()=>{const s=document.querySelector('[data-status]').textContent;if(!s.startsWith('آماده‌سازی لیبل')&&!s.startsWith('رابط چاپ متصل است'))originalFetch('/status',{method:'POST',body:s});}).observe(document.querySelector('[data-status]'),{childList:true});
  });</script>`;
  let job;
  let submissions=0;
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1').pathname;
    if(url==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; style-src 'unsafe-inline'; font-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'"});res.end(html.replace('</body>',probe+'</body>'));return;}
    if(url==='/mock/printers'){res.end(JSON.stringify(zebra||delta?{printers:['Test'],labels:[{name:'Test',model:zebra?'gx430t':'2120t'}],version:process.env.LABEL_BRIDGE_VERSION||'1.2.4'}:{printers:['Test G500'],version:'1.0.0'}));return;}
    if(url==='/mock/jobs'||url==='/status'){
      let body='';for await(const part of req)body+=part;
      if(url.endsWith('jobs')){submissions++;job=JSON.parse(body);res.end('{"queued":true}');}
      else{res.end();finish(body);}return;
    }
    const file=['/label-printer/direct.js','/label-printer/html2canvas.min.js','/label-pdf/batch-viewer.mjs','/label-pdf/pdfjs-6.5.438/pdf.min.mjs','/label-pdf/pdfjs-6.5.438/pdf.worker.min.mjs','/fonts/Vazirmatn.woff2','/brand/nafasyar-logo.png'].includes(url)&&path.join(root,'public',url);
    if(file&&fs.existsSync(file)){res.writeHead(200,{'Content-Type':/m?js$/.test(file)?'text/javascript':file.endsWith('.png')?'image/png':'font/woff2'});res.end(fs.readFileSync(file));}else res.writeHead(404).end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const child=spawn(chrome,['--headless=new','--disable-gpu','--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'direct-label-')),'http://127.0.0.1:'+server.address().port+(device?'/?print=1':'')],{stdio:'ignore',windowsHide:true});
  const timer=setTimeout(()=>finish('browser timeout'),40000);
  try{
    const status=await done;
    assert.ok(job,status);
    assert.equal(submissions,1);
    if(zebra||delta)assert.equal(job.model,zebra?'gx430t':'2120t');
    assert.deepEqual([job.width,job.height,job.pages.length],zebra?[540,360,opening&&!changedCopies?1:2]:device?[360,240,1]:multi?[736,240,2]:receipt?[480,320,1]:largeOpening?[480,600,2]:opening&&!changedCopies?[360,240,1]:[360,240,2]);
    if(changedCopies&&!multi)assert.equal(job.pages[0],job.pages[1]);
    if(multi){
      const stride=Math.ceil(job.width/8);
      const last=Buffer.from(job.pages[1],'hex');
      assert.ok(last.some(byte=>byte),'Last row must contain a label');
      for(let y=0;y<job.height;y++)assert.ok(last.subarray(y*stride+47,(y+1)*stride).every(byte=>byte===0));
    }
    const bytes=Buffer.from(job.pages[0],'hex'),gray=new Uint8ClampedArray(job.width*job.height);
    for(let i=0;i<gray.length;i++)gray[i]=(bytes[Math.floor(i/job.width)*Math.ceil(job.width/8)+((i%job.width)>>3)]&(128>>((i%job.width)%8)))?0:255;
    if(asset&&!zebra){
      const rows=Array.from({length:job.height},(_,y)=>gray.subarray(y*job.width,(y+1)*job.width));
      const ink=row=>row.includes(0);
      assert.equal(rows.findIndex(ink),7,'asset logo top');
      assert.equal(rows.findIndex(row=>ink(row.subarray(0,160))),35,'QR top');
      assert.ok(rows.slice(-4).every(row=>!ink(row)),'keep the bottom of the asset number inside the label');
      assert.ok(rows.slice(192).some(row=>ink(row.subarray(180))),'asset number present');
      assert.equal(job.pages[0],job.pages[1],'no cumulative offset on further copies');
    }
    const bitmap=new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(gray,job.width,job.height)));
    for(const format of (device||receipt||asset||opening?[zx.BarcodeFormat.QR_CODE]:[zx.BarcodeFormat.QR_CODE,zx.BarcodeFormat.CODE_128])){
      const hints=new Map([[zx.DecodeHintType.POSSIBLE_FORMATS,[format]],[zx.DecodeHintType.TRY_HARDER,true]]);
      if(multi){
        for(const offset of [0,376]){
          const cropped=new Uint8ClampedArray(360*240);
          for(let y=0;y<240;y++)cropped.set(gray.subarray(y*736+offset,y*736+offset+360),y*360);
          const region=new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(cropped,360,240)));
          assert.equal(new zx.MultiFormatReader().decode(region,hints).getText(),code);
        }
      }else assert.equal(new zx.MultiFormatReader().decode(bitmap,hints).getText(),code);
    }
    console.log(job.model,job.width,job.height,device?'PASS 45x30 mm device label through shared PDF viewer and label print queue with decodable device QR':multi?'PASS two-column 92 mm roll, both codes readable in each column, partial final row':asset?'PASS approved asset layout at 45x30 mm with decodable asset QR':receipt?'PASS single receipt label QR at 60x40 mm':largeOpening?'PASS two opening batch labels at 60x75 mm, with a readable QR':opening?'PASS compact opening batch at 45x30 mm, with a readable QR':'PASS direct print actual batch page: selected printer, two 45x30 mm labels, QR and Code128 decoded.');
  }finally{clearTimeout(timer);child.kill();server.close();server.closeAllConnections();}
})().catch(e=>{console.error(e);process.exitCode=1;});
