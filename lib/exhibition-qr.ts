export async function exhibitionQrImage(value:string,kind:'page'|'contact'){
 const {qrcode,drawingSVG}=await import('@bwip-js/generic');
 const contact=kind==='contact';
 const options={
  bcid:'qrcode',
  text:contact?'^ECI000026'+value:value,
  parsefnc:contact,
  eclevel:'M',
  scale:3,
  // BWIPP uses two drawing units per QR module. Leave four modules clear.
  padding:8,
  backgroundcolor:'FFFFFF',
 };
 const svg=qrcode(options,drawingSVG());
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
