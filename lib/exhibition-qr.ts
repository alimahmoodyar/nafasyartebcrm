import {qrcode,drawingSVG} from '@bwip-js/generic';

export function exhibitionQrSvg(value:string,kind:'page'|'contact'){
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
 return qrcode(options,drawingSVG());
}

export function exhibitionQrImage(value:string,kind:'page'|'contact'){
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(exhibitionQrSvg(value,kind));
}
