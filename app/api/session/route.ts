import {cookies} from 'next/headers';
import {checkOrigin,AccessError} from '@/lib/authorization';
import {cookieName,digest} from '@/lib/password-auth';
import {storage} from '@/lib/storage';
import {releaseNumber} from '@/lib/release-number';
import {clock} from '@/lib/internet-clock';
import {recordFailure} from '@/lib/mcp/read-protection';
import {employeeWorkspaces} from '@/lib/employee-workspaces';
import {assignedInventoryWarehouses,memberBindings} from '@/lib/member-cartable';
import {runServiceRolePreview} from '@/lib/service-role-preview';
import {session, accessResponse} from "@/lib/authorization";
import {productionParticipant} from '@/lib/production-participant';
// GET (including background checks and MCP) never extends the browser login.
export async function GET(request?:Request){return readAccount(request,false)}
export async function POST(request:Request){return readAccount(request,true)}

async function readAccount(request:Request|undefined,activity:boolean) {
  const started=Date.now();
  try {
    if(activity)checkOrigin(request!);
    const user=await session(true);
    const headers:Record<string,string>={'Cache-Control':'private, no-store','X-Hamnafas-Release':String(releaseNumber)};
    if(activity){
      const age=request!.headers.get('x-hamnafas-activity-ms');
      const token=(await cookies()).get(cookieName)?.value;
      if(!token||user.authType!=='password'||user.rolePreview||user.profileReview||user.mustChangePassword||
         request!.headers.get('x-hamnafas-account')!==user.userId||!user.userId.startsWith('local:'))
        throw new AccessError('حساب فعال تغییر کرده است.',409);
      if(!age||!/^\d{1,6}$/.test(age)||Number(age)>120000)throw new AccessError('زمان فعالیت معتبر نیست.',400);
      // The client can only shorten the interval. Never restore an expired or revoked login.
      const hash=await digest(token),now=Date.now(),seconds=28800-Math.ceil(Number(age)/1000);
      const expires=new Date(now+seconds*1000).toISOString();
      const saved=await storage().prepare(`UPDATE password_sessions SET expires=?
        WHERE hash=? AND member_id=? AND expires>? AND expires<?
          AND EXISTS(SELECT 1 FROM password_accounts a JOIN app_members m ON a.member_id=m.id
            WHERE a.member_id=password_sessions.member_id AND a.version=password_sessions.version AND m.status='active')`)
        .bind(expires,hash,user.userId.slice(6),new Date(now).toISOString(),expires).run();
      if(saved.meta.changes)headers['Set-Cookie']=cookieName+'='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+seconds;
      if(request!.headers.get('x-hamnafas-leaving')==='1')return new Response(null,{status:204,headers});
    }
    if(request?.url&&new URL(request.url).searchParams.get('clock')==='1'){
      const allowed=user.isAdmin&&!user.profileReview&&!user.rolePreview&&!user.mustChangePassword;
      return Response.json(allowed?clock.status():{},{status:allowed?200:403,headers:{'Cache-Control':'private, no-store'}});
    }
    const bindings=await memberBindings(user);
    const assignedProfileIds=bindings.map(b=>b.profileId);
    const inventory=await assignedInventoryWarehouses(user,bindings);
    return runServiceRolePreview(user,async position=>Response.json({
      ...position,
      assignedProfileIds,
      assignedWorkspaces:employeeWorkspaces(position,assignedProfileIds,inventory.warehouses),
      productionParticipant:position.mustChangePassword?false:await productionParticipant(position),
    },{headers}));
  }
  catch (error) {recordFailure('session',error,started); return accessResponse(error) || Response.json({error: "بررسی دسترسی ممکن نشد؛ دوباره تلاش کنید."}, {status: 503});}
}
