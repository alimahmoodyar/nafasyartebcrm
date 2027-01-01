'use client';
import {ManagementReport,OperationalReport} from './sales-insights';
import {PriorReceipt} from './prior-dispatch';
import {ShipmentProgress,OrderCounts} from './shipment-progress';
import {shipmentGroups,shipmentLabel,receivedUnits} from '@/lib/shipment-progress';
import {ProductSelect} from './material-select';
import {RepresentativeCatalog,DestinationPicker} from './representative-pickers';
import {ProductThumbnail} from './material-thumbnail';
import {HomeSalesPartner} from './home-sales-partner';
import {OfficeSales} from '@/components/trace/office-sales';
import {commitmentSplit} from '@/lib/sales-commitments';
import {PriceOffers} from './price-offers';
import {PartnerOrders} from './partner-orders';
import {representativeOrders} from '@/lib/representative-orders';
import {dailyFormFetch} from '@/lib/daily-form-request';
import {dailyWorkFormKey} from '@/lib/daily-work-contract';
import {WordProformaPreview} from './word-template-panel';
import {productionInstallments} from '@/lib/custom-production-contract';

import {ShippingPackageReceipt} from './shipping-package-receipt';
import {RepresentativeIdentityPanel} from './representative-identity-panel';
import {ReceiptAttachment} from './receipt-attachment';
import {ScanLine,CircleCheck,ClipboardList,Clock,History,Search,ShoppingCart,TriangleAlert,Wallet} from 'lucide-react';
import {CartonSerials} from './carton-serials';
import {LoanDesk} from './representative-loans';
import {custodyConditions,custodyKinds} from '@/lib/sales-custody';
import {RefreshButton} from './refresh-button';
import {BuyerSelect} from './buyer-select';
import {orderBuyerChoice} from '@/lib/buyer-search';
import {SalesReferralFields} from './sales-referral-fields';
import {RepresentativePartyFields} from './representative-party-fields';
import {ProvinceCityFields} from './province-city-fields';
import {RepresentativeLinksFields,representativeLinkPayload} from './representative-links-fields';
import {SalesBuyerAssignments} from './sales-buyer-assignments';
import {NumberInput} from '@/components/trace/number-input';
import {RepresentativeCredentials} from './account-credentials';
import {IconDisclosure,IconActions} from "./program-workspace";
import {IconSections} from "./program-workspace";
import {ProgramWorkspace,SubprogramNavigation} from "./program-workspace";
import {SalesCallsPanel} from './sales-calls-panel';
import {BuyerIdentityWarning,SalesRepresentativeEnrollment} from './sales-representative-enrollment';
import {SalesEnrollmentReview} from './sales-enrollment-review';
import {SalesNetworkPanel} from './sales-network-panel';
import {SalesBuyerDirectory} from './sales-buyer-directory';
import {SalesBankPanel} from './sales-bank-panel';
import {directSalesView,salesNavigation,salesViewGroup} from '@/lib/sales-navigation';
import {termsPlan,partnerKinds} from '@/lib/sales-network-contract';
import {salesPaymentDays,salesPaymentMaxDays,maxSalesPaymentDays} from '@/lib/sales-payment-terms';
import {resolveSalesOrderTemplates} from '@/lib/sales-template';
import {pricingKinds} from '@/lib/pricing-contract';
import {ExpoFollowup} from './expo-followup';
import {SalesLeadsPanel} from './sales-leads-panel';
import {SalesMonitorPanel} from './sales-monitor-panel';
import {useEffect,useState} from 'react';
import {SalesRewards} from './sales-rewards';
import {cutoverCountsForCredit,usesAssignedSalesAccounts} from '@/lib/sales-contract';
import {RepresentativeResources,SalesResources} from './sales-resources';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {SalesCutover,BuyerFinancialProfile} from './sales-cutover';
import {sendCutover} from '@/lib/cutover-send';
import {SolarDate} from './solar-date';
import {formatDate,localDay} from '@/lib/persian-date';
import {salesActions,salesStates,salesMilestones,salesRequestChannels,salesProxyModes,salesPipelineStages,salesCheckPosition,rial,total} from '@/lib/sales-contract';
const money=(v:any)=>BigInt(v||'0').toLocaleString('fa-IR')+' ریال';
const n=(v:number)=>v.toLocaleString('fa-IR');
const date=(v:string)=>v?formatDate(v):'تعیین نشده';
const digits=(s:string)=>s.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[,٬]/g,'');
const plusDay=(day:string,days:number)=>new Date(Date.parse(day+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const representativeEntries={
 'rep-new-order':{view:'orders',mode:'order'},
 'rep-orders':{view:'orders'},
 'rep-dashboard':{view:'orders'},
 'rep-account':{view:'account'},
 'rep-new-payment':{view:'account',mode:'payment'},
 'rep-test-payment':{view:'account',mode:'payment'},
 'rep-new-return':{view:'returns',mode:'return_request'},
} as const;

export function SalesPanel({demo,onNavigate,targetId='',bankAccess}:{bankAccess?:boolean;targetId?:string;demo:boolean;onNavigate:(s:string,target?:string)=>void}){
 const expoOnly=targetId==='sales-view:expo';
 const [packageReceiptOpen,setPackageReceiptOpen]=useState(false);
 const [receiptEditing,setReceiptEditing]=useState(false);
 const [credentials,setCredentials]=useState<{username:string;mobile:string;name:string;changed?:boolean}|null>(null);
 const [baseData,setData]=useState<any>(null),[selected,setSelected]=useState(''),[view,setView]=useState('home'),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[draft,setDraft]=useState<any>(null),[quote,setQuote]=useState<any>(null),[file,setFile]=useState<File|null>(null),[accounts,setAccounts]=useState<any[]>([]),[search,setSearch]=useState(''),[province,setProvince]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[stage,setStage]=useState('');
 const emptyOrderFilters={buyer:'',province:'',stage:'',product:'',query:''};
 const [orderFilters,setOrderFilters]=useState(emptyOrderFilters),[appliedOrderFilters,setAppliedOrderFilters]=useState(emptyOrderFilters);
 const data=baseData;
 const [orderList,setOrderList]=useState<'open'|'history'>('open');
 const [offersVersion,refreshOffers]=useState(0);
 const [orderProduct,setOrderProduct]=useState('');
 const [paymentView,setPaymentView]=useState<'open'|'history'>('open');
 const [paymentDay,setPaymentDay]=useState('');
 const [paymentAmount,setPaymentAmount]=useState('');
 const [paymentReference,setPaymentReference]=useState('');
 const [relatedReturns,setRelatedReturns]=useState<any[]>([]);
 const [returnsUnavailable,setReturnsUnavailable]=useState(false);
 const representativeDashboard=targetId==='rep-dashboard';
 const roleBankTest=targetId==='rep-test-payment';
 const reviewingCheck=draft?.mode==='payment_review'&&draft.isCheck&&draft.isCollateral;
 const enteringCheck=draft?.mode==='payment'&&draft.method==='check';
 const checkReady=!reviewingCheck||(draft.approved?draft.originalReceived&&draft.registryChecked&&draft.registryNotGuarantee:!!draft.notes?.trim());
 const receiptPhotoPending=receiptEditing&&!roleBankTest&&(reviewingCheck||draft?.mode==='payment'&&['bank','check'].includes(draft.method))&&!draft.fileId;
 const salesApi='/api/sales'+(roleBankTest?'?roleTest=true':'');
 useEffect(()=>{
  if(!representativeDashboard||!data?.roles.agent)return;
  const controller=new AbortController();
  setReturnsUnavailable(false);
  fetch('/api/sales/returns',{cache:'no-store',signal:controller.signal})
   .then(async response=>{if(!response.ok)throw Error();return response.json() as Promise<{items:any[]}>;})
   .then(value=>{if(!controller.signal.aborted)setRelatedReturns(value.items);})
   .catch(()=>{if(!controller.signal.aborted)setReturnsUnavailable(true);});
  return ()=>controller.abort();
 },[representativeDashboard,data]);
 async function load(){if(demo)return;const r=await fetch(salesApi,{cache:'no-store'}),d=await r.json() as any;if(!r.ok){setData(null);setDraft(null);setQuote(null);throw Error(d.error)}setData(d);setError('');if(d.roles.manager){const a=await fetch('/api/sales/accounts',{cache:'no-store'});if(a.ok)setAccounts(((await a.json()) as any).accounts);}if(d.roles.agent&&d.agents[0])setSelected(d.agents[0].id);}
 useEffect(()=>{if(!demo&&!expoOnly)void load().catch(e=>setError(e.message))},[demo,expoOnly]);
 useEffect(()=>{if(targetId&&!targetId.startsWith('sales-view:')&&!Object.hasOwn(representativeEntries,targetId)){if(targetId.startsWith('lead:')){setSelected('');setView('leads')}else if(targetId.startsWith('account:')){setSelected(targetId.slice('account:'.length));setView('account')}else if(targetId.startsWith('order:')){setSelected('');setView('orders')}else{setSelected(targetId);setView('orders')}}},[targetId]);
 const representativeEntry=data?.roles.agent&&Object.hasOwn(representativeEntries,targetId)
  ?representativeEntries[targetId as keyof typeof representativeEntries]:null;
 const change=(k:string,v:any)=>{if((k==='agentId'||k==='method')&&draft?.[k]!==v){setFile(null);setDestinationError('');}setDraft((d:any)=>({...d,[k]:v,...(d.mode==='order'&&k==='items'&&JSON.stringify((d.items||[]).map((i:any)=>i.productId))!==JSON.stringify((v||[]).map((i:any)=>i.productId))?{salesTerms:undefined}:{}),...(k==='agentId'&&d.agentId!==v?{salesTerms:undefined,referrerId:undefined,cashOrderId:'',checkInvoiceId:'',receivingAccountId:'',bank:'',fileId:'',fileRequestId:crypto.randomUUID(),invoiceId:'',deviceIds:[],...(d.requestSource?{requestSource:{...d.requestSource,contactName:'',reference:''}}:{})}:{}),...(k==='method'&&d.method!==v?{cashOrderId:'',checkInvoiceId:'',receivingAccountId:'',bank:'',fileId:'',fileRequestId:crypto.randomUUID()}:{}),...(k==='invoiceId'?{deviceIds:[]}:{}),...(k==='result'?{receiptFileId:'',fileRequestId:crypto.randomUUID()}:{}),}));if(draft?.mode==='order'&&!data?.roles.agent)setQuote(null);};
 const begin=(mode:string,extra:any={})=>{setDestinationError('');if(mode==='agent'&&extra.linkedServiceAgents?.length){const link=extra.linkedServiceAgents[0];extra={serviceDomain:link.domain,linkedServiceAgentId:link.id,linkedServiceRevision:link.revision,...extra};}setError('');setQuote(null);setFile(null);setDraft({mode,id:crypto.randomUUID(),confirmed:true,agentId:(selected&&data?.agents.find((a:any)=>a.id===selected)?.canOperate!==false?selected:'')||(mode==='payment'?'':data?.agents.find((a:any)=>a.canOperate!==false)?.id||''),active:true,approved:true,day:localDay(),basis:'net',method:'bank',creditLimit:'0',termDays:0,ownerId:'',financeId:'',items:[{productId:'',quantity:1}],tiers:[{threshold:'',discountBps:100}],productIds:[],fileRequestId:crypto.randomUUID(),...(!data?.roles.agent&&[...salesProxyModes.filter(m=>m!=='payment'),'receipt'].includes(mode)?{requestSource:{channel:'phone',contactName:'',day:localDay(),reference:''}}:{}),...extra});};
 useEffect(()=>{
  if(!representativeEntry)return;
  setView(representativeEntry.view);
  if('mode' in representativeEntry)begin(representativeEntry.mode,{agentId:data.agents.find((a:any)=>a.canOperate!==false)?.id||''});
 },[representativeEntry]);
 const directView=data?.roles.staff&&targetId.split(':')[1]==='calls'?'calls':data?directSalesView(targetId,{...data,bankAccess}):'';
 useEffect(()=>{
  if(!directView)return;
  setSelected(directView==='profiles'?targetId.slice('sales-view:profiles:'.length):directView==='custody'?targetId.slice('sales-view:custody:'.length):'');
  setDraft(null);setQuote(null);setFile(null);setError('');
  setView(directView==='new_order'?'orders':directView==='new_payment'?'account':directView);
  if(directView==='new_order')begin('order',{agentId:data.roles.homeSales&&!data.roles.manager?'':data.agents.find((a:any)=>a.canOperate!==false)?.id||''});
  if(directView==='new_payment'){
   const parts=targetId.split(':');
   const agentId=parts[2]?decodeURIComponent(parts[2]):data.agents.find((a:any)=>a.canOperate!==false)?.id||'';
   if(agentId)begin('payment',{agentId,cashOrderId:decodeURIComponent(parts.slice(3).join(':')),method:'bank'});
   else setError('برای اعلام پرداخت، ابتدا یک خریدار قابل ثبت انتخاب کنید.');
  }
 },[directView,targetId]);
 const agents=(data?.agents||[]).filter((a:any)=>(!selected||a.id===selected)&&(!province||a.data.province===province)),agentIds=new Set(agents.map((a:any)=>a.id));
 const acs=(data?.accounts||[]).filter((a:any)=>agentIds.has(a.agentId));const records=(kind:string)=>(data?.[kind]||[]).filter((r:any)=>agentIds.has(r.data.agentId)&&(kind!=='orders'||!targetId.startsWith('order:')||r.id===targetId.slice(6)));const agentName=(id:string)=>data?.agents.find((a:any)=>a.id===id)?.data.name||'—';const productName=(id:string)=>data?.products?.find((p:any)=>p.id===id)?.name||id;
 const action=(mode:string,label:string,extra:any={},disabled=false)=>{const buyerId=extra.agentId||selected;if(buyerId&&data?.agents.find((a:any)=>a.id===buyerId)?.canOperate===false)return null;return <button type="button" className={representativeDashboard&&mode==='receipt'?'btn primary':'btn'} disabled={disabled} onClick={()=>begin(mode,extra)}>{label}</button>};
 async function send(path:string,body:any){const r=await dailyFormFetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),d=await r.json() as any;if(!r.ok)throw Error(d.error||'ثبت انجام نشد.');return d;}
 const paymentBuyer=data?.agents?.find((agent:any)=>agent.id===draft?.agentId);
 const assignedPaymentAccounts=!!paymentBuyer&&usesAssignedSalesAccounts(paymentBuyer.data.kind);
 const companyReceivingAccounts=data?.receivingAccounts||[];
 const paymentAccounts=assignedPaymentAccounts
  ?(paymentBuyer.data.receivingAccountIds||[]).map((id:string)=>companyReceivingAccounts.find((account:any)=>account.id===id)).filter(Boolean)
  :companyReceivingAccounts;
 const paymentAccountChoices=Object.fromEntries(paymentAccounts.map((account:any)=>[account.id,account.title+(account.number?' — '+account.number:'')]));
 if(draft?.paymentId&&draft.receivingAccountId&&!paymentAccountChoices[draft.receivingAccountId])paymentAccountChoices[draft.receivingAccountId]=(draft.bank||'حساب قبلی')+' (حساب ثبت‌شده روی پرداخت)';
 const newAssigned=assignedPaymentAccounts&&draft?.mode==='payment'&&draft.method==='bank'&&!draft.paymentId&&!roleBankTest;
 const paymentDestination=newAssigned
  ?(paymentAccounts.length===1?paymentAccounts[0].id:paymentAccounts.some((a:any)=>a.id===draft.receivingAccountId)?draft.receivingAccountId:'')
  :draft?.receivingAccountId||(!draft?.paymentId&&assignedPaymentAccounts?paymentAccounts[0]?.id:'')||'';
 const [destinationError,setDestinationError]=useState('');
 const [requestBusy,setRequestBusy]=useState(false);
 const [requestToken,setRequestToken]=useState<{buyer:string;id:string}>();
 async function refreshDestinations(){
  setRequestBusy(true);setDestinationError('');
  try{
   const r=await fetch(salesApi,{cache:'no-store'}),next=await r.json() as any;
   const buyer=next.agents?.find((a:any)=>a.id===paymentBuyer.id);
   if(!r.ok||!buyer||!Array.isArray(next.receivingAccounts)||next.me!==data.me)throw Error();
   setData((old:any)=>old?.me===next.me?{...old,receivingAccounts:next.receivingAccounts,destinationPending:next.destinationPending,
    agents:old.agents.map((a:any)=>a.id===buyer.id?buyer:a)}:old);
   setRequestToken(undefined);setError('');
  }catch{setDestinationError('دریافت حساب‌های مقصد انجام نشد. دوباره تلاش کنید.')}
  finally{setRequestBusy(false)}
 }
 async function requestDestination(){
  if(requestBusy||busy)return;
  setRequestBusy(true);setDestinationError('');
  const agentId=paymentBuyer.id,id=requestToken&&requestToken.buyer===agentId?requestToken.id:crypto.randomUUID();
  setRequestToken({buyer:agentId,id});
  try{
   const reply=await send(salesApi,{id,mode:'destination_request',agentId,confirmed:true});
   if(!reply.saved)throw Error();
   setData((old:any)=>old?.me===data.me?{...old,destinationPending:true}:old);setRequestToken(undefined);setError('');
  }catch(e){setDestinationError('ثبت درخواست تأیید نشد. برای بررسی وضعیت، فهرست را تازه کنید.')}
  finally{setRequestBusy(false)}
 }
 const paymentAccount=paymentAccounts.find((account:any)=>account.id===paymentDestination);
 async function save(e:React.FormEvent){e.preventDefault();if(busy||!checkReady||receiptPhotoPending||partnerOrder&&(!quote||!orderCanQuote||quote.requestKey!==requestKey))return;setBusy(true);setError('');try{
  let {fileRequestId,isCheck:_isCheck,isCollateral:_isCollateral,checkVerification:_checkVerification,reviewPayment:_reviewPayment,originalReceived:_originalReceived,registryChecked:_registryChecked,...b}=draft;
  if(b.priceOfferId){delete b.offerCode;delete b.offerAmount}
  if(reviewingCheck&&b.approved)b.checkEvidence='both';
  if(enteringCheck&&!file&&!b.fileId)throw Error('تصویر چک را انتخاب کنید یا با دوربین بگیرید.');
  if(b.mode==='rep_application_create')b.submitForReview=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value!=='draft';
  if(b.mode==='payment'&&b.method==='bank'){
   if(assignedPaymentAccounts&&!b.paymentId&&(!paymentDestination||newAssigned&&(requestBusy||destinationError)))throw Error('حساب مقصد معتبر را انتخاب کنید.');
   b.receivingAccountId=paymentDestination;
  }
  if(b.mode==='agent'){const domains=data.canLinkServiceDomains||[];const canLink=domains.includes(b.serviceDomain||b.linkedServiceAgents?.[0]?.domain||domains[0]||'home')&&(!b.serviceRepresentation?(b.linkedServiceAgents||[]).every((a:any)=>domains.includes(a.domain)):true);b=representativeLinkPayload(b,'sales',canLink);}
  if(b.mode==='order'&&!quote){setQuote(await send('/api/sales/quote',{agentId:b.agentId,items:b.items,discountBps:b.discountBps,salesTerms:b.salesTerms,referrerId:b.referrerId,salesChannel:b.salesChannel}));setBusy(false);return;}
  if(b.mode==='order'){b.quoteHash=quote.quoteHash;if(rep){delete b.salesTerms;delete b.discountBps}}if(b.mode==='allocate')b.allocations=data.allocationPlans.find((p:any)=>p.creditId===b.creditId)?.allocations;if(b.mode==='invoice'){const o=data.orders.find((o:any)=>o.id===b.orderId);if(o?.data.productionTerms)b.installments=productionInstallments(o.data.amount,o.data.productionTerms.stages);else if(o?.data.salesTerms||o?.data.dispatchPaymentDays!==undefined)b.installments=termsPlan(o.data.amount,o.data.salesTerms||{cashBps:0,days:o.data.dispatchPaymentDays},data.today);}
  if(b.mode==='receipt'&&!data.roles.agent&&!b.receiptFileId){if(!file)throw Error('مستند دریافت این محموله را انتخاب کنید.');const fd=new FormData();fd.set('file',file);const q=new URLSearchParams({mission:b.missionId,purpose:b.result==='complete'?'receipt':'condition',requestId:fileRequestId,revision:String(b.revision)}),r=await dailyFormFetch('/api/transport/files?'+q,{method:'POST',body:fd}),d=await r.json() as any;if(!r.ok)throw Error(d.error);b.receiptFileId=d.id;b.revision=d.revision;setDraft((v:any)=>({...v,receiptFileId:d.id,revision:d.revision}));}
  if(b.mode!=='receipt'&&b.mode!=='agent'&&file&&!b.fileId){const fd=new FormData();fd.set('metadata',JSON.stringify({id:fileRequestId,agentId:b.agentId,title:reviewingCheck?'تصویر چک در بررسی مالی':enteringCheck?'تصویر چک':b.title||'رسید پرداخت',...((reviewingCheck||enteringCheck)&&file.type!=='application/pdf'?{checkImage:true}:{}),...(b.mode==='agency_contract'?{agencyContract:{number:b.number,start:b.start,end:b.end,previousId:b.previousId}}:{}),confirmed:true}));fd.set('file',file);const r=await dailyFormFetch('/api/sales/files',{method:'POST',body:fd}),d=await r.json() as any;if(!r.ok)throw Error(d.error);b.fileId=d.id;setDraft((v:any)=>({...v,fileId:d.id}));}
  let result:any;
  if(b.mode==='file'||b.mode==='agency_contract'){if(!b.fileId)throw Error('فایل انتخاب کنید.');result={saved:true};}
  else if(b.mode==='account'){result=await send('/api/sales/accounts',{id:b.id,agentId:b.agentId,revision:b.revision,name:b.name,username:b.username,password:b.password,confirmed:true});}
  else if(b.mode==='reserve'){result=await send('/api/fulfillment',{id:b.id,mode:'reserve',salesOrderId:b.orderId,productId:b.productId,count:b.count,notes:b.notes||''});}
  else if(b.mode==='receipt'){result=await send('/api/transport',{id:b.id,mode:'receipt',missionId:b.missionId,revision:b.revision,deviceIds:b.deviceIds,packages:b.packages,day:b.day,result:b.result,notes:b.notes,requestSource:b.requestSource,receiptFileId:b.receiptFileId,confirmed:true});}
  else result=await send(salesApi,b);
  if(b.mode==='agent'&&file){const fd=new FormData();fd.set('metadata',JSON.stringify({id:fileRequestId,agentId:result.id||b.id,title:'پروانه کسب نماینده',confirmed:true}));fd.set('file',file);const uploaded=await dailyFormFetch('/api/sales/files',{method:'POST',body:fd}),fileResult=await uploaded.json() as any;if(!uploaded.ok)throw Error('پرونده نماینده ثبت شد اما بارگذاری پروانه کسب انجام نشد: '+(fileResult.error||'خطای فایل'));}
  if(result.automaticAccount?.mustChangePassword)setCredentials({username:result.automaticAccount.username,mobile:digits(b.mobile||''),name:b.contact||b.name});
  if(b.mode==='order'&&b.priceOfferId)refreshOffers(v=>v+1);
  if(b.mode==='order'&&rep){setOrderList('open');setOrderProduct('');setSearch('');setView('orders');}
  setDraft(null);setQuote(null);setFile(null);
  if(b.mode==='consumer_create'){
   await load();setSelected(result.id);setMessage('مصرف‌کننده ثبت شد. محصول را برای پیش‌فاکتور انتخاب کنید.');
   if(data.officeConfigured){setDraft(null);setView('consumer_order');return}
   begin('order',{agentId:result.id,salesChannel:'home_consumer'});return;
  }
  if(b.mode==='order'&&b.salesChannel==='home_consumer'){setSelected(b.agentId);setView('orders');}
  if(b.mode==='rep_application_create'){
   setMessage(!b.submitForReview?'پیش‌نویس ذخیره شد. می‌توانید همین پرونده را تکمیل و ارسال کنید.':result.followupPending?'پرونده برای بررسی ثبت شد. در به‌روزرسانی بعدی در کارتابل مدیر فروش نمایش داده می‌شود.':'پرونده برای بررسی به مدیر فروش ارسال شد.');
  }else if(b.mode==='order'&&quote?.commitments?.some((l:any)=>l.quantity>0)){
   setMessage('روی تعهد قبلی رزرو شد · '+quote.commitments.filter((l:any)=>l.quantity>0).map((l:any)=>productName(l.productId)+' × '+n(l.quantity)+' ('+l.code+')').join('، ')+(quote.lines.length?' · بخش روز جداگانه وارد روند فروش شد.':' · فاکتور هنگام خروج صادر می‌شود.'));
  }else if(b.mode==='order'&&rep)setMessage('سفارش ثبت شد. وضعیت تحویل و اقدامات لازم را در سفارش‌های باز ببینید.');
  else setMessage(result.bankPaymentState==='cleared'?'واریز با گردش بانک تطبیق خورد و تأیید شد.':result.bankPaymentState==='review'?(result.followupPending?'واریز ثبت شد. ارجاع در به‌روزرسانی بعدی کارتابل انجام می‌شود.':'واریز ثبت شد و برای بررسی به حسابدار فروش ارجاع شد.'):result.bankPaymentState==='pending'?'واریز ثبت شد و در انتظار تطبیق است.':result.followupPending?'ثبت شد؛ همگام‌سازی کارتابل در اجرای بعدی زمان‌بند انجام می‌شود.':'ثبت شد و سابقه عملیات محفوظ است.');
  window.dispatchEvent(new Event('nafasyar-tasks-changed'));await load();if(b.mode==='rep_application_create'&&(!b.submitForReview||!b.deferAssignment))onNavigate('sales','sales-view:profiles:'+b.id);
 }catch(e){if(draft?.mode==='order'&&(e as Error).message.includes('پیش‌فاکتور تغییر کرده')){setQuote(null);if(partnerOrder)retryPreview(v=>v+1);void load()}setError((e as Error).message)}finally{setBusy(false)}}
 function showBuyerFieldError(event:React.FormEvent<HTMLFormElement>){
  const field=event.target as HTMLInputElement|HTMLSelectElement;
  if(field!==event.currentTarget.querySelector('input:invalid, select:invalid, textarea:invalid'))return;
  const label=Array.from(field.labels?.[0]?.childNodes||[])
   .filter(node=>node.nodeType===3||node.nodeName==='SPAN')
   .map(node=>node.textContent).join('').trim();
  setError(label?'برای ارسال، «'+label+'» را کامل کنید.':'برای ارسال، فیلدهای الزامی را کامل کنید.');
 }
 const field=(key:string,label:string,required=true,numeric=false)=><label className="field" key={key}>{label}<NumberInput fieldKey={key} required={required} value={draft?.[key]??''} inputMode={numeric?'numeric':undefined} onChange={e=>change(key,numeric?digits(e.target.value):e.target.value)}/></label>;
 const number=(key:string,label:string,min=0,max=10000)=><label className="field">{label}<NumberInput fieldKey={key} type="number" required min={min} max={max} value={draft?.[key]??0} onChange={e=>change(key,Number(e.target.value))}/></label>;
 const pick=(key:string,label:string,items:Record<string,string>,required=true)=><label className="field">{label}<select required={required} value={draft?.[key]??''} onChange={e=>change(key,e.target.value)}><option value="">انتخاب کنید</option>{Object.entries(items).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>;
 const registryConfirmation=<label className="flow-check wide"><input required type="checkbox" checked={draft?.registryNotGuarantee===true} onChange={e=>change('registryNotGuarantee',e.target.checked)}/>بررسی کردم که در سامانه برای این چک «بابت ضمانت» ثبت نشده است.</label>;
 const check=(key:string,label:string)=><label className="flow-check"><input type="checkbox" checked={!!draft?.[key]} onChange={e=>change(key,e.target.checked)}/>{label}</label>;
 const solar=(key:string,label:string)=><SolarDate label={label} value={draft?.[key]||''} onChange={v=>change(key,v)}/>;
 const note=()=>field('notes','توضیح و دلیل تصمیم');
 const submission=(v:any)=>v?<span> · ثبت‌کننده: {v.actorName||v.actor} · {v.channel==='staff_entry'?'ثبت پرداخت توسط کارمند':v.onBehalf?'از طرف خریدار / '+(salesRequestChannels[v.channel]||v.channel)+(v.contactName?' / '+v.contactName:'')+' / '+date(v.day)+' / '+v.reference:'ثبت مستقیم نماینده'}</span>:null;
 const history=(r:any)=><IconDisclosure inline scope="sales-panel-details-a0dfa95df0" title={<> سابقه اقدامات </>}>{(r.data.history||[]).map((h:any,i:number)=><p key={i}>{date(h.at)} · {salesActions[h.mode]||h.mode} · {h.notes||'ثبت در سامانه'}{h.submission?submission(h.submission):<span> · {h.actorName||h.actor||'ثبت‌کننده قبلی'}</span>}</p>)}</IconDisclosure>;
 const setRow=(key:string,index:number,field:string,value:any)=>change(key,draft[key].map((r:any,i:number)=>i===index?{...r,[field]:value}:r));
 const files=(agentId:string)=>(data?.files||[]).filter((f:any)=>f.data.agentId===agentId);
 const finance=!!data?.roles.finance,staff=!!data?.roles.staff,rep=!!data?.roles.agent;
 const reportOnly=!!data?.roles.reportRead&&!data?.roles.manager&&!staff&&!finance&&!rep&&!data?.roles.warehouse;
 const writableAgents=(data?.agents||[]).filter((a:any)=>a.canOperate!==false);
 const consumers=writableAgents.filter((a:any)=>a.data.kind==='end_customer'&&a.data.active);
 const orderBuyer=data?.agents.find((a:any)=>a.id===draft?.agentId),orderDay=quote?.day||data?.today||localDay();
 const homeConsumerOrder=draft?.mode==='order'&&(draft.salesChannel==='home_consumer'||orderBuyer?.data.origin==='direct_consumer');
 const orderProducts=homeConsumerOrder?(data?.products||[]).filter((product:any)=>product.productionMode==='routine'&&product.status==='فعال'):data?.products||[];
 const basket=draft?.mode==='order'?draft.items||[]:[];
 const heldByOrder=new Map<string,number>();
 if(basket.length)for(const d of data?.deliveries||[])if(d.state==='reserved')heldByOrder.set(d.orderId,(heldByOrder.get(d.orderId)||0)+d.count);
 const split=commitmentSplit(orderBuyer?.id||'',basket,['representative','reseller'].includes(orderBuyer?.data.kind)?data?.cutovers||[]:[],data?.orders||[],heldByOrder);
 const onlyPrior=split.commitments.length>0&&!split.current.length;
 const orderResolution=resolveSalesOrderTemplates(data?.templates||[],orderBuyer?.data.kind||'',orderDay,(split.commitments.length?split.current:basket).map((i:any)=>i.productId)),orderTerms=orderResolution.terms,orderCanQuote=onlyPrior||orderResolution.state==='ready'||orderResolution.state==='missing'&&orderResolution.templates.length===0;
 const orderTermsPanel=orderResolution.state==='unselected'?<p className="notice wide">ابتدا خریدار و محصولات سفارش را انتخاب کنید؛ سپس شرایط مصوب همان کالاها نمایش داده می‌شود.</p>:orderResolution.state==='missing'?<p className="notice wide" role="alert">برای {orderResolution.missingProductIds.map(productName).join('، ')} الگوی فروش معتبر این نوع خریدار وجود ندارد؛ مدیر فروش شرایط همین کالاها را تعریف کند.{orderResolution.templates.length===0?' پیش‌فاکتور با قیمت مصوب موجود و بدون مذاکره الگو قابل بررسی است.':''}{orderBuyer?.data.kind==='branch'&&orderCanQuote?' تحویل شعبه امانی است؛ شرایط پرداخت فروش در این مرحله اعمال نمی‌شود.':''}</p>:orderResolution.state==='incompatible'?<p className="notice wide" role="alert">شرایط پرداخت کالاهای انتخاب‌شده یکسان نیست؛ کالاها را در پیش‌فاکتورهای جدا ثبت کنید.</p>:orderBuyer?.data.kind==='branch'?<p className="notice wide">تحویل شعبه امانی است؛ شرایط پرداخت فروش در این مرحله اعمال نمی‌شود.</p>:<section className="sales-order-terms wide" aria-label="شرایط پرداخت سفارش"><h3>شرایط پیش‌فرض پرداخت</h3><p>برای {orderBuyer?.data.name} ({pricingKinds[orderBuyer?.data.kind as keyof typeof pricingKinds]||orderBuyer?.data.kind}) · {orderResolution.templates.map(row=>productName(row.productId)).join('، ')}</p><p>شرایط مصوب: <bdi>{n(orderTerms.cashBps/100)}٪</bdi> نقد و تسویه باقیمانده تا <bdi>{n(salesPaymentDays(orderTerms,orderDay))}</bdi> روز.</p><p id="sales-order-payment-limit" className="sales-order-negotiation-limit">دامنه مجاز مذاکره: حداقل نقد <bdi>{n((orderTerms.minCashBps??0)/100)}٪</bdi> و حداکثر مهلت <bdi>{n(salesPaymentMaxDays(orderTerms,orderDay))}</bdi> روز.</p><div className="sales-order-terms-controls"><label className="field">سهم نقد پیشنهادی، درصد<NumberInput fieldKey="cashBps" type="number" min={0} max={100} step="0.01" value={(draft.salesTerms||orderTerms).cashBps/100} onChange={e=>change('salesTerms',{cashBps:Math.round(Number(e.target.value)*100),days:salesPaymentDays(draft.salesTerms||orderTerms,orderDay)})}/></label><label className="field">مهلت پیشنهادی تسویه باقیمانده، روز<NumberInput fieldKey="days" aria-describedby="sales-order-payment-limit" type="number" min={0} max={366} step="1" value={salesPaymentDays(draft.salesTerms||orderTerms,orderDay)} onChange={e=>change('salesTerms',{cashBps:(draft.salesTerms||orderTerms).cashBps,days:Number(e.target.value)})}/></label></div><p className="subtle">درخواست خارج از دامنه به مدیر فروش ارجاع می‌شود.</p></section>;
 const partnerOrder=rep&&draft?.mode==='order';
 const [previewError,setPreviewError]=useState('');
 const [attempt,retryPreview]=useState(0);
 // Notes and the buyer's reference are not pricing inputs. Reprice only the current basket.
 const requestKey=partnerOrder&&orderCanQuote&&draft.agentId&&draft.items.length&&draft.items.every((i:any)=>i.productId&&Number.isInteger(i.quantity)&&i.quantity>0&&i.quantity<=10000)
  ?JSON.stringify({agentId:draft.agentId,items:draft.items,referrerId:draft.referrerId,salesChannel:draft.salesChannel}):'';
 const draftId=partnerOrder?draft.id:'';
 useEffect(()=>{
  if(!draftId)return;
  setQuote(null);setPreviewError('');
  if(!requestKey)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const response=await fetch('/api/sales/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:requestKey,signal:controller.signal});
    const result:any=await response.json();
    if(!response.ok||!result.quoteHash)throw Error(result.error||'پیش‌فاکتور دریافت نشد.');
    if(!controller.signal.aborted)setQuote({...result,requestKey});
   }catch(e){if(!controller.signal.aborted)setPreviewError(e instanceof Error?e.message:'دریافت پیش‌فاکتور انجام نشد.')}
  },300);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[requestKey,draftId,attempt]);
 const currentQuote=partnerOrder&&requestKey&&quote?.requestKey===requestKey?quote:null;
 const pricing=partnerOrder?currentQuote:quote;
 const portions=pricing?pricing.commitments||[]:split.commitments;
 const agreementNotice=portions.length>0&&<section className="wide" aria-label="محاسبهٔ تعهد قبلی" style={{display:'block',gridColumn:'1 / -1',minWidth:0,padding:'12px 16px',background:'#eefaf4',border:'1px solid #a5d9bd',borderRadius:12,color:'#105641',overflowWrap:'anywhere',lineHeight:1.9}}>
  <strong>تحویل از تعهد قبلی</strong>
  {portions.map((part:any)=>{
   return <div key={part.orderId} style={{paddingBlock:6}}>
    <b>{productName(part.productId)} · <bdi>{part.code}</bdi></b>
    <div>کل {n(part.total)} · ارسال‌شده {n(part.sent)} · در رزرو {n(part.held)} · قابل درخواست {n(part.available)}</div>
    {part.quantity>0?<><div><b>{n(part.quantity)} دستگاه</b> × {money(part.unitPrice)} = <b>{money(part.net)}</b></div>
     <div>مهلت تسویه {part.termDays?n(part.termDays)+' روز از خروج محموله':'روز خروج'} · ماندهٔ آزاد بعد از ثبت {n(part.available-part.quantity)}</div></>:<div>تمام مانده در رزرو است. برای این تعهد، درخواست تازه با قیمت قبلی ثبت نمی‌شود.</div>}
   </div>
  })}
  {portions.some((l:any)=>l.quantity>0)&&<div>با تأیید، این تعداد روی سفارش قبلی رزرو می‌شود. فاکتور هنگام خروج صادر می‌شود.</div>}
  {(pricing?.lines||split.current).length>0&&<p style={{borderTop:'1px solid #a5d9bd',margin:'8px 0 0',paddingTop:8}}><b>بخش با قیمت روز</b> · {(pricing?.lines||split.current).map((l:any)=>productName(l.productId)+' × '+n(l.quantity)).join('، ')}{pricing&&' · '+money(pricing.currentAmount)}</p>}
 </section>;
 if(demo)return <section className="panel"><div className="inside"><h2>فروش و نمایندگان</h2><p>برای تعریف نماینده و ثبت سفارش، به «اطلاعات شرکت» بروید. این بخش داده آزمایشی ساختگی ایجاد نمی‌کند.</p></div></section>;
 if(expoOnly)return <ExpoFollowup openLead={id=>onNavigate('sales','lead:'+id)}/>;
 if(!data)return <section className="panel"><div className="inside"><p role={error?'alert':'status'}>{error||'در حال دریافت پرتال فروش…'}</p><RefreshButton retry={!!error} className="btn" onRefresh={()=>load().catch(e=>setError(e.message))} /></div></section>;
 if(view==='expo'&&data.roles.leads)return <><button type="button" className="btn" onClick={()=>setView('home')}>بازگشت به فروش</button><ExpoFollowup openLead={id=>onNavigate('sales','lead:'+id)}/></>;
 if((directView==='consumer_order'||(!directView&&view==='consumer_order'))&&staff&&data.roles.homeSales&&!rep)
  return <section className="panel" dir="rtl" aria-label="فروش به مصرف‌کننده"><div className="inside">
   <h2>فروش به مصرف‌کننده</h2>
   <OfficeSales view="sell" consumers={consumers} catalog={data.products} refresh={load}/>
   {!targetId&&<button type="button" className="btn" onClick={()=>setView('home')}>بازگشت به فروش</button>}
  </div></section>;
 if(directView==='cutover'||(!targetId&&view==='cutover'))return <SalesCutover onOrder={id=>onNavigate('sales','order:'+id)} key={targetId} data={data} focus={targetId.slice('sales-view:cutover:'.length)} run={async (body,feedback)=>{
  if(feedback&&body.decision==='agree'&&data.roles.agent){
   const result=await sendCutover(salesApi,body,feedback);
   if(result.phase!=='sent')return result;
   setData((current:any)=>!current?.roles.agent?current:{...current,cutovers:current.cutovers.map((row:any)=>
    row.data.agentId===body.agentId&&row.revision===body.revision&&row.data.state==='buyer'
     ?{...row,revision:body.revision+1,updated:result.acceptedAt,data:{...row.data,state:'finance',acceptedAt:result.acceptedAt,stageSince:result.acceptedAt}}
     :row)});
   window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   return;
  }
  await send(salesApi,body);await load();window.dispatchEvent(new Event('nafasyar-tasks-changed'));
 }}/>;
 if(data.roles.manager&&targetId.startsWith('sales-view:profiles:')){
  const id=targetId.slice('sales-view:profiles:'.length);
  const record=[...(data.applications||[]),...data.agents].find(a=>a.id===id);
  if(record?.data.profileEnrollment?.state==='pending'){
   return <SalesEnrollmentReview key={id} initialId={id} onBack={()=>onNavigate('tasks')}/>;
  }
 }
 const reportsInvoices=acs.flatMap((a:any)=>a.invoices).filter((i:any)=>!i.data.openingId&&(!from||i.data.day>=from)&&(!to||i.data.day<=to));const reportsReturns=acs.flatMap((a:any)=>a.returns).filter((r:any)=>r.data.state==='credited'&&(!from||r.data.reviewedAt.slice(0,10)>=from)&&(!to||r.data.reviewedAt.slice(0,10)<=to));const reportsPayments=acs.flatMap((a:any)=>a.payments).filter((p:any)=>!p.data.openingId).flatMap((p:any)=>(p.data.financialEvents||[]).map((e:any)=>({...e,agentId:p.data.agentId}))).filter((e:any)=>(!from||e.day>=from)&&(!to||e.day<=to));
 const pipeline=(data.pipeline||[]).filter((p:any)=>agentIds.has(p.agentId)),tasks=(data.tasks||[]).filter((t:any)=>agentIds.has(t.agentId));
 const priceHistory=!rep&&(data.roles.manager||finance)&&['prices','terms'].includes(view)&&<section aria-label="سوابق قیمت‌ها"><h3>سوابق قیمت‌ها</h3>
 <p>قیمت مصوب بهای تمام‌شده اولویت دارد، سپس قیمت الگوی فروش و در نبود آن‌ها قیمت دستی قبلی استفاده می‌شود.</p>
 {data.roles.manager&&(data.templates||[]).filter((t:any)=>t.data.productPrices?.length).sort((a:any,b:any)=>String(b.created).localeCompare(String(a.created))).map((t:any)=><details key={t.id} className="notice">
 <summary>{t.data.title} · {pricingKinds[t.data.kind]} · نسخه {n(t.data.version||1)} · {date(t.data.effectiveFrom||t.created?.slice(0,10))}</summary>
 {t.data.productPrices.map((p:any)=><p key={p.productId}>{productName(p.productId)} · قیمت پایه هنگام ثبت {money(p.unitPrice)} · تخفیف {n((t.data.discountBps||0)/100)}٪</p>)}
 </details>)}
 {!data.prices.length&&(!data.roles.manager||!data.templates?.some((t:any)=>t.data.productPrices?.length))&&<p>سابقهٔ قیمتی ثبت نشده است.</p>}
 {data.prices.filter((p:any)=>!p.data.agentId||agentIds.has(p.data.agentId)).map((p:any)=><div data-pair-row={JSON.stringify(p.id)} className="notice" key={p.id}>{productName(p.data.productId)} · {p.data.agentId?agentName(p.data.agentId):p.data.kind?pricingKinds[p.data.kind]:'قیمت عمومی'}{p.data.pricingApprovalId&&' · مصوب بهای تمام‌شده'}{p.data.effectiveFrom&&' · شروع '+date(p.data.effectiveFrom)} · {money(p.data.unitPrice)} · {p.data.active?'فعال':'غیرفعال'} </div>)}
 </section>;
 const navigation=salesNavigation({...data,bankAccess}),group=salesViewGroup(view,reportOnly);
 const homeTool=data.roles.homeSales&&!data.roles.manager&&directView&&!rep;
 const toolTitle=homeTool&&view==='targets'?'اهداف و تخفیف پلکانی':homeTool&&view==='home'?'گزارش عملکرد فروش':(data.roles.manager||homeTool)&&directView&&!rep?[...navigation.main,...navigation.finance,...navigation.settings,...navigation.reports].find(([key])=>key===view)?.[1]:'';
 // These workspaces already render the name of the active tool.
 const ownHeading=toolTitle&&['terms','resources','assignments','opening','profiles','bank'].includes(view)||homeTool&&view==='leads';
 const buyerFilters=<> {!rep&&!(toolTitle&&view==='custody')&&!['leads','terms','bank','assignments','profiles'].includes(view)&&<div className="formgrid"><label className="field">{homeTool?'خریدار':'نماینده'}<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{homeTool?'همهٔ خریداران':'همه نمایندگان'}</option>{data.agents.map((a:any)=><option value={a.id} key={a.id}>{a.data.name}</option>)}</select></label>{!data.warehouseOnly&&<label className="field">استان<select value={province} onChange={e=>setProvince(e.target.value)}><option value="">همه استان‌ها</option>{Array.from(new Set<string>(data.agents.map((a:any)=>a.data.province))).map(p=><option key={p}>{p}</option>)}</select></label>}</div>}
 {!rep&&!['leads','terms','bank','assignments','profiles'].includes(view)&&!data.warehouseOnly&&selected&&<p className="notice">حساب شما: <b>{data.meName}</b> · پرونده انتخاب‌شده: <b>{agentName(selected)}</b>.{data.agents.find((a:any)=>a.id===selected)?.canOperate&&<> درخواست نماینده را از همین حساب ثبت کنید؛ ثبت‌کننده واقعی در سابقه می‌ماند.</>}</p>}
</>;
 const help=<IconDisclosure inline scope="sales-panel-details-b7a7225629" title={<> قواعد حساب، تخفیف و پیگیری </>} style={{marginTop:24}}>{data.help.map((h:string,i:number)=><p key={i}>{h}</p>)}</IconDisclosure>;
 const accountPage=<>{rep&&view==='account'&&acs.length>0&&<OperationalReport data={data} agents={agents} accounts={acs} view="buyer"/>} {!data.warehouseOnly&&view==='account'&&acs.map((a:any)=><article className={rep?'flow-card si-buyer-account':'flow-card'} key={a.agentId}><h3>{agentName(a.agentId)} · مانده خالص {money(a.balance)}</h3>{a.reconciliation&&<details><summary>مغایرت‌گیری فروش، بانک و دفتر · {a.reconciliation.gap!=='0'||a.reconciliation.bankGap!=='0'||a.reconciliation.mismatches||a.reconciliation.pending?'نیازمند بررسی':'تطبیق دارد'}</summary>
 <p>خالص حساب خریدار در دفتر قطعی {money(a.reconciliation.book)} · اختلاف با فروش {money(a.reconciliation.gap)}</p>
 <p>واریزی تطبیق‌شده بانک {money(a.reconciliation.bank)} · ثبت بانکی فروش {money(a.reconciliation.received)} · بانک در اسناد قطعی فروش {money(a.reconciliation.bankBook)}</p>
 <p>اختلاف بانک با دفتر {money(a.reconciliation.bankGap)} · ردیف نامنطبق {n(a.reconciliation.mismatches)}</p>
 <p>رویداد قطعی‌نشده {n(a.reconciliation.pending)} · خطای پردازش {n(a.reconciliation.exceptions)}</p>
 <small>خروج‌های در راه تا زمان تحویل مقصد و اسناد پیش‌نویس تا زمان قطعی شدن می‌توانند اختلاف ایجاد کنند.</small></details>}
 {staff&&action('payment','اعلام پرداخت یا چک',{agentId:a.agentId})}<p>اعتبار آزاد {money(a.credit)} · چک وصول‌نشده {money(a.uncollectedChecks)}</p>{a.securedCredit&&<p>سقف با ضمانت {money(a.securedCredit.ceiling)} · رزرو اعتبار {money(a.securedCredit.held)} · مانده قابل استفاده {money(a.securedCredit.available)}</p>}{a.invoices.map((i:any)=><div data-pair-row={JSON.stringify(i.id)} className="notice" key={i.id}><h4>فاکتور {i.data.reference} · {i.data.openingId?'مانده منتقل‌شده':'خرید ثبت‌شده'} · {date(i.data.day)}</h4><p>مبلغ {money(i.data.amount)} · مانده {money(i.remaining)}</p><div className="sales-table"><table><thead><tr><th>قسط</th><th>سررسید</th><th>تا موعد</th><th>مبلغ</th><th>تسویه</th><th>مانده</th></tr></thead><tbody>{i.installments.map((p:any)=><tr data-pair-row={JSON.stringify(p.id)} key={p.id}><td data-account-field="قسط">{p.dispatchDay?'خروج '+date(p.dispatchDay)+' · '+n((p.shipments||[]).reduce((sum:number,s:any)=>sum+s.deviceIds.length,0))+' دستگاه':p.due?p.id:'در انتظار خروج کالا'}</td><td data-account-field="سررسید">{date(p.due)}</td><td data-account-field="تا موعد">{!p.due?'مهلت شروع نشده':rial(p.remaining)===BigInt(0)?'تسویه':p.days<0?n(-p.days)+' روز تأخیر':p.days===0?'امروز':n(p.days)+' روز'}</td><td data-account-field="مبلغ">{money(p.amount)}</td><td data-account-field="تسویه">{money(p.paid)}</td><td data-account-field="مانده">{money(p.remaining)}</td></tr>)}</tbody></table></div></div>)}
 <IconSections scope="sales-panel-sections-ea95b411f6" items={[{key:"پرداخت‌ها و چک‌ها",title:"پرداخت‌ها و چک‌ها",content:<><h4>پرداخت‌ها و چک‌ها</h4>{a.payments.map((p:any)=><div data-pair-row={JSON.stringify(p.id)} className="notice" key={p.id}><p><b>{money(p.data.amount)}</b> · {p.data.method==='check'?'چک':p.data.method==='opening'?'اعتبار افتتاحیه':'پرداخت'} · {p.data.state==='check_collateral'&&p.data.checkPurpose==='collateral'?'ضمانت تأییدشده':salesStates[p.data.state]} · مرجع <bdi>{p.data.reference}</bdi> · {p.data.bank} · {date(p.data.day)}{p.data.method==='check'&&<> · سررسید چک {date(p.data.checkDue)}</>}</p>{p.data.disposition&&<p>درخواست {p.data.disposition.kind==='return'?'استرداد':'تبدیل به ضمانت'} · {p.data.disposition.state==='pending'?'در انتظار مالی':p.data.disposition.state==='approved'?'تأیید شد':'رد شد'} {p.data.disposition.reason}</p>}{p.data.financeCheckPhotoIds?.map((id:string)=><a key={id} className="link" href={'/api/sales/files?id='+encodeURIComponent(id)}>دریافت عکس بررسی مالی</a>)}{p.data.fileId&&<a className="link" href={'/api/sales/files?id='+encodeURIComponent(p.data.fileId)}>دریافت رسید</a>}<IconActions inline scope="sales-panel-actions-2dba701f75">{(rep||staff||finance)&&['pending','rejected'].includes(p.data.state)&&!p.data.openingId&&action('payment','اصلاح پرداخت',{...p.data,paymentId:p.id,revision:p.revision})}{finance&&p.data.state==='pending'&&action('payment_review',p.data.method==='check'?'بررسی دریافت چک':'تطبیق و بررسی',{agentId:a.agentId,paymentId:p.id,revision:p.revision,isCheck:p.data.method==='check',isCollateral:p.data.checkPurpose==='collateral',reviewPayment:p.data,originalReceived:!!p.data.checkVerification?.physical,registryChecked:!!p.data.checkVerification?.registry,registryNotGuarantee:!!p.data.checkVerification?.registryNotGuarantee,checkVerification:p.data.checkVerification,...(p.data.method==='bank'&&(p.data.receivingAccountId||!p.data.reference)?{requiresBank:true,approved:false}:{})})}{rep&&salesCheckPosition(p,a,data.today).canRequest&&action('check_disposition_request','درخواست استرداد یا تبدیل به ضمانت',{agentId:a.agentId,paymentId:p.id,revision:p.revision,disposition:'return'})}
 {finance&&p.data.state==='received'&&p.data.disposition?.state==='pending'&&action('check_disposition_review','رسیدگی به درخواست چک',{agentId:a.agentId,paymentId:p.id,revision:p.revision,disposition:p.data.disposition.kind,amount:p.data.amount,approved:true})}
 {finance&&p.data.method==='check'&&['received','cleared','check_collateral'].includes(p.data.state)&&action('check_status','وصول / برگشت چک',{agentId:a.agentId,paymentId:p.id,revision:p.revision,state:p.data.state==='received'?'cleared':'bounced'})}{finance&&p.data.state==='cleared'&&action('payment_reverse','برگشت ثبت مالی',{agentId:a.agentId,paymentId:p.id,revision:p.revision})}</IconActions>{history(p)}</div>)}</>},{key:"اعتبار قابل تخصیص",title:"اعتبار قابل تخصیص",content:<><h4>اعتبار قابل تخصیص</h4>{a.credits.filter((c:any)=>rial(c.available)>BigInt(0)).map((c:any)=><p className="notice" key={c.id}>{c.type==='sales_return'?'اعتبار برگشت کالا':c.data.reference} · {money(c.available)} {finance&&action('allocate','تخصیص به اقساط',{agentId:a.agentId,creditId:c.id,available:c.available,allocations:[{invoiceId:'',installmentId:'',amount:''}]})}</p>)}<IconDisclosure inline scope="sales-panel-details-fd13407495" title={<> سوابق تخصیص اعتبار </>}>{a.allocations.map((l:any)=><p key={l.id}>{date(l.created)} · {money(l.data.amount)} · فاکتور {a.invoices.find((i:any)=>i.id===l.data.invoiceId)?.data.reference} · قسط {l.data.installmentId}{!a.credits.some((c:any)=>c.id===l.data.creditId)&&' · پرداخت برگشت خورده؛ تخصیص در مانده اثر ندارد'}</p>)}</IconDisclosure></>}]}/></article>)}
</>;
 const performancePage=<> {!data.warehouseOnly&&view==='home'&&<>
 {(data.roles.manager||data.roles.homeSales)&&!rep&&<OperationalReport data={data} accounts={acs} agents={agents} view={data.roles.manager?'manager':'sales'}/>}
 <div className="stats">{[{t:'مانده بدهی فاکتورها',v:total(acs,a=>a.debt)},{t:'اعتبار تخصیص‌نیافته',v:total(acs,a=>a.credit)},{t:'بدهی سررسیدگذشته',v:total(acs,a=>a.overdue)},{t:'پرداخت در انتظار تأیید',v:total(acs,a=>a.pending)}].map(s=><div className="stat" key={s.t}><div><p>{s.t}</p><strong style={{fontSize:'1.2rem'}}>{money(s.v)}</strong></div></div>)}</div><p className="notice">مانده خالص فعلی: <b>{money(total(acs,a=>a.balance))}</b> · مبلغ منفی یعنی بستانکاری. اعتبار آزاد تا تخصیص مالی، سررسید یک فاکتور مشخص را تسویه نمی‌کند.</p>
 <h3>وضعیت جاری سفارش‌ها و پیگیری‌ها</h3><p>تحویل از محموله‌های واقعی محاسبه می‌شود. این گزارش و کارهای باز، به بازه گردش مالی محدود نیستند.</p><IconActions inline scope="sales-panel-actions-2f2e655e32">{Object.entries(salesPipelineStages).map(([key,label])=>{const rows=pipeline.filter((p:any)=>p.stage===key);return rows.length?<button data-pair-open="sales-panel:05ff57745233" data-pair-item={JSON.stringify([key])} className="btn" key={key} onClick={()=>{setStage(key);setSearch('');setView('orders')}}>{label}: {n(rows.length)}</button>:null})}<button data-pair-open="sales-panel:0ef0269e6123" className="btn" onClick={()=>{setStage('late');setSearch('');setView('orders')}}>تحویل عقب‌افتاده: {n(pipeline.filter((p:any)=>p.late).length)}</button></IconActions>
 <h3>{(data.roles.manager||data.roles.reportRead)?'کارهای باز تیم':'پیگیری‌های شما'}</h3><IconActions inline scope="sales-panel-actions-94a2ac8604"><span>باز: {n(tasks.length)} · عقب‌افتاده: {n(tasks.filter((t:any)=>t.late).length)}</span><button data-pair-open="sales-panel:57d8b2d37433" className="btn" onClick={()=>onNavigate('tasks')}>باز کردن کارتابل</button></IconActions>
 {(data.roles.manager||data.roles.reportRead)&&<div className="sales-table"><table><caption>بار کاری و تأخیر مسئولان</caption><thead><tr><th>مسئول</th><th>کار باز</th><th>عقب‌افتاده</th></tr></thead><tbody>{Array.from(new Set<string>(tasks.map((t:any)=>t.assignee))).map(id=>{const own=tasks.filter((t:any)=>t.assignee===id);return <tr key={id}><td>{own[0].assigneeName}</td><td>{n(own.length)}</td><td>{n(own.filter((t:any)=>t.late).length)}</td></tr>})}</tbody></table></div>}
 <div className="sales-table"><table><caption>پیگیری‌های باز به ترتیب مهلت</caption><thead><tr><th>کار / نماینده</th><th>مسئول</th><th>مهلت</th><th>وضعیت</th></tr></thead><tbody>{[...tasks].sort((a:any,b:any)=>a.due.localeCompare(b.due)).map((t:any)=><tr data-pair-row={JSON.stringify(t.id)} key={t.id}><td><button data-pair-open="sales-panel:51a5f7247986" className="link" onClick={()=>{setSelected(t.agentId);setProvince('');setView(t.title.includes('سررسید')||t.title.includes('پرداخت')||t.title.includes('چک')?'account':t.title.includes('تارگت')?(reportOnly?'periodic':'targets'):t.title.includes('برگشت')?'returns':t.title.includes('افتتاحیه')?(reportOnly?'account':'opening'):'orders');setStage('');setSearch('')}}>{t.title}</button></td><td>{t.assigneeName}</td><td>{date(t.due)}</td><td>{t.late?'از مهلت گذشته':t.state==='blocked'?'دارای مانع':'در پیگیری'}</td></tr>)}</tbody></table></div>{!tasks.length&&<p>پیگیری بازی در دسترسی و فیلتر فعلی نیست.</p>}
 {!rep&&<><div className="formgrid"><SolarDate label="گزارش گردش از تاریخ" value={from} onChange={setFrom}/><SolarDate label="تا تاریخ" value={to} onChange={setTo}/></div><p>بازه تاریخ فقط گردش فروش و وصول زیر را فیلتر می‌کند؛ مانده‌ها وضعیت جاری‌اند.</p></>}
 <div className="stats">{[{t:'فاکتورهای صادرشده',v:total(reportsInvoices,i=>i.data.amount)},{t:'خالص وصول پس از برگشت پرداخت',v:total(reportsPayments,p=>p.delta)},{t:'تخفیف ثبت‌شده',v:total(reportsInvoices,i=>i.data.discount)},{t:'برگشت تأییدشده',v:total(reportsReturns,r=>r.data.amount)}].map(s=><div className="stat" key={s.t}><div><p>{s.t}</p><b>{money(s.v)}</b></div></div>)}</div>
 {!rep&&<div className="sales-table"><table><caption>{homeTool?'فروش، وصول و ماندهٔ حساب خریداران':'گزارش نمایندگان و سنی مطالبات'}</caption><thead><tr><th>{homeTool?'خریدار / استان':'نماینده / استان'}</th><th>فروش بازه</th><th>وصول بازه</th><th>مانده فعلی</th><th>معوق</th></tr></thead><tbody>{agents.map((a:any)=>{const ac=acs.find((v:any)=>v.agentId===a.id);return <tr data-pair-row={JSON.stringify(a.id)} key={a.id}><td><button data-pair-open="sales-panel:2a365a802aa8" data-pair-item={JSON.stringify([a.id])} className="link" onClick={()=>{setSelected(a.id);setView('account')}}>{a.data.name}</button><small>{a.data.province}</small></td><td>{money(total(reportsInvoices.filter((i:any)=>i.data.agentId===a.id),i=>i.data.amount))}</td><td>{money(total(reportsPayments.filter((p:any)=>p.agentId===a.id),p=>p.delta))}</td><td>{money(ac?.balance)}</td><td>{money(ac?.overdue)}</td></tr>})}</tbody></table></div>}
 {acs.filter((a:any)=>!homeTool||a.aging?.length).map((a:any)=><div className="flow-card" key={a.agentId}><h3>{homeTool?'مطالبات به تفکیک سررسید':'سنی مطالبات'} · {agentName(a.agentId)}</h3><div className="tools">{a.aging.map((b:any)=><span className="notice" key={b.label}>{b.label}: {money(b.amount)}</span>)}</div></div>)}
 <div className="sales-table"><table><caption>فروش بر حسب محصول در بازه انتخابی</caption><thead><tr><th>محصول</th><th>تعداد فاکتورشده</th><th>مبلغ فاکتور</th><th>برگشت</th></tr></thead><tbody>{data.products.map((p:any)=>{const ls=reportsInvoices.flatMap((i:any)=>i.data.lines).filter((l:any)=>l.productId===p.id),rs=reportsReturns.flatMap((r:any)=>r.data.lines).filter((l:any)=>l.productId===p.id);return ls.length||rs.length?<tr data-pair-row={JSON.stringify(p.id)} key={p.id}><td><ProductThumbnail productId={p.id} name={p.name}/>{p.name}</td><td>{n(ls.reduce((v:number,l:any)=>v+l.quantity,0))}</td><td>{money(total(ls,l=>l.net))}</td><td>{money(total(rs,l=>l.net))}</td></tr>:null})}</tbody></table></div>
 {!data.agents.length&&<p className="empty">برای شروع، مدیر فروش پرونده نماینده و قیمت محصولات را تعریف کند. سپس مالی سقف اعتبار و مهلت خرید را تعیین کند.</p>}
 </>}
</>;
 const custody=(buyerId:string)=>{
  const showLoans=!demo&&!roleBankTest&&(staff||data.roles.manager||rep)&&(view==='custody'||representativeDashboard);
  const items=(data.custody||[]).filter((row:any)=>row.data.agentId===buyerId&&(!showLoans||!row.data.managedLoan));
  const recall=(data.custodyRecalls||[]).find((row:any)=>row.agentId===buyerId);
  const buyer=data.agents.find((a:any)=>a.id===buyerId),open=items.some((row:any)=>!row.data.returnedDay);
  const canIssue=data.roles.manager&&buyer?.data.active&&['representative','reseller'].includes(buyer.data.kind||'representative');
  const label=rep?'کالاهای امانی من':'کالاهای امانی نماینده';
  return <section className="flow-card" aria-label={label}><h3>{label}</h3>
   {showLoans?<LoanDesk key={buyerId} agentId={buyerId} onSaved={load}/>:!demo&&!roleBankTest&&(staff||rep||data.roles.manager)&&<button type="button" className="btn" onClick={()=>onNavigate('sales','sales-view:custody:'+buyerId)}>گردش امانت</button>}
   {recall?.state==='open'&&<p className="notice">جمع‌آوری امانت‌ها در جریان است. درخواست {date(recall.requestedDay)} ثبت شد.</p>}
   {recall?.state==='completed'&&<p>جمع‌آوری امانت‌ها در {date(recall.closedDay)} کامل شد.</p>}
   {canIssue&&<div className="tools">
    {recall?.state==='open'?action('custody_cancel_recall','لغو درخواست جمع‌آوری',{agentId:buyerId,revision:buyer.revision}):<>
     {open&&action('custody_recall','شروع جمع‌آوری امانت‌ها',{agentId:buyerId,revision:buyer.revision})}
    </>}
   </div>}
   {!items.length?(showLoans?null:<p className="empty">کالای امانی ثبت نشده است.</p>):<div className="sales-table"><table><thead><tr><th>کالا و مشخصات</th><th>تحویل</th><th>وضعیت</th>{!rep&&<th>اقدام</th>}</tr></thead><tbody>{items.map((row:any)=>{
    const item=row.data,remaining=item.quantity-item.returnedQuantity;
    return <tr data-pair-row={JSON.stringify(row.id)} key={row.id}><td><strong>{item.name}</strong>{item.kind!=='pos'&&<div>{custodyKinds[item.kind]}</div>}<div>سریال <bdi>{item.serial||'—'}</bdi></div>{item.kind==='pos'&&<div>پایانه <bdi>{item.terminalCode}</bdi> · {item.bankName||'بانک ثبت نشده'} · {item.provider}</div>}</td>
     <td>{date(item.handedDay)} · {n(item.quantity)} عدد{item.issueReference&&<div>مرجع <bdi>{item.issueReference}</bdi></div>}</td>
     <td>{item.returnedDay?'برگشت کامل در '+date(item.returnedDay):n(remaining)+' عدد نزد نماینده'}{item.returns.length>0&&<details><summary>سوابق برگشت</summary>{item.returns.map((entry:any,index:number)=><p key={index}>{date(entry.day)} · {n(entry.quantity)} عدد · {custodyConditions[entry.condition]} · <bdi>{entry.reference}</bdi></p>)}</details>}</td>
     {!rep&&<td>{!item.returnedDay&&!item.managedLoan&&(item.kind==='pos'?finance:data.roles.manager)&&action('custody_return','ثبت دریافت امانت',{agentId:buyerId,custodyId:row.id,revision:row.revision,quantity:remaining,remaining,condition:'good'})}</td>}</tr>;
   })}</tbody></table></div>}
  </section>;
 };
 const representativeAccount=representativeDashboard?acs[0]:undefined;
 const representativeCredit=representativeAccount?.securedCredit;
 const totalCredit=representativeCredit?rial(representativeCredit.ceiling)+rial(representativeCredit.cashCredit):BigInt(0);
 const availableCredit=representativeCredit?rial(representativeCredit.available):BigInt(0);
 const netAvailableCredit=representativeCredit?rial(representativeCredit.netAvailable??representativeCredit.available):BigInt(0);
 const checkPayments=(representativeAccount?.payments||[]).filter((payment:any)=>payment.data.method==='check');
 const definiteCollections=total((representativeAccount?.payments||[]).filter((payment:any)=>payment.data.state==='cleared'&&!payment.data.openingId&&payment.data.method!=='opening'),payment=>payment.data.amount);
 const availablePercent=totalCredit>BigInt(0)?Math.min(100,Number(availableCredit*BigInt(10000)/totalCredit)/100):0;
 const netBalance=representativeAccount?rial(representativeAccount.balance):null;
 const hasReceivable=netBalance!==null&&netBalance<BigInt(0);
 const unpaidInstallment=(invoice:any)=>invoice?.installments?.filter((part:any)=>part.due&&rial(part.remaining)>BigInt(0)).sort((a:any,b:any)=>a.due.localeCompare(b.due))[0];
 const outstandingDue=representativeAccount?.invoices.flatMap((invoice:any)=>unpaidInstallment(invoice)||[]).sort((a:any,b:any)=>a.due.localeCompare(b.due))[0];
 const dueLabel=(part:any)=>part.days<0?n(-part.days)+' روز معوق':part.days===0?'امروز':n(part.days)+' روز مانده';
 const searchingPayments=paymentView==='history'&&!!(paymentDay||paymentAmount||paymentReference.trim());
 const referenceQuery=digits(paymentReference.trim()).toLowerCase();
 const isSystemConfirmed=(entry:any)=>entry.state==='cleared'&&!!entry.bankRowId;
 const sortedPayments=(representativeAccount?.payments||[]).filter((payment:any)=>paymentView==='history'
  ?isSystemConfirmed(payment.data)
  :['pending','received'].includes(payment.data.state)||payment.data.method==='bank'&&payment.data.state==='rejected'
 ).sort((a:any,b:any)=>(b.data.bankSettlementDay||b.data.day).localeCompare(a.data.bankSettlementDay||a.data.day)||b.created.localeCompare(a.created));
 const recentPayments=searchingPayments?sortedPayments.filter((payment:any)=>{
  const entry=payment.data;
  return (!paymentDay||entry.day===paymentDay||entry.bankSettlementDay===paymentDay)
   &&(!paymentAmount||entry.amount===paymentAmount)
   &&(!referenceQuery||[entry.reference,entry.bankEvidence?.bankId].some(value=>digits(String(value||'')).toLowerCase().includes(referenceQuery)));
 }):sortedPayments;
 const paymentOrigin=(payment:any)=>{
  const entry=payment.data;
  if(payment.isTerminalPayment)return 'پوز';
  if(entry.submission?.channel==='portal'&&entry.submission?.onBehalf===false)return 'اعلام نماینده';
  return entry.bankRowId?'گردش بانک':'';
 };
 const paymentReferenceLabel=(entry:any)=>entry.reference||entry.bankEvidence?.bankId||'';
 async function downloadPaymentHistory(){
  try{
   const XLSX=await import('xlsx');
   const book=XLSX.utils.book_new();
   const rows=recentPayments.map((payment:any)=>{
    const entry=payment.data,amount=String(entry.amount);
    return [date(entry.bankSettlementDay||entry.day),/^\d{1,15}$/.test(amount)?Number(amount):amount,String(paymentReferenceLabel(entry)),paymentOrigin(payment),'تأیید سیستمی'];
   });
   XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([
    ['تاریخ','مبلغ (ریال)','شماره پیگیری / شناسه','منبع','وضعیت'],
    ...rows,
   ]),'سوابق پرداخت');
   book.Workbook={Views:[{RTL:true}]};
   XLSX.writeFile(book,'سوابق پرداخت‌های نماینده.xlsx');
  }catch{setError('ساخت خروجی اکسل سوابق پرداخت انجام نشد.');}
 }
 const representativeTracking=rep&&(targetId==='rep-orders'||targetId==='rep-new-order'||representativeDashboard);
 const staffTracking=staff&&!rep&&view==='orders'&&(!targetId||targetId==='sales-view:orders'||targetId.startsWith('sales-view:profiles'));
 const openOrderList=representativeTracking||staffTracking;
 const orders=[...records('orders')].sort((a:any,b:any)=>b.created.localeCompare(a.created)||a.id.localeCompare(b.id));
 const orderStages=new Map<string,string>(pipeline.map((progress:any)=>[progress.orderId,progress.stage]));
 const closedStages=new Set(['delivered','cancelled','rejected']);
 const productsInOrders=new Map<string,string>();
 if(openOrderList)for(const order of orders){
  for(const line of order.data.lines)productsInOrders.set(line.productId,line.name||productName(line.productId));
 }
 const partner=representativeTracking?representativeOrders(orders,acs,data.deliveries,orderProduct):null;
 const visibleOrders=partner?(orderList==='open'?partner.open:partner.history):orders.filter((order:any)=>{
  if(openOrderList){
   const closed=closedStages.has(orderStages.get(order.id)||order.data.state);
   if(closed!==(orderList==='history'))return false;
   const product=staffTracking?appliedOrderFilters.product:orderProduct;
   if(product&&!order.data.lines.some((line:any)=>line.productId===product))return false;
   if(staffTracking){
    const f=appliedOrderFilters,buyer=data.agents.find((a:any)=>a.id===order.data.agentId);
    const progress=orderStages.get(order.id);
    if(f.buyer&&f.buyer!==order.data.agentId||f.province&&f.province!==buyer?.data.province)return false;
    const selectedStage=f.stage||stage; if(selectedStage&&(selectedStage==='late'?!pipeline.some((row:any)=>row.orderId===order.id&&row.late):progress!==selectedStage))return false;
    const normalize=(value:string)=>value.toLowerCase().replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16)).replace(/ي/g,'ی').replace(/ك/g,'ک').trim();
    const fields=[order.data.code,buyer?.data.name,order.data.customerReference].filter(Boolean).map((x:string)=>normalize(x)).join(' ');
    return fields.includes(normalize(f.query));
   }
  }else if(stage&&!pipeline.some((progress:any)=>progress.orderId===order.id&&(stage==='late'?progress.late:progress.stage===stage)))return false;
  return (order.data.code+' '+agentName(order.data.agentId)+' '+(order.data.customerReference||'')).includes(search);
 });
 const filteredRequests=(data.partnerRequests||[]).filter((x:any)=>agentIds.has(x.data.agentId)&&(!targetId.startsWith('order:')||targetId.slice(6)===x.id)&&x.data.state!=='allocated'&&(!orderProduct||x.data.items.some((l:any)=>l.productId===orderProduct))&&(!search||[x.data.code,agentName(x.data.agentId),...x.data.items.map((l:any)=>productName(l.productId))].join(' ').includes(search)));
 const activeRequests=filteredRequests.filter((x:any)=>!['cancelled','expired'].includes(x.data.state));
 const pendingOrders=!openOrderList?filteredRequests:orderList==='open'?activeRequests:filteredRequests.filter((x:any)=>!activeRequests.includes(x));
 const representativeOrderToolbar=<div className="representative-order-toolbar">
  <div className="representative-order-tabs" role="group" aria-label="فهرست سفارش‌ها">
   <button data-pair-open="sales-panel:fff935fbb9cd" type="button" className={orderList==='open'?'btn primary':'btn'} aria-pressed={orderList==='open'} onClick={()=>setOrderList('open')}><ClipboardList size={16} aria-hidden="true"/>سفارش‌های باز{partner?' ('+n(new Set([...partner.open.map((o:any)=>o.data.requestId||o.id),...activeRequests.map((x:any)=>x.id)]).size)+')':''}</button>
   <button data-pair-open="sales-panel:fc92394bd154" type="button" className={orderList==='history'?'btn primary':'btn'} aria-pressed={orderList==='history'} onClick={()=>setOrderList('history')}><History size={16} aria-hidden="true"/>سوابق سفارش‌ها</button>
  </div>
  {!staffTracking&&<ProductSelect title="جست‌وجو بر اساس کالا" placeholder="همه کالاها" required={false} value={orderProduct} onChange={setOrderProduct} products={[...productsInOrders].sort((a,b)=>a[1].localeCompare(b[1],'fa')).map(([id,name])=>({id,name}))}/>}
  {staffTracking&&<form data-pair-open="sales-panel:e93f98579b19" className="sales-order-filters" onSubmit={event=>{event.preventDefault();setAppliedOrderFilters({...orderFilters})}}>
   <label className="field">نماینده یا خریدار<select value={orderFilters.buyer} onChange={event=>setOrderFilters({...orderFilters,buyer:event.target.value})}><option value="">همه نمایندگان</option>{data.agents.map((a:any)=><option key={a.id} value={a.id}>{a.data.name}</option>)}</select></label>
   <label className="field">استان<select value={orderFilters.province} onChange={event=>setOrderFilters({...orderFilters,province:event.target.value})}><option value="">همه استان‌ها</option>{Array.from(new Set<string>(data.agents.map((a:any)=>a.data.province).filter(Boolean))).map(name=><option key={name}>{name}</option>)}</select></label>
   <label className="field">مرحله سفارش<select value={orderFilters.stage} onChange={event=>setOrderFilters({...orderFilters,stage:event.target.value})}><option value="">همه مراحل</option>{Object.entries(salesPipelineStages).map(([key,label])=><option key={key} value={key}>{label}</option>)}<option value="late">تحویل عقب‌افتاده</option></select></label>
   <ProductSelect title="کالا" placeholder="همه کالاها" required={false} value={orderFilters.product} onChange={product=>setOrderFilters({...orderFilters,product})} products={[...productsInOrders].map(([id,name])=>({id,name}))}/>
   <label className="field">جست‌وجوی سفارش<input value={orderFilters.query} placeholder="شماره سفارش، نام خریدار یا مرجع سفارش" onChange={event=>setOrderFilters({...orderFilters,query:event.target.value})}/></label>
   <div className="tools"><button className="btn primary" type="submit"><Search size={16} aria-hidden="true"/> جستجو</button><button data-pair-open="sales-panel:a8fdbd3fa2c4" className="btn" type="button" onClick={()=>{setOrderFilters(emptyOrderFilters);setAppliedOrderFilters(emptyOrderFilters);setSelected('');setProvince('');setStage('');setSearch('')}}>پاک کردن فیلترها</button></div>
  </form>}
 </div>;
 const openBuyerOrders=(buyer:string)=>{
  const filters={...emptyOrderFilters,buyer};
  setSelected('');setProvince('');setStage('');setSearch('');setOrderList('open');
  setOrderFilters(filters);setAppliedOrderFilters(filters);setView('orders');
 };

 const agreementResults:Record<string,string>={
  allocated:'کالا رزرو شد و سفارش در انتظار تأیید مالی برای خروج است.',
  waiting:'سفارش در انتظار تأمین یا تخصیص سهمیه است.',
  choice:'بخشی از سفارش آماده است. خریدار باید نحوه ارسال را انتخاب کند.'
 };
 const flowPanel=<PartnerOrders data={data} requests={pendingOrders} run={async(body:any)=>{const response=await send(salesApi,body);if(body.decision!=='preview'){
  const code=pendingOrders.find((r:any)=>r.id===body.requestId)?.data.code;
  await load();
  setMessage(response.agreementState?'توافق سفارش '+code+' ثبت شد. '+agreementResults[response.agreementState]:'تغییرات ثبت شد.');window.dispatchEvent(new Event('nafasyar-tasks-changed'))}return response}}/>;
 const ordersPage=<>{!data.warehouseOnly&&view==='orders'&&<>{openOrderList?representativeOrderToolbar:
  <div className="sales-order-toolbar">
   <IconActions inline scope="sales-panel-actions-d9f7a81a09">{(rep||staff)&&action('order','سفارش جدید',{},!writableAgents.length)}<RefreshButton retry={!!error} className="btn" onRefresh={()=>load().catch(e=>setError(e.message))}/></IconActions>
   <div className="sales-order-filters">{buyerFilters}
    <label className="field">مرحله سفارش<select value={stage} onChange={e=>setStage(e.target.value)}><option value="">همه مراحل</option>{Object.entries(salesPipelineStages).map(([k,v])=><option key={k} value={k}>{v}</option>)}<option value="late">تحویل عقب‌افتاده</option></select></label>
    <label className="field">جست‌وجوی سفارش<NumberInput fieldKey="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   </div>
  </div>}
 {flowPanel}
 {partner&&orderList==='open'&&<div className="rep-open-overview" aria-live="polite">
  <span>سفارش باز<strong>{n(new Set([...partner.open.map((o:any)=>o.data.requestId||o.id),...activeRequests.map((x:any)=>x.id)]).size)}</strong></span>
  <span>مانده پرداخت فاکتورها<strong>{money(partner.balance)}</strong></span>
  <span>در انتظار تحویل<strong>{n(partner.remaining+pendingOrders.reduce((v:number,x:any)=>v+x.data.items.reduce((z:number,l:any)=>z+l.quantity,0),0))} دستگاه</strong></span>
 </div>}
 {!partner&&openOrderList&&visibleOrders.length>0&&<div className="representative-order-columns representative-order-column-labels" aria-hidden="true"><span>شماره سفارش</span><span>تاریخ</span><span>مبلغ</span><span>وضعیت</span>{representativeDashboard&&<span>وضعیت مالی</span>}<span/></div>}
 {visibleOrders.map((o:any)=>{const ds=data.deliveries.filter((s:any)=>s.orderId===o.id&&s.state!=='cancelled');const progress=pipeline.find((p:any)=>p.orderId===o.id);const invoice=(representativeAccount||acs.find((account:any)=>account.agentId===o.data.agentId))?.invoices.find((item:any)=>item.id===o.data.invoiceId);
 const item=partner?.byId.get(o.id);
 const due=unpaidInstallment(invoice);
 const dueTerm=due?Math.max(1,Math.round((Date.parse(due.due)-Date.parse(due.dispatchDay||invoice.data.day))/86400000)||1):1;
 const dueElapsed=due?Math.max(0,Math.min(dueTerm,dueTerm-due.days)):0;
 const batches=(representativeAccount||acs.find((a:any)=>a.agentId===o.data.agentId))?.invoices.filter((i:any)=>o.data.invoiceIds?.includes(i.id))||[];
 const financeSummary=o.data.invoiceOnDispatch?<span>مانده ارسال {n(o.data.lines.reduce((v:number,l:any)=>v+l.quantity,0)-o.data.invoicedQuantity)} دستگاه · مانده فاکتورها {money(batches.reduce((v:bigint,i:any)=>v+rial(i.remaining),BigInt(0)))}</span>:o.data.deliveryOnly?'انتقال مانده ارسال':invoice
  ?rial(invoice.remaining)>BigInt(0)?<><span>ماندهٔ فاکتور {money(invoice.remaining)}</span>{due&&<span className="sales-reward-progress representative-order-due" data-overdue={due.days<0}>
   <small>سررسید {date(due.due)} · {dueLabel(due)}</small>
   <progress max={dueTerm} value={dueElapsed} aria-label="مهلت پرداخت قسط" aria-valuetext={dueLabel(due)}/>
  </span>}</>:<span>تسویه‌شده</span>
  :!o.data.invoiceId&&!ds.some((shipment:any)=>['in_transit','delivered','consignment_received'].includes(shipment.state))&&!['cancelled','rejected'].includes(o.data.state)&&o.data.deliveryMode!=='consignment'?<span>فاکتور صادر نشده</span>:null;
 const linkedReturns=relatedReturns.filter(row=>row.invoiceId&&row.invoiceId===o.data.invoiceId||ds.some((shipment:any)=>shipment.deviceIds?.includes(row.deviceId)));
 const trackShipping=(rep||staff)&&!o.data.sample;
 const groups:any[][]=trackShipping?shipmentGroups(ds):ds.map((s:any)=>[s]);
 const moving=groups.filter(g=>g[0].transport&&g[0].state==='in_transit');
 const phase=trackShipping&&progress?.stage==='shipping'&&moving.length===1?shipmentLabel(moving[0][0]):'';
 const stageLabel=item&&item.quantity>0&&item.remaining===0&&!['cancelled','rejected'].includes(o.data.state)?'تحویل کامل':phase||salesPipelineStages[progress?.stage]||salesStates[o.data.state];
 const orderStopped=['cancelled','rejected'].includes(o.data.state);
 const heading=<h3>{o.data.code} · {agentName(o.data.agentId)}</h3>;
 const details=<>
  <p><strong>وضعیت سفارش</strong> {stageLabel}
   {o.data.deliveryMode==='consignment'&&<span className="badge">امانی شعبه</span>}
   {progress&&<> · {n(progress.daysSinceRequest)} روز از ثبت درخواست</>}
   {progress?.late&&<> · موعد تحویل گذشته است</>}
  </p>
  {trackShipping&&!orderStopped&&ds.length>0&&<OrderCounts rows={ds} quantity={o.data.lines.reduce((sum:number,line:any)=>sum+line.quantity,0)}/>}
  {o.data.invoiceOnDispatch?<><p>{o.data.partnerAllocation?'سفارش فروش':'تعهد انتقالی'} · {o.data.lines.map((l:any)=>productName(l.productId)+' · فی '+money(l.unitNet)).join('، ')} · ارسال‌شده {n(o.data.invoicedQuantity)} از {n(o.data.lines.reduce((v:number,l:any)=>v+l.quantity,0))} · {o.data.notes}</p>
  {batches.map((i:any)=><p key={i.id}>فاکتور {i.data.reference} · {date(i.data.day)} · {o.data.openingId&&i.data.lines?.map((l:any)=>productName(l.productId)+' × '+n(l.quantity)+' · ')}{money(i.data.amount)} · مانده {money(i.remaining)} · سررسید {date(i.installments[0].due)}</p>)}</>:o.data.deliveryOnly?<p>مانده ارسال از سیستم قبلی · شرایط تسویه {o.data.notes}</p>:<p>تاریخ ثبت {date(o.created)} · جمع خرید {money(o.data.amount)} · تخفیف {money(o.data.discount)}</p>}
  <p>مهلت توافق‌شدهٔ پرداخت {n(o.data.termDays)} روز{(o.data.invoiceOnDispatch||o.data.dispatchPaymentDays!==undefined)&&' از خروج هر محموله'}</p>
  <p>تاریخ اعلام‌شده برای تحویل {o.data.promisedDay?date(o.data.promisedDay):'هنوز اعلام نشده'}</p>{staff&&!o.data.invoiceOnDispatch&&!o.data.productionTerms&&!orderStopped&&o.data.deliveryMode!=='consignment'&&<WordProformaPreview key={o.id+':'+o.revision} orderId={o.id}/>}
  {invoice?.data.dispatchPaymentDays!==undefined&&<div className="sales-table">
   <table><caption>سررسید پرداخت به تفکیک ارسال</caption>
    <thead><tr><th>خروج کالا</th><th>سررسید</th><th>مبلغ</th><th>مانده</th></tr></thead>
    <tbody>{invoice.installments.map((part:any)=><tr data-pair-row={JSON.stringify(part.id)} key={part.id}>
     <td>{part.dispatchDay?<>{date(part.dispatchDay)} · {part.shipments.map((line:any)=>productName(line.productId)+' ('+n(line.deviceIds.length)+' دستگاه)').join('، ')}</>:part.due?'بخش نقدی':'هنوز ارسال نشده'}</td>
     <td>{part.due?date(part.due):'مهلت شروع نشده'}</td><td>{money(part.amount)}</td><td>{money(part.remaining)}</td>
    </tr>)}</tbody>
   </table>
  </div>}
  {o.data.progressNote&&<p>{o.data.progressNote}</p>}
  <div className="sales-table"><table>
   <thead><tr><th>کالا</th><th>تعداد سفارش</th><th>رزرو/ارسال</th><th>تحویل‌شده</th><th>باقی‌مانده برای تحویل</th><th>قیمت واحد پس از تخفیف</th><th>اقدام</th></tr></thead>
   <tbody>{o.data.lines.map((line:any)=>{
    const shipments=ds.filter((shipment:any)=>shipment.productId===line.productId);
    const reserved=shipments.reduce((sum:number,shipment:any)=>sum+shipment.count,0);
    const delivered=shipments.filter((shipment:any)=>shipment.state==='delivered').reduce((sum:number,shipment:any)=>sum+shipment.count,0);
    const received=item?.lines.find(l=>l.productId===line.productId)?.delivered??(trackShipping?shipments.reduce((sum:number,s:any)=>sum+receivedUnits(s),0):delivered);
    return <tr key={line.productId}>
     <td><ProductThumbnail productId={line.productId} name={line.name||productName(line.productId)}/>{line.name||productName(line.productId)}</td><td>{n(line.quantity)}</td><td>{n(reserved)}</td><td>{n(received)}</td>
     <td>{orderStopped?'—':n(Math.max(0,line.quantity-received))}</td><td>{money(line.unitNet)}</td>
     <td>{staff&&o.data.state==='approved'&&reserved<line.quantity&&action('reserve','رزرو و حواله جزئی',{agentId:o.data.agentId,orderId:o.id,productId:line.productId,count:Math.min(100,line.quantity-reserved),remaining:line.quantity-reserved})}</td>
    </tr>;
   })}</tbody>
  </table></div>
 <IconActions inline scope="sales-panel-actions-a082117b88">{finance&&o.data.state==='credit_review'&&action('order_finance_review','بررسی بدهی معوق',{agentId:o.data.agentId,orderId:o.id,revision:o.revision,approved:true})}{o.data.securedPolicy&&o.data.salesReview&&<p>{o.data.salesReview}</p>}{staff&&data.roles.buildIntake&&['sales_approved','approved'].includes(o.data.state)&&o.data.lines.some((line:any)=>data.products.find((product:any)=>product.id===line.productId)?.productionMode==='project')&&<button data-pair-open="sales-panel:9aecbc6b8333" data-pair-item={JSON.stringify([o.id])} className="btn" onClick={()=>onNavigate('build-intake','order:'+o.id)}>مشخصات سفارش ساخت</button>}{staff&&o.data.state==='submitted'&&action('order_review','بررسی فروش',{agentId:o.data.agentId,orderId:o.id,revision:o.revision})}{(finance||data.roles.manager)&&o.data.state==='sales_approved'&&o.data.deliveryMode==='consignment'&&action('branch_release','تأیید ارسال امانی شعبه',{agentId:o.data.agentId,orderId:o.id,revision:o.revision})}{finance&&o.data.state==='sales_approved'&&o.data.deliveryMode!=='consignment'&&action('invoice',o.data.partnerAllocation?'تأیید مالی برای خروج':'تأیید مالی و فاکتور',{agentId:o.data.agentId,orderId:o.id,revision:o.revision,amount:o.data.amount,installments:[{due:plusDay(data.today,o.data.termDays),amount:o.data.amount}],creditException:false})}{staff&&['sales_approved','approved'].includes(o.data.state)&&action('order_progress','موعد و مرحله',{agentId:o.data.agentId,orderId:o.id,revision:o.revision,milestone:o.data.milestone,promisedDay:o.data.promisedDay})}{(rep||staff||finance)&&['submitted','sales_approved'].includes(o.data.state)&&action('order_cancel','لغو سفارش',{agentId:o.data.agentId,orderId:o.id,revision:o.revision})}{staff&&!o.data.sample&&o.data.state==='approved'&&<button data-pair-open="sales-panel:7c38fb02ecc4" className="btn" onClick={()=>onNavigate('fulfillment')}>انبار و ارسال</button>}</IconActions>
 {groups.map(group=>{const s=group[0];return <div data-pair-row={JSON.stringify(s.id)} className={trackShipping&&s.transport?'notice shipment-card':'notice'} key={s.id}>{trackShipping&&s.transport?<ShipmentProgress group={group} productName={productName} internal={staff&&!rep&&data.roles.homeSales} asOf={data.progressAsOf}/>:<p>{productName(s.productId)} · {n(s.count)} دستگاه · {salesStates[s.state]}{s.transport&&<> · باربری: {s.transport.carrier||(s.transport.route==='direct'?'تحویل مستقیم':'ثبت نشده')} · بارنامه: <bdi>{s.transport.waybill||'ثبت نشده'}</bdi> · موعد حمل: {date(s.transport.due)}</>}</p>}{s.priorDispatch&&!demo&&!o.data.sample&&<PriorReceipt shipment={s} representative={rep} today={data.today} onSaved={load}/>}{(rep||staff)&&s.transport&&!s.transport.awaitingWaybill&&['carrier','offered'].includes(s.transport.state)&&action('receipt',representativeDashboard?'تأیید دریافت سریال‌ها':'تأیید دریافت / اعلام مغایرت',{agentId:o.data.agentId,missionId:s.transport.id,revision:s.transport.revision,items:s.transport.items,receivedDeviceIds:s.transport.receivedDeviceIds,deviceIds:[],packages:s.transport.packages,result:'complete',day:data.today})}{(rep||staff)&&s.transport&&!o.data.sample&&<div className="representative-order-links">
 {s.transport.waybillFileId&&<a className="btn" href={'/api/transport/files?mission='+encodeURIComponent(s.transport.id)+'&id='+encodeURIComponent(s.transport.waybillFileId)}>بارنامه</a>}
 <button data-pair-open="sales-panel:3bf3db9e8c5a" type="button" className="btn" onClick={()=>onNavigate('transport',s.transport.id)}>جزئیات ارسال</button>
 </div>}{s.transport?.receipt&&<p>نتیجه دریافت: {s.transport.receipt.result==='complete'?'کامل':s.transport.receipt.result==='shortage'?'کسری':'آسیب‌دیدگی'} · {s.transport.receipt.byName||s.transport.receipt.by}{submission(s.transport.receipt.submission)}{s.transport.receipt.fileId&&<a className="link" href={'/api/transport/files?mission='+encodeURIComponent(s.transport.id)+'&id='+encodeURIComponent(s.transport.receipt.fileId)}> · مستند دریافت</a>}</p>}</div>})}{representativeDashboard&&<div className="representative-order-links">
 {batches.filter((i:any)=>ds.some((x:any)=>x.invoiceId===i.id&&x.state==='delivered')).map((i:any)=><span key={i.id}>{action('return_request','مرجوعی فاکتور '+i.data.reference,{agentId:o.data.agentId,invoiceId:i.id})}</span>)}
 {o.data.invoiceId&&ds.some((shipment:any)=>shipment.state==='delivered'||shipment.transport?.receivedDeviceIds?.length)&&action('return_request','درخواست مرجوعی',{agentId:o.data.agentId,invoiceId:o.data.invoiceId})}
 {linkedReturns.map(row=><button data-pair-open="sales-panel:52dfe13ecbbf" data-pair-item={JSON.stringify([row.id])} key={row.id} type="button" className="btn" onClick={()=>onNavigate('sales-returns',row.id)}>مرجوعی {row.serial} · {row.status}</button>)}
 {returnsUnavailable&&<small role="status">مرجوعی‌های مرتبط فعلاً در دسترس نیستند.</small>}
 </div>}{history(o)}</>;
 return openOrderList
  ?<details className="representative-order-row" key={o.id}>
   {item?<summary className="rep-order-overview">
    <span className="rep-order-heading"><strong><bdi>{o.data.code}</bdi> · {o.data.lines.map((l:any)=>(l.name||productName(l.productId))+' × '+n(l.quantity)).join('، ')}</strong>
     <span className="representative-order-status" data-stage={item.outstanding!==null&&item.outstanding>0?'awaiting_receipt':progress?.stage}>
      {orderStopped?stageLabel:o.data.deliveryOnly?'مانده ارسال قبلی':item.outstanding===null?(o.data.invoiceId?'مانده نامشخص':o.data.deliveryMode==='consignment'?'امانی':'فاکتور صادر نشده'):item.outstanding>0?'مانده پرداخت '+money(item.outstanding):'تسویه‌شده'}
     </span></span>
    <span className="rep-order-heading subtle"><span>{stageLabel} · {n(item.delivered)} از {n(item.quantity)} دستگاه تحویل شده</span>
      <span>{date(o.created)} · {o.data.deliveryOnly?'مانده ارسال':money(o.data.amount)}</span></span>
    {!orderStopped&&item.outstanding!==null&&item.outstanding>0&&<span className="rep-order-bars">
     <span className="sales-reward-progress"><span className="sales-reward-progress-label"><strong>مبلغ پرداخت‌شده</strong><span>{n(item.percent)}٪</span></span>
      <progress max={100} value={item.percent} aria-label="درصد پرداخت فاکتور"/><small>{money(item.paid)} از {money(item.amount)}</small></span>
     {item.due?<span className="sales-reward-progress representative-order-due" data-overdue={item.due.days<0}>
      <span className="sales-reward-progress-label"><strong>مهلت پرداخت قسط</strong><span>{dueLabel(item.due)}</span></span>
      <progress max={item.term} value={item.elapsed} aria-label="مهلت پرداخت قسط" aria-valuetext={dueLabel(item.due)}/>
      <small>{n(item.elapsed)} روز از {n(item.term)} روز گذشته · سررسید {date(item.due.due!)}</small></span>:<small>سررسید هنوز مشخص نشده است.</small>}
    </span>}
    <span className="rep-expand">شناسنامهٔ سفارش <span className="representative-order-chevron">‹</span></span>
   </summary>:<summary className="representative-order-columns"><strong>{o.data.code}{o.data.partNumber&&<small> · بخش {n(o.data.partNumber)}</small>}{staffTracking&&<small> · {agentName(o.data.agentId)}</small>}</strong><span>{date(o.created)}</span><span>{o.data.deliveryOnly?'مانده ارسال':money(o.data.amount)}</span><span className="representative-order-status" data-stage={progress?.stage}>{stageLabel}</span>{representativeDashboard&&<span className="representative-order-finance">{financeSummary}</span>}<span aria-hidden="true" className="representative-order-chevron">‹</span></summary>}
   <div className="representative-order-detail"><h3>شناسنامهٔ سفارش</h3>{details}</div>
  </details>
  :<article data-pair-row={JSON.stringify(o.id)} className="flow-card" key={o.id}>{heading}{details}</article>;
 })}{!visibleOrders.length&&!pendingOrders.length&&<p className="empty">{openOrderList&&!search&&!orderProduct&&!Object.values(appliedOrderFilters).some(Boolean)?(orderList==='open'?'سفارش بازی ندارید.':'سفارش بسته‌شده‌ای ندارید.'):'سفارشی مطابق فیلتر پیدا نشد.'}</p>}</>}
