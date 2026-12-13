import {requireAdmin,AccessError} from '@/lib/authorization';
import {localPrincipal} from '@/lib/password-auth';
import {storage} from '@/lib/storage';
import {tokenHash} from '@/lib/mcp/auth';
import {boundedBody} from '@/lib/firmware-storage';

export const issuer='https://newcrm.nafasyar.com';
export const resource=issuer+'/dot/mcp';
const client='hamnafas-dot-chatgpt';
const redirect='https://chatgpt.com/connector_platform_oauth_redirect';
export const scope='hamnafas.reports.read';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const error=(error='invalid_request',status=400)=>json({error},status);
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const expiry=(seconds:number)=>new Date(Date.now()+seconds*1000).toISOString();
const validScope=(s:string)=>s.split(' ').includes(scope)&&s.split(' ').every(v=>[scope,'offline_access'].includes(v));
export const metadata=()=>json({resource,authorization_servers:[issuer],scopes_supported:[scope],bearer_methods_supported:['header']});
export const discovery=()=>json({issuer,authorization_endpoint:issuer+'/dot/authorize',token_endpoint:issuer+'/dot/token',
 registration_endpoint:issuer+'/dot/register',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
 token_endpoint_auth_methods_supported:['none'],authorization_response_iss_parameter_supported:true,
 code_challenge_methods_supported:['S256'],scopes_supported:[scope,'offline_access']});

