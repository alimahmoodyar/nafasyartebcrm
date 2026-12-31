'use client';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import {WarehouseHelpers} from './warehouse-helpers';
import {WarehouseOperations} from './warehouse-operations';
import {AssetWorkspace} from './asset-workspace';
import {AfterSalesPanel} from './after-sales-panel';
import type {Session} from '@/lib/permissions';
import {useEffect,useRef,useState} from 'react';
import {offerTransfer,clearTransfer} from './transfer-scan';
import {CameraCodeScanner} from './camera-code-scanner';
import {ShippingPackageReceipt} from './shipping-package-receipt';
import {ServiceReturnParcelsPanel} from './service-return-parcels-panel';
import {DriverReceiptsPanel} from './driver-receipts-panel';
import {isPairInviteCode} from '@/lib/device-pair-contract';
import {customerScanWorkspace,type BatchScanContext,type ScanAction,type ScanResult} from '@/lib/workflow-scan-contract';
import {BatchScanPassportView,BatchScanProcessPassport} from './batch-scan-passport';
export function WorkflowScanner({accountKey,onNavigate,user,workspace}:{workspace?:string;user:Session;accountKey:string;onNavigate:(section:string,target?:string,batch?:BatchScanContext)=>void|boolean}){
 const [open,setOpen]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<ScanResult|null>(null),[selected,setSelected]=useState<ScanAction|null>(null);
 const [assetsOpen,setAssetsOpen]=useState(false),[assetsTarget,setAssetsTarget]=useState('');
 const [intakeReceipt,setIntakeReceipt]=useState<any>(null),[receiptCaseId,setReceiptCaseId]=useState('');
 const sequence=useRef(0),inflight=useRef(false),navigateRef=useRef(onNavigate);navigateRef.current=onNavigate;
 function close(){setAssetsOpen(false);sequence.current++;inflight.current=false;setOpen(false);setBusy(false);setResult(null);setSelected(null);setIntakeReceipt(null);setReceiptCaseId('');setError('');setCode('');}
 function choose(a:ScanAction,scanResult:ScanResult|null,raw:string){
  if(a.kind==='navigate'&&a.section){
   const passport=scanResult?.passport,context=passport?{
    passport,warehouseId:a.warehouseId,sourceId:a.sourceId,scanCode:raw,hasChoices:scanResult.actions.length>1
   }:undefined;
   if(offerTransfer(a.id,a.code)){close();return}
   const ok=context?navigateRef.current(a.section,a.target,context):navigateRef.current(a.section,a.target);
   if(ok===false){clearTransfer();setError('دسترسی این صفحه تغییر کرده است؛ نقش را تازه‌سازی کنید.');return}
   close();
  }else setSelected(a);
 }
 async function scan(raw:string,broadcast=true){if(isPairInviteCode(raw,window.location.origin)){close();window.dispatchEvent(new CustomEvent('nafasyar-pair-join',{detail:{code:raw}}));return}if(inflight.current)return;if(broadcast)window.dispatchEvent(new CustomEvent('nafasyar-pair-scan',{detail:{code:raw}}));inflight.current=true;const n=++sequence.current;setBusy(true);setError('');setResult(null);setSelected(null);try{const r=await fetch('/api/workflow-scan?'+new URLSearchParams({code:raw,...(workspace?{workspace}:{})}),{cache:'no-store'}),d:ScanResult&{error?:string}=await r.json();if(n!==sequence.current)return;if(!r.ok)throw Error(d.error||'شناسایی انجام نشد.');setCode(raw);setResult(d);
  // Keep the passport in the active scanner dialog until the user opens a separate work page.
  if(d.actions.length===1&&(!d.passport||!['navigate','helper'].includes(d.actions[0].kind)))choose(d.actions[0],d,raw);
 }catch(e){if(n===sequence.current)setError((e as Error).message)}finally{if(n===sequence.current){inflight.current=false;setBusy(false)}}}
 useEffect(()=>{close();const listener=(e:Event)=>{sequence.current++;inflight.current=false;setOpen(true);setResult(null);setSelected(null);setIntakeReceipt(null);setReceiptCaseId('');setError('');setBusy(false);const raw=(e as CustomEvent).detail?.code||'';setCode(raw);if(raw)void scan(raw,!(e as CustomEvent).detail?.remote);};const assets=(e:Event)=>{close();setAssetsTarget((e as CustomEvent).detail?.id||'');setAssetsOpen(true);};window.addEventListener('nafasyar-assets',assets);window.addEventListener('nafasyar-workflow-scan',listener);return()=>{clearTransfer();sequence.current++;window.removeEventListener('nafasyar-workflow-scan',listener);window.removeEventListener('nafasyar-assets',assets)}},[accountKey,workspace]);
 const changed=()=>window.dispatchEvent(new Event('nafasyar-tasks-changed'));
 return <><Dialog open={assetsOpen} onOpenChange={setAssetsOpen}><DialogContent dir="rtl" style={{maxWidth:1000,maxHeight:"90vh",overflowY:"auto"}}><DialogTitle>اموال امانی من</DialogTitle><AssetWorkspace initialId={assetsTarget} embedded/></DialogContent></Dialog><Dialog open={open} onOpenChange={v=>{if(!v)close()}}>{open&&<DialogContent dir="rtl" showCloseButton={false} style={{maxWidth:1000,maxHeight:'90vh',overflowY:'auto'}}><div className="panelhead"><DialogTitle>اسکن</DialogTitle><button data-pair-open="workflow-scanner:0e04927bb357" className="btn" onClick={close}>بستن</button></div>{!result&&!busy&&<><CameraCodeScanner autoStart onScan={value=>void scan(value)}/><form className="tools" onSubmit={e=>{e.preventDefault();void scan(code)}}><label className="field">کد روی لیبل یا متن QR<textarea maxLength={3000} value={code} onChange={e=>setCode(e.target.value)}/></label><button className="btn" disabled={!code.trim()}>بازکردن کار</button></form></>}{busy&&<p role="status">در حال تشخیص کار مجاز…</p>}{error&&<p role="alert" className="notice error">{error}</p>}{result&&<>{(!result.passport||result.actions.length>0)&&<p>{result.message}</p>}{result.passport&&!result.actions.length&&<BatchScanPassportView passport={result.passport}/>}
 {(!selected&&result.actions.length>0)&&<div className="batch-scan-actions">{result.actions.map(a=><button className="btn" key={a.id} onClick={()=>choose(a,result,code)}>{a.title}{(a.detail||result.passport?.warehouses.some(w=>w.id===a.warehouseId))&&<small>{[result.passport?.warehouses.find(w=>w.id===a.warehouseId)?.name,a.detail].filter(Boolean).join(" · ")}</small>}</button>)}</div>}
 {!selected&&result.passport&&result.actions.length>0&&<BatchScanProcessPassport context={{passport:result.passport,warehouseId:result.actions.length===1?result.actions[0].warehouseId:undefined,scanCode:code,hasChoices:false}}/>}
 {selected&&result.actions.length>1&&<button type="button" className="btn" onClick={()=>setSelected(null)}>بازگشت به فهرست فرایندها</button>}
 {selected&&result.passport&&<BatchScanProcessPassport key={selected.id} context={{passport:result.passport,warehouseId:selected.warehouseId,scanCode:code,hasChoices:false}}/>}<button data-pair-open="workflow-scanner:d60cacb52bf9" className="btn" onClick={()=>{setResult(null);setSelected(null);setIntakeReceipt(null);setReceiptCaseId('');setError('');setCode('')}}>اسکن لیبل دیگر</button></>}
 {selected?.kind==='helper'&&result?.passport&&<WarehouseHelpers central key={selected.id} focus={{action:selected,batchCode:result.passport.batchCode}}/>}
 {selected?.kind==='asset'&&<AssetWorkspace key={selected.target} initialId={selected.target} initialScan={selected.code}/>} {selected?.kind==='transfer'&&<WarehouseOperations key={selected.target} entries={[]} initialTransferId={selected.target} renderSource={()=>null} demo={false} onSaved={changed}/>} {selected?.kind==='shipping'&&<ShippingPackageReceipt key={selected.code} initialCode={selected.code} driver={selected.driver} onSaved={changed} onNext={id=>{onNavigate('transport','driver-next:'+id);close()}}/>}{selected?.kind==='return'&&<ServiceReturnParcelsPanel key={selected.code} initialCode={selected.code} driver={selected.driver} expert={selected.expert} accountKey={accountKey} onClose={close} onOpenCase={id=>{onNavigate('after-sales','service-case:'+id);close()}}/>}{selected?.kind==='receipt'&&!intakeReceipt&&!receiptCaseId&&<DriverReceiptsPanel key={selected.code} initialOfficeIntake={selected.startOfficeIntake} initialCode={selected.code} intake={selected.intake} domain={selected.domain} onOpenCase={setReceiptCaseId} onCreateCase={setIntakeReceipt}/>}{receiptCaseId&&<AfterSalesPanel customerWorkspace={workspace===customerScanWorkspace} user={user} demo={false} domain={selected?.domain||'home'} embedded workTarget={receiptCaseId} onNavigate={(section,target)=>{onNavigate(section,target);close()}}/>}{intakeReceipt&&<AfterSalesPanel customerWorkspace={workspace===customerScanWorkspace} user={user} demo={false} domain={intakeReceipt.data.domain} embedded intakeReceipt={intakeReceipt} onNavigate={(section,target)=>{onNavigate(section,target);close()}}/>}</DialogContent>}</Dialog></>;
}
