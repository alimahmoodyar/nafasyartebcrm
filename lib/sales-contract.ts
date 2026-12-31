export const usesAssignedSalesAccounts=(kind='representative')=>kind==='representative'||kind==='reseller';
// Shared UI / HTTP / MCP vocabulary. Money is integer IRR, never floating point.
export const salesRoles:Record<string,string>={manager:'مدیر فروش',staff:'کارشناس فروش',finance:'مالی فروش',viewer:'گزارش خریداران تخصیص‌یافته',report_viewer:'مشاهده گزارش مدیریتی فروش',agent:'نماینده فروش'};
export const salesStates:Record<string,string>={office_reserved:'رزرو دفتر',office_transit:'ارسال از دفتر',credit_review:'در انتظار بررسی بدهی معوق توسط مالی',submitted:'منتظر بررسی فروش',sales_approved:'منتظر تأیید مالی',approved:'تأیید و آماده ارسال',rejected:'رد شده',cancelled:'لغو شده',pending:'منتظر بررسی مالی',check_returned:'چک مسترد شد',check_collateral:'تبدیل‌شده به ضمانت',received:'چک دریافت‌شده، وصول نشده',cleared:'وصول و تأیید شده',bounced:'چک برگشتی',reversed:'برگشت ثبت مالی',requested:'درخواست برگشت',returned:'دریافت در قرنطینه',credited:'بستانکار شده',reserved:'رزرو انبار',in_transit:'ارسال شده',consignment_received:'دریافت‌شده در شعبه امانی',delivered_partner:'تحویل قطعی به نماینده / عامل',delivered:'تحویل مشتری نهایی',active:'فعال',retired:'جایگزین شده'};
export const salesMilestones:Record<string,string>={waiting_stock:'در انتظار آماده شدن کالا',production:'در حال تولید',preparing:'آماده‌سازی ارسال'};
export const salesRequestChannels:Record<string,string>={phone:'تماس تلفنی',message:'پیام نماینده',email:'ایمیل',in_person:'مراجعه حضوری',letter:'نامه'};
import {salesCustodyActions} from './sales-custody';
export const salesProxyModes=['order','payment','order_cancel','return_request'];
export const salesPipelineStages:Record<string,string>={credit_review:'بررسی مالی بدهی معوق',submitted:'بررسی فروش',sales_approved:'تأیید مالی',...salesMilestones,shipping:'در مسیر حمل',awaiting_waybill:'در انتظار بارنامه',awaiting_receipt:'در انتظار تأیید دریافت',consignment:'موجودی امانی شعبه',partial:'تحویل جزئی',delivered:'تحویل کامل',rejected:'رد شده',cancelled:'لغو شده'};
export function salesOrderProgress(order:any,deliveries:any[],today:string){
 const shipments=deliveries.filter(s=>s.orderId===order.id&&s.state!=='cancelled');
 const lines=order.data.lines.map((l:any)=>{const ds=shipments.filter(s=>s.productId===l.productId),count=(state:string)=>ds.filter(s=>s.state===state).reduce((n,s)=>n+s.count,0),delivered=count('delivered');return {productId:l.productId,quantity:l.quantity,reserved:count('reserved'),inTransit:count('in_transit'),delivered,remaining:Math.max(0,l.quantity-delivered)};});
 const quantity=lines.reduce((n:number,l:any)=>n+l.quantity,0),delivered=lines.reduce((n:number,l:any)=>n+l.delivered,0),inTransit=lines.reduce((n:number,l:any)=>n+l.inTransit,0),reserved=lines.reduce((n:number,l:any)=>n+l.reserved,0);
 const consignment=order.data.deliveryMode==='consignment'&&shipments.some(s=>['consignment_received','delivered'].includes(s.state));
 const awaitingReceipt=shipments.some(s=>s.priorDispatch&&s.state==='in_transit'||['carrier','offered'].includes(s.transport?.state)&&!s.transport.awaitingWaybill);
 const awaitingWaybill=shipments.some(s=>s.transport?.awaitingWaybill);
 const fullyDelivered=quantity>0&&lines.every((line:any)=>line.remaining===0);
 const stage=order.data.state!=='approved'?order.data.state:fullyDelivered?'delivered':consignment?'consignment':delivered>0||shipments.some(s=>s.transport?.receivedDeviceIds?.length)?'partial':awaitingReceipt?'awaiting_receipt':awaitingWaybill?'awaiting_waybill':inTransit>0?'shipping':reserved>0?'preparing':order.data.milestone||'waiting_stock';
 return {orderId:order.id,agentId:order.data.agentId,stage,quantity,delivered,inTransit,reserved,remaining:Math.max(0,quantity-delivered),lines,late:order.data.state==='approved'&&delivered<quantity&&!!order.data.promisedDay&&order.data.promisedDay<today,daysSinceRequest:Math.max(0,Math.floor((Date.parse(today)-Date.parse(order.created.slice(0,10)))/86400000))};
}
export const salesActions:Record<string,string>={...salesCustodyActions,destination_request:'درخواست تعیین حساب مقصد',cutover:'تطبیق سوابق خریدار',partner_quota:'سهمیه فروش',partner_decide:'تصمیم سفارش',consumer_create:'ثبت مصرف‌کننده جدید',terms:'شرایط اعتباری نماینده',agent:'پرونده نماینده',price:'قیمت فروش',target:'انتشار تارگت و پلکان تخفیف',order:'ثبت سفارش',order_review:'بررسی فروش',order_progress:'موعد و پیشرفت سفارش',order_cancel:'لغو سفارش فاکتورنشده',invoice:'تأیید مالی و صدور فاکتور',branch_release:'تأیید ارسال امانی شعبه',payment:'اعلام پرداخت',payment_review:'بررسی پرداخت',order_finance_review:'بررسی مالی سفارش دارای بدهی معوق',check_disposition_request:'درخواست تعیین تکلیف چک',check_disposition_review:'رسیدگی مالی به چک',check_status:'وصول یا برگشت چک',allocate:'تخصیص اعتبار به قسط',payment_reverse:'برگشت ثبت پرداخت',return_request:'درخواست برگشت دستگاه',return_receive:'دریافت فیزیکی برگشتی',return_review:'بررسی مالی برگشت',opening:'پیش‌نویس مانده افتتاحیه',opening_review:'تطبیق و تأیید افتتاحیه'};
export const salesHelp=[
 'گزارش و پیگیری فروش یک مسیر مشترک است: کارشناس و مشاهده‌گر فقط خریداران تخصیص‌یافته را می‌بینند. مشاهدهٔ گزارش مدیریتی فروش مجوزی جدا و فقط برای خواندن است؛ مدیرعامل از آن استفاده می‌کند و اختیار مدیر فروش یا مالی از مشاهدهٔ گزارش ایجاد نمی‌شود.',
 'کارشناس و مدیر فروش از حساب خودشان برای خریدار سفارش، لغو سفارش و برگشتی ثبت می‌کنند؛ در ثبت سفارش فقط روش دریافت درخواست و تاریخ لازم است و نام تماس‌گیرنده درخواست نمی‌شود. در لغو و برگشتی نام تماس همچنان لازم است؛ مرجع یا خلاصه تماس اختیاری است. اعلام پرداخت برای نماینده، عامل، شعبه یا مصرف‌کننده ثبت می‌شود و نیازی به فرم درخواست از طرف خریدار ندارد؛ ثبت‌کننده واقعی خودکار در سابقه می‌ماند. اگر اطلاعات درخواست ارائه شود، اعتبارسنجی می‌شود. پیوست تصویر رسید واریز اختیاری است. وصول پس از تطبیق مستقل مالی ثبت می‌شود. ثبت دریافت محموله از طرف خریدار همچنان اطلاعات درخواست و مدرک همان حمل را نیاز دارد.',
 'سررسیدها حتی بدون حساب ورود نماینده برای کارشناس و مالی ساخته می‌شوند. مدیر تعیین‌شده، یا مدیر فروش فعال موجود، ناظر پیگیری است. مدیر کارهای باز و عقب‌افتاده تیم را می‌بیند؛ بستن کار با انجام مرحله واقعی است. نمودار مراحل از حواله و تحویل واقعی به دست می‌آید و روزهای انتظار از تاریخ درخواست شمرده می‌شود.',
 'تمام مبلغ‌ها ریال صحیح‌اند. قیمت واحد، مبلغ نهایی قابل پرداخت هر دستگاه است. قیمت و تخفیف و مهلت پرداخت هنگام تأیید پیش‌فاکتور نماینده ثابت می‌شوند. این بخش جای صدور صورتحساب قانونی یا اتصال به حسابداری را نمی‌گیرد؛ شماره مرجع حسابداری ثبت می‌شود.',
 'پرداخت اعلام‌شده بدهی را کم نمی‌کند. مالی پس از تطبیق با بانک تأیید می‌کند؛ چک تا وصول اعتبار نیست. تخصیص اعتبار وصول‌شده به اقساط، مانده همان قسط را کم می‌کند. مازاد به عنوان اعتبار تخصیص‌نیافته باقی می‌ماند. برگشت پرداخت، تخصیص‌های قبلی را بی‌اثر و بدهی را دوباره باز می‌کند.',
 'تارگت بر پایه خرید خالص فاکتورشده همین دوره (مبلغ یا تعداد محصولات انتخابی) است؛ افتتاحیه و سفارش لغوشده شمرده نمی‌شوند. برگشت تأییدشده از دوره فاکتور اصلی کم می‌شود. تخفیف پلکانی روی محصولات مشمول همان تارگت و برای سفارش بعدی است، روی سفارش قبلی اعمال نمی‌شود و با بدهی سررسیدگذشته متوقف می‌شود. قوانین و نسخه آن در سفارش ثبت می‌شوند.',
 'تحویل جزئی از حواله‌ها و سریال‌های واقعی محصول نهایی و مأموریت حمل خوانده می‌شود. ثبت پیشرفت تولید، به معنی موجود شدن کالا یا تحویل نیست. برگشتی فقط پس از دریافت فیزیکی انبار و سپس تأیید مالی اعتبار ایجاد می‌کند؛ کالای برگشتی مستقیم قابل فروش نمی‌شود.',
 'افتتاحیه ابتدا پیش‌نویس است: ردیف فاکتور باز، قسط، اعتبار یا چک وصول‌نشده، تاریخ مبنا و مرجع منبع. مالی جمع بدهی و اعتبار را با منبع تطبیق می‌دهد. ردیف و مرجع تکراری قابل ورود نیست. انتقال سوابق گارانتی و موجودی، گردش مستقل خود را دارد.',
 'پیگیری سفارش، پرداخت، سررسید و تارگت در کارتابل مسئول تعیین‌شده و نماینده ساخته می‌شود؛ اجرای خودکار به زمان‌بند موجود سامانه وابسته است. اعلان داخل سامانه است؛ پیامک و پیام بیرونی ارسال نمی‌شود.'
];
export const rial=(v:unknown)=>BigInt(String(v||'0'));
export const total=(items:any[],value:(i:any)=>unknown)=>items.reduce((n,i)=>n+rial(value(i)),BigInt(0));
export function checkRecovery(payment:any,rows:any[]){
 const valid=rows.filter(r=>r.type==='sales_check_recovery'&&r.data.paymentId===payment.id&&rows.some(p=>p.type==='sales_payment'&&p.id===r.data.creditId&&p.data.agentId===payment.data.agentId&&p.data.state==='cleared'));
 const recovered=total(valid,r=>r.data.amount),remaining=rial(payment.data.amount)-recovered;
 return {recovered:String(recovered),remaining:String(remaining>BigInt(0)?remaining:BigInt(0))};
}
export function salesAccounts(rows:any[],agentId:string,today:string){
 const own=rows.filter(r=>r.data.agentId===agentId),payments=own.filter(r=>r.type==='sales_payment'),returns=own.filter(r=>r.type==='sales_return'),allocations=own.filter(r=>r.type==='sales_allocation');
 const credits=[...payments.filter(r=>r.data.state==='cleared'),...returns.filter(r=>r.data.state==='credited'),
  ...own.filter(r=>r.type==='sales_reward'&&r.data.kind==='cash'&&r.data.state==='approved')];
 const valid=new Set(credits.map(r=>r.id));
 const invoices=own.filter(r=>r.type==='sales_invoice').map(r=>{const installments=r.data.installments.map((i:any)=>{const paid=total(allocations.filter(a=>a.data.invoiceId===r.id&&a.data.installmentId===i.id&&valid.has(a.data.creditId)),a=>a.data.amount);const remaining=rial(i.amount)-paid;const days=Math.round((Date.parse(i.due)-Date.parse(today))/86400000);return {...i,paid:String(paid),remaining:String(remaining),days,overdue:remaining>BigInt(0)&&days<0};});return {...r,installments,remaining:String(total(installments,i=>i.remaining))};});
 const creditRows=credits.map(c=>({...c,available:String(rial(c.data.settlement?.offset??c.data.amount)-total(allocations.filter(a=>a.data.creditId===c.id),a=>a.data.amount))}));
 const debt=total(invoices,i=>i.remaining),available=total(creditRows,c=>c.available),overdue=total(invoices.flatMap(i=>i.installments).filter(i=>i.overdue),i=>i.remaining);
 const awaiting=total(invoices.flatMap(i=>i.installments).filter(i=>!i.due),i=>i.remaining);
 const aging=[{label:'سررسید نشده',min:-Infinity,max:0},{label:'۱ تا ۳۰ روز',min:1,max:30},{label:'۳۱ تا ۶۰ روز',min:31,max:60},{label:'۶۱ تا ۹۰ روز',min:61,max:90},{label:'بیش از ۹۰ روز',min:91,max:Infinity}].map(b=>({label:b.label,amount:String(total(invoices.flatMap(i=>i.installments).filter(i=>-i.days>=b.min&&-i.days<=b.max),i=>i.remaining))}));
 if(awaiting>BigInt(0))aging.unshift({label:'در انتظار خروج کالا',amount:String(awaiting)});
 return {invoices,credits:creditRows,payments,returns,allocations,debt:String(debt),credit:String(available),balance:String(debt-available),overdue:String(overdue),pending:String(total(payments.filter(p=>p.data.state==='pending'),p=>p.data.amount)),uncollectedChecks:String(total(payments.filter(p=>p.data.state==='received'),p=>p.data.amount)),aging};
}
export function cutoverDateAllows(g:{kind:string;until:string},day:string){
 return g.kind==='check'||g.until>=day;
}
export function cutoverCountsForCredit(g:{kind:string;until:string;accepted?:boolean},day:string){
 return g.accepted===true&&cutoverDateAllows(g,day);
}
export function salesSecuredCredit(rows:any[],agentId:string,today:string,excludeOrderId=''){
 const account=salesAccounts(rows,agentId,today);
 const imported=rows.filter(r=>r.type==='sales_cutover'&&r.data.agentId===agentId&&r.data.state==='approved').flatMap(r=>r.data.guarantees||[]).filter(g=>cutoverCountsForCredit(g,today));
 const importedLimit=total(imported,g=>g.amount);
 const ceiling=importedLimit+total(account.payments.filter(row=>row.data.state==='check_collateral'),row=>row.data.disposition?.amount);
 const held=total(rows.filter(row=>row.type==='sales_order'&&row.id!==excludeOrderId&&row.data.agentId===agentId&&(row.data.state==='sales_approved'||row.data.state==='approved'&&row.data.invoiceOnDispatch)),row=>row.data.securedHold);
 const used=rial(account.debt)+held;
 const bouncedHold=total(account.payments.filter(p=>p.data.method==='check'&&p.data.state==='bounced'&&p.data.disposition?.state!=='approved'),p=>checkRecovery(p,rows).remaining);
 const funded=ceiling+rial(account.credit),net=funded-used-bouncedHold;
 return {importedLimit:String(importedLimit),ceiling:String(ceiling),held:String(held),debt:account.debt,available:String(net>BigInt(0)?net:BigInt(0)),netAvailable:String(net),bouncedHold:String(bouncedHold),cashCredit:account.credit};
}

