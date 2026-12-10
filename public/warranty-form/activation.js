'use strict';
(()=>{
 const form=document.querySelector('form'),submit=form.querySelector('button[type=submit]');
 const status=document.querySelector('#readiness'),check=document.querySelector('#check');
 const result=document.querySelector('#result'),receipt=document.querySelector('#receipt'),retry=document.querySelector('#retry'),error=document.querySelector('#error');
 let ready=false,busy=false,submitted=null,deliveryTimer,deliveryChecks=0;
 async function checkReadiness(){
  ready=false;submit.disabled=true;check.hidden=true;status.hidden=false;
  status.querySelector('p').textContent='در حال بررسی امکان ارسال کد…';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch('/api/public-warranty?view=readiness',{cache:'no-store',signal:controller.signal});
   ready=response.ok&&(await response.json()).ready===true;
  }catch{ready=false}finally{clearTimeout(timer)}
  status.hidden=ready;submit.disabled=!ready;check.hidden=ready;
  if(!ready)status.querySelector('p').textContent='ارسال کد فعلاً در دسترس نیست. اطلاعات واردشده در همین صفحه می‌ماند.';
 }
 function showReceipt(data){
  receipt.replaceChildren();
  function line(tag,text){const el=document.createElement(tag);el.textContent=text;receipt.append(el)}
  line('h2',data.legacyCodeOnly?'درخواست فعال‌سازی ثبت شد':'گارانتی ثبت شد');
  if(!data.legacyCodeOnly){
   const date=new Date(data.activatedDay);
   if(Number.isFinite(date.getTime()))line('p','تاریخ شروع گارانتی '+new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Tehran'}).format(date));
  }
  const shownOnSite=typeof data.activationCode==='string'&&/^\d{5}$/.test(data.activationCode);
  if(shownOnSite){
   line('p',data.deliveryStatus==='unknown'
    ?'تأیید تحویل پیامک دریافت نشد. این کد پنج‌رقمی را روی دستگاه وارد کنید.'
    :'پیامک به مقصد نرسید. این کد پنج‌رقمی را روی دستگاه وارد کنید.');
   const code=document.createElement('bdi');
   code.dir='ltr';code.className='public-warranty-code';code.textContent=data.activationCode;receipt.append(code);
  }
  else if(data.deliveryStatus==='delivered')line('p','تحویل پیامک به شمارهٔ منتهی به '+data.mobileLast4+' تأیید شد. کد پیامک را روی دستگاه وارد کنید.');
  else if(data.deliveryStatus==='pending'||data.codeStatus==='pending')line('p','در انتظار تأیید تحویل پیامک…');
  else if(data.codeStatus==='sent')line('p','ارسال کد فعال‌سازی به شمارهٔ منتهی به '+data.mobileLast4+' در پنل پیامک تأیید شد. کد پیامک‌شده را روی دستگاه وارد کنید.');
  else line('p','ارسال کد فعال‌سازی تأیید نشد. برای پیگیری ارسال به همان شماره دوباره تلاش کنید.');
  if(data.codeStatus==='sent'&&data.welcomeStatus==='unconfirmed')line('p','ارسال پیامک خوش‌آمدگویی تأیید نشد.');
  const waiting=!shownOnSite&&(data.deliveryStatus==='pending'||data.codeStatus==='pending');
  form.hidden=true;result.hidden=false;retry.hidden=shownOnSite||waiting||data.codeStatus==='sent'&&data.welcomeStatus==='sent';
  if(waiting)scheduleDeliveryCheck();
 }
 function scheduleDeliveryCheck(){
  clearTimeout(deliveryTimer);
  if(++deliveryChecks>27){
   retry.hidden=false;
   retry.textContent='بررسی دوبارهٔ وضعیت پیامک';
   const notice=document.createElement('p');notice.textContent='ارتباط برای دریافت نتیجه کامل نشد. وضعیت پیامک را دوباره بررسی کنید.';receipt.append(notice);
   return;
  }
  deliveryTimer=setTimeout(async()=>{
   try{
    const response=await fetch('/api/public-warranty',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),body:JSON.stringify({mode:'status',details:submitted})});
    if(!response.ok)throw Error('وضعیت پیامک در دسترس نیست.');
    showReceipt(await response.json());
   }catch{scheduleDeliveryCheck();}
  },5200);
 }
 async function send(details){
  if(busy||!ready||!details)return;
  clearTimeout(deliveryTimer);deliveryChecks=0;
  busy=true;error.hidden=true;submit.disabled=true;retry.disabled=true;
  submit.textContent='در انتظار پاسخ پنل پیامک…';retry.textContent='در حال بررسی…';
  for(const field of form.querySelectorAll('fieldset'))field.disabled=true;
  try{
   const response=await fetch('/api/public-warranty',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'request',details})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'درخواست انجام نشد.');
   submitted=details;showReceipt(data);
  }catch(e){error.textContent=e.message||'ارتباط برقرار نشد. دوباره تلاش کنید.';error.hidden=false}
  finally{busy=false;submit.disabled=!ready;retry.disabled=false;submit.textContent='ثبت درخواست و ارسال کد پنج‌رقمی';retry.textContent='تلاش دوباره برای پیامک';for(const field of form.querySelectorAll('fieldset'))field.disabled=false}
 }
 form.addEventListener('submit',event=>{event.preventDefault();void send(Object.fromEntries(new FormData(form)))});
 retry.addEventListener('click',()=>void send(submitted));check.addEventListener('click',checkReadiness);
 void checkReadiness();
})();
