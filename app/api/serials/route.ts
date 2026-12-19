import {requireAccess,can,checkOrigin,accessResponse,AccessError} from "@/lib/authorization";
import {storage} from "@/lib/storage";
import {receiptDay} from "@/lib/batch-number";
import {deviceReadiness} from "@/lib/registered-board";
import {tehranDay,serialGeneration,parseRun} from "@/lib/serials";
import {reserveSerials} from "@/lib/reserve-serials";
const headers={"Cache-Control":"no-store"};
export async function GET(request:Request){try{
 await requireAccess("device");const db=storage(),url=new URL(request.url),id=url.searchParams.get("id");
 if(id){const run:any=await db.prepare("SELECT * FROM serial_runs WHERE id=?").bind(id).first();if(!run)throw new AccessError("نوبت تولید سریال پیدا نشد.",404);
 const rows=await db.prepare("SELECT s.serial,r.id AS deviceId FROM serial_reservations s LEFT JOIN records r ON r.id='device:'||s.serial AND r.kind='device' WHERE s.run_id=? ORDER BY s.serial").bind(id).all();const serials=rows.results as {serial:string;deviceId:string|null}[];
 const waiting=JSON.parse(run.payload).serialGeneration===serialGeneration?await deviceReadiness(db,serials.map(s=>s.serial)):null;
 return Response.json({run:parseRun(run),serials:serials.map(s=>waiting?.has(s.serial)?{...s,waitingForBoard:true}:s)},{headers});}
 const day=url.searchParams.get("day")||tehranDay();receiptDay(day);
 const rows=await db.prepare("SELECT * FROM serial_runs WHERE day=? ORDER BY created DESC,id LIMIT 200").bind(day).all();return Response.json({runs:rows.results.map(parseRun),day},{headers});
 }catch(e){console.error(e);return accessResponse(e)||Response.json({error:"دریافت سوابق سریال انجام نشد؛ دوباره تلاش کنید."},{status:503,headers});}}
export async function POST(request:Request){try{
 checkOrigin(request);const actor=await requireAccess("device","write");if(!can(actor,"product","read"))throw new AccessError("دسترسی مشاهده محصولات برای تولید سریال لازم است.",403);
 const body=await request.json() as {requestId:string;productId:string;count:number}|null;if(!body)throw new AccessError("اطلاعات درخواست معتبر نیست.",400);const {requestId,productId,count}=body;
 const result=await reserveSerials(actor,requestId,productId,count);
 return Response.json(result,{status:result.replayed?200:201,headers});
 }catch(e){console.error(e);return accessResponse(e)||Response.json({error:"تولید سریال انجام نشد یا پاسخ دریافت نشد؛ با همان اطلاعات دوباره تلاش کنید تا درخواست قبلی بررسی شود."},{status:503,headers});}}
