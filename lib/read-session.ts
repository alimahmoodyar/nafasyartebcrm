import type {Session} from './permissions';

export class SessionResponseError extends Error {}

export async function readSession(signal?:AbortSignal):Promise<Session>{
 const response=await fetch('/api/session',{cache:'no-store',signal});
 const account=await response.json() as Session & {error?:string};
 if(!response.ok)throw new SessionResponseError(account?.error||'دسترسی مجاز نیست.');
 return account;
}
