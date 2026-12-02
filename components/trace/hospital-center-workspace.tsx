'use client';

import {useMemo,type ReactNode} from 'react';
import {Search} from 'lucide-react';
import {hospitalWarrantyStart,warrantyEnd} from '@/lib/hospital-coverage';
import {hospitalRequestKinds} from '@/lib/hospital-request-kinds';
import {formatDate,formatDateTime,isIsoDay,latinDigits,localDay} from '@/lib/persian-date';
import {addSolarMonths} from '@/lib/sales-payment-terms';
import {HospitalCenterDirections} from './hospital-center-location';
import './hospital-center-workspace.css';

type DirectoryFilter='city'|'kind'|'section'|'warranty'|'model'|'contract'|'due';
export type HospitalLocation = Partial<Record<DirectoryFilter,string>>&{
 view:'directory'|'queue'|'schedule'|'inbox'|'center'|'asset'|'job'|'report'|'history'|'message'|'contract';
 center?:string;asset?:string;id?:string;tab?:string;query?:string;advanced?:boolean;
};
type Row={id:string;type:string;revision:number;created?:string;data:any};
type Forecast={assetId:string;enabled:boolean;due?:boolean;overdue?:boolean;daysRemaining?:number|null;predictedDay?:string|null;remaining?:number|null;stale?:boolean;reason?:string;activeJobId?:string};
type Data={rows:Row[];centers:Row[];states:Record<string,string>;maintenance?:Forecast[];balances?:{centerId:string;balance:string;invoices?: (Row&{remaining:string})[]}[]};
type Props={
 data:Data;location:HospitalLocation;trail:HospitalLocation[];
 onOpen:(page:HospitalLocation)=>void;onChange:(patch:Partial<HospitalLocation>)=>void;onJump:(index:number)=>void;
 onNewCenter:()=>void;onNewAsset:(pickCenter?:boolean)=>void;onEditCenter:(row:Row)=>void;onRequest:(row:Row)=>void;onEditDates:(row:Row)=>void;onEditAsset:(row:Row)=>void;onInstallAsset?:()=>void;renderMonitoring:(row:Row)=>ReactNode;
 mayRegister:boolean;mayRequest:boolean;mayEditContract:boolean;onEditContract:(row:Row)=>void;onTool:(tab:string)=>void;
 renderContacts:()=>ReactNode;renderPassport:(row:Row)=>ReactNode;renderJob:(row:Row)=>ReactNode;renderReport:(row:Row)=>ReactNode;renderAccount:()=>ReactNode;
};

const fa=(n:number)=>n.toLocaleString('fa-IR');
const requestType=(kind:string)=>hospitalRequestKinds[kind as keyof typeof hospitalRequestKinds]||'خدمات';
const normalize=(value:unknown)=>latinDigits(String(value??'')).normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200d]/g,' ').trim();
const serialKey=(value:unknown)=>normalize(value).replace(/[^\p{L}\p{N}]/gu,'');
const hasTerms=(words:string[],...values:unknown[])=>{
 const combined=normalize(values.join(' '));
 return words.every(word=>combined.includes(word));
};
const isOpen=(job:Row)=>!['confirmed','declined'].includes(job.data.state);
const money=(amount:string)=>BigInt(amount).toLocaleString('fa-IR')+' ریال';

function warrantyStatus(row:Row,today:string){
 const terms=row.data,months=Number(terms.warrantyMonths);
 if(terms.warrantyMonths==null||terms.warrantyMonths==='')return 'مشخص نشده';
 if(months===0)return 'بدون گارانتی';
 const start=hospitalWarrantyStart(terms),end=warrantyEnd(terms);
 if(!end||!start)return 'تاریخ گارانتی ثبت نشده';
 return end<today?'پایان‌یافته':start>today?'آغاز نشده':'فعال';
}
function contractStatus(row:Row,today:string){
 const terms=row.data.serviceContract;
 if(terms?.status==='no')return 'بدون قرارداد';
 if(terms?.status!=='yes'||!isIsoDay(terms.until))return 'مشخص نشده';
 return terms.until<today?'پایان‌یافته':terms.from&&terms.from>today?'آغاز نشده':'فعال';
}
function warrantyDue(row:Row,today:string,period:string){
 const terms=row.data,start=hospitalWarrantyStart(terms),endDates=[warrantyEnd(terms)];
 if(isIsoDay(start))for(const part of terms.componentWarranties||[])endDates.push(addSolarMonths(start,part.months));
 return endDates.some(end=>isIsoDay(end)&&(period==='پایان‌یافته'?end<today:end>=today&&(Date.parse(end)-Date.parse(today))/86400000<=30));
}

