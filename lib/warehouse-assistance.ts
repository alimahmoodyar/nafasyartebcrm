import type {Session} from './permissions';

// Capabilities belong to one in-process Request, never to its headers or the login session.
type Execution={actor:Session;warehouseId:string;commit:D1PreparedStatement[]};
const execution=new WeakMap<Request,Execution>();
const scope=new WeakMap<Session,string>();
export function assistantRequest(request:Request,user:Session,warehouseId:string,commit:D1PreparedStatement[]=[]){
 const actor:Session={...user,isAdmin:false,permissions:{...user.permissions,read:[],write:[],eventStages:[],flowRoles:[],warehouseResponsibilities:[{warehouseId,role:'inventory'}],warehouses:['raw','finished','quarantine']}};
 scope.set(actor,warehouseId);
 execution.set(request,{actor,warehouseId,commit});
 return request;
}
export const assistantExecution=(r?:Request)=>r?execution.get(r):undefined;
export const assistantWarehouse=(u:Session)=>scope.get(u);
export function assignmentActive(d:any,now:number,acting=false){
 const within=(a:string,b:string)=>!!a&&!!b&&Date.parse(a)<=now&&now<Date.parse(b);
 return d?.enabled===true&&(!d.start||Date.parse(d.start)<=now)&&(!d.end||now<Date.parse(d.end))&&(!acting||within(d.actingStart,d.actingEnd));
}
