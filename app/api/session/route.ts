import {employeeWorkspaces} from '@/lib/employee-workspaces';
import {assignedInventoryWarehouses,memberBindings} from '@/lib/member-cartable';
import {runServiceRolePreview} from '@/lib/service-role-preview';
import {session, accessResponse} from "@/lib/authorization";
import {productionParticipant} from '@/lib/production-participant';
export async function GET() {
  try {
    const user=await session(true),bindings=await memberBindings(user);
    const assignedProfileIds=bindings.map(b=>b.profileId);
    const inventory=await assignedInventoryWarehouses(user,bindings);
    return runServiceRolePreview(user,async position=>Response.json({
      ...position,
      assignedProfileIds,
      assignedWorkspaces:employeeWorkspaces(position,assignedProfileIds,inventory.warehouses),
      productionParticipant:position.mustChangePassword?false:await productionParticipant(position),
    },{headers:{"Cache-Control":"no-store"}}));
  }
  catch (error) {console.error(error); return accessResponse(error) || Response.json({error: "بررسی دسترسی ممکن نشد؛ دوباره تلاش کنید."}, {status: 503});}
}
