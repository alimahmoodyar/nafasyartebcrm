import {AccessError} from "./authorization";
import {storage} from "./storage";
import {receiptDay} from "./batch-number";
import {tehranDay,planSerials,parseRun} from "./serials";
import {productSerialIssue} from "./model";

// Callers enforce the permissions and permitted batch size for their own workflow.
export async function reserveSerials(actor:{userId:string;name:string},requestId:string,productId:string,count:number,station=false,stationKey=''){
 if(typeof requestId!=="string"||!/^[a-f0-9-]{36}$/.test(requestId)||typeof productId!=="string"||!Number.isInteger(count)||count<1||count>100)throw new AccessError("محصول و تعداد صحیح بین ۱ تا ۱۰۰ را وارد کنید.",400);
 const db=storage();
 for(let attempt=0;attempt<4;attempt++){
 const prior:any=await db.prepare("SELECT * FROM serial_runs WHERE id=?").bind(requestId).first();if(prior){if(prior.actor!==actor.userId||prior.product_id!==productId||JSON.parse(prior.payload).count!==count)throw new AccessError("شناسه درخواست قبلاً برای اطلاعات دیگری استفاده شده است.",409);return {run:parseRun(prior),replayed:true};}
 const product:any=await db.prepare("SELECT payload FROM records WHERE id=? AND kind='product'").bind(productId).first();if(!product)throw new AccessError("محصول پیدا نشد.",400);const p=JSON.parse(product.payload);const issue=productSerialIssue(p,'routine');if(issue)throw new AccessError(issue,400);if(p.status!=="فعال")throw new AccessError("محصول متوقف شده است؛ محصول فعال انتخاب کنید.",400);
 const day=tehranDay(),{serials,serialGeneration}=await planSerials(db,productId,p.code,day,count,station),created=new Date().toISOString();
 const source=serialGeneration?(station?{source:'board-station',stationKey}:{source:'serials'}):{};
 const data={serialGeneration,...source,name:p.name,model:p.model,code:p.code,count,operator:actor.name,jalaliDate:receiptDay(day).display};
 try{await db.batch([
 db.prepare("INSERT INTO serial_runs(id,product_id,actor,day,payload,created) SELECT ?,?,?,?,?,? FROM records WHERE id=? AND kind='product' AND payload=?").bind(requestId,productId,actor.userId,day,JSON.stringify(data),created,productId,product.payload),
 ...serials.map(serial=>db.prepare("INSERT INTO serial_reservations(serial,run_id,product_id) VALUES(CASE WHEN EXISTS(SELECT 1 FROM records WHERE id=? AND kind='device') THEN NULL ELSE ? END,?,?)").bind('device:'+serial,serial,requestId,productId)),
 db.prepare("INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),actor.userId,requestId,"reserve_device_serials",JSON.stringify({productId,...data,first:serials[0],last:serials.at(-1)}),created)
 ]);return {run:{id:requestId,productId,day,created,data}};
 }catch(e){if(attempt<3&&/constraint|SQLITE_BUSY/i.test(String(e)))continue;throw e;}
 }
 throw new AccessError("ثبت هم‌زمان انجام شد؛ دوباره تلاش کنید.",409);
}
