# بررسی سابقهٔ فعالیت کاربران هم‌نفس

بررسی محلی کد در ۱۵ دسامبر ۲۰۲۶ انجام شد. داده عملیاتی خوانده نشد.

## گزارش مدیر سامانه

ابزار `get_staff_activity` فقط برای مدیر سامانه است. نام یکتا و یک نوع فعالیت الزامی است. مبنا تمام سابقهٔ باقی‌مانده است. برای مثال، درخواست زیر تعداد محصولات یکتای دارای قیمت و شرایط پرداخت را در همه نسخه‌ها و دسته‌های خریدار می‌شمارد.

```json
{"name":"موحد","activity":"sales_terms"}
```

برای بازهٔ زمانی، `from` شامل ابتدا و `until` بدون انتها است. زمان با منطقهٔ زمانی فرستاده می‌شود. برای روز تهران از نیمه‌شب با آفست تهران تا نیمه‌شب بعد استفاده شود. پیش از گزارش حساس به زمان، ساعت سامانه بررسی شود. `recent` پیش‌فرض صفر و حداکثر ۲۰ سطر آخر شامل زمان، نوع کار و شناسهٔ شیء است.

| فعالیت | منبع و واحد | محدودیت |
|---|---|---|
| sales_terms | نسخه‌های sales_template و اولین رخداد history در lib/sales-network.ts | محصول یکتا با قیمت مثبت و شرایط پرداخت. نسخه‌های آینده و منقضی هم حساب می‌شوند. تعداد دستگاه فیزیکی فروخته‌شده نیست. |
| material | flow_material در app/api/flow | ذخیره شناسنامه شامل ویرایش، به تفکیک شناسه کالا |
| placement | locationHistory در app/api/flow و app/api/warehouse/helpers | تغییر محل غیرخالی به نام اعمال‌کننده. در تأیید پیشنهاد، انباردار ثبت می‌شود. |
| placement_proposal | warehouse_helper_job از نوع dossier | پیشنهاد دارای محل به نام کمک‌انباردار، با هر نتیجه |
| photo و photo_removal | attach_material_photo و remove_material_photo در app/api/material-photos | تاریخچه عملیات حتی اگر بعداً عکس حذف شود |
| photo_proposal | propose_material_photo | ثبت پیشنهاد تصویر، مستقل از پذیرش |
| opening_label | production_opening_labels و اتصال به رکورد بچ | کد قطعه یکتا شامل صدور مجدد. چاپ فیزیکی قابل اثبات نیست. |

`operations` تعداد عملیات است و `distinctObjects` تعداد شناسه‌های یکتای قابل بازیابی. برای سابقه فاقد زمان، شیء یا عامل، `verifiedTotal` تهی است. سوابق بی‌عامل به کسی نسبت داده نمی‌شود. نتیجه فقط سوابق باقی‌مانده و شناسه‌های محلی و متصل فعلی را پوشش می‌دهد. حذف سوابق، تغییر هویت اتصال یا عملیاتی که از ابتدا ثبت نشده‌اند از این گزارش قابل تشخیص کامل نیستند. هیچ مبلغ، تصویر، متن خصوصی یا محتوای تغییر برگردانده نمی‌شود.

## بررسی سراسری اولیه

در ۱۸۳ فایل مسیر API دارای تعریف مستقیم عملیات POST، PUT، PATCH یا DELETE، در ۹۴ فایل نشانهٔ ثبت سابقه در خود فایل و در ۷۸ مورد در یک کتابخانه واردشده پیدا شد. ۱۱ مورد نیازمند بررسی جداگانه‌اند. این شمارش وجود سابقه برای تک‌تک عملیات را اثبات نمی‌کند. بعضی عملیات محاسبه، آزمایش، یا مسیر بازنشسته‌اند.

- در admin/sms-panel تابع savePanel تنظیم رمزگذاری‌شده را جایگزین می‌کند. در این مسیر ثبت شناسه تغییر‌دهنده و زمان هر نسخه دیده نشد. توصیه می‌شود تنها مشخصات رخداد و نام فیلدهای تغییرکرده ثبت شود.
- در device-pair وضعیت اتصال تغییر می‌کند. سابقه مستقل همه تغییرها در این بررسی دیده نشد. داده فرم، کلید اتصال و محتوای دستگاه نباید وارد گزارش شود.
- در legacy-activations شناسه عامل و زمان واردسازی وجود دارد. این مسیر نمونه‌ای از سابقه اختصاصی خارج از الگوی جست‌وجو است.
- مسیر تنظیم قدیمی انبار و دو مسیر training بازنشسته‌اند. مسیرهای محاسبه، تست و یکپارچه‌سازی نیاز به بررسی کاربردشان دارند.

## فهرست غربالگری

اولین محل مشاهده access_audit، inventory_operations، history یا فراخوانی audit در فایل مسیر یا یکی از واردسازی‌های مستقیم lib آمده است. این فهرست برای اولویت‌بندی بازبینی است.

