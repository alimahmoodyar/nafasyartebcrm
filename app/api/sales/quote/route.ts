import {isPartnerBuyer,publicTerms,buyerCredit,quotaFor} from '@/lib/partner-allocation';
import {salesRep,salesStaff} from '@/lib/sales';
import {withRepresentativeSample} from '@/lib/representative-sample';
import {requireAccess,checkOrigin,accessResponse} from '@/lib/authorization';
import {boundedBody} from '@/lib/firmware-storage';
import {salesRead,salesWarehouse,salesScope,salesQuote,salesRows,salesFail} from '@/lib/sales';
async function post(request:Request){try{checkOrigin(request);const u=await requireAccess();if(!salesRead(u))salesFail('دسترسی ندارید.',403);const b=JSON.parse(new TextDecoder().decode(await boundedBody(request,12000))),agent=await salesScope(u,b.agentId);if(b.referrerId)await salesScope(u,b.referrerId);const rows=await salesRows(),partner=isPartnerBuyer(agent),staff=partner&&salesStaff(u)&&!salesRep(u);
if(partner&&!staff&&(b.salesTerms||b.discountBps!=null))salesFail('فقط شرایط مصوب قابل انتخاب است.',403);
const quote=await salesQuote(agent,b.items,rows,b,staff);
return Response.json(partner?{...quote,salesTerms:staff?quote.salesTerms:publicTerms(quote.salesTerms),credit:buyerCredit(rows,agent,quote.day),quotas:quote.lines.map(l=>quotaFor(rows,agent,l.productId,new Date().toISOString()))}:quote,{headers:{'Cache-Control':'private, no-store'}});}catch(e){return accessResponse(e)||Response.json({error:'پیش‌فاکتور قابل محاسبه نیست.'},{status:400})}}

export const POST=withRepresentativeSample(post);
