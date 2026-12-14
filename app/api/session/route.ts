import {clock} from '@/lib/internet-clock';
import {recordFailure} from '@/lib/mcp/read-protection';
import {employeeWorkspaces} from '@/lib/employee-workspaces';
import {assignedInventoryWarehouses,memberBindings} from '@/lib/member-cartable';
import {runServiceRolePreview} from '@/lib/service-role-preview';
import {session, accessResponse} from "@/lib/authorization";
import {productionParticipant} from '@/lib/production-participant';
export async function GET(request?:Request) {
  const started=Date.now();
  try {
    const user=await session(true);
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
    },{headers:{"Cache-Control":"no-store"}}));
  }
  catch (error) {recordFailure('session',error,started); return accessResponse(error) || Response.json({error: "بررسی دسترسی ممکن نشد؛ دوباره تلاش کنید."}, {status: 503});}
}
