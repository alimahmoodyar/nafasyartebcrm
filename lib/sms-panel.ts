import {env} from 'cloudflare:workers';
import {AccessError} from './authorization';
import {encryptToken,decryptToken} from './llm-secrets';

const objectKey='private-settings/sms-panel.v1';
export type WarrantyMode='public'|'pilot'|'off';
export type PanelConfig={apiKey:string;line:string;mobile:string;warrantyMode?:WarrantyMode};
export const validLine=(line:string)=>/^[1-9]\d{3,19}$/.test(line)&&Number.isSafeInteger(Number(line));
export async function panelConfig():Promise<PanelConfig>{
 const saved=await env.BUCKET?.get(objectKey);
 if(saved){
  const ciphertext=new TextDecoder().decode(await saved.arrayBuffer());
  return JSON.parse(await decryptToken(ciphertext,objectKey));
 }
 const host=env as typeof env & {SMSIR_API_KEY?:string;SMSIR_LINE_NUMBER?:string;PUBLIC_WARRANTY_TEST_MOBILE?:string};
 return {apiKey:host.SMSIR_API_KEY||'',line:String(host.SMSIR_LINE_NUMBER||''),mobile:host.PUBLIC_WARRANTY_TEST_MOBILE||''};
}
export function warrantyAccess(config:PanelConfig):{mode:WarrantyMode;pilotMobile:string}{
 const host=env as typeof env & {PUBLIC_WARRANTY_ACTIVATION?:string;PUBLIC_WARRANTY_TEST_MOBILE?:string};
 const pilotMobile=config.warrantyMode?config.mobile:host.PUBLIC_WARRANTY_TEST_MOBILE||'';
 const legacyGate=host.PUBLIC_WARRANTY_ACTIVATION;
 const enabled=legacyGate==='1'||(legacyGate===undefined&&!pilotMobile);
 const mode=config.warrantyMode??(enabled?(pilotMobile?'pilot':'public'):'off');
 return {mode,pilotMobile:mode==='pilot'?pilotMobile:''};
}
export const publicFields=(config:PanelConfig)=>({hasKey:!!config.apiKey,line:config.line,mobile:config.mobile,warrantyMode:warrantyAccess(config).mode});
function digits(value:unknown){
 return String(value??'').trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));
}
export async function savePanel(raw:{apiKey?:unknown;line?:unknown;mobile?:unknown;warrantyMode?:unknown}){
 const line=digits(raw.line),mobile=digits(raw.mobile);
 if(!validLine(line))throw new AccessError('شمارهٔ خط فرستنده معتبر نیست.',400);
 if(!/^09\d{9}$/.test(mobile))throw new AccessError('شمارهٔ تست باید ۱۱ رقم باشد و با ۰۹ شروع شود.',400);
 const previous=await panelConfig();
 const apiKey=String(raw.apiKey??'').trim()||previous.apiKey;
 if(!apiKey||!/^[!-~]{1,2048}$/.test(apiKey))throw new AccessError('کلید پنل معتبر را وارد کنید.',400);
 const warrantyMode=raw.warrantyMode===undefined?previous.warrantyMode:raw.warrantyMode;
 if(warrantyMode!==undefined&&warrantyMode!=='off'&&warrantyMode!=='pilot'&&warrantyMode!=='public')throw new AccessError('وضعیت ارسال کد گارانتی معتبر نیست.',400);
 const config:PanelConfig={apiKey,line,mobile,warrantyMode};
 const cipher=await encryptToken(JSON.stringify(config),objectKey);
 if(!env.BUCKET)throw new AccessError('فضای ذخیرهٔ تنظیمات در دسترس نیست.',503);
 await env.BUCKET.put(objectKey,new TextEncoder().encode(cipher));
 return publicFields(config);
}
