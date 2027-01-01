import {documentPrintButton} from '@/lib/direct-document';
import {requireAccess,AccessError,accessResponse} from '@/lib/authorization';
import {withServiceRolePreview} from '@/lib/service-role-preview';
import {storage} from '@/lib/storage';
import {entity,warehouseAccess} from '@/lib/material-flow';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {salesRep,salesStaff,salesScope} from '@/lib/sales';
import {transportAccess} from '@/lib/transport';
import {assignedPackageDriver,parseShippingQr,shippingQr} from '@/lib/shipping-packages';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
async function get(request:Request){try{
 const u=await requireAccess(),q=new URL(request.url).searchParams;
 let saleId=q.get('saleId')||'',packageId=q.get('packageId')||'';
 if(q.get('code'))({saleId,packageId}=parseShippingQr(q.get('code')!));
 if(!saleId||saleId.length>200)throw new AccessError('شناسه بسته معتبر نیست.',400);
 const db=storage(),row:any=await db.prepare("SELECT * FROM flow_entities WHERE type='sale' AND id=?").bind(saleId).first();
 if(!row)throw new AccessError('بسته پیدا نشد.',404);const sale=entity(row),d=sale.data;
 const missionRow=d.transportId?await db.prepare("SELECT * FROM flow_entities WHERE type='transport' AND id=?").bind(d.transportId).first():null,linked=missionRow?entity(missionRow):null;
 const pickupAllowed=assignedPackageDriver(u,d,linked?.data);
 if(u.isAdmin||pickupAllowed){}else if(salesRep(u)||salesStaff(u)){await salesScope(u,d.salesAgentId,'read');}
 else if(warehouseAccess(u,'finished')){const ws=await warehouseDirectory();for(const did of d.deviceIds){const b:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='build'").bind(did).first();const wid=b&&JSON.parse(b.data).warehouseId;const w=ws.find(w=>w.id===wid&&w.data.active);if(!w||!warehouseMember(u,w,'inventory'))throw new AccessError('بسته در دسترسی شما نیست.',404);}}
 else if(d.transportId){await transportAccess(u,d.transportId);}else throw new AccessError('بسته در دسترسی شما نیست.',404);
 if(d.state==='cancelled')throw new AccessError('حواله لغو شده است.',409);
 const packages=d.shippingPackages||[],p=packages.find((p:any)=>p.id===packageId);
 if(packageId&&!p||!packages.length)throw new AccessError('بسته پیدا نشد.',404);
 const mission=d.transportId?(pickupAllowed?linked:await transportAccess(u,d.transportId)):null;
 if(q.get('format')!=='print')return Response.json({saleId,orderCode:d.packageOrderCode||'',pickup:{allowed:pickupAllowed,state:d.state,receivedDeviceIds:d.acknowledgedDeviceIds||[],packageReceipts:d.pickupPackageReceipts||[]},packages:packages.map((p:any)=>({...p,qrText:shippingQr(saleId,p.id)})),package:p?{...p,qrText:shippingQr(saleId,p.id)}:null,recipient:d.packageRecipient,mission:mission?{id:mission.id,revision:mission.revision,state:mission.data.state,needsChecklist:pickupAllowed&&['assigned','requested'].includes(mission.data.state)&&!mission.data.checklist,blocked:mission.data.blocker?.state==='open',nextAction:mission.data.state==='collected'?(mission.data.inbound||mission.data.route==='direct'?'offer':'carrier'):'',receivedDeviceIds:mission.data.receivedDeviceIds||[],packageReceipts:mission.data.packageReceipts||[]}:null},{headers:{'Cache-Control':'private, no-store'}});
 const {qrcode,drawingSVG}=await import('@bwip-js/generic');
 const contact=(title:string,c:any,workMobile?:string,names?:string[],liaison?:string)=>{
  const phone=(label:string,value:unknown)=>'<div><span>'+esc(label)+'</span><bdi dir="ltr">'+esc(value)+'</bdi></div>';
  return `<section>
   <div class="identity"><h2>${title}</h2><strong class="city">${esc(c?.city)}</strong><b class="name">${esc(c?.name)}</b></div>
   <div class="phones${workMobile?' pair':''}">${phone(workMobile?'تلفن ثابت':'تلفن',c?.phone)}${workMobile?phone(liaison?'رابط باربری · '+liaison:'موبایل رابط باربری',workMobile):''}</div>
   ${!workMobile&&liaison?'<p>رابط باربری · <b>'+esc(liaison)+'</b></p>':''}
   <p class="address">${c?.province?'<b>استان '+esc(c.province)+'</b>، ':''}${esc(c?.address)}</p>
   ${names?.length?'<p class="origin">انبار مبدأ · <b>'+names.map(esc).join('، ')+'</b></p>':''}
  </section>`;
 };
 const html=(p:any)=>{
  const qr=qrcode({bcid:'qrcode',text:shippingQr(saleId,p.id),scale:3,padding:4,backgroundcolor:'FFFFFF'},drawingSVG());
  const length=[d.packageSender,d.packageRecipient].reduce((sum,c)=>sum+String(c?.address||'').length+String(c?.name||'').length,0);
  const compact=length>165||p.serials.length>6;
  return `<article class="${compact?'compact':''}">
   <header><img src="/brand/nafasyar-logo.png" alt="نفس‌یار طب"><h1>برگه ارسال محصول نهایی</h1><b>بسته ${p.number} از ${packages.length} · ${p.deviceIds.length} دستگاه</b></header>
   <div class="contacts">
    ${contact('فرستنده',d.packageSender,d.packageSender?.mobile,p.warehouseNames,d.packageSender?.contactName)}
    ${contact('گیرنده',d.packageRecipient)}
   </div>
   <div class="devices"><div><b>سریال دستگاه‌های این بسته</b><bdi>${esc(p.model)}</bdi></div>
    <div class="serials">${p.serials.map((s:string)=>'<bdi>'+esc(s)+'</bdi>').join('')}</div>
   </div>
   <footer><div class="refs">
    <p>سفارش <bdi>${esc(d.packageOrderCode||d.salesOrderId||'—')}</bdi></p>
    <p>حواله <bdi>${esc(saleId)}</bdi></p>
    <p>شناسه بسته <bdi>${esc(p.id)}</bdi></p>
    <p class="hint">با اسکن کد، سریال‌ها را بررسی کنید. دریافت فقط با تأیید ثبت می‌شود.</p>
   </div><div class="code">${qr}</div></footer>
  </article>`;
 };
 const styles=`
 @page{size:A5 portrait;margin:6mm}
 *{box-sizing:border-box}
 body{font:15px/1.42 Tahoma,Arial,sans-serif;color:#101820;margin:0 auto;max-width:136mm}
 h1,h2,p{margin:0}
 article{min-height:196mm;display:flex;flex-direction:column;break-after:page;gap:3mm;overflow-wrap:anywhere}
 article:last-child{break-after:auto}
 header,.identity,.devices>div:first-child,footer{display:flex;align-items:center;justify-content:space-between;gap:2mm}
 header{border-bottom:2px solid;padding-bottom:2mm;font-size:15px}
 header img{width:25mm;height:13mm;object-fit:contain;flex:none}
 h1{font-size:17px}
 .contacts{display:grid;flex:1 0 auto;gap:3mm}
 section{border:1.6px solid;padding:3mm 4mm;break-inside:avoid;display:flex;flex-direction:column;justify-content:space-evenly}
 .identity{padding-bottom:2mm;border-bottom:1px solid #84909b}
 h2{font-size:17px;border:1px solid;padding:1mm 2mm;flex:none}
 .city{font-size:34px;line-height:1.35;flex-shrink:0;max-width:55%;overflow-wrap:break-word}
 .name{font-size:21px;margin-inline-start:auto;text-align:left;overflow-wrap:break-word;min-width:0}
 .phones{padding:2mm 0;display:grid}
 .phones>div{display:flex;gap:3mm;align-items:center;min-width:0}
 .phones span{font-size:15px;font-weight:bold}
 .phones bdi{font:bold 29px/1.2 Arial,Tahoma,sans-serif;letter-spacing:.5px;min-width:0}
 .phones.pair{grid-template-columns:1fr 1fr}
 .pair>div{display:grid;gap:.6mm;justify-items:center}
 .pair>div+div{border-inline-start:1px solid #84909b}
 .address{font-size:19px;line-height:1.5}
 .origin{font-size:15px;margin-top:1mm}
 .devices{border-block:1px solid;padding:2mm 1mm;line-height:1.35}
 .devices>div:first-child{font-size:16px;break-after:avoid}
 .serials{display:flex;flex-wrap:wrap;gap:1mm 5mm;font:bold 18px/1.3 Arial,Tahoma,sans-serif;margin-top:1mm}
 .serials bdi{break-inside:avoid}
 footer{margin-top:auto;break-inside:avoid;font-size:12px;gap:3mm}
 .refs{min-width:0;line-height:1.6}
 .hint{margin-top:1mm;font-size:11px}
 .code{flex:none;background:white;padding:2mm}
 .code svg{width:25mm;height:25mm;display:block}
 .compact,.compact .contacts{gap:2mm}
 .compact section{padding:2mm 3mm}
 .compact .address{font-size:17px;line-height:1.35}
 .compact .phones{padding:1mm 0}
 .compact .serials{font-size:15px}
 .compact .name{font-size:19px}
 button{padding:10px;margin:10px}
 @media screen and (max-width:510px){
  header img{width:18mm;height:10mm}
  body{padding:8px}article{min-height:0}.city{font-size:24px}.name{font-size:16px}
  h1,h2,header,.phones span{font-size:14px}.phones bdi{font-size:clamp(15px,4.8vw,24px)}
  .address{font-size:16px}.serials{font-size:16px}.identity{flex-wrap:wrap}.refs{font-size:11px}
 }
 @media print{button{display:none}}
 `;
 return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>برگه بسته‌های محصول نهایی</title><style>'+styles+'</style>'+documentPrintButton(148,210)+(p?[p]:packages).map(html).join('')+'</html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'self'; frame-ancestors 'self'; connect-src 'self' http://127.0.0.1:18743 http://127.0.0.1:18742; frame-src 'self'; img-src 'self' data: blob:"}});
 }catch(e){return accessResponse(e)||Response.json({error:e instanceof Error&&!/SQLITE|D1/.test(e.message)?e.message:'بسته دریافت نشد.'},{status:400});}}
export const GET=withServiceRolePreview(get);
