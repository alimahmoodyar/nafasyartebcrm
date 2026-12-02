import {floorAddressSql} from '../lib/warehouse-floor';
import {sql} from "drizzle-orm";
export * from './bale-schema';
export * from './accounting-schema';
import {sqliteTable,text,index,integer,primaryKey,uniqueIndex,check} from "drizzle-orm/sqlite-core";
export const records=sqliteTable("records",{id:text("id").primaryKey(),kind:text("kind").notNull(),payload:text("payload").notNull(),created:text("created").notNull()},t=>[index("idx_records_kind").on(t.kind),index("idx_records_kind_code").on(t.kind,sql`json_extract(${t.payload},'$.code')`)]);

export const appIdentity=sqliteTable("app_identity",{id:text("id").primaryKey(),subject:text("subject").notNull().unique()});
export const appMembers=sqliteTable("app_members",{id:text("id").primaryKey(),email:text("email").notNull().unique(),name:text("name").notNull(),unit:text("unit").notNull(),status:text("status").notNull(),subject:text("subject").unique(),permissions:text("permissions").notNull(),revision:integer("revision").notNull().default(1),created:text("created").notNull(),updated:text("updated").notNull()});
export const rolePreviewSessions=sqliteTable("role_preview_sessions",{tokenHash:text("token_hash").primaryKey(),adminId:text("admin_id").notNull(),adminName:text("admin_name").notNull(),memberId:text("member_id").notNull().references(()=>appMembers.id),created:text("created").notNull(),expires:text("expires").notNull()},t=>[index("role_preview_sessions_expiry_idx").on(t.expires),index("role_preview_sessions_member_idx").on(t.memberId)]);
export const accessAudit=sqliteTable("access_audit",{id:text("id").primaryKey(),actor:text("actor").notNull(),target:text("target").notNull(),action:text("action").notNull(),before:text("before"),after:text("after").notNull(),at:text("at").notNull()},t=>[index("idx_access_audit_action_at").on(t.action,t.at),index("idx_access_audit_at").on(t.at)]);

export const firmwareFiles=sqliteTable("firmware_files",{
 versionId:text("version_id").primaryKey().references(()=>records.id),
 objectKey:text("object_key").notNull().unique(),
 filename:text("filename").notNull(),
 byteSize:integer("byte_size").notNull(),
 sha256:text("sha256").notNull(),
 uploadedAt:text("uploaded_at").notNull(),
 uploadedBy:text("uploaded_by").notNull(),
});

export const serialRuns=sqliteTable("serial_runs",{
 id:text("id").primaryKey(),productId:text("product_id").notNull().references(()=>records.id),
 actor:text("actor").notNull(),day:text("day").notNull(),payload:text("payload").notNull(),created:text("created").notNull(),
},t=>[index("idx_serial_runs_day_created").on(t.day,t.created)]);
export const serialReservations=sqliteTable("serial_reservations",{
 serial:text("serial").primaryKey().notNull(),runId:text("run_id").notNull().references(()=>serialRuns.id),
 productId:text("product_id").notNull().references(()=>records.id),
},t=>[index("idx_serial_reservations_run").on(t.runId)]);

export const batchFiles=sqliteTable("batch_files",{
 id:text("id").primaryKey(),batchId:text("batch_id").notNull().references(()=>records.id),
 objectKey:text("object_key").notNull().unique(),filename:text("filename").notNull(),
 byteSize:integer("byte_size").notNull(),sha256:text("sha256").notNull(),
 uploadedAt:text("uploaded_at").notNull(),uploadedBy:text("uploaded_by").notNull(),
},t=>[index("idx_batch_files_batch").on(t.batchId)]);

export const qualityTemplates=sqliteTable("quality_templates",{
 id:text("id").primaryKey(),productId:text("product_id").notNull().references(()=>records.id),
 version:integer("version").notNull(),title:text("title").notNull(),fields:text("fields").notNull(),
 created:text("created").notNull(),createdBy:text("created_by").notNull(),
},t=>[uniqueIndex("idx_quality_template_version").on(t.productId,t.version)]);
export const qualityReports=sqliteTable("quality_reports",{
 id:text("id").primaryKey(),deviceId:text("device_id").notNull().references(()=>records.id),
 templateId:text("template_id").notNull().references(()=>qualityTemplates.id),values:text("values").notNull(),
 verdict:text("verdict").notNull(),notes:text("notes").notNull(),created:text("created").notNull(),createdBy:text("created_by").notNull(),
},t=>[index("idx_quality_reports_device").on(t.deviceId)]);
export const qualityFiles=sqliteTable("quality_files",{
 id:text("id").primaryKey(),reportId:text("report_id").notNull().references(()=>qualityReports.id),
 objectKey:text("object_key").notNull().unique(),filename:text("filename").notNull(),byteSize:integer("byte_size").notNull(),
 sha256:text("sha256").notNull(),uploadedAt:text("uploaded_at").notNull(),uploadedBy:text("uploaded_by").notNull(),
},t=>[index("idx_quality_files_report").on(t.reportId)]);

