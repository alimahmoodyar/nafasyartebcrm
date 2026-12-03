// Presentation metadata for open-object MCP contracts. Domain handlers remain the source of validation.
// A space-separated list names fields, never default values or fabricated evidence.
import {maxSalesPaymentDays} from './sales-payment-terms';
import {partnerKinds} from './sales-network-contract';
export const operationDataFields:Record<string,Record<string,string>>={
 sales_bank_apply:{terminal:'terminalId revision serial terminalCode provider accountId agentId handedDay validFrom validTo active notes',import:'accountId coverageFrom coverageTo emptyStatement filename contentBase64 sheet mapping rows',archive_pos:'accountId coverageFrom coverageTo emptyStatement filename contentBase64 sheet rows',reconcile:'rowIds',reverse:'rowId revision reason'},
 routine_production_apply:{plan:'routeId method count memberIds day days start end qcMemberId previewKey notes',start:'jobId revision count notes',cancel_job:'jobId revision notes',policy:'effective restMinutes setupMinutes lowerPercent upperPercent notes',route:'targetKind productId materialId steps notes',product_version:'productId design firmware effectiveFrom notes',lot:'routeId title count notes',assign:'lotId revision memberId memberIds day start end stage count rework notes',adjust:'jobId revision leaveMinutes downtimeMinutes setupMinutes overtimeApproved notes',output:'jobId revision good scrap reworkCount overtime overtimeReference allocations varianceReason notes',close:'jobId revision actualMinutes overtimeMinutes overtimeReference notes',reason:'jobId revision notes',review:'jobId revision notes',quality:'lotId revision good scrap reworkCount reference warehouseId notes',cost:'lotId revision rates overhead basis reference notes'},
 sales_network_apply:{assign:'agentId revision ownerId notes',template:'kind title templateType effectiveFrom durationDays productPrices discountBps cashBps days minCashBps maxDays previousId',partner:'agentId revision kind ownerId contactDays reorderDays notes',contact:'agentId channel day nextAction nextDue notes',case:'agentId kind title nextAction nextDue notes',case_update:'agentId recordId revision state nextAction nextDue notes',contract:'agentId reference start end bps notes',contract_review:'agentId recordId revision approved notes',commission_settlement:'agentId amount notes',commission_review:'agentId recordId revision approved notes',commission_pay:'agentId recordId revision reference day notes',commission_cancel:'agentId recordId revision notes',check_link:'agentId recordId revision invoiceId notes'},
 purchase_shipment_apply:{specifications:'linkId revision materialRevision generalSpecs supplierSpecs day notes',create:'supplierId title reference currency day lines notes',register:'shipmentId revision day reference documentId notes',permit:'shipmentId revision day reference documentId notes',amend:'shipmentId revision day reference documentId notes',actual:'shipmentId revision day documentId lines notes',historical:'shipmentId revision day documentId lines notes'},
 foreign_purchase_apply:{selection_create:'materialId ownerId managerId due notes',selection_candidate:'caseId revision linkId day sampleDue notes',sample_received:'caseId revision day reference documentId notes',sample_review:'caseId revision day approved documentId notes',selection_reopen:'caseId revision due notes',configure:'caseId revision ownerId managerId logisticsId inventoryId receiptDays reminderDays notes',fx_queue:'caseId revision day reference notes',fx_allocate:'caseId revision day reference amount documentId notes',fx_buy:'caseId revision day reference amount account expectedReference documentId notes',obligation_due:'caseId revision fxId due notes',fx_receipt:'caseId revision fxId rowId amount notes',fx_receipt_undo:'caseId revision fxId rowId notes',obligation_close:'caseId revision fxId day documentId notes',order:'caseId revision day deliveryDay reference documentId notes',prepayment:'caseId revision day amount reference documentId notes',delivery:'caseId revision deliveryDay notes',ready:'caseId revision day notes',ship:'caseId revision day reference documentId notes',clearing:'caseId revision day reference documentId notes',clear:'caseId revision day reference documentId notes',receive:'caseId revision warehouseId qcOwner day lines finish discrepancyResolution notes',cost_add:'caseId revision title day amountRial reference documentId notes',cost_review:'caseId revision costId approved basis manual notes',register:'caseId revision day reference documentId notes',permit:'caseId revision day reference documentId notes',actual:'caseId revision day documentId lines notes',amend:'caseId revision day reference documentId notes'},
 apply_qms_record:{save:'recordId revision kind title productId private formPurpose ownerId reviewerId due values fields templateId links notes',submit:'recordId revision notes',approve:'recordId revision notes',return:'recordId revision notes',close:'recordId revision notes',revise:'recordId revision notes',acknowledge:'recordId revision notes',hold:'recordId revision notes',install_positions:'notes'},
 manage_qms_file:{start:'parentId filename size',complete:'fileId',cancel:'fileId'},
 inbox_apply:{create:'recipientType recipientId kind title body priority due link',reply:'threadId revision body',claim:'threadId revision',start:'threadId revision',blocked:'threadId revision body',submit:'threadId revision body',approve:'threadId revision body',reopen:'threadId revision body',close:'threadId revision body',cancel:'threadId revision body',convert:'threadId revision due',reschedule:'threadId revision due',read:'threadId',snooze:'threadId until'}
};
const object=(keys:string):any=>({type:'object',properties:Object.fromEntries(keys.split(' ').filter(Boolean).map(k=>[k,{}]))});
export function operationDataSchema(tool:string,mode:string):any|undefined{
 const keys=operationDataFields[tool]?.[mode];if(!keys)return;
 const schema=object(keys),p=schema.properties;
 const choose=(key:string,options:Record<string,string>)=>{if(p[key])Object.assign(p[key],{type:'string',enum:Object.keys(options),enumLabels:options});};
 if(tool==='sales_network_apply'){
  if(mode==='template'){
   choose('templateType',{fixed:'الگوی ثابت',promotion:'پروموشن مدت‌دار'});Object.assign(p.templateType,{title:'نوع الگوی فروش',default:'fixed'});
   Object.assign(p.effectiveFrom,{type:'string',format:'date',title:'تاریخ شروع اعتبار'});
   Object.assign(p.durationDays,{type:'integer',minimum:1,title:'مدت پروموشن (روز)'});
   p.productPrices={type:'array',title:'کالاها و قیمت پایه الگو',minItems:1,maxItems:100,items:{type:'object',properties:{productId:{type:'string',title:'کالا'},unitPrice:{type:'string',format:'money',title:'قیمت پایه هر واحد پیش از تخفیف',pattern:'^[1-9][0-9]{0,17}$'}},required:['productId','unitPrice']}};
   schema.required=['productPrices'];
  }else schema.required=mode==='assign'?['agentId','revision','ownerId']:['notes'];
  choose('kind',['template','partner'].includes(mode)?{representative:partnerKinds.representative,reseller:'عامل خریدار',branch:'شعبه امانی',end_customer:'مصرف‌کننده نهایی',...(mode==='partner'?{referrer:'عامل معرف / پورسانتی'}:{})}:{training:'آموزش',marketing:'بازاریابی',support:'پشتیبانی',complaint:'شکایت',development:'درخواست توسعه'});
  choose('channel',{call:'تماس تلفنی',visit:'مراجعه حضوری',meeting:'جلسه',message:'پیام'});
  choose('state',{open:'باز',closed:'بسته‌شده'});
 }
 if(tool==='foreign_purchase_apply')choose('basis',{value:'ارزش کالا',weight:'وزن',manual:'تخصیص دستی'});
 if(tool==='inbox_apply'){
  choose('recipientType',{person:'شخص',position:'سمت سازمانی'});choose('kind',{message:'پیام',request:'درخواست کاری'});choose('priority',{normal:'عادی',urgent:'فوری'});
  if(p.link)p.link=object('section id');
 }
 const booleans=['active','approved','rework','overtime','overtimeApproved','finish','private'];
 for(const k of booleans)if(p[k])p[k].type='boolean';
 if(tool==='sales_bank_apply'){for(const key of ['validFrom','validTo','handedDay','coverageFrom','coverageTo'])if(p[key])Object.assign(p[key],{type:'string',format:'date'});if(p.contentBase64)p.contentBase64={type:'string',uiHidden:true};}
 if(tool==='routine_production_apply'){
  choose('method',{quantity:'بر اساس تعداد موردنیاز',people:'بر اساس افراد و زمان'});if(p.memberIds)p.memberIds={type:'array',items:{type:'string'}};if(p.previewKey)p.previewKey={type:'string',uiHidden:true};if(mode==='quality'&&p.reference)p.reference.title='مرجع کنترل کیفیت';
  for(const k of ['restMinutes','setupMinutes','efficiencyPercent','lowerPercent','upperPercent','count','stage','leaveMinutes','downtimeMinutes','good','scrap','reworkCount','actualMinutes','overtimeMinutes'])if(p[k])p[k].type='number';
  if(p.steps)p.steps={type:'array',items:object('title minutes crewSize bom')};
  if(p.steps){p.steps.items.properties.minutes.type='number';p.steps.items.properties.crewSize.type='number';p.steps.items.properties.bom={type:'array',items:object('materialId quantity')};}
  if(p.rates)p.rates={type:'array',items:object('jobId hourly overtimeHourly')};
  if(p.allocations)p.allocations={type:'array',items:object('batchId quantity')};
 }
 if(['purchase_shipment_apply','foreign_purchase_apply'].includes(tool)&&p.lines)p.lines={type:'array',items:object(mode==='receive'?'linkId quantity discrepancy manufacturerLot':'linkId quantity unitPrice packaging netKg grossKg volumeM3')};
 if(p.manual)p.manual={type:'array',items:object('linkId amountRial')};
 for(const k of ['discountBps','cashBps','minCashBps','maxMonths','months','days','maxDays','bps','contactDays','reorderDays','receiptDays','size'])if(p[k])p[k].type='number';
 if(tool==='sales_network_apply')for(const key of ['days','maxDays'])if(p[key])Object.assign(p[key],{type:'integer',minimum:0,maximum:maxSalesPaymentDays});
 if(p.reminderDays)p.reminderDays={type:'array',items:{type:'number'}};
 if(tool==='apply_qms_record'){
  if(p.values)p.values={type:'object',properties:{}};
  if(p.fields)p.fields={type:'array',items:object('key label type required options')};
  if(p.fields){p.fields.items.properties.required.type='boolean';p.fields.items.properties.type={type:'string',enum:['text','number','date','choice','boolean'],enumLabels:{text:'متن',number:'عدد',date:'تاریخ',choice:'انتخاب از فهرست',boolean:'بله / خیر'}};p.fields.items.properties.options={type:'array',items:{type:'string'}};}
  if(p.links)p.links={type:'array',items:{type:'string'}};
 }
 if(tool==='staff_mission_apply'&&p.payTimes)p.payTimes={type:'object',properties:{arrivedAt:{type:'string'},returnStartedAt:{type:'string'},work:{type:'array',items:{type:'object',properties:{memberId:{type:'string'},start:{type:'string'},end:{type:'string'},notes:{type:'string'}},required:['memberId','start','end','notes']}}},required:['arrivedAt','returnStartedAt','work']};
 return schema;
}
// Only prune field supersets where the mode contract is explicit. Never remove argument values.
export function visiblePersonnelFields(args:any):string[]{
 const common=['mode','recordId','notes'],modes:Record<string,string>={profile_setup:'memberId',employee:'memberId code unit title location employment managerId start end leaveMinutes leaveOpeningAsOf bankAccount bankName accountNumber personal active productionEligible',shift:'title startTime endTime breakMinutes weekdays holidays',assignment:'memberId start end shiftId',delegate:'managerId memberId start end',policy:'title insuranceBps insuranceCap taxBps taxExemption',ruling:'memberId title effective text monthlyBase monthlyAllowance overtimeHourly policyId',document:'memberId title effective text',punch:'memberId day at direction reference',period:'title start end deadline memberIds',calculate:'adjustments',pay:'amount day reference',approve:'',reject:'',withdraw:'',submit:'',publish:'',acknowledge:'',close_work:'',reopen_work:'',approve_payroll:'',approve_payment:'',close_period:'',cancel_calculation:''};
 const facts='childrenCount children insuranceNumber insuranceDays insuranceAsOf insuranceSourceId insuranceConfirmed',contractFacts='salaryEffective employment shiftWork priorSeniorityDaily seniorityAsOf benefits',person='name mobile memberId location employment managerId start nationalId birthDate maritalStatus address emergencyContact bankAccount bankName accountNumber personal '+facts;
 Object.assign(modes,{personnel_create:person,personnel_complete:'',employee:modes.employee+' '+person+' familyEffective',contract_save:'memberId start end baseSalary salaryBasis text previousId '+contractFacts,contract_finalize:'memberId start end baseSalary salaryBasis text previousId '+contractFacts,contract_edit:'memberId start end baseSalary salaryBasis text previousId '+contractFacts,contract_close:'',family_start:'memberId familyEvent eventDate childName childId validUntil institution',family_submit:'',family_approve:'effective',family_reject:'',file_approve:'',file_reject:'',salary_amend:'contractId effective baseSalary salaryBasis '+contractFacts,shift:modes.shift+' dayRules',payroll_policy:'title start end source minimumDaily fullDayMinutes hourlyPaidOffMinutes insuranceRequiredDays insuranceDailyCap insuranceBps employerBps unemploymentBps taxExemption taxInsuranceDeductionBps taxSource taxConfirmed baseInsured baseTaxable jobInsured jobTaxable welfareInsured welfareTaxable allowanceDivisor restPay components taxBands',payroll_work_accept:'memberIds',payroll_prepare:'memberIds adjustments',payroll_calculate:'memberIds adjustments',payroll_finalize:'warningsReviewed',payroll_edit:'lines loanDeductions otherDeduction insuranceOverride taxOverride fileIds missionReviewed preview',payroll_recalculate:''});
 if(args.mode==='request'){
  const kinds:Record<string,string>={leave:'start end leaveType hourly',mission:'start end hourly',correction:'start end inAt outAt',overtime:'start end inAt outAt',shift:'start end shiftId substituteId',objection:'targetId',profile:'bankAccount personal',loan:'amount installments repaymentStart',advance:'amount installments repaymentStart',cancel:'targetId',certificate:''};
  return [...common,'memberId','kind',...(kinds[args.kind]||'').split(' '),...(['leave','mission'].includes(args.kind)&&args.hourly?['startTime','endTime']:[])];
 }
 return args.mode in modes?[...common,...modes[args.mode].split(' ')]:[];
}
