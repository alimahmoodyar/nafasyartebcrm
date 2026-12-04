const stationWindowHelperId='kloniieifgpiopchnggjglmcdkbggkde';

async function deviceProof(parts){
 const payload=parts?JSON.stringify(parts):null;
 let reply;
 try{reply=await window.chrome?.runtime?.sendMessage(stationWindowHelperId,{action:'device-proof',payload})}catch{}
 if(!reply?.fingerprint)throw new Error('کلید سخت‌افزاری ایستگاه در دسترس نیست. افزونه و برنامهٔ ویندوز را روی دستگاه ثبت‌شده بررسی کنید.');
 return reply;
}

async function stationDeviceProof(connection,parts){
 const reply=await deviceProof(parts);
 if(reply.fingerprint!==connection.deviceFingerprint)throw new Error('این کامپیوتر دستگاه ثبت‌شدهٔ ایستگاه نیست.');
 if(parts&&!reply.signature)throw new Error('امضای سخت‌افزاری ایستگاه انجام نشد.');
 return reply.signature;
}

async function stationDeviceHeaders(connection,path,options={}){
 const headers=new Headers(options.headers);
 if(!connection?.deviceFingerprint||!headers.has('Authorization'))return headers;
 const url=new URL(path,location.origin),time=String(Date.now());
 const digest=options.body?btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(options.body))))):'';
 const proof=await stationDeviceProof(connection,['hamnafas-tpm-api-v1',connection.station.id,options.method||'GET',url.pathname+url.search,time,digest]);
 headers.set('X-Hamnafas-Station-Time',time);
 headers.set('X-Hamnafas-Station-Proof',proof);
 return headers;
}