</>;
 const returnsPage=<> {(data.warehouseOnly||view==='returns')&&<>{!data.warehouseOnly&&(rep||staff)&&action('return_request','درخواست برگشت')}<button data-pair-open="sales-panel:4ceefa63b979" className="btn" onClick={()=>onNavigate('sales-returns')}>کارتابل مرجوعی دستگاه</button><p className="notice">برای هر سریال یک درخواست ثبت کنید. خدمات پس از فروش ابتدا درخواست را بررسی می‌کند.</p>{(data.warehouseOnly?data.returns:acs.flatMap((a:any)=>a.returns)).filter((r:any)=>agentIds.has(r.data.agentId)&&!r.data.workflowVersion).map((r:any)=><article data-pair-row={JSON.stringify(r.id)} className="flow-card" key={r.id}><h3>{agentName(r.data.agentId)} · {salesStates[r.data.state]}</h3><p>{r.data.serials.join('، ')} · {r.data.reason}</p>{!data.warehouseOnly&&<p>{money(r.data.amount)}</p>}<IconActions inline scope="sales-panel-actions-36a7e8c630">{data.roles.warehouse&&r.data.state==='requested'&&action('return_receive','ثبت دریافت فیزیکی',{agentId:r.data.agentId,returnId:r.id,revision:r.revision,physicallyReceived:false})}{finance&&['requested','returned'].includes(r.data.state)&&action('return_review',r.data.state==='returned'?'تأیید اعتبار برگشت':'رد درخواست برگشت',{agentId:r.data.agentId,returnId:r.id,revision:r.revision,approved:r.data.state==='returned'})}</IconActions>{!data.warehouseOnly&&history(r)}</article>)}</>}
