import {batchLabelPdfScript,batchLabelPdfViewer,batchLabelPdfViewerCss} from './batch-label-pdf';
import {directLabelPanel} from './direct-label';
import {printEsc,productLabelSize} from './label-roll';

export async function deviceLabelHtml(model:string,serial:string,qrText:string,printRequested=false){
 const {width,height}=productLabelSize;
 const {qrcode,drawingSVG}=await import('@bwip-js/generic');
 const qr=qrcode({bcid:'qrcode',text:qrText,scale:4,padding:8,backgroundcolor:'FFFFFF'},drawingSVG());
 const pdf=batchLabelPdfScript({
  layout:'thermal',width,height,columns:1,pitch:0,scale:1,filename:'device-label.pdf',
 },printRequested);
 return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>چاپ لیبل دستگاه</title>
 <style>
 @font-face{font-family:Vazirmatn;src:url('/fonts/Vazirmatn.woff2') format('woff2');font-display:swap}
 @page{size:${width}mm ${height}mm;margin:0}
 *{box-sizing:border-box}
 body{margin:0;background:#eef2f7;color:#111;font-family:Vazirmatn,Tahoma,sans-serif}
 header{max-width:900px;margin:16px auto;padding:16px;background:white;border-radius:12px}
 h1{font-size:20px;margin:0}button,select{font:inherit;padding:7px;border:1px solid #bbc7d4;border-radius:6px}
 .sheet{width:max-content;margin:16px auto}
 .label{width:${width}mm;height:${height}mm;padding:1.5mm;background:#fff;overflow:hidden;text-align:center;display:grid;grid-template-columns:minmax(0,1fr) 23mm;grid-template-rows:8mm 14mm 4mm;gap:.5mm;align-items:center}
 .label .qr{grid-column:2;grid-row:1/3;width:23mm;height:23mm}.label .qr svg{display:block;width:100%;height:100%}
 .product-logo{grid-column:1;grid-row:1;justify-self:center;max-width:100%;max-height:7mm}
 .brand-rule{grid-column:1;grid-row:1;align-self:end;background:#111;height:.25mm}
 .name{grid-column:1;grid-row:2;height:14mm;min-width:0;display:flex;flex-direction:column;justify-content:center;line-height:1.15;font-size:10pt;font-weight:bold;overflow:hidden}
 .name-line{flex-shrink:0;white-space:nowrap}
 .batch{grid-column:1/3;grid-row:3;line-height:1.2;font-size:8pt;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 @media print{body{background:white}header{display:none}.sheet{margin:0}}
 ${batchLabelPdfViewerCss}
 </style><style id="batch-pdf-page-style"></style></head><body>
 <header>
  <h1>چاپ لیبل دائمی دستگاه</h1>
  <p>${printEsc(model)} · <bdi>${printEsc(serial)}</bdi></p>
  <button type="button" id="batch-pdf-submit">باز کردن PDF برای چاپ</button>
  <p id="batch-pdf-status" role="status" aria-live="polite"></p>
  ${directLabelPanel(width,height,'.sheet .label')}
 </header>
 <main class="sheet"><article class="label">
  <img class="product-logo" src="/brand/nafasyar-logo.png" alt="نفس‌یار">
  <span class="brand-rule" aria-hidden="true"></span>
  <div class="name">${printEsc(model)}</div>
  <div class="qr" role="img" aria-label="کیوآر دائمی دستگاه">${qr}</div>
  <div class="batch">سریال &#x2066;${printEsc(serial)}&#x2069;</div>
 </article></main>
 ${batchLabelPdfViewer('PDF لیبل دستگاه')}
 <script>
 ${pdf}
 document.getElementById('batch-pdf-submit').addEventListener('click',()=>showBatchLabelPdf(false));
 </script></body></html>`;
}