function forecastLabel(forecast:Forecast){
 if(forecast.overdue)return 'ساعت کارکرد از موعد گذشته';
 if(forecast.stale)return 'قرائت تازه لازم است';
 if(forecast.daysRemaining!=null)return forecast.daysRemaining===0?'موعد تخمینی امروز':fa(forecast.daysRemaining)+' روز تا موعد تخمینی';
 if(forecast.remaining!=null)return fa(Math.max(0,forecast.remaining))+' ساعت تا سرویس از آخرین قرائت';
 return 'موعد هنوز قابل برآورد نیست';
}

function Box({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}){
 return <section className="flow-card hospital-desk-box"><header><h3>{title}</h3>{action}</header>{children}</section>;
}
function Hero({label,title,subtitle,action}:{label:string;title:ReactNode;subtitle?:ReactNode;action?:ReactNode}){
 return <header className="line-manager-hero hospital-desk-hero"><div><p>{label}</p><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action&&<div className="hospital-desk-actions">{action}</div>}</header>;
}
function Facts({items}:{items:[string,ReactNode][]}){
 return <dl className="detailgrid hospital-desk-facts">{items.map(([name,value])=><div className="kv" key={name}><dt>{name}</dt><dd>{value??'—'}</dd></div>)}</dl>;
}
function Empty({children}:{children:ReactNode}){return <p className="subtle">{children}</p>;}
function RowItem({title,meta,action,children}:{title:ReactNode;meta?:ReactNode;action?:ReactNode;children?:ReactNode}){
 return <article className="hospital-desk-row"><div><strong>{title}</strong>{meta&&<small>{meta}</small>}{children}</div>{action}</article>;
}
function Badge({children,important=false}:{children:ReactNode;important?:boolean}){return <span className={'hospital-desk-badge'+(important?' is-important':'')}>{children}</span>;}
function LinkButton({children,onClick,primary=false}:{children:ReactNode;onClick:()=>void;primary?:boolean}){
 return <button type="button" className={'btn'+(primary?' primary':'')} onClick={onClick}>{children}</button>;
}

const centerTabs=[['overview','خلاصه'],['devices','دستگاه‌ها'],['contacts','افراد و تماس‌ها'],['conversations','پیام‌ها و درخواست‌ها'],['service','سرویس و گزارش کار'],['contracts','نگهداشت و مدارک'],['finance','مالی']];
const assetTabs=[['installation','تحویل و نصب'],['warranty','گارانتی'],['service','سرویس و گزارش کار'],['documents','مدارک و راهنما']];

