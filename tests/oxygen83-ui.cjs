// HN_O83_UI=1 node tests/board-station-ui.cjs
const assert=require('node:assert/strict');
module.exports=(page,width)=>{
 const version={name:'سنسور اکسیژن',version:'R2.8',id:'firmware:'+'a'.repeat(64),hash:'c'.repeat(64),eligible:true};
 const policy={revision:1,lab:[version],production:version};
 const ids=['17111100ca0000002f010000','28222200ca0000002f010000'];
 let board=0,w,task,commits=0,probes=0,corrupt=false;
 const by=name=>page.getByText(name,{exact:true});
 const metrics=page.locator('.ox-metrics strong');
 const reset=()=>{
  w=Array(64).fill(0);
  Object.assign(w,{8:11,10:1670,11:2470,12:270,13:264,17:9600,18:956,47:960*65536,39:0x52323854,44:1,45:1,61:48});
 };
 reset();
 const matches=r=>r.url().includes('/oxygen/managed')||r.url().includes(':18746/')&&/o83-|HN-O2-83/.test(r.postData()||'');
 function reply(route){
  const r=route.request(),u=new URL(r.url()),c=r.postDataJSON()||{};
  const send=json=>route.fulfill({json});
  if(u.port==='18746'){
   const base={uid:ids[board],run:c.run};
   assert.equal(c.protocol,'HN-O2-83');
   if(c.action==='oxygen-probe'){
    probes++;
    return send({...base,chip:base.uid,phase:'ready',managed83:true,stationVersion:'1.0.14',protocol:'HN-O2-1',tool:true,usb:true,agent:'a'.repeat(511)+'1'});
   }
   if(c.action==='o83-live'){w[8]++;return send({...base,words:w})}
   assert.equal(c.action,'o83-execute');assert.equal(c.envelope,'test');
   const {op,index:i,reference,gain}=task;
   if(op==='capture'){
    w[6]|=1<<i;w[22+i*6]=270;w[23+i*6]=reference;
    w[25+i*6]=Math.round(([1010,1610,corrupt?1600:1670][i]+107.6666667)*256);
    w[38]=555;w[60]++;
   }
   if(op==='finish'||op==='gain'){
    const partial=board===1&&op==='finish';
    if(op==='finish'){commits++;w[5]++}
    w[6]=0;w[47]=0x80000000;w[38]=96000*2048+(partial?1000:gain);
    w[18]=partial?960:Math.round(208+752*gain/1000);
    if(partial)return send({...base,status:'partial',detail:'سه نقطه ذخیره شد. ضریب تأیید نشد.'});
    return send({...base,status:'ok',detail:'ضریب روی برد ثبت و بازخوانی شد.'});
   }
   return send({...base,status:'ok',detail:op==='capture'?'نقطه ثبت شد.':'سنسور تأیید شد.'});
  }
  if(c.action==='issue'){
   assert.equal(c.uid,ids[board]);assert.equal(c.role,'board-operator');assert.equal(c.revision,policy.revision);
   assert.equal(c.channel,board?'lab':'production');
   task=c.task;return send({envelope:'test'});
  }
  if(c.action==='report'){
   assert.equal(c.verdict,'pass');assert.equal(c.uid,ids[0]);
   version.test={verdict:c.verdict,note:c.note,by:'اپراتور آزمون',uid:c.uid,at:'2026-01-01T04:00:00Z'};return send({ok:true});
  }
  if(c.action){
   assert(c.confirm);assert.equal(c.hash,version.hash);assert.equal(c.revision,policy.revision);
   if(c.channel==='lab')assert.equal(c.role,'admin');
   policy.revision++;
   policy[c.channel]=c.channel==='lab'?c.action==='approve'?[version]:[]:c.action==='approve'?version:null;
  }
  if(u.searchParams.has('history'))return send({items:[{id:2,canReport:!version.test,hash:version.hash,report:version.test,by:'اپراتور آزمایشی',op:'program',channel:'lab',version:'R2.8',uid:ids[0],at:'2026-01-01T03:00:00Z',status:'ok'},{id:1,by:'اپراتور آزمون',channel:'production',uid:ids[0],at:'2026-01-01T00:00:00Z',op:'finish',points:[2075,9250,9600],gain:1011,status:'ok',version:'R2.8'}]});
  return send({policy,items:[version,{...version,id:'other',test:undefined,eligible:false,version:'R2.6'}]});
 }
 async function test(role,shot){
  if(role==='firmware-engineer'){await by('جزئیات').waitFor();assert.equal(await page.locator('.ox83').count(),0);return}
  if(role!=='board-operator')await page.locator('.hn-board-open').click();
  if(['quality','line-manager'].includes(role)){assert.equal(await page.locator('.ox83').count(),0);return}
  if(role==='technical'||role==='admin'){
   for(const channel of role==='admin'?['lab','production']:['production']){
    if(role==='admin')await by(channel==='lab'?'مجوزهای آزمایشی':'برنامه‌های تولید').click();
    const desk=page.locator('.ox83').filter({hasText:'O2-K6T6'});
    await desk.locator('summary').click();
    await desk.getByText('لغو مجوز',{exact:true}).waitFor();
    await desk.getByText('آخرین نتیجهٔ ثبت‌شده').waitFor();
    await shot('o83-'+role+'-'+channel);
    page.once('dialog',d=>d.dismiss());await desk.getByText('لغو مجوز',{exact:true}).click();
    assert(channel==='lab'?policy.lab.length:policy.production);
    page.once('dialog',d=>d.accept());await desk.getByText('لغو مجوز',{exact:true}).click();
    const enable=desk.getByRole('button',{name:channel==='lab'?'فعال‌سازی آزمایشی':'تأیید برای تولید'});
    page.once('dialog',d=>d.accept());await enable.click();await desk.getByText('لغو مجوز',{exact:true}).waitFor();
   }
   assert.equal(probes,2);return;
  }
  await by('سنسور اکسیژن').click();
  await by('شناسایی سنسور').click();
  for(const current of [0,1]){
   board=current;
   if(board){reset();await by('آزمایشی سنسور').click();await by('شناسایی سنسور').click()}
   await by(ids[board]).waitFor();
   assert(await by('پروگرام با حفظ تنظیمات').isDisabled());
   await page.locator('.ox83 input[type=checkbox]').check();
   await by('پروگرام با حفظ تنظیمات').click();
   await page.locator('#o83-0').waitFor();
   assert.equal(await page.locator('#o83-0').inputValue(),'');
   async function capture(i,val){
    const input=page.locator('#o83-'+i);
    await input.fill(val);
    if(i===1)await by('ثبت نقطه').nth(i).click();else await input.press('Enter');
    await page.locator('.ox-point').nth(i).getByText(/موقت/).waitFor();
   }
   await capture(0,'۲۰٫۷۵');await capture(1,'92.5');
   corrupt=true;await capture(2,'96');
   await page.getByText(/سیگنال میانی و بالا/).waitFor();
   assert(await page.getByRole('button',{name:/تأیید نهایی سه/}).isDisabled());
   corrupt=false;await capture(2,'96');
   await page.waitForFunction(()=>document.querySelector('.ox-metrics strong')?.textContent==='96.0٪');
   const gain=page.getByLabel('ضریب دستی',{exact:true});
   const val=board?'99.4':'101.1';
   await gain.fill(val);
   assert.equal(await metrics.nth(1).textContent(),board?'95.5٪':'96.8٪');
   assert.equal(await metrics.nth(2).textContent(),'95.6٪');
   await shot('o83-manual-'+board);
   await page.getByRole('button',{name:/تأیید نهایی سه/}).click();
   if(board){
    await by('سه نقطه ذخیره شد. ضریب تأیید نشد.').waitFor();
    await page.getByRole('button',{name:/تأیید ضریب/}).click();
   }
   await by('ضریب روی برد ثبت و بازخوانی شد.').waitFor();
   await metrics.nth(3).waitFor();
   assert.equal(await metrics.nth(3).textContent(),val);
   assert.equal(commits,board+1);
   await shot('o83-saved-'+board);
  }
  await by('سوابق سنسور اکسیژن').click();
  await page.getByLabel('شناسه کامل سنسور').fill(ids[0]);await by('جست‌وجو و به‌روزرسانی').click();
  await page.getByText(/اپراتور آزمون/).waitFor();const verdict=page.getByLabel('نتیجهٔ آزمون سنسور');
  await verdict.selectOption('fail');assert(await by('ثبت نتیجهٔ آزمون').isDisabled());
  await verdict.selectOption('pass');await page.getByLabel('توضیح آزمون').fill('آزمون رومیزی انجام شد');
  await by('ثبت نتیجهٔ آزمون').click();await page.getByText('قبول',{exact:true}).waitFor();
  assert.equal(await verdict.count(),0);
  assert.equal(await page.locator('.ox83 [role=alert]').count(),0);
  await shot('o83-history');
  board=0;
  await by('شناسهٔ سنسور یا نوبت تغییر کرد.').waitFor();
  assert.equal(await by('پروگرام با حفظ تنظیمات').count(),0);
  assert.equal(await metrics.count(),0);
  console.log('PASS O2 two UIDs, channels, manual preview, reversed signals blocked, one click, partial and gain-only retry',width);
 }
 return {matches,reply,test};
};
