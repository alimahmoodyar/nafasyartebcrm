import {assignmentActive} from '@/lib/warehouse-assistance';
import {internalWarehouseUser} from '@/lib/permissions';
import {labelTemplateManager} from '@/lib/label-roll';
import {trainingContext} from '@/lib/training-context';
import {listLabelTemplates} from '@/lib/label-templates';
import {batchLabelContext} from '@/lib/batch-label-context';
import {batchQrText} from '@/lib/batch-qr';
import {requireAccess,can,AccessError,accessResponse} from '@/lib/authorization';
import {slotWarehouse} from '@/lib/warehouse-custody';
import {storage} from '@/lib/storage';
import {warehouseDirectory,warehouseMember} from '@/lib/material-warehouses';
import {batchLabelHtml,batchLabelOptions} from '@/lib/batch-labels';
export async function GET(request:Request){try{
 const u=await requireAccess(),p=u.permissions;
 if(!u.isAdmin&&(p.salesAgentId||p.serviceAgentId||p.salesRoles?.includes('agent')||p.serviceRoles?.includes('agent')||p.qmsRoles?.includes('observer')))throw new AccessError('چاپ لیبل انبار برای این حساب مجاز نیست.',403);
 const general=u.isAdmin||can(u,'batch','read')||p.flowRoles?.some(r=>['inventory','qc'].includes(r));
 const ordinary=general||!!p.warehouseResponsibilities?.length;
 const checkHelper=!u.isAdmin&&!u.profileReview&&!u.rolePreview&&internalWarehouseUser(u);
 if(!ordinary&&!checkHelper)throw new AccessError('دسترسی چاپ لیبل بچ ندارید.',403);
 const url=new URL(request.url),id=url.searchParams.get('id')||'';if(!id||id.length>200)throw new AccessError('بچ ثبت‌شده را انتخاب کنید.',400);
 const db=storage(),r:any=await db.prepare("SELECT id,payload FROM records WHERE id=? AND kind='batch'").bind(id).first();if(!r&&!ordinary)throw new AccessError('دسترسی چاپ لیبل بچ ندارید.',403);if(!r)throw new AccessError('بچ ثبت‌شده پیدا نشد.',404);
 const data=JSON.parse(r.payload);
 let helper=false;
 if(checkHelper&&data.openingLabel){
  const grant=await db.prepare(`SELECT g.data FROM flow_entities g
    JOIN app_members m ON m.id=json_extract(g.data,'$.memberId') AND m.status='active'
    JOIN flow_entities w ON w.id=json_extract(g.data,'$.warehouseId') AND w.type='material_warehouse'
    WHERE g.type='warehouse_helper' AND w.id=? AND json_extract(w.data,'$.active')=1
    AND coalesce(json_extract(w.data,'$.deletedAt'),'')='' AND ('local:'||m.id=? OR m.subject=? OR m.id=?)`)
    .bind(data.warehouseId,u.userId,u.userId,u.userId).first<{data:string}>();
  helper=!!grant&&assignmentActive(JSON.parse(grant.data),Date.now());
 }
 if(!ordinary&&!helper)throw new AccessError('دسترسی چاپ لیبل بچ ندارید.',403);
 if(!helper&&(!general||data.openingLabel&&!u.isAdmin)){const receipt:any=await db.prepare("SELECT data FROM flow_entities WHERE id=? AND type='receipt'").bind(id).first(),wid=receipt?JSON.parse(receipt.data).warehouseId:data.openingLabel?data.warehouseId:'',slots=(await db.prepare('SELECT location FROM flow_slots WHERE batch_id=? AND quantity>0').bind(id).all()).results as any[],ws=await warehouseDirectory();if(!ws.some(w=>w.data.active&&(warehouseMember(u,w,'inventory')||warehouseMember(u,w,'qc'))&&(w.id===wid||slots.some(s=>slotWarehouse(s.location,wid)===w.id))))throw new AccessError('این بچ در انبار تحت مسئولیت شما نیست.',403);}
 if(data.openingLabel&&data.openingLocation&&!url.searchParams.has('location'))url.searchParams.set('location','show');
 const qrContent=url.searchParams.get('qrContent')??'scan';
 if(qrContent!=='scan'&&qrContent!=='details')throw new AccessError('محتوای QR معتبر نیست.',400);
 const context=await batchLabelContext(r.id,data.partCode||''),location=url.searchParams.get('location')==='hide'?'':context.printDefaultLocation,html=await batchLabelHtml({id:r.id,data},batchLabelOptions(url.searchParams,String(data.code||''),location),['1','test'].includes(url.searchParams.get('print')||''),qrContent==='details'?batchQrText({id:r.id,data},url.origin):String(data.code||''),location,qrContent,{templates:await listLabelTemplates(),admin:u.isAdmin&&!trainingContext.getStore(),canSave:!helper&&!trainingContext.getStore(),manageUrl:labelTemplateManager,selected:url.searchParams.get('template')??''});
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie, Authorization','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; img-src blob: 'self' data:; font-src 'self'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; worker-src 'self'; connect-src 'self' blob: http://127.0.0.1:18742 http://127.0.0.1:18743; form-action 'self'; base-uri 'none'; frame-ancestors 'self'; frame-src 'self'"}});
 }catch(e){return accessResponse(e)||Response.json({error:'آماده‌سازی لیبل انجام نشد؛ شماره بچ را بررسی کنید.'},{status:503,headers:{'Cache-Control':'no-store'}});}}