export const financeFiles=sqliteTable('finance_files',{
 id:text('id').primaryKey(),cadence:text('cadence').notNull(),period:text('period').notNull(),reportId:text('report_id').notNull(),
 objectKey:text('object_key').notNull().unique(),filename:text('filename').notNull(),byteSize:integer('byte_size').notNull(),sha256:text('sha256').notNull(),uploadedAt:text('uploaded_at').notNull(),uploadedBy:text('uploaded_by').notNull(),
},t=>[index('idx_finance_files_period').on(t.cadence,t.period)]);
export const financeNotes=sqliteTable('finance_notes',{
 id:text('id').primaryKey(),cadence:text('cadence').notNull(),period:text('period').notNull(),reportId:text('report_id').notNull(),kind:text('kind').notNull(),body:text('body').notNull(),responsible:text('responsible').notNull(),parentId:text('parent_id'),created:text('created').notNull(),createdBy:text('created_by').notNull(),
},t=>[index('idx_finance_notes_period').on(t.cadence,t.period)]);

export const llmConfigs=sqliteTable('llm_configs',{
 id:text('id').primaryKey(),name:text('name').notNull(),model:text('model').notNull(),baseUrl:text('base_url').notNull(),systemPrompt:text('system_prompt').notNull(),temperature:text('temperature').notNull(),maxTokens:integer('max_tokens').notNull(),tokenCiphertext:text('token_ciphertext'),revision:integer('revision').notNull().default(1),updated:text('updated').notNull(),updatedBy:text('updated_by').notNull(),
});
export const mcpTokens=sqliteTable('mcp_tokens',{
 id:text('id').primaryKey(),tokenHash:text('token_hash').notNull().unique(),subject:text('subject').notNull(),email:text('email').notNull(),name:text('name').notNull(),scope:text('scope').notNull(),expires:text('expires').notNull(),revoked:integer('revoked').notNull().default(0),created:text('created').notNull(),
});
export const mcpStreams=sqliteTable('mcp_streams',{
 id:text('id').primaryKey(),tokenId:text('token_id').notNull().references(()=>mcpTokens.id),expires:text('expires').notNull(),lease:text('lease').notNull(),leaseUntil:text('lease_until').notNull(),
},t=>[index('idx_mcp_streams_token').on(t.tokenId)]);
export const mcpMessages=sqliteTable('mcp_messages',{
 seq:integer('seq').primaryKey({autoIncrement:true}),streamId:text('stream_id').notNull().references(()=>mcpStreams.id,{onDelete:'cascade'}),requestKey:text('request_key').notNull(),requestHash:text('request_hash').notNull(),response:text('response'),created:text('created').notNull(),
},t=>[uniqueIndex('idx_mcp_request').on(t.streamId,t.requestKey)]);

