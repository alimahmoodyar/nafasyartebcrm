const fs=require('node:fs'),path=require('node:path'),root=process.cwd(),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[root,path.resolve(process.execPath,'../..')]}));
(async()=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`import React from 'react'; import {createRoot} from 'react-dom/client';
 import {FirmwarePanel} from './components/trace/firmware-panel';
 const role=location.search.slice(1);
 createRoot(document.getElementById('root')).render(<FirmwarePanel demo={false} write={role!=='reader'} onSaved={()=>{}}/>);`;
 const id=path.resolve('firmwareFixture.tsx');
 const res=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':root}},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('firmwareFixture'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'firmwareFixture',formats:['iife'],name:'Fixture'}}});
 const out=(Array.isArray(res)?res[0]:res).output;
 const js=out.find(x=>x.type==='chunk').code;
 const postcss=require(require.resolve('postcss',{paths:[require.resolve('@tailwindcss/postcss')]}));
 const globalCSS=fs.readFileSync('app/globals.css','utf8').replace('@import "tailwindcss";','@import "tailwindcss" source(none);')+
 '\n@source "../components/ui";\n@source "../components/trace/firmware-panel.tsx";';
 const compiled=await postcss([require('@tailwindcss/postcss')({base:root})]).process(globalCSS,{from:path.resolve('app/globals.css')});
 const css=compiled.css+out.filter(x=>x.type==='asset'&&x.fileName.endsWith('.css')).map(x=>x.source).join('')+'@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,'+fs.readFileSync('public/fonts/Vazirmatn.woff2').toString('base64')+')} body{font-family:Vazirmatn,sans-serif;padding:12px}';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
  const qc=require('../lib/board-station-lab.json').find(v=>v.label?.startsWith('QC Reset R1'));
  const detail=fs.readFileSync('drizzle/0050_sa10_qc_reset_r1_notes.sql','utf8').match(/json_object\('notes','([^']+)'\)/)[1];
  const row={id:qc.versionId,created:'2026-12-16T13:00:00Z',kind:'firmware',data:{name:'SOSHYA LAB',
   version:'qc-reset-r1-26f9726c',deviceModel:'SA10',board:qc.board,notes:detail,fileHash:qc.sha256,
   fileName:'SA10_5600_500_QC_Reset_R1.hex',fileUploadedAt:'2026-12-16T13:00:01Z',fileSize:'158252'}};
  const calls=[];
  await page.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><style>'+css+'</style><body><div id="root"></div></body></html>'});
   if(url.pathname!=='/api/firmware')return route.abort();
   if(request.method()==='GET')return route.fulfill({json:{canEditNotes:page.url().endsWith('?admin'),records:[row]}});
   assert.equal(request.method(),'PATCH');
   const data=request.postDataJSON();calls.push(data);
   if(calls.length===1)return route.fulfill({status:409,json:{error:'توضیحات تغییر کرده است.'}});
   return route.fulfill({json:{record:{...row,data:{...row.data,notes:data.notes}}}});
  });
  const dialog=page.getByRole('dialog'),button=name=>dialog.getByRole('button',{name,exact:true});
  async function check(label){
   await page.evaluate(()=>document.fonts.ready);
   await dialog.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
   const rect=await dialog.boundingBox();
   assert.ok(rect.x>=-1&&rect.x+rect.width<=width+1&&rect.y>=-1&&rect.y+rect.height<=845,JSON.stringify(rect));
   assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'dialog overflow');
   if(process.env.QA_IMAGES)await page.screenshot({path:path.join(process.env.QA_IMAGES,label+'-'+width+'.png')});
  }
  for(const role of ['reader','engineer','admin']){
   await page.goto('http://127.0.0.1/?'+role);
   await page.addScriptTag({content:js});
   await page.getByText('جزئیات',{exact:true}).click();
   await button('دانلود فایل HEX').waitFor();
   await check(role);
   assert.ok((await dialog.innerText()).includes('F-ACS'));
   assert.equal(await button('ویرایش توضیحات').count(),role==='admin'?1:0);
   if(role!=='admin')continue;
   await button('ویرایش توضیحات').click();
   const field=dialog.locator('textarea'),save=button('ذخیرهٔ توضیحات');
   assert.equal(await field.inputValue(),detail);assert.ok(await save.isDisabled());
   await field.fill('   ');assert.ok(await save.isDisabled());await button('انصراف').click();
   assert.equal(calls.length,0);
   await button('ویرایش توضیحات').click();
   assert.equal(await field.inputValue(),detail);
   await check('edit');
   await field.fill('متن آزمون\nسطر دوم');await save.click();
   await dialog.getByRole('alert').waitFor();assert.equal(await field.inputValue(),'متن آزمون\nسطر دوم');
   await save.click();await dialog.getByRole('status').waitFor();
   assert.equal(calls.length,2);
   assert.deepEqual(calls[1],{id:row.id,previousNotes:detail,notes:'متن آزمون\nسطر دوم'});
   await check('saved');
   await page.keyboard.press('Escape');
   await page.getByText('جزئیات',{exact:true}).click();
   assert.equal(await dialog.getByText('متن آزمون سطر دوم').count(),1);
   await button('دانلود فایل HEX').waitFor();
  }
  assert.deepEqual(errors,[]);await page.close();
  console.log('Firmware panel passed',width);
 }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
