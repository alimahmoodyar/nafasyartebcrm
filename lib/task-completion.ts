// Workflow tasks close from the record that owns their stage.
const sourceFlags = [
 'assetWorkflow','assetWorkflowV2','buildIntakeWorkflow','employeePurchaseWorkflow','foreignPurchaseWorkflow',
 'guaranteeWorkflow','hospitalWorkflow','materialWorkflow','personnelWorkflow','projectDailyWorkflow',
 'purchaseInvoiceWorkflow','purchaseServiceWorkflow','qmsWorkflow','replenishmentWorkflow','salesLeadWorkflow',
 'salesMonitorWorkflow','salesReport','salesReturnWorkflow','salesWorkflow','serviceCommercial',
 'serviceContractWorkflow','servicePaymentWorkflow','serviceWorkflow',
 'sourcingWorkflow','staffMissionWorkflow','subcontractWorkflow','supplierQualityWorkflow','transportWorkflow','treasuryWorkflow',
];

export function taskClosesAtSource(task:{data:Record<string,unknown>;template_id?:string}){
 return sourceFlags.some(flag=>!!task.data[flag])||
  ['build-auto:','build-project:','ap-auto:','purchase-payable:','purchase-settlement:'].some(prefix=>task.template_id?.startsWith(prefix));
}

export function allowsTaskAction(task:{data:Record<string,unknown>;template_id?:string},mode:string){
 if(task.data.qmsWorkflow)return false;
 if(!taskClosesAtSource(task))return true;
 return ['answer','blocked','request_extension'].includes(mode)||
  (mode==='extend'&&!!task.data.replenishmentWorkflow);
}
