import {ensurePasskeyStorage,PasskeyStorageError} from './passkey-storage';
import {cookies} from 'next/headers';
import {storage} from './storage';
import {realSession,checkOrigin,AccessError,accessResponse} from './authorization';
import {verifyPassword,digest,newToken,cookieName} from './password-auth';
function failure(error:unknown,stage:string,mode='unknown'){
 const known=accessResponse(error);if(known)return known;
 const reference=crypto.randomUUID(),storageFailure=error instanceof PasskeyStorageError,invalidResponse=stage==='register_verify'||stage==='login_verify';
 // Never log passwords, assertions, cookies, public keys or arbitrary exception strings.
 console.error(JSON.stringify({event:'passkey_failure',reference,stage,mode,category:storageFailure?error.reason:invalidResponse?'invalid_response':'unexpected'}));
 return json({error:storageFailure?error.message:invalidResponse?'تأیید کلید انجام نشد؛ دوباره تلاش کنید یا با رمز وارد شوید.':'آماده‌سازی یا تأیید Passkey انجام نشد؛ با رمز وارد شوید و کد پیگیری را به مسئول سامانه بدهید.',code:storageFailure?'PASSKEY_STORAGE_UNAVAILABLE':invalidResponse?'PASSKEY_VERIFICATION_FAILED':'PASSKEY_UNAVAILABLE',reference},invalidResponse?400:503);
}
const challengeLifetimeMs=5*60*1000;
const challengeCookie='__Host-nafasyar-passkey';
const encode=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=(v:string)=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const json=(data:unknown,status=200,cookie?:string|string[])=>{
 const headers=new Headers({'Cache-Control':'no-store'});
 for(const value of Array.isArray(cookie)?cookie:cookie?[cookie]:[])headers.append('Set-Cookie',value);
 return Response.json(data,{status,headers});
};
const challengeCookieOptions='; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=';
const attemptPattern=/^[a-f0-9]{32}$/;
async function throttle(request:Request){const db=storage(),now=new Date().toISOString(),reset=new Date(Date.now()+900000).toISOString(),key=await digest('passkey-ip:'+(request.headers.get('cf-connecting-ip')||'unknown'));const row:any=await db.prepare('INSERT INTO login_attempts(key,count,reset) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset<=? THEN 1 ELSE count+1 END,reset=CASE WHEN reset<=? THEN excluded.reset ELSE reset END RETURNING count').bind(key,reset,now,now).first();if(row.count>60)throw new AccessError('تعداد تلاش‌ها زیاد است؛ ۱۵ دقیقه دیگر امتحان کنید.',429);}
async function account(password?:unknown){const u=await realSession();if(!u.userId.startsWith('local:')||u.rolePreview||u.profileReview)throw new AccessError('برای تنظیم Passkey با حساب شخصی و رمز وارد شوید.',403);const row:any=await storage().prepare("SELECT a.*,m.name FROM password_accounts a JOIN app_members m ON m.id=a.member_id WHERE a.member_id=? AND m.status='active'").bind(u.userId.slice(6)).first();if(!row||u.mustChangePassword)throw new AccessError('ابتدا رمز اولیه را تغییر دهید.',403);if(password!==undefined&&(typeof password!=='string'||password.length>128||!await verifyPassword(password,row.password_hash)))throw new AccessError('رمز فعلی صحیح نیست.',401);return row;}
export async function passkeyGet(){try{const a=await account();await ensurePasskeyStorage(storage());const rows=await storage().prepare('SELECT id,name,rp_id,created,last_used FROM auth_passkeys WHERE member_id=? AND account_version=? ORDER BY created').bind(a.member_id,a.version).all();return json({keys:rows.results});}catch(e){return failure(e,'list');}}
export async function passkeyPost(request:Request){let stage='request',mode='unknown';try{
 checkOrigin(request);await throttle(request);const raw=await request.text();if(raw.length>64000)throw new AccessError('حجم درخواست بیش از حد است.',413);const b:any=JSON.parse(raw);mode=['remove','register_options','login_options','register_verify','login_verify'].includes(b?.mode)?b.mode:'unknown';
 const origin=request.headers.get('origin')!,url=new URL(origin);if(url.protocol!=='https:')throw new AccessError('Passkey فقط روی نشانی امن HTTPS فعال است.',400);const rpID=url.hostname,db=storage(),now=new Date().toISOString();if(mode==='unknown')throw new AccessError('عملیات معتبر نیست.',400);stage='storage';await ensurePasskeyStorage(db);stage='options';
 if(b.mode==='remove'){const a=await account(b.password??'');if(b.confirmed!==true||typeof b.credentialId!=='string')throw new AccessError('تأیید حذف لازم است.',400);await db.batch([db.prepare('DELETE FROM auth_passkeys WHERE id=? AND member_id=?').bind(b.credentialId,a.member_id),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'local:'+a.member_id,a.member_id,'passkey_remove',JSON.stringify({credentialId:b.credentialId}),now)]);return json({saved:true});}
 // Build output can evaluate the X.509 dependency before the library's side-effect import.
 stage='library';
 await import('reflect-metadata');
 const {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse}=await import('@simplewebauthn/server');
 stage='options';
 if(b.mode==='register_options'||b.mode==='login_options'){
  let options:any,a:any=null;
  if(b.mode==='register_options'){
   a=await account(b.password??'');const keys=await db.prepare('SELECT id,transports FROM auth_passkeys WHERE member_id=? AND rp_id=? AND account_version=?').bind(a.member_id,rpID,a.version).all<any>();if(keys.results.length>=10)throw new AccessError('حداکثر ۱۰ کلید؛ ابتدا کلید قدیمی را حذف کنید.',400);
   options=await generateRegistrationOptions({rpName:'نفس‌یار',rpID,timeout:120000,preferredAuthenticatorType:'localDevice',userID:new TextEncoder().encode(a.member_id),userName:a.username,userDisplayName:a.name,attestationType:'none',supportedAlgorithmIDs:[-7,-257],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},excludeCredentials:keys.results.map(k=>({id:k.id,transports:JSON.parse(k.transports)}))});
  }else options=await generateAuthenticationOptions({rpID,userVerification:'required'});
  stage='challenge';const token=newToken();await db.batch([db.prepare('DELETE FROM auth_passkey_challenges WHERE expires<=?').bind(now),db.prepare('INSERT INTO auth_passkey_challenges(hash,kind,challenge,origin,rp_id,member_id,account_version,expires) VALUES(?,?,?,?,?,?,?,?)').bind(await digest(token),b.mode,options.challenge,origin,rpID,a?.member_id||null,a?.version||null,new Date(Date.now()+challengeLifetimeMs).toISOString())]);
  const attemptId=b.mode==='login_options'&&b.isolated===true?crypto.randomUUID().replace(/-/g,''):'';
  const name=attemptId?challengeCookie+'-'+attemptId:challengeCookie;
  return json({options,validForMs:challengeLifetimeMs,...(attemptId?{attemptId}:{})},200,name+'='+token+challengeCookieOptions+'300');
 }
 if(!['register_verify','login_verify'].includes(b.mode))throw new AccessError('عملیات معتبر نیست.',400);
 stage='challenge_verify';
 if(b.attemptId!==undefined&&(b.mode!=='login_verify'||typeof b.attemptId!=='string'||!attemptPattern.test(b.attemptId)))throw new AccessError('درخواست منقضی یا نامعتبر است.',400);
 const name=b.attemptId?challengeCookie+'-'+b.attemptId:challengeCookie;
 const token=(await cookies()).get(name)?.value;if(!token||!/^[a-f0-9]{64}$/.test(token))throw new AccessError('درخواست منقضی شده؛ دوباره تلاش کنید.',400);
 const c:any=await db.prepare('DELETE FROM auth_passkey_challenges WHERE hash=? AND expires>? RETURNING *').bind(await digest(token),now).first();
 if(!c||c.origin!==origin||c.rp_id!==rpID||c.kind!==(b.mode==='register_verify'?'register_options':'login_options'))throw new AccessError('درخواست منقضی یا نامعتبر است.',400);
 if(b.mode==='register_verify'){
  const a=await account();if(a.member_id!==c.member_id||a.version!==c.account_version)throw new AccessError('حساب تغییر کرده؛ دوباره تلاش کنید.',401);
  stage='register_verify';const verified=await verifyRegistrationResponse({response:b.response,expectedChallenge:c.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});if(!verified.verified||!verified.registrationInfo)throw new AccessError('تأیید کلید انجام نشد.',400);
  stage='register_save';const k=verified.registrationInfo.credential,name=typeof b.name==='string'?b.name.trim().slice(0,80):'کلید ورود';
  await db.batch([db.prepare("INSERT INTO auth_passkeys(id,member_id,account_version,rp_id,public_key,counter,transports,name,created) SELECT ?,a.member_id,a.version,?,?,?,?,?,? FROM password_accounts a JOIN app_members m ON m.id=a.member_id WHERE a.member_id=? AND a.version=? AND m.status='active'").bind(k.id,rpID,encode(k.publicKey),k.counter,JSON.stringify(k.transports||[]),name||'کلید ورود',now,a.member_id,a.version),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'local:'+a.member_id,a.member_id,'passkey_register',JSON.stringify({credentialId:k.id,rpID}),now)]);return json({saved:true});
 }
 const k:any=await db.prepare("SELECT k.*,a.version FROM auth_passkeys k JOIN password_accounts a ON a.member_id=k.member_id AND a.version=k.account_version JOIN app_members m ON m.id=k.member_id WHERE k.id=? AND k.rp_id=? AND m.status='active'").bind(String(b.response?.id||''),rpID).first();if(!k)throw new AccessError('ورود تأیید نشد؛ از رمز عبور استفاده کنید.',401);
 if(b.response.response?.userHandle&&b.response.response.userHandle!==encode(new TextEncoder().encode(k.member_id)))throw new AccessError('هویت کلید تطابق ندارد.',401);
 stage='login_verify';const v=await verifyAuthenticationResponse({response:b.response,expectedChallenge:c.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,credential:{id:k.id,publicKey:decode(k.public_key),counter:k.counter,transports:JSON.parse(k.transports)}});if(!v.verified)throw new AccessError('ورود تأیید نشد.',401);
 stage='session';const sessionToken=newToken(),hash=await digest(sessionToken),expires=new Date(Date.now()+28800000).toISOString();
 const result=await db.batch([db.prepare('UPDATE auth_passkeys SET counter=?,last_used=? WHERE id=? AND counter=?').bind(v.authenticationInfo.newCounter,now,k.id,k.counter),db.prepare("INSERT INTO password_sessions(hash,member_id,version,expires,created) SELECT ?,a.member_id,a.version,?,? FROM password_accounts a JOIN app_members m ON m.id=a.member_id WHERE a.member_id=? AND a.version=? AND m.status='active' AND EXISTS(SELECT 1 FROM auth_passkeys k WHERE k.id=? AND k.account_version=a.version AND k.counter=?)").bind(hash,expires,now,k.member_id,k.account_version,k.id,v.authenticationInfo.newCounter),db.prepare('INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'local:'+k.member_id,k.member_id,'passkey_login',JSON.stringify({credentialId:k.id,rpID}),now)]);
 if(!result[1].meta.changes)throw new AccessError('حساب تغییر کرده؛ دوباره وارد شوید.',401);
 const sessionCookie=cookieName+'='+sessionToken+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800';
 return json({loggedIn:true},200,b.attemptId?[sessionCookie,name+'='+challengeCookieOptions+'0']:sessionCookie);
 }catch(e){return failure(e,stage,mode);}}