// Inventory quantities use thousandths of the displayed unit (no floating-point stock).
export const bomVersions=sqliteTable('bom_versions',{
 id:text('id').primaryKey(),productId:text('product_id').notNull().references(()=>records.id),version:integer('version').notNull(),lines:text('lines').notNull(),created:text('created').notNull(),actor:text('actor').notNull(),
},t=>[uniqueIndex('idx_bom_version').on(t.productId,t.version)]);
export const inventoryBatches=sqliteTable('inventory_batches',{
 batchId:text('batch_id').primaryKey().references(()=>records.id),partCode:text('part_code').notNull(),unit:text('unit').notNull(),created:text('created').notNull(),
});
export const inventoryOperations=sqliteTable('inventory_operations',{
 id:text('id').primaryKey(),kind:text('kind').notNull(),payload:text('payload').notNull(),actor:text('actor').notNull(),created:text('created').notNull(),guard:integer('guard').notNull(),
},t=>[index('idx_inventory_operations_created').on(t.created),index('idx_inventory_operations_actor_created_kind').on(t.actor,t.created,t.kind),check('inventory_operation_guard',sql`${t.guard} = 1`)]);
export const inventoryBalances=sqliteTable('inventory_balances',{
 id:text('id').primaryKey(),itemId:text('item_id').notNull().references(()=>records.id),warehouse:text('warehouse').notNull(),quantity:integer('quantity').notNull(),
},t=>[uniqueIndex('idx_inventory_balance').on(t.itemId,t.warehouse),check('inventory_nonnegative',sql`${t.quantity} >= 0`)]);
export const inventoryEntries=sqliteTable('inventory_entries',{
 id:text('id').primaryKey(),operationId:text('operation_id').notNull().references(()=>inventoryOperations.id),itemId:text('item_id').notNull().references(()=>records.id),warehouse:text('warehouse').notNull(),delta:integer('delta').notNull(),
},t=>[index('idx_inventory_entries_item').on(t.itemId)]);
export const productionOrders=sqliteTable('production_orders',{
 id:text('id').primaryKey(),deviceId:text('device_id').notNull().unique().references(()=>records.id),bomId:text('bom_id').notNull().references(()=>bomVersions.id),day:text('day').notNull(),operator:text('operator').notNull(),notes:text('notes').notNull(),actor:text('actor').notNull(),created:text('created').notNull(),
});
export const productionMaterials=sqliteTable('production_materials',{
 id:text('id').primaryKey(),orderId:text('order_id').notNull().references(()=>productionOrders.id),batchId:text('batch_id').notNull().references(()=>records.id),warehouse:text('warehouse').notNull(),quantity:integer('quantity').notNull(),
});
export const productionReceipts=sqliteTable('production_receipts',{
 orderId:text('order_id').primaryKey().references(()=>productionOrders.id),operationId:text('operation_id').notNull().unique().references(()=>inventoryOperations.id),created:text('created').notNull(),
});

export const passwordAccounts=sqliteTable('password_accounts',{
 memberId:text('member_id').primaryKey().references(()=>appMembers.id),username:text('username').notNull().unique(),passwordHash:text('password_hash').notNull(),passwordCiphertext:text('password_ciphertext'),mustChange:integer('must_change').notNull().default(0),passwordChangedAt:text('password_changed_at'),version:integer('version').notNull().default(1),
 recoveryMobile:text('recovery_mobile'),recoveryBackupHash:text('recovery_backup_hash'),recoveryRevision:integer('recovery_revision').notNull().default(0),
},t=>[uniqueIndex('idx_password_recovery_mobile').on(t.recoveryMobile)]);
export const passwordRecoveryChallenges=sqliteTable('password_recovery_challenges',{
 tokenHash:text('token_hash').primaryKey().notNull(),memberId:text('member_id').notNull().references(()=>passwordAccounts.memberId,{onDelete:'cascade'}),
 purpose:text('purpose').notNull(),mobile:text('mobile').notNull(),version:integer('version').notNull(),
 recoveryRevision:integer('recovery_revision').notNull(),proof:text('proof').notNull(),expires:text('expires').notNull(),
 attempts:integer('attempts').notNull().default(0),delivered:integer('delivered').notNull().default(0),
},t=>[uniqueIndex('idx_password_recovery_member_purpose').on(t.memberId,t.purpose),index('idx_password_recovery_expires').on(t.expires),check('password_recovery_purpose',sql`${t.purpose} IN ('enroll','reset')`)]);
export const passwordSessions=sqliteTable('password_sessions',{
 hash:text('hash').primaryKey(),memberId:text('member_id').notNull().references(()=>appMembers.id),version:integer('version').notNull(),expires:text('expires').notNull(),created:text('created').notNull(),
},t=>[index('idx_password_sessions_member').on(t.memberId)]);
export const loginAttempts=sqliteTable('login_attempts',{
 key:text('key').primaryKey(),count:integer('count').notNull(),reset:text('reset').notNull(),
});

export const assistantTurns=sqliteTable('assistant_turns',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),question:text('question').notNull(),answer:text('answer'),model:text('model').notNull(),created:text('created').notNull(),
},t=>[index('idx_assistant_turns_owner').on(t.owner,t.created)]);

