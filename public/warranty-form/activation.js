'use strict';
(()=>{
 const form=document.querySelector('form'),submit=form.querySelector('button[type=submit]');
 const status=document.querySelector('#readiness'),check=document.querySelector('#check');
 const result=document.querySelector('#result'),receipt=document.querySelector('#receipt'),retry=document.querySelector('#retry'),error=document.querySelector('#error');
 const errorText=document.querySelector('#error-text'),copyError=document.querySelector('#copy-error'),copyStatus=document.querySelector('#error-copy-status');
 let due=0,checkingOnly=false;
 let ready=false,busy=false,submitted=null,deliveryTimer,deliveryChecks=0,lastDeliveryError='';
 function showError(message){
  errorText.textContent=message;
  copyStatus.textContent='';
  error.hidden=false;
 }
 copyError.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(errorText.textContent);copyStatus.textContent='گزارش کپی شد.';}
  catch{copyStatus.textContent='متن گزارش را انتخاب و دستی کپی کنید.';}
 });
 async function readResult(response){
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data){
   const message=data?.error||'پاسخ معتبر از سرور دریافت نشد. وضعیت HTTP '+response.status+'.';
   throw Object.assign(Error(data?.diagnostic?message+'\n'+data.diagnostic:message),{status:response.status});
  }
  return data;
 }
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
 async function post(mode,details,timeout){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const response=await fetch('/api/public-warranty',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({mode,details})});
   const data=await readResult(response);
   if(!['sent','unconfirmed','pending'].includes(data.codeStatus))throw Error('پاسخ ثبت کامل نبود.');
   return data;
  }finally{clearTimeout(timer)}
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
  else if(data.deliveryStatus==='pending'||data.codeStatus==='pending')line('p','در انتظار تأیید تحویل پیامک… اگر تا ۶۰ ثانیه تأیید نشود، کد همین‌جا نمایش داده می‌شود.');
  else if(data.codeStatus==='sent')line('p','ارسال کد فعال‌سازی به شمارهٔ منتهی به '+data.mobileLast4+' در پنل پیامک تأیید شد. کد پیامک‌شده را روی دستگاه وارد کنید.');
  else line('p','ارسال کد فعال‌سازی تأیید نشد. برای پیگیری ارسال به همان شماره دوباره تلاش کنید.');
  if(data.codeStatus==='sent'&&data.welcomeStatus==='unconfirmed')line('p','ارسال پیامک خوش‌آمدگویی تأیید نشد.');
  const waiting=!shownOnSite&&data.deliveryStatus!=='delivered';
  checkingOnly=waiting;
  if(waiting)retry.textContent='بررسی دوبارهٔ وضعیت پیامک';
  form.hidden=true;result.hidden=false;retry.hidden=shownOnSite||waiting||data.codeStatus==='sent'&&data.welcomeStatus==='sent';
  if(waiting)scheduleDeliveryCheck();
 }
 function scheduleDeliveryCheck(immediate=false){
  clearTimeout(deliveryTimer);
  if(++deliveryChecks>27){
   retry.hidden=false;
   retry.textContent='بررسی دوبارهٔ وضعیت پیامک';
   const notice=document.createElement('p');notice.textContent='ارتباط برای دریافت نتیجه کامل نشد. وضعیت پیامک را دوباره بررسی کنید.';receipt.append(notice);
   if(lastDeliveryError)showError(lastDeliveryError);
   return;
  }
  const remaining=due-Date.now();
  const delay=immediate?0:remaining>0?Math.min(5200,remaining):remaining>-5000?1000:5200;
  deliveryTimer=setTimeout(async()=>{
   try{
    const left=due-Date.now();
    const data=await post('status',submitted,left>0?Math.min(10000,Math.max(500,left)):10000);
    lastDeliveryError='';error.hidden=true;
    showReceipt(data);
   }catch(cause){
    if(cause.status>=400&&cause.status<500&&cause.status!==408&&cause.status!==429&&
       !(cause.status===409&&deliveryChecks<3)){
     result.hidden=true;form.hidden=false;checkingOnly=false;
     showError(lastDeliveryError||cause.message);return;
    }
    lastDeliveryError=cause.message;scheduleDeliveryCheck(remaining>delay&&Date.now()>=due);
   }
  },delay);

 }
 async function send(details){
  if(busy||!ready||!details)return;
  clearTimeout(deliveryTimer);deliveryChecks=0;lastDeliveryError='';
  due=Date.now()+60000;checkingOnly=false;submitted=details;
  busy=true;error.hidden=true;submit.disabled=true;retry.disabled=true;
  submit.textContent='در انتظار پاسخ پنل پیامک…';retry.textContent='در حال بررسی…';
  for(const field of form.querySelectorAll('fieldset'))field.disabled=true;
  try{
   showReceipt(await post('request',details,12000));
  }catch(e){
   if(e.status>=400&&e.status<500&&e.status!==408){showError(e.message);return}
   // The server might already have committed. Recover only the matching receipt.
   lastDeliveryError=e.message;checkingOnly=true;
   form.hidden=true;result.hidden=false;retry.hidden=true;
   receipt.textContent='در حال بررسی ثبت درخواست و تحویل پیامک… صفحه را باز نگه دارید.';
   scheduleDeliveryCheck(true);
  }
  finally{busy=false;submit.disabled=!ready;retry.disabled=false;submit.textContent='ثبت درخواست و ارسال کد پنج‌رقمی';retry.textContent='تلاش دوباره برای پیامک';for(const field of form.querySelectorAll('fieldset'))field.disabled=false}
 }
 form.addEventListener('submit',event=>{event.preventDefault();void send(Object.fromEntries(new FormData(form)))});
 retry.addEventListener('click',()=>{
  if(!checkingOnly){void send(submitted);return}
  retry.hidden=true;error.hidden=true;deliveryChecks=0;scheduleDeliveryCheck(true);
 });check.addEventListener('click',checkReadiness);
 void checkReadiness();
})();