| مسیر زیر app/api | محل نشانه |
|---|---|
| accounting | lib/accounting.ts |
| activation-code | app/api/activation-code/route.ts |
| admin/sms-panel | بررسی جداگانه |
| admin/test-sales-orders | lib/test-sales-orders.ts |
| after-sales/agencies | lib/home-service-agency.ts |
| after-sales/agent-accounts | app/api/after-sales/agent-accounts/route.ts |
| after-sales/catalog-import | app/api/after-sales/catalog-import/route.ts |
| after-sales/commercial | lib/service-commercial.ts |
| after-sales/contracts | lib/service-contracts.ts |
| after-sales/files | app/api/after-sales/files/route.ts |
| after-sales/office/followup-sms | lib/after-sales.ts |
| after-sales/office | lib/service-office-history.ts |
| after-sales/part-repairs | lib/part-repairs.ts |
| after-sales/parts | lib/service-parts.ts |
| after-sales/payments | lib/service-payments.ts |
| after-sales/return-parcels | lib/service-return-parcels.ts |
| after-sales | app/api/after-sales/route.ts |
| assets/confirm | lib/asset-links.ts |
| assets/declarations/files | lib/asset-declarations.ts |
| assets/declarations | lib/asset-declarations.ts |
| assets/links | lib/asset-links.ts |
| assets/photos | lib/assets.ts |
| assets | lib/assets.ts |
| assets/workflow | lib/asset-workflow.ts |
| assistant/actions | lib/assistant-storage-errors.ts |
| assistant/forms | lib/mcp/tools.ts |
| assistant | app/api/assistant/route.ts |
| auth/credentials | app/api/auth/credentials/route.ts |
| auth/login | app/api/auth/login/route.ts |
| auth/logout | lib/password-auth.ts |
| auth/recovery | lib/password-recovery.ts |
| batch-files | app/api/batch-files/route.ts |
| bom-effectivity | app/api/bom-effectivity/route.ts |
| bom-import | app/api/bom-import/route.ts |
| build-intake/oxygen-capacity | بررسی جداگانه |
| build-intake | lib/build-intake.ts |
| build-projects | app/api/build-projects/route.ts |
| business-contracts | lib/business-contracts.ts |
| costing | app/api/costing/route.ts |
| custom-order-price | app/api/custom-order-price/route.ts |
| custom-production | lib/custom-production.ts |
| daily-usd | app/api/daily-usd/route.ts |
| daily-work/signal | lib/daily-work.ts |
| development | app/api/development/route.ts |
| device-pair | بررسی جداگانه |
| distribution | app/api/distribution/route.ts |
| employee-purchases | lib/employee-purchases.ts |
| events/catalogs | lib/event-desk.ts |
| events | lib/event-desk.ts |
| expense-register | app/api/expense-register/route.ts |
| finance/files | app/api/finance/files/route.ts |
| finance | app/api/finance/route.ts |
| firmware/files | app/api/firmware/files/route.ts |
| firmware | app/api/firmware/route.ts |
| fleet | lib/company-fleet.ts |
| flow/estimate | بررسی جداگانه |
| flow | app/api/flow/route.ts |
| foreign-purchases/files | app/api/foreign-purchases/files/route.ts |
| foreign-purchases | lib/material-tasks.ts |
| foreign-purchases/statements | lib/foreign-purchase.ts |
| fulfillment | app/api/fulfillment/route.ts |
| guarantees/files | app/api/guarantees/files/route.ts |
| guarantees | lib/business-contracts.ts |
| hospital/accounts | app/api/hospital/accounts/route.ts |
| hospital/assistant | lib/hospital.ts |
| hospital/expenses/files | app/api/hospital/expenses/files/route.ts |
| hospital/expenses | app/api/hospital/expenses/route.ts |
| hospital/files | app/api/hospital/files/route.ts |
| hospital/import-review | lib/hospital.ts |
| hospital | app/api/hospital/route.ts |
| inbox/files | app/api/inbox/files/route.ts |
| inbox/push | lib/inbox.ts |
| inbox | app/api/inbox/route.ts |
| integrations/bale/poll | lib/bale.ts |
| integrations/bale | lib/bale.ts |
| integrations/bale/safir | بررسی جداگانه |
| inventory-counts | app/api/inventory-counts/route.ts |
| label-templates | lib/label-templates.ts |
| legacy-activations | بررسی جداگانه |
| llm-config | app/api/llm-config/route.ts |
| llm-config/test | بررسی جداگانه |
| material-files | app/api/material-files/route.ts |
| material-import | app/api/material-import/route.ts |
| material-photos | app/api/material-photos/route.ts |
| mcp-tokens | app/api/mcp-tokens/route.ts |
| member-contact | lib/member-contact.ts |
| personnel/files | lib/personnel-tasks.ts |
| personnel/onboarding | app/api/personnel/onboarding/route.ts |
| personnel | lib/personnel-payroll-facts.ts |
| personnel/stations/audio | lib/personnel-stations.ts |
| personnel/stations/faces | lib/personnel-stations.ts |
| personnel/stations/link | lib/personnel-stations.ts |
| personnel/stations/roster | lib/personnel-stations.ts |
| personnel/stations | lib/personnel-stations.ts |
| personnel/stations/sync | lib/personnel-stations.ts |
| premises/documents | app/api/premises/documents/route.ts |
| premises | lib/premises.ts |
| pricing | lib/pricing.ts |
| product-photos | app/api/product-photos/route.ts |
| production | app/api/production/route.ts |
| profile | app/api/profile/route.ts |
| project-execution | app/api/project-execution/route.ts |
| project-work | lib/project-daily-work.ts |
| public-warranty | lib/activation-diagnostics.ts |
| purchase-payables/files | app/api/purchase-payables/files/route.ts |
| purchase-payables | app/api/purchase-payables/route.ts |
| purchase-returns | lib/purchase-returns.ts |
| purchase-services/files | app/api/purchase-services/files/route.ts |
| purchase-services | lib/purchase-services.ts |
| purchase-settlement/files | app/api/purchase-settlement/files/route.ts |
| purchase-settlement | app/api/purchase-settlement/route.ts |
| purchase-shipments/files | app/api/purchase-shipments/files/route.ts |
| purchase-shipments | lib/purchase-shipments.ts |
| qms/files | app/api/qms/files/route.ts |
| qms | app/api/qms/route.ts |
| quality/files | app/api/quality/files/route.ts |
| quality/reports | app/api/quality/reports/route.ts |
| quality/templates | app/api/quality/templates/route.ts |
| receipt-observations/files | app/api/receipt-observations/files/route.ts |
| receipt-observations | app/api/receipt-observations/route.ts |
| records | app/api/records/route.ts |
| reminders/check | lib/reminders.ts |
| reminders | app/api/reminders/route.ts |
| replenishment | app/api/replenishment/route.ts |
| representative-identity/files | app/api/representative-identity/files/route.ts |
| representative-identity | lib/representative-identity.ts |
| role-preview | app/api/role-preview/route.ts |
| role-profiles | app/api/role-profiles/route.ts |
| role-profiles/warehouse-setup | بررسی جداگانه |
| routine-production/estimate | بررسی جداگانه |
| routine-production | app/api/routine-production/route.ts |
| sales/accounts | app/api/sales/accounts/route.ts |
| sales/bank | lib/sales-bank.ts |
| sales/calls | lib/sales-calls.ts |
| sales/exhibitions | lib/sales-leads.ts |
| sales/files | app/api/sales/files/route.ts |
| sales/leads | lib/duties.ts |
| sales/monitor | app/api/sales/monitor/route.ts |
| sales/network | lib/sales-network.ts |
| sales/office | app/api/sales/office/route.ts |
| sales/quote | lib/sales.ts |
| sales/resources | lib/sales.ts |
| sales/returns | lib/representative-sample.ts |
| sales/rewards | app/api/sales/rewards/route.ts |
| sales | app/api/sales/route.ts |
| sales/word-template | app/api/sales/word-template/route.ts |
| semi-bom | app/api/semi-bom/route.ts |
| semi-master | app/api/semi-master/route.ts |
| serials | app/api/serials/route.ts |
| sourcing/quote-files | app/api/sourcing/quote-files/route.ts |
| sourcing | app/api/sourcing/route.ts |
| staff-missions/files | app/api/staff-missions/files/route.ts |
| staff-missions | lib/staff-missions.ts |
| subcontracts/external-link | lib/subcontract-public.ts |
| subcontracts/files | lib/subcontract.ts |
| subcontracts/handover | lib/subcontract-public.ts |
| subcontracts | lib/subcontract.ts |
| suppliers/files | app/api/suppliers/files/route.ts |
| suppliers/history | app/api/suppliers/history/route.ts |
| suppliers/import | lib/supplier-import.ts |
| suppliers/quality | app/api/suppliers/quality/route.ts |
| suppliers | app/api/suppliers/route.ts |
| system-reset | app/api/system-reset/route.ts |
| tasks/files | app/api/tasks/files/route.ts |
| tasks | app/api/tasks/route.ts |
| tasks/tick | lib/partner-queue.ts |
| training/[...path] | بررسی جداگانه |
| training | بررسی جداگانه |
| transport/external-link | lib/transport-external.ts |
| transport/files | app/api/transport/files/route.ts |
| transport/handover | lib/transport-external.ts |
| transport/receipts | lib/driver-receipts.ts |
| transport | app/api/transport/route.ts |
| treasury/files | app/api/treasury/files/route.ts |
| treasury | lib/finnotech.ts |
| treasury/sms-accounting | lib/accounting.ts |
| users/roles | lib/member-role-assignments.ts |
| users | app/api/users/route.ts |
| warehouse/definitions | app/api/warehouse/definitions/route.ts |
| warehouse/helpers | app/api/warehouse/helpers/route.ts |
| warehouse/movements | app/api/warehouse/movements/route.ts |
| warehouse/service-repairs | app/api/warehouse/service-repairs/route.ts |
| worker-inventory | app/api/worker-inventory/route.ts |
