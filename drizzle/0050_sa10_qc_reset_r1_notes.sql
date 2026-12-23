-- One-time owner-approved description. Keep any existing notes and all HEX metadata.
INSERT INTO access_audit(id, actor, target, action, before, after, at)
SELECT 'migration:0050:sa10-qc-reset-r1', 'system:migration:0050', r.id, 'edit_firmware_notes',
       json_object('notes',json_extract(r.payload,'$.notes')),
       json_object('notes','نسخهٔ آزمایشی کنترل کیفیت | سوشیا ۱۰ لیتری SA10
برد رله‌دار SOSHYA STM32F030C8 با تنظیم ۵۶۰۰/۵۰۰

کاربرد
پس از آزمون کنترل کیفیت، شمارندهٔ کارکرد نمایشی و شمارندهٔ سرویس صفر می‌شوند. مجموع واقعی کارکرد حفظ می‌شود.

روش اجرا
هنگام روشن کردن دستگاه، کلیدهای ▲ و ▼ را هم‌زمان ۳ ثانیه نگه دارید. در این مدت «-----» نمایش داده می‌شود. رها کردن زودتر کلیدها عملیات را لغو می‌کند.

محدودیت و نتیجه
فقط پیش از رسیدن کارکرد واقعی به ۱۰۰ ساعت و حداکثر ۳ بار قابل اجراست.
rSt-1، rSt-2 و rSt-3 نشان‌دهندهٔ موفقیت بار اول، دوم و سوم هستند.
FULL یعنی هر سه نوبت استفاده شده است.
F-ACS یعنی کارکرد واقعی به ۱۰۰ ساعت یا بیشتر رسیده است.
F-Err یعنی صفر شدن شمارنده‌ها تأیید نشده است. نتیجه را برای بررسی فنی ثبت کنید.

وضعیت هنگام ثبت
فقط برای آزمون کنترل کیفیت. شبیه‌سازی نرم‌افزاری انجام شده است. عملکرد روی برد واقعی و مجوز تولید هنوز تأیید نشده‌اند.'),
       strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM records r JOIN firmware_files f ON f.version_id=r.id
WHERE r.id='firmware:54f4bde3e42d6271864c15b789953317103767a1d730c4efc236a0039e1b50e4'
  AND r.kind='firmware' AND json_extract(r.payload,'$.version')='qc-reset-r1-26f9726c'
  AND json_extract(r.payload,'$.deviceModel')='SA10'
  AND json_extract(r.payload,'$.name')='SOSHYA LAB'
  AND json_extract(r.payload,'$.board')='SOSHYA STM32F030C8'
  AND f.sha256='26f9726c196991e99809cd2611a4cfda06fa138027ae7c9f317d785c73ebd509'
  AND coalesce(json_extract(r.payload,'$.notes'),'')=''
  AND NOT EXISTS (SELECT 1 FROM access_audit WHERE id='migration:0050:sa10-qc-reset-r1');
--> statement-breakpoint
UPDATE records SET payload=json_set(payload,'$.notes',json_extract(a.after,'$.notes'))
FROM access_audit a
WHERE a.id='migration:0050:sa10-qc-reset-r1' AND records.id=a.target
  AND records.kind='firmware' AND coalesce(json_extract(records.payload,'$.notes'),'')=''
  AND EXISTS (SELECT 1 FROM firmware_files f WHERE f.version_id=records.id
    AND f.sha256='26f9726c196991e99809cd2611a4cfda06fa138027ae7c9f317d785c73ebd509');