export const flowEntities=sqliteTable('flow_entities',{
 id:text('id').primaryKey(),type:text('type').notNull(),data:text('data').notNull(),revision:integer('revision').notNull().default(1),created:text('created').notNull(),updated:text('updated').notNull(),
},t=>[index('idx_flow_type').on(t.type),
 index('idx_flow_message_thread').on(t.type,sql`json_extract(${t.data},'$.thread')`,sql`${t.created} DESC`,sql`${t.id} DESC`).where(sql`type='inbox_message'`),
 index('idx_flow_file_thread').on(t.type,sql`json_extract(${t.data},'$.thread')`,sql`${t.created} DESC`,sql`${t.id} DESC`).where(sql`type='inbox_file'`),
 index('idx_flow_inbox_sender').on(t.type,sql`json_extract(${t.data},'$.sender')`).where(sql`type='inbox_thread'`),
 index('idx_flow_inbox_recipient').on(t.type,sql`json_extract(${t.data},'$.recipientId')`).where(sql`type='inbox_thread'`),
 index('idx_flow_receipt_batch').on(sql`json_extract(${t.data},'$.batchId')`).where(sql`type='receipt'`),index('idx_receipt_retired_candidates').on(t.type,t.id).where(sql`type='receipt' AND json_array_length(data,'$.identityHistory')>0`),index('idx_office_serial_created').on(t.type,sql`json_extract(${t.data},'$.domain')`,sql`COALESCE(json_extract(${t.data},'$.agentId'),'')`,sql`json_extract(${t.data},'$.serial')`,sql`${t.created} DESC`,t.id).where(sql`type='as_case' AND json_extract(data,'$.domain')='home' AND COALESCE(json_extract(data,'$.agentId'),'')=''`),index('idx_office_open_created').on(t.type,sql`json_extract(${t.data},'$.domain')`,sql`COALESCE(json_extract(${t.data},'$.agentId'),'')`,sql`${t.created} DESC`,t.id).where(sql`type='as_case' AND json_extract(data,'$.domain')='home' AND COALESCE(json_extract(data,'$.agentId'),'')='' AND NOT (json_extract(data,'$.state') IN ('closed','resolved','returned'))`),index('idx_office_history_created').on(t.type,sql`json_extract(${t.data},'$.domain')`,sql`COALESCE(json_extract(${t.data},'$.agentId'),'')`,sql`${t.created} DESC`,t.id).where(sql`type='as_case' AND json_extract(data,'$.domain')='home' AND COALESCE(json_extract(data,'$.agentId'),'')='' AND json_extract(data,'$.state') IN ('closed','resolved','returned')`),
 index('idx_sourcing_list').on(t.type,t.created,t.id).where(sql`type='foreign_selection' OR type='foreign_statement'`),
 index('idx_sourcing_route_list').on(t.type,sql`json_extract(${t.data},'$.route')`,t.created,t.id).where(sql`type='supplier' OR type='purchase_shipment'`),
 index('idx_sourcing_supplier_items').on(t.type,sql`json_extract(${t.data},'$.supplierId')`,sql`json_extract(${t.data},'$.materialId')`).where(sql`json_extract(data,'$.supplierId') IS NOT NULL`),
 index('idx_sourcing_material_suppliers').on(sql`json_extract(${t.data},'$.materialId')`).where(sql`type='supplier_material'`),
 index('idx_sourcing_link_children').on(t.type,sql`json_extract(${t.data},'$.linkId')`).where(sql`json_extract(data,'$.linkId') IS NOT NULL`),
 index('idx_sourcing_link_orders').on(t.type,sql`json_extract(${t.data},'$.supplierLinkId')`).where(sql`json_extract(data,'$.supplierLinkId') IS NOT NULL`),
 index('idx_sourcing_order_receipts').on(t.type,sql`json_extract(${t.data},'$.purchaseOrderId')`).where(sql`json_extract(data,'$.purchaseOrderId') IS NOT NULL`),
 index('idx_foreign_case_files').on(t.type,sql`coalesce(json_extract(${t.data},'$.caseId'),json_extract(${t.data},'$.shipmentId'))`).where(sql`coalesce(json_extract(data,'$.caseId'),json_extract(data,'$.shipmentId')) IS NOT NULL`),
 index('idx_foreign_statement_match').on(sql`json_extract(${t.data},'$.account')`,sql`json_extract(${t.data},'$.currency')`,sql`json_extract(${t.data},'$.day')`).where(sql`type='foreign_statement_row'`)
]);
export const flowSlots=sqliteTable('flow_slots',{
 location:text('location').notNull(),batchId:text('batch_id').notNull().references(()=>records.id),quantity:integer('quantity').notNull(),note:text('note').notNull().default(''),
},t=>[primaryKey({columns:[t.location,t.batchId]}),index('idx_flow_slots_batch').on(t.batchId),uniqueIndex('idx_flow_slots_shelf_location').on(t.location).where(sql`${t.quantity}>0 AND NOT ${sql.raw(floorAddressSql("location"))}`),check('flow_slot_nonnegative',sql`${t.quantity} >= 0`)]);

