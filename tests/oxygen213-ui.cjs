const assert=require('node:assert/strict');
module.exports=(page,width)=>{
 const version={name:'سنسور اکسیژن',version:'R2.13',id:'firmware:'+'a'.repeat(64),hash:'c'.repeat(64),eligible:true};
 const policy={revision:3,lab:[],production:version};
 const id='17111100ca0000002f010000';
 let session,granted=0;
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
   return send({run:session,agent:'a'.repeat(511)+'1',job:session,uid:id,op:'auto213',phase:granted?'open':'request',results:granted,notice:granted?'ثبت و بازخوانی دو نقطه تأیید شد.':''});
  }
  if(c.action){
   assert.equal(c.action,'issue');assert.equal(c.role,'board-operator');assert.equal(c.channel,'production');
   assert.equal(c.uid,id);assert.deepEqual(c.task,{op:'auto213'});return send({envelope:'fixture'});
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
   }
   assert.equal(await by('باز کردن پنل ۲.۱۳').count(),0);return;
  }
  await by('سنسور اکسیژن').click();
  const open=by('باز کردن پنل ۲.۱۳');await open.waitFor();
  assert.equal(await page.locator('.ox-slide').count(),0);
  await shot('213-operator');
  await open.click();
  await page.getByText(/ثبت و بازخوانی دو نقطه تأیید شد/).waitFor();
  assert.equal(await page.evaluate(()=>window.fixtureURL),'hn-o213://open/'+session);
  assert(await open.isDisabled());assert.equal(granted,1);
  await by('سوابق سنسور اکسیژن').click();
  await by('21.00 / 96.00').waitFor();await by('21.00 / 90.00 / 96.00').waitFor();
  await shot('213-history');
  console.log('PASS production-only launch, no 8.3 controls, single grant, mixed history',width);
 }
 return {matches,reply,test};
};
