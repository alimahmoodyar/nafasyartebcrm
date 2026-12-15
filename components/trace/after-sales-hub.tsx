'use client';
import {agencyCaseForms,customerCaseForms,type AgencyCaseForm,type CustomerCaseForm} from '@/lib/workflow-scan-contract';
import {LegacyActivationPanel} from './legacy-activation-panel';
import {ServiceOfficeWorkspace} from './service-office-workspace';
import {HomeServiceAgencyWorkspace} from './home-service-agency-workspace';
import {agencyAccess} from '@/lib/home-service-agency-access';
import {ServiceExpertDashboard} from './service-expert-dashboard';
import {ServicePaymentsPanel,ServiceFinanceWorkspace} from './service-payments-panel';
import {ServicePartsPanel} from './service-parts-panel';
import {useEffect,useState} from 'react';
import {ServiceContractsPanel} from './service-contracts-panel';
import {serviceContractRights} from '@/lib/service-contracts-contract';
import {ServiceCommercialPanel} from './service-commercial-panel';
import type {Session} from '@/lib/permissions';
import {serviceReadDomains,isAgent} from '@/lib/service-access';
import {serviceBranchTitles} from '@/lib/after-sales-labels';
import {AfterSalesPanel} from './after-sales-panel';
import {HospitalPanel} from './hospital-panel';
import {ProgramWorkspace,SubprogramNavigation} from './program-workspace';

type Props={customerWorkspace?:boolean;agencyWorkspace?:boolean;target?:string;demo:boolean;user:Session;onNavigate:(section:string,target?:string)=>void;transportAvailable?:boolean};

function HospitalServicesWorkspace({demo,user,onNavigate,transportAvailable}:Props){
 const [view,setView]=useState('');
 const items:[string,string][]=[...(!isAgent(user)?[['centers','مراکز، دستگاه‌ها و پرونده‌های بیمارستانی'] as [string,string]]:[]),['partners','نمایندگان، قطعات و تعرفه‌های بیمارستانی']];
 return <ProgramWorkspace programId="hospital-services" title={serviceBranchTitles.hospital}>
  <SubprogramNavigation items={items} value={view} onChange={setView}/>
  {view==='centers'&&!isAgent(user)&&(demo?<p className="notice">برای مشاهده اطلاعات خدمات بیمارستانی، «اطلاعات شرکت» را انتخاب کنید.</p>:<HospitalPanel key={user.userId+':centers'}/>)}
  {view==='partners'&&<AfterSalesPanel key={user.userId+':hospital'} domain="hospital" demo={demo} user={user} onNavigate={onNavigate} transportAvailable={transportAvailable}/>}
 </ProgramWorkspace>;
}

