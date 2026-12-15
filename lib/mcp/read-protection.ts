import {AccessError} from '@/lib/authorization';

// One worker/process only. Never hold a pending queue, a principal or a result.
// The web application and business writes do not wait behind report reads.
const heavy=new Set([
 'get_material_report','get_suppliers','get_material_flow','get_material_visual_candidates','get_material_photo',
 'get_daily_system_work_report','get_inventory_activity_counts','get_staff_activity','get_supplier_link_counts',
 'get_production','get_warehouse_settings','dot_purchase_decisions',
]);
type Stage='login'|'session'|'mcp_auth'|'mcp_request'|'dot_auth'|'dot_report'|'report'|'audit'|'supplier_query'|'activity_query';
export function failureKind(error:unknown){
 let detail='';
 for(let i=0,e:any=error;e&&i<4;i++,e=e.cause)detail+=' '+String(e.code||'')+' '+String(e.message||'');
 if(/SQLITE_FULL|ENOSPC|disk (?:is )?full|no space left/i.test(detail))return 'disk_full';
 if(/SQLITE_BUSY|SQLITE_LOCKED|database (?:table )?is locked|deadlock/i.test(detail))return 'db_busy';
 if(/SQLITE_READONLY|read.only database/i.test(detail))return 'db_readonly';
 if(/SQLITE_IOERR|disk I\/O/i.test(detail))return 'disk_io';
 if(/too many connections|connection pool|pool is full/i.test(detail))return 'db_connections';
 if(/database unavailable|ECONNREFUSED|ECONNRESET|database is not open/i.test(detail))return 'db_unavailable';
 if(/timeout|timed out|ETIMEDOUT/i.test(detail))return 'timeout';
 if(/no such (table|column)|invalid object name|invalid column name/i.test(detail))return 'schema';
 if(/D1_ERROR|SQLITE_/i.test(detail))return 'storage';
 return 'unexpected';
}

// No raw exception, request, identity, token, SQL or argument in operational logs.
// Use the runtime log sink so diagnostics still work when the database cannot write.
export function recordFailure(stage:Stage,error:unknown,start:number){
 if(error instanceof AccessError&&error.status<500)return;
 console.error(JSON.stringify({event:'hamnafas_failure',stage,kind:failureKind(error),
  at:new Date().toISOString(),elapsedMs:Date.now()-start}));
}

export class ReadProtection{
 private authorizing=0;
 private costlyAuth=0;
 private active=0;
 private costly=0;
 private lastFailure:number|null=null;
 private pausedUntil=0;
 // Wall-clock corrections must not extend a 60-second pause by hours.
 constructor(private now:()=>number=()=>typeof performance==='undefined'?Date.now():performance.now()){}
 failure(){
  const now=this.now();
  if(now<this.pausedUntil)return;
  if(this.lastFailure!==null&&now>=this.lastFailure&&now-this.lastFailure<=30000){
   this.pausedUntil=now+60000;
   this.lastFailure=null;
   console.error(JSON.stringify({event:'mcp_reads_paused',at:new Date().toISOString(),seconds:60}));
  }else this.lastFailure=now;
 }
 check(){
  const now=this.now();
  if(this.pausedUntil>now+60000)this.pausedUntil=0;
  if(now<this.pausedUntil)
   throw new AccessError('Reports paused after service errors. Stop this scan and wait 60 seconds.',429);
 }
 // Bound the credential lookups as well. A burst must not turn into a burst of DB reads.
 async authorize<T>(name:string,work:()=>Promise<T>):Promise<T>{
  this.check();
  const expensive=heavy.has(name);
  if(this.authorizing+this.active>=2||(expensive&&(this.costly||this.costlyAuth)))
   throw new AccessError('Report capacity reached. Stop parallel requests and retry later.',429);
  this.authorizing++;
  if(expensive)this.costlyAuth++;
  const start=this.now();
  try{return await work();}
  finally{
   this.authorizing--;
   if(expensive)this.costlyAuth--;
   const elapsedMs=this.now()-start;
   if(elapsedMs>=2000)console.error(JSON.stringify({event:'mcp_slow_auth',at:new Date().toISOString(),elapsedMs}));
  }
 }
 async run<T>(name:string,work:()=>Promise<T>):Promise<T>{
  this.check();
  const expensive=heavy.has(name);
  if(this.active+this.authorizing>=2||(expensive&&(this.costly||this.costlyAuth)))
   throw new AccessError('Report capacity reached. Stop parallel requests and retry later.',429);
  this.active++;
  if(expensive)this.costly++;
  const start=this.now();
  try{return await work();}
  catch(error){
   if(!(error instanceof AccessError)||error.status>=500){
    recordFailure('report',error,Date.now()-(this.now()-start));
    this.failure();
   }
   throw error;
  }finally{
   this.active--;
   if(expensive)this.costly--;
   const elapsedMs=this.now()-start;
   if(elapsedMs>=5000)console.error(JSON.stringify({event:'mcp_slow_read',at:new Date().toISOString(),elapsedMs,expensive}));
  }
 }
}
export const reads=new ReadProtection();
