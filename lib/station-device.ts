import {env} from 'cloudflare:workers';
import {AccessError} from './authorization';

const rsa={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
const encoder=new TextEncoder();
const provenTpmPolicies=['1.3.6.1.4.1.311.21.30','1.3.6.1.4.1.311.21.31'];
type Punch={id:string;memberId:string;at:string;direction:'in'|'out'|'auto'};
export type DeviceBinding={fingerprint:string;publicKey:string;expiresAt:string;boundAt:string};

function decode(value:unknown,limit:number){
 if(typeof value!=='string'||!value.length||value.length>limit||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Invalid Base64');
 return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
}

function toBase64(buf:ArrayBuffer){return btoa(String.fromCharCode(...new Uint8Array(buf)))}
export function parseDeviceFingerprint(value:unknown){
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/i.test(value.trim()))throw new AccessError('اثر انگشت SHA-256 گواهی ایستگاه را وارد کنید.',400);
 return value.trim().toLowerCase();
}

export function configuredDeviceIssuer(){
 const value=env.ATTENDANCE_TPM_ISSUER_CERT;
 if(!value)throw new AccessError('مرجع صدور گواهی TPM هنوز روی سرور هم‌نفس تنظیم نشده است.',503);
 return value;
}

async function verifies(publicKey:string,message:string,signature:unknown){
 try{
  const key=await crypto.subtle.importKey('spki',decode(publicKey,2048),rsa,false,['verify']);
  return await crypto.subtle.verify(rsa,key,decode(signature,1024),encoder.encode(message));
 }catch{return false}
}

export async function attestStationDevice(ticket:string,fingerprint:string,certificate:unknown,signature:unknown):Promise<DeviceBinding>{
 const trustedIssuer=configuredDeviceIssuer();
 try{
  const raw=decode(certificate,10000);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==fingerprint)throw Error('Unexpected certificate');
  // Initialize the Reflect API before loading the certificate parser in the Worker.
  await import('reflect-metadata');
  const {BasicConstraintsExtension,CertificatePolicyExtension,KeyUsageFlags,KeyUsagesExtension,X509Certificate}=await import('@peculiar/x509');
  const cert=new X509Certificate(raw),issuer=new X509Certificate(decode(trustedIssuer,16000));
  const now=new Date();
  const leafUsage=cert.getExtension(KeyUsagesExtension)?.usages||0;
  const issuerUsage=issuer.getExtension(KeyUsagesExtension)?.usages||0;
  if(cert.issuer!==issuer.subject||issuer.getExtension(BasicConstraintsExtension)?.ca!==true||!(issuerUsage&KeyUsageFlags.keyCertSign)||
     cert.getExtension(BasicConstraintsExtension)?.ca===true||!(leafUsage&KeyUsageFlags.digitalSignature)||
     issuer.notBefore>now||issuer.notAfter<=now||cert.notBefore>now||cert.notAfter<=now||
     !cert.getExtension(CertificatePolicyExtension)?.policies.some(oid=>provenTpmPolicies.includes(oid))||
     !await cert.verify({publicKey:issuer.publicKey,date:now},crypto))throw Error('Untrusted TPM certificate');
  const key=await cert.publicKey.export(rsa,['verify'],crypto);
  const bits=(key.algorithm as RsaHashedKeyAlgorithm).modulusLength;
  if(bits<2048||bits>4096)throw Error('Invalid TPM key');
  const publicKey=toBase64(cert.publicKey.rawData);
  if(!await verifies(publicKey,JSON.stringify(['hamnafas-tpm-link-v1',ticket]),signature))throw Error('Missing TPM proof');
  return {fingerprint,publicKey,boundAt:now.toISOString(),expiresAt:new Date(Math.min(+issuer.notAfter,+cert.notAfter)).toISOString()};
 }catch{throw new AccessError('گواهی TPM این دستگاه یا امضای مجوز نصب تأیید نشد.',401)}
}

export async function verifyDevicePunch(device:DeviceBinding,stationId:string,event:Punch,signature:unknown){
 if(event.at<device.boundAt||event.at>=device.expiresAt||
    !await verifies(device.publicKey,JSON.stringify(['hamnafas-tpm-punch-v1',stationId,event.id,event.memberId,event.at,event.direction]),signature))
  throw new AccessError('امضای تردد با سخت‌افزار ثبت‌شدهٔ این ایستگاه مطابقت ندارد.',403);
}

export async function verifyDeviceRequest(device:DeviceBinding,stationId:string,request:Request,body?:unknown){
 const url=new URL(request.url),time=request.headers.get('X-Hamnafas-Station-Time')||'';
 const timestamp=Number(time);
 const digest=body===undefined?'':toBase64(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(body))));
 if(!/^\d{13}$/.test(time)||Math.abs(Date.now()-timestamp)>90000||Date.now()>=Date.parse(device.expiresAt)||
    !await verifies(device.publicKey,JSON.stringify(['hamnafas-tpm-api-v1',stationId,request.method,url.pathname+url.search,time,digest]),request.headers.get('X-Hamnafas-Station-Proof')))
  throw new AccessError('این درخواست باید روی دستگاه تأییدشدهٔ ایستگاه اجرا شود.',401);
}
