import {storage} from '@/lib/storage';
import {resolveBoardLink} from '@/lib/registered-board';
import {releaseNumber} from '@/lib/release-number';

const deviceFields=[
 ['serial','سریال بدنه',160,'text',true,'روی برچسب بدنهٔ دستگاه'],
 ['deviceCode','کد ۱۰رقمی نمایشگر',10,'numeric',true,'کدی که نمایشگر دستگاه نشان می‌دهد'],
 ] as const;
const buyerFields=[
 ['name','نام و نام خانوادگی',100,'text',true,''],
 ['mobile','شمارهٔ همراه',20,'tel',true,'کد به همین شماره فرستاده می‌شود.'],
 ['nationalId','کد ملی',10,'numeric',true,''],
 ['referrer','نام پزشک',120,'text',false,''],
 ['postalCode','کد پستی',10,'numeric',false,''],
] as const;

function inputs(fields:typeof deviceFields|typeof buyerFields){
 return fields.map(([key,title,length,mode,required,hint])=>`<label class="${['name','referrer','postalCode'].includes(key)?'public-warranty-wide':''}">${title} ${required?'':'<small>اختیاری</small>'}
 <input name="${key}" type="${mode==='tel'?'tel':'text'}" dir="${mode==='text'&&key!=='serial'?'rtl':'ltr'}" inputmode="${mode}" maxlength="${length}" ${required?'required':''}>
 ${hint?'<small>'+hint+'</small>':''}</label>`).join('');
}
const html=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>فعال‌سازی گارانتی | نفس‌یار طب</title>
<style>:root{--border:#dce4ef;--card:white;--card-foreground:#203047;--muted-foreground:#526579;--input:#c2cede;--background:white;--foreground:#203047;--primary:#167747;--primary-foreground:white;--destructive:#ae2634}*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:#f4f6fb;color:var(--foreground);font:16px/1.65 system-ui,sans-serif}</style>
<link rel="stylesheet" href="/warranty-form/form.css"><script defer src="/warranty-form/activation.js?v=${releaseNumber}"></script></head><body>
<main class="public-warranty-page public-warranty-activation"><section class="public-warranty-card" aria-labelledby="public-warranty-title">
<header><img src="/warranty-form/logo.png" alt="نفس‌یار طب" width="142" height="48"><span>خدمات پس از فروش</span></header>
<div class="public-warranty-body"><h1 id="public-warranty-title">فعال‌سازی گارانتی دستگاه</h1>
<form autocomplete="off" method="post"><p class="public-warranty-intro">اطلاعات را وارد کنید و منتظر نتیجه بمانید. کد فعال‌سازی پیامک می‌شود و در صورت مشکل در ارسال، همین‌جا نمایش داده می‌شود.</p>
<div id="readiness" class="public-warranty-actions"><p role="status">در حال بررسی امکان ارسال کد…</p><button type="button" id="check" hidden>بررسی دوبارهٔ امکان ارسال</button></div>
<fieldset><legend>اطلاعات دستگاه</legend><div class="public-warranty-fields">${inputs(deviceFields)}</div></fieldset>
<fieldset><legend>اطلاعات بیمار یا خریدار</legend><div class="public-warranty-fields">${inputs(buyerFields)}<label class="public-warranty-wide">آدرس <small>اختیاری</small><textarea name="address" rows="2" maxlength="400"></textarea></label></div></fieldset>
<div class="public-warranty-actions"><button type="submit" disabled>ثبت درخواست و ارسال کد پنج‌رقمی</button></div></form>
<div class="public-warranty-result" id="result" hidden><div id="receipt" role="status"></div><div class="public-warranty-actions"><button id="retry" type="button">تلاش دوباره برای پیامک</button></div></div>
<div class="public-warranty-error" id="error" hidden><p id="error-text" role="alert" style="white-space:pre-line;overflow-wrap:anywhere"></p>
<div class="public-warranty-actions"><button type="button" id="copy-error">کپی گزارش خطا</button><small id="error-copy-status" role="status"></small></div></div><noscript>برای ارسال درخواست، جاوااسکریپت مرورگر را فعال کنید.</noscript>
</div></section></main></body></html>`;
export async function GET(request:Request){
 const query=new URL(request.url).searchParams;
 if(query.has('q')){
  const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
  const token=query.getAll('q').length===1?query.get('q')!:'';
  const data=await resolveBoardLink(storage(),token);
  if(!data)return new Response('<html lang="fa" dir="rtl"><meta charset="utf-8"><h2>این لینک فعال‌سازی معتبر نیست.</h2><p>لیبل دستگاه را دوباره اسکن کنید یا با پشتیبانی تماس بگیرید.</p></html>',{status:404,headers});
  // Only digits and a validated hexadecimal token reach these attributes.
  const page=html.replace('name="serial"',`name="serial" readonly value="${data.serial}"`)
   .replace('name="deviceCode"',`name="deviceCode" readonly value="${data.deviceCode}"`)
   .replace('<fieldset>',`<input type="hidden" name="link" value="${token}"><fieldset>`)
   .replace('روی برچسب بدنهٔ دستگاه','خوانده‌شده از لیبل دستگاه').replace('کدی که نمایشگر دستگاه نشان می‌دهد','تأییدشده هنگام پروگرام');
  return new Response(page,{headers});
 }
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=300','X-Content-Type-Options':'nosniff'}});
}