// All registrations map to the same fixed public ChatGPT client. No caller-defined redirect or secret.
export async function register(r:Request){
 try{
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(r,16384)));
  if(!Array.isArray(b.redirect_uris)||b.redirect_uris.length!==1||b.redirect_uris[0]!==redirect)return error('invalid_redirect_uri');
  return json({client_id:client,redirect_uris:[redirect],token_endpoint_auth_method:'none',
   response_types:['code'],grant_types:['authorization_code','refresh_token'],scope:scope+' offline_access'},201);
 }catch{return error();}
}
async function form(r:Request){
 if(r.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw new Error();
 return new URLSearchParams(new TextDecoder().decode(await boundedBody(r,16384)));
}
function unique(q:URLSearchParams){
 return [...q.keys()].every(k=>q.getAll(k).length===1)&&(!q.has('resource')||q.get('resource')===resource);
}
function consentHeaders(cookie:string){
 return {...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://chatgpt.com",
 'X-Frame-Options':'DENY','Set-Cookie':'__Host-dot-consent='+cookie+'; Max-Age=300; Path=/; Secure; HttpOnly; SameSite=Lax'};
}
export async function authorize(r:Request){
 try{
  const url=new URL(r.url),q=url.searchParams;
  const challenge=q.get('code_challenge')||'',state=q.get('state')||'',requested=q.get('scope')??scope;
  if(!unique(q)||q.get('client_id')!==client||q.get('redirect_uri')!==redirect||q.get('response_type')!=='code'||
   q.get('code_challenge_method')!=='S256'||!/^[A-Za-z0-9_-]{43}$/.test(challenge)||!state||state.length>4096||!validScope(requested))return error();
  const u=await requireAdmin();
  if(!u.userId.startsWith('local:')||u.rolePreview)return error('access_denied',403);
  const binding=await tokenHash(scope+'|'+u.userId+'|'+url.search);
  if(r.method==='GET'){
   // no-referrer makes a browser form POST send Origin: null. Send only the origin, never the OAuth query.
   const nonce=random();
   return new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>هم‌نفس | اتصال دات</title>
   <h1>اجازهٔ مشاهده برای ChatGPT</h1><p>این اتصال به مدت حداکثر ۳۰ روز گزارش‌ها و جزئیات قابل خواندن حساب مدیر از جمله اطلاعات حقوق، بانکی، پرونده‌های پرسنلی، اسناد و پیوست‌ها را در اختیار ChatGPT قرار می‌دهد. امکان تغییر داده ندارد.</p>
   <p>اگر خودتان اتصال دات را شروع نکرده‌اید، رد کنید. برای لغو مجوز از فهرست توکن‌های MCP استفاده کنید.</p>
   <form method="post"><input type="hidden" name="nonce" value="${nonce}"><button name="choice" value="deny">رد می‌کنم</button>
   <button name="choice" value="allow">اجازهٔ فقط خواندن</button></form></html>`,{headers:{...consentHeaders(await tokenHash(binding+nonce)),'Referrer-Policy':'strict-origin'}});
  }
  if(r.headers.get('origin')!==issuer)return error('access_denied',403);
  const body=await form(r),nonce=body.get('nonce')||'';
  if(!/^[a-f0-9]{64}$/.test(nonce)||!r.headers.get('cookie')?.split(/;\s*/).includes('__Host-dot-consent='+await tokenHash(binding+nonce)))return error('access_denied',403);
  const target=new URL(redirect);
  target.searchParams.set('iss',issuer);target.searchParams.set('state',state);
  if(body.get('choice')==='allow'){
   const id='dot:reports:'+await tokenHash(binding+nonce+':grant'),code=random(),db=storage(),now=expiry(0);
   const hash='code:'+await tokenHash(code+':'+challenge);
   await db.batch([db.prepare("INSERT INTO mcp_tokens(id,token_hash,subject,email,name,scope,expires,revoked,created) VALUES(?,?,?,?,?,'read',?,0,?)")
    .bind(id,hash,u.userId,u.email||'','Dot · گزارش‌های مدیریتی · فقط خواندن',expiry(180),now),
    db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,'dot_consent',?,?)").bind(crypto.randomUUID(),u.userId,id,JSON.stringify({scope:requested}),now)]);
   target.searchParams.set('code',code);
  }else target.searchParams.set('error','access_denied');
  // A reverse proxy can rewrite a cross-origin Location to the CRM host.
  // Navigate from the browser using only the pinned callback and encoded parameters.
  const href=target.href.replaceAll('&','&amp;');
  return new Response(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
  <meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=${href}">
  <title>بازگشت به ChatGPT</title></head><body>
  <p>در حال بازگشت به ChatGPT…</p><a rel="noreferrer" href="${href}">ادامه در ChatGPT</a></body></html>`,
  {headers:{...consentHeaders(''),'Set-Cookie':'__Host-dot-consent=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax'}});

 }catch(e){
  if(!(e instanceof AccessError))return error();
  // Strict session cookies are absent on the first navigation from ChatGPT.
  // A user-initiated same-origin GET can only reach the consent screen.
  if(e.status===401&&r.method==='GET'){
   const query=new URL(r.url).searchParams.toString().replaceAll('&','&amp;');
   return new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>هم‌نفس | بررسی ورود</title>
   <h1>بررسی ورود مدیر اصلی</h1><p>اگر در همین مرورگر وارد هم‌نفس شده‌اید، ادامه دهید. در غیر این صورت ابتدا در تب دیگری وارد حساب مدیر اصلی شوید و به این صفحه برگردید.</p>
   <p><a href="/dot/authorize?${query}">ادامه و بررسی ورود</a></p><p>در این مرحله هیچ مجوزی صادر نمی‌شود.</p></html>`,
   {headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Frame-Options':'DENY'}});
  }
  return new Response(e.status===403?'دسترسی مدیر اصلی تأیید نشد. حساب فعال و وضعیت پیش‌نمایش نقش را بررسی کنید.':'بررسی ورود انجام نشد. اتصال را دوباره آغاز کنید.',{status:e.status,headers});
 }
}
type Grant={id:string;subject:string;token_hash:string;created:string;expires:string};
async function lookup(pattern:string){
 const row=await storage().prepare("SELECT id,subject,token_hash,created,expires FROM mcp_tokens WHERE id LIKE 'dot:%' AND token_hash GLOB ? AND scope='read' AND revoked=0 AND expires>?").bind(pattern,expiry(0)).first<Grant>();
 if(!row?.subject.startsWith('local:'))return null;
 const user=await localPrincipal(row.subject.slice(6));
 return user?.isAdmin&&!user.mustChangePassword?{...row,user}:null;
}
export async function access(r:Request){
 const token=r.headers.get('authorization')?.match(/^Bearer (dot_[a-f0-9]{64})$/i)?.[1];
 if(!token)return null;
 const grant=await lookup('access:'+await tokenHash(token)+':*');
 return grant&&Number(grant.token_hash.split(':')[2])>Date.now()?grant:null;
}
export async function exchange(r:Request){
 try{
  const q=await form(r);
  if(!unique(q)||q.get('client_id')!==client)return error('invalid_client');
  if(q.has('scope')&&!validScope(q.get('scope')!))return error('invalid_scope');
  const kind=q.get('grant_type');
  let pattern:string;
  if(kind==='authorization_code'){
   const verifier=q.get('code_verifier')||'',code=q.get('code')||'';
   if(q.get('redirect_uri')!==redirect||!/^[a-f0-9]{64}$/.test(code)||!/^[-a-zA-Z0-9._~]{43,128}$/.test(verifier))return error('invalid_grant');
   const challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
   pattern='code:'+await tokenHash(code+':'+challenge);
  }else if(kind==='refresh_token'){
   const refresh=q.get('refresh_token')||'';
   if(!/^dtr_[a-f0-9]{64}$/.test(refresh))return error('invalid_grant');
   pattern='access:*:'+await tokenHash(refresh);
  }else return error('unsupported_grant_type');
  const row=await lookup(pattern);
  if(!row)return error('invalid_grant');
  const end=Date.parse(row.created)+30*86400000;
  const seconds=Math.min(3600,Math.floor((end-Date.now())/1000));
  if(seconds<=0)return error('invalid_grant');
  const token='dot_'+random(),refresh='dtr_'+random();
  // Compare-and-swap consumes the code or refresh token once, preserving the admin revocation ID.
  const hash=['access',await tokenHash(token),Date.now()+seconds*1000,await tokenHash(refresh)].join(':');
  const result=await storage().prepare("UPDATE mcp_tokens SET token_hash=?,expires=? WHERE id=? AND token_hash=? AND revoked=0 AND expires>?")
   .bind(hash,new Date(end).toISOString(),row.id,row.token_hash,expiry(0)).run();
  if(result.meta.changes!==1)return error('invalid_grant');
  return json({token_type:'Bearer',scope:row.id.startsWith('dot:reports:')?scope:'hamnafas.read',access_token:token,refresh_token:refresh,expires_in:seconds});
 }catch{return error();}
}
