const assert=require('node:assert/strict');
module.exports=(page,width)=>{
 const version={name:'سنسور اکسیژن',version:'R2.13',id:'firmware:'+'a'.repeat(64),hash:'c'.repeat(64),eligible:true};
 const policy={revision:3,lab:[],production:version};
 const id='17111100ca0000002f010000';
 let session,granted=0,synced=false;
 const matches=r=>r.url().includes('/oxygen/managed')||r.url().includes(':18746/')&&r.postData()?.includes('HN-O2-213');
 async function reply(route){
  const r=route.request(),u=new URL(r.url()),c=r.postDataJSON()||{};
  const send=json=>route.fulfill({json});
  if(u.port==='18746'){
   assert.equal(c.protocol,'HN-O2-213');
   if(c.action==='o213-open'){session=c.run;return send({run:session,phase:'opening'})}
   assert.equal(c.run,session);
   if(c.action==='o213-grant'){
    assert.equal(c.envelope,'fixture');granted++;
    return send({run:session,phase:'authorizing'});
   }
   assert.equal(c.action,'o213-state');
   return send({multi213:true,minutes:granted?479:0,operatorName:'اپراتور تمرینی',run:session,agent:'a'.repeat(511)+'1',job:session,uid:id,op:granted?'continue213':'erase213',phase:granted?'open':'request',results:synced?2:0,
    notice:granted?'ثبت و بازخوانی دو نقطه تأیید شد. • '+(synced?'در هم‌نفس ثبت شد.':'در صف ارسال به هم‌نفس'):''});
  }
  if(c.action){
   assert.equal(c.action,'shift213');assert.equal(c.role,'board-operator');assert.equal(c.channel,'production');
   assert(!c.uid&&!c.task);return send({envelope:'fixture'});
  }
  if(u.searchParams.has('summary')){
   assert.equal(u.searchParams.get('role'),'admin');
   const name=u.searchParams.get('operator'),day=u.searchParams.get('from');
   const a={day,name:'اپراتور اول',sensors:1,programmed:1,failed:0,calibrated:1,unfinished:0};
   const b={day,name:'اپراتور دوم',sensors:1,programmed:1,failed:0,calibrated:0,unfinished:1};
   return send({totals:name?a:{sensors:2,programmed:2,failed:0,calibrated:1,unfinished:1},items:name?[a]:[a,b],more:false});
  }
  if(u.searchParams.has('history'))return send({items:['R2.13','R2.8'].map((version,i)=>({
   id:i,at:'2026-12-11T08:30:00Z',uid:id,by:'مسئول تست',version,channel:'production',op:i?'finish':'auto213',
   points:i?[2100,9000,9600]:[2100,9600],gain:i?1000:undefined,status:'ok'
  })),more:false});
  return send({policy,items:[version],more:false});
 }
 async function test(role,shot){
  const by=t=>page.getByText(t,{exact:true});
  if(role==='firmware-engineer'){await by('جزئیات').waitFor();return}
  if(role!=='board-operator'){
   await page.locator('.hn-board-open').click();
   if(role==='admin'||role==='technical'){
    if(role==='admin')await by('برنامه‌های تولید').click();
    const desk=page.locator('.ox83').filter({hasText:'O2-K6T6'});
    await desk.locator('summary').click();await desk.getByText('لغو مجوز',{exact:true}).waitFor();
    await shot('213-'+role);
    if(role==='admin'){
     await by('سوابق و نتایج').click();await by('گزارش تولید سنسور اکسیژن').click();
     const report=page.locator('.ox-production');
     await report.locator('tbody tr').nth(1).waitFor();
     assert.equal(await report.locator('.ox-counts strong').first().textContent(),'۲');
     assert(await report.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
     await shot('213-report');
     await report.getByPlaceholder('همهٔ اپراتورها').fill('اول');
     await report.getByLabel('از تاریخ شمسی').fill('۱۴۰۵/۰۱/۰۱');
     await by('نمایش گزارش').click();
     await report.locator('tbody tr').nth(1).waitFor({state:'detached'});
     await report.locator('tbody tr').first().waitFor();
     assert.equal(await report.locator('.ox-counts strong').first().textContent(),'۱');
    }else assert.equal(await page.locator('.ox-production').count(),0);
   }
   assert.equal(await by('باز کردن پنل ۲.۱۳').count(),0);return;
  }
  await by('سنسور اکسیژن').click();
  const open=by('باز کردن پنل ۲.۱۳');await open.waitFor();
  assert.equal(await page.locator('.ox-slide').count(),0);
  await shot('213-operator');
  await open.click();
  await page.getByText(/بدون اینترنت هم ادامه دارد/).waitFor();
  await page.getByText(/در صف ارسال به هم‌نفس/).waitFor();
  await shot('213-queued');
  assert.equal(granted,1);synced=true;
  await page.getByText(/در هم‌نفس ثبت شد/).waitFor();
  await shot('213-synced');
  assert.equal(await page.evaluate(()=>window.fixtureURL),'hn-o213://open/'+session);
  assert(await open.isDisabled());assert.equal(granted,1);
  await by('سوابق سنسور اکسیژن').click();
  await by('21.00 / 96.00').waitFor();await by('21.00 / 90.00 / 96.00').waitFor();
  await shot('213-history');
  console.log('PASS production-only launch, no 8.3 controls, single grant, mixed history',width);
 }
 return {matches,reply,test};
};