</>;
 const openReportAgent=(id:string,section:string)=>{setSelected(id);setProvince('');setStage('');setSearch('');setView(section)};
 const openView=(next:string)=>{
  if(![...navigation.main,...navigation.finance,...navigation.settings,...navigation.reports].some(([key])=>key===next))return false;
  if(next==='consumer_order'){setSelected('');setDraft(null);setQuote(null);setFile(null);setError('');setView(next);return;}
  if(next==='new_order'||next==='new_payment'){
   if(!writableAgents.length){setError('ابتدا مدیر فروش از مسیر «فروش ← تنظیمات فروش ← تخصیص خریدار به کارشناس» یک خریدار موجود را به شما تخصیص دهد.');return false;}
   setView(next==='new_order'?'orders':'account');begin(next==='new_order'?'order':'payment');
  }else{setError('');if(['finance','settings','reports','terms'].includes(next)){setDraft(null);setQuote(null);setFile(null);}setView(next);}
 };

 if(directView==='calls'&&staff){
  const target=targetId.slice('sales-view:calls'.length+1);
  const sample=target.startsWith('sample:'),entry=sample?target.slice('sample:'.length):target;
  const isReferral=entry.startsWith('referral:');
  return <SalesCallsPanel key={targetId} buyer={isReferral?'':entry} referralId={isReferral?entry.slice('referral:'.length):''} company={!!entry&&!sample} onNavigate={onNavigate}/>;
 }
 if(representativeDashboard&&rep&&packageReceiptOpen)return <section className="panel" dir="rtl"><button data-pair-open="sales-panel:1510439feb5c" className="btn" onClick={()=>setPackageReceiptOpen(false)}>بازگشت به پنل فروش</button><ShippingPackageReceipt onSaved={()=>{void load();}}/></section>;
 function agencySections(a:any){
  const account=data.accounts.find((row:any)=>row.agentId===a.id);
  const documents=files(a.id);
  const contracts=documents.filter((f:any)=>f.data.agencyContract).sort((x:any,y:any)=>y.created.localeCompare(x.created)||y.id.localeCompare(x.id));
  const legacyContracts=documents.filter((f:any)=>!f.data.agencyContract&&/قرارداد|contract/i.test(f.data.title||''));
  const collateral=account?.payments.filter((row:any)=>row.data.checkPurpose==='collateral'||row.data.disposition?.kind==='collateral')||[];
  const credit=account?.securedCredit;
  const orders=data.orders.filter((row:any)=>row.data.agentId===a.id);
  const agencyReturns=account?.returns||[];
  const writable=a.canOperate!==false;
  const link=(f:any)=><a className="link" href={'/api/sales/files?id='+encodeURIComponent(f.id)}>{f.data.filename}</a>;
  return {
   identity:<><p>{[a.data.contact,a.data.mobile,a.data.phone,a.data.province,a.data.city,a.data.address].filter(Boolean).join(' · ')}</p>
    {a.data.linkedServiceAgents?.map((r:any)=><p key={r.id}>نمایندگی خدمات · {r.name}</p>)}
    {writable&&a.data.active&&(data.roles.manager||data.roles.homeSales)&&<SalesRepresentativeEnrollment agentId={a.id} onSaved={load}/>}
    {data.roles.manager&&action('agent','ویرایش پرونده',{...a.data,agentId:a.id,revision:a.revision})}
    {data.roles.manager&&accounts.filter(c=>c.agentId===a.id).map(c=><p key={c.id}>{c.name} · {c.status==='active'?'فعال':'غیرفعال'} {c.automaticAccount&&c.mustChangePassword&&<button type="button" className="btn" onClick={()=>setCredentials({username:c.username,mobile:a.data.contactMobileChanged?'':a.data.mobile,name:c.name,changed:a.data.contactMobileChanged})}>اطلاعات ورود اولیه</button>}</p>)}
    {(rep||staff||finance)&&action('file','افزودن مدرک',{agentId:a.id})}{documents.filter((f:any)=>!f.data.agencyContract).map((f:any)=><p key={f.id}>{f.data.title} · {link(f)}</p>)}{custody(a.id)}</>,
   contract:<section className="sales-partner-section"><h4>{['representative','reseller'].includes(a.data.kind||'representative')?'قرارداد نمایندگی':'قرارداد و مدارک'}</h4>{a.data.contractRef&&<p>مرجع قرارداد قبلی · {a.data.contractRef}</p>}
    {contracts.map((f:any)=><article key={f.id}><strong>{f.data.agencyContract.number}</strong> · {f.data.agencyContract.end<data.today?'پایان‌یافته':f.data.agencyContract.start>data.today?'شروع در آینده':'معتبر'}<p>{date(f.data.agencyContract.start)} تا {date(f.data.agencyContract.end)} · {link(f)}</p></article>)}
    {legacyContracts.map((f:any)=><p key={f.id}>{f.data.title} · {link(f)} · تاریخ قرارداد ثبت نشده است.</p>)}
    {!contracts.length&&!legacyContracts.length&&<p>قراردادی با تاریخ و فایل ثبت نشده است.</p>}
    {!['representative','reseller'].includes(a.data.kind||'representative')&&<>
     {documents.filter((f:any)=>!f.data.agencyContract&&!legacyContracts.includes(f)).map((f:any)=><p key={f.id}>{f.data.title} · {link(f)}</p>)}
     {staff&&writable&&action('file','افزودن قرارداد / مدرک',{agentId:a.id,title:''})}
    </>}
    {staff&&writable&&a.data.active&&['representative','reseller'].includes(a.data.kind||'representative')&&action('agency_contract','ثبت و تمدید قرارداد',{agentId:a.id,title:'قرارداد نمایندگی',start:localDay(),previousId:contracts[0]?.id||''})}</section>,
   guarantees:<section className="sales-partner-section"><h4>{a.data.kind==='branch'?'ضمانت‌های شعبه':'ضمانت‌های نماینده'}</h4>
    {data.cutovers?.find((x:any)=>x.data.agentId===a.id&&x.data.state==='approved')?.data.guarantees?.map((g:any,i:number)=><p key={i}>تضمین انتقالی · {g.reference} · {money(g.amount)} · {g.kind==='check'?'تاریخ چک':'تا'} {date(g.until)} · {cutoverCountsForCredit(g,data.today)?'مؤثر در اعتبار':'خارج از اعتبار'}</p>)}{(staff||rep||finance)&&action('payment','ثبت چک ضمانت',{agentId:a.id,method:'check',checkPurpose:'collateral'})}
    {collateral.length?collateral.map((row:any)=><p key={row.id}><bdi>{row.data.reference}</bdi> · {money(row.data.amount)} · {salesStates[row.data.state]||row.data.state} · سررسید {date(row.data.checkDue)} {finance&&row.data.state==='pending'&&action('payment_review','بررسی ضمانت',{agentId:a.id,paymentId:row.id,revision:row.revision,isCheck:true,isCollateral:row.data.checkPurpose==='collateral',reviewPayment:row.data,originalReceived:!!row.data.checkVerification?.physical,registryChecked:!!row.data.checkVerification?.registry,registryNotGuarantee:!!row.data.checkVerification?.registryNotGuarantee,checkVerification:row.data.checkVerification})}</p>):<p>چک ضمانت جدیدی ثبت نشده است.</p>}</section>,
   credit:<section className="sales-partner-section"><h4>اعتبار خرید</h4>{credit?<dl className="sales-partner-metrics">{[['سقف ضمانت تأییدشده',credit.ceiling],['بدهی باز',credit.debt],['تعهد سفارش‌ها',credit.held],['وجه تخصیص‌نیافته',credit.cashCredit],['مانده قابل استفاده',credit.available]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>:<p>اطلاعات اعتبار دریافت نشده است.</p>}
    <p>سقف بدهی مصوب {money(a.data.creditLimit)} · مهلت خرید {n(a.data.termDays||0)} روز</p>{finance&&action('terms','ویرایش شرایط اعتباری',{agentId:a.id,revision:a.revision,creditLimit:a.data.creditLimit,termDays:a.data.termDays})}</section>,
   sales:<section className="sales-partner-section"><h4>فروش و مرجوعی</h4>{writable&&!rep&&(data.roles.manager||data.roles.homeSales)&&a.data.active&&a.data.kind!=='referrer'&&<button type="button" className="btn" onClick={()=>onNavigate('sales','sales-view:offers:'+a.id)}>پیشنهاد قیمت</button>}{writable&&(staff||rep)&&action('order','ثبت سفارش',{agentId:a.id,...(householdProfiles&&a.data.kind==='end_customer'?{salesChannel:'home_consumer'}:{})})}
    {orders.map((o:any)=><p key={o.id}>{date(o.created)} · {o.data.deliveryOnly?'مانده ارسال':money(o.data.amount)} · {salesStates[o.data.state]||o.data.state}</p>)}
    {!orders.length&&<p>سفارشی ثبت نشده است.</p>}<button className="btn" onClick={()=>openBuyerOrders(a.id)}>پیگیری سفارش‌ها</button>
    {(staff||rep)&&action('return_request','درخواست مرجوعی',{agentId:a.id})}{agencyReturns.map((row:any)=><button key={row.id} className="btn" onClick={()=>onNavigate('sales-returns',row.id)}>مرجوعی · {date(row.created)}</button>)}{!agencyReturns.length&&<p>مرجوعی ثبت نشده است.</p>}
    {staff&&<details><summary>پاداش فصلی و سالانه</summary><SalesRewards buyerId={a.id}/></details>}</section>,
   payments:<><BuyerFinancialProfile account={account} orders={orders} today={data.today} productName={productName} record={data.cutovers?.find((x:any)=>x.data.agentId===a.id)?.data}/><div className="tools">{!householdProfiles&&(rep||staff||finance)&&action('payment','اعلام پرداخت یا چک',{agentId:a.id})}<button type="button" className="btn" onClick={()=>onNavigate('sales','account:'+a.id)}>حساب و وضعیت چک‌ها</button></div></>
  };
 }
 const householdProfiles=view==='profiles'&&data.roles.homeSales&&!rep&&!data.warehouseOnly;
 const partnerDesk=directView==='profiles'&&householdProfiles;
 function renderProfile(a:any){
  const agency=['representative','reseller'].includes(a.data.kind||'representative');
  const sections=householdProfiles||agency?agencySections(a):undefined;
  const household=(original:React.ReactNode,commission?:Record<string,string>,referralPanel?:(tab:'payments'|'contacts'|'history')=>React.ReactNode)=>
   <HomeSalesPartner key={a.id} data={data} buyer={a} original={original} sections={sections!} commission={commission} referralPanel={referralPanel} begin={begin} navigate={onNavigate} track={()=>openBuyerOrders(a.id)} run={async body=>{
    await send(salesApi,body);await load();window.dispatchEvent(new Event('nafasyar-tasks-changed'));
   }}/>;
  const original=<SalesNetworkPanel sections={sections}
   renderReferral={householdProfiles&&a.data.kind==='referrer'?(commission,render)=>household(render(),commission,render):undefined} key={a.id+':'+a.revision} embedded selected={a.id} readOnly={a.canOperate===false} members={data.members||[]} onAssign={id=>{setSelected(id);setView('assignments')}} onChange={()=>void load().catch(e=>setError(e.message))} profileContent={agency?undefined:<>{!householdProfiles&&a.data.kind==='branch'&&a.data.active&&a.canOperate!==false&&agencySections(a).guarantees}{(data.roles.manager||data.roles.homeSales&&a.canOperate!==false)&&a.data.active&&<SalesRepresentativeEnrollment agentId={a.id} onSaved={load}/>}{staff&&!householdProfiles&&a.data.kind!=='referrer'&&<div className="tools"><button data-pair-open="sales-panel:10ba01026bcf" data-pair-item={JSON.stringify([a.id])} type="button" className="btn" onClick={()=>onNavigate('sales','account:'+a.id)}>حساب و وضعیت چک‌ها</button>{action('payment','اعلام پرداخت یا چک',{agentId:a.id})}</div>}<p>مسئول تماس: {a.data.contact||'ثبت نشده'}</p><p>موبایل: <bdi>{a.data.mobile||'ثبت نشده'}</bdi> · تلفن: <bdi>{a.data.phone||'ثبت نشده'}</bdi> · {a.data.province} / {a.data.city}</p><p>{a.data.address}</p>{a.data.linkedServiceAgents?.length>0&&<p>نمایندگی فروش و خدمات · پرونده خدمات: {a.data.linkedServiceAgents.map((r:any)=>r.name+' ('+(r.domain==='hospital'?'بیمارستانی':'خانگی')+')').join('؛ ')}</p>}<p>مرجع قرارداد: {a.data.contractRef||'ثبت نشده'}{a.data.kind!=='referrer'&&<> · سقف اعتبار: {money(a.data.creditLimit)} · مهلت خرید: {n(a.data.termDays)} روز</>}</p>{!rep&&<p>کارشناس فروش: {data.members.find((m:any)=>m.id===a.data.ownerId)?.name||'اعضای نقش فروش'} · مسئول مالی: {data.members.find((m:any)=>m.id===a.data.financeId)?.name||'اعضای نقش مالی فروش'} · مدیر پیگیری: {data.members.find((m:any)=>m.id===a.data.managerId)?.name||'مدیر فروش فعال موجود'}</p>}<IconActions inline scope="sales-panel-actions-2c83560e6b">{staff&&a.data.kind!=='referrer'&&<button data-pair-open="sales-panel:c1e3d54ce9d7" data-pair-item={JSON.stringify([a.id])} className="btn primary" onClick={()=>openBuyerOrders(a.id)}>سفارش‌های این خریدار</button>}{data.roles.manager&&action('agent','ویرایش پرونده',{...a.data,agentId:a.id,revision:a.revision})}{finance&&a.data.kind!=='referrer'&&action('terms','سقف و مهلت اعتباری',{agentId:a.id,revision:a.revision,creditLimit:a.data.creditLimit,termDays:a.data.termDays})}{data.roles.manager&&a.data.active&&!accounts.some(c=>c.agentId===a.id)&&action('account','ساخت حساب ورود',{agentId:a.id,revision:a.revision,name:a.data.contact})}{(rep||staff||finance)&&action('file','افزودن قرارداد / مدرک',{agentId:a.id,title:''})}</IconActions>{data.roles.manager&&accounts.filter(c=>c.agentId===a.id).map(c=><p key={c.id}>{c.automaticAccount&&c.mustChangePassword&&<button data-pair-open="sales-panel:e03d6a6f1737" type="button" className="btn" onClick={()=>setCredentials({username:c.username,mobile:a.data.contactMobileChanged?'':a.data.mobile,name:c.name,changed:a.data.contactMobileChanged})}>اطلاعات ورود اولیه / کپی</button>} حساب: <bdi>{c.username}</bdi> · {c.name} · {c.status==='active'?'فعال':'غیرفعال'} · مدیریت رمز و غیرفعال‌سازی در کاربران توسط مدیر سامانه</p>)}{files(a.id).map((f:any)=><p key={f.id}><a href={'/api/sales/files?id='+encodeURIComponent(f.id)}>{f.data.title} · {f.data.filename}</a></p>)}</>}/>;
  return householdProfiles&&a.data.kind!=='referrer'?household(original):original;
 }
 const buyerDirectory=<SalesBuyerDirectory showIdentity={householdProfiles} onBuyerChange={householdProfiles?setSelected:undefined} deferredRegistration={data.roles.homeSales} key={targetId} agents={[...data.agents,...(data.applications||[]),...(data.registrationDirectory||[]).map((entry:any)=>({id:entry.id,data:entry,directoryOnly:true}))]} members={data.members||[]} initialBuyerId={rep?data.agents[0]?.id:targetId.startsWith('sales-view:profiles:')?targetId.slice('sales-view:profiles:'.length):selected} createAction={<>{homeTool&&<RepresentativeIdentityPanel kind="sales" buttonLabel="مدارک و تاریخچهٔ هویتی نمایندگی"/>}{data.roles.homeSales&&<button type="button" className="btn primary" onClick={()=>begin('rep_application_create',{agentId:'',kind:''})}>ثبت خریدار جدید</button>}{data.roles.manager&&action('agent','تعریف خریدار / نماینده',{agentId:''})}</>} renderDossier={a=>a.type==='sales_rep_application'?<section><h3>{a.data.name}</h3><SalesRepresentativeEnrollment agentId={a.id} onSaved={load}/></section>:renderProfile(a)}/>;
 const checkPicture=(id:string,label:string)=>{
  const src='/api/sales/files?id='+encodeURIComponent(id);
  return <div key={id} className="wide"><a className="link" href={src}>دریافت {label}</a>
   <img alt={label} src={src+'&preview=1'} onError={e=>{e.currentTarget.hidden=true}} style={{width:'100%',maxHeight:280,objectFit:'contain'}}/></div>;
 };
 const salesDialog= <Dialog open={!!draft} onOpenChange={v=>{if(!busy&&!v){setDraft(null);setFile(null);setQuote(null)}}}><DialogContent className={draft?.mode==='payment'?'modal sm:max-w-2xl':'modal sm:max-w-4xl'}><DialogTitle style={{paddingRight:36}}>{reviewingCheck?'بررسی چک ضمانت':partnerOrder?'ثبت درخواست خرید':draft?.mode==='target'?'تعریف و انتشار تخفیف پلکانی':salesActions[draft?.mode]||({agency_contract:'ثبت و تمدید قرارداد نمایندگی',rep_application_create:'ثبت خریدار جدید',account:'ساخت حساب نماینده',reserve:'رزرو از موجودی واقعی انبار',receipt:'دریافت محموله',file:'مدرک نماینده'} as any)[draft?.mode]}</DialogTitle><DialogDescription>{draft?.mode==='rep_application_create'?'اطلاعات ناقص را می‌توانید به‌صورت پیش‌نویس ذخیره کنید.':'مبلغ‌ها ریال هستند. ثبت با نام حساب شما و همراه سابقه انجام می‌شود.'}</DialogDescription>{draft&&<form data-work-operation={draft?.id} onSubmit={save} data-daily-work-form={draft.mode==='rep_application_create'?dailyWorkFormKey('buyer',draft.id):undefined} onInvalid={draft.mode==='rep_application_create'?showBuyerFieldError:undefined}><fieldset disabled={busy} style={{border:0,padding:0}}><div className="formgrid">
 {draft.mode==='rep_application_create'&&<><RepresentativePartyFields value={draft} onChange={(partyType,partyNumber)=>setDraft((d:any)=>({...d,partyType,partyNumber}))}/>{pick('kind','نوع خریدار',partnerKinds)}{field('name','نام خریدار یا مجموعه')}{field('contact','نام مسئول تماس')}{field('nationalId','کد ملی')}<BuyerIdentityWarning fields={draft}/>{field('mobile','شماره همراه')}{field('address','نشانی',false)}<ProvinceCityFields province={draft.province} city={draft.city} onChange={(province,city)=>setDraft((d:any)=>({...d,province,city}))}/></>}
 {draft.mode==='agency_contract'&&<>{field('number','شماره قرارداد')}{solar('start','شروع قرارداد')}{solar('end','پایان قرارداد')}<label className="field">فایل قرارداد<input required type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label></>}
 {!partnerDesk&&!rep&&draft.mode==='payment'&&<BuyerSelect key={draft.id} value={draft.agentId||''} onChange={v=>change('agentId',v)} choices={writableAgents.filter((a:any)=>a.data.kind!=='referrer').map((a:any)=>({id:a.id,name:a.data.name,detail:[({representative:partnerKinds.representative,reseller:'عامل',branch:'شعبه',end_customer:'مصرف‌کننده نهایی'} as Record<string,string>)[a.data.kind||'representative'],a.data.city,a.data.active===false?'غیرفعال':''].filter(Boolean).join(' · ')}))}/>}
 {draft.priceOfferId&&<div className="notice wide" role="status">پیشنهاد {draft.offerCode} برای {agentName(draft.agentId)} · مبلغ پیشنهادی {money(draft.offerAmount)}. قیمت روز، اعتبار و تعهدات قبلی در سفارش دوباره بررسی می‌شود. قبل از تأیید، اقلام و مبلغ سفارش را تطبیق دهید.{quote&&quote.amount!==draft.offerAmount&&<strong> مبلغ سفارش با پیشنهاد متفاوت است.</strong>}</div>}
 {!partnerDesk&&!rep&&draft.mode==='order'&&!draft.priceOfferId&&(()=>{
   const buyers=homeConsumerOrder?consumers:homeTool?writableAgents.filter((a:any)=>a.data.kind!=='referrer'&&a.data.active!==false):writableAgents;
   if(data.roles.homeSales&&!data.roles.manager){
    return <BuyerSelect key={draft.id} value={draft.agentId||''} onChange={id=>change('agentId',id)}
     placeholder="جست‌وجوی شخص، شرکت، نام تجاری یا مسئول تماس" choices={buyers.map(orderBuyerChoice)}/>;
   }
   return pick('agentId','خریدار',Object.fromEntries(buyers.map((a:any)=>[a.id,a.data.name])),true);
 })()}
 {!partnerDesk&&!rep&&['return_request','target','opening'].includes(draft.mode)&&pick('agentId','خریدار',Object.fromEntries(writableAgents.map((a:any)=>[a.id,a.data.name])),true)}
 {!rep&&[...salesProxyModes.filter(m=>m!=='payment'),'receipt'].includes(draft.mode)&&<div className="flow-card wide" style={{gridColumn:'1 / -1',minWidth:0}}><h3>{homeTool&&!draft.agentId?'ابتدا خریدار را انتخاب کنید':'ثبت از طرف '+agentName(draft.agentId)}</h3><p>ثبت‌کننده: {data.meName}. {homeConsumerOrder?'روش و تاریخ درخواست مشتری را وارد کنید.':'اطلاعات درخواست واقعی و توافق نماینده را وارد کنید.'}</p><div className="formgrid"><label className="field">روش دریافت درخواست<select required value={draft.requestSource?.channel||''} onChange={e=>change('requestSource',{...draft.requestSource,channel:e.target.value})}>{Object.entries(salesRequestChannels).map(([k,v])=><option key={k} value={k}>{homeConsumerOrder&&k==='message'?'پیام مشتری':v}</option>)}</select></label>{draft.mode!=='order'&&<label className="field">نام شخص تماس‌گیرنده / تأییدکننده<NumberInput fieldKey={"contactName"} required maxLength={200} value={draft.requestSource?.contactName||''} onChange={e=>change('requestSource',{...draft.requestSource,contactName:e.target.value})}/></label>}<SolarDate label="تاریخ دریافت درخواست" value={draft.requestSource?.day||''} onChange={v=>change('requestSource',{...draft.requestSource,day:v})}/><label className="field wide">شماره نامه، مرجع پیام یا خلاصه تماس (اختیاری)<textarea placeholder="اگر شماره نامه یا پیام ندارید، می‌توانید خالی بگذارید." maxLength={1000} value={draft.requestSource?.reference||''} onChange={e=>change('requestSource',{...draft.requestSource,reference:e.target.value})}/></label></div></div>}
 {draft.mode==='consumer_create'&&<>{field('name','نام و نام خانوادگی مشتری')}{field('mobile','شماره همراه مشتری')}
  <ProvinceCityFields required cityRequired province={draft.province} city={draft.city} onChange={(province,city)=>setDraft((d:any)=>({...d,province,city}))}/>{field('address','نشانی تحویل')}</>}
 {draft.mode==='agent'&&<>{(!draft.agentId||!data.agents.find((a:any)=>a.id===draft.agentId)?.data.partyType)&&<RepresentativePartyFields optional={!!draft.agentId} value={draft} onChange={(partyType,partyNumber)=>setDraft((d:any)=>({...d,partyType,partyNumber}))}/>}{field('name','نام خریدار / نماینده / عامل / شعبه')}{pick('kind','نوع خریدار',{representative:partnerKinds.representative,reseller:'عامل فروش',branch:'شعبه',end_customer:'مصرف‌کننده نهایی',referrer:'عامل معرف / پورسانتی'})}{field('contact','نام مسئول تماس',false)}{!draft.agentId&&<>{field('nationalId','کد ملی')}{field('mobile','شماره موبایل (رمز اولیه)')}</>}{field('phone','شماره ثابت (اختیاری)',false)}{field('address','نشانی')}<ProvinceCityFields required={!!draft.serviceRepresentation&&!(draft.linkedServiceAgentId??draft.linkedServiceAgents?.find((a:any)=>a.domain===draft.serviceDomain)?.id)&&(data.canLinkServiceDomains||[]).includes(draft.serviceDomain||data.canLinkServiceDomains?.[0]||'home')} province={draft.province||''} city={draft.city||''} disabled={busy} onChange={(province,city)=>setDraft((d:any)=>({...d,province,city}))}/>{(['representative','reseller'].includes(draft.kind||'representative')||!!draft.linkedServiceAgents?.length)&&<RepresentativeLinksFields origin="sales" value={draft} onChange={setDraft} serviceDomains={data.canLinkServiceDomains||[]} serviceChoices={data.serviceAgentChoices||[]} disabled={busy}/>}{<label className="field wide">پروانه کسب (اختیاری)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}{check('active','پرونده فعال است')}<p className="notice wide">قیمت و شرایط فروش در این فرم ثبت نمی‌شود؛ الگوی همان کالا و نوع خریدار هنگام ثبت سفارش اعمال خواهد شد.</p></>}
 {draft.mode==='custody_return'&&<>{number('quantity','تعداد تحویل‌گرفته‌شده',1,draft.remaining)}{solar('day','تاریخ دریافت')}{pick('condition','وضعیت هنگام دریافت',custodyConditions)}{field('reference','شماره یا مرجع دریافت')}{field('notes','توضیح اختیاری',false)}</>}
 {['custody_recall','custody_cancel_recall'].includes(draft.mode)&&<><p className="wide">{draft.mode==='custody_recall'?'برای اقلام نزد نماینده، کار پیگیری در کارتابل مسئول ثبت می‌شود.':'اقلام ثبت‌شده همچنان در فهرست امانت‌های نماینده دیده می‌شوند.'}</p>{note()}</>}
 {draft.mode==='terms'&&<>{field('creditLimit','سقف بدهی مجاز، ریال',true,true)}{number('termDays','مهلت خرید، روز',0,365)}{note()}</>}
 {draft.mode==='target'&&<>{field('title','عنوان طرح تخفیف')}{solar('start','شروع دوره')}{solar('end','پایان دوره')}{pick('basis','مبنای محاسبه',{net:'مبلغ خالص فاکتور',units:'تعداد دستگاه'})}<div className="wide"><p>محصولات مشمول (بدون انتخاب: همه محصولات)</p>{data.products.map((p:any)=><label className="flow-check" key={p.id}><input type="checkbox" checked={draft.productIds.includes(p.id)} onChange={e=>change('productIds',e.target.checked?[...draft.productIds,p.id]:draft.productIds.filter((v:string)=>v!==p.id))}/>{p.name}</label>)}</div><div className="wide">{draft.tiers.map((t:any,i:number)=><div className="formgrid" key={i}><label className="field">آستانه {draft.basis==='units'?'تعداد':'ریال'}<NumberInput fieldKey={"threshold"} required inputMode="numeric" value={t.threshold} onChange={e=>setRow('tiers',i,'threshold',digits(e.target.value))}/></label><label className="field">درصد تخفیف<NumberInput fieldKey={"discountBps"} required type="number" min="0" max="90" step="0.01" value={t.discountBps/100} onChange={e=>setRow('tiers',i,'discountBps',Math.round(Number(e.target.value)*100))}/></label><button data-pair-open="sales-panel:961b83b8c009" className="btn" type="button" disabled={draft.tiers.length===1} onClick={()=>change('tiers',draft.tiers.filter((_:any,j:number)=>i!==j))}>حذف پلکان</button></div>)}<button data-pair-open="sales-panel:00aa9d493381" className="btn" type="button" onClick={()=>change('tiers',[...draft.tiers,{threshold:'',discountBps:100}])}>افزودن پلکان</button></div>{note()}</>}
 {partnerOrder&&<div className="rep-purchase wide">
  <div>
   {usesAssignedSalesAccounts(orderBuyer?.data.kind)?<RepresentativeCatalog key={draft.id}
    products={orderProducts} items={basket} quote={currentQuote} money={money}
    hasPrior={productId=>commitmentSplit(orderBuyer?.id||'',[{productId,quantity:1}],data?.cutovers||[],data?.orders||[],heldByOrder).commitments.length>0}
    onItems={items=>change('items',items)}/>:<>
   <h3>اقلام درخواست</h3>
   {draft.items.map((row:any,i:number)=>{
    const line=currentQuote?.lines.find((l:any)=>l.productId===row.productId);
    return <div key={i} className="rep-purchase-row">
     <ProductSelect value={row.productId} onChange={id=>setRow('items',i,'productId',id)}
      products={orderProducts.filter((p:any)=>(p.status==='فعال'||!p.status)&&!draft.items.some((l:any,j:number)=>i!==j&&l.productId===p.id))}/>
     <div>تعداد دستگاه<div className="rep-quantity" dir="ltr">
      <button type="button" className="btn" aria-label="کاهش تعداد" disabled={row.quantity<=1} onClick={()=>setRow('items',i,'quantity',Number(row.quantity)-1)}>−</button>
      <NumberInput fieldKey="quantity" type="number" aria-label={'تعداد دستگاه ردیف '+n(i+1)} required min={1} max={10000} value={row.quantity} onChange={e=>setRow('items',i,'quantity',e.target.value===''?'':Number(e.target.value))}/>
      <button type="button" className="btn" aria-label="افزایش تعداد" disabled={row.quantity>=10000} onClick={()=>setRow('items',i,'quantity',Number(row.quantity)+1)}>+</button>
     </div></div>
     {line&&<div className="wide"><p>{currentQuote.commitments&&'بخش روز · '+n(line.quantity)+' دستگاه · '}قیمت واحد پس از تخفیف {n(line.discountBps/100)}٪ · {money(line.unitNet)}</p><strong>{currentQuote.commitments?'جمع بخش روز':'جمع ردیف'} {money(line.net)}</strong></div>}
     {draft.items.length>1&&<button type="button" className="btn" onClick={()=>change('items',draft.items.filter((_:any,j:number)=>j!==i))}>حذف ردیف</button>}
    </div>;
   })}
   <button type="button" className="btn" disabled={draft.items.length>=30} onClick={()=>change('items',[...draft.items,{productId:'',quantity:1}])}>افزودن کالا</button>
   </>}
   <div className="formgrid">{field('customerReference','شماره درخواست (اختیاری)',false)}{field('notes','توضیح سفارش (اختیاری)',false)}</div>
   {agreementNotice}{!orderCanQuote&&orderTermsPanel}
   <p>مقصد ثبت‌شده · {currentQuote?.recipient?.address||orderBuyer?.data.address||'—'}</p>
  </div>
  <aside aria-live="polite">
   <h3>برآورد خرید</h3>
   {currentQuote?<><p>تعداد دستگاه · {n(basket.reduce((a:number,l:any)=>a+Number(l.quantity),0))}</p>
    <p>جمع قیمت پایه · {money(rial(currentQuote.amount)+rial(currentQuote.discount))}</p>
    <p>تخفیف · {money(currentQuote.discount)}</p>
    {rial(currentQuote.credit?.overdue)>BigInt(0)&&<p className="notice error" role="alert">بدهی معوق {money(currentQuote.credit.overdue)} · ثبت سفارش تا تأیید تسویه مسدود است.</p>}
    <strong className="rep-final">مبلغ برآوردی {money(currentQuote.amount)}</strong>
    {currentQuote.lines.length>0&&<p>{currentQuote.commitments&&'شرایط بخش روز · '}{currentQuote.salesTerms&&currentQuote.termDays?n(currentQuote.salesTerms.cashBps/100)+'٪ نقد · ':''}{currentQuote.termDays&&currentQuote.salesTerms?.cashBps!==10000?n(currentQuote.termDays)+' روز '+(currentQuote.dispatchPaymentDays!==undefined?'از خروج هر محموله':'از تاریخ فاکتور'):'پرداخت نقدی'}</p>}
    {currentQuote.quotas?.map((q:any,j:number)=>q&&<p key={j}>{currentQuote.lines[j].name} · سهمیه ماه {n(q.limit)} · مصرف {n(q.used)} · مانده {n(q.left)}</p>)}
   </>:requestKey?previewError?<div role="alert">{previewError} <button type="button" className="btn" onClick={()=>retryPreview(v=>v+1)}>تلاش دوباره</button></div>:'در حال محاسبه…':'محصول و تعداد را مشخص کنید.'}
   {(()=>{const credit=acs.find((a:any)=>a.agentId===draft.agentId)?.securedCredit;
    return credit&&<><details><summary>جزئیات اعتبار</summary><p>سقف ضمانت {money(credit.ceiling)} · بدهی باز {money(credit.debt)} · تعهد سفارش‌ها {money(credit.held)} · پرداخت تخصیص‌نیافته {money(credit.cashCredit)}</p></details>
     <p>مانده اعتبار · {money(credit.available)}</p>
     {currentQuote&&rial(currentQuote.currentAmount??currentQuote.amount)>rial(credit.available)&&<p className="notice">نیاز به پرداخت یا ضمانت تکمیلی {money(rial(currentQuote.currentAmount??currentQuote.amount)-rial(credit.available))}</p>}</>})()}
   <button type="submit" className="btn primary" disabled={!currentQuote||busy||rial(currentQuote.credit?.overdue)>BigInt(0)}>{busy?'در حال ارسال…':'ارسال درخواست خرید'}</button>
   <small>برای بخش در انتظار تأمین قیمت قطعی نیست و اعتبار مسدود نمی‌شود.</small>
  </aside>
 </div>}
 {!rep&&draft.mode==='order'&&<>{homeConsumerOrder&&!orderProducts.length&&<p className="notice" role="status">محصول فعال با نوع تولید روتین خانگی در فهرست ثبت نشده است.</p>}{(()=>{const credit=data.accounts.find((a:any)=>a.agentId===draft.agentId)?.securedCredit;return credit&&<p className="notice wide">سقف ضمانت {money(credit.ceiling)} · بدهی باز {money(credit.debt)} · تعهد سفارش‌ها {money(credit.held)} · پرداخت تأییدشدهٔ تخصیص‌نیافته {money(credit.cashCredit)} · مانده قابل استفاده {money(credit.available)}{quote&&rial(quote.currentAmount??quote.amount)>rial(credit.available)&&<> · مبلغ نیازمند پرداخت یا ضمانت تکمیلی {money(String(rial(quote.currentAmount??quote.amount)-rial(credit.available)))}</>}</p>;})()}{!rep&&!onlyPrior&&<SalesReferralFields kind={data.agents.find((a:any)=>a.id===draft.agentId)?.data.kind} value={draft.referrerId} choices={data.agents.filter((a:any)=>a.data.kind==='referrer'&&a.data.active).map((a:any)=>({id:a.id,name:a.data.name}))} disabled={busy} onChange={id=>change('referrerId',id||undefined)}/>}<div className="wide">{draft.items.map((l:any,i:number)=><div className="formgrid" key={i}><ProductSelect products={orderProducts} value={l.productId} onChange={id=>setRow('items',i,'productId',id)}/><label className="field">تعداد<NumberInput fieldKey={"quantity"} type="number" required min="1" max="10000" value={l.quantity} onChange={e=>setRow('items',i,'quantity',Number(e.target.value))}/></label><button data-pair-open="sales-panel:13a85949af6a" type="button" className="btn" disabled={draft.items.length===1} onClick={()=>change('items',draft.items.filter((_:any,j:number)=>i!==j))}>حذف ردیف</button></div>)}<button data-pair-open="sales-panel:f26ed047de50" type="button" className="btn" onClick={()=>change('items',[...draft.items,{productId:'',quantity:1}])}>افزودن کالا</button></div>{agreementNotice}{!onlyPrior&&orderTermsPanel}{!onlyPrior&&['representative','reseller'].includes(orderBuyer?.data.kind)&&<label className="field">تخفیف پیشنهادی درصد (اختیاری)<input type="number" min={0} max={90} step=".01" value={draft.discountBps==null?'':draft.discountBps/100} onChange={e=>change('discountBps',e.target.value===''?undefined:Math.round(Number(e.target.value)*100))}/></label>}{quote&&rial(quote.credit?.overdue)>BigInt(0)&&<p role="alert">ثبت سفارش تا تسویه بدهی معوق {money(quote.credit.overdue)} مسدود است.</p>}{field('customerReference','شماره درخواست نماینده',false)}{field('notes','توضیح سفارش',false)}{quote&&<div className="sales-order-terms wide" style={quote.commitments?{gridColumn:'1 / -1'}:undefined}><h3>پیش‌فاکتور قابل تأیید</h3>{quote.commitments&&quote.lines.length>0&&<strong>جزئیات بخش با قیمت روز</strong>}{quote.lines.map((l:any)=><p key={l.productId}><ProductThumbnail productId={l.productId} name={l.name}/>{l.name} × {n(l.quantity)} · واحد {money(l.unitNet)} · تخفیف {n(l.discountBps/100)}٪ · جمع {money(l.net)}</p>)}<p>جمع نهایی <b>{money(quote.amount)}</b> · تخفیف {money(quote.discount)}{new Set(quote.lines.map((l:any)=>l.discountBps)).size===1?' ('+n(quote.lines[0].discountBps/100)+'٪)':''}{quote.lines.length>0&&<> · مهلت پرداخت {quote.commitments&&'بخش روز '}{n(quote.termDays)} روز</>}</p>{quote.salesTerms&&<p>نقد {quote.salesTerms.cashBps/100}٪؛ باقیمانده {salesPaymentDays(quote.salesTerms,quote.day)} روز از تاریخ فاکتور. کنترل دامنه شرایط هنگام ثبت انجام می‌شود.</p>}{quote.referral&&<p>این سفارش با معرف پورسانتی است؛ نرخ قرارداد مصوب: {n(quote.referral.bps/100)}٪ از وصول خالص فروش. این مبلغ تخفیف خریدار نیست.</p>}<p>مقصد: {quote.recipient.address}</p><p>با تأیید، همین قیمت و شرایط ثبت می‌شود. زمان تحویل پس از بررسی شرکت اعلام خواهد شد.</p></div>}</>}
 {reviewingCheck&&<>
  <div className="notice wide">{data.agents.find((a:any)=>a.id===draft.agentId)?.data.name} · چک {draft.reviewPayment.reference} · {draft.reviewPayment.bank} · {money(draft.reviewPayment.amount)} · سررسید {date(draft.reviewPayment.checkDue)}</div>
  {draft.reviewPayment.fileId&&checkPicture(draft.reviewPayment.fileId,'پیوست اولیهٔ چک')}
  {draft.reviewPayment.financeCheckPhotoIds?.map((id:string)=>checkPicture(id,'عکس بررسی مالی'))}
  {draft.approved&&<><fieldset className="wide"><legend>۱. دریافت اصل چک</legend>
   {check('originalReceived','اصل همین چک را تحویل گرفتم.')}</fieldset>
   <fieldset className="wide"><legend>۲. بررسی در سامانه صیاد</legend>
   {check('registryChecked','ثبت یا انتقال همین چک را در سامانه بررسی و تأیید کردم.')}{registryConfirmation}</fieldset></>}
  {field('notes',draft.approved?'توضیح (اختیاری)':'دلیل رد درخواست',!draft.approved)}
 </>}
 {!reviewingCheck&&['order_review','order_finance_review','payment_review','opening_review'].includes(draft.mode)&&<>{draft.requiresBank?<p className="notice wide">وصول این واریز در تطبیق بانکی انجام می‌شود. <button data-pair-open="sales-panel:637fcffed813" type="button" className="btn" onClick={()=>{setDraft(null);onNavigate('sales-bank');}}>باز کردن تطبیق بانکی</button> ثبت از این فرم، درخواست را رد می‌کند.</p>:check('approved','تأیید می‌کنم (برداشتن علامت: رد درخواست)')}{draft.mode==='payment_review'&&draft.isCheck&&draft.approved&&pick('checkEvidence','مرحلهٔ بررسی چک',{...(!draft.checkVerification?.physical?{physical:'دریافت اصل چک'}:{}),...(!draft.checkVerification?.registry?{registry:'تأیید ثبت یا انتقال در سامانه'}:{})})}{draft.mode==='payment_review'&&draft.isCollateral&&draft.approved&&(draft.checkEvidence==='registry'||draft.checkVerification?.registry&&!draft.checkVerification.registryNotGuarantee)&&registryConfirmation}{note()}</>}
 {draft.mode==='branch_release'&&<><p className="notice wide">برای ارسال امانی شعبه، تضمین معتبر تأییدشده لازم است. ارسال به شعبه امانی فروش قطعی و فاکتور فروش ایجاد نمی‌کند؛ مالکیت دستگاه تا فروش نهایی برای شرکت می‌ماند.</p>{note()}</>}
 {draft.mode==='return_review'&&<><p className="notice wide">{draft.approved?'دریافت انبار ثبت شده است. تأیید، اعتبار برگشت را ایجاد می‌کند.':'این اقدام درخواست برگشت دریافت‌نشده را رد می‌کند.'}</p>{note()}</>}
 {['order_cancel','payment_reverse'].includes(draft.mode)&&<><p className="notice wide">{draft.mode==='payment_reverse'?'برگشت پرداخت، اثر همه تخصیص‌های این پرداخت را از مانده فاکتورها حذف می‌کند و بدهی دوباره باز می‌شود.':'سفارش پیش از صدور فاکتور لغو می‌شود.'}</p>{note()}</>}
 {draft.mode==='order_progress'&&<>{pick('milestone','مرحله',salesMilestones)}{solar('promisedDay','موعد جدید تحویل')}{note()}</>}
 {draft.mode==='invoice'&&data.orders.find((o:any)=>o.id===draft.orderId)?.data.partnerAllocation&&<p className="notice wide">تأیید مجوز خروج به ارزش {money(draft.amount)} · فاکتور و سررسید هر محموله هنگام تحویل فیزیکی به تدارکات ثبت می‌شود.</p>}
 {draft.mode==='invoice'&&!data.orders.find((o:any)=>o.id===draft.orderId)?.data.partnerAllocation&&<>{data.orders.find((o:any)=>o.id===draft.orderId)?.data.dispatchPaymentDays!==undefined?<p className="notice wide">سررسید ماندهٔ هر محموله از تاریخ ثبت خروج همان محموله محاسبه می‌شود.</p>:data.orders.find((o:any)=>o.id===draft.orderId)?.data.salesTerms&&<p className="notice wide">شرایط مصوب مدیر روی فاکتور اعمال می‌شود؛ تاریخ اقساط از امروز محاسبه می‌شود.</p>}{field('reference','شماره فاکتور / مرجع حسابداری')}<p className="notice wide">مبلغ فاکتور: {money(draft.amount)} · جمع اقساط باید دقیقاً همین مبلغ باشد.</p><div className="wide" hidden={data.orders.some((o:any)=>o.id===draft.orderId&&(o.data.salesTerms||o.data.dispatchPaymentDays!==undefined))}>{draft.installments.map((p:any,i:number)=><div className="formgrid" key={i}><SolarDate label={'سررسید قسط '+n(i+1)} value={p.due} onChange={v=>setRow('installments',i,'due',v)}/><label className="field">مبلغ، ریال<NumberInput fieldKey={"amount"} required value={p.amount} inputMode="numeric" onChange={e=>setRow('installments',i,'amount',digits(e.target.value))}/></label><button data-pair-open="sales-panel:a3ccbd1a2495" type="button" className="btn" disabled={draft.installments.length===1} onClick={()=>change('installments',draft.installments.filter((_:any,j:number)=>i!==j))}>حذف</button></div>)}<button data-pair-open="sales-panel:ff4507b7d4bd" type="button" className="btn" onClick={()=>change('installments',[...draft.installments,{due:data.today,amount:''}])}>افزودن قسط</button></div>{!data.orders.find((o:any)=>o.id===draft.orderId)?.data.securedPolicy&&<>{check('creditException','استثنای سقف اعتبار یا بدهی معوق را تأیید می‌کنم')}{draft.creditException&&field('exceptionReason','دلیل و مرجع اجازه استثنا')}</>}{field('notes','یادداشت مالی',false)}</>}
 {draft.mode==='payment'&&<>{draft.method==='check'&&pick('checkPurpose','کاربرد چک',{payment:'پرداخت فاکتور',collateral:'ضمانت اعتبار'})}{!roleBankTest&&draft.checkPurpose!=='collateral'&&<PaymentLink draft={draft} orders={data.orders} invoices={data.accounts.find((a:any)=>a.agentId===draft.agentId)?.invoices||[]} onChange={change}/>}{!roleBankTest&&pick('method','روش پرداخت',{bank:'واریز بانکی',cash:'نقد با رسید',check:'چک'})}{field('amount','مبلغ، ریال',true,true)}{solar('day','تاریخ پرداخت / تحویل چک')}{(draft.method==='check'||draft.method==='bank'&&!assignedPaymentAccounts&&!paymentDestination)&&field('bank','بانک')} {newAssigned?<DestinationPicker key={draft.id+paymentBuyer.id} accounts={paymentAccounts} value={paymentDestination}
   onChange={id=>{change('receivingAccountId',id);setError('')}} assigned={!!paymentBuyer.data.receivingAccountIds?.length}
   pending={rep&&data.destinationPending} error={destinationError} busy={busy||requestBusy}
   refresh={refreshDestinations} request={rep&&paymentBuyer.canOperate!==false&&paymentBuyer.data.active?requestDestination:undefined}/>
   :draft.method==='bank'&&<><label className="field">حساب مقصد شرکت<select required={Object.keys(paymentAccountChoices).length>0&&!draft.paymentId} value={paymentDestination} onChange={e=>change('receivingAccountId',e.target.value)}><option value="">انتخاب حساب مقصد</option>{Object.entries(paymentAccountChoices).map(([id,label])=><option key={id} value={id}>{String(label)}</option>)}</select></label>{paymentAccount&&<p className="notice wide"><strong>{paymentAccount.title}</strong>{paymentAccount.number&&<> · شماره حساب <bdi>{paymentAccount.number}</bdi></>}{paymentAccount.iban&&<> · شبا <bdi>{paymentAccount.iban}</bdi></>}{paymentAccount.cardNumber&&<> · شماره کارت <bdi>{paymentAccount.cardNumber}</bdi></>}</p>}{assignedPaymentAccounts&&!Object.keys(paymentAccountChoices).length&&!draft.paymentId&&<p className="notice wide">مالی هنوز حساب مقصدی برای این خریدار تخصیص نداده است.</p>}</>}{field('reference',draft.method==='check'?'شناسه چک':draft.method==='bank'?'کد رهگیری':'شماره رسید',draft.method!=='bank'||assignedPaymentAccounts)}{draft.method==='check'&&solar('checkDue','سررسید چک')}{field('notes','توضیح پرداخت',false)}{!roleBankTest&&files(draft.agentId).length>0&&<label className="field">انتخاب رسید قبلاً بارگذاری‌شده<select value={draft.fileId||''} onChange={e=>change('fileId',e.target.value)}><option value="">بارگذاری فایل جدید</option>{files(draft.agentId).map((f:any)=><option key={f.id} value={f.id}>{f.data.title} · {f.data.filename}</option>)}</select></label>}<p className="notice wide">اعلام پرداخت یا تحویل چک هنوز بدهی را کم نمی‌کند. واریز دارای حساب مقصد، تاریخ، مبلغ، کد رهگیری ثبت‌شده با گردش بانک کنترل می‌شود؛ تطبیق قطعی وصول و تخصیص به فاکتور را ثبت می‌کند. موارد مبهم برای بررسی مالی می‌ماند.</p></>}
 {!roleBankTest&&draft.mode==='payment'&&draft.method==='bank'&&!draft.fileId&&<fieldset className="field wide">
  <legend>عکس یا فایل رسید (اختیاری، تا ۱۰ مگابایت)</legend>
  <ReceiptAttachment onEditingChange={setReceiptEditing} key={draft.id} file={file} disabled={busy} allowPdf onChange={next=>{change('fileRequestId',crypto.randomUUID());setFile(next)}}/>
  {file&&<button data-pair-open="sales-panel:646ea864db0a" className="btn" type="button" onClick={()=>setFile(null)}>حذف پیوست</button>}
 </fieldset>}
 {!roleBankTest&&(enteringCheck||reviewingCheck)&&<>
  {draft.fileId&&checkPicture(draft.fileId,reviewingCheck?'عکس پیوست مالی':'تصویر چک')}
  {!draft.fileId&&<div className="wide">
   <ReceiptAttachment key={draft.id} subject={reviewingCheck?'تکمیلی چک':'چک'} cameraLabel="گرفتن عکس چک" pickerLabel={enteringCheck?'انتخاب عکس یا PDF از دستگاه':'انتخاب عکس از دستگاه'} file={file} required={enteringCheck} allowPdf={enteringCheck} disabled={busy} onEditingChange={setReceiptEditing} onChange={next=>{change('fileRequestId',crypto.randomUUID());setFile(next)}}/>
   {file&&<button type="button" className="btn" onClick={()=>setFile(null)}>حذف عکس انتخاب‌شده</button>}
  </div>}
 </>}
 {!roleBankTest&&(draft.mode==='file'||draft.mode==='payment'&&!enteringCheck&&draft.method!=='bank')&&!draft.fileId&&<>{draft.mode==='file'&&field('title','عنوان مدرک')}<label className="field">{draft.mode==='payment'?(draft.method==='check'?'تصویر چک':'رسید پرداخت'):'فایل خصوصی'} (حداکثر ۱۰ مگابایت){draft.mode==='payment'&&draft.method!=='check'?' — اختیاری':''}<input key={draft.fileRequestId} type="file" required={draft.mode==='payment'&&draft.method==='check'} onChange={e=>setFile(e.target.files?.[0]||null)}/></label></>}
 {draft.mode==='check_disposition_request'&&pick('disposition','نوع درخواست',{return:'استرداد چک',collateral:'تبدیل به ضمانت'})}
 {draft.mode==='check_disposition_review'&&<>{check('approved','تأیید درخواست')}{draft.approved&&draft.disposition==='collateral'&&registryConfirmation}{draft.approved&&draft.disposition==='collateral'&&field('amount','مبلغ تأییدشده ضمانت، ریال',true,true)}{note()}</>}
 {draft.mode==='check_status'&&<>{pick('state','نتیجه',{cleared:'وصول شد',bounced:'برگشت خورد'})}{note()}</>}
 {draft.mode==='allocate'&&<><p className="notice wide">تخصیص بر اساس قدیمی‌ترین خرید؛ برای وجه نقد خرید جدید، کسری معوق و چک برگشتی مقدم است.</p>{(data.allocationPlans.find((p:any)=>p.creditId===draft.creditId)?.allocations||[]).map((l:any)=><p key={l.invoiceId+':'+l.installmentId}>فاکتور {data.accounts.flatMap((a:any)=>a.invoices).find((i:any)=>i.id===l.invoiceId)?.data.reference} · قسط {l.installmentId} · {money(l.amount)}</p>)}{note()}</>}
 {draft.mode==='return_request'&&<>{pick('resolution','روش تسویه مرجوعی',{refund:'عودت وجه',replacement:'دستگاه جایگزین'})}{pick('invoiceId','فاکتور',Object.fromEntries((data.accounts.find((a:any)=>a.agentId===draft.agentId)?.invoices||[]).filter((i:any)=>!i.data.openingId).map((i:any)=>[i.id,i.data.reference])))}<div className="wide"><p>سریال‌های تحویل‌شده این فاکتور</p>{data.deliveries.filter((s:any)=>s.state==='delivered'&&s.orderId===(data.accounts.find((a:any)=>a.agentId===draft.agentId)?.invoices.find((i:any)=>i.id===draft.invoiceId)?.data.orderId)).flatMap((s:any)=>s.deviceIds.map((did:string)=><label key={did} className="flow-check"><input type="radio" name="returnSerial" required checked={(draft.deviceIds||[]).includes(did)} onChange={()=>change('deviceIds',[did])}/>{productName(s.productId)} · <bdi>{s.devices.find((v:any)=>v.id===did)?.serial||did}</bdi></label>))}</div>{note()}</>}
 {draft.mode==='return_receive'&&<>{field('receipt','شماره رسید انبار')}{check('physicallyReceived','همه سریال‌های این درخواست را فیزیکی دریافت و کنترل کردم')}{field('notes','وضعیت ظاهری و محل قرنطینه')}</>}
 {draft.mode==='opening'&&<>{field('source','نام سامانه / منبع قبلی')}{field('reference','شماره گزارش منبع')}{solar('asOf','تاریخ مبنا')}{field('expectedDebt','جمع بدهی باز در منبع، ریال',true,true)}{field('expectedCredit','جمع اعتبار در منبع، ریال',true,true)}<p className="notice wide">جمع ردیف‌های فعلی: بدهی {money(total(draft.items.filter((i:any)=>i.kind==='invoice'&&/^\d+$/.test(i.amount)),i=>i.amount))} · اعتبار {money(total(draft.items.filter((i:any)=>i.kind==='credit'&&/^\d+$/.test(i.amount)),i=>i.amount))}</p><div className="wide">{draft.items.map((l:any,i:number)=><div className="flow-card" key={i}><div className="formgrid"><label className="field">نوع<select value={l.kind} onChange={e=>setRow('items',i,'kind',e.target.value)}><option value="invoice">مانده قسط فاکتور</option><option value="credit">اعتبار / پیش‌پرداخت</option><option value="check">چک وصول‌نشده</option></select></label>{[['legacyId','شناسه یکتای ردیف قدیمی'],['reference','شماره فاکتور / رسید / چک'],['amount','مانده، ریال'],...(l.kind==='check'?[['bank','بانک']]:[])].map(([key,label])=><label className="field" key={key}>{label}<NumberInput fieldKey={key} required value={l[key]} onChange={e=>setRow('items',i,key,key==='amount'?digits(e.target.value):e.target.value)}/></label>)}<SolarDate label="تاریخ سند" value={l.day} onChange={v=>setRow('items',i,'day',v)}/>{l.kind!=='credit'&&<SolarDate label="سررسید" value={l.due} onChange={v=>setRow('items',i,'due',v)}/>}</div><button data-pair-open="sales-panel:43d4b5e6cff6" type="button" className="btn" disabled={draft.items.length===1} onClick={()=>change('items',draft.items.filter((_:any,j:number)=>i!==j))}>حذف ردیف</button></div>)}<button data-pair-open="sales-panel:a01145930414" type="button" className="btn" onClick={()=>change('items',[...draft.items,{kind:'invoice',legacyId:'',reference:'',amount:'',bank:'',day:data.today,due:data.today}])}>افزودن ردیف</button></div>{note()}</>}
 {draft.mode==='account'&&<>{field('name','نام کاربر')}{field('username','نام کاربری دلخواه')}<label className="field">رمز اولیه<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={draft.password||''} onChange={e=>change('password',e.target.value)}/></label><p className="notice wide">این حساب فقط اطلاعات همین نماینده را می‌بیند. رمز را فقط در این فرم وارد کنید؛ در گفتگو ثبت نکنید.</p></>}
 {draft.mode==='reserve'&&<><p className="notice wide">{productName(draft.productId)} · باقیمانده سفارش {n(draft.remaining)} دستگاه. سریال آزاد واقعی به ترتیب دریافت انبار رزرو می‌شود.</p>{number('count','تعداد این حواله',1,Math.min(100,draft.remaining))}{field('notes','توضیح حواله',false)}</>}
 {draft.mode==='receipt'&&<>{!rep&&<label className="field wide">مستند دریافت نماینده / مغایرت همین محموله (PDF یا تصویر، تا ۱۰ مگابایت)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" required={!draft.receiptFileId} onChange={e=>{setFile(e.target.files?.[0]||null);setDraft((d:any)=>({...d,receiptFileId:'',fileRequestId:crypto.randomUUID()}))}}/></label>}{draft.items?.length&&draft.items.every((item:any)=>item.deviceId)?<CartonSerials items={draft.items.filter((item:any)=>!draft.receivedDeviceIds?.includes(item.deviceId))} selected={draft.deviceIds} onChange={deviceIds=>setDraft((d:any)=>({...d,deviceIds,result:deviceIds.length===d.items.filter((item:any)=>!d.receivedDeviceIds?.includes(item.deviceId)).length?'complete':'shortage',receiptFileId:'',fileRequestId:crypto.randomUUID()}))}/>:number('packages','تعداد بسته دریافت‌شده',1,10000)}{solar('day','تاریخ دریافت')}{pick('result','نتیجه',{complete:'کامل و سالم',shortage:'کسری',damage:'آسیب‌دیدگی'})}{rep?field('notes','توضیح',false):note()}</>}
 </div>{error&&<p role="alert" className="notice error">{error}</p>}<div className="tools">{reviewingCheck&&<button className="btn" type="button" onClick={()=>change('approved',!draft.approved)}>{draft.approved?'رد درخواست':'بازگشت به بررسی'}</button>}{!partnerOrder&&<button type="submit" className="btn primary" disabled={!checkReady||busy||receiptPhotoPending||newAssigned&&(!paymentDestination||requestBusy||!!destinationError)||draft.mode==='order'&&(!orderCanQuote||rial(quote?.credit?.overdue)>BigInt(0))}>{busy?'در حال ثبت…':reviewingCheck?(draft.approved?'تأیید نهایی ضمانت':'ثبت رد درخواست'):draft.mode==='rep_application_create'?'ارسال به مدیر فروش':draft.mode==='order'&&!quote?'محاسبه و نمایش پیش‌فاکتور':'تأیید و ثبت'}</button>}{draft.mode==='rep_application_create'&&<button className="btn" type="submit" formNoValidate value="draft" disabled={busy||!draft.name?.trim()||!draft.kind}>ذخیره پیش‌نویس</button>}<button data-pair-open="sales-panel:089384ea34c2" type="button" className="btn" disabled={busy} onClick={()=>setDraft(null)}>انصراف</button></div></fieldset></form>}</DialogContent></Dialog>;
 const closeCredentials=()=>setCredentials(null);
 const credentialsDialog=credentials&&<Dialog open onOpenChange={open=>{if(!open)closeCredentials()}}>
  <DialogContent dir="rtl" className="modal sm:max-w-2xl">
   <DialogTitle style={{paddingInlineStart:28}}>اطلاعات ورود اولیه نماینده</DialogTitle>
   <DialogDescription>این اطلاعات را به‌صورت خصوصی به خود نماینده تحویل دهید.</DialogDescription>
   {credentials.changed?<p>موبایل تماس عوض شده است. رمز قبلی تغییر نکرده و موبایل جدید رمز ورود نیست. در صورت نیاز از مدیریت کاربران رمز را بازنشانی کنید.</p>:<RepresentativeCredentials credentials={credentials} onClose={closeCredentials} inDialog/>}
  </DialogContent>
 </Dialog>;
 if(view==='offers'&&staff&&!rep&&(data.roles.manager||data.roles.homeSales))return <section className="panel" dir="rtl">
  {error&&!draft&&<p role="alert" className="notice error">{error}</p>}
  {message&&<p role="status" className="notice">{message}</p>}
  <PriceOffers key={targetId} data={data} initial={targetId.startsWith('sales-view:offers:')?targetId.slice('sales-view:offers:'.length):''} refresh={offersVersion}
   send={send} reload={load} navigate={onNavigate} order={row=>begin('order',{priceOfferId:row.id,offerCode:row.data.code,offerAmount:row.data.amount,
    agentId:row.data.agentId,items:row.data.lines.map(({productId,quantity})=>({productId,quantity})),...(row.data.kind==='end_customer'?{salesChannel:'home_consumer'}:{})})}/>
  {!targetId&&<button type="button" className="btn" onClick={()=>setView('home')}>بازگشت به فروش</button>}{salesDialog}
 </section>;
 if(partnerDesk)return <section className="panel sales-portal" dir="rtl"><div className="inside">
  {error&&!draft&&<p role="alert" className="notice error">{error}</p>}
  {message&&<p role="status" className="notice">{message}</p>}
  {buyerDirectory}
 </div>{salesDialog}{credentialsDialog}</section>;
 return <ProgramWorkspace programId="sales" direct={!!targetId} title="فروش" status={<>{roleBankTest&&<p className="notice">واریز آزمایشی · دادهٔ جداگانه از حساب شرکت</p>}{error&&!draft&&<p className="notice error" role="alert">{error}</p>}{!data.warehouseOnly&&(staff||finance)&&!writableAgents.length&&<p className="notice" role="status">نقش فروش شما فعال است؛ برای ثبت فروش، مدیر فروش باید از مسیر «فروش ← تنظیمات فروش ← تخصیص خریدار به کارشناس» خریدار موجود را به شما تخصیص دهد. مجوز مشاهده گزارش به‌تنهایی اختیار ثبت در پرونده همکاران را نمی‌دهد.</p>}</>}><section className={representativeDashboard?'panel sales-portal representative-dashboard':'panel sales-portal'} dir="rtl">{representativeDashboard&&rep?<div className="rep-home-header"><div><span>{data.agents[0]?.data.name}</span><h2>{data.agents[0]?.data.kind==='reseller'?'پنل عامل فروش':'پنل نماینده فروش'}</h2></div><RepresentativeIdentityPanel key={salesApi+':'+data.agents[0]?.id} kind="sales" agentId={data.agents[0]?.id||''}/></div>:ownHeading?null:<div className="panelhead"><h2>{representativeDashboard?'پنل نماینده فروش':openOrderList?'پیگیری سفارش‌ها':view==='orders'?'سفارش‌ها':representativeEntry?.view==='account'?'حساب و اعتبار نماینده':representativeEntry?.view==='returns'?'مرجوعی دستگاه':rep?'پرتال نماینده فروش':toolTitle||'فروش و نمایندگان'}</h2></div>}<div className="inside">
 {(!toolTitle||view==='profiles')&&!homeTool&&!(rep&&representativeDashboard)&&(rep||data.roles.staff||data.roles.manager)&&<RepresentativeIdentityPanel key={salesApi+":"+(rep?data.agents[0]?.id||"":"staff")} kind="sales" agentId={rep?data.agents[0]?.id||"":""}/>}
 {rep&&(representativeDashboard||view==='account')&&data.cutovers?.length>0&&<button type="button" className="btn" onClick={()=>onNavigate('sales','sales-view:cutover')}>تطبیق سوابق من</button>}
 {representativeDashboard&&rep&&<>
 <div className="representative-dashboard-actions" role="group" aria-label="اقدام‌های اصلی نماینده">
  <button type="button" className="btn" disabled={!writableAgents.length} onClick={()=>begin('order')}><span className="rep-tool-icon"><ShoppingCart aria-hidden="true"/></span><span>ثبت درخواست خرید</span><small>انتخاب کالا و پیش‌فاکتور</small></button>
  <button type="button" className="btn" disabled={!writableAgents.length} onClick={()=>begin('payment',{agentId:writableAgents[0]?.id||''})}><span className="rep-tool-icon"><Wallet aria-hidden="true"/></span><span>ثبت پرداخت یا چک</span><small>اعلام واریز یا ثبت چک</small></button>
  <button data-pair-open="sales-panel:bd7c5f64c47c" type="button" className="btn" onClick={()=>setPackageReceiptOpen(true)}><span className="rep-tool-icon"><ScanLine aria-hidden="true"/></span><span>اسکن و دریافت بسته</span><small>بررسی و تأیید تحویل</small></button>
  <button data-pair-open="sales-panel:bec9af475de6" type="button" className="btn" onClick={()=>onNavigate('tasks')}><span className="rep-tool-icon"><ClipboardList aria-hidden="true"/></span><span>کارتابل</span><small>کارهای منتظر اقدام</small></button>
 </div>
 <div className="representative-account-strip">
  <dl>
   <div><dt>{hasReceivable?'مانده طلب':netBalance===BigInt(0)?'مانده حساب':'مانده بدهی'}</dt><dd>{netBalance===null?'—':money(hasReceivable?-netBalance:netBalance)}</dd></div>
   <div>
    <dt>اعتبار قابل استفاده</dt>
    <dd>{representativeCredit?money(netAvailableCredit):'—'}</dd>
    {representativeCredit&&<div className="sales-reward-progress">
     <progress max={100} value={availablePercent} aria-label="اعتبار قابل استفاده" aria-valuetext={money(availableCredit)+' از '+money(totalCredit)}/>
     <small>از {money(totalCredit)} کل اعتبار</small>
     {rial(representativeCredit.bouncedHold)>BigInt(0)&&<small> · کسر بابت چک برگشتی {money(representativeCredit.bouncedHold)}</small>}
    </div>}
   </div>
  {outstandingDue&&<div><dt>اولین سررسید باز</dt><dd>{date(outstandingDue.due)}</dd><small>{dueLabel(outstandingDue)}</small></div>}
  </dl>
 </div><h3 className="representative-orders-heading">سفارش‌ها</h3></>}
 {!representativeEntry&&!group&&view!=='orders'&&buyerFilters}
 {!representativeEntry&&<SubprogramNavigation showLabel={!toolTitle} items={navigation.main} value={data.warehouseOnly?'returns':group||view} onChange={openView}/>}
 {error&&!draft&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}{credentialsDialog}
 {!data.warehouseOnly&&group==='reports'&&<ProgramWorkspace key={view==='reports'?'reports-menu':'reports-content'} programId="sales-reports" title="گزارش و پیگیری فروش" direct={view!=='reports'}>
 <SubprogramNavigation showLabel={!toolTitle} items={navigation.reports} value={view==='reports'?'home':view} onChange={openView}/>
 {view==='home'&&finance&&!rep&&!data.roles.manager&&<ManagementReport view="sales-finance"/>}
 {view==='home'&&buyerFilters}{performancePage}
 {!rep&&['monitor','periodic'].includes(view)&&<SalesMonitorPanel key={view+targetId} workspace={view==='periodic'?'reports':'alerts'} targetId={targetId.startsWith('sales-view:'+view+':')?targetId.slice(('sales-view:'+view+':').length):''} onTasks={()=>onNavigate('tasks')} onOpenAgent={openReportAgent}/>}
 {reportOnly&&<>{view==='account'&&buyerFilters}{accountPage}{ordersPage}{returnsPage}</>}
 {help}</ProgramWorkspace>}
 {!data.warehouseOnly&&group==='finance'&&<ProgramWorkspace key={view==='finance'?'finance-menu':'finance-content'} programId="financial-tools" title="مالی فروش" direct={view!=='finance'}>
 <SubprogramNavigation showLabel={!toolTitle} items={navigation.finance} value={view==='finance'?'account':view} onChange={openView}/>
 {['account','opening'].includes(view)&&buyerFilters}{accountPage}
 {!data.warehouseOnly&&!rep&&(data.roles.manager||finance)&&view==='bank'&&<SalesBankPanel onChange={()=>void load().catch(e=>setError(e.message))}/> }
 {!rep&&(data.roles.manager||finance)&&view==='opening'&&<section aria-label="مانده‌های قبلی خریداران"><h3>مانده‌های قبلی خریداران</h3><p className="notice">فقط مانده باز هر قسط و اعتبار موجود را وارد کنید. جمع‌ها و مرجع منبع قبل از تأیید مالی کنترل می‌شوند. این ورود، سوابق تولید یا گارانتی دستگاه‌ها را منتقل نمی‌کند.</p>{(staff||finance)&&action('opening','پیش‌نویس افتتاحیه',{asOf:data.today,source:'',expectedDebt:'0',expectedCredit:'0',items:[{kind:'invoice',legacyId:'',reference:'',amount:'',day:data.today,due:data.today,bank:''}]})}
 {records('openings').map((o:any)=><article data-pair-row={JSON.stringify(o.id)} className="flow-card" key={o.id}><h4>{agentName(o.data.agentId)} · {o.data.source} / {o.data.reference} · {salesStates[o.data.state]}</h4><p>مبنا {date(o.data.asOf)} · بدهی {money(o.data.debt)} · اعتبار {money(o.data.credit)}</p>{o.data.items.map((i:any)=><p key={i.index}>{i.legacyId} · {i.kind==='invoice'?'قسط فاکتور':i.kind==='check'?'چک وصول‌نشده':'اعتبار'} · {i.reference} · {money(i.amount)} · {date(i.due||i.day)}</p>)}{finance&&o.data.state==='pending'&&action('opening_review','تطبیق و تأیید انتقال',{agentId:o.data.agentId,openingId:o.id,revision:o.revision})}{history(o)}</article>)}</section>}
 {help}</ProgramWorkspace>}
 {!data.warehouseOnly&&group==='settings'&&<ProgramWorkspace key={view==='settings'?'settings-menu':'settings-content'} programId="sales-settings" title="تنظیمات فروش" direct={view!=='settings'}>
 <SubprogramNavigation showLabel={!toolTitle} items={navigation.settings} value={view==='settings'?'targets':view} onChange={openView}/>
 {view==='targets'&&buyerFilters}
 {(finance||data.roles.manager)&&['reward-quarter','reward-year'].includes(view)&&<SalesRewards key={view+targetId} period={view==='reward-quarter'?'quarter':'year'} manage focusId={targetId.split(':')[2]||''}/>}
 {(staff||data.roles.manager)&&view==='resources'&&<SalesResources management/>}
 {!data.warehouseOnly&&data.roles.manager&&view==='terms'&&<SalesNetworkPanel templatesOnly priceHistory={priceHistory} openHistory={targetId.split(':')[1]==='prices'} selected="" members={data.members||[]} onChange={()=>void load().catch(e=>setError(e.message))}/> }
 {finance&&!rep&&!demo&&!roleBankTest&&view==='orders'&&<OfficeSales view="finance"/>}
 {data.roles.manager&&!rep&&view==='terms'&&<PartnerOrders data={data} requests={[]} run={async(body:any)=>{await send(salesApi,body);await load();setMessage('سهمیه ذخیره شد.')}}/>}
 {!rep&&!demo&&!roleBankTest&&data.roles.manager&&view==='terms'&&<details><summary>تنظیم حدود مذاکره فروش مستقیم</summary><OfficeSales view="manage"/></details>}
 {!data.warehouseOnly&&view==='targets'&&<><IconSections scope="sales-panel-sections-1" items={[{key:"section-0",title:"پیشرفت اهداف مصوب",content:<><h3>پیشرفت اهداف مصوب</h3>{records('goals').map((g:any)=><article data-pair-row={JSON.stringify(g.id)} className="flow-card" key={g.id}><h4>{g.data.title} · {agentName(g.data.agentId)}</h4><p>{date(g.data.start)} تا {date(g.data.end)} · هدف {g.data.basis==='net'?money(g.data.amount):n(Number(g.data.amount))+' دستگاه'} · تحقق {n(g.progress.achievementBps/100)}٪ · مانده {g.data.basis==='net'?money(g.progress.remaining):n(Number(g.progress.remaining))+' دستگاه'}</p></article>)}{!records('goals').length&&<p>هدف مصوب مستقلی در این فیلتر تعریف نشده است.</p>}</>},{key:"section-1",title:"پلکان تخفیف",content:<><h3>پلکان تخفیف</h3>{data.roles.manager&&action('target','تعریف تخفیف پلکانی',{start:data.today,end:plusDay(data.today,30)})}<p className="notice">مبنای تخفیف: خرید خالص فاکتورشده دوره، برای سفارش بعدی. بدهی معوق تخفیف جدید را متوقف می‌کند. هر ۱۰۰ واحد نرخ برابر ۱٪ است؛ در فرم درصد نمایش داده می‌شود.</p>{records('targets').map((t:any)=><article data-pair-row={JSON.stringify(t.id)} className="flow-card" key={t.id}><h3>{t.data.title} · {agentName(t.data.agentId)} · نسخه {n(t.data.version)} {t.data.state==='retired'?'· جایگزین‌شده':''}</h3><p>{date(t.data.start)} تا {date(t.data.end)} · {t.data.productIds.length?t.data.productIds.map(productName).join('، '):'همه محصولات'}</p><p>عملکرد: {t.data.basis==='units'?n(Number(t.progress.progress))+' دستگاه':money(t.progress.progress)} · تخفیف پلکان کسب‌شده: {n(t.progress.earnedBps/100)}٪{t.progress.overdue&&' · به علت بدهی معوق، تخفیف سفارش جدید متوقف است'}</p>{t.progress.next?<p>تا تخفیف {n(t.progress.next.discountBps/100)}٪: {t.data.basis==='units'?n(Number(t.progress.next.remaining))+' دستگاه':money(t.progress.next.remaining)} باقی مانده است.</p>:<p>پلکان پایانی تکمیل شده است.</p>}<div className="tools">{t.data.tiers.map((v:any,i:number)=><span className="notice" key={i}>{t.data.basis==='units'?n(Number(v.threshold))+' دستگاه':money(v.threshold)} ← {n(v.discountBps/100)}٪</span>)}</div>{data.roles.manager&&t.data.state==='active'&&action('target','انتشار نسخه جدید',{...t.data,previousId:t.id,revision:t.revision})}</article>)}</>}]}/></>}
 {!data.warehouseOnly&&data.roles.manager&&view==='assignments'&&<SalesBuyerAssignments initialBuyerId={selected} onSaved={load}/>}
 {!rep&&finance&&!data.roles.manager&&view==='prices'&&priceHistory}
 {data.roles.manager&&['monitor_goals','monitor_settings'].includes(view)&&<SalesMonitorPanel key={view} workspace={view==='monitor_goals'?'goals':'settings'} onTasks={()=>onNavigate('tasks')} onOpenAgent={openReportAgent}/>}
 {help}</ProgramWorkspace>}

 {!data.warehouseOnly&&data.roles.leads&&view==='leads'&&<SalesLeadsPanel hospital={data.roles.hospitalSales} targetId={targetId} refreshKey={data} onConvert={lead=>{setSelected(lead.data.agentId);begin('order',{agentId:lead.data.agentId,items:lead.data.items,leadId:lead.id,leadRevision:lead.revision,notes:lead.data.interest,requestSource:{channel:'',contactName:lead.data.contactName,day:localDay(),reference:''}})}}/>}

 {!reportOnly&&<>{ordersPage}{returnsPage}</>}
 {representativeDashboard&&rep&&['representative','reseller'].includes(data.agents[0]?.data.kind)&&<SalesRewards/>}
 {representativeDashboard&&rep&&<section className="representative-payments" aria-label="پرداخت‌ها">
  <div className="panelhead"><h3>پرداخت‌ها</h3><button data-pair-open="sales-panel:281017a05dbc" type="button" className="link" onClick={()=>onNavigate('sales','rep-account')}>گزارش کامل مالی و چک‌ها</button></div>
  <p>وصول قطعی <strong>{money(definiteCollections)}</strong> · چک در انتظار وصول <strong>{money(representativeAccount?.uncollectedChecks)}</strong></p>
  <details className="representative-order-row">
   <summary className="btn">پیگیری چک‌ها ({n(checkPayments.length)})</summary>
   <div className="sales-table"><table><thead><tr><th>شناسه چک</th><th>مبلغ</th><th>سررسید</th><th>دریافت اصل</th><th>تأیید سامانه‌ای</th><th>وضعیت</th></tr></thead>
    <tbody>{checkPayments.map((payment:any)=>{
     const entry=payment.data,verification=entry.checkVerification;
     return <tr data-pair-row={JSON.stringify(payment.id)} key={payment.id}><td><bdi>{entry.reference}</bdi></td><td>{money(entry.amount)}</td><td>{date(entry.checkDue)}</td>
      <td>{verification?.physical?'دریافت شد':verification||entry.state==='pending'?'در انتظار':'سابقه جدا ندارد'}</td>
      <td>{verification?.registry?'تأیید شد':verification||entry.state==='pending'?'در انتظار':'سابقه جدا ندارد'}</td>
      <td><span className="representative-payment-status" data-tone={entry.state==='bounced'?'warning':undefined}>{entry.state==='bounced'&&<TriangleAlert size={16} aria-hidden="true"/>}{entry.state==='received'?'در انتظار وصول':salesStates[entry.state]}</span></td></tr>;
    })}</tbody></table>{!checkPayments.length&&<p>چکی ثبت نشده است.</p>}</div>
  </details>
  <div className="representative-order-tabs" role="group" aria-label="فهرست پرداخت‌ها">
   <button data-pair-open="sales-panel:13cb8221cdac" type="button" className={paymentView==='open'?'btn primary':'btn'} aria-pressed={paymentView==='open'} onClick={()=>setPaymentView('open')}>پرداخت‌های باز</button>
   <button data-pair-open="sales-panel:a05c29c8e996" type="button" className={paymentView==='history'?'btn primary':'btn'} aria-pressed={paymentView==='history'} onClick={()=>setPaymentView('history')}>سوابق پرداخت‌ها</button>
  </div>
  {paymentView==='history'&&<details>
   <summary className="btn"><Search size={16} aria-hidden="true"/> جست‌وجوی سوابق پرداخت</summary>
   <div className="formgrid representative-payment-filters" role="group" aria-label="جست‌وجوی پرداخت‌ها">
   <SolarDate label="تاریخ پرداخت" value={paymentDay} onChange={setPaymentDay}/>
   <label className="field">مبلغ، ریال<input value={paymentAmount} inputMode="numeric" onChange={event=>setPaymentAmount(digits(event.target.value).replace(/[^0-9]/g,'').replace(/^0+(?=\d)/,''))}/></label>
   <label className="field">شماره پیگیری، رسید یا شناسه چک<input value={paymentReference} onChange={event=>setPaymentReference(event.target.value)}/></label>
  </div>
  </details>}
  {recentPayments.length>0?<div className="sales-table"><table><thead><tr><th>تاریخ</th><th>مبلغ</th><th>شماره پیگیری / شناسه</th><th>منبع</th><th>وضعیت</th></tr></thead><tbody>
   {recentPayments.map((payment:any)=>{
    const entry=payment.data;
    const origin=paymentOrigin(payment);
    const matched=isSystemConfirmed(entry);
    const pendingBank=entry.state==='pending'&&entry.method==='bank'&&!entry.bankRowId;
    const late=pendingBank&&payment.bankMatchMissing===true;
    const StatusIcon=matched?CircleCheck:late?TriangleAlert:pendingBank?Clock:null;
    const status=matched?'تأیید سیستمی':entry.method==='bank'&&entry.state==='rejected'?'رد شد':late?'در حال بررسی حسابدار فروش':pendingBank?'در انتظار تطبیق':salesStates[entry.state]||'';
    return <tr data-pair-row={JSON.stringify(payment.id)} key={payment.id}><td>{date(entry.bankSettlementDay||entry.day)}</td><td>{money(entry.amount)}</td><td><bdi>{paymentReferenceLabel(entry)||'—'}</bdi></td><td>{origin||'—'}</td><td><span className="representative-payment-status" data-tone={matched?'confirmed':late?'warning':undefined}>{StatusIcon&&<StatusIcon size={16} aria-hidden="true"/>}{status||'—'}</span>{entry.method==='bank'&&entry.state==='rejected'&&<div>{entry.reviewNotes&&<p>{entry.reviewNotes}</p>}{action('payment','اصلاح واریز',{...entry,paymentId:payment.id,revision:payment.revision})}</div>}</td></tr>;
   })}
  </tbody></table></div>:<p className="empty">{searchingPayments?'پرداختی با این مشخصات پیدا نشد.':paymentView==='open'?'پرداخت بازی ندارید.':'پرداخت دارای تأیید سیستمی ثبت نشده است.'}</p>}
  {paymentView==='history'&&<button type="button" className="btn" disabled={!recentPayments.length} onClick={()=>void downloadPaymentHistory()}>خروجی اکسل سوابق</button>}
 </section>}
 {!data.warehouseOnly&&view==='profiles'&&buyerDirectory}

 {view==='custody'&&!representativeDashboard&&<>{!demo&&!selected&&data.roles.manager&&<LoanDesk onSaved={load}/>}{!rep&&<label className="field">نماینده یا عامل فروش<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">انتخاب کنید</option>{data.agents.filter((a:any)=>['representative','reseller'].includes(a.data.kind||'representative')).map((a:any)=><option key={a.id} value={a.id}>{a.data.name}</option>)}</select></label>}{(rep?data.agents[0]?.id:selected)&&custody(rep?data.agents[0].id:selected)}</>}
 {representativeDashboard&&rep&&data.agents[0]&&custody(data.agents[0].id)}
 {!representativeTracking&&!group&&help}
 {representativeDashboard&&rep&&['representative','reseller'].includes(data.agents[0]?.data.kind)&&<RepresentativeResources/>}
 </div>
 {salesDialog}
 </section></ProgramWorkspace>;
}

export function PaymentLink({draft,orders,invoices,onChange}:{draft:any;orders:any[];invoices:any[];onChange:(key:string,value:string)=>void}){
 const check=draft.method==='check',items=check?invoices.map(i=>({id:i.id,title:i.data.reference})):orders.filter(o=>o.data.agentId===draft.agentId&&o.data.state==='approved'&&o.data.salesTerms&&invoices.some(i=>i.data.orderId===o.id)).map(o=>({id:o.id,title:o.data.code})),key=check?'checkInvoiceId':'cashOrderId';
 if(!items.length)return null;
 return <details className="wide" style={{gridColumn:'1 / -1'}} open={draft[key]?true:undefined}><summary>اتصال پرداخت به {check?'فاکتور':'سفارش'} (اختیاری)</summary><p className="subtle">{check?'اگر چک بابت فاکتور مشخصی است، آن را انتخاب کنید.':'اگر این وجه سهم نقد یک خرید جدید است، سفارش آن را انتخاب کنید. بدون انتخاب، تسویه طبق اولویت بدهی‌های قبلی انجام می‌شود.'}</p><label className="field">{check?'فاکتور این چک':'سفارش مربوط به این وجه'}<select value={draft[key]||''} onChange={e=>onChange(key,e.target.value)}><option value="">بدون اتصال به {check?'فاکتور مشخص':'سفارش مشخص'}</option>{items.map(i=><option key={i.id} value={i.id}>{i.title}</option>)}</select></label></details>;
}