export const assistantActions=sqliteTable('assistant_actions',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),turnId:text('turn_id').notNull().references(()=>assistantTurns.id),tool:text('tool').notNull(),args:text('args').notNull(),state:text('state').notNull(),result:text('result'),created:text('created').notNull(),expires:text('expires').notNull(),
},t=>[index('idx_assistant_actions_owner').on(t.owner,t.created)]);

export const dutyRuns=sqliteTable('duty_runs',{
 id:text('id').primaryKey(),templateId:text('template_id').notNull(),period:text('period').notNull(),assignee:text('assignee').notNull().references(()=>appMembers.id),supervisor:text('supervisor'),due:text('due').notNull(),state:text('state').notNull(),data:text('data').notNull(),revision:integer('revision').notNull().default(1),created:text('created').notNull(),updated:text('updated').notNull(),
},t=>[uniqueIndex('idx_duty_occurrence').on(t.templateId,t.period,t.assignee),index('idx_duty_assignee_state').on(t.assignee,t.state),index('idx_duty_supervisor').on(t.supervisor,t.state)]);
export const dutyFiles=sqliteTable('duty_files',{
 id:text('id').primaryKey(),taskId:text('task_id').notNull().references(()=>dutyRuns.id),objectKey:text('object_key').notNull(),filename:text('filename').notNull(),byteSize:integer('byte_size').notNull(),sha256:text('sha256').notNull(),uploadedBy:text('uploaded_by').notNull(),created:text('created').notNull(),
},t=>[index('idx_duty_files_task').on(t.taskId)]);
export const dutyNotices=sqliteTable('duty_notices',{
 id:text('id').primaryKey(),taskId:text('task_id').notNull().references(()=>dutyRuns.id),recipient:text('recipient').notNull(),phase:text('phase').notNull(),message:text('message').notNull(),created:text('created').notNull(),readAt:text('read_at'),
},t=>[uniqueIndex('idx_duty_notice_phase').on(t.taskId,t.recipient,t.phase),index('idx_duty_notice_recipient').on(t.recipient,t.readAt)]);

export const sourcingHolds=sqliteTable('sourcing_holds',{
 id:text('id').primaryKey(),planId:text('plan_id').notNull().references(()=>flowEntities.id),partCode:text('part_code').notNull(),unit:text('unit').notNull(),sourceType:text('source_type').notNull(),sourceId:text('source_id').notNull(),quantity:integer('quantity').notNull(),
},t=>[uniqueIndex('idx_sourcing_hold_source_plan').on(t.planId,t.sourceType,t.sourceId),index('idx_sourcing_hold_source').on(t.sourceType,t.sourceId),check('sourcing_hold_positive',sql`${t.quantity}>0`)]);

export const serviceActivations=sqliteTable('service_activations',{serial:text('serial').primaryKey(),day:text('day').notNull(),months:integer('months').notNull(),source:text('source').notNull(),created:text('created').notNull(),actor:text('actor').notNull()});
export const serviceLots=sqliteTable('service_lots',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),domain:text('domain').notNull(),batchId:text('batch_id').notNull().references(()=>records.id),orderId:text('order_id'),lineId:text('line_id'),quantity:integer('quantity').notNull(),unitRial:text('unit_rial').notNull(),created:text('created').notNull(),
},t=>[index('idx_service_lots_owner').on(t.owner,t.domain),check('service_lot_nonnegative',sql`${t.quantity}>=0`)]);
export const serviceReservations=sqliteTable('service_reservations',{
 id:text('id').primaryKey(),caseId:text('case_id').notNull().references(()=>flowEntities.id),lineId:text('line_id').notNull(),lotId:text('lot_id').notNull().references(()=>serviceLots.id),quantity:integer('quantity').notNull(),
},t=>[uniqueIndex('idx_service_reserve_line_lot').on(t.caseId,t.lineId,t.lotId),index('idx_service_reserve_lot').on(t.lotId),check('service_reservation_positive',sql`${t.quantity}>0`)]);
export const serviceLedger=sqliteTable('service_ledger',{
 id:text('id').primaryKey(),agentId:text('agent_id').notNull().references(()=>flowEntities.id),domain:text('domain').notNull(),kind:text('kind').notNull(),sourceId:text('source_id').notNull(),debit:text('debit').notNull(),credit:text('credit').notNull(),due:text('due'),data:text('data').notNull(),created:text('created').notNull(),actor:text('actor').notNull(),
},t=>[uniqueIndex('idx_service_ledger_source_kind').on(t.sourceId,t.kind),index('idx_service_ledger_agent').on(t.agentId,t.created)]);
export const serviceOffsets=sqliteTable('service_offsets',{
 id:text('id').primaryKey(),debitId:text('debit_id').notNull().references(()=>serviceLedger.id),creditId:text('credit_id').notNull().references(()=>serviceLedger.id),amount:text('amount').notNull(),created:text('created').notNull(),actor:text('actor').notNull(),
},t=>[index('idx_service_offset_debit').on(t.debitId),index('idx_service_offset_credit').on(t.creditId)]);
export const serviceFiles=sqliteTable('service_files',{
 id:text('id').primaryKey(),caseId:text('case_id').notNull().references(()=>flowEntities.id),purpose:text('purpose').notNull(),objectKey:text('object_key').notNull(),filename:text('filename').notNull(),mime:text('mime').notNull(),byteSize:integer('byte_size').notNull(),sha256:text('sha256').notNull(),created:text('created').notNull(),actor:text('actor').notNull(),
},t=>[index('idx_service_files_case').on(t.caseId)]);

