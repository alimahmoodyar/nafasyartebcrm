// Browser requests are routed to real domain handlers backed by the isolated in-memory sales fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),path.resolve(process.execPath,'../..')]}));
module.exports=async({load,request,context,treasury,sales,quoteApi,treasurer,distinctManager,finance,other,rep,a,ibanFor,taskPage,entity,all,today,importBank,bankAction,get,treasuryAction,version})=>{
 const vite=await import(require('url').pathToFileURL(require.resolve('vite')));
 const src=`
 import React,{useState} from 'react';
 import {createRoot} from 'react-dom/client';
 import {LayoutAccountProvider} from './components/trace/program-workspace';
 import {RoleTestingPanel} from './components/trace/role-testing-panel';
 import {roleProfiles,treasuryDestinationTarget} from './lib/role-profiles';
 import {TreasuryPanel} from './components/trace/treasury-panel';
 import {TreasuryDestinationPanel} from './components/trace/treasury-destination-panel';
 import {SalesBankPanel} from './components/trace/sales-bank-panel';
 import {SalesPanel} from './components/trace/sales-panel';
 const [,id,initial]=location.pathname.split('/'),profile=roleProfiles.find(p=>p.id===id);
 function App(){
  const [[section,target],navigate]=useState([initial?.startsWith('treasury')?'treasury':initial?'sales':'',initial||'']);
  if(section==='treasury')return target.startsWith(treasuryDestinationTarget)?
    <TreasuryDestinationPanel test={false} accountId={target.slice(treasuryDestinationTarget.length)}/>:
    <TreasuryPanel targetId={target} onOpenDestinations={()=>navigate(['treasury',treasuryDestinationTarget])}/>;
  if(section==='sales-bank')return <SalesBankPanel/>;
  if(section==='sales')return <SalesPanel demo={false} targetId={target} onNavigate={()=>{}}/>;
  return <RoleTestingPanel assigned={{profile,tasks:[],count:0,exit(){}}} user={{permissions:{}}} targetId={id} onNavigate={(s,t)=>navigate([s,t||''])}/>;
 }
 createRoot(document.querySelector('main')).render(<LayoutAccountProvider accountId="fixture" onBack={()=>{}}><App/></LayoutAccountProvider>);
 `;
 const id=process.cwd()+'/paymentFixture.tsx';
 const result=await vite.build({configFile:false,publicDir:false,logLevel:'error',resolve:{alias:{'@':process.cwd()}},plugins:[{name:'fixture',resolveId(v){if(v.endsWith('fixtureEntry'))return id},load(v){if(v===id)return src}}],build:{write:false,minify:false,lib:{entry:'fixtureEntry',formats:['iife'],name:'Fixture'}}});
 const out=[result].flat()[0].output,js=out.find(x=>x.type==='chunk').code;
 const dir=process.env.SALES_CSS_DIR||'dist/client/_next/static/css';
 const styles=fs.readdirSync(dir).filter(n=>/^(index\.|company-workspace\.)/.test(n)).map(n=>fs.readFileSync(path.join(dir,n),'utf8')).join('\n')+out.filter(x=>x.fileName.endsWith('.css')).map(x=>x.source).join('\n');
 const html='<html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style><body><main class="trace workspace-body" style="padding:12px"></main><script>window.process={env:{NODE_ENV:"production"}}</script><script src="/fixture.js"></script></body></html>';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const apis={'/api/treasury':treasury,'/api/sales':sales,'/api/sales/quote':quoteApi,'/api/sales/bank':load('app/api/sales/bank/route.ts')};
 const errors=[],width=Number(process.env.DEST_WIDTH||390);
 const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6500);
 const screenshot=async tag=>{
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))) });
  if(process.env.DEST_SHOTS)await page.screenshot({path:path.join(process.env.DEST_SHOTS,tag+width+'.png')});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),tag+' overflow');
 };
 let failRefresh=false,person;
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()),api=apis[url.pathname];
  if(req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:html});
  if(url.pathname==='/fixture.js')return r.fulfill({contentType:'text/javascript',body:js});
  if(!api)return r.fulfill({json:{photos:[]}});
  if(failRefresh&&url.pathname==='/api/sales'&&req.method()==='GET'){failRefresh=false;return r.fulfill({status:503,json:{error:'آزمون قطع ارتباط'}})}
  const response=await context.run(person,()=>api[req.method()](request(url.pathname+url.search,req.postDataJSON()||undefined)));
  const body=await response.json();
  if(!response.ok)console.log(url.pathname,response.status,body.error);
  await r.fulfill({status:response.status,json:body});
 });
 async function visit(who,route){person=who;await page.goto('https://local.test/'+route)}
 const btn=name=>page.getByRole('button',{name}),dialog=page.getByRole('dialog'),find=text=>page.getByText(text).first().waitFor();
 try{
  const initial=(await get(other)).accounts[0].balance;
  await visit(other,'sales-representative/rep-new-payment');
  await find(/برای این خریدار حساب مقصدی تعیین نشده/);
  await screenshot('missing');
  failRefresh=true;await btn('تازه‌سازی حساب‌ها').click();await find(/دریافت حساب‌های مقصد انجام نشد/);
  await btn('تلاش دوباره').click();await btn('درخواست تعیین حساب از مالی').click();
  await find(/درخواست در فهرست مالی فروش/);
  assert.equal(all('sales_destination_request').length,1);
  await visit(treasurer,'treasurer');
  await btn(/حساب‌های بانکی و صندوق/).click();
  await btn('حساب‌های مقصد فروش').click();
  await page.getByLabel('نام بانک').fill('بانک نمونه');
  await page.getByLabel('شماره حساب').fill('001234');
  await page.getByLabel(/شماره شبا/).fill(ibanFor('9990000000000000000001').slice(2));
  await screenshot('treasury');
  await btn('ثبت حساب مقصد').click();await find(/حساب برای تأیید مدیر مالی ثبت شد/);
  const account=all('sales_receiving_account').find(x=>x.data.title==='بانک نمونه');
  const work=(await taskPage(distinctManager)).tasks.find(t=>t.data.recordId===account.id);
  assert.equal(work.data.sourceId,'treasury-destination:'+account.id);
  await visit(distinctManager,'finance-director/'+work.data.sourceId);
  await btn('بررسی و تأیید').click();await screenshot('review');
  await btn('تأیید حساب مقصد').click();await find(/حساب مقصد تأیید شد/);
  await visit(finance,'sales-finance');
  await btn(/تطبیق بانکی فروش/).click();
  await btn('تخصیص حساب مقصد').click();
  await dialog.getByLabel(/نماینده یا عامل فروش/).selectOption(a);
  await dialog.getByLabel(/حساب مقصد پیش‌فرض/).selectOption(account.id);
  await screenshot('finance');
  await dialog.getByRole('button',{name:'بستن',exact:true}).first().click();
  await btn(/تخصیص حساب برای/).click();
  assert.equal(await dialog.getByLabel(/نماینده یا عامل فروش/).inputValue(),a);
  await dialog.getByLabel(/حساب مقصد پیش‌فرض/).selectOption(account.id);
  await dialog.getByRole('button',{name:'تأیید و ثبت'}).click();await dialog.waitFor({state:'hidden'});
  assert.equal(entity(a).data.receivingAccountIds[0],account.id);
  await visit(other,'sales-representative/rep-new-payment');
  await find(/تنها حساب مجاز/);await find(/بانک نمونه/);
  await dialog.getByLabel(/مبلغ، ریال/).fill('5000000');
  await dialog.getByLabel('کد رهگیری').fill('REF-DEMO-1');
  await screenshot('payment');
  await dialog.getByRole('button',{name:'تأیید و ثبت'}).click();await dialog.waitFor({state:'hidden'});
  const payment=all('sales_payment').find(x=>x.data.reference==='REF-DEMO-1');
  assert.equal(payment.data.state,'pending');assert.equal(payment.data.receivingAccountId,account.id);
  assert.equal((await get(other)).accounts[0].balance,initial);
  await visit(other,'sales-representative/rep-account');
  await find(/مانده خالص/);
  const oldHeading=await page.getByText(/مانده خالص/).first().textContent();
  await visit(treasurer,'treasurer');
  await btn(/اکسل بانک و پوز/).click();
  await btn('ثبت اکسل بانک / پوز').click();
  await dialog.getByLabel('حساب شرکت مربوط به فایل').selectOption(account.id);
  const day=load('lib/persian-date.ts').solarParts(today).day.toLocaleString('fa-IR');
  for(const label of ['شروع بازهٔ گزارش','پایان بازهٔ گزارش']){
   await dialog.getByLabel(label+' — روز').click();
   await page.getByRole('option',{name:day,exact:true}).click();
  }
  const XLSX=require('xlsx'),book=XLSX.utils.book_new();
  const header=['ردیف','شرح','تاریخ تراکنش','زمان تراکنش','مبلغ واریز','مبلغ برداشت','موجودی','شماره ارجاع','سریال چک/ شماره فیش','شعبه عامل'];
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([header,[1,'واریز نماینده',today,'10:30:00',5000000,'',5000000,'REF-DEMO-1','F1','B']]),'Bank');
  await dialog.locator('input[type=file]').setInputFiles({name:'bank.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'})});
  await dialog.getByLabel('واحد مبلغ در فایل').selectOption('IRR');
  await btn('کنترل و پیش‌نمایش تراکنش‌ها').click();
  await dialog.getByLabel(/حساب مقصد، بازهٔ واقعی/).check();
  await screenshot('preview');
  assert.equal((await get(other)).accounts[0].balance,initial);
  await btn('تأیید ورود و تطبیق بانکی').click();
  await dialog.waitFor({state:'hidden'});
  await find(/وصول قطعی به حساب خریداران/);
  assert.equal((await bankAction('reconcile')).matched,0);
  const settled=(await get(other)).accounts[0];
  assert.equal(BigInt(initial)-BigInt(settled.balance),5000000n);
  assert.equal(entity(payment.id).data.state,'cleared');
  await visit(other,'sales-representative/rep-account');
  await find(/مانده خالص/);
  assert.notEqual(await page.getByText(/مانده خالص/).first().textContent(),oldHeading);
  await page.getByText('پرداخت‌ها و چک‌ها',{exact:true}).first().click();await find('REF-DEMO-1');
  await screenshot('ledger');
  console.log('PASS actual bank file handlers, repeat reconciliation and rendered customer ledger',initial,settled.balance);
  const another=(await treasuryAction('destination_account',{title:'بانک دوم',number:'556677',iban:ibanFor('9990000000000000000002')})).id;
  await treasuryAction('approve_destination_account',{entityId:another,revision:1},distinctManager);
  await bankAction('receiving_accounts',{agentId:a,revision:version(a),receivingAccountIds:[account.id,another]},finance);
  await visit(other,'sales-representative/rep-new-payment');
  await find(/حسابی را انتخاب کنید/);
  assert.equal(await dialog.getByRole('radio').count(),2);
  assert.equal(await dialog.locator('input[name=salesDestination]:checked').count(),0);
  assert.ok(await dialog.getByRole('button',{name:'تأیید و ثبت'}).isDisabled());
  await dialog.getByRole('radio').last().check();await screenshot('multiple');
  await visit(rep,'sales-representative/rep-new-payment');await find(/برای این خریدار حساب مقصدی تعیین نشده/);
  assert.equal(await page.getByText(/بانک نمونه/).count(),0);
  await visit(other,'sales-representative/rep-new-order');
  const search=dialog.getByRole('searchbox',{name:'محصول',exact:true});await search.waitFor();
  const add=dialog.locator('.rep-catalog article button[aria-label^="افزودن"]').first();await add.click();await add.click();
  const qty=dialog.getByLabel(/تعداد دستگاه ردیف/);
  assert.equal(await qty.count(),1);assert.equal(await qty.inputValue(),'2');
  await screenshot('products');
  await search.fill('نام ناموجود تست');await find(/محصولی با این مشخصات پیدا نشد/);
  await search.fill('');await dialog.getByRole('button',{name:/کاهش تعداد/}).click();assert.equal(await qty.inputValue(),'1');
  await dialog.locator('.rep-purchase-row button[aria-label^="حذف"]').click();assert.equal(await qty.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS desktop/mobile fixture width',width,'role tools, financial review work item, assignment, representative payout claim, isolation and product quantity');
 }catch(e){console.log((await page.locator('body').innerText()).slice(-530));throw e}
 finally{await browser.close()}
};
