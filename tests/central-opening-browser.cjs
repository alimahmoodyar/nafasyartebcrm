const assert=require('node:assert/strict'),path=require('node:path');
const {servePhoto,zoom}=require('./opening-photos.cjs');
module.exports=async({browser,width,js,css,items})=>{
 const page=await browser.newPage({viewport:{width,height:890}});
 page.setDefaultTimeout(5000);
 const errors=[],sent=[];
 page.on('pageerror',e=>errors.push(e.message));
 const product={id:'model1',name:'سوشیا ۵ لیتری',model:'SA5',code:'P5'};
 const semi={id:'material:201',name:'مجموعه شیر',code:'201',unit:'عدد',kind:'semi_finished'};
 const store={id:'central',name:'مرجع پرند',centralOpening:true,finishedOpening:true,revision:1};
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),q=url.searchParams;
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>'+css+'</style><main></main></html>'});
  if(['/api/material-photos','/api/product-photos'].includes(url.pathname))return servePhoto(route,url);
  if(url.pathname==='/api/warehouse/stock'){
   if(q.get('kind')==='product')return route.fulfill({json:{items:[product],more:false}});
   if(q.has('opening')){
    const list=q.get('partType')==='semi'?[semi]:items;
    return route.fulfill({json:{recent:[],items:list.filter(i=>i.name.includes(q.get('query'))).map(i=>({...i,revision:1,ready:i.code==='101'?5000:0,scrap:0,lots:['101-050101-001'],location:'F-01-01'}))}});
   }
   return route.fulfill({json:{entries:[],warehouses:[],assignedWarehouses:[store],openingWarehouses:[store]}});
  }
  if(url.pathname==='/api/flow'&&route.request().method()==='POST'){
   sent.push(route.request().postDataJSON());return route.fulfill({json:{saved:true}});
  }
  return route.fulfill({json:{}});
 });
 await page.goto('http://127.0.0.1/#central');await page.addScriptTag({content:js});
 const panel=page.locator('details').first(),button=s=>page.getByRole('button',{name:s,exact:true});
 const shot=async label=>{
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.QA_IMAGES)await panel.screenshot({path:path.join(process.env.QA_IMAGES,'central-'+label+'-'+width+'.png')});
 };
 await page.getByText('موجودی آغازین انبار مرکزی',{exact:true}).click();
 async function add(p,value){
  await page.getByPlaceholder('حداقل دو حرف یا رقم').fill(p.name);
  const action=page.getByRole('button',{name:new RegExp('^'+p.name)}).first();
  await action.waitFor();
  if(p!==items[1])await zoom(page,p.name,p.id,true);
  await action.click();
  await page.getByLabel('کل شمارش',{exact:true}).first().fill(value);
 }
 await add(items[0],'۴');assert.ok(await button('تأیید ردیف').isDisabled());
 await page.getByLabel('کل شمارش',{exact:true}).fill('۱۲');
 await zoom(page,items[0].name,items[0].id);
 assert.equal(await page.getByLabel('انتخاب کمپرسور').isChecked(),false);
 await page.getByText(/افزایش جدید · ۷ سالم/).waitFor();
 await shot('draft');
 await button('تأیید ردیف').click();await zoom(page,items[0].name,items[0].id);
 assert.equal(sent.length,0);await button('تأیید نهایی').click();
 await page.getByRole('status').waitFor();assert.equal(sent[0].parts[0].damaged,'');
 await add(items[1],'۲');await button('همه داغی').click();
 assert.equal(await page.getByLabel('محل بچ جدیدِ سالم').count(),0);
 await button('نیمه‌آماده').click();await add(semi,'۸');
 await page.getByLabel('داغی',{exact:true}).fill('۲');
 await button('محصول نهایی').click();await button('مدل محصول').click();
 await zoom(page,product.name,product.id,true);assert.equal(await button('مدل محصول').getAttribute('aria-expanded'),'true');
 await page.getByRole('button',{name:/^سوشیا/}).click();await zoom(page,product.name,product.id);
 await button('داغی').click();await zoom(page,semi.name,semi.id);
 await page.getByLabel(/همهٔ ردیف/).check();await button('مرور گروهی · ۲').click();
 await shot('review');await zoom(page,semi.name,semi.id);await button('بازگشت به فرم').click();assert.equal(sent.length,1);
 await button('مرور گروهی · ۲').click();await button('تأیید نهایی').click();
 await page.getByRole('status').waitFor();assert.equal(sent.length,2);
 assert.ok(sent.every(b=>b.centralOpening&&b.warehouseId==='central'));assert.equal(sent[1].parts.length,2);
 assert.deepEqual(errors,[]);await page.close();
 console.log('PASS central keeper, thumbnails, zoom, drafts, products, prior, row and group, scrap, mobile/desktop',width);
};
