import {directLabelPanel} from '@/lib/direct-label';
import {documentPrintButton} from '@/lib/direct-document';
import {serviceCaseTiming,serviceMoment} from '@/lib/service-timing';
import {serviceDeviceQr} from '@/lib/service-device-contract';
import {officeServiceAccess} from '@/lib/service-office';
import {officeRepairCase,repairEstimate,repairPaymentMethods} from '@/lib/office-repair-billing';
import {domainWriteAccess,role} from '@/lib/service-access';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {formatDate} from '@/lib/persian-date';
import {requireAccess,accessResponse} from '@/lib/authorization';
import {caseAccess,fail,monthsAfter} from '@/lib/after-sales';
const escape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const day=(s:string)=>s?formatDate(s):'—';
const money=(value:string)=>BigInt(value).toLocaleString('fa-IR')+' ریال';
const documentHeaders={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'self'; font-src 'self'; frame-ancestors 'self'; connect-src 'self' http://127.0.0.1:18743 http://127.0.0.1:18742; frame-src 'self'; img-src 'self' data: blob:"};

function repairDocument(kind:string,c:any,paymentId:string|null){
 const d=c.data,estimate=kind==='repair_estimate';
 if(estimate&&!d.estimateVersion)fail('ابتدا عیب‌یابی و برآورد تعمیر را ثبت کنید.',409);
 if(!estimate&&!d.repairInvoice)fail('ابتدا صورت‌حساب تعمیر را صادر کنید.',409);
 const bill=estimate?repairEstimate(d):d.repairInvoice;
 let title=estimate?'پیش‌فاکتور تعمیر':'صورت‌حساب تعمیر';
 let content='';
 if(kind==='repair_payment'){
  const payment=(d.repairPayments||[]).find((p:any)=>p.id===paymentId);
  if(!payment)fail('پرداخت ثبت‌شده برای این پرونده پیدا نشد.',404);
  title='رسید پرداخت تعمیر';
  content='<p>شماره صورت‌حساب '+escape(bill.id)+'</p><p>شماره رسید '+escape(payment.id)+'</p><p>تاریخ پرداخت '+escape(day(payment.day))+'</p><p>روش پرداخت '+escape(repairPaymentMethods[payment.method as keyof typeof repairPaymentMethods])+'</p><p>مرجع پرداخت '+escape(payment.reference)+'</p><p>مبلغ دریافتی '+escape(money(payment.amountRial))+'</p><p>مانده پس از این پرداخت '+escape(money(payment.remainingRial))+'</p>';
 }else{
  const version=estimate?d.estimateVersion:bill.estimateVersion;
  content=(estimate?'<p>نسخه برآورد '+escape(version)+'</p>':'<p>شماره صورت‌حساب '+escape(bill.id)+' · '+escape(serviceMoment(bill.at))+'</p>')+
   '<table><thead><tr><th>قطعه یا خدمت</th><th>تعداد</th><th>پوشش هزینه</th><th>مبلغ مشتری</th></tr></thead><tbody>'+bill.lines.map((l:any)=>'<tr><td>'+escape(l.name)+'</td><td>'+escape(l.quantity.toLocaleString('fa-IR')+' '+l.unit)+'</td><td>'+escape(l.coverage)+'</td><td>'+escape(money(l.amountRial))+'</td></tr>').join('')+'</tbody></table><p><strong>جمع قابل پرداخت '+escape(money(bill.totalRial))+'</strong></p>'+(estimate?'<p>برآورد هزینه برای تأیید مشتری</p>':'');
 }
 return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>'+title+'</title><style>@font-face{font-family:Vazirmatn;src:url(/fonts/Vazirmatn.woff2)}body{font-family:Vazirmatn,Tahoma;padding:24px;line-height:1.75;color:#23305d}main{max-width:900px;margin:auto}p{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{padding:8px;border:1px solid #ddd}@media print{body{padding:0}button{display:none}tr{break-inside:avoid}}</style>'+documentPrintButton()+'<main><h1>'+title+'</h1><p>نفس‌یار · خدمات خانگی</p><p>مشتری '+escape(d.customer)+' · دستگاه '+escape(d.model)+' · سریال '+escape(d.serial)+'</p><p>شماره پرونده '+escape(c.id)+'</p>'+content+'</main></html>',{headers:documentHeaders});
}
async function get(request:Request){try{const u=await requireAccess(),q=new URL(request.url).searchParams,c=await caseAccess(q.get('case')||'',u),d=c.data,kind=q.get('kind')||'receipt';if(kind==='device_label'){if(d.domain!=='home'||d.agentId||!officeServiceAccess(u)||!d.intake)fail('پذیرش دفتر و دسترسی خدمات لازم است.',403);const qrText=serviceDeviceQr(d.serial);if(q.get('format')==='json')return Response.json({serial:d.serial,qrText,printed:false},{headers:{'Cache-Control':'private, no-store'}});const {qrcode,drawingSVG}=await import('@bwip-js/generic'),svg=qrcode({bcid:'qrcode',text:qrText,scale:3,padding:3,backgroundcolor:'FFFFFF'},drawingSVG());return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>لیبل دستگاه</title><style>@page{size:60mm 35mm;margin:0}body{font:12px Tahoma;margin:0}.label{box-sizing:border-box;width:60mm;height:35mm;padding:3mm;display:flex;align-items:center;gap:2mm}svg{width:25mm;height:25mm}bdi{overflow-wrap:anywhere}button{margin:10px}@media print{button{display:none}}</style>'+directLabelPanel(60,35,'.label')+documentPrintButton(60,35,true)+'<article class="label">'+svg+'<div><strong>نفس‌یار</strong><p>'+escape(d.model)+'</p><bdi>'+escape(d.serial)+'</bdi><p>شناسه دائمی دستگاه</p></div></article></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'self'; frame-ancestors 'self'; connect-src 'self' http://127.0.0.1:18743 http://127.0.0.1:18742; frame-src 'self'; img-src 'self' data: blob:"}});} if(['repair_estimate','repair_invoice','repair_payment'].includes(kind)||kind==='invoice'&&officeRepairCase(d)){
  if(!officeRepairCase(d)||!officeServiceAccess(u)&&!(domainWriteAccess(u,'home')&&role(u,'finance')))fail('دسترسی صورت‌حساب تعمیرات شرکت لازم است.',403);
  return repairDocument(kind==='invoice'?'repair_invoice':kind,c,q.get('payment'));
 } if(!['receipt','warranty','invoice'].includes(kind))fail('نوع چاپ معتبر نیست.');if(kind==='receipt'&&!d.intake)fail('ابتدا پذیرش ثبت شود.');if(kind==='warranty'&&!d.deliveredDay)fail('ابتدا تحویل واقعی دستگاه ثبت شود.');if(kind==='invoice'&&!d.repairedAt)fail('ابتدا تعمیر ثبت شود.');
 const parts=(d.repairs||[]).map((r:any)=>{const l=d.lines.find((l:any)=>l.id===r.lineId);return {name:l?.name||r.partCode,quantity:r.quantity/1000,batch:r.batchId}}),message=kind==='warranty'?'سریال '+d.serial+'؛ قطعات تعویض‌شده: '+parts.map((p:any)=>p.name+' ('+p.quantity+')').join('، ')+'؛ گارانتی قطعات از '+day(d.deliveredDay)+' تا پیش از '+day(monthsAfter(d.deliveredDay,6))+' است.':'';
 if(q.get('format')==='text')return Response.json({text:message,sent:false},{headers:{'Cache-Control':'private, no-store'}});
 const pairs=[['شماره پرونده',c.id],['سریال',d.serial],['مدل',d.model],['مشتری',d.customer],['تلفن',d.phone],['تاریخ پذیرش',day(d.intake?.day||'')],['تاریخ و ساعت ثبت پذیرش',serviceMoment(d.intake?.at)],['تاریخ و ساعت ثبت تحویل / عودت',serviceMoment(serviceCaseTiming(d).exitAt)],['کارکرد',d.intake?.hours||'نامشخص'],['تحویل‌دهنده',d.intake?.deliverer],['شماره تماس تحویل‌دهنده',d.intake?.delivererPhone||'ثبت نشده'],['کد ملی تحویل‌دهنده',d.intake?.delivererNationalId||'ثبت نشده'],['آدرس تحویل‌دهنده',d.intake?.delivererAddress||'ثبت نشده'],['لوازم همراه',d.intake?.accessories],['ظاهر دستگاه',d.intake?.appearance],['شرح مشتری',d.complaint]];
 const content=kind==='receipt'?pairs.map(([k,v])=>'<p><b>'+escape(k)+': </b>'+escape(v)+'</p>').join(''):kind==='warranty'?'<p>'+escape(message)+'</p>':'<p>سریال: '+escape(d.serial)+' — '+escape(d.customer)+'</p><table><tr><th>قطعه / خدمت</th><th>تعداد</th><th>مبلغ مشتری (ریال)</th></tr>'+d.lines.map((l:any)=>'<tr><td>'+escape(l.name)+'</td><td>'+escape(l.quantity/1000)+'</td><td>'+escape((BigInt(l.customerUnitRial)*BigInt(l.quantity)+BigInt(999))/BigInt(1000))+'</td></tr>').join('')+d.laborLines.map((l:any)=>'<tr><td>'+escape(l.name)+'</td><td>۱</td><td>'+escape(l.customerRial)+'</td></tr>').join('')+'</table><p>جمع: '+escape(d.customerTotal)+' ریال</p><p>برگه داخلی خدمات؛ ارسال به سامانه حسابداری یا صورتحساب مالیاتی انجام نشده است.</p>';
 const title=kind==='receipt'?'رسید پذیرش خدمات':kind==='warranty'?'گواهی گارانتی قطعات تعویض‌شده':'صورتحساب خدمات';
 return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>'+title+'</title><style>@font-face{font-family:Vazirmatn;src:url(/fonts/Vazirmatn.woff2)}body{font-family:Vazirmatn,Tahoma;padding:24px;line-height:1.6;color:#23305d}article{border:1px solid #bbb;padding:22px;margin-bottom:24px;break-inside:avoid}p{margin:7px 0}table{width:100%;border-collapse:collapse}td,th{padding:8px;border:1px solid #ddd}@media print{body{padding:0}button{display:none}}</style>'+documentPrintButton()+''+Array.from({length:kind==='receipt'?2:1},(_,i)=>'<article><h2>هم‌نفس · '+title+'</h2>'+(kind==='receipt'?'<p>'+(!i?'نسخه مشتری':'نسخه شرکت')+'</p>':'')+content+'<p>نام و امضای تحویل‌دهنده: .................... نام و امضای مسئول: ....................</p></article>').join('')+'</html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'self'; font-src 'self'; frame-ancestors 'self'; connect-src 'self' http://127.0.0.1:18743 http://127.0.0.1:18742; frame-src 'self'; img-src 'self' data: blob:"}});
 }catch(e){return accessResponse(e)||Response.json({error:'آماده‌سازی چاپ انجام نشد.'},{status:503})}}

export const GET=withServiceRolePreview(get);