export function salesCheckPosition(payment:any, account:ReturnType<typeof salesAccounts>, today:string){
 const check=payment.data;
 const invoice=account.invoices.find(row=>row.id===check.checkInvoiceId);
 const open=check.method==='check'&&check.state==='received'&&!check.bankRowId;
 const eligibleCredits=new Set(account.payments.filter(row=>['bank','cash'].includes(row.data.method)&&row.data.state==='cleared'&&row.data.day<check.checkDue).map(row=>row.id));
 const paidBeforeDue=invoice?total(account.allocations.filter(row=>row.data.invoiceId===invoice.id&&eligibleCredits.has(row.data.creditId)),row=>row.data.amount):BigInt(0);
 const settledBeforeDue=!!invoice&&rial(invoice.remaining)===BigInt(0)&&paidBeforeDue>=rial(invoice.data.amount);
 return {
  invoiceRemaining:invoice?.remaining??null,
  requiresReview:open&&!!invoice&&rial(check.amount)>rial(invoice.remaining),
  canRequest:open&&settledBeforeDue&&check.checkDue<today&&check.disposition?.state!=='pending',
  settledBeforeDue,
 };
}

export function salesTargetProgress(target:any,rows:any[],today:string){
 const d=target.data,all=rows.filter(r=>r.data.agentId===d.agentId),invoices=all.filter(r=>r.type==='sales_invoice'&&!r.data.openingId&&r.data.day>=d.start&&r.data.day<=d.end);let progress=BigInt(0);
 // Aggregates have no month attribution. Include them only for a target covering the entire imported interval.
 for(const x of all.filter(r=>r.type==='sales_cutover'&&r.data.state==='approved'&&d.start<=r.data.start&&d.end>=r.data.asOf)){
  for(const p of x.data.purchases)if(!d.productIds.length||d.productIds.includes(p.productId))progress+=d.basis==='units'?BigInt(p.quantity):rial(p.amount);
 }
 for(const i of invoices)for(const l of i.data.lines||[])if(!d.productIds.length||d.productIds.includes(l.productId))progress+=d.basis==='units'?BigInt(l.quantity):rial(l.net);
 for(const r of all.filter(r=>r.type==='sales_return'&&r.data.state==='credited'&&invoices.some(i=>i.id===r.data.invoiceId)))for(const l of r.data.lines)if(!d.productIds.length||d.productIds.includes(l.productId))progress-=d.basis==='units'?BigInt(l.quantity):rial(l.net);
 const earned=[...d.tiers].reverse().find((t:any)=>progress>=rial(t.threshold)),next=d.tiers.find((t:any)=>progress<rial(t.threshold)),overdue=rial(salesAccounts(rows,d.agentId,today).overdue)>BigInt(0);
 return {progress:String(progress),earnedBps:earned?.discountBps||0,discountBps:overdue&&!rows.some(r=>r.id===d.agentId&&['representative','reseller'].includes(r.data.kind))?0:earned?.discountBps||0,overdue,next:next?{...next,remaining:String(rial(next.threshold)-progress)}:null,active:d.state==='active'&&d.start<=today&&d.end>=today};
}
