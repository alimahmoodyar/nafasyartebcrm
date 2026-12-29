'use client';
import {ProductSelect} from './material-select';
import {ProductThumbnail} from './material-thumbnail';
import {useState} from 'react';
const n=(v:any)=>Number(v).toLocaleString('fa-IR');
const money=(v:string)=>BigInt(v||0).toLocaleString('fa-IR')+' ریال';
const labels:Record<string,string>={manager:'بررسی شرایط خارج از اختیار',returned:'برگشت برای اصلاح',proposal:'تأیید شرایط خرید',waiting:'در انتظار تأمین یا تخصیص سهمیه',ready:'آماده تأیید خرید',choice:'انتخاب نحوه ارسال',cancelled:'لغو شد',expired:'مهلت تأیید پایان یافت'};
export function PartnerOrders({data,requests,run}:any){
 const [pid,product]=useState(''),[buyer,select]=useState(''),[busy,lock]=useState(false),[error,alert]=useState(''),[failedRequest,markFailed]=useState(''),[preview,show]=useState<any>(null);
 const {manager,agent,staff}=data.roles;
 const policy=data.quotaPolicies?.find((x:any)=>x.data.productId===pid),p=policy?.data;
 const buyers=data.agents.filter((a:any)=>['representative','reseller'].includes(a.data.kind));
 const name=(key:string)=>buyers.find((a:any)=>a.id===key)?.data.name||'';
 const special=p?.buyers?.find((x:any)=>x.agentId===buyer);
 async function submit(body:any){
  if(busy)return;lock(true);alert('');markFailed(body.decision==='confirm_agreement'?body.requestId:'');
  try{const res=await run({...body,id:crypto.randomUUID(),confirmed:true});show(body.decision==='preview'?{...res,key:body.requestId,revision:body.revision}:null)}
  catch(e){alert((e as Error).message);show(null)}finally{lock(false)}
 }
 return <div className="partner-flow">
 {manager&&!agent&&<details><summary>سهمیه‌بندی ماهانه فروش</summary>
 <ProductSelect required={false} products={data.products} value={pid} onChange={id=>{product(id);select('')}}/>
 {pid&&<form key={pid+':'+policy?.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);
 void submit({mode:'partner_quota',revision:policy?.revision||0,productId:pid,enabled:f.has('enabled'),representative:Number(f.get('rep')),reseller:Number(f.get('reseller')),buyerId:buyer,limit:f.get('limit')?Number(f.get('limit')):null,extra:Number(f.get('extra')),notes:f.get('reason')||''})}}>
 <fieldset disabled={busy} className="formgrid">
 <label><input name="enabled" type="checkbox" defaultChecked={p?.enabled}/> فعال برای این محصول · ماه شمسی بدون انتقال مانده</label>
 <label className="field">سقف هر نماینده<input type="number" required name="rep" min={0} max={10000} defaultValue={p?.representative??10}/></label>
 <label className="field">سقف هر عامل<input type="number" required name="reseller" min={0} max={10000} defaultValue={p?.reseller??5}/></label>
 <label className="field">خریدار اختصاصی<select value={buyer} onChange={e=>select(e.target.value)}><option value="">فقط تنظیم گروه‌ها</option>{buyers.map((a:any)=><option key={a.id} value={a.id}>{a.data.name}</option>)}</select></label>
 {buyer&&<div className="wide formgrid" key={buyer}>
 <label className="field">سقف اختصاصی (خالی یعنی طبق گروه)<input name="limit" type="number" min={0} max={10000} defaultValue={special?.limit??''}/></label>
 <label className="field">افزایش این ماه<input name="extra" type="number" min={0} max={10000} defaultValue={special?.month===data.quotaPeriod?special.extra:0}/></label>
 <label className="field">دلیل افزایش<input name="reason" maxLength={500} defaultValue={special?.month===data.quotaPeriod?special.reason:''}/></label></div>}
 <button className="btn primary">ذخیره سهمیه</button></fieldset>
 {p?.enabled&&<details><summary>مصرف و مانده این ماه</summary>{p.usage.map((x:any)=><p key={x.agentId}>{name(x.agentId)} · مصرف {n(x.used)} از {n(x.limit)} · مانده {n(x.left)}</p>)}</details>}
 </form>}</details>}
 {error&&(!failedRequest||!requests.some((r:any)=>r.id===failedRequest))&&<p role="alert" className="notice error">{error}</p>}
 {requests.map((x:any)=>{
 const d=x.data,st=d.state,base={mode:'partner_decide',requestId:x.id,agentId:d.agentId,revision:x.revision};
 const act=(decision:string,caption:string,extra={})=><button type="button" className="btn" disabled={busy} onClick={()=>submit({...base,decision,...extra})}>{caption}</button>;
 const q=agent?(preview?.key===x.id&&preview.revision===x.revision?preview:null):d.proposal;
 return <article key={x.id+':'+x.revision}><h3>{d.code} · {labels[st]}</h3>
 {!agent&&<p>{name(d.agentId)}</p>}
 {d.items.map((l:any)=><p key={l.productId}><ProductThumbnail productId={l.productId} name={data.products.find((p:any)=>p.id===l.productId)?.name||l.productId}/>{data.products.find((p:any)=>p.id===l.productId)?.name||l.productId} · {n(l.quantity)} دستگاه {['choice','ready'].includes(st)&&<> · قابل تحویل {n(d.offer.find((y:any)=>y.productId===l.productId)?.quantity||0)}</>}</p>)}
 {st==='waiting'&&<p>قیمت و شرایط در زمان تأمین اعلام می‌شود. بابت این بخش پیش‌فاکتور صادر نشده و اعتبار مسدود نمی‌شود.</p>}
 {['choice','ready'].includes(st)&&<p>مهلت تأیید تا {new Date(d.until).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})} به وقت تهران · پس از ۲۴ ساعت نوبت آزاد می‌شود.</p>}
 {q&&<><strong>{money(q.amount)}</strong>{q.lines.map((l:any)=><p key={l.productId}><ProductThumbnail productId={l.productId} name={l.name}/>{l.name} · {n(l.quantity)} دستگاه · تخفیف {n(l.discountBps/100)}٪ · {money(l.net)}</p>)}<p>{q.salesTerms&&n(q.salesTerms.cashBps/100)+'٪ نقد · '}{n(q.termDays||0)} روز {q.dispatchPaymentDays?'از ارسال':'از فاکتور'}</p>
 {!agent&&q.salesTerms&&<p>حداقل نقد {n(q.salesTerms.minCashBps/100)}٪ · حداکثر مهلت {q.salesTerms.maxDays!=null?n(q.salesTerms.maxDays)+' روز':n(q.salesTerms.maxMonths)+' ماه'}</p>}</>}
 {staff&&!agent&&x.canConfirmAgreement&&st==='proposal'&&q&&<>
  <p>{d.submission.channel==='phone'?'تلفنی':'پیامی'} · فقط پس از توافق با مشتری روی تعداد، قیمت و شرایط پرداخت تأیید کنید.</p>
  <button type="button" className="btn primary" disabled={busy} onClick={()=>submit({...base,decision:'confirm_agreement',quoteHash:q.quoteHash})}>تأیید توافق با مشتری</button>
 </>}
 {error&&failedRequest===x.id&&<p role="alert" className="notice error">{error}</p>}
 {agent&&['proposal','choice','ready'].includes(st)&&<div className="tools">
 {q?act('accept',st==='choice'?'تأیید ارسال مرحله‌ای':'تأیید خرید',{quoteHash:q.quoteHash}):act('preview',st==='choice'?'بررسی قیمت بخش آماده':'مشاهده قیمت و شرایط روز')}
 {st==='choice'&&act('together','انتظار برای ارسال یکجا')}</div>}
 {!agent&&manager&&st==='manager'&&<form className="tools" onSubmit={e=>{e.preventDefault();void submit({...base,decision:'return',notes:new FormData(e.currentTarget).get('reason')})}}>{act('approve','تأیید و ارسال به خریدار')}<input name="reason" placeholder="دلیل برگشت" required/><button disabled={busy} className="btn">برگشت برای اصلاح</button></form>}
 {!agent&&staff&&st==='returned'&&<form className="formgrid" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void submit({...base,decision:'revise',salesTerms:q.salesTerms?{days:Number(f.get('days')),cashBps:Math.round(Number(f.get('cash'))*100)}:undefined,discountBps:f.get('discount')?Math.round(Number(f.get('discount'))*100):undefined})}}>
 <p>{d.reason}</p>{q.salesTerms&&<><label>درصد نقد<input name="cash" type="number" required min={0} max={100} step=".01" defaultValue={q.salesTerms.cashBps/100}/></label><label>روز<input type="number" name="days" required min={0} max={366} defaultValue={q.termDays}/></label></>}
 <label>درصد تخفیف (خالی یعنی مصوب)<input name="discount" type="number" min={0} max={90} step=".01"/></label><button className="btn" disabled={busy}>ارسال اصلاحیه</button></form>}
 {(agent||staff)&&!['expired','cancelled'].includes(st)&&<button type="button" className="btn" disabled={busy} onClick={()=>{if(window.confirm('بخش باقی‌مانده سفارش لغو شود؟'))void submit({...base,decision:'cancel'})}}>لغو بخش باقی‌مانده</button>}
 </article>})}</div>
}