export function HospitalCenterWorkspace(props:Props){
 const {data,location,trail,onOpen,onChange,onJump}=props;
 const today=localDay(),rows=data.rows;
 const centersById=useMemo(()=>new Map(data.centers.map(center=>[center.id,center])),[data.centers]);
 const {assets,assetsById,rowsById,jobRows,messages}=useMemo(()=>{
  const assets=rows.filter(row=>row.type==='hospital_asset');
  return {assets,assetsById:new Map(assets.map(asset=>[asset.id,asset])),rowsById:new Map(rows.map(row=>[row.id,row])),
   jobRows:rows.filter(row=>row.type==='hospital_job'),messages:rows.filter(row=>row.type==='hospital_message').reverse()};
 },[rows]);
 const center=centersById.get(location.center||''),asset=assetsById.get(location.asset||'');
 const current=rowsById.get(location.id||'');
 const labelFor=(page:HospitalLocation)=>{
  if(page.view==='center')return centersById.get(page.center||'')?.data.name||'پروندهٔ مرکز';
  if(page.view==='asset')return assetsById.get(page.asset||'')?.data.serial||'شناسنامهٔ دستگاه';
  return ({directory:'مراکز و دستگاه‌ها',queue:'درخواست‌های خدمات',schedule:'برنامهٔ سرویس',inbox:'پیام‌های مراکز',job:'پروندهٔ درخواست',report:'گزارش کار',history:'سابقهٔ سرویس',message:'پیام مرکز',contract:'قرارداد نگهداشت'} as const)[page.view];
 };
 const centerLink=(id:string,tab='overview')=>onOpen({view:'center',center:id,tab});
 const deviceLink=(row:Row,tab='installation')=>onOpen({view:'asset',center:row.data.centerId,asset:row.id,tab});
 const recordLink=(row:Row,view:HospitalLocation['view'])=>onOpen({view,id:row.id,center:row.data.centerId,asset:row.data.assetId||''});
 const forecasts=(data.maintenance||[]).filter(f=>f.enabled&&assetsById.has(f.assetId));
 const scoped=(row:Row)=>row.data.centerId===location.center&&(!location.asset||row.data.assetId===location.asset);
 const centerAssets=assets.filter(row=>row.data.centerId===location.center);
 const serviceJobs=jobRows.filter(scoped);
 const serviceMessages=messages.filter(scoped);
 const visibleReports=serviceJobs.filter(row=>row.data.report).sort((left,right)=>
  String(right.data.report.at||right.created||'').localeCompare(String(left.data.report.at||left.created||'')));
 const historyRows=rows.filter(row=>row.type==='hospital_history'&&scoped(row));
 const schedules=(forecastRows:Forecast[])=>{
  if(!forecastRows.length)return <Empty>برای این محدوده برنامهٔ پایش فعال ثبت نشده است.</Empty>;
  return forecastRows.slice().sort((a,b)=>Number(!!b.overdue)-Number(!!a.overdue)||Number(!!b.due)-Number(!!a.due)||(a.daysRemaining??Infinity)-(b.daysRemaining??Infinity)).map(f=>{
   const row=assetsById.get(f.assetId)!;
   const active=f.activeJobId?rowsById.get(f.activeJobId):undefined;
   return <RowItem key={f.assetId} title={row.data.name} meta={<>{centersById.get(row.data.centerId)?.data.name} · <bdi>{row.data.serial}</bdi></>}
    action={location.view!=='asset'&&<LinkButton onClick={()=>deviceLink(row,'service')}>شناسنامه و سرویس</LinkButton>}>
    <Badge important={f.due}>{forecastLabel(f)}</Badge>{f.predictedDay&&!f.stale&&<small>موعد تخمینی {formatDate(f.predictedDay)}</small>}
    {active&&<LinkButton onClick={()=>recordLink(active,'job')}>پروندهٔ سرویس باز</LinkButton>}
   </RowItem>;
  });
 };
 const requests=(list:Row[])=>list.length?[...list].reverse().map(job=><RowItem key={job.id} title={job.data.description||requestType(job.data.kind)}
  meta={<>{centersById.get(job.data.centerId)?.data.name} · <bdi>{job.data.serial}</bdi> · {formatDateTime(job.created)}{job.data.centerRequester?' · '+job.data.centerRequester:''}</>}
  action={<LinkButton onClick={()=>recordLink(job,'job')}>باز کردن درخواست</LinkButton>}><Badge>{data.states[job.data.state]||requestType(job.data.kind)}</Badge></RowItem>):<Empty>درخواستی ثبت نشده است.</Empty>;
 const correspondence=(list:Row[])=>list.length?list.map(row=><RowItem key={row.id} title={row.data.subject}
  meta={<>{row.data.senderName} · {centersById.get(row.data.centerId)?.data.name} · {formatDateTime(row.created)}</>}
  action={<LinkButton onClick={()=>recordLink(row,'message')}>خواندن پیام</LinkButton>}/>):<Empty>پیامی از مسئول مرکز ثبت نشده است.</Empty>;
 const reports=()=>visibleReports.length||historyRows.length?<>{visibleReports.map(job=><RowItem key={job.id} title={'گزارش '+requestType(job.data.kind)}
  meta={<><bdi>{job.data.serial}</bdi> · {formatDateTime(job.data.report.at||job.created)} · {job.data.report.name}</>}
  action={<LinkButton onClick={()=>recordLink(job,'report')}>باز کردن گزارش کار</LinkButton>}/>)}
  {historyRows.slice().reverse().map(row=><RowItem key={row.id} title={row.data.title} meta={<>{assetsById.get(row.data.assetId)?.data.serial} · {formatDate(row.data.day)}</>}
   action={<LinkButton onClick={()=>recordLink(row,'history')}>باز کردن سابقه</LinkButton>}/>)}</>:<Empty>گزارش کار یا سابقهٔ سرویسی ثبت نشده است.</Empty>;
 const contracts=(list:Row[])=>list.length?list.map(row=>{
  const contract=row.data.serviceContract,status=contractStatus(row,today);
  return <RowItem key={row.id} title={row.data.name} meta={<><bdi>{row.data.serial}</bdi>{contract?.until?' · پایان '+formatDate(contract.until):''}</>}
   action={<LinkButton onClick={()=>onOpen({view:'contract',center:row.data.centerId,asset:row.id})}>جزئیات نگهداشت</LinkButton>}><Badge>{status}</Badge></RowItem>;
 }):<Empty>دستگاهی برای بررسی پوشش نگهداشت ثبت نشده است.</Empty>;
 const devices=(list:Row[])=>list.length?list.map(row=><RowItem key={row.id} title={<>{row.data.name} · <bdi>{row.data.serial}</bdi></>}
  meta={[row.data.model,row.data.department,centersById.get(row.data.centerId)?.data.name].filter(Boolean).join(' · ')}
  action={<LinkButton onClick={()=>deviceLink(row)}>شناسنامه</LinkButton>}><Badge>{warrantyStatus(row,today)}</Badge></RowItem>):<Empty>دستگاهی برای این جست‌وجو یافت نشد.</Empty>;
 const showTab=(tab:string)=>onChange({tab});
 const searchable=(list:Row[],query?:string)=>{const words=normalize(query).split(/\s+/).filter(Boolean),key=serialKey(query);return list.filter(row=>
  key&&serialKey(row.data.serial).includes(key)||hasTerms(words,row.data.name,row.data.serial,row.data.model,row.data.department,row.data.location,centersById.get(row.data.centerId)?.data.name));};
 const queryInput=(label:string,devices:Row[]=[]) => <label className="field hospital-desk-search"><span><Search size={16} aria-hidden="true"/> {label}</span><input type="search" autoComplete="off" value={location.query||''}
  onChange={e=>onChange({query:e.target.value})} onKeyDown={e=>{
   const key=serialKey(location.query);
   const exact=e.key==='Enter'&&key&&location.kind!=='مراکز'&&devices.find(row=>serialKey(row.data.serial)===key);
   if(exact){e.preventDefault();deviceLink(exact);}
  }} placeholder="نام، مدل، سریال یا بخش"/></label>;
 const filter=(label:string,key:DirectoryFilter,options:string[])=><label className="field" key={key}>{label}<select value={location[key]||''} onChange={e=>onChange({[key]:e.target.value})}>
  <option value="">همه</option>{options.map(option=><option key={option}>{option}</option>)}</select></label>;
 const tabs=(items:string[][],active:string)=><nav className="hospital-desk-tabs" aria-label="بخش‌های پرونده">{items.map(([key,label])=>
  <button type="button" key={key} aria-pressed={key===active} onClick={()=>showTab(key)}>{label}</button>)}</nav>;
 const context=(showDevice=true)=><div className="hospital-desk-strip">{center&&<button type="button" className="link" onClick={()=>centerLink(center.id)}>{center.data.name}</button>}
  {showDevice&&asset&&<button type="button" className="link" onClick={()=>deviceLink(asset)}><bdi>{asset.data.serial}</bdi> · {asset.data.name}</button>}</div>;
 let contents:ReactNode;
 if(location.view==='directory'){
  const words=normalize(location.query).split(/\s+/).filter(Boolean),allowedCenters=data.centers.filter(row=>!location.city||row.data.city===location.city);
  const ids=new Set(allowedCenters.map(row=>row.id));
  const deviceFilters=location.section||location.warranty||location.model||location.contract||location.due;
  const matching=searchable(assets.filter(row=>ids.has(row.data.centerId)&&(!location.section||row.data.department===location.section)
   &&(!location.model||row.data.model===location.model)&&(!location.warranty||warrantyStatus(row,today)===location.warranty)
   &&(!location.contract||contractStatus(row,today)===location.contract)&&(!location.due||warrantyDue(row,today,location.due))),location.query);
  const matchIds=new Set(matching.map(row=>row.data.centerId));
  const matchedCenters=allowedCenters.filter(row=>matchIds.has(row.id)||!deviceFilters&&hasTerms(words,row.data.name,row.data.phone,row.data.address,row.data.city));
  const showCenters=location.kind!=='دستگاه‌ها',showDevices=location.kind!=='مراکز';
  contents=<><Hero label="خدمات بیمارستانی" title="مراکز و دستگاه‌ها" action={props.mayRegister&&<>
   <LinkButton primary onClick={props.onNewCenter}>افزودن مرکز</LinkButton>
   {data.centers.some(row=>row.data.active)&&<LinkButton onClick={()=>props.onNewAsset(true)}>افزودن دستگاه</LinkButton>}
  </>}/>
   <Box title="جست‌وجو">{queryInput('نام مرکز یا مشخصات دستگاه',matching)}<details open={location.advanced||false} onToggle={e=>{
    if(e.currentTarget.open!==!!location.advanced)onChange({advanced:e.currentTarget.open});
   }}><summary>فیلترهای پیشرفته</summary><div className="hospital-desk-filters">
    {filter('نوع نتیجه','kind',['مراکز','دستگاه‌ها'])}
    {filter('شهر','city',[...new Set<string>(data.centers.map(row=>row.data.city).filter(Boolean))])}
    {filter('بخش نصب','section',[...new Set<string>(assets.map(row=>row.data.department).filter(Boolean))])}
    {filter('مدل دستگاه','model',[...new Set<string>(assets.map(row=>row.data.model).filter(Boolean))])}
    {filter('گارانتی','warranty',['فعال','پایان‌یافته','بدون گارانتی','مشخص نشده','آغاز نشده','تاریخ گارانتی ثبت نشده'])}
    {filter('سررسید گارانتی دستگاه یا قطعه','due',['۳۰ روز آینده','پایان‌یافته'])}
    {filter('قرارداد نگهداشت','contract',['فعال','پایان‌یافته','آغاز نشده','بدون قرارداد','مشخص نشده'])}
   </div><LinkButton onClick={()=>onChange({kind:'',city:'',section:'',model:'',warranty:'',due:'',contract:''})}>پاک کردن فیلترها</LinkButton></details></Box>
   {showCenters&&<Box title={'مراکز · '+fa(matchedCenters.length)}>{matchedCenters.length?matchedCenters.map(row=><RowItem key={row.id} title={row.data.name}
    meta={[row.data.city,row.data.address].filter(Boolean).join(' · ')} action={<LinkButton onClick={()=>centerLink(row.id)}>پروندهٔ مرکز</LinkButton>}>
     {!row.data.active&&<Badge>غیرفعال</Badge>}
    </RowItem>):<Empty>مرکزی برای این جست‌وجو یافت نشد.</Empty>}</Box>}
   {showDevices&&<Box title={'دستگاه‌ها · '+fa(matching.length)}>{devices(matching)}</Box>}</>;
 }else if(location.view==='center'&&center){
  const active=location.tab||'overview',open=serviceJobs.filter(isOpen),localForecasts=forecasts.filter(f=>assetsById.get(f.assetId)?.data.centerId===center.id);
  const balance=data.balances?.find(row=>row.centerId===center.id);
  const mayEditCenter=props.mayEditContract||props.mayRegister&&center.data.active;
  const ownActions=<>{props.mayRegister&&center.data.active&&<LinkButton primary onClick={()=>props.onNewAsset()}>افزودن دستگاه مرکز</LinkButton>}{props.mayRegister&&center.data.active&&props.onInstallAsset&&<LinkButton onClick={props.onInstallAsset}>ثبت نصب رسمی دستگاه</LinkButton>}
   {mayEditCenter&&<LinkButton onClick={()=>props.onEditCenter(center)}>ویرایش اطلاعات مرکز</LinkButton>}</>;
  contents=<><Hero label="پروندهٔ مرکز" title={center.data.name} subtitle={[...new Set([center.data.province,center.data.city]),center.data.address,center.data.phone].filter(Boolean).join(' · ')} action={ownActions}/>
   <div className="hospital-desk-strip"><button className="link" type="button" onClick={()=>showTab('devices')}>{fa(centerAssets.length)} دستگاه</button>
    <button className="link" type="button" onClick={()=>showTab('conversations')}>{fa(open.length)} درخواست باز</button>
    {balance&&<button className="link" type="button" onClick={()=>showTab('finance')}>ماندهٔ تأییدشده {money(balance.balance)}</button>}</div>
   {tabs(centerTabs,active)}
   {active==='overview'&&<>
    <Box title="موقعیت مرکز" action={mayEditCenter&&<LinkButton onClick={()=>props.onEditCenter(center)}>{center.data.mapLink||center.data.coordinates?'ویرایش موقعیت':'ثبت موقعیت'}</LinkButton>}>
     <HospitalCenterDirections mapLink={center.data.mapLink} coordinates={center.data.coordinates} note={center.data.locationNote}/>
    </Box>
    <div className="hospital-desk-columns"><Box title="سرویس‌های نزدیک" action={<LinkButton onClick={()=>showTab('service')}>همهٔ سرویس‌ها</LinkButton>}>{schedules(localForecasts.filter(f=>f.due).slice(0,3))}</Box>
     <Box title="آخرین پیام‌ها">{correspondence(serviceMessages.slice(0,2))}</Box></div>
    <Box title="درخواست‌های باز">{requests(open.slice(-3))}</Box>
   </>}
   {active==='devices'&&<Box title="دستگاه‌های مرکز">{queryInput('جست‌وجو در این مرکز')}{devices(searchable(centerAssets,location.query))}</Box>}
   {active==='contacts'&&props.renderContacts()}
   {active==='conversations'&&<><Box title="پیام‌های مسئولان مرکز">{correspondence(serviceMessages)}</Box><Box title="درخواست‌های خدمات مرکز">{requests(serviceJobs)}</Box></>}
   {active==='service'&&<><Box title="برنامهٔ سرویس دستگاه‌ها">{schedules(localForecasts)}</Box><Box title="گزارش‌های کار و سوابق">{reports()}</Box></>}
   {active==='contracts'&&<><Box title="قرارداد نگهداشت دستگاه‌های مرکز">{contracts(centerAssets)}</Box><Box title="مدارک مرکز">
    {rows.some(row=>row.type==='hospital_file'&&row.data.centerId===center.id&&row.data.purpose==='report'&&jobRows.some(job=>job.id===row.data.jobId&&job.data.report?.fileIds?.includes(row.id)))
     ?<LinkButton onClick={()=>showTab('service')}>گزارش‌ها و پیوست‌های سرویس</LinkButton>:<Empty>مدرک سرویس ثبت نشده است.</Empty>}</Box></>}
   {active==='finance'&&props.renderAccount()}
  </>;
 }else if(location.view==='asset'&&asset&&center){
  const active=location.tab||'installation',terms=asset.data,start=hospitalWarrantyStart(terms),end=warrantyEnd(terms);
  const forecast=forecasts.find(f=>f.assetId===asset.id);
  const latestReport=visibleReports[0]?.data.report;
  const canEdit=props.mayRegister&&center.data.active;
  contents=<><Hero label="شناسنامهٔ دستگاه" title={<>{terms.name}{terms.serial&&<> · <bdi>{terms.serial}</bdi></>}</>} subtitle={[terms.model,terms.department].filter(Boolean).join(' · ')}
   action={<>{canEdit&&<LinkButton onClick={()=>props.onEditAsset(asset)}>ویرایش شناسنامه</LinkButton>}{props.mayRequest&&center.data.active&&<LinkButton primary onClick={()=>props.onRequest(asset)}>ثبت درخواست خدمات</LinkButton>}</>}/>
   <div className="hospital-desk-strip"><button type="button" className="link" onClick={()=>centerLink(center.id)}>{center.data.name}</button>
    <button type="button" className="link" onClick={()=>showTab('warranty')}>گارانتی · {warrantyStatus(asset,today)}</button>
    {forecast&&<button type="button" className="link" onClick={()=>showTab('service')}>{forecastLabel(forecast)}</button>}
    {latestReport?.at&&<span className="subtle">آخرین گزارش · {formatDateTime(latestReport.at)}</span>}</div>
   {tabs(assetTabs,active)}
   {active==='installation'&&<><Box title="تحویل و نصب" action={canEdit&&<LinkButton onClick={()=>props.onEditDates(asset)}>ویرایش تاریخ‌ها و گارانتی</LinkButton>}>
    <Facts items={[[ 'تاریخ تحویل',formatDate(terms.deliveredOn)],['تاریخ نصب و راه‌اندازی',formatDate(terms.installedOn)]]}/></Box>{props.renderPassport(asset)}</>}
   {active==='warranty'&&<><Box title="گارانتی کل دستگاه" action={canEdit&&<LinkButton onClick={()=>props.onEditDates(asset)}>ویرایش تاریخ‌ها و گارانتی</LinkButton>}>
    <Facts items={[[ 'وضعیت',warrantyStatus(asset,today)],['مبنای شروع',terms.warrantyStartBasis==='delivery'?'تاریخ تحویل':terms.warrantyStartBasis==='installation'?'تاریخ نصب و راه‌اندازی':start&&(Number(terms.warrantyMonths)>0||terms.componentWarranties?.length)?'تاریخ ثبت‌شده در پرونده':'—'],['شروع',Number(terms.warrantyMonths)>0||terms.componentWarranties?.length?formatDate(start):'—'],['پایان',formatDate(end)]]}/></Box>
    <Box title="گارانتی قطعات">{terms.componentWarranties?.length?terms.componentWarranties.map((part:{name:string;months:number})=><RowItem key={part.name} title={part.name}
     meta={fa(part.months)+' ماه · پایان '+(isIsoDay(start)?formatDate(addSolarMonths(start,part.months)):'ثبت تاریخ شروع لازم است')}/>):<Empty>گارانتی جداگانه‌ای برای قطعات ثبت نشده است.</Empty>}</Box></>}
   {active==='service'&&<>{props.renderMonitoring(asset)}<Box title="برنامهٔ سرویس دستگاه" action={<LinkButton onClick={()=>props.onTool('maintenance')}>قطعات و ساعت کارکرد</LinkButton>}>{schedules(forecast?[forecast]:[])}</Box>
    <Box title="گزارش‌های کار و سوابق">{reports()}</Box><Box title="درخواست‌های خدمات دستگاه">{requests(serviceJobs)}</Box></>}
   {active==='documents'&&<><Box title="مدارک و فایل‌های دستگاه"><div className="hospital-desk-actions"><LinkButton onClick={()=>props.onTool('manuals')}>راهنمای این دستگاه</LinkButton><LinkButton onClick={()=>props.onTool('forms')}>فرم‌های کنترلی</LinkButton></div>
    {visibleReports.length>0&&<LinkButton onClick={()=>showTab('service')}>گزارش‌ها و پیوست‌های بازدید</LinkButton>}</Box>
    <Box title="پوشش نگهداشت">{contracts([asset])}</Box></>}
  </>;
 }else if(location.view==='job'&&current?.type==='hospital_job'){
  contents=<>{context()}{props.renderJob(current)}{current.data.report&&<Box title="گزارش این درخواست"><LinkButton onClick={()=>recordLink(current,'report')}>باز کردن گزارش کار</LinkButton></Box>}
   {serviceMessages.some(row=>row.data.jobId===current.id)&&<Box title="پیام‌های مرتبط">{correspondence(serviceMessages.filter(row=>row.data.jobId===current.id))}</Box>}</>;
 }else if(location.view==='report'&&current?.type==='hospital_job'&&current.data.report){
  contents=<><Hero label="گزارش کار خدمات" title={requestType(current.data.kind)} subtitle={formatDateTime(current.data.report.at||current.created)}
   action={<LinkButton onClick={()=>recordLink(current,'job')}>پروندهٔ همین درخواست</LinkButton>}/>{context()}{props.renderReport(current)}</>;
 }else if(location.view==='history'&&current?.type==='hospital_history'){
  contents=<><Hero label="سابقهٔ سرویس" title={current.data.title} subtitle={formatDate(current.data.day)}/>{context()}<Box title="شرح سابقه"><p className="hospital-desk-copy">{current.data.notes}</p><p>مرجع: {current.data.reference}</p></Box></>;
 }else if(location.view==='message'&&current?.type==='hospital_message'){
  const job=rowsById.get(current.data.jobId);
  contents=<><Hero label="پیام مسئول مرکز" title={current.data.subject} subtitle={<>{current.data.senderName} · {formatDateTime(current.created)}</>}/>{context()}
   <Box title="متن پیام"><p className="hospital-desk-copy">{current.data.body}</p></Box>{job?.type==='hospital_job'&&<Box title="درخواست مرتبط">{requests([job])}</Box>}</>;
 }else if(location.view==='contract'&&asset&&center){
  const terms=asset.data.serviceContract;
  const contact=(center.data.contacts||[]).find((person:{id:string})=>person.id===terms?.contactId);
  const invoices=data.balances?.find(row=>row.centerId===center.id)?.invoices?.filter(row=>row.data.assetId===asset.id)||[];
  contents=<><Hero label="قرارداد نگهداشت دستگاه" title={asset.data.name} subtitle={<bdi>{asset.data.serial}</bdi>}
   action={props.mayEditContract&&center.data.active&&<LinkButton onClick={()=>props.onEditContract(asset)}>ثبت / تمدید قرارداد</LinkButton>}/>{context()}
   <Box title="مدت و پوشش قرارداد"><Facts items={[
    ['وضعیت',contractStatus(asset,today)],['شماره / مرجع قرارداد',terms?.reference||'—'],['شروع',formatDate(terms?.from)],['پایان',formatDate(terms?.until)],
    ['مسئول قرارداد',contact?[contact.name,contact.role].filter(Boolean).join(' · '):'—']
   ]}/>{terms?.scope&&<p className="hospital-desk-copy">{terms.scope}</p>}</Box>
   <Box title="صورتحساب‌های خدمات همین دستگاه">{invoices.length?invoices.map(row=><RowItem key={row.id} title={row.data.reference}
    meta={<>مبلغ {money(row.data.amount)} · مانده {money(row.remaining)}</>}/>):<Empty>صورتحساب خدماتی برای این دستگاه ثبت نشده است.</Empty>}</Box>
   <Box title="هزینه‌ها و سوابق خدمات مرکز"><div className="hospital-desk-actions"><LinkButton onClick={()=>centerLink(center.id,'finance')}>صورتحساب‌ها و پرداخت‌ها</LinkButton>
    <LinkButton onClick={()=>deviceLink(asset,'service')}>گزارش کار دستگاه تحت پوشش</LinkButton></div></Box></>;
 }else if(location.view==='queue'){
  contents=<><Hero label="خدمات بیمارستانی" title="درخواست‌های خدمات"/><Box title="درخواست‌های باز">{requests(jobRows.filter(isOpen))}</Box>
   <Box title="درخواست‌های تعیین‌تکلیف‌شده">{requests(jobRows.filter(job=>!isOpen(job)))}</Box></>;
 }else if(location.view==='schedule'){
  contents=<><Hero label="خدمات بیمارستانی" title="برنامهٔ سرویس دوره‌ای"/><Box title="پایش سرویس دستگاه‌ها">{schedules(forecasts)}</Box></>;
 }else if(location.view==='inbox'){
  contents=<><Hero label="خدمات بیمارستانی" title="پیام‌های مراکز"/><Box title="پیام‌های دریافتی">{correspondence(messages)}</Box></>;
 }else{
  contents=<p role="status" className="notice">پرونده در محدودهٔ قابل مشاهده پیدا نشد.</p>;
 }
 return <section className="hospital-desk" dir="rtl"><nav className="hospital-desk-path" aria-label="مسیر پرونده">
  {trail.map((page,index)=>index===trail.length-1?<span key={index} aria-current="page">{labelFor(page)}</span>:
   <span key={index}><button className="link" type="button" onClick={()=>onJump(index)}>{labelFor(page)}</button><span aria-hidden="true"> ‹ </span></span>)}
 </nav>{contents}</section>;
}
