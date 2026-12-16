import {documentPrintButton} from './direct-document';
import {directLabelPanel} from './direct-label';
import {batchLabelPdfScript,batchLabelPdfViewer,batchLabelPdfViewerCss} from './batch-label-pdf';
import {productLabelSize,readRoll,readLabelSize,labelContentCss,rollCss,rollInputs,rollPitch,rollRows,templatePicker,selectRollScript,type RollLayout,type LabelTemplate} from './label-roll';
import {AccessError} from './authorization';
export type BatchLabelOptions={layout:'thermal'|'a4'|'roll';roll?:RollLayout;symbol:'both'|'barcode'|'qr';copies:number;requestedCopies?:number;hideLocation?:boolean;width:number;height:number};
export function batchLabelSize(symbol:BatchLabelOptions['symbol'],code='',defaultLocation=''){return symbol==='qr'?{width:60,height:75}:symbol==='barcode'?{width:70,height:defaultLocation.length>120?50:40}:{width:100,height:80};}
export function batchLabelOptions(q:URLSearchParams,code='',defaultLocation=''):BatchLabelOptions{
 const choice=(key:string,values:string[],fallback:string)=>{const v=q.get(key)??fallback;if(!values.includes(v))throw new AccessError('قالب چاپ یا نوع کد معتبر نیست.',400);return v;};
 const number=(key:string,fallback:number,min:number,max:number)=>{const raw=q.get(key)??String(fallback);if(!/^\d+$/.test(raw)||Number(raw)<min||Number(raw)>max)throw new AccessError('تعداد یا اندازه لیبل خارج از محدوده است.',400);return Number(raw);};
 const symbol=choice('symbol',['both','barcode','qr'],'qr') as BatchLabelOptions['symbol'];
 const simpleQr=symbol==='qr' && (q.get('qrContent')??'scan')==='scan';
 const hideLocation=(q.get('location')??(simpleQr?'hide':'show'))==='hide';
 const size=simpleQr && hideLocation?productLabelSize:batchLabelSize(symbol,code,defaultLocation);
 const layout=choice('layout',['thermal','a4','roll'],'thermal') as BatchLabelOptions['layout'];
 const copies=number('copies',1,1,100);
 if(layout!=='roll')return {layout,symbol,copies,hideLocation,...readLabelSize(q,size)};
 const roll=readRoll(q,size);
 return {layout,symbol,width:roll.width,height:roll.height,hideLocation,copies:q.get('print')==='test'?Math.min(roll.columns,copies):copies,requestedCopies:copies,roll};
}
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export async function batchLabelHtml(batch:{id:string;data:Record<string,string>},o:BatchLabelOptions,printRequested=false,qrText=String(batch.data.code||''),defaultLocation='',qrContent:'scan'|'details'='scan',presets?:{templates:LabelTemplate[];admin:boolean;manageUrl:string;selected:string;canSave?:boolean}){
 const code=String(batch.data.code||'');if(!code||code.length>100)throw new AccessError('شماره بچ ثبت‌شده برای چاپ معتبر نیست.',400);
 if(o.symbol!=='qr'&&!/^[\x20-\x7e]+$/.test(code))throw new AccessError('این شماره قدیمی با بارکد Code 128 سازگار نیست؛ گزینه QR را انتخاب کنید.',400);
 // Pure JavaScript SVG encoders run locally in the worker; no external barcode service.
 const {code128,qrcode,drawingSVG}=await import('@bwip-js/generic');
 const barcode=o.symbol==='qr'?'':code128({bcid:'code128',text:code,scale:1,height:12,paddingwidth:10,paddingheight:1,backgroundcolor:'FFFFFF'},drawingSVG()) as string;
 const qr=o.symbol==='barcode'?'':qrcode({bcid:'qrcode',text:qrText,scale:1,padding:4,backgroundcolor:'FFFFFF'},drawingSVG()) as string;
 // Use the small roll at its actual size for the short, scannable batch identity.
 const compactProduct=o.width===productLabelSize.width && o.height===productLabelSize.height && o.symbol==='qr' && qrContent==='scan' && (!defaultLocation || o.hideLocation);
 const design=compactProduct?productLabelSize:batchLabelSize(o.symbol,code,defaultLocation),qrSize=Math.min(40,design.height-15);
 const name=esc(batch.data.part||batch.data.name||'کالا'),human=esc(code),id=esc(batch.id);
 const symbols=`<div class="symbols">${barcode?`<div class="barcode" role="img" aria-label="بارکد بچ ${human}">${barcode}</div>`:''}${qr?`<div class="qr" role="img" aria-label="QR بچ ${human}">${qr}</div>`:''}</div>`;
 const label=`<article class="label${compactProduct?' compact-product':''}"><div class="label-content">${compactProduct?'<img class="product-logo" src="/brand/nafasyar-logo.png" alt="نفس‌یار"><span class="brand-rule" aria-hidden="true"></span>':''}<div class="name" title="${name}">${name}</div>${symbols}<div class="batch" dir="${compactProduct?'rtl':'ltr'}">${compactProduct?'بچ \u2066'+human+'\u2069':human}</div>${defaultLocation&&!o.hideLocation?`<div class="storage"><strong>${batch.data.openingLocation?'محل بچ هنگام لیبل‌گذاری':'محل پیش‌فرض نگهداری'}:</strong> ${esc(defaultLocation)}</div>`:''}</div></article>`;
 const roll=o.roll,pitch=roll?rollPitch(roll):0;
 const columns=Math.max(1,Math.floor(194/(o.width+2)));
 const scale=Math.min(1,o.width/design.width,o.height/design.height);
 const rows=roll?rollRows(Array(o.copies).fill(label),roll):label.repeat(o.copies);
 const geometry=roll??readRoll(new URLSearchParams(),{width:o.width,height:o.height});

 const select=(key:string,choices:[string,string][],value:string)=>`<select name="${key}">${choices.map(([v,title])=>`<option value="${v}"${value===v?' selected':''}>${title}</option>`).join('')}</select>`;
 const advanced=`<div class="settings">
 <h2>اندازه و چیدمان</h2>
 <div class="options"><label>کاغذ${select('layout',[['thermal','لیبل تکی'],['roll','رول چندستونه'],...(o.layout==='a4'?[['a4','A4'] as [string,string]]:[])],o.layout)}</label><label>عرض، میلی‌متر<input name="width" type="number" step="0.01" min="0.01" value="${o.width}" required></label><label>ارتفاع، میلی‌متر<input name="height" type="number" step="0.01" min="0.01" value="${o.height}" required></label><fieldset id="roll-settings" ${roll?'':'hidden disabled'}><legend>اندازه‌های رول، میلی‌متر</legend><div style="display:flex;gap:10px;flex-wrap:wrap">${rollInputs(geometry,['width','height'])}</div><small>چاپ از چپ شروع می‌شود. فضای باقی‌مانده تا لبهٔ راست خالی می‌ماند. ارتفاع صفحهٔ چاپ برابر ارتفاع لیبل به‌علاوهٔ فاصلهٔ ردیف است.</small></fieldset></div>
 ${presets?`<div class="options">${templatePicker(presets.templates.filter(t=>t.layout!=='a4'),presets.manageUrl,presets.admin,presets.selected,presets.admin&&presets.canSave!==false)}</div>`:''}
 <button id="label-preview" type="submit">اعمال اندازه و چیدمان</button>
 <div class="actions pdf-options"><button type="submit" name="print" value="test" id="test-roll" ${roll?'':'hidden'}>یک ردیف آزمایشی در PDF</button>
 <button id="batch-pdf-submit" type="submit" name="print" value="1">دریافت PDF برای چاپ</button></div></div>`;
 return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>چاپ لیبل بچ ${human}</title><style>
 @font-face{font-family:Vazirmatn;src:url('/fonts/Vazirmatn.woff2') format('woff2');font-display:swap}*{box-sizing:border-box}body{margin:0;background:#eef2f7;color:#111;font-family:Vazirmatn,Tahoma,sans-serif}header{max-width:900px;margin:16px auto;padding:16px;background:white;border-radius:12px;line-height:1.9}h1{font-size:20px;margin:0}.recommendation{padding:10px 12px;background:#eef8f3;border-radius:8px;font-weight:600}form{display:flex;gap:12px;flex-wrap:wrap;align-items:end}label{display:flex;flex-direction:column;font-size:13px}input,select,button{font:inherit;padding:7px;border:1px solid #bbc7d4;border-radius:6px}input{width:90px}button{cursor:pointer}.print{margin-top:12px;background:#177a4c;color:white;padding:8px 20px}.sheet{display:grid;grid-template-columns:repeat(${o.layout==='a4'?columns:1},${o.width}mm);gap:${o.layout==='a4'?'2mm':'0'};width:max-content;margin:16px auto}.label{width:${o.width}mm;height:${o.height}mm;background:white;break-inside:avoid;border:1px dashed #aaa;overflow:hidden;direction:rtl}.label-content{padding:2mm;display:flex;flex-direction:column;align-items:stretch;justify-content:space-between}${labelContentCss(o,design)}.name{display:flex;flex-direction:column;justify-content:center;flex-shrink:0;min-width:0;height:10mm;font-size:9pt;font-weight:bold;line-height:1.15;overflow:hidden;overflow-wrap:anywhere;text-align:center}.name-line{flex-shrink:0;white-space:nowrap}.symbols{display:flex;flex-direction:${o.symbol==='both'?'column':'row'};gap:1mm;align-items:center;justify-content:center;direction:ltr;height:${o.symbol==='both'?qrSize+15:o.symbol==='barcode'?14:qrSize}mm;flex-shrink:0}.barcode{width:100%;min-width:0;height:14mm}.barcode svg{width:100%;height:100%;display:block}.qr{width:${qrSize}mm;height:${qrSize}mm;flex-shrink:0}.qr svg{width:100%;height:100%;display:block}.batch{font:700 ${code.length>35?'6':'8'}pt monospace;text-align:center;white-space:nowrap}.storage{font-size:6.5pt;line-height:1.25;text-align:center;overflow-wrap:anywhere}small{color:#526276}${roll?rollCss(roll)+`.roll-row .label{padding:1.5mm} .roll-row .name{font-size:8pt}.roll-row .symbols,.roll-row .barcode{${o.symbol==='barcode'&&o.height<30?'height:8mm':''}}.roll-row .batch{font-size:${o.width<35?5:7}pt}`:''}@page{size:${roll?`${roll.rollWidth}mm ${pitch}mm`:o.layout==='thermal'?`${o.width}mm ${o.height}mm`:'A4'};margin:${o.layout==='a4'?'8mm':'0'}}@media print{body{background:white}header{display:none}.sheet{margin:0;${o.layout==='thermal'?'display:block;':''}}.label{border:0;${o.layout==='thermal'?'break-after:page;':''}}.label:last-child{break-after:auto}}
 .compact-product .label-content{display:grid;padding:1mm;grid-template-columns:minmax(0,1fr) 24mm;grid-template-rows:9mm 14.5mm 3.5mm;gap:.5mm;align-items:center}
 .compact-product .symbols{grid-column:2;grid-row:1/3;width:24mm;height:24mm}
 .compact-product .qr{width:24mm;height:24mm}
 .compact-product .product-logo{grid-column:1;grid-row:1;justify-self:center;width:auto;height:auto;max-width:100%;max-height:8mm}
 .compact-product .brand-rule{grid-column:1;grid-row:1;align-self:end;background:#111;height:.25mm}
 .compact-product .name{grid-column:1;grid-row:2;height:100%;font-size:10pt}

 .compact-product .batch{grid-column:1/3;grid-row:3;font-family:Vazirmatn,Tahoma,sans-serif;font-size:10pt;line-height:1.2}
 @media screen{
 body{color:#20394b;background:#f3f6f9}
 header{max-width:720px;margin:12px auto;padding:16px;box-shadow:0 3px 20px #16364b0b}
 header>p{margin:2px 0 10px;overflow-wrap:anywhere}header>p:empty{display:none}
 h1{color:#096450}form{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
 .quick,.options,.actions{display:flex;align-items:end;gap:10px;flex-wrap:wrap}
 .quick span{color:#486276;align-self:center;font-size:13px}
 details{border-top:1px solid #dae5e7;padding:7px 0}
 summary{cursor:pointer;color:#28566a;font-size:14px;font-weight:600}
 .options{margin:12px 0;align-items:end}.options>*{min-width:0;max-width:100%}
 header input,header select,header button{min-height:44px;max-width:100%;border-radius:9px;background:#fff}
 .quick button{margin-inline-start:auto}.print-now{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.print-now .print{flex:auto;margin:0;font-size:17px;font-weight:600;background:#086951;color:white;border:0}.print-now .print:disabled{background:#657583}.direct-label [data-status]{display:block;font-size:13px;margin:6px 0;color:#40586c}.direct-label [data-current-printer]{overflow-wrap:anywhere}.actions .print{margin:0;flex:auto;background:#086951;color:white;border:0}
 .actions{margin-bottom:6px}.recommendation{font-size:13px;font-weight:400}
 header{display:flex;flex-direction:column}
 #label-options{display:contents}
 .quick{margin-bottom:5px}
 header .direct-label{margin-bottom:0}
 #label-options>details{order:2}
 header>details{order:3}
 details>summary{padding-block:3px}
 header .direct-label [data-printer-settings]{margin-top:8px}
 header{max-width:620px;padding:20px;border:1px solid #dfe8eb}
 .product,.quick{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
 .product bdi{color:#496478;font-size:14px}.opening-location{color:#496478}
 .quick{padding:10px 0;border-top:1px solid #dae5e7}
 .quick label{flex-direction:row;align-items:center;gap:10px;font-weight:600}
 .quick input{text-align:center;width:78px;font-size:16px}
 .print-now{align-items:center}.print-now [data-current-printer]{order:-1;color:#28465c;font-weight:600}
 .direct-label [data-status]:empty{display:none}
 .settings h2{font-size:15px;margin:10px 0 0}.settings{border-top:1px solid #dae5e7;margin-top:12px}
 .settings fieldset{margin:0;border:1px solid #dae5e7;border-radius:10px;width:100%}
 .settings .actions{margin:12px 0 0}.settings button,.direct-label [data-connect],.direct-label [data-test]{color:#145c52}
 .direct-label [data-printer-settings]>label,.direct-label [data-printer-settings] button{margin:4px 0;max-width:100%}
 .direct-label [data-printer]{min-width:0;max-width:100%}
 .sheet{max-width:100%;overflow:auto;max-height:44vh;box-shadow:0 6px 22px #14364b12}
 @media(max-width:540px){header{margin:8px;padding:14px}.quick span{font-size:12px}.print-now .print{width:100%}.print-now{gap:4px}}

 }
 ${batchLabelPdfViewerCss}
 </style><style id="batch-pdf-page-style"></style></head><body><header>
 <h1>چاپ لیبل بچ</h1>
 <p class="product"><strong>${name}</strong> <bdi dir="ltr">${human}</bdi></p>
 ${batch.data.openingLocation&&o.hideLocation?`<p class="opening-location"><small>محل بچ هنگام لیبل‌گذاری: <bdi>${esc(batch.data.openingLocation)}</bdi> (فقط نمایش در صفحه)</small></p>`:''}
 <form id="label-options" method="get">
 <input type="hidden" name="id" value="${id}">
 ${o.symbol!=='qr'?'<input type="hidden" name="symbol" value="'+o.symbol+'">':''}
 ${qrContent==='details'?'<input type="hidden" name="qrContent" value="details">':''}
 ${!o.hideLocation?'<input type="hidden" name="location" value="show">':''}
 <div class="quick"><label>تعداد لیبل<input name="copies" type="number" min="1" max="100" value="${o.requestedCopies??o.copies}" required></label>
 <span>${roll?'رول':o.layout==='a4'?'برگه A4':'لیبل تکی'} · عرض ${o.width} × ارتفاع ${o.height} میلی‌متر</span></div>
 ${o.layout!=='a4'?directLabelPanel(roll?.rollWidth??o.width,o.height,".sheet .label",true,advanced,!!roll):advanced}
 </form><p id="roll-feedback" role="status"></p><p id="batch-pdf-status" role="status"></p>${o.layout==='a4'?documentPrintButton():''}
 </header><main class="sheet" aria-label="پیش‌نمایش لیبل">${rows}</main>
 ${batchLabelPdfViewer()}<script>
const form=document.getElementById('label-options');
const layout=form.elements.namedItem('layout');
function updateRoll(){
 const roll=layout.value==='roll',settings=document.getElementById('roll-settings');
 settings.hidden=settings.disabled=!roll;
 document.getElementById('test-roll').hidden=!roll;
}
layout.addEventListener('change',updateRoll);
form.addEventListener('invalid',e=>e.target.closest?.('details')?.setAttribute('open',''),true);
const feedback=document.getElementById('roll-feedback');
function validRoll(){
 if(layout.value!=='roll')return true;
 const read=key=>Number(form.elements.namedItem(key).value);
 const columns=read('columns'),used=read('left')+columns*read('width')+(columns-1)*read('gapX');
 if(used-read('rollWidth')>0.00001||read('top')>read('gapY')){
  form.querySelector?.('[data-printer-settings]')?.setAttribute('open','');feedback.textContent='عرض رول برای این چیدمان کافی نیست یا جابه‌جایی بالا از فاصلهٔ ردیف بیشتر است.';
  return false;
 }
 return true;
}
form.addEventListener('submit',event=>{if(!validRoll())event.preventDefault();});
const copiesInput=form.elements.namedItem('copies');
copiesInput.addEventListener('input',()=>{
 if(copiesInput.validity.valid)syncBatchLabelCopies(copiesInput.valueAsNumber);
});
${batchLabelPdfScript({layout:o.layout,width:o.width,height:o.height,roll,columns,pitch,scale},printRequested)}
</script>${presets?'<script>'+selectRollScript+'</script>':''}</body></html>`;
}
