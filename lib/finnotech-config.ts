import {env} from 'cloudflare:workers';
import {AccessError} from './authorization';
import {encryptToken,decryptToken} from './llm-secrets';

const key='private-settings/finnotech.v1';
export type FinConfig={
 FINNOTECH_CLIENT_ID:string;FINNOTECH_CLIENT_SECRET:string;FINNOTECH_ENV:string;
 FINNOTECH_UNIT:string;FINNOTECH_NID:string;version:string;
};
export async function readFin():Promise<FinConfig>{
 const saved=await env.BUCKET?.get(key);
 if(saved)return JSON.parse(await decryptToken(new TextDecoder().decode(await saved.arrayBuffer()),key));
 return {FINNOTECH_CLIENT_ID:env.FINNOTECH_CLIENT_ID||'',FINNOTECH_CLIENT_SECRET:env.FINNOTECH_CLIENT_SECRET||'',
 FINNOTECH_NID:env.FINNOTECH_NID||'',FINNOTECH_ENV:env.FINNOTECH_ENV||'sandbox',FINNOTECH_UNIT:env.FINNOTECH_UNIT||'',version:'host'};
}
export function fields(c:FinConfig){
 return {clientId:c.FINNOTECH_CLIENT_ID,mode:c.FINNOTECH_ENV,unit:c.FINNOTECH_UNIT,version:c.version,
 hasSecret:!!c.FINNOTECH_CLIENT_SECRET,hasNid:!!c.FINNOTECH_NID};
}
export async function saveFin(raw:any){
 const old=await readFin();
 if(!raw||old.version!==raw.version)throw new AccessError('تنظیمات تغییر کرده است. صفحه را تازه کنید.',409);
 const {mode,clientId,unit}=raw;
 const same=old.FINNOTECH_ENV===mode&&old.FINNOTECH_CLIENT_ID===clientId;
 const secret=String(raw.secret||'').trim()||(same?old.FINNOTECH_CLIENT_SECRET:'');
 const nid=String(raw.nid||'').trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632))||(same?old.FINNOTECH_NID:'');
 if(typeof clientId!=='string'||!/^[\w.-]{1,160}$/.test(clientId)||!['sandbox','production'].includes(mode)||!['IRR','TOMAN'].includes(unit))
  throw new AccessError('شناسه برنامه، محیط و واحد مبلغ را بررسی کنید.',400);
 if(!/^[!-~]{1,2048}$/.test(secret)||!/^\d{10,11}$/.test(nid))throw new AccessError('رمز برنامه و شناسه هویتی معتبر لازم است.',400);
 if(!env.BUCKET)throw new AccessError('فضای خصوصی تنظیمات در دسترس نیست.',503);
 const config={FINNOTECH_CLIENT_ID:clientId,FINNOTECH_CLIENT_SECRET:secret,FINNOTECH_ENV:mode,FINNOTECH_UNIT:unit,FINNOTECH_NID:nid,version:crypto.randomUUID()};
 await env.BUCKET.put(key,new TextEncoder().encode(await encryptToken(JSON.stringify(config),key)));
 return fields(config);
}