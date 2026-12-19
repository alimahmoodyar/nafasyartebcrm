export const approvedAssetLabelScript=String.raw`
let approvedAssetsReady,approvedLogo;
function prepareApprovedAssets(){
 if(approvedAssetsReady)return approvedAssetsReady;
 return approvedAssetsReady=(async()=>{
  const labels=document.querySelectorAll('.approved-asset');
  if(!labels.length)return;
  await document.fonts.load('800 34px Vazirmatn');
  await document.fonts.ready;
  const logo=new Image();
  logo.src='/brand/nafasyar-logo.png';
  await logo.decode();
  approvedLogo=logo;
  for(const label of labels)await drawApprovedAsset(label,8);
 })().catch(error=>{approvedAssetsReady=null;throw error;});
}
async function drawApprovedAsset(label,dots,delta=false){
   const logo=approvedLogo;
   const canvas=dots===8&&!delta?label.querySelector('canvas'):document.createElement('canvas');
   canvas.width=45*dots;canvas.height=30*dots;
   const ctx=delta?canvas.getContext('2d',{willReadFrequently:true}):canvas.getContext('2d');
   ctx.scale(dots/8,dots/8);
   ctx.fillStyle='white';ctx.fillRect(0,0,360,240);
   ctx.filter='grayscale(1) contrast(2)';
   ctx.drawImage(logo,200,6,146,75);ctx.filter='none';
   ctx.fillStyle='black';ctx.fillRect(174,88,174,2);
   const qr=label.querySelector('svg'),qrImage=await loadLabelSvg(qr);
   if(dots===8)ctx.drawImage(qrImage,17,35,132,132);
   else {
    // bwip-js scale 2 draws four SVG units per module. Use integral dots and a quiet zone.
    const modules=qr.viewBox.baseVal.width/4;
    const size=modules*Math.floor(20*dots/(modules+8));
    ctx.save();ctx.resetTransform();
    ctx.drawImage(qrImage,Math.round(83*dots/8-size/2),Math.round(101*dots/8-size/2),size,size);
    ctx.restore();
   }
   const write=(value,x,y,size,font,space,align='right')=>{
    ctx.textAlign=align;ctx.direction=font.includes('Arial')?'ltr':'rtl';
    ctx.font=font.replace('SIZE',size);
    while(size>4&&ctx.measureText(value).width>space)ctx.font=font.replace('SIZE',--size);
    ctx.fillText(value,x,y,space);
   };
   write(label.dataset.name,348,135,34,'800 SIZEpx Vazirmatn',180);
   // Leave room for Delta's 28-dot feed correction without shrinking the code or QR.
   write('شماره اموال',348,delta?172:177,21,'600 SIZEpx Vazirmatn',175);
   write(label.dataset.assetCode,348,delta?208:216,32,'bold SIZEpx Arial',183);
   if(label.dataset.assetNumber){
    write('ردیف ثبت گروهی: '+Number(label.dataset.assetNumber).toLocaleString('fa-IR',{minimumIntegerDigits:2}),83,delta?200:208,16,'650 SIZEpx Vazirmatn',154,'center');
   }
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
   for(let i=0;i<pixels.data.length;i+=4){
    const ink=pixels.data[i]<175?0:255;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=ink;
   }
   ctx.putImageData(pixels,0,0);
   return canvas;
}
window.addEventListener('load',()=>prepareApprovedAssets().catch(()=>assetPdfStatus('آماده‌سازی طرح لیبل انجام نشد.')));
`;
