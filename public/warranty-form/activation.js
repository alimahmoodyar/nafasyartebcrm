'use strict';
(()=>{
 const form=document.querySelector('form'),submit=form.querySelector('button[type=submit]');
 const status=document.querySelector('#readiness'),check=document.querySelector('#check');
 const result=document.querySelector('#result'),receipt=document.querySelector('#receipt'),retry=document.querySelector('#retry'),error=document.querySelector('#error');
 let ready=false,busy=false,submitted=null;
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
  if(data.codeStatus==='sent')line('p','ارسال کد فعال‌سازی به شمارهٔ منتهی به '+data.mobileLast4+' در پنل پیامک تأیید شد. کد پیامک‌شده را روی دستگاه وارد کنید.');
  else line('p',(data.codeStatus==='pending'?'ارسال کد فعال‌سازی در حال پیگیری است.':'ارسال کد فعال‌سازی تأیید نشد.')+' برای پیگیری ارسال به همان شماره دوباره تلاش کنید.');
  if(data.codeStatus==='sent'&&data.welcomeStatus==='unconfirmed')line('p','ارسال پیامک خوش‌آمدگویی تأیید نشد.');
  form.hidden=true;result.hidden=false;retry.hidden=data.codeStatus==='sent'&&data.welcomeStatus==='sent';
 }
 async function send(details){
  if(busy||!ready||!details)return;
  busy=true;error.hidden=true;submit.disabled=true;retry.disabled=true;
  submit.textContent='در حال انجام…';retry.textContent='در حال بررسی…';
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
