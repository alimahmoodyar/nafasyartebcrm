import type {Session} from './permissions';

export class SessionResponseError extends Error {}

export async function readSession(signal?:AbortSignal):Promise<Session>{
 const response=await fetch('/api/session',{cache:'no-store',signal});
 if(response.status===401||response.status===403){
  const body=await response.json().catch(()=>null) as {error?:string}|null;
  throw new SessionResponseError(body?.error||'دسترسی مجاز نیست.');
 }
 if(!response.ok)throw new Error('بررسی دسترسی موقتاً انجام نشد. دوباره تلاش کنید.');
 const account=await response.json() as Session;
 if(!account?.userId||!account.permissions)throw new Error('پاسخ بررسی دسترسی کامل نیست. دوباره تلاش کنید.');
 return account;
}