export function AfterSalesHub({demo,user,onNavigate,transportAvailable,target='',agencyWorkspace=false,customerWorkspace=false}:Props){
 const expertDesk=agencyWorkspace||user.profileReview?.id==='home-service'||(!user.isAdmin&&!user.profileReview&&!!user.permissions.serviceRoles?.includes('coordinator'));
 const targetView=target.startsWith('service-parts:')?'parts':target.startsWith('service-contract:')?'contracts':target.startsWith('service-commercial:')?'commercial':'cases';
 const scannedCase=agencyWorkspace?/^service-case-action:([^:]+):(.+)$/.exec(target):null;
 const scannedAction=scannedCase&&agencyCaseForms.includes(scannedCase[1] as AgencyCaseForm)?scannedCase[1] as AgencyCaseForm:undefined;
 const representativeParts=!!user.permissions.serviceAgentId&&target.startsWith('service-parts:');
 const domains=agencyWorkspace?serviceReadDomains(user).filter(d=>d==='home'):serviceReadDomains(user),roleEntry=!!user.profileReview||agencyWorkspace,entryDomain=targetView!=='cases'||/^service-(case|report|reports|claims|orders|settings|agency|accounts|stock):/.test(target)?'home':roleEntry?((user.permissions.serviceDomains||[]).find(d=>domains.includes(d))||(domains.length===1?domains[0]:'')):'';
 const [domain,setDomain]=useState(entryDomain);
 const scope=[user.userId,user.profileReview?.id||'',user.profileReview?.buyerId||'',user.permissions.serviceAgentId||'',(user.permissions.serviceRoles||[]).join(',')].join(':');
 const [homeView,setHomeView]=useState(targetView);
 useEffect(()=>{setDomain(entryDomain);setHomeView(targetView);},[scope]);
 useEffect(()=>{setDomain(entryDomain);setHomeView(targetView);},[target]);
 const officeAction=customerWorkspace?/^service-office:action:([^:]+):(.+)$/.exec(target):null;
 const officeForm=officeAction&&customerCaseForms.includes(officeAction[1] as CustomerCaseForm)?officeAction[1] as CustomerCaseForm:undefined;
 const officeIntake=customerWorkspace&&target.startsWith('service-office:intake:');
 if(!demo&&user.isAdmin&&target==='service-legacy-activations:')return <LegacyActivationPanel key={user.userId} accountId={user.userId}/>;
 if(!demo&&target.startsWith('service-office:'))return <ServiceOfficeWorkspace customerWorkspace={customerWorkspace} scannedAction={officeForm} startIntake={officeIntake} key={scope+':'+target} user={user} onNavigate={onNavigate} initialSerial={officeIntake?decodeURIComponent(target.slice('service-office:intake:'.length)):target.startsWith('service-office:serial:')?decodeURIComponent(target.slice('service-office:serial:'.length)):''} caseId={officeForm&&officeAction?officeAction[2]:target.startsWith('service-office:case:')?target.slice('service-office:case:'.length):''}/>;
 if(!demo&&!target&&(['home-service-customer-support','home-service-technician'].includes(user.profileReview?.id||'')||!user.isAdmin&&!user.profileReview&&!user.permissions.serviceAgentId&&!user.permissions.salesAgentId&&!user.permissions.hospitalCenterId&&user.permissions.serviceDomains?.length===1&&user.permissions.serviceDomains.includes('home')&&user.permissions.serviceRoles?.some(r=>['support','intake','technician'].includes(r))&&!user.permissions.serviceRoles.some(r=>['coordinator','manager'].includes(r))))return <ServiceOfficeWorkspace customerWorkspace={customerWorkspace} key={scope} user={user} onNavigate={onNavigate}/>;
 if(!demo&&agencyAccess(user).edit&&(target.startsWith('service-agency:')||target.startsWith('service-contract:')&&target!=='service-contract:'&&!user.isAdmin)){
  const destination=target.startsWith('service-agency:')?target.slice('service-agency:'.length):'contract/'+target.slice('service-contract:'.length);
  return <HomeServiceAgencyWorkspace expertDesk={expertDesk} key={scope+':'+destination} user={user} target={destination} onBack={()=>onNavigate('after-sales')} onNavigate={onNavigate}/>;
 }
 if(!demo&&!target&&!user.isAdmin&&agencyAccess(user).edit&&user.permissions.serviceRoles?.includes('coordinator'))return <ServiceExpertDashboard key={scope} headerScan={agencyWorkspace} user={user} phoneActivation onNavigate={onNavigate}/>;
 if(target==='service-finance:')return <ServiceFinanceWorkspace key={scope+':finance'} agentId={user.permissions.serviceAgentId||''}/>;
 if(target==='hospital-office'&&domains.includes('hospital')&&!isAgent(user))return <AfterSalesPanel
  key={scope+':hospital-office'} domain="hospital" demo={demo} user={user} initialTab="cases" embedded
  onNavigate={onNavigate} transportAvailable={transportAvailable}/>;
 if(target.startsWith('service-payments:'))return <ServicePaymentsPanel key={scope+':'+target} agentId={user.permissions.serviceAgentId||(target==='service-payments:new'?'':target.slice('service-payments:'.length))} initialAction={target==='service-payments:new'?'new':'list'}/>;
 return <ProgramWorkspace direct={!!target||roleEntry} programId="after-sales-hub" title="خدمات پس از فروش">
  <SubprogramNavigation showLabel={!representativeParts} items={domains.map(d=>[d,serviceBranchTitles[d]] as [string,string])} value={domain} onChange={setDomain}/>
  {!domains.length&&<p className="notice">دسترسی خدمات پس از فروش برای این حساب تعریف نشده است.</p>}
  {domains.includes(domain)&&(domain==='home'?<ProgramWorkspace direct={!!target||roleEntry} programId="home-services" title={serviceBranchTitles.home}><SubprogramNavigation showLabel={!representativeParts} items={[["parts",expertDesk?"فهرست قطعات مجاز":"قطعات مجاز و سفارش نمایندگی"],["cases","پرونده‌ها و عملیات خدمات"],["commercial","اعتبار و تعرفه خدمات"],...(serviceContractRights(user).read?[["contracts","قرارداد نمایندگی و تمدید"] as [string,string]]:[])]} value={homeView} onChange={setHomeView}/>{homeView==='parts'?demo?<p className="notice">برای ثبت سفارش، اطلاعات شرکت یا محیط آزمایش را انتخاب کنید.</p>:<ServicePartsPanel catalogOnly={expertDesk} key={scope+':parts'} target={target}/>:homeView==='contracts'?demo?<p className="notice">برای مشاهده قرارداد، اطلاعات شرکت یا محیط آزمایش را انتخاب کنید.</p>:<ServiceContractsPanel key={scope+':contracts'} target={target}/>:homeView==='commercial'?demo?<p className="notice">برای ثبت، اطلاعات شرکت یا محیط آزمایش را انتخاب کنید.</p>:<ServiceCommercialPanel key={scope+':'+target} target={target} ratesOnly={target==='service-commercial:rates'}/>:<AfterSalesPanel hideOrderEntry={expertDesk} embedded={!!target||roleEntry} key={scope+':home'+(target?':'+target:'')} scannedAction={scannedAction} initialTab={target==='service-agency:'?'identity':target==='service-accounts:'?'accounts':target==='service-stock:'?'stock':target.startsWith('service-reports:')?'reports':target.startsWith('service-settings:')?'settings':/^service-(claims|orders):/.test(target)?'orders':'cases'} workTarget={scannedAction&&scannedCase?scannedCase[2]:target.startsWith('service-case:')?target.slice('service-case:'.length):target.startsWith('service-claims:')?'dashboard-claims':target.startsWith('service-orders:')?'dashboard-orders':target} domain="home" demo={demo} user={user} onNavigate={onNavigate} transportAvailable={transportAvailable}/>}</ProgramWorkspace>:<HospitalServicesWorkspace key={user.userId+':hospital'} demo={demo} user={user} onNavigate={onNavigate} transportAvailable={transportAvailable}/>)}
 </ProgramWorkspace>;
}
