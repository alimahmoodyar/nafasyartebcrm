const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
const {DecodeHintType,RGBLuminanceSource,BinaryBitmap,HybridBinarizer,QRCodeReader}=require(require.resolve('@zxing/library',{paths:[require.resolve('@zxing/browser')]}));
const dir=process.env.WAREHOUSE_QA_DIR;
function verifyCode(pdf,index,expected,dpi){
 const raw=execFileSync('pdftoppm',['-f',String(index),'-l',String(index),'-singlefile','-gray','-r',String(dpi),pdf],{maxBuffer:15000000,windowsHide:true});
 const [header,w,h]=raw.toString('ascii',0,80).match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);
 const pixels=new Uint8ClampedArray(raw.subarray(header.length));
 assert.equal(pixels.length,w*h);
 // Simulate a hand scanner aimed at the code, and a scanner searching the full sheet.
 const edge=Math.round(dpi*52/25.4);
 const bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels,+w,+h)));
 for(const focused of [true,false]){
  const hints=focused?undefined:new Map([[DecodeHintType.TRY_HARDER,true]]);
  const target=focused?bitmap.crop(0,+h-edge,edge,edge):bitmap;
  let result;
  try{result=new QRCodeReader().decode(target,hints)}
  catch(e){
   if(!['NotFoundException','ChecksumException','FormatException'].includes(e.constructor.name)) throw e;
   console.log('Retry 180 degrees',focused?'corner':'page',index,dpi);
   const rotated=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels.slice().reverse(),+w,+h)));
   result=new QRCodeReader().decode(focused?rotated.crop(+w-edge,0,edge,edge):rotated,hints);
  }
  assert.equal(result.getText(),expected);
 }
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await browser.newPage({javaScriptEnabled:false});
  await page.route('**/*',r=>r.request().url()==='http://localhost/brand/nafasyar-logo.png'
   ?r.fulfill({contentType:'image/png',path:path.resolve('public/brand/nafasyar-logo.png')}):r.abort());
  for(const name of ['label','long','multi']){
   const input=path.join(dir,name+'.html');
   assert.ok(fs.existsSync(input),'Run shipping-packages.cjs with WAREHOUSE_QA_DIR first');
   await page.setContent(fs.readFileSync(input,'utf8').replace('<html lang="fa" dir="rtl">','<html lang="fa" dir="rtl"><base href="http://localhost/">'));
   assert.ok(await page.locator('article').evaluateAll(items=>items.length>0&&items.every(el=>el.querySelector('header img')?.naturalWidth>0)));
   if(name==='label'){
    for(const width of [390,1280]){
     await page.emulateMedia({media:'screen'});
     await page.setViewportSize({width,height:950});
     await page.screenshot({path:path.join(dir,'carton-'+width+'.png'),fullPage:true});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
   }
   await page.emulateMedia({media:'print'});
   const pdf=path.join(dir,name+'-A5.pdf');
   const value=await page.pdf({path:pdf,preferCSSPageSize:true});
   const n=(value.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
   const count=await page.locator('article').count();
   console.log(name,'A5 pages',n,'expected',count);
   execFileSync('pdftoppm',['-singlefile','-r','125','-png',pdf,path.join(dir,name+'-paper')],{windowsHide:true});
   assert.match(value.toString('latin1'),/\/MediaBox\s*\[0 0 420(?:\.\d+)? 59[45](?:\.\d+)?\]/);
   assert.equal(n,count);
   const links=await page.locator('.refs').evaluateAll(nodes=>nodes.map(node=>Array.from(node.querySelectorAll('bdi'),e=>e.textContent)));
   for(const [i,[,sale,id]] of links.entries()){
    for(const dpi of [150,300]) verifyCode(pdf,i+1,'NAFASYAR-SHIP/1:'+encodeURIComponent(sale)+':'+id,dpi);
   }
   console.log('PASS',name,'matching carton codes at 150 and 300 dpi');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
