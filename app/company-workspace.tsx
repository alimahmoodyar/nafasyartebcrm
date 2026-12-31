"use client";
import {RoleOperationBanner} from '@/components/trace/role-operation-banner';
import {ClockAlert} from '@/components/trace/clock-alert';
import {saveProductEdit} from '@/lib/save-product-edit';
import dynamic from 'next/dynamic';
import {DailyWorkNotice,useDailyWorkTracker} from '@/components/trace/daily-work-tracker';
import {dailyWorkTitle} from '@/lib/daily-work-contract';
import {watchWorkspaceSession} from '@/lib/workspace-session';
import {ReleaseNotice} from '@/components/trace/release-notice';
import {releaseNumber} from "@/lib/release-number";
import {warehouseCompactAppearance} from '@/components/trace/warehouse-presentation';
import {SemiMaster} from '@/components/trace/semi-master';
import {ProjectDailyWork} from '@/components/trace/project-daily-work';
import {accountingRoles} from '@/lib/accounting-contract';
import {pairScopeKey,pairWorkspaceAvailable,pairRoleLabel} from '@/lib/device-pair-scope';
import {DevicePairWorkspace} from "@/components/trace/device-pair-workspace";
import {openWorkflowScan,WorkflowScanButton} from "@/components/trace/workflow-scan-button";
import {agencyScanWorkspace,customerScanWorkspace,lineManagerScanWorkspace,helperScanWorkspace,centralStoreScanWorkspace,lineStoreScanWorkspace} from "@/lib/workflow-scan-contract";
import {WorkflowScanner} from "@/components/trace/workflow-scanner";
import {BatchScanProcessPassport,BatchScanProvider} from "@/components/trace/batch-scan-passport";
import type {BatchScanContext} from "@/lib/workflow-scan-contract";
import {internalWarehouseUser} from "@/lib/permissions";
import {warehouseTarget} from '@/lib/warehouse-workspace';
import {incomingQcCode} from '@/lib/incoming-qc-contract';
import {SalesReturnPanel,DeviceSalesReturnHistory} from '@/components/trace/sales-return-panel';
import {DeviceBom} from '@/components/trace/bom-list';
import {WarehouseHistoryPanel} from '@/components/trace/warehouse-history-panel';
import {WarehouseHub} from '@/components/trace/warehouse-hub';
import {warehouseHomeApps,warehouseHomeAliases} from '@/lib/navigation-access';
import {ProductFamilySelect} from '@/components/trace/product-family-select';
import {productFamilyValues} from '@/lib/product-families';
import {NumberInput} from '@/components/trace/number-input';
import {financialAccess} from '@/lib/financial-access';
import {AccountCredentials} from '@/components/trace/account-credentials';
import {RemindersPanel,ReminderNotifier} from '@/components/trace/reminders-panel';
import {ActivationHistoryPanel} from "@/components/trace/activation-history-panel";
import {hospitalImportEnabled,hospitalImportTarget} from '@/lib/hospital-import-review';
import {ActivationCenter,activationEntries} from '@/components/trace/activation-center';
import {ActivationCodePanel} from '@/components/trace/activation-code-panel';
import {CompanySettings} from '@/components/trace/company-settings';
import {Settings as CompanySettingsIcon,KeyRound,MessageSquare} from 'lucide-react';
import {AdminReloadMenus,LayoutAccountProvider,WorkspaceBackButton,SubprogramNavigation} from "@/components/trace/program-workspace";
import {QmsPanel} from '@/components/trace/qms-panel';
import {AssetsPanel} from '@/components/trace/assets-panel';

import {PricingPanel} from '@/components/trace/pricing-panel';
import {SalesBankPanel} from '@/components/trace/sales-bank-panel';
import {TreasuryPanel} from '@/components/trace/treasury-panel';
import {TreasuryDestinationPanel} from '@/components/trace/treasury-destination-panel';
import {treasuryTestTarget,treasuryDestinationTarget,salesBankTestTarget,salesBankRowTarget,bankGapTarget,bankTestGapTarget} from '@/lib/role-profiles';
import {GuaranteesPanel} from '@/components/trace/guarantees-panel';
import {LineStoreCustody} from '@/components/trace/worker-custody-panel';
import {lineCustodySection} from '@/lib/line-warehouse-home';
import {RoutineProductionPanel} from '@/components/trace/routine-production-panel';
import {BuildProjectsPanel} from '@/components/trace/build-projects-panel';
import {BuildIntakePanel} from '@/components/trace/build-intake-panel';
import {HospitalGasWorkspace} from '@/components/trace/hospital-gas-survey-panel';
import {salesManager,salesStaff} from '@/lib/sales-access';
import {Calculator} from 'lucide-react';
import {HospitalPanel} from "@/components/trace/hospital-panel";
import {SalesPanel} from "@/components/trace/sales-panel";
import {EventDirectory} from '@/components/trace/event-directory';
import {canUseSalesBank,salesEventEntry,salesManagerProfileId} from '@/lib/sales-manager-navigation';
import {isUnscopedRepresentative} from '@/lib/permissions';
import {canOpenSection,sectionDestination,workflowSectionTitle} from "@/lib/navigation-access";
import {MobileInstall} from "@/components/trace/mobile-app";
import {Smartphone} from "lucide-react";
import {DevelopmentPanel,DevelopmentNotifier} from "@/components/trace/development-panel";
import {SystemResetPanel,ResetNotice} from "@/components/trace/system-reset-panel";
import {SolarDate} from "@/components/trace/solar-date";
import {formatDate,localDay,calendarDisplay} from '@/lib/persian-date';
import {notifyAccountChange} from "@/lib/account-change";
import {ServicePassport} from "@/components/trace/service-passport";
import {OfficePickup} from '@/components/trace/office-pickup';
import {TransportPanel} from "@/components/trace/transport-panel";
import {AfterSalesHub} from "@/components/trace/after-sales-hub";
import {SourcingPanel} from "@/components/trace/sourcing-panel";
import {RoleTaskTools} from '@/components/trace/role-task-tools';
import {TasksPanel} from "@/components/trace/tasks-panel";
import {MessengerLauncher} from '@/components/trace/messenger-launcher';
import {TaskNotifier} from "@/components/trace/task-notifier";
import {FulfillmentPanel} from "@/components/trace/fulfillment-panel";
import {MaterialFlow} from "@/components/trace/material-flow";
import {OnlineSupport} from "@/components/trace/online-support";
import {UserProfile} from "@/components/trace/user-profile";
import {AssistantWorkspace} from '@/components/trace/assistant-workspace';
import type {OperationForm} from '@/lib/assistant-workspace';
import {AssistantChat} from "@/components/trace/assistant-chat";
import {ServiceRepresentativeDashboard} from '@/components/trace/service-representative-dashboard';
import {LoginScreen} from '@/components/trace/login-screen';
import {readSession,SessionResponseError} from '@/lib/read-session';
import {ProductionPanel} from "@/components/trace/production-panel";
import {LlmSettings} from "@/components/trace/llm-settings";
import {CostingPanel} from "@/components/trace/costing-panel";
import {FinanceControl} from "@/components/trace/finance-control";

