// HN_O83_UI=1 node tests/board-station-ui.cjs
const assert=require('node:assert/strict');
module.exports=(page,width)=>{
 const version={name:'سنسور اکسیژن',version:'R2.8',id:'firmware:'+'a'.repeat(64),hash:'c'.repeat(64),eligible:true};
 const policy={revision:1,lab:[version],production:version};
 const ids=['17111100ca0000002f010000','28222200ca0000002f010000'];
 let board=0,w,task,commits=0,probes=0,corrupt=false;
 let healthTest=false,offline=false,cut='',writes=0,erases=0,dropProgram=false,refresh=false,denyPermit=false,repeatSample=false,swdFault=false;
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
    return send({...base,chip:base.uid,phase:'ready',swdKHz:board?100:950,swdReported:!!board,managed83:true,reflash83:true,stationVersion:'1.0.16',protocol:'HN-O2-1',tool:true,usb:true,agent:'a'.repeat(511)+'1'});
   }
   if(c.action==='o83-live'){
    if(offline)return send({error:'اتصال USB قطع شد.',fault:'usb'});
    if(refresh){refresh=false;return send({error:'جلسه منقضی شد.',fault:'session'})}
    if(swdFault)return send({error:'پاسخ تراشه روی SWD تأیید نشد.',fault:'swd'});
    if(!repeatSample)w[8]++;
    return send({...base,liveKHz:board?100:950,words:w});
   }
   assert(!healthTest,'screening must never issue a station command');
   assert.equal(c.action,'o83-execute');assert.equal(c.envelope,'test');
   const {op,index:i,reference,gain}=task;
   if(op==='program'&&dropProgram){
    dropProgram=false;
    return send({...base,status:'unknown',uncertain:true,detail:'سیم هنگام پروگرام قطع شد.'});
   }
   if(op==='reflash'){
    assert.equal(task.eraseUid,base.uid);erases++;reset();
    return send({...base,status:'ok',detail:'پاک‌کردن و پروگرام تأیید شد.'});
   }
   if(op==='capture'){
    writes++;
    if(cut==='before'){cut='';return send({...base,status:'unknown',uncertain:true,detail:'ثبت نامشخص است.'})}
    w[48]=1;w[49]=i;w[50]=reference;w[6]|=1<<i;w[22+i*6]=270;w[23+i*6]=reference;
    w[25+i*6]=Math.round(([1010,1610,corrupt?1600:1670][i]+107.6666667)*256);
    w[38]=555;w[60]++;
    if(cut==='after'){cut='';return route.abort()}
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
   assert(!healthTest,'screening must never request a grant');
   assert.equal(c.uid,ids[board]);assert.equal(c.role,'board-operator');assert.equal(c.revision,policy.revision);
   assert.equal(c.channel,'production');
   if(denyPermit&&c.task.op==='capture'){
    denyPermit=false;
    return route.fulfill({status:503,json:{error:'صدور مجوز فعلاً ممکن نیست.'}});
   }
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
   assert.equal(probes,10);return;
  }
  policy.production=null;
  await by('سنسور اکسیژن').click();
  await page.getByText(/هنوز نسخهٔ مجاز تولید سنسور تعیین نشده/).waitFor();
  await by('شناسایی سنسور').click();
  await by(ids[0]).waitFor();
  for(const name of ['پروگرام با حفظ تنظیمات','اتصال به نسخهٔ نصب‌شده','پاک‌کردن کامل و پروگرام مجدد','آزمایشی سنسور','تمرین بدون برد'])
   assert.equal(await by(name).count(),0);
  assert.equal(writes,0);await shot('o83-no-production');
  policy.production=version;
  await by('تازه‌سازی مجوزها').click();
  await page.getByText(/نسخهٔ مجاز تولید ·/).waitFor();
  await by('شناسایی سنسور').click();
  for(const current of [0,1]){
   board=current;
   if(board){reset();await by('سنسور بعدی').click()}
   assert.equal(await by('آزمایشی سنسور').count(),0);
   await page.getByText(/نسخهٔ مجاز تولید ·/).waitFor();
   await by(ids[board]).waitFor();
   assert.match(await page.locator('[data-swd]').innerText(),board?/STM32F030K6.*۳۲.*گزارش‌شده.*SWD 100 kHz/:/STM32F030K6.*۳۲.*درخواستی.*SWD 950 kHz/);
   await page.getByText(/برای بازخوانی و کالیبراسیون زنده/).waitFor();
   assert.equal(await by('تمرین بدون برد').count(),0);
   assert.equal(await page.locator('.ox83 .hn-devices [data-ok=true]').count(),4);
   await shot('o83-speed-'+board);
   assert(await by('پروگرام با حفظ تنظیمات').isDisabled());
   await page.locator('.ox83 input[type=checkbox]').check();
   dropProgram=board===1;
   await by('پروگرام با حفظ تنظیمات').click();
   if(board){
    await by('سیم هنگام پروگرام قطع شد.').waitFor();
    const recovery=by('پاک‌کردن کامل و پروگرام مجدد');
    await recovery.click();await by('انصراف').click();assert.equal(erases,0);
    await recovery.click();
    const confirm=by('تأیید پاک‌کردن و پروگرام همین سنسور');
    assert(await confirm.isDisabled());
    await shot('o83-wipe');
    await page.locator('.ox-danger input').check();await confirm.click();
    await by('پاک‌کردن و پروگرام تأیید شد.').waitFor();
    assert.equal(erases,1);
   }
   await page.locator('#o83-0').waitFor();
   assert.equal(await page.locator('#o83-0').inputValue(),'');
   async function capture(i,val){
    const input=page.locator('#o83-'+i);
    await input.fill(val);
    if(i===1)await by('ثبت نقطه').nth(i).click();else await input.press('Enter');
    await page.locator('.ox-point').nth(i).getByText(/موقت/).waitFor();
   }
   const reread=by('بازخوانی همین سنسور');
   const stable=()=>page.locator('.ox-health[data-stale=false]').waitFor();
   await stable();
   healthTest=true;
   const panel=page.locator('.ox-screen');
   const state=name=>page.locator('.ox-screen[data-state='+name+']').waitFor({timeout:15000});
   const initial=w.slice();
   w[10]=231;w[11]=1145;w[62]=350*256;w[63]=6*256;
   await state('signal');
   await panel.locator('summary').click();
   await by('شروع تغییر به اکسیژن').click();
   w[62]=(board?415:1000)*256;
   await by('برگشت به هوا').click({timeout:16000});
   w[62]=350*256;
   await by('پایان تست سلامت').click({timeout:16000});
   await state(board?'weak':'clear');
   await shot('health-gas-'+board);
   await by('از نو').click();
   w[11]=525;w[63]=1650*256;
   await state('scatter');assert(await by('ثبت نقطه').first().isEnabled());
   await shot('health-scatter-'+board);
   w[11]=-680;w[63]=6*256;await state('phase');
   await panel.locator('summary').click();
   assert.equal(initial[6],w[6]);assert.equal(initial[5],w[5]);
   w[11]=1145;await state('signal');healthTest=false;
   for(const i of [10,11,62,63])w[i]=initial[i];
   await page.locator('#o83-0').fill('۲۰٫۷۵');
   offline=true;
   await by('اتصال USB قطع شد.').waitFor();await state('pause');
   const statuses=page.locator('.ox83 .hn-devices span[data-ok]');
   assert.deepEqual(await statuses.evaluateAll(items=>items.map(x=>x.dataset.ok)),['true','false','false',await page.evaluate(()=>String(navigator.onLine))]);
   assert.equal(await metrics.nth(2).textContent(),'95.6٪');
   assert(await by('ثبت نقطه').first().isDisabled());await shot('o83-usb-'+board);
   offline=false;await stable();
   assert.equal(await page.locator('#o83-0').inputValue(),'۲۰٫۷۵');
   const before=writes;
   repeatSample=true;
   await by('شمارهٔ نمونه تغییر نکرد.').waitFor();
   assert(await by('ثبت نقطه').first().isDisabled());
   assert.equal(await metrics.nth(2).textContent(),'95.6٪');
   repeatSample=false;await stable();
   swdFault=true;await by('پاسخ تراشه روی SWD تأیید نشد.').waitFor();
   assert(await by('ثبت نقطه').first().isDisabled());
   assert.equal(await page.locator('#o83-0').inputValue(),'۲۰٫۷۵');
   swdFault=false;await stable();
   denyPermit=true;await by('ثبت نقطه').first().click();
   await by('صدور مجوز فعلاً ممکن نیست.').waitFor();
   await stable();assert.equal(writes,before);assert.equal(await metrics.count(),4);
   cut='before';await by('ثبت نقطه').first().click();
   await reread.waitFor();
   assert.equal(await metrics.count(),4);assert(await by('ثبت نقطه').first().isDisabled());
   await reread.click();await stable();
   await page.getByText(/ثبت نقطهٔ هوای محیط تأیید نشد/).waitFor();
   assert.equal(w[6],0);assert.equal(writes,before+1);
   await capture(0,'۲۰٫۷۵');await stable();
   cut='after';await page.locator('#o83-1').fill('92.5');await by('ثبت نقطه').nth(1).click();
   await reread.waitFor();await shot('o83-uncertain-'+board);
   assert.equal(await by('پاک‌کردن کامل و پروگرام مجدد').count(),0);
   await page.locator('.ox-point').nth(1).getByText(/نیاز به بازخوانی/).waitFor();
   assert.equal(await metrics.count(),4);
   await reread.click();await stable();
   await page.getByText(/نقطهٔ نزدیک ۹۰٪ روی همین سنسور/).waitFor();
   assert.equal(w[6],3);assert.equal(writes,before+3);
   refresh=true;await reread.waitFor();await reread.click();await stable();
   assert.equal(w[6],3);assert.equal(writes,before+3);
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
   await by('ضریب روی برد ثبت و بازخوانی شد.').waitFor();await stable();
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
  console.log('PASS O2 health clear/weak/phase/scatter/pause without grants, calibration unchanged, SWD loss, stale sample, permit 503, lost USB, lost capture before/after, reconnect, single wipe, two UIDs, channels, manual preview, reversed signals blocked, one click, partial and gain-only retry',width);
 }
 return {matches,reply,test};
};