export const resetControl=sqliteTable('reset_control',{
 id:integer('id').primaryKey(),passwordHash:text('password_hash'),phase:text('phase').notNull().default('testing'),jobId:text('job_id'),internal:integer('internal').notNull().default(0),revision:integer('revision').notNull().default(1),updated:text('updated').notNull(),
},t=>[check('reset_singleton',sql`${t.id}=1`),check('reset_internal_flag',sql`${t.internal} IN (0,1)`)]);
export const resetJobs=sqliteTable('reset_jobs',{
 id:text('id').primaryKey(),owner:text('owner').notNull(),scope:text('scope').notNull(),state:text('state').notNull(),created:text('created').notNull(),expires:text('expires').notNull(),backupKey:text('backup_key'),backupHash:text('backup_hash'),byteSize:integer('byte_size'),summary:text('summary'),downloadedAt:text('downloaded_at'),completed:text('completed'),guard:integer('guard').notNull().default(1),
},t=>[check('reset_job_guard',sql`${t.guard}=1`)]);

export * from "./training-schema";

// Numeric provider usage only. Snapshots survive user/profile deletion; no FK to mutable accounts.
export const llmUsage=sqliteTable('llm_usage',{
 id:text('id').primaryKey(),requestId:text('request_id').notNull(),userId:text('user_id').notNull(),userName:text('user_name').notNull(),username:text('username').notNull(),
 profileId:text('profile_id').notNull(),profileName:text('profile_name').notNull(),model:text('model').notNull(),responseModel:text('response_model'),source:text('source').notNull(),round:integer('round').notNull(),attempt:integer('attempt').notNull(),
 day:text('day').notNull(),startedAt:text('started_at').notNull(),finishedAt:text('finished_at'),durationMs:integer('duration_ms'),status:text('status').notNull(),httpStatus:integer('http_status'),errorCode:text('error_code'),responseId:text('response_id'),
 inputTokens:integer('input_tokens'),outputTokens:integer('output_tokens'),totalTokens:integer('total_tokens'),reportedTotalTokens:integer('reported_total_tokens'),cachedTokens:integer('cached_tokens'),reasoningTokens:integer('reasoning_tokens'),usageJson:text('usage_json'),usageComplete:integer('usage_complete').notNull().default(0),totalMismatch:integer('total_mismatch').notNull().default(0),
},t=>[index('idx_llm_usage_day').on(t.day,t.startedAt,t.id),index('idx_llm_usage_user_day').on(t.userId,t.day),index('idx_llm_usage_request').on(t.requestId)]);

// Private owner-only reminders; separate from broadly readable workflow entities.
export const personalReminders=sqliteTable('personal_reminders',{id:text('id').primaryKey(),owner:text('owner').notNull(),data:text('data').notNull(),revision:integer('revision').notNull().default(1),created:text('created').notNull(),updated:text('updated').notNull()},t=>[index('idx_personal_reminders_owner').on(t.owner,t.updated)]);

export const attendanceFaces=sqliteTable('attendance_faces',{memberId:text('member_id').primaryKey().notNull(),vectors:text('vectors').notNull(),revision:integer('revision').notNull(),created:text('created').notNull(),updated:text('updated').notNull(),recordedBy:text('recorded_by').notNull()});