import {useState,useEffect,useMemo,useRef} from "react";
import {Activity,History,Boxes,PackageCheck,PackageX,ClipboardCheck,Wrench,ShieldCheck,Search,Plus,ArrowUpLeft,Download,FlaskConical,RefreshCw,Link2,Box,Factory,ChevronLeft,Users,Truck,FileCode2,LogOut,Lightbulb,ShieldAlert} from "lucide-react";
import {House} from "lucide-react";
import {centralWarehouseMenus} from '@/lib/central-warehouse-menu';
import {CentralWarehousePreview} from '@/components/trace/central-keeper-desk';
import {WarehouseHelpers} from '@/components/trace/warehouse-helpers';
import {EmployeeHome} from '@/components/trace/employee-home';
import {HospitalCartableNavigationContext,type HospitalCartableOrigin} from '@/components/trace/hospital-cartable-navigation';
import {hospitalManagerProfileId} from '@/lib/hospital-role-home';
import {selectedEmployeeWorkspace,employeeHomeAvailable} from '@/components/trace/employee-home-policy';
import {FleetEntry} from "@/components/trace/fleet-entry";
import {ProductThumbnail} from '@/components/trace/material-thumbnail';
import {ProductPhotoGallery} from '@/components/trace/material-photo-gallery';
import {PersonalHome} from "@/components/trace/personal-home";
import {serviceHomeApps} from "@/lib/service-navigation";
import {Tabs,TabsContent} from "@/components/ui/tabs";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "@/components/ui/select";
import {Table,TableHeader,TableHead,TableBody,TableRow,TableCell} from "@/components/ui/table";
import {fields,recordFields,productDraftStatus,productProductionMode,names,label,editable,adminBatchEditable,type Row,type Kind} from "@/lib/model";
import {DistributionPanel,DistributionPassport} from "@/components/trace/distribution-panel";
import {FirmwarePanel} from "@/components/trace/firmware-panel"; import {CompanyBrand} from "@/components/trace/company-brand";
import {SerialsPanel} from "@/components/trace/serials-panel";
import {SerialSearch} from "@/components/trace/serial-search";
import type {Session} from "@/lib/permissions";
import {QualityPanel} from "@/components/trace/quality-panel";
import {BatchLabelLink} from '@/components/trace/batch-label-link';
import {BatchFilesPanel} from "@/components/trace/batch-files-panel";
import {BatchNumberHelper} from "@/components/trace/batch-number-helper";
import {manualPermissionSections} from "@/lib/manual-permissions-catalog";
import {ServiceOfficeWorkspace} from "@/components/trace/service-office-workspace";
import {RoleTestingPanel,postRolePreview} from "@/components/trace/role-testing-panel";
const panelOptions = {
 loading: ({error,retry}:{error?:Error|null;retry?:()=>void}) => error
  ? <p className="notice error" role="alert">بارگذاری این بخش انجام نشد. <button className="btn" onClick={retry}>تلاش دوباره</button></p>
  : <p className="notice" role="status">در حال بارگذاری بخش…</p>
};
const SalesMissions = dynamic(() => import('@/components/trace/staff-missions-panel').then(module => module.StaffMissionsPanel), panelOptions);
const PersonnelPanel = dynamic(() => import('@/components/trace/personnel-panel').then(module => module.PersonnelPanel), panelOptions);
const FinanceWorkspace = dynamic(() => import('@/components/trace/finance-workspace').then(module => module.FinanceWorkspace), panelOptions);
const UsersPanel = dynamic(() => import('@/components/trace/users-panel').then(module => module.UsersPanel), panelOptions);
const DeviceAnalytics = dynamic(() => import('@/components/trace/device-analytics').then(module => module.DeviceAnalytics), panelOptions);
const LlmUsagePanel = dynamic(() => import('@/components/trace/llm-usage-panel').then(module => module.LlmUsagePanel), panelOptions);
const PhoneActivationPanel = dynamic(() => import('@/components/trace/phone-activation-panel').then(module => module.PhoneActivationPanel), panelOptions);
const HospitalImportReview = dynamic(() => import('@/components/trace/hospital-import-review').then(module => module.HospitalImportReview), panelOptions);
const ActivationCenterReport = dynamic(() => import('@/components/trace/phone-activation-panel').then(module => module.ActivationCenterReport), panelOptions);
const nf=new Intl.NumberFormat("fa-IR");const num=(n:number)=>nf.format(n);
const date=(s?:string)=>s?formatDate(s):"—";
import {financeHomeApps,financeHomeAliases} from '@/lib/finance-workspace';
const sections=[...manualPermissionSections.filter(s=>s.key!=='users'),{key:'settings',title:'تنظیمات شرکت',icon:CompanySettingsIcon},{key:'activation-center',title:'فعال‌سازی دستگاه',icon:ShieldCheck},{key:'oxygen-capacity',title:'ظرفیت‌سنجی گازهای بیمارستانی',icon:Calculator,group:'sales'},{key:'warehouse',title:'انبار',icon:Boxes},{key:'phone-activation',title:'صدور کد فعال‌سازی',icon:Wrench},{key:'activation-history',title:'سوابق فعال‌سازی',icon:History},{key:'sales-returns',title:'مرجوعی دستگاه',icon:Boxes}];
// These legacy records share a table; business modules render their own panels.
const recordTableSections:Kind[]=['product','device','batch','service','action'];
function Badge({value}:{value:string}){return <span className={"badge "+(["تأیید","تحویل","بسته‌شده","تعمیرشده"].includes(value)?"good":["قرنطینه","رد","مردود"].includes(value)?"bad":["باز","در حال بررسی","در حال اجرا","نیاز به دوباره‌کاری"].includes(value)?"warn":"")}>{value}</span>}
// Re-enable the shared assistant when it is ready for all roles.
const showAssistantDock = false;
export default function CompanyWorkspace({initialAccount}:{initialAccount:Session}){
 const [reviewProfile,setReviewProfile]=useState<{id:string;title:string}|null>(null);
 const [assistantWorkspace,setAssistantWorkspace]=useState<(OperationForm&{accountId:string})|null>(null);
 const [assistantRevision,setAssistantRevision]=useState(0);
 const [assistantLauncherContainer,setAssistantLauncherContainer]=useState<HTMLDivElement|null>(null),[assistantPanelContainer,setAssistantPanelContainer]=useState<HTMLElement|null>(null),[assistantDockOpen,setAssistantDockOpen]=useState(false);
 const demo=false;
 const [live,setLive]=useState<Row[]>([]),[tab,setTab]=useState("home"),[query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[selected,setSelected]=useState<Row|null>(null),[form,setForm]=useState<Kind|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),[editing,setEditing]=useState<Row|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[formError,setFormError]=useState(""),[message,setMessage]=useState("");
 const [productEditSection,setProductEditSection]=useState("bom");
 const [distributionSerial,setDistributionSerial]=useState("");
 const [breadcrumbSegments,setBreadcrumbSegments]=useState<string[]>([]);
 const [loginScreen,setLoginScreen]=useState(false);
 const [deleteError,setDeleteError]=useState<{id:string;message:string}|null>(null);
 const [identity,setIdentity]=useState<Session|null>(initialAccount);
 const workAccount=identity&&!identity.rolePreview&&!identity.profileReview&&!identity.mustChangePassword&&!loginScreen?identity.userId:'';
 useDailyWorkTracker(workAccount);
 const recoveryOwner=identity?.isAdmin&&!identity.profileReview&&!identity.mustChangePassword?identity.userId:'';
 useEffect(()=>{
  if(!recoveryOwner)return;
  let active=true,timer:ReturnType<typeof setTimeout>;
  async function initialize(){
   try{
    const response=await fetch('/api/legacy-activations',{method:'POST',headers:{'Content-Type':'application/json','x-assistant-account':recoveryOwner},body:JSON.stringify({mode:'initialize-serials'})});
    if(!response.ok)throw Error();
   }catch{if(active)timer=setTimeout(initialize,60000);}
  }
  void initialize();
  return()=>{active=false;clearTimeout(timer);};
 },[recoveryOwner]);
 const [employeeWorkspace,setEmployeeWorkspace]=useState<{accountId:string;id:string}|null>(null);
 const selectedRole=identity&&selectedEmployeeWorkspace(identity,employeeWorkspace);
 const helperWorkspace=(identity?.profileReview?.id||selectedRole?.id)===helperScanWorkspace;
 const incomingQcOpened=useRef('');
 const productCreateRequest=useRef<{signature:string;id:string}|null>(null);
 useEffect(()=>{if(!identity)return;const q=new URLSearchParams(window.location.search),raw=q.get('incomingQc');if(!raw)return;const key=identity.userId+':'+(identity.profileReview?.id||'')+':'+raw;if(incomingQcOpened.current===key)return;incomingQcOpened.current=key;const code=incomingQcCode(raw,window.location.origin);if(code&&navigate('warehouse',warehouseTarget('flow','qc-scan:'+encodeURIComponent(code),'receipts'))){const url=new URL(window.location.href);url.searchParams.delete('incomingQc');window.history.replaceState(null,'',url.pathname+url.search+url.hash)}},[identity?.userId,identity?.profileReview?.id]);
 useEffect(()=>{
  if(!identity||identity.mustChangePassword)return;
  const url=new URL(window.location.href),code=url.searchParams.get('batch');
  if(!code||code.length>100)return;
  const inventory=helperWorkspace||identity.isAdmin||identity.permissions.flowRoles?.includes('inventory')||
   identity.permissions.warehouseResponsibilities?.some(role=>role.role==='inventory');
  if(!inventory||!internalWarehouseUser(identity)){
   window.location.replace('/b/'+encodeURIComponent(code)+'?details=1');
   return;
  }
  const label=incomingQcCode(code,url.origin);
  if(!label)return;
  const timer=window.setTimeout(()=>{
   url.searchParams.delete('batch');
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
   openWorkflowScan(label);
  },0);
  return ()=>window.clearTimeout(timer);
 },[identity,helperWorkspace]);
 const canRead=(kind:Kind)=>!!identity?.permissions.read.includes(kind);const canWrite=(kind:Kind)=>!!identity?.permissions.write.includes(kind);
 const changingPreview=useRef(false);
 const sessionRequest=useRef(0),principal=useRef<Session|null>(null);principal.current=identity;
 const [warehouseMenu,setWarehouseMenu]=useState('');
 const centralPreview=identity?.profileReview?.id==='central-store';
 const cartableWorkspace=identity?.assignedWorkspaces?.length?(selectedRole?.id||'personal'):'';
 const selectedProfileId=selectedRole?.profileId||selectedRole?.id;
 const salesManagerWorkspace=(identity?.profileReview?.id||selectedProfileId)===salesManagerProfileId;
 const homeSalesWorkspace=(identity?.profileReview?.id||selectedProfileId)==='home-sales';
 const treasurerWorkspace=(identity?.profileReview?.id||selectedProfileId)==='treasurer';
 const officeManagerWorkspace=(identity?.profileReview?.id||selectedProfileId)==='office-manager';
 const hospitalManagerScope=identity&&(identity.profileReview?.id||selectedProfileId)===hospitalManagerProfileId?
  identity.userId+':'+(identity.profileReview?'preview':'assigned'):'';
 const warehouseWorkspace=selectedRole?.warehouse?selectedRole.id:'';
 const centralWorkspace=centralPreview||selectedProfileId===centralStoreScanWorkspace;
 const lineStoreWorkspace=identity?.profileReview?.id===lineStoreScanWorkspace||selectedProfileId===lineStoreScanWorkspace;
 const warehouseRoleWorkspace=centralWorkspace||lineStoreWorkspace;
 const agencyWorkspace=identity?.profileReview?.id===agencyScanWorkspace||selectedRole?.id===agencyScanWorkspace;
 const customerWorkspace=identity?.profileReview?.id===customerScanWorkspace||selectedRole?.id===customerScanWorkspace;
 const lineManagerWorkspace=identity?.profileReview?.id===lineManagerScanWorkspace||selectedRole?.id===lineManagerScanWorkspace;
 const scanWorkspace=helperWorkspace?helperScanWorkspace:agencyWorkspace?agencyScanWorkspace:customerWorkspace?customerScanWorkspace:lineManagerWorkspace?lineManagerScanWorkspace:warehouseWorkspace|| (centralWorkspace?centralStoreScanWorkspace:lineStoreWorkspace?lineStoreScanWorkspace:undefined);
 const domesticWorkspace=identity?.profileReview?.id==='domestic'||selectedRole?.id==='domestic';
 const foreignWorkspace=identity?.profileReview?.id==='foreign'||selectedRole?.id==='foreign';
 const technicalWorkspace=identity?.profileReview?.id==='technical'||selectedRole?.id==='technical';
 useEffect(()=>setWarehouseMenu(''),[identity?.userId,identity?.profileReview?.id,identity?.profileReview?.warehouseId,employeeWorkspace?.id]);
 const accessVersion=identity?JSON.stringify([identity.permissions,identity.assignedWorkspaces,identity.productionParticipant]):'';
 useEffect(()=>{setSelected(null);setForm(null);setDraft({});setAssistantWorkspace(null)},[identity?.profileReview?.id,identity?.profileReview?.buyerId]);
 const visibleSections=sections.filter(s=>!identity?.permissions.hospitalCenterId||["hospital","llm-usage","reminders","tasks"].includes(s.key)).filter(section=>!!identity&&canOpenSection(identity,section.key)).map(section=>{const title=workflowSectionTitle(identity!,section.key,section.title);return {...section,title,...(title!==section.title?{shortTitle:title}:{})}});
 const hasActivationCenter=visibleSections.some(section=>section.key==='activation-center');
 const homeSections=hasActivationCenter?visibleSections.filter(section=>!activationEntries.some(entry=>entry.id===section.key)):visibleSections;
 const readableKinds=identity?.permissions.read;
 const rows=useMemo(()=>live.filter(row=>readableKinds?.includes(row.kind)),[live,readableKinds]);
 const index=useMemo(()=>{
  const byKind=new Map<Kind,Row[]>(), byId=new Map<string,Row>();
  const deviceEvents=new Map<string,Row[]>(), deviceServices=new Map<string,Row[]>();
  function append<K,>(map:Map<K,Row[]>,key:K,row:Row){
   const group=map.get(key);
   if(group)group.push(row);else map.set(key,[row]);
  }
  for(const row of rows){
   byId.set(row.id,row);
   append(byKind,row.kind,row);
   if(row.kind==='event')append(deviceEvents,row.data.device,row);
   if(row.kind==='service')append(deviceServices,row.data.device,row);
  }
  for(const group of deviceEvents.values())group.sort((a,b)=>(b.data.date||b.created).localeCompare(a.data.date||a.created));
  return {byId,byKind,deviceEvents,deviceServices};
 },[rows]);
 const of=(kind:Kind)=>index.byKind.get(kind)??[];
 const find=(id?:string)=>id===undefined?undefined:index.byId.get(id);
 const refLabel=(id?:string)=>{const r=find(id);return r?label(r):"—"};
 const reload=()=>loadWorkspace();
 async function loadWorkspace(knownAccount?:Session){const sequence=++sessionRequest.current;setLoading(true);setError("");try{
  let account:Session;
  try{account=knownAccount??await readSession();}
  catch(error){if(sequence===sessionRequest.current&&error instanceof SessionResponseError){setIdentity(null);setLive([])}throw error}
  if(sequence!==sessionRequest.current)return;
  if(principal.current?.actingRole?.selection!==account.actingRole?.selection||principal.current?.userId!==account.userId||principal.current?.profileReview?.id!==account.profileReview?.id||principal.current?.profileReview?.buyerId!==account.profileReview?.buyerId||principal.current?.profileReview?.warehouseId!==account.profileReview?.warehouseId)setLive([]);
  setIdentity(account);setReviewProfile(account.profileReview?{id:account.profileReview.id,title:account.profileReview.title}:null);if(account.mustChangePassword||account.permissions.hospitalCenterId||isUnscopedRepresentative(account)){setLive([]);return;}const r=await fetch("/api/records");const d=await r.json() as {accountId?:string;error?:string;records:Row[]};if(sequence!==sessionRequest.current)return;if(d.accountId&&d.accountId!==account.userId)throw new Error("حساب ورود تغییر کرده است؛ صفحه را تازه کنید.");if(!r.ok)throw new Error(d.error);setLive(d.records);}catch(e){if(sequence===sessionRequest.current)setError(e instanceof Error?e.message:"دریافت اطلاعات انجام نشد.");}finally{if(sequence===sessionRequest.current){setLoading(false)}}}
 useEffect(()=>{void loadWorkspace(initialAccount)},[initialAccount]);
 const [availableRelease,setAvailableRelease]=useState(0);
 const activityAccount=identity?.authType==='password'?workAccount:'';
 useEffect(()=>watchWorkspaceSession(activityAccount,()=>changingPreview.current,()=>sessionRequest.current,
  async(r,signal,sequence)=>{
    if(!r.ok){
     if(r.status===401||r.status===403){sessionRequest.current++;setLoading(false);setIdentity(null);setLive([])}
     return;
    }
    const account=await r.json() as Session;
    if(signal.aborted||sequence!==sessionRequest.current||!account?.userId||!account.permissions)return;
    const prior=principal.current;
    if(prior?.actingRole?.selection!==account.actingRole?.selection||prior?.userId!==account.userId||prior?.profileReview?.id!==account.profileReview?.id||
     prior?.profileReview?.buyerId!==account.profileReview?.buyerId||prior?.profileReview?.warehouseId!==account.profileReview?.warehouseId||
     prior?.mustChangePassword!==account.mustChangePassword){
     void loadWorkspace(account);
     return;
    }
    setIdentity(account);
  },setAvailableRelease),[activityAccount]);
 useEffect(()=>{
  if(tab==='home'&&identity?.profileReview){
   setTab('role-testing');setWorkTarget(identity.profileReview.id);return;
  }
  if(identity&&tab!=='home'&&!((identity.isAdmin&&tab==='users'||(identity.isAdmin||identity.profileReview)&&tab==='role-testing'))&&!visibleSections.some(s=>s.key===tab)){setTab('home');setWorkTarget('');setAssistantWorkspace(null)}},[identity,tab]);
 useEffect(()=>{
  const account=principal.current;
  const activeProfileId=account?.profileReview?.id;
  setTab(activeProfileId?'role-testing':'home');
  setWorkTarget(activeProfileId||'');
  setEmployeeWorkspace(null);
  navigationHistory.current=[];
  warehouseHistory.current=[];
  setRestoredRoute(null);
  const requestedWorkspace=new URLSearchParams(window.location.search).get('workspace');
  if((requestedWorkspace==='office-manager'||requestedWorkspace==='custodian'||requestedWorkspace==='finance-director')&&account?.assignedWorkspaces?.some(workspace=>workspace.id===requestedWorkspace)){
   setEmployeeWorkspace({accountId:account.userId,id:requestedWorkspace});
  }
  if(!account||restorationAttempted.current)return;
  restorationAttempted.current=true;
  if(!account.isAdmin||account.mustChangePassword||activeProfileId||account.rolePreview)return;
  const url=new URL(window.location.href);
  if(url.searchParams.has('incomingQc')||url.searchParams.has('batch'))return;
  const reload=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  let saved;
  try{saved=JSON.parse(sessionStorage.getItem('hamnafas-admin-reload')||'null');sessionStorage.removeItem('hamnafas-admin-reload');}catch{}
  if(reload?.type==='reload'&&saved?.account===account.userId&&typeof saved.section==='string'&&typeof saved.target==='string'&&
   (['home','users','role-testing'].includes(saved.section)||visibleSections.some(s=>s.key===saved.section))){
   setTab(saved.section);setWorkTarget(saved.section==='role-testing'?'':saved.target);setRestoredRoute(saved);
  }else if(!saved&&url.hash==='#warehouse-settings'&&visibleSections.some(s=>s.key==='warehouse')){
   setTab('warehouse');setWorkTarget(warehouseTarget('flow','','warehouses'));
  }
 },[identity?.userId]);
 useEffect(()=>{setEmployeeWorkspace(current=>current&&current.accountId===identity?.userId&&(current.id==='personal'||identity?.assignedWorkspaces?.some(w=>w.id===current.id))?current:null)},[identity?.userId,accessVersion]);
 useEffect(()=>{setSelected(null);setForm(null);setAssistantWorkspace(null)},[accessVersion]);
 useEffect(()=>{const clear=(event:Event)=>{if((event as CustomEvent).detail?.accountId===identity?.userId)setAssistantWorkspace(null);};window.addEventListener('nafasyar-program-navigation',clear);return()=>window.removeEventListener('nafasyar-program-navigation',clear);},[identity?.userId]);
 useEffect(()=>{const update=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.accountId===identity?.userId&&detail.section===tab&&Array.isArray(detail.segments))setBreadcrumbSegments(detail.segments.filter((segment:unknown):segment is string=>typeof segment==='string'&&!!segment.trim()))};window.addEventListener('nafasyar-workspace-breadcrumb',update);return()=>window.removeEventListener('nafasyar-workspace-breadcrumb',update)},[identity?.userId,tab]);
 useEffect(()=>{const c=(document as any).modelContext;if(!c?.registerTool)return;const controller=new AbortController();try{Promise.resolve(c.registerTool({name:"search_trace_records",title:"جست‌وجوی سوابق رهگیری",description:"Search authorized company traceability records without modifying them.",inputSchema:{type:"object",properties:{query:{type:"string"}},required:["query"],additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute:async(input:unknown)=>{if(!input||typeof (input as any).query!=="string")throw new Error("query must be a string");const q=(input as any).query.trim();setQuery(q);setFilter("all");setTab("device");return {mode:demo?"demo":"real",matches:rows.filter(r=>JSON.stringify(r.data).toLowerCase().includes(q.toLowerCase())).map(r=>({id:r.id,kind:r.kind,label:label(r)}))};}},{signal:controller.signal})).catch(()=>{});}catch{}return()=>controller.abort();},[demo,rows]);
 const events=(id:string)=>index.deviceEvents.get(id)??[];
 function status(d:Row){if(!canRead("event"))return "مراحل خارج از سطح دسترسی";const e=events(d.id);return e.length?e[e.length-1].data.stage:"شروع تولید";}
 const devices=of("device"),batches=of("batch"),services=of("service"),actions=of("action");
 const openServices=services.filter(s=>!["بسته‌شده","تعمیرشده"].includes(s.data.status));const openActions=actions.filter(a=>a.data.status!=="بسته‌شده");
 const [workTarget,setWorkTarget]=useState("");
 const salesReviewHeader=salesManagerWorkspace&&tab==='sales'&&workTarget.startsWith('sales-view:profiles:');
 const salesEvent=identity&&salesManager(identity)?salesEventEntry(workTarget):undefined;
 const restorationAttempted=useRef(false);
 const [restoredRoute,setRestoredRoute]=useState<{section:string;target:string;menus:Record<string,string>}|null>(null);
 useEffect(()=>{
  if(restoredRoute&&(restoredRoute.section!==tab||restoredRoute.target!==workTarget))setRestoredRoute(null);
 },[tab,workTarget,restoredRoute]);
 useEffect(()=>{
  if(!identity?.isAdmin||identity.profileReview||identity.rolePreview||identity.mustChangePassword)return;
  function remember(){
   const menus:Record<string,string>={};
   document.querySelectorAll<HTMLElement>('[data-reload-menu]').forEach(el=>{
    if(el.dataset.reloadMenu&&el.dataset.reloadChoice&&!el.closest('[hidden]')&&el.getClientRects().length)
     menus[el.dataset.reloadMenu]=el.dataset.reloadChoice;
   });
   try{sessionStorage.setItem('hamnafas-admin-reload',JSON.stringify({account:identity!.userId,section:tab,target:workTarget,menus}));}catch{}
  }
  window.addEventListener('pagehide',remember);
  return ()=>window.removeEventListener('pagehide',remember);
 },[identity,tab,workTarget]);
 const [batchScanPage,setBatchScanPage]=useState<{section:string;target:string;account:string;context:BatchScanContext}|null>(null);
 const scanAccount=JSON.stringify([identity?.userId,identity?.profileReview,identity?.permissions,scanWorkspace]);
 const [hospitalCartableRestore,setHospitalCartableRestore]=useState<{scope:string;origin:HospitalCartableOrigin}|null>(null);
 useEffect(()=>setHospitalCartableRestore(null),[hospitalManagerScope]);
 const navigationHistory=useRef<{section:string;target:string;hospital?:{scope:string;origin:HospitalCartableOrigin}}[]>([]);
 const pendingHospitalReturn=tab==='hospital'?navigationHistory.current.at(-1)?.hospital:undefined;
 const hospitalReturn=pendingHospitalReturn?.scope===hospitalManagerScope?pendingHospitalReturn?.origin:undefined;
 const warehouseHistory=useRef<{section:string;target:string}[]>([]);
 const warehouseRolePage=warehouseRoleWorkspace&&tab!=='home'&&tab!=='role-testing';
 async function changePreview(id:string,buyerId='',destination:'role-testing'|'home'='role-testing'){
  if(changingPreview.current||!identity)return;
  changingPreview.current=true;
  const request=++sessionRequest.current;
  try{
   await postRolePreview(id,buyerId);
   const account=await readSession();
   if(request!==sessionRequest.current||principal.current?.userId!==identity.userId)return;
   if(account.userId!==identity.userId||(account.profileReview?.id||'')!==id||(!id&&!account.isAdmin))
    throw Error('نشست کاربری تغییر کرده است. صفحه را تازه کنید.');
   navigationHistory.current=[];
   warehouseHistory.current=[];
   setWarehouseMenu('');setEmployeeWorkspace(null);setHospitalCartableRestore(null);
   setSelected(null);setForm(null);setRestoredRoute(null);
   resetPageNavigation(destination,id);
   void loadWorkspace(account);
  }finally{changingPreview.current=false;if(request===sessionRequest.current)setLoading(false)}
 }
 function leavePreview(destination:'role-testing'|'home'){
  void changePreview('','',destination).catch(()=>setMessage('خروج از پیش‌نمایش تأیید نشد. دوباره تلاش کنید.'));
 }
 function goHome(){
  const review=identity?.profileReview;
  if(!navigate(review?'role-testing':'home',review?.id||''))return;
  navigationHistory.current=[];
  warehouseHistory.current=[];
  setWarehouseMenu('');
  if(selectedRole?.id!=='home-sales')setEmployeeWorkspace(null);
  setSelected(null);
  setForm(null);
  setAssistantWorkspace(null);
 }
 function resetPageNavigation(section:string,target:string){
  setBatchScanPage(null);
  setAssistantWorkspace(null);setWorkTarget(target);setTab(section);setBreadcrumbSegments([]);setQuery("");setFilter("all");
 }
 function goBack(){
  if(changingPreview.current)return;
  setHospitalCartableRestore(null);
  if(warehouseRolePage){
   const previous=warehouseHistory.current.pop();
   if(previous){
    if(previous.section!==tab)navigationHistory.current.pop();
    resetPageNavigation(previous.section,previous.target);
    return;
   }
   const review=identity?.profileReview;
   resetPageNavigation(review?'role-testing':'home',review?.id||'');
   return;
  }
  if(centralWorkspace&&warehouseMenu&&(tab==='home'||tab==='role-testing')){setWarehouseMenu('');return;}
  if(tab==='home'&&selectedRole&&identity){setEmployeeWorkspace({accountId:identity.userId,id:'personal'});return;}
  const roleId=identity?.profileReview?.id;
  if(tab==='role-testing'){
   if(roleId)leavePreview('role-testing');
   else goHome();
   return;
  }
  let entry=navigationHistory.current.pop();
  while(entry&&entry.section!=="home"&&!visibleSections.some(s=>s.key===entry?.section)&&!(identity?.isAdmin&&entry.section==="users"||(identity?.isAdmin||roleId)&&entry.section==="role-testing"))entry=navigationHistory.current.pop();
  if(entry){
   if(roleId&&(entry.section==='home'||entry.section==='role-testing'&&entry.target!==roleId)){
    resetPageNavigation('role-testing',roleId);return;
   }
   if(entry.hospital&&entry.hospital.scope===hospitalManagerScope)setHospitalCartableRestore(entry.hospital);
   resetPageNavigation(entry.section,entry.target);
   return;
  }
  if(hasActivationCenter&&(workTarget==='from-activation-center'||tab==='activation-center'&&workTarget==='activation-report')){
   resetPageNavigation('activation-center','');return;
  }
  if(roleId){resetPageNavigation("role-testing",roleId);return;}
  resetPageNavigation("home","");
 }
 function navigate(t:string,target="",batchScan?:BatchScanContext,origin?:HospitalCartableOrigin){if(changingPreview.current)return false;if(t==='finance-control'&&target==='finance-assets'){window.location.assign('/premises?from=finance-director');return true}if(t==='assets'&&target==='company-premises'){window.location.assign('/premises');return true}if(t==='personnel'&&target==='company-fleet'){window.location.assign(officeManagerWorkspace?'/fleet?from=office-manager':'/fleet');return true}if(t==="assets"&&!visibleSections.some(s=>s.key==="assets")){window.dispatchEvent(new CustomEvent("nafasyar-assets",{detail:{id:target}}));return true;}const destination=identity?sectionDestination(identity,t,target):{section:t,target};t=destination.section;target=destination.target;if(t!=="home"&&!((identity?.isAdmin&&t==="users"||(identity?.isAdmin||identity?.profileReview)&&t==="role-testing"))&&!visibleSections.some(s=>s.key===t))return false;if(warehouseRoleWorkspace&&(t!==tab||target!==workTarget)){if(!warehouseRolePage)warehouseHistory.current=[];warehouseHistory.current.push({section:tab,target:workTarget});}if(t!==tab||(!warehouseRoleWorkspace&&target!==workTarget)){
  const hospital=origin&&hospitalManagerScope&&t==='hospital'?{scope:hospitalManagerScope,origin}:undefined;
  navigationHistory.current.push({section:tab,target:workTarget,hospital});
 }setHospitalCartableRestore(null);setAssistantWorkspace(current=>current&&(current.section!==t||!!target)?null:current);setBatchScanPage(batchScan?{section:t,target,account:scanAccount,context:batchScan}:null);setWorkTarget(target);setTab(t);setBreadcrumbSegments([]);setQuery("");setFilter("all");window.dispatchEvent(new CustomEvent("nafasyar-pair-navigation",{detail:{section:t,target}}));return true;}
 async function exitRolePreview(){const r=await fetch('/api/role-preview',{method:'DELETE'});if(!r.ok){setMessage('پایان آزمایش انجام نشد؛ دوباره تلاش کنید.');return;}window.location.reload();}
 function start(k:Kind,initial:Record<string,string>={}){if(k==="service"&&(identity?.isAdmin||identity?.permissions.serviceRoles?.length)){setSelected(null);navigate("after-sales");return;}if(k==="event"){setSelected(null);navigate("event");return;}if(k==="batch"&&(identity?.isAdmin||identity?.permissions.flowRoles?.includes("inventory"))){setSelected(null);navigate("flow");return;}if(k==="distribution"){setDistributionSerial(initial.serial||"");navigate("distribution");return;}if(!canWrite(k)){setMessage("مجوز ثبت در این بخش ندارید.");return;}setEditing(null);setForm(k);if(k==="product")productCreateRequest.current=null;setDraft(k==="product"?{...initial}:{date:localDay(),...initial});setFormError("");setSelected(null);}
 async function submit(e:React.FormEvent){e.preventDefault();if(!form||busy)return;setFormError("");if(demo){setFormError("برای ثبت اطلاعات، ابتدا به «اطلاعات شرکت» بروید.");return;}setBusy(true);try{if(form==="product"&&!editing){const signature=JSON.stringify(draft);if(productCreateRequest.current?.signature!==signature)productCreateRequest.current={signature,id:crypto.randomUUID()};}const result=form==="product"&&editing
 ?await saveProductEdit(editing,draft,identity?.userId||"")
 :await (async()=>{const res=await fetch("/api/records",{method:editing?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(editing?{id:editing.id,data:draft,previous:JSON.stringify(editing.data)}:{kind:form,data:draft,...(form==="product"?{requestId:productCreateRequest.current?.id}:{})})});const result=await res.json() as {error?:string;record:Row};if(!res.ok)throw new Error(result.error);return result;})();
if(form==="product"&&!editing)productCreateRequest.current=null;setLive(prev=>[result.record,...prev.filter(r=>r.id!==result.record.id)]);setMessage("اطلاعات با موفقیت ذخیره شد.");if(result.record.kind==="batch"||result.record.kind==="product")setSelected(result.record);setForm(null);setEditing(null);}catch(e){setFormError(e instanceof Error?e.message:"ذخیره انجام نشد.");}finally{setBusy(false)}}
 function editableKeys(row:Row){if(identity?.isAdmin&&row.kind==="batch")return row.data.partCode?adminBatchEditable:[...adminBatchEditable,"partCode"];return editable[row.kind]||[];}
 function editRecord(row:Row){if(row.kind==="product")setProductEditSection(row.data.status===productDraftStatus?"basics":"bom");setEditing(row);setDraft({...row.data});setForm(row.kind);setFormError("");setDeleteError(null);setSelected(null);}
 function canDeleteRecord(kind:Kind){return kind==="product"?(identity?.isAdmin||identity?.profileReview?.id==="technical"):kind==="batch"&&identity?.isAdmin;}
 async function deleteRecord(row:Row){if(!canDeleteRecord(row.kind)||busy)return;setDeleteError(null);if(demo){setMessage("برای حذف، ابتدا وارد اطلاعات شرکت شوید؛ داده‌های نمونه قابل حذف نیستند.");return;}if(!window.confirm("آیا «"+label(row)+"» حذف شود؟ این کار قابل بازگشت نیست. موارد دارای سابقه یا پیوست حذف نمی‌شوند."))return;setBusy(true);try{const response=await fetch("/api/records",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:row.id,previous:JSON.stringify(row.data),confirmed:true})});const result=await response.json() as {error?:string};if(!response.ok)throw new Error(result.error||"حذف انجام نشد.");setLive(previous=>previous.filter(r=>r.id!==row.id));setSelected(null);setMessage("حذف شد؛ سابقه عملیات برای مدیر محفوظ است.");}catch(e){const message=e instanceof Error?e.message:"حذف انجام نشد.";setDeleteError({id:row.id,message});}finally{setBusy(false);}}
 function exportData(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),mode:demo?"demo":"real",records:rows,calendar:"persian",timeZone:"Asia/Tehran",displayRecords:calendarDisplay(rows)},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="nafasyar-trace-"+(demo?"demo":"records")+".json";a.click();URL.revokeObjectURL(url);}
 function match(r:Row){const q=query.toLowerCase().trim();if(!q)return true;let values=JSON.stringify(r.data);if(r.data.device)values+=refLabel(r.data.device);if(r.kind==="device")values+=events(r.id).map(e=>refLabel(e.data.batch)).join(" ");return values.toLowerCase().includes(q);}
 const current=tab==="overview"||tab==="users"?[]:of(tab as Kind).filter(r=>match(r)&&(filter==="all"||(r.kind==="device"?status(r):r.data.status||r.data.stage)===filter));
 function recordTable(list:Row[],kind:Kind,allowCreate=false){const headers:Record<Kind,string[]>={product:["کد / نام محصول","خانواده / مدل","گارانتی (ماه)","وضعیت",""],device:["سریال / مدل","نسخه طراحی","آخرین مرحله","تاریخ تولید",""],batch:["کد بچ / قطعه","تأمین‌کننده","مقدار ورودی","کنترل ورودی",""],event:["دستگاه","مرحله","مسئول","تاریخ",""],service:["دستگاه / شکایت","کارکرد","کارشناس","وضعیت",""],action:["موضوع","مسئول","مهلت","وضعیت",""],distribution:["سریال","نماینده","مشتری","وضعیت",""],firmware:["نام","نسخه","مدل","فایل",""]};return list.length?<Table><TableHeader><TableRow>{headers[kind].map((h,i)=><TableHead className="tablehead" key={i}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{list.map(r=><TableRow key={r.id}>
 <TableCell className="tablecell">{kind==="product"&&<ProductThumbnail productId={r.id} name={r.data.name}/>}{kind==="device"&&<ProductThumbnail productId={r.data.product} name={r.data.productName||r.data.model}/>}<button className="link" onClick={()=>setSelected(r)}>{kind==="product"?<><span className="code">{r.data.code}</span><p className="subtle">{r.data.name}</p></>:kind==="device"||kind==="batch"?<><span className="code">{r.data.code}</span><p className="subtle">{r.data.model||r.data.part}</p></>:kind==="action"?r.data.title:<><span className="code">{refLabel(r.data.device)}</span>{kind==="service"&&<p className="subtle">{r.data.complaint}</p>}</>}</button></TableCell>
 <TableCell className="tablecell">{kind==="product"?<>{r.data.group}<p className="subtle">{r.data.model}</p></>:kind==="device"?<span className="code">{r.data.design}</span>:kind==="batch"?r.data.supplier:kind==="event"?<Badge value={r.data.stage}/>:kind==="service"?num(Number(r.data.hours))+" ساعت":r.data.owner}</TableCell>
 <TableCell className="tablecell">{kind==="product"?(productProductionMode(r.data)==='project'?'طبق قرارداد پروژه':String(r.data.warrantyMonths??'').trim()?num(Number(r.data.warrantyMonths)):'مشخص نشده'):kind==="device"?<Badge value={status(r)}/>:kind==="batch"?num(Number(r.data.quantity))+" "+r.data.unit:kind==="action"?date(r.data.due):r.data.operator}</TableCell>
 <TableCell className="tablecell">{kind==="device"||kind==="event"?date(r.data.date):<Badge value={r.data.status}/>}</TableCell>
 <TableCell className="tablecell"><div className="tools"><button className="link" onClick={()=>{setDeleteError(null);setSelected(r)}} aria-label={"مشاهده "+label(r)}><ArrowUpLeft size={18}/></button>{identity?.isAdmin&&["batch","product"].includes(kind)&&<button className="btn" onClick={()=>editRecord(r)} disabled={busy}>{kind==="product"?"ویرایش شناسنامه":"ویرایش"}</button>}{canDeleteRecord(kind)&&<button className="btn" onClick={()=>void deleteRecord(r)} disabled={busy||demo} title={demo?"برای حذف به اطلاعات شرکت بروید":"حذف مورد بدون سابقه و پیوست"}>حذف</button>}</div>{deleteError?.id===r.id&&<p className="notice error" role="alert">{deleteError.message}</p>}</TableCell>
 </TableRow>)}</TableBody></Table>:<div className="empty"><Box size={30}/><h3>رکوردی پیدا نشد</h3><p className="subtle">{query||filter!=="all"?"جست‌وجو یا فیلتر را تغییر بدهید.":allowCreate?"با ثبت اولین "+names[kind]+" شروع کنید.":"سابقه‌ای برای نمایش وجود ندارد."}</p>{allowCreate&&!query&&filter==="all"&&canWrite(kind)&&<button className="btn primary" style={{marginTop:15}} onClick={()=>start(kind)}>ثبت {names[kind]}<Plus size={16}/></button>}</div>}
 const detail=selected?find(selected.id)||selected:null;
 if(!identity||loginScreen)return <LoginScreen error={error} onCheck={()=>{void reload()}} onLogin={()=>{setLoginScreen(false);void reload()}}/>;
 if(identity.mustChangePassword)return <main className="access-gate" dir="rtl"><AccountCredentials key={identity.userId} accountId={identity.userId} username={identity.username} required/><button className="btn" onClick={async()=>{await fetch("/api/auth/logout",{method:"POST"});notifyAccountChange();window.location.assign("/")}}>خروج از حساب</button></main>;
 const pageTitle=tab==="home"?"خانهٔ من":tab==="overview"?"نمای کلی":tab==="users"?"افراد و نقش‌ها":tab==="role-testing"?"پروفایل نقش‌ها":visibleSections.find(s=>s.key===tab)?.title;
 const representativePartsPage=!!identity.permissions.serviceAgentId&&tab==='after-sales'&&workTarget.startsWith('service-parts:');
 const breadcrumbPath=breadcrumbSegments.length>1?breadcrumbSegments.slice(1):breadcrumbSegments;
 const activeBatchScan=!demo&&batchScanPage?.account===scanAccount&&batchScanPage.section===tab&&batchScanPage.target===workTarget?batchScanPage.context:null;
 const scanInHeader=!demo&&!(helperWorkspace&&(tab==='home'||tab==='role-testing'))&&(!!scanWorkspace||!identity.isAdmin&&internalWarehouseUser(identity)&&
  (identity.permissions.flowRoles?.includes('inventory')||identity.permissions.warehouseResponsibilities?.some(r=>r.role==='inventory')));
 const lineFocus=lineStoreWorkspace&&workTarget?.startsWith('worker-custody:')?workTarget.slice('worker-custody:'.length):'';
 const lineStoreHome=lineStoreWorkspace&&(tab==='home'||tab==='role-testing'&&workTarget===lineStoreScanWorkspace);
 return <AdminReloadMenus.Provider value={restoredRoute?.menus||null}><BatchScanProvider value={activeBatchScan}><HospitalCartableNavigationContext.Provider value={hospitalManagerScope?{open:(target,origin)=>navigate('hospital',target,undefined,origin),restore:hospitalCartableRestore?.scope===hospitalManagerScope?hospitalCartableRestore.origin:undefined}:null}><LayoutAccountProvider onBack={goBack} preferRootBack={warehouseRolePage} onOpenTasks={visibleSections.some(s=>s.key==="tasks")?()=>navigate("tasks"):undefined} key={identity.userId+accessVersion} accountId={identity.userId} activeSection={tab}><>{showAssistantDock&&!identity.permissions.hospitalCenterId&&!isUnscopedRepresentative(identity)&&<AssistantChat launcherContainer={assistantLauncherContainer} panelContainer={assistantPanelContainer} onOpenChange={setAssistantDockOpen} workspace={assistantWorkspace?.accountId===identity.userId?assistantWorkspace:null} onWorkspace={form=>setAssistantWorkspace(form?{...form,section:sectionDestination(identity,form.section).section,accountId:identity.userId}:null)} onNavigate={section=>{if(section==="users"?identity.isAdmin:visibleSections.some(s=>s.key===sectionDestination(identity,section).section)){navigate(section)}}} onMutation={()=>{setAssistantRevision(n=>n+1);void reload()}} key={identity.userId} accountId={identity.userId} accountName={identity.username||identity.name} onAccountChanged={()=>{setIdentity(null);setLive([]);void reload()}} admin={identity.isAdmin} onSettings={()=>navigate("llm")}/>}<Tabs key={String(assistantRevision)+':'+(identity.profileReview?.id||'account')} value={tab} onValueChange={navigate} dir="rtl" orientation="vertical" className="workspace-tabs"><div className={"workspace-body"+(warehouseCompactAppearance(identity,tab)?" warehouse-compact-pilot":"")+(assistantDockOpen?" assistant-is-open":"")+(technicalWorkspace?" technical-design":"")}><header className="workspace-topbar"><nav className="workspace-breadcrumb" aria-label="مسیر صفحه"><>{(treasurerWorkspace||salesReviewHeader||centralWorkspace)&&<span className="role-brand-lockup treasurer-brand"><img src="/brand/nafasyar-logo.png" alt="نفس‌یار طب" width={52} height={32}/><strong>هم‌نفس</strong></span>}{foreignWorkspace&&<img src="/brand/nafasyar-logo.png" alt="نفس‌یار طب" width={84} height={44} style={{objectFit:"contain"}}/>}{!salesReviewHeader&&!foreignWorkspace&&!centralWorkspace&&(domesticWorkspace||technicalWorkspace||scanWorkspace||hospitalManagerScope||salesManagerWorkspace||officeManagerWorkspace)&&<span className="role-brand-lockup"><img src="/brand/nafasyar-icon.svg" alt="" width={36} height={36}/><strong>نفس‌یار طب</strong></span>}<WorkspaceBackButton label={hospitalReturn?.view==='cartable'?'بازگشت به کارتابل':hospitalReturn?.view==='role'?'بازگشت به خانهٔ نقش':undefined} visible={tab!=="home"||centralWorkspace&&!!warehouseMenu||foreignWorkspace&&(identity.assignedWorkspaces?.length||0)>1}/></> {identity.profileReview?<button type="button" className="workspace-crumb-link" onClick={()=>leavePreview('home')}>خانهٔ مدیر</button>:<button type="button" className="workspace-crumb-link" onClick={goHome}>خانه</button>}{tab!=="home"&&(representativePartsPage?<><ChevronLeft size={14} aria-hidden="true"/><button type="button" className="workspace-crumb-link" onClick={()=>navigate(identity.profileReview?"role-testing":"home",identity.profileReview?.id||"")}>نماینده خدمات پس از فروش خانگی</button><ChevronLeft size={14} aria-hidden="true"/><strong aria-current="page">سفارش قطعه</strong></>:<><ChevronLeft size={14} aria-hidden="true"/><button type="button" className="workspace-crumb-link" onClick={()=>navigate(tab)}>{pageTitle}</button>{breadcrumbPath.map((segment,index)=><span className="workspace-crumb-part" key={index}><ChevronLeft size={14} aria-hidden="true"/><strong aria-current={index===breadcrumbPath.length-1?"page":undefined}>{segment}</strong></span>)}</>)}{identity.isAdmin && <small style={{whiteSpace:"nowrap"}}>نسخهٔ سامانه {releaseNumber.toLocaleString("fa-IR",{useGrouping:false})}</small>}</nav>{scanInHeader&&!lineStoreHome&&<WorkflowScanButton/>}<button className="btn workspace-exit" onClick={identity.rolePreview?()=>void exitRolePreview():async()=>{if(identity.authType==="password"){const r=await fetch("/api/auth/logout",{method:"POST"});if(!r.ok){setMessage("خروج انجام نشد؛ دوباره تلاش کنید.");return;}notifyAccountChange();sessionRequest.current++;setIdentity(null);setLive([]);}setLoginScreen(true)}}><LogOut size={18} aria-hidden="true"/>{identity.rolePreview?"پایان آزمایش نقش":identity.authType==="password"?"خروج از حساب":"ورود با حساب دیگر"}</button>{!demo&&!identity.permissions.hospitalCenterId&&visibleSections.some(s=>s.key==="tasks")&&<MessengerLauncher accountId={identity.userId} workspace={cartableWorkspace} key={JSON.stringify([pairScopeKey(identity),cartableWorkspace])}/>}{showAssistantDock&&<div className="workspace-assistant-slot" ref={setAssistantLauncherContainer}/>}{!identity.permissions.hospitalCenterId&&<UserProfile support={workAccount&&!identity.permissions.salesAgentId&&!identity.permissions.serviceAgentId?(identity.isAdmin?"مرکز پشتیبانی":"پشتیبانی آنلاین"):undefined} key={"profile:"+identity.userId} accountId={identity.userId} name={identity.name} onAssets={()=>window.dispatchEvent(new Event("nafasyar-assets"))} onPersonnel={visibleSections.some(s=>s.key==="personnel")?()=>{navigate("personnel")}:undefined}/>}{!identity.permissions.hospitalCenterId&&<DevelopmentNotifier key={"development:"+identity.userId} accountId={identity.userId} onOpen={()=>{navigate("development")}}/>}</header>{showAssistantDock&&<aside className="workspace-assistant-panel" ref={setAssistantPanelContainer} aria-label="دستیار"/>}

  <main className={"shell"+(tab==="home"?" personal-home-shell":"")}><ReleaseNotice version={availableRelease}/>{identity.actingRole&&<RoleOperationBanner key={identity.actingRole.selection} name={identity.name} role={identity.actingRole} exit={async()=>{await postRolePreview('','',false,identity.actingRole!.selection);window.location.replace('/')}}/>}{reviewProfile&&tab!=="role-testing"&&<div className="notice" role="status" style={{display:"flex",gap:12,alignItems:"center",justifyContent:"space-between"}}><span>بررسی پروفایل نقش: <strong>{reviewProfile.title}</strong>{isUnscopedRepresentative(identity)&&" · داده‌های آزمایشی"} · عملیات با حساب مدیر</span><button className="btn" onClick={goHome}>بازگشت به پروفایل و کارتابل</button></div>}{identity.rolePreview&&<div className="notice" role="status" style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><span>آزمایش نقش: <strong>{identity.name}</strong> · داده‌های مشترک سامانه</span><button className="btn" onClick={()=>void exitRolePreview()}>پایان آزمایش نقش</button></div>}{!identity.permissions.hospitalCenterId&&<ResetNotice key={identity.userId} accountId={identity.userId} admin={identity.isAdmin} onOpen={()=>navigate("system-reset")}/>}
 {!demo&&error&&<div className="notice error" role="alert" style={{marginTop:12}}>{error}<button className="link" onClick={reload}>تلاش مجدد</button></div>}{message&&<div className="notice" role="status" style={{marginTop:12}}>{message}<button onClick={()=>setMessage("")} aria-label="بستن پیام">×</button></div>}
 {showAssistantDock&&!demo&&assistantWorkspace?.accountId===identity.userId&&assistantWorkspace.section===tab&&<AssistantWorkspace form={assistantWorkspace} accountId={identity.userId} onChange={form=>{setAssistantWorkspace({...form,section:sectionDestination(identity,form.section).section,accountId:identity.userId});if(form.section!==tab)navigate(form.section)}} onClose={()=>setAssistantWorkspace(null)} onSaved={()=>{setAssistantRevision(n=>n+1);void reload()}}/>}
 {!demo&&pairWorkspaceAvailable(identity,tab,workTarget)&&<DevicePairWorkspace roleLabel={pairRoleLabel(identity)} profileWorkspace={!!identity.profileReview} key={pairScopeKey(identity)} accountKey={pairScopeKey(identity)} section={tab} target={workTarget} onNavigate={navigate}/>}{!demo&&!identity.permissions.hospitalCenterId&&<WorkflowScanner user={identity} workspace={scanWorkspace} accountKey={scanAccount} onNavigate={navigate}/>}
 {activeBatchScan&&<BatchScanProcessPassport key={activeBatchScan.passport.batchCode+":"+workTarget} context={activeBatchScan}/>}
 {hasActivationCenter&&<TabsContent value="activation-center">
  {workTarget==='activation-report'
   ?<ActivationCenterReport accountId={identity.userId} onBack={goBack}/>
   :<ActivationCenter onOpen={id=>id==='activation-report'?navigate('activation-center',id):navigate(id,'from-activation-center')}/>}
 </TabsContent>}
 <TabsContent value="home">
 {!identity.isAdmin&&!officeManagerWorkspace&&!identity.permissions.salesAgentId&&!identity.permissions.serviceAgentId&&!identity.permissions.hospitalCenterId&&<FleetEntry key={identity.userId+accessVersion} user={identity}/>}
 {!identity.isAdmin&&!identity.profileReview&&!identity.rolePreview&&selectedRole?.id!=='central-store-helper'&&<WarehouseHelpers key={'helpers:'+identity.userId+accessVersion}/>}
 {workAccount&&identity?.isAdmin&&<ClockAlert/>}
 {workAccount&&identity&&!identity.permissions.hospitalCenterId&&!identity.permissions.salesAgentId&&!identity.permissions.serviceAgentId&&<OnlineSupport key={workAccount} account={workAccount} manager={identity.isAdmin}/>}
 {workAccount&&<DailyWorkNotice/>}
 {identity.permissions.salesAgentId&&identity.permissions.serviceAgentId&&!identity.profileReview?<section className="employee-workspaces" aria-label="نقش‌های نمایندگی"><h2>نقش‌های من</h2><div className="employee-workspace-grid"><button type="button" className="employee-workspace-tile" onClick={()=>navigate("sales","rep-dashboard")}><span className="employee-service-icon"><Boxes size={20}/></span><strong>نمایندگی فروش</strong></button><button type="button" className="employee-workspace-tile" onClick={()=>navigate("after-sales","service-rep-dashboard")}><span className="employee-service-icon"><Wrench size={20}/></span><strong>نمایندگی خدمات</strong></button></div></section>:identity.permissions.serviceAgentId&&!identity.assignedWorkspaces?.length&&identity.permissions.serviceDomains?.includes("home")&&!identity.profileReview?<ServiceRepresentativeDashboard key={identity.userId} user={identity} onNavigate={navigate}/>:identity.permissions.salesAgentId&&!identity.assignedWorkspaces?.length&&!identity.profileReview?<SalesPanel key={identity.userId} targetId="rep-dashboard" demo={demo} onNavigate={navigate}/>:employeeHomeAvailable(identity)?<EmployeeHome warehouseMenu={warehouseMenu} onWarehouseMenuChange={setWarehouseMenu} workspace={employeeWorkspace} onWorkspaceChange={setEmployeeWorkspace} key={identity.userId} user={identity} apps={financeHomeApps(warehouseHomeApps(serviceHomeApps(homeSections,identity),identity),identity)} onNavigate={navigate}/>:<PersonalHome aliases={{...warehouseHomeAliases(identity),...financeHomeAliases(identity)}} key={identity.userId} accountId={identity.userId} name={identity.name} apps={[...financeHomeApps(warehouseHomeApps(serviceHomeApps(homeSections,identity),identity),identity),...(identity.isAdmin?[{key:"users",title:"افراد و نقش‌ها",icon:Users}]:[]),...(!demo&&identity.isAdmin&&!identity.profileReview&&!identity.rolePreview?[{key:"admin-sms",title:"پیامک",icon:MessageSquare,control:<button onClick={()=>window.location.assign("/admin/sms-test")}/>},{key:"admin-finnotech",title:"استعلام قبوض",icon:Activity,control:<button onClick={()=>window.location.assign("/admin/finnotech")}/>},{key:"daily-work",title:dailyWorkTitle,icon:Activity,control:<button onClick={()=>window.location.assign("/admin/daily-work")}/>},{key:"test-sales-orders",title:"سفارش‌های آزمایشی فروش",icon:PackageX,control:<button onClick={()=>window.location.assign("/admin/test-sales-orders")}/>}]:[]),...((identity.isAdmin||identity.profileReview)?[{key:"role-testing",title:"پروفایل نقش‌ها",icon:FlaskConical}]:[])]} onNavigate={navigate}/>} {tab==='home'&&!employeeHomeAvailable(identity)&&visibleSections.some(s=>s.key==='tasks')&&<RoleTaskTools key={pairScopeKey(identity)} accountId={identity.userId} profileId={identity.profileReview?.id||''} roleSample={isUnscopedRepresentative(identity)} onNavigate={navigate}/>}</TabsContent>{(identity.isAdmin||identity.profileReview)&&<TabsContent value="role-testing"><RoleTestingPanel user={identity} changePreview={changePreview} centralWarehouseTools={centralPreview?<CentralWarehousePreview user={identity} menus={centralWarehouseMenus(identity)} activeId={warehouseMenu} onSelect={setWarehouseMenu} onNavigate={navigate}/>:undefined} officeServiceDashboard={<ServiceOfficeWorkspace customerWorkspace={customerWorkspace} user={identity} onNavigate={navigate}/>} serviceRepresentativeDashboard={<ServiceRepresentativeDashboard user={identity} onNavigate={navigate}/>} representativeDashboard={<SalesPanel targetId="rep-dashboard" demo={demo} onNavigate={navigate}/>} onAccessChanged={reload} targetId={workTarget} onNavigate={navigate} onProfile={setReviewProfile}/>{tab==='role-testing'&&!!workTarget&&workTarget!=='home-service'&&identity.profileReview?.id===workTarget&&visibleSections.some(s=>s.key==='tasks')&&<RoleTaskTools key={pairScopeKey(identity)} accountId={identity.userId} profileId={identity.profileReview?.id||''} roleSample={isUnscopedRepresentative(identity)} onNavigate={navigate}/>}</TabsContent>}{tab==="overview"&&<div className="stats">{[{kind:"device",n:devices.length,t:"دستگاه ثبت‌شده",i:PackageCheck},{kind:"batch",n:batches.length,t:"بچ قابل رهگیری",i:Boxes},{kind:"service",n:openServices.length,t:"پرونده خدمات باز",i:Wrench,w:true},{kind:"action",n:openActions.length,t:"اقدام اصلاحی باز",i:ShieldCheck,w:true}].filter(s=>canRead(s.kind as Kind)).map(s=><div className={"stat "+(s.w?"warn":"")} key={s.t} role={s.kind==="device"?"button":undefined} tabIndex={s.kind==="device"?0:undefined} aria-label={s.kind==="device"?"باز کردن گزارش تولید و فعال‌سازی":undefined} style={s.kind==="device"?{cursor:"pointer"}:undefined} onClick={()=>{if(s.kind==="device")navigate("analytics")}} onKeyDown={e=>{if(s.kind==="device"&&(e.key==="Enter"||e.key===" ")){e.preventDefault();navigate("analytics")}}}><div><p className="subtle">{s.t}</p><strong>{!demo&&loading?"…":num(s.n)}</strong></div><s.i/></div>)}</div>}

 {visibleSections.some(s=>s.key==="routine-production")&&<TabsContent value="routine-production">{!demo&&lineCustodySection(lineFocus)?<LineStoreCustody key={lineFocus} focus={lineFocus}/>:<RoutineProductionPanel targetId={workTarget} demo={demo} finishedProduction={(identity.isAdmin||!!identity.permissions.flowRoles?.length)?((sourcePlanId,onRoutineSaved,deviceId)=><MaterialFlow targetId={deviceId||""} key={deviceId||sourcePlanId||"production"} initialSourcingPlanId={sourcePlanId} allowedTabs={["plans","builds","analysis"]} initialTab="plans" demo={demo} onSaved={()=>{void reload();onRoutineSaved()}} onOpen={setSelected}/>):undefined}/>}</TabsContent>}{tab==="overview"&&<TabsContent value="overview"><section className="daily-actions" aria-label="کارهای روزانه">{[
 {kind:"device" as Kind,title:"تولید و چاپ سریال",description:"رزرو شماره و آماده‌سازی برچسب",icon:PackageCheck,action:()=>navigate("serials")},
 {kind:"event" as Kind,title:"ثبت برگ تولید",description:"برگ تولید و انتقال به محصول نهایی",icon:Factory,action:()=>start("event")},
 {kind:"service" as Kind,title:"ثبت گزارش خدمات",description:"عیب، تعمیر و بازخورد مشتری",icon:Wrench,action:()=>start("service")},
 {kind:"action" as Kind,title:"پیگیری اقدامات",description:"بررسی پیشرفت و اثربخشی",icon:ClipboardCheck,action:()=>navigate("action")},
 {kind:"batch" as Kind,title:"ثبت بچ قطعات",description:"ورود مواد و کنترل کیفیت",icon:Boxes,action:()=>start("batch")}
 ].filter(a=>a.kind==="action"?canRead(a.kind):canWrite(a.kind)).slice(0,4).map(a=><button className="daily-action" key={a.title} onClick={a.action}><span className="daily-action-icon"><a.icon size={24} aria-hidden="true"/></span><strong>{a.title}</strong><span>{a.description}</span><ArrowUpLeft className="action-arrow" size={18}/></button>)}</section>{canRead("device")&&<div className="panel"><div className="panelhead"><div><h2>شناسنامه دستگاه‌ها</h2><p className="subtle">رد قطعات، رویدادهای تولید و سوابق خدمات در یک نگاه</p></div><button className="link" onClick={()=>navigate("device")}>همه دستگاه‌ها <ArrowUpLeft size={16} style={{display:"inline"}}/></button></div>{recordTable(devices.slice(0,5),"device")}</div>}
 <div className="twocol">{canRead("action")&&<section className="panel"><div className="panelhead"><h2>پیگیری‌های کیفیت</h2><span className="badge warn">{num(openActions.length)} اقدام باز</span></div><div className="inside">{openActions.length?openActions.slice(0,4).map(a=><div className="recordline" key={a.id}><div><button className="link" onClick={()=>setSelected(a)}>{a.data.title}</button><p className="subtle">{a.data.owner} · مهلت {date(a.data.due)}</p></div><Badge value={a.data.status}/></div>):<p className="subtle">اقدام اصلاحی بازی ثبت نشده است.</p>}{canWrite("action")&&<button className="btn" style={{marginTop:18}} onClick={()=>start("action")}><Plus size={16}/>ثبت اقدام اصلاحی</button>}</div></section>}
 {canRead("batch")&&canRead("service")&&canRead("device")&&<section className="panel"><div className="panelhead"><h2>گزارش خدمات به تفکیک بچ</h2></div><div className="inside">{batches.length?batches.slice(0,4).map(b=>{const ds=devices.filter(d=>events(d.id).some(e=>e.data.batch===b.id)||index.deviceServices.get(d.id)?.some(s=>s.data.replacement===b.id));const report=ds.filter(d=>index.deviceServices.has(d.id));return <div className="recordline" key={b.id}><div style={{width:"100%"}}><div style={{display:"flex",justifyContent:"space-between",gap:10}}><button className="link code" onClick={()=>setSelected(b)}>{b.data.code}</button><span className="subtle">{num(report.length)} از {num(ds.length)} دستگاه</span></div><div className="bar"><span style={{width:(ds.length?report.length/ds.length*100:0)+"%"}}/></div></div></div>}):<p className="subtle">پس از ثبت قطعات مصرفی، مقایسه در این بخش نمایش داده می‌شود.</p>}</div><p className="footnote">وجود گزارش خدمات به معنی خرابی این قطعه نیست؛ عمر کارکرد دستگاه‌ها نیز ممکن است متفاوت باشد.</p></section>}</div>{!canRead("device")&&<div className="panel inside"><h2>بخش‌های در دسترس شما</h2><div className="tools" style={{marginTop:12}}>{visibleSections.filter(s=>s.key!=="overview").map(s=><button className="btn" key={s.key} onClick={()=>navigate(s.key)}>{s.title}</button>)}</div></div>}</TabsContent>}
 {visibleSections.some(s=>s.key==='batch')&&<TabsContent value="batch"><WarehouseHistoryPanel demo={demo}/></TabsContent>}{visibleSections.filter(section=>section.key===tab&&section.key!=='batch'&&recordTableSections.includes(section.key as Kind)).map(section=><TabsContent value={section.key} key={section.key}>{section.key==="product"&&<SemiMaster/>}{section.key==="device"&&<SerialSearch records={rows} disabled={!demo&&loading} onOpen={setSelected}/>}{section.key==="device"&&canWrite("device")&&canRead("product")&&<details className="detailsection"><summary>ثبت دستگاه‌های قبلی</summary><p className="subtle">برای ورود شناسنامه دستگاهی که قبلاً ساخته شده است؛ سریال و تاریخ واقعی را وارد کنید. این ثبت، تولید یا موجودی انبار ایجاد نمی‌کند. دستگاه جدید را از «تولید ← برنامه تولید روزانه» ثبت کنید.</p><button type="button" className="btn" onClick={()=>start("device")}>ثبت دستگاه قبلی</button></details>}<div className="panel"><div className="panelhead"><div className="search"><Search size={18}/><NumberInput fieldKey={"query"} aria-label="جست‌وجوی رکورد" placeholder={section.key==="device"?"جست‌وجوی سریال، مدل یا کد بچ…":"جست‌وجو در رکوردها…"} value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="tools"><Select dir="rtl" value={filter} onValueChange={setFilter}><SelectTrigger aria-label="فیلتر وضعیت"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">همه وضعیت‌ها</SelectItem>{Array.from(new Set(of(section.key as Kind).map(r=>r.kind==="device"?status(r):r.data.status||r.data.stage).filter(Boolean))).map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>{section.key==="device"&&<button className="btn" onClick={exportData} disabled={!demo&&(loading||!!error)} title="فایل JSON از همه رکوردهای رهگیری قابل‌دسترسی در محیط فعلی؛ شامل فایل‌های پیوست نیست."><Download size={16}/>خروجی داده‌های رهگیری (JSON)</button>}{section.key!=="device"&&canWrite(section.key as Kind)&&<button className="btn primary" onClick={()=>start(section.key as Kind)}><Plus size={16}/>ثبت {names[section.key as Kind]}</button>}</div></div>{!demo&&loading?<div className="empty" role="status">در حال دریافت اطلاعات…</div>:recordTable(current,section.key as Kind,section.key!=="device")}<div className="footnote">{num(current.length)} رکورد {demo?"نمونه":"ثبت‌شده"}{section.key==="device"&&" · برای باز کردن شناسنامه، روی سریال کلیک کنید."}{section.key==="product"&&" · دستگاه‌های جدید از برنامه تولید ایجاد می‌شوند. توقف تولید، سوابق قبلی را حفظ می‌کند."}</div></div></TabsContent>)}
 {visibleSections.some(s=>s.key==="qms")&&<TabsContent value="qms"><QmsPanel key={identity.userId} demo={demo} targetId={workTarget} onNavigate={navigate}/></TabsContent>}
 {visibleSections.some(s=>s.key==="assets")&&<TabsContent value="assets"><AssetsPanel key={identity.userId} demo={demo} targetId={workTarget} onNavigate={navigate}/></TabsContent>}
 {visibleSections.some(s=>s.key==="personnel")&&<TabsContent value="personnel">{((salesManagerWorkspace&&salesManager(identity))||(homeSalesWorkspace&&salesStaff(identity)))&&!demo&&workTarget==="missions:"?<SalesMissions targetId={workTarget} onNavigate={visibleSections.some(s=>s.key==="tasks")?navigate:undefined}/>:<PersonnelPanel demo={demo} targetId={workTarget} onBack={goBack} onNavigate={visibleSections.some(s=>s.key==="tasks")?navigate:undefined}/>}</TabsContent>}
 {visibleSections.some(s=>s.key==="reminders")&&<><TabsContent value="reminders"><RemindersPanel key={pairScopeKey(identity)+String(demo)} accountId={identity.userId} demo={demo} onOpenThread={id=>navigate("tasks",id)}/></TabsContent>{!demo&&<ReminderNotifier key={pairScopeKey(identity)} accountId={identity.userId} onOpen={()=>employeeHomeAvailable(identity)?navigate("tasks","personal-reminders"):navigate("reminders")}/>}</>}{visibleSections.some(s=>s.key==="pricing")&&<TabsContent value="pricing"><PricingPanel demo={demo}/></TabsContent>}{visibleSections.some(s=>s.key==="sales-bank")&&<TabsContent value="sales-bank"><SalesBankPanel key={identity.userId+':'+identity.profileReview?.id+':'+workTarget} roleTest={[salesBankTestTarget,bankTestGapTarget].some(prefix=>workTarget.startsWith(prefix))} targetId={[salesBankTestTarget,salesBankRowTarget,bankGapTarget,bankTestGapTarget].some(prefix=>workTarget.startsWith(prefix))?workTarget.slice(workTarget.indexOf(':')+1):''}/></TabsContent>}{visibleSections.some(s=>s.key==="treasury")&&<TabsContent value="treasury">{!demo&&(workTarget.startsWith(treasuryTestTarget)||workTarget.startsWith(treasuryDestinationTarget))?<TreasuryDestinationPanel key={identity.userId+':'+identity.profileReview?.id+':'+workTarget} test={workTarget.startsWith(treasuryTestTarget)} accountId={workTarget.slice(workTarget.indexOf(':')+1)}/>:<TreasuryPanel demo={demo} targetId={workTarget} onOpenDestinations={()=>navigate('treasury',treasuryDestinationTarget)}/>}</TabsContent>}{visibleSections.some(s=>s.key==="guarantees")&&<TabsContent value="guarantees"><GuaranteesPanel demo={demo} targetId={workTarget}/></TabsContent>}{visibleSections.some(s=>s.key==="oxygen-capacity")&&<TabsContent value="oxygen-capacity"><HospitalGasWorkspace canSurvey={!demo&&salesStaff(identity)}/></TabsContent>}{visibleSections.some(s=>s.key==="build-intake")&&<TabsContent value="build-intake"><BuildIntakePanel key={identity.userId} demo={demo} targetId={workTarget} onNavigate={navigate}/></TabsContent>}{visibleSections.some(s=>s.key==="build-projects")&&<TabsContent value="build-projects"><BuildProjectsPanel key={lineStoreWorkspace?"line-store":"company"} lineStore={lineStoreWorkspace} initialTab={lineStoreWorkspace?"execution":undefined} demo={demo} targetId={workTarget} onNavigate={navigate}/></TabsContent>}{visibleSections.some(s=>s.key==="costing")&&<TabsContent value="costing"><CostingPanel demo={demo} targetId={workTarget}/></TabsContent>}
 {visibleSections.some(s=>s.key==="sales-returns")&&<TabsContent value="sales-returns"><SalesReturnPanel targetId={workTarget} demo={demo}/></TabsContent>}{(financialAccess(identity,'control')||financialAccess(identity,'purchase')||accountingRoles(identity).read)&&<TabsContent value="finance-control"><FinanceControl accounting={accountingRoles(identity).read} write={financialAccess(identity,'control',true)} reports={financialAccess(identity,'control')} purchase={financialAccess(identity,'purchase')} targetId={workTarget} demo={demo}/></TabsContent>}
 <TabsContent value="llm-usage"><LlmUsagePanel key={identity.userId} accountId={identity.userId} demo={demo}/></TabsContent><TabsContent value="mobile-install"><MobileInstall/></TabsContent>{identity.isAdmin&&<TabsContent value="settings"><CompanySettings demo={demo}/></TabsContent>}{identity.isAdmin&&<TabsContent value="llm"><LlmSettings/></TabsContent>}
 {identity.isAdmin&&<TabsContent value="finance"><FinanceWorkspace user={identity} targetId={workTarget}/></TabsContent>}
 {visibleSections.some(s=>s.key==="analytics")&&<TabsContent value="analytics"><DeviceAnalytics key={demo?"demo":"real"} demo={demo} records={rows} onBack={workTarget==="from-activation-center"?goBack:()=>navigate("overview")}/></TabsContent>}
 {visibleSections.some(s=>s.key==="activation-history")&&<TabsContent value="activation-history"><ActivationHistoryPanel key={identity.userId+":"+(identity.profileReview?.id||selectedRole?.id||"")} accountId={identity.userId}/></TabsContent>}{visibleSections.some(s=>s.key==="phone-activation")&&<TabsContent value="phone-activation"><PhoneActivationPanel key={identity.userId+":"+(identity.profileReview?.id||selectedRole?.id||"")} accountId={identity.userId}/></TabsContent>}{visibleSections.some(s=>s.key==="activation-code")&&<TabsContent value="activation-code"><ActivationCodePanel key={identity.userId+String(demo)} accountId={identity.userId} demo={demo}/></TabsContent>}{visibleSections.some(s=>s.key==="hospital")&&<TabsContent value="hospital">{hospitalImportEnabled&&workTarget===hospitalImportTarget?<HospitalImportReview key={pairScopeKey(identity)} accountId={identity.userId}/>:<HospitalPanel targetId={workTarget} fromCartable={!!hospitalReturn} key={identity.userId+workTarget}/>}</TabsContent>}{visibleSections.some(s=>s.key==="sales")&&<TabsContent value="sales">{salesEvent?<EventDirectory key={identity.userId+":"+salesEvent} entry={salesEvent}/>:<SalesPanel bankAccess={salesManager(identity)?canUseSalesBank(identity):undefined} targetId={workTarget} key={identity.userId+(workTarget.startsWith("rep-")||workTarget.startsWith("sales-view:")?":"+workTarget:"")} demo={demo} onNavigate={navigate}/>}</TabsContent>}{visibleSections.some(s=>s.key==="transport")&&<TabsContent value="transport">{!demo&&workTarget?.startsWith('office-supply:')&&identity.permissions.transportRoles?.includes('manager')?<OfficePickup key={identity.userId+workTarget} target={workTarget} onBack={()=>navigate('tasks')}/>:<TransportPanel onNavigate={navigate} targetId={workTarget} key={identity.userId} user={identity} demo={demo}/>}</TabsContent>}{visibleSections.some(s=>s.key==="after-sales")&&<TabsContent value="after-sales">{identity.permissions.serviceAgentId&&workTarget==='service-rep-dashboard'?<ServiceRepresentativeDashboard user={identity} onNavigate={navigate}/>:<AfterSalesHub customerWorkspace={customerWorkspace} agencyWorkspace={agencyWorkspace} target={workTarget} key={identity.userId} user={identity} demo={demo} onNavigate={navigate} transportAvailable={visibleSections.some(s=>s.key==='transport')}/>}</TabsContent>}{visibleSections.some(s=>s.key==="sourcing")&&<TabsContent value="sourcing"><SourcingPanel targetId={workTarget} demo={demo} onNavigate={navigate} foreignWorkspace={foreignWorkspace} /></TabsContent>}{identity.isAdmin&&<TabsContent value="system-reset"><SystemResetPanel key={identity.userId} accountId={identity.userId}/></TabsContent>}<TabsContent value="development"><DevelopmentPanel targetId={workTarget} key={identity.userId+String(demo)} accountId={identity.userId} demo={demo} onReal={()=>{}}/></TabsContent><TabsContent value="tasks">{(!cartableWorkspace||cartableWorkspace==='production-worker'||workTarget.startsWith('project-daily:'))&&<ProjectDailyWork workersOnly targetId={workTarget}/>}<TasksPanel workspace={cartableWorkspace} roleSample={identity.profileReview?.id==='sales-representative'&&isUnscopedRepresentative(identity)} key={JSON.stringify([cartableWorkspace,identity.userId,identity.profileReview?.id])} demo={demo} onNavigate={navigate} targetId={workTarget}/></TabsContent>{!demo&&!identity.permissions.hospitalCenterId&&!(tab==='role-testing'&&!workTarget)&&<TaskNotifier workspace={cartableWorkspace} key={JSON.stringify([cartableWorkspace,identity.userId,identity.profileReview?.id,identity.profileReview?.buyerId,identity.profileReview?.missionId])} accountId={identity.userId} profile={identity.profileReview} onOpen={(section,target)=>{if(section!=="tasks"&&navigate(section,target))return;const view=section==="tasks"&&target==="inbox"?"inbox":"mine";if(navigate("tasks",section==="tasks"&&target?target:view))window.dispatchEvent(new CustomEvent("nafasyar-open-cartable-view",{detail:view}));}}/>} {visibleSections.some(s=>s.key==='warehouse')&&<TabsContent value="warehouse"><WarehouseHub workspace={warehouseWorkspace} scanInHeader={scanInHeader} lineOnly={lineStoreWorkspace} key={identity.userId+accessVersion+warehouseWorkspace} user={identity} records={rows} demo={demo} targetId={workTarget} onSaved={()=>void reload()} onOpen={setSelected} onNavigate={navigate}/></TabsContent>}{visibleSections.some(s=>s.key==="fulfillment")&&<TabsContent value="fulfillment"><FulfillmentPanel key={workTarget} handoffId={workTarget.startsWith("handoff-shortage:")?workTarget.slice("handoff-shortage:".length):""} demo={demo} onSaved={()=>void reload()}/></TabsContent>}{(identity.isAdmin||!!identity.permissions.flowRoles?.length||identity.permissions.supplyRoles?.includes("engineering"))&&<TabsContent value="flow"><MaterialFlow key={String(demo)+identity.userId+workTarget} targetId={workTarget} initialTab={identity.permissions.supplyRoles?.includes("engineering")&&!identity.permissions.flowRoles?.length?"materials":"tasks"} allowedTabs={identity.permissions.supplyRoles?.includes("engineering")&&!identity.permissions.flowRoles?.length?["materials"]:undefined} demo={demo} onSaved={()=>void reload()} onOpen={setSelected}/></TabsContent>}{canRead("event")&&<TabsContent value="event">{(identity.isAdmin||!!identity.permissions.flowRoles?.length)&&<MaterialFlow allowedTabs={["builds","analysis"]} initialTab="builds" demo={demo} onSaved={()=>void reload()} onOpen={setSelected}/>}<details><summary>برگ‌های تولید روش قبلی</summary><ProductionPanel records={rows} user={identity} demo={demo} onSaved={()=>void reload()}/></details></TabsContent>}{canRead("batch")&&<TabsContent value="inventory"><ProductionPanel view="stock" records={rows} user={identity} demo={demo} onSaved={()=>void reload()}/></TabsContent>}{canRead("device")&&<TabsContent value="serials">{identity.isAdmin&&!demo&&<div className="tools"><a className="btn" href="/api/label-templates?view=manage" target="_blank" rel="noopener noreferrer">مدیریت قالب‌های چاپ</a></div>}{(identity.isAdmin||!!identity.permissions.flowRoles?.length)&&<MaterialFlow allowedTabs={["plans","builds","analysis"]} initialTab="plans" demo={demo} onSaved={()=>void reload()} onOpen={setSelected}/>}<details><summary>رزروها و چاپ سریال روش قبلی</summary><SerialsPanel key={demo?"demo":"real"} records={rows} demo={demo} write={canWrite("device")} productRead={canRead("product")} onRegister={data=>start("device",data)} onOpen={setSelected}/></details></TabsContent>}{canRead("distribution")&&<TabsContent value="distribution"><DistributionPanel key={demo?"demo":"real"} records={rows} demo={demo} write={canWrite("distribution")} initialSerial={distributionSerial} onConsume={()=>setDistributionSerial("")} onOpen={setSelected} onSaved={newRows=>setLive(previous=>[...newRows,...previous.filter(r=>!newRows.some(n=>n.id===r.id))])}/></TabsContent>}{canRead("firmware")&&<TabsContent value="firmware"><FirmwarePanel key={demo?"demo":"real"} demo={demo} write={canWrite("firmware")} onSaved={row=>setLive(previous=>[row,...previous.filter(r=>r.id!==row.id)])}/></TabsContent>}{identity.isAdmin&&<TabsContent value="users"><UsersPanel owner={identity}/></TabsContent>}<div style={{display:"flex",justifyContent:"space-between",marginTop:24,gap:10}}><span className="subtle">{demo?"داده‌های آموزشی برای بررسی گردش کار":""}</span>{tab!=='warehouse'&&<button className="link subtle" onClick={reload} disabled={loading}><RefreshCw size={14} style={{display:"inline",marginLeft:6}}/>تازه‌سازی</button>}</div></main></div></Tabs>
 {!!form&&<Dialog open={!!form} onOpenChange={v=>{if(!v&&!busy)setForm(null)}}><DialogContent className={form==="product"&&editing?"modal product-passport-modal":"modal sm:max-w-2xl"} style={form==="product"&&editing?{width:"min(96vw, 1600px)",maxWidth:"none",height:"94dvh",maxHeight:"94dvh",overflowX:"hidden"}:undefined}><DialogTitle style={{paddingRight:22}}>{editing&&form==="product"?"ویرایش شناسنامه محصول · "+label(editing):!editing&&form==="device"?"ثبت دستگاه قبلی":<>{editing?"به‌روزرسانی":"ثبت"} {form?names[form]:""}</>}</DialogTitle><DialogDescription>{demo?"برای ثبت، به محیط اطلاعات شرکت بروید.":form==="product"&&!editing?"برای ذخیره پیش‌نویس، نام محصول کافی است. کد داخلی را هم‌نفس می‌سازد.":"موارد ستاره‌دار الزامی‌اند. تاریخ را با تقویم انتخاب کنید."}</DialogDescription>{form==="product"&&editing&&<SubprogramNavigation items={[["basics","مشخصات محصول"],["photos","عکس‌های محصول"],["bom","قطعات و BOM"],["quality","کنترل کیفیت"]]} value={productEditSection} onChange={setProductEditSection}/>}<div hidden={!!(form==="product"&&editing&&productEditSection!=="basics")}>{form&&<form onSubmit={submit}>{form==="product"&&!editing&&<p className="subtle">بعد از ثبت، شناسنامه محصول برای افزودن عکس‌ها باز می‌شود.</p>}{form==="device"&&<p className="notice">{!canRead("product")?"برای انتخاب محصول، مدیر باید دسترسی مشاهده محصولات را به حساب شما بدهد.":!of("product").some(r=>r.data.status==="فعال")?"هنوز محصول فعالی ندارید. ابتدا از بخش «تعریف محصولات» محصول را ثبت کنید.":"محصول را انتخاب کنید؛ مدل و مدت گارانتی آن در شناسنامه این دستگاه حفظ می‌شود."}</p>}{form==="batch"&&<p className="subtle">ادمین می‌تواند مشخصات کالا، تأمین‌کننده، مقدار ورودی، کنترل ورودی و توضیحات را اصلاح کند. تغییرات در سابقه ثبت می‌شوند.</p>}{form==="batch"&&!editing&&<BatchNumberHelper partCode={draft.partCode||""} date={draft.date||""} code={draft.code||""} scheme={draft.batchScheme||""}  onApply={(code,scheme)=>setDraft(previous=>({...previous,code,batchScheme:scheme}))}/>}<div className="formgrid">{editing&&<div className="notice wide"><strong>شناسه‌های ثابت رهگیری</strong>{recordFields(form,draft).filter(f=>f.type!=="snapshot"&&!editableKeys(editing).includes(f.key)).map(f=><div key={f.key}>{f.label}: {f.type==="date"?date(draft[f.key]):f.optionLabels?.[draft[f.key]]||draft[f.key]||"—"}</div>)}<span className="subtle">این شناسه‌ها ثابت می‌مانند؛ مشخصات قابل‌ویرایش در زیر آمده‌اند.</span></div>}{recordFields(form,draft).filter(f=>f.type!=="snapshot"&&(editing?editableKeys(editing).includes(f.key):form!=="product"||f.required||f.key==="accountingCode")).map(f=>f.type==="date"?<SolarDate key={f.key} label={f.label} required={!!f.required} disabled={busy} value={draft[f.key]||""} onChange={v=>setDraft({...draft,[f.key]:v})}/>:<label className={"field "+(f.type==="textarea"?"wide":"")} key={f.key}><span>{f.label}{f.required&&<span style={{color:"#b45b33"}}> *</span>}</span>{form==="product"&&f.key==="group"?<ProductFamilySelect value={draft.group||""} onChange={group=>setDraft({...draft,group})} disabled={busy} required={!!f.required} families={productFamilyValues(of("product").map(row=>row.data.group))}/>:f.options||f.ref?<Select dir="rtl" value={draft[f.key]||"__none"} onValueChange={v=>setDraft({...draft,[f.key]:v==="__none"?"":v,...(form==="device"&&f.key==="product"?{model:find(v)?.data.model||""}:{})})} disabled={!!editing&&!editableKeys(editing).includes(f.key)}><SelectTrigger className="full" aria-label={f.label}><SelectValue placeholder="انتخاب کنید"/></SelectTrigger><SelectContent>{!(form==="product"&&f.key==="status")&&<SelectItem value="__none">انتخاب کنید</SelectItem>}{f.options?.filter(o=>{if(form==="product"&&f.key==="status")return editing?.data.status===productDraftStatus?o!=="توقف تولید":o!==productDraftStatus;return form!=="event"||f.key!=="stage"||identity.permissions.eventStages.includes(o);}).map(o=><SelectItem value={o} key={o}>{f.optionLabels?.[o]||o}</SelectItem>)}{f.ref&&of(f.ref).filter(r=>f.ref!=="product"||r.data.status==="فعال").map(r=><SelectItem value={r.id} key={r.id}>{label(r)}{r.data.part?" · "+r.data.part:""}</SelectItem>)}</SelectContent></Select>:f.type==="textarea"?<textarea disabled={!!editing&&!editableKeys(editing).includes(f.key)} required={f.required} maxLength={4000} value={draft[f.key]||""} onChange={e=>setDraft({...draft,[f.key]:e.target.value})}/>:<NumberInput fieldKey={f.key} groupNumber={f.key==="accountingCode"?false:undefined} disabled={form==="device"&&f.key==="model"||!!editing&&!editableKeys(editing).includes(f.key)} required={f.required} type={f.type||"text"} step={f.type==="number"?"any":undefined} min={f.type==="number"?0:undefined} maxLength={f.key==="accountingCode"?120:4000} value={draft[f.key]||""} dir={f.key==="accountingCode"||form==="batch"&&["code","partCode","manufacturerLot"].includes(f.key)?"ltr":undefined} onChange={e=>setDraft({...draft,[f.key]:e.target.value,...(form==="batch"&&f.key==="code"?{batchScheme:""}:{})})}/>}</label>)}</div>{formError&&<p className="notice error" role="alert" style={{marginTop:16}}>{formError}</p>}<div className="tools" style={{marginTop:22}}>{demo?<button type="button" className="btn primary" onClick={()=>{setForm(null);setSelected(null)}}>رفتن به اطلاعات شرکت</button>:<button className="btn primary" disabled={busy||loading||!!error||form==="device"&&!draft.product} type="submit">{busy?"در حال ذخیره…":form==="product"&&!editing?"ذخیره پیش‌نویس":form==="product"&&editing?.data.status===productDraftStatus&&draft.status==="فعال"?"ذخیره و فعال‌سازی":"ذخیره اطلاعات"}</button>}<button type="button" className="btn" disabled={busy} onClick={()=>setForm(null)}>انصراف</button></div></form>}</div>{form==="product"&&editing&&<>{productEditSection==="photos"&&<ProductPhotoGallery productId={editing.id} write={!demo&&canWrite("product")}/>}<div hidden={productEditSection!=="bom"}><ProductionPanel key={'edit-bom:'+editing.id} view="bom" productId={editing.id} records={rows} user={identity} demo={demo} onSaved={()=>void reload()}/></div><div hidden={productEditSection!=="quality"}><QualityPanel key={'edit-quality:'+editing.id+String(demo)} id={editing.id} mode="product" demo={demo} write={canWrite("product")}/>
{(identity.isAdmin||identity.permissions.qmsRoles?.some(r=>['troubleshooting_author','qa','technical'].includes(r)))&&<div className="detailsection"><h2>راهنمای عیب‌یابی و دفترچه محصول</h2><p className="subtle">ثبت راهنمای مرحله‌ای، افزودن دفترچه و ارسال برای تأیید مستقل</p><button className="btn primary" onClick={()=>{setForm(null);setSelected(null);navigate('qms','product:'+editing.id)}}>راهنماهای عیب‌یابی این محصول</button></div>}</div></>}</DialogContent></Dialog>}
 {!!detail&&!form&&<Dialog open={!!detail} onOpenChange={v=>!v&&setSelected(null)}><DialogContent className={detail.kind==="product"?"modal product-passport-modal":"modal sm:max-w-3xl"} style={detail.kind==="product"?{width:"min(96vw, 1600px)",maxWidth:"none",height:"94dvh",maxHeight:"94dvh",overflowX:"hidden"}:undefined}><DialogTitle style={{paddingRight:22}}>{detail?names[detail.kind]:""} <span className="code">{detail?label(detail):""}</span></DialogTitle><DialogDescription>{demo?"شناسنامه نمونه · اطلاعات آموزشی":"سوابق ثبت‌شده در سامانه"}</DialogDescription>{detail&&<>

 <div className="detailgrid">{recordFields(detail.kind,detail.data).filter(f=>detail.data[f.key]).map(f=><div className="kv" key={f.key}><p>{f.label}</p>{f.ref==="product"?<span>{detail.data.productName||refLabel(detail.data.product)}{canRead("product")&&find(detail.data.product)&&<button className="link" onClick={()=>setSelected(find(detail.data.product)||null)}> · مشاهده محصول</button>}</span>:f.ref?<button className="link code" onClick={()=>setSelected(find(detail.data[f.key])||null)}>{refLabel(detail.data[f.key])} <Link2 size={14} style={{display:"inline"}}/></button>:<strong style={f.type==="textarea"?{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}:undefined}>{f.type==="date"?date(detail.data[f.key]):f.optionLabels?.[detail.data[f.key]]||detail.data[f.key]}</strong>}</div>)}</div>
 {detail.kind==="device"&&canRead("product")&&<DeviceBom deviceId={detail.id} demo={demo}/>}
 {detail.kind==="device"&&<>{canRead("distribution")&&<DistributionPassport key={detail.id} record={rows.find(r=>r.kind==="distribution"&&r.data.device===detail.id)} device={detail} demo={demo} write={canWrite("distribution")} onEdit={()=>{setSelected(null);navigate("distribution");setDistributionSerial(detail.data.code);}}/>}{canRead("batch")&&canRead("event")&&<div className="detailsection"><h2>قطعات و مواد مصرفی اولیه</h2>{events(detail.id).filter(e=>e.data.stage==="مصرف قطعه").map(e=><div className="recordline" key={e.id}><div><button className="link" onClick={()=>setSelected(find(e.data.batch)||null)}>{find(e.data.batch)?.data.part} <span className="code">{refLabel(e.data.batch)}</span></button><p className="subtle">{e.data.partSerial?"سریال قطعه: "+e.data.partSerial:"ثبت در سطح بچ"}</p></div><span>{num(Number(e.data.quantity))} {find(e.data.batch)?.data.unit}</span></div>)}{!events(detail.id).some(e=>e.data.stage==="مصرف قطعه")&&<p className="subtle">هنوز قطعه‌ای به این دستگاه متصل نشده است.</p>}</div>}
 {canRead("event")&&<div className="detailsection"><h2>تاریخچه تولید و تحویل</h2><div className="timeline" style={{marginTop:16}}>{events(detail.id).map(e=><article key={e.id}><button className="link" onClick={()=>setSelected(e)}>{e.data.stage}</button><p className="subtle">{date(e.data.date)} · {e.data.operator}</p><p>{e.data.customer||e.data.notes||refLabel(e.data.batch)}</p>{e.data.result&&<Badge value={e.data.result}/>}</article>)}</div></div>}
 {canRead("service")&&<div className="detailsection"><h2>خدمات و تعویض قطعات</h2>{services.filter(s=>s.data.device===detail.id).map(s=><div className="recordline" key={s.id}><div><button className="link" onClick={()=>setSelected(s)}>{s.data.complaint}</button><p className="subtle">{date(s.data.date)} · {num(Number(s.data.hours))} ساعت</p>{s.data.replacement&&<p className="subtle">تعویض {refLabel(s.data.batch)} با {refLabel(s.data.replacement)}</p>}</div><Badge value={s.data.status}/></div>)}{!services.some(s=>s.data.device===detail.id)&&<p className="subtle">گزارش خدماتی ثبت نشده است.</p>}</div>}
 <div className="tools">{canWrite("event")&&<button className="btn primary" onClick={()=>start("event",{device:detail.id})}>ثبت برگ تولید</button>}{canWrite("service")&&<button className="btn" onClick={()=>start("service",{device:detail.id})}>ثبت خدمات</button>}</div></>}

 {detail.kind==="product"&&<ProductPhotoGallery productId={detail.id} write={!demo&&canWrite("product")}/>}{detail.kind==="product"&&<ProductionPanel readOnly view="bom" productId={detail.id} records={rows} user={identity} demo={demo} onSaved={()=>void reload()}/>}{detail.kind==="product"&&<QualityPanel key={detail.id+String(demo)} id={detail.id} mode="product" demo={demo} write={false}/> }
 {detail.kind==="device"&&!demo&&(identity.isAdmin||!!identity.permissions.serviceRoles?.length)&&<ServicePassport serial={detail.data.code} domains={identity.isAdmin?["home","hospital"]:identity.permissions.serviceDomains||[]} onOpen={()=>{setSelected(null);navigate("after-sales")}}/>}
 {detail.kind==="device"&&canRead("event")&&<QualityPanel key={detail.id+String(demo)} id={detail.id} mode="device" demo={demo} write={canWrite("event")&&identity.permissions.eventStages.includes("آزمون نهایی")} onSaved={()=>void reload()}/> }
 {detail.kind==="batch"&&!demo&&<BatchLabelLink batchId={detail.id}/>}
 {detail.kind==="device"&&!demo&&<DeviceSalesReturnHistory deviceId={detail.id}/>}
 {detail.kind==="batch"&&<BatchFilesPanel key={detail.id+String(demo)} batchId={detail.id} demo={demo} write={canWrite("batch")}/> }
 {detail.kind==="batch"&&canRead("device")&&canRead("event")&&<div className="detailsection"><h2>دستگاه‌های مرتبط با این بچ</h2><p className="subtle">مصرف اولیه یا نصب در خدمات پس از فروش</p>{recordTable(devices.filter(d=>events(d.id).some(e=>e.data.batch===detail.id)||index.deviceServices.get(d.id)?.some(s=>s.data.replacement===detail.id)),"device")}{canWrite("action")&&<button className="btn" style={{marginTop:14}} onClick={()=>start("action",{batch:detail.id})}>ثبت اقدام اصلاحی برای این بچ</button>}</div>}
 {detail.kind==="service"&&canWrite("action")&&<button className="btn primary" onClick={()=>start("action",{device:detail.data.device,batch:detail.data.batch||"",title:detail.data.complaint})}>ایجاد اقدام اصلاحی</button>}
 {!detail.data.serviceCase&&editable[detail.kind]&&canWrite(detail.kind)&&<button className="btn primary" onClick={()=>editRecord(detail)}>{detail.kind==="product"?"ویرایش شناسنامه":detail.kind==="action"?"ثبت پیشرفت و بررسی اثربخشی":detail.kind==="batch"?(identity.isAdmin?"ویرایش بچ / کالا":"ویرایش توضیحات و کنترل ورودی"):"به‌روزرسانی وضعیت خدمات"}</button>}
 {canDeleteRecord(detail.kind)&&<button className="btn" style={{marginInlineStart:10}} disabled={busy||demo} onClick={()=>void deleteRecord(detail)}>حذف {detail.kind==="batch"?"بچ":"محصول"}</button>}{deleteError?.id===detail.id&&<p className="notice error" role="alert" style={{marginTop:12}}>{deleteError.message}</p>}
 </>}</DialogContent></Dialog>}</></LayoutAccountProvider></HospitalCartableNavigationContext.Provider></BatchScanProvider></AdminReloadMenus.Provider>;
}
