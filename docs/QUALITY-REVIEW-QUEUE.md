## تأیید نسخهٔ تولید توسط مدیر سامانه در نسخهٔ ۲۵۴

- مسیر board-station همچنان فقط برای رابط تعاملی ایستگاه است. خواندن مدل‌ها و نسخه‌های مجاز و تأیید نسخه با هویت مدیر به فرم وب اضافه شد. قرارداد ابزارهای MCP تغییری ندارد و هیچ ابزار جدیدی برای تأیید تولید، صدور مجوز، دریافت فایل یا فرمان به برد تعریف نشد.
- آزمون محلی ثبت شناسهٔ مدیر، حفظ دسترسی مسئول فنی و رد پیش‌نمایش، محیط آموزشی، نقش نامعتبر، مدل اشتباه، فایل آزمایشی و درخواست با شمارهٔ بازبینی قدیمی را پوشش داد. نمایش فرم و بازگشت به سوابق در دو اندازه بررسی شد.

## ایستگاه پروگرام با نقش فعال مسئول

- استثنای board-station در MCP حفظ شد. مجوز موقت برای یک عملیات حضوری و تبادل با برنامهٔ محلی ویندوز است. ابزار جدیدی برای صدور مجوز، دریافت فایل یا فرمان سخت‌افزاری به مدل داده نشد.
- تأیید رایانه و درخواست‌های آن حذف شد. مدیر نقش را تخصیص می‌دهد و در سوابق تولید نام صادرکنندهٔ سریال و مسئول پروگرام را جدا می‌بیند. هر کاربر مجاز اکنون می‌تواند از رایانهٔ دیگری استفاده کند. تأیید هویت مستقل رایانه دیگر برقرار نیست.
- آزمون محلی board-station در ساختارهای ۰۰۴۶ و ۰۰۴۷، لغو نقش حین دریافت، جداسازی آزمایش، تحویل یک‌باره، ارتقای ساختار و ثبت رسید آفلاین را پوشش می‌دهد. آزمون board-station-ui مسیر نقش‌ها، چاپ و نصب را با دادهٔ نمونه در دو اندازه بررسی می‌کند.

## 2026-12-19 — نسخهٔ ۲۴۴، درخواست تأیید ایستگاه و واسط چاپ

- مسیر board-station در فهرست استثناهای MCP باقی می‌ماند. احراز هویت سخت‌افزار و اعتماد به کلید سرویس به تطبیق شناسه در رابط کاربر و تصمیم مدیر نیاز دارد. به همین دلیل ابزار تازه‌ای برای درخواست، فهرست ایستگاه‌ها، تأیید، رد یا لغو دسترسی در MCP اضافه نشد. قرارداد ۶۶۰ ابزار تغییری نکرد.
- درخواست موقت مسئول واقعی در flow_entities ذخیره می‌شود. ثبت مجوز در board_station_agents به مدیر اختصاص دارد. در آزمون‌های board-station و board-station-ui منع نقش دیگر، محیط آموزشی، رد شناسهٔ مغایر، حذف دسترسی مسئول، جایگزینی، انقضا، بازپخش، لغو و دریافت خودکار نتیجه بررسی شد. تأیید رایانه به‌تنهایی مجوز نسخهٔ تولید یا فرمان پروگرام صادر نمی‌کند.
- واسط مستقل چاپ به چاپگر محلی متصل می‌شود. انتخاب مدل، اندازهٔ ۴۵ در ۳۰، خوانایی QR و چاپ آزمایشی در مرورگر با دادهٔ نمونه بررسی شد. هیچ مجوز حساب یا ابزار ثبت داده به این مسیر اضافه نشد.

## 2026-12-15 — نسخهٔ ۲۳۰، انبار مرکزی، خط تولید و بازرگانی داخلی

- خانه‌های سه نقش با کارت‌های مشترک و کارتابل نقش بازبینی شدند. دسترسی واقعی از مجوز حساب می‌آید. آزمون‌های central-store-browser، production-roles-browser و domestic-role-browser در عرض‌های ۱۲۸۰ و ۳۹۰ با پاسخ آزمایشی اجرا شدند. برای اجرا ابتدا خروجی build لازم است. بررسی سخت‌افزار و دادهٔ واقعی خارج از دامنه است.
- مسئول خط با نقش تولید بدون مجوز انبار خط، تعیین ذخیره، دوره شمارش، شمارش و ارجاع عیب‌یابی را انجام می‌دهد. تحویل از انبار برای این حساب رد می‌شود. سریال، کیفیت، برنامه روزانه و اجرای پروژه با دادهٔ آزمایشی بررسی شدند.
- در بازرگانی داخلی مسیر تأمین‌کننده، کارتابل خرید، استعلام، پیشنهاد، پیگیری خرید و سوابق حفظ شد. مقایسه در موبایل، فرم استعلام و پروندهٔ تأمین‌کننده بازبینی شدند.

- پس از ساخت، با اجرای tests/central-store-browser.cjs در مرورگر محلی و تنظیم CENTRAL_SCREEN_DIR، دو نمای ۱۲۸۰ و ۳۹۰ از خانه، زیرمنوها و عملیات نمونه بررسی می‌شود. حساب عادی ۲۱ و حساب دارای مجوز تکمیلی برگشت مشتری ۲۲ مقصد دارند. بررسی شامل حالت خالی برخی فهرست‌ها نیز هست.
- tests/service-office.cjs --supply مسیر داخلی انبار، تدارکات، خدمات، منع خودتأییدی و عدم تغییر موجودی در تأیید تدارکات را می‌آزماید. افزودن --legacy-supply دریافت محمولهٔ قدیمی را بررسی می‌کند. مسیر سفارش تجاری نمایندگی مجزاست.
- tests/worker-inventory.cjs دریافت برگشت، مغایرت، داغی و درخواست فروش را با حساب انبار مقصد و رد دسترسی انبار دیگر بررسی می‌کند. مجوز عمومی خط برای کاربر مقصد اضافه نشده است.
- اجرای کامل tests/sourcing.cjs موفق شد. نمونهٔ آزمون اکنون سه پیشنهاد، منع انتخاب مستقیم با نقش مدیرعامل، انتخاب توسط مدیر بازرگانی، کنترل توقف جانمایی و حل مغایرت را بررسی می‌کند. اصلاحیهٔ مصوب روی سفارش اصلی در پایگاه دادهٔ آزمایشی شبیه‌سازی شد. سرویس خرید تغییری نکرده است.
- چاپ روی سخت‌افزار، کار با دوربین واقعی و تأیید نسخهٔ آنلاین انبار مرکزی انجام نشده‌اند. این تغییرات بخشی از انتشار ۲۲۹ انبار خط نیستند.

## 2026-12-15 — خانهٔ مسئول انبار خط تولید، بازبینی محلی

- شش ورودی فرایندی با همان مجوزها، اسکن واحد، مسیر مستقیم مواد کارگر و دریافت و برگشت، جداسازی منوی مرکزی و مسئول خط، نمایش اقدامات پروژه بر اساس وضعیت کیفیت و تطبیق. بدون تغییر ثبت موجودی یا مجوزهای عملیاتی.
- بررسی محلی TypeScript و ۲۰ مجموعه آزمون مرتبط از جمله نقش و کارتابل، ورود مواد، انبار، گردش کارگر، پروژه و اسکن موفق بود. tests/line-store-browser.cjs در عرض ۳۹۰ و ۱۲۸۰ با داده مصنوعی شش کارت، فرم‌ها، دو ردیف کارتابل، عدم هم‌پوشانی دکمه بستن و عنوان، خروج، دسترسی محدود و رویداد اسکن را بررسی کرد. آزمون مرورگر به داده واقعی وصل نمی‌شود.
- پیش از انتشار، گردش کامل با حساب چندنقشی و چند انبار، سوابق پروژه‌های قدیمی، اسکن فیزیکی و ثبت انتهابه‌انتها با داده آزمایشی مستقل بررسی شود. پوش یا انتشار انجام نشده است.

## 2026-12-15 — نسخهٔ ۲۱۹

- کنترل مشروط هویت، رویداد خانوادگی مؤثر و مدرک همراه، حفظ سوابق، تغییر هویت، گزارش، بررسی دسترسی و جلوگیری از تکرار یادآوری روزانه در محیط آزمون. get_personnel_onboarding وضعیت هویتی و زمان ارزیابی را بدون اسناد ارائه می‌کند. یادآوری گروهی فقط با انتخاب و تأیید کاربر اداری در مرورگر انجام می‌شود و عملیات ارسال در MCP فعال نشده است.

## 2026-12-15 — نسخهٔ ۲۱۸

- باز کردن شناسنامه، انتخاب انبار، فیلتر محل پیش‌فرض، بررسی عکس پیشنهادی، برگشت، تداخل نسخه، تفکیک انبار، چاپ و چاپ مجدد بدون تغییر موجودی بررسی شوند. ویرایش و ارسال عکس در رابط کاربر انجام می‌شود. قرارداد ابزارهای MCP برای بررسی درخواست و صدور لیبل تغییر نکرده است.

## 2026-12-15 — نسخهٔ ۲۱۷

- کنترل نام انبار، جانمایی خالی، شناسهٔ انبار ناموجود، کد هشت‌رقمی با صفر ابتدایی، نام مشابه فارسی، تداخل محصول و کالا، ثبت هم‌زمان، مجوز مدیر، تغییر وابستگی حین حذف و غیرفعال شدن عکس ردیف حذفی در محیط آزمون بررسی شود. داده‌های عملیاتی تغییر نکنند.

- مسیرهای ثبت محصول و کالا از قراردادهای فعلی با الزام هشت رقم استفاده می‌کنند. ابزار گزارش محدود نام انبار را در بخش وابستگی‌ها برمی‌گرداند. حذف تکراری با تأیید دستی کد مخصوص پنل مدیر است و مجوز حذف خودکار یا حذف عکس به ابزارها اضافه نشد.

## 2026-12-15 — نسخهٔ ۲۱۶

- کنترل مجوز مدیر، شمارش بدون تکرار، جست‌وجوی فارسی، کد دقیق، سقف ۲۵ ردیف، شناسهٔ گزارش و رد درخواست موازی سنگین در آزمون MCP بررسی شوند. مقایسهٔ خروجی با گزارش تکراری‌های انبار شامل بایگانی است.

## 2026-12-15 — نسخهٔ ۲۱۵

- گزارش تکراری‌ها، جست‌وجو، خروجی، دسترسی مدیر، عدم تغییر داده و تشخیص ارقام فارسی و انگلیسی بررسی شود. ثبت هم‌زمان و ورود اکسل، فهرست مواد و خدمات هم آزمایش شود.
- صف واقعی فقط‌خواندنی در پیش‌نمایش، عملیات کاربر مجاز، عرض خانهٔ کمک‌انباردار، بازگشت به خانهٔ مدیر و هشدار ساعت در زمان قطع و بازیابی مرجع بررسی شود.

## 2026-12-15 — نسخهٔ ۲۱۴

- ورودی واحد مدیر فروش، دسترسی به الگوها و سوابق قیمت‌ها، بازگشت از زیرمنو، مسیر قدیمی قیمت و دسترسی مستقل مالی بررسی شود. مجوزهای ثبت و محاسبهٔ قیمت تغییر نکرده‌اند.

## 2026-12-15 — نسخهٔ ۲۱۳

- ساعت مستقل، قطع اینترنت، هشدار مدیر، جداسازی پیش‌نمایش کمک‌انباردار از عملیات واقعی و بازگشت از چهار گروه بررسی شود.
- آزمایش ساعت با node tests/internet-clock.cjs و آزمایش پیش‌نمایش با node tests/warehouse-helper-home-ui.cjs انجام می‌شود.

## 2026-12-14 — وقفهٔ دسترسی، گزارش‌ها و ساعت پیام‌رسان

- [بررسی رخداد](quality-reviews/2026-12-14-mcp-incident.md) و بررسی مجوز گزارش‌های شمارشی، بار خواندن، وقفهٔ موقت و ثبت خطای بدون دادهٔ شخصی.
- کنترل زمان UTC میزبان و برنامه پس از راه‌اندازی، ترتیب پیام‌های مستقیم با برگشت ساعت، صفحه‌بندی و پیوست، نمایش هشدار اختلاف ساعت و رفع آن. بررسی اجرای نمایهٔ ۰۰۴۳ روی نسخهٔ آزمایشی پیش از انتشار.
- علت وقفه و شروع دقیق بازهٔ ساعت نادرست هنوز معلوم نیست. هرگونه اصلاح داده نیازمند تعیین محدوده، پشتیبان و تأیید جداگانه است.

## 2026-12-14 — نسخهٔ ۲۱۲

- قیمت مشترک بین دو دسته، تخفیف مستقل، پروموشن، نسخهٔ هم‌زمان، سقف مذاکره و ثبات سفارش قبلی بررسی شود.
- روی چک ضمانت، عکس اولیه و تکمیلی، کنترل ثبت سامانه و دریافت اصل، تأیید بدون شرح و رد با دلیل بررسی شود.
- چهار گروه کمک‌انباردار، صف بچ آغازین، محدودیت انبار و منع تأیید نهایی توسط کمک‌انباردار بررسی شود.
- انتخاب چاپگر، دسترسی به نصب رابط، چاپ مستقیم، رول و کاغذ، چاپ آزمایشی، خوانایی بارکد و PDF بررسی شود.
- تخصیص نقش حقوقی و نبود دسترسی مالی ضمنی بررسی شود.

## 2026-12-14 — نسخهٔ ۲۱۱

- تخصیص و لغو نقش کمک‌انباردار، محدودیت به انبار مرکزی، چاپ بچ آغازین، منع تأیید نهایی و بسته‌شدن مسیر قبلی بررسی شود.
- فهرست و جست‌وجوی املاک استیجاری خزانه، حذف املاک ملکی از نتایج و آغاز قرارداد برای ملک بدون اجاره‌نامه بررسی شود.
- پیش‌نمایش کارتابل انبار و کیفیت با حساب مدیر، جداسازی دسترسی و حفظ محدودیت نمایندگی بررسی شود.
- کنترل سریالی محصول از میان‌بر و کنترل ورودی، نیمه‌آماده و پروژه از کارتابل بررسی شوند.

## 2026-12-14 — نسخهٔ ۲۱۰

- دسترسی مدیر به تخصیص کمک‌انباردار، محدودیت انبار و حفظ مجوزهای قبلی بررسی شود.
- ثبت تکراری، ارسال مجدد، حفظ اطلاعات تا تأیید مدیر، تخصیص خودکار و انتخاب صریح کارشناس بررسی شود. پرونده‌های قدیمی بدون کارشناس جداگانه تخصیص داده شوند.
- تأیید مالی چک، جلوگیری از ارسال امانی بدون تضمین و صدور فاکتور نماینده پس از خروج کالا بررسی شود. تیک مالی اعلام بررسی دستی است.

## 2026-12-14 — نسخهٔ ۲۰۹

- کنترل عکس فعال، جانمایی و بچ به تفکیک انبار، چند محل، بسته بودن ساخت لیبل، جلوگیری از صدور مجدد، حفظ موجودی و لغو مجوز چاپ در آزمون محلی بررسی شدند. در بازبینی میدانی، نمایش صف و خروجی چاپگر را بررسی کنید. خروج از صف با ساخت بچ انجام می‌شود و چاپ فیزیکی را تأیید نمی‌کند.

## 2026-12-14 — نسخهٔ ۲۰۸

- کنترل دسترسی به تفکیک انبار، لغو و پایان جانشینی، منع خودتأییدی، رسید، انتقال، برگشت و حفظ موجودی در آزمون محلی بررسی می‌شوند. در بازبینی رابط، زمان تهران، انتخاب محل، اسکن و عکس را روی گوشی بررسی کنید. شمارش کمکی سند تعدیل نیست. جانشینی فقط در کارتابل کمک‌انباردار اعمال می‌شود.

## 2026-12-14 — نسخهٔ ۲۰۷

- بازگشت خودکار و پیوند جایگزین به یک نشانی ثابت می‌رسند. مقصد، حفظ پارامترها و جلوگیری از ارسال نشانی مبدأ در آزمایش محلی بررسی شدند. بازگشت از سرور شرکت و ثبت نهایی اتصال نیاز به تأیید کاربر در درخواست تازه دارد.

## 2026-12-13 — نسخهٔ ۲۰۶

- کنترل مبدأ فرم دات و ورود مجدد در همان سایت، جداسازی مجوز هر اتصال، بررسی انتساب نقش در هر خواندن، رد پیش‌نمایش، خواندن بدون تغییر وضعیت و لغو مجوز. اتصال واقعی باید پس از استقرار توسط صاحب حساب تأیید شود.

## 2026-12-13 — نسخهٔ ۲۰۵

- فهرست ثابت ۲۵۶ ابزار با نشان خواندن و مجوز اجرا در سرور کنترل می‌شود. در آزمون یکپارچهٔ محلی، نمایش گزارش‌های حسابداری، پرسنلی، حقوق، خزانه و انبار، اجرای گزارش نشست با حساب اصلی، رد عملیات نوشتن، جلوگیری از افزایش دسترسی مجوز قدیمی و لغو اتصال بررسی شدند.
- بررسی در حساب واقعی پس از انتشار و رضایت مجدد مدیر انجام شود. نمایش گزارش‌های حساس در دات و دامنهٔ پاسخ‌ها تابع دسترسی نقش و قابلیت هر گزارش است. فهرست ابزارها باید پیش از هر توسعه بازبینی شود.

## 2026-12-13 — نسخهٔ ۲۰۴

- آزمون یکپارچهٔ دات با پایگاه دادهٔ آزمایشی، مجوز مدیر، PKCE، بازپخش کد، چرخش توکن، رد ابزارهای خارج از فهرست، فیلدهای گزارش، قطع دسترسی و استقلال کودکس را بررسی می‌کند.
- پس از استقرار، مسیرهای کشف OAuth باید از HTTPS عمومی بدون انتقال ۳۰۷ یا صفحهٔ واسط در دسترس باشند. نمایش افزونه در دات و ورود واقعی مالک نیازمند آزمون جداگانه است.

## 2026-12-13 — نسخهٔ ۲۰۳

- آزمون‌های شبیه‌سازی‌شدهٔ تشخیص IP و رابط فینوتک شامل خطا، اختلاف آدرس و حذف نتیجهٔ قبلی اجرا شدند. پس از استقرار، گزارش چهار مسیر را از پنل شرکت بررسی و ثابت بودن IP را با مسئول شبکه تأیید کنید.

## ۲۰۲۶-۱۲-۱۳ — پوشش ابزارهای MCP، تغییرات محلی

فهرست ۲۳۷ مسیر API با قرارداد ۶۴۳ ابزار مقایسه شد. ۲۹ مسیر شامل ورود، تنظیمات محرمانه، عملیات اختصاصی دستگاه، امضای گیرنده، مسیرهای تکراری یا بازنشسته و کارهای پس‌زمینه با دلیل جداگانه ثبت شدند. فهرست ابزارها از اجرای واقعی تست ساخته می‌شود. هش مسیر گردش مواد شامل اصلاح محلی پیشین تنظیمات انبار است و باید همراه همان نسخه بررسی شود.

آزمون یکپارچه با SQLite، رد عملیات با توکن خواندنی، جلوگیری از ذخیرهٔ ناقص مسئول انبار، استقلال انبار فروش و تأمین، عکس محصول، فروش مستقیم و پستی از طریق MCP تا هشت سند، سیاست ورود انبار و آزمون گالری قبول شدند. حذف ابزار و تغییر برچسب خواندنی در آزمون تشخیص داده شد. شبیه‌سازی پوش بدون فهرست بازبینی رد شد.

بررسی تکمیلی لازم است. تغییر صرف در رابط یا کتابخانهٔ داخلی می‌تواند بدون تغییر قرارداد باقی بماند. برای تک‌تک ابزارها آزمون زنده انجام نشد. ارسال پیامک، سرویس مالی، داده‌های واقعی مشتری و تنظیمات آروان در آزمون‌ها تغییر نکردند. در پنل عملیاتی، دو بررسی دستی IP خروجی فینوتک پاسخی ندادند. مسیر شبکه باید جداگانه بررسی شود.

## ۲۰۲۶-۱۲-۱۲ — اتصال و سرعت پیام‌رسان

پایش زندهٔ کل صندوق، تلاش دوباره با شناسهٔ ثابت پس از قطعی موقت، رفع هم‌پوشانی درخواست‌های فهرست و جست‌وجوی مستقیم گیرنده در ارسال بررسی شدند. آزمون‌های صندوق پیام، پیام صوتی، Web Push، ثبت هم‌زمان بدون پیام تکراری، نصب و فعال‌سازی گارانتی با هشدار پنل پیامک گذشتند. در بررسی بدون ورود، دامنهٔ شرکت برای درخواست نخست صندوق یک تغییرمسیر اضافه برگرداند. مدت ارسال و دریافت بعد از استقرار روی حساب‌های واقعی اندازه‌گیری نشده است. این تغییر مهاجرت دیتابیس ندارد.

## ۲۰۲۶-۱۲-۱۲ — بازبینی پایان روز نسخهٔ ۱۸۱

خانهٔ خزانه‌دار، فرم و گردش پرداخت اجاره، تطبیق اکسل بانک و اعلان پیام‌رسان بررسی شدند. ۲۳ از ۲۵ مجموعهٔ منتخب گذشتند و دو خطای آزمون قدیمی در مبنای ۱۸۰ بازتولید شدند. بازیابی و برابری هش ۱۰۸ جدول با ۳۰۰٬۰۰۰ رکورد ساختگی تأیید شد. پوش GitHub تأیید شده است. فایل اعلان روی دامنهٔ شرکت هنوز کد ۱۸۱ را ارائه نکرد. شواهد، اندازه‌گیری و حدود آزمون در `quality-reviews/2026-12-12-end-of-day.md` ثبت شده‌اند.

## 2026-12-05 — شروع فروش خانگی به مصرف‌کننده

- ابزار فروش به مصرف‌کننده در خانهٔ مسئول فروش محصولات خانگی به فرم مشترک پیش‌فاکتور و سفارش وصل است. خریدار جدید به کارشناس ثبت‌کننده تخصیص پیدا می‌کند و حساب ورود دریافت نمی‌کند. خریدار موجود تابع تخصیص و مشاهدهٔ فعلی است.
- آزمون فرم و مسیر ثبت، نقش مجاز، مشتری تکراری با شمارهٔ نرمال‌شده، حریم خریداران سایر کارشناسان، محدودیت محصولات فعال خانگی، قیمت، ثبت سفارش و ورود به صف بررسی فروش را پوشش داد.

## 2026-12-05 — صورت‌حساب تعمیر خانگی و تحویل قطعه از انبار مرکزی

- در ممیزی تکمیلی، لینک قبلی صورت‌حساب داخلی نیز به سند صادرشده وصل شد. فرم تماس پس از تحویل، مبلغ دریافتی را از ثبت‌های همان صورت‌حساب می‌خواند. وصول ثبت‌شده در پرونده به خزانه و تطبیق بانکی ارسال نمی‌شود.
- پیش‌فاکتور از برآورد نسخه‌دار چاپ می‌شود. صورت‌حساب پس از قبولی آزمون از قطعات مصرف‌شده و اجرت همان پرونده صادر می‌شود. پرداخت‌های تأییدشدهٔ پرونده رسید مستقل با ماندهٔ پس از هر دریافت دارند.
- پروندهٔ مجاز برای تعمیر کسری انبار خدمات را محاسبه و به سفارش‌های باز انبار مرکزی می‌فرستد. ثبت درخواست موجودی را تغییر نمی‌دهد. تحویل با بچ و محل مجاز و تطبیق لیبل، موجودی مرکزی و انبار خدمات را در یک تراکنش تغییر می‌دهد. مصرف تعمیر به موجودی خدمات ثبت می‌شود.
- آزمون با دادهٔ آزمایشی، حساب واقعی هر نقش در محیط تست، دسترسی انبار نامرتبط، تحویل جزئی، تلاش مجدد، نسخهٔ قدیمی درخواست، ثبت وجه بیش از مانده و رسید هر پرداخت را پوشش داد. در مرورگر، ورود کارشناس به پروندهٔ تعمیر و دسترسی انباردار به سفارش‌های باز هم بررسی شد. ساخت برنامه گذشت. بررسی نوع‌ها همچنان خطاهای قبلی فیس‌آیدی و پنل آزمایش نقش را گزارش می‌کند.

## 2026-12-05 — ورود با فیس‌آیدی یا اثر انگشت

- ساخت رسمی و آزمون مسیر واقعی Worker برای جدول‌های موجود و غایب، مبدأ مجاز و نامجاز، شرایط کلید عبور و کوکی امن بررسی شدند. آزمون رابط، پاسخ HTML و تغییرمسیر، قطع شبکه، JSON خراب، پاسخ ورود بدون نشست، و تلاش دوباره را پوشش داد. آزمون TPM برای اتصال، تردد آفلاین و تکرار هم اجرا شد.
- در بررسی روی دامنهٔ شرکت، مسیر عمومی ورود پاسخ ۳۰۷ به همان نشانی داشت. دریافت مستقیم JSON و ورود روی دستگاه بعد از به‌روزرسانی شرکت باید جداگانه بررسی شوند.

## 2026-12-04 — عکس کالا و جزئیات سرنخ

- آزمون مرورگر در سه اندازه، وجود عکس کنار کالای دارای عکس در جست‌وجو و شناسنامه، باز شدن تصویر اصلی بدون تغییر کالا و ادامهٔ جست‌وجو بعد از بستن عکس را بررسی کرد.
- آزمون API تطبیق عکس با کالا، کنار گذاشتن عکس حذف‌شده، دریافت گروهی شناسهٔ عکس‌ها و محدودیت دسترسی حساب‌ها را بررسی کرد.
- آزمون گزارش، درخواست جداگانهٔ همان پرونده با «مشاهده»، نمایش مشخصات و سابقهٔ پیگیری، و دسترسی مدیر فروش، مسئول غرفه و غرفه‌دار را پوشش داد.

## 2026-12-04 — تمرکز کادر پیام و عنوان فروش خانگی

- آزمون مرورگر حفظ تمرکز و متن پیام بعدی هنگام تأخیر تأیید سرور، جلوگیری از ارسال هم‌زمان و رفتار Shift+Enter را بررسی کرد.
- آزمون فهرست مخاطبان، عنوان فروش خانگی را برای نقش تخصیص‌یافته، دسترسی قدیمی و جایگاه ثبت‌شده بررسی کرد.

## 2026-12-04 — گزارش سرنخ‌ها و فعال‌سازی گارانتی

- دسترسی گزارش تیم با مدیر فروش و مسئول منصوب همان غرفه بررسی شد. عضو عادی فقط گزارش خودش را می‌بیند. گزارش امروز بر اساس تاریخ تهران روی سرور باز می‌شود و ثبت‌های روزهای دیگر در روز خود باقی می‌مانند.
- آزمون مرورگر بررسی کرد که مدیر فروش با باز کردن رویداد مستقیماً گزارش را می‌بیند، تنها پروندهٔ انتخاب‌شده برای ویرایش و ارجاع بارگذاری می‌شود و بازگشت به گزارش جست‌وجوی فعال را حفظ می‌کند.
- آزمون فعال‌سازی، جمع‌شدن سریال‌های قدیمی در آمار سایت، حذف ثبت تکراری در روز دیگر و اولویت ثبت رسمی گارانتی برای همان سریال را پوشش می‌دهد.

## 2026-12-04 — شمارهٔ همراه بازدیدکنندگان غرفه

- آزمون مرورگر، پیش‌فرض ایران، جست‌وجوی عراق، انتقال تمرکز به فیلد شماره و ارسال شمارهٔ محلی را بررسی کرد. آزمون API ذخیره با پیش‌شمارهٔ کشور، ورودی نامعتبر، شماره‌های قدیمی و تکرار درخواست ذخیره را پوشش داد.

## 2026-12-04 — فهرست گفتگوهای پیام‌رسان

- در دسکتاپ فهرست گفتگوها در راست و متن گفتگو در چپ قرار می‌گیرد. تعداد پیام‌های خوانده‌نشده کنار نام مخاطب می‌آید و بعد از خواندن حذف می‌شود. شمارنده از همان دادهٔ فهرست گفتگوها دریافت می‌شود.

## 2026-12-04 — پیامک فعال‌سازی کارشناسان خدمات خانگی

- هر دو نقش پاسخ‌گویی مشتری و مسئول نمایندگی‌ها می‌توانند هنگام فعال‌سازی اولیه ارسال را برای همان مشتری روشن کنند. آزمون دو نقش، یکسان بودن متن و درخواست مستقیم پنل با سایت، ارسال‌نشدن در حالت خاموش، جلوگیری از ارسال دوباره و حفظ فعال‌سازی هنگام خطای پنل را بررسی کرد.

## 2026-12-04 — حالت ثبت گروهی و پایلوت ایستگاه

- تردد دوم همان فرد تا پنج دقیقه در صف محلی و سرور رد می‌شود. دوربین پس از آغاز ثبت تا دو دقیقه برای نفرات بعدی در دسترس است. در ایستگاه دوطرفه، پس از فرمان اول ثبت‌های بعدی خودکارند.
- ثبت و ویرایش چهره به انتخاب واحد اداری برای هر ایستگاه فعال می‌شود. به‌روزرسانی پوسته هنگام باز کردن ایستگاه و اتصال به اینترنت بررسی می‌شود. در قطع اتصال از پوستهٔ ذخیره‌شده استفاده می‌شود.
- آزمون دامنه با گواهی‌های ساختگی، ثبت دارای امضا، رد اعتبار کپی‌شده، ارسال دوباره و جایگزینی دستگاه را بررسی کرد. آزمون مرورگر صف امضاشدهٔ آفلاین، رد ثبت تازه پس از نبودن کلید و همگام‌سازی پس از اتصال را بررسی کرد. ثبت و صدور گواهی با TPM فیزیکی شرکت به پایلوت نیاز دارد.

## 2026-12-03 — شنیدن فرمان در ایستگاه تردد

- در آزمون Chrome با وب‌کم و میکروفن مجازی، فرمان‌های پیاپی پنجرهٔ مینیمایز را بالا آوردند و پس از تصویرگیری دوباره مینیمایز کردند. دادهٔ صوتی حین تصویرگیری به تشخیص‌گر رسید و پس از وقفهٔ شبیه‌سازی‌شدهٔ Sleep یا پایان اتصال میکروفن، شنیدن خودکار برگشت. پاسخ تشخیص‌گر به فرمان در آزمون تزریق شد.
- افزونهٔ پنجره هنگام شنیدن درخواست روشن ماندن سیستم را ثبت می‌کند و با توقف شنیدن آن را آزاد می‌کند. آزمون مرورگر نصب و باز شدن آفلاین و معتبر بودن فایل‌های ایستگاه را هم بررسی کرد. Sleep و قفل واقعی ویندوز روی سیستم شرکت در آزمون محلی بررسی نشدند.

## 2026-12-02 — پیش‌نمایش کاتالوگ رویداد

- در پیش‌نمایش ویرایش رویداد منتشرشده، QR باید نشانی صفحهٔ بازدیدکنندهٔ همان رویداد را داشته باشد. برای پیش‌نویس بدون نشانی عمومی، کدی نمایش داده نمی‌شود. صفحهٔ بازدیدکننده نخستین کاتالوگ را باز می‌کند و بازگشت به فهرست کاتالوگ‌ها امکان انتخاب فایل دیگر را می‌دهد.
- بارگذاری کاتالوگی که وسط دادهٔ تصویر قطع شده و نشان پایان PDF را ندارد، پیش از ذخیره رد می‌شود. در پیش‌نمایش، خطای فایل ناقص، دریافت فایل و فایل رمزدار پیام‌های جدا دارند. آزمون بارگذاری مدیر و ورق زدن یک PDF دوصفحه‌ای در مرورگر انجام شد.

## 2026-12-02 — ارسال کد از لینک گارانتی

- مسیر عمومی با پنل ذخیره‌شده، موبایل متفاوت مشتری و گیرندهٔ تست جدا بررسی شد. آزمون محلی ارسال مستقیم کد، ترتیب کد و خوش‌آمدگویی، محدودیت حالت تست، توقف ارسال و تکرار درخواست بدون ارسال مجدد را تأیید کرد.
- جست‌وجوی سریال در ۴۰ هزار سابقهٔ ساختگی با مهاجرت `0037_warranty_serial_lookup.sql` از حدود ۴۳ میلی‌ثانیه به کمتر از یک میلی‌ثانیه رسید. این زمان به جست‌وجوی پایگاه داده مربوط است. تحویل واقعی روی گوشی به آزمون پس از استقرار نیاز دارد.

## 2026-12-02 — بازنشانی رمز پس از ویرایش موبایل پرسنل

- در آزمون محلی، اداری موبایل کارمند را با فرم اطلاعات تماس تغییر داد و مدیر رمز را بازنشانی کرد. ورود با کد ملی و موبایل جدید موفق بود، موبایل قبلی رد شد و سامانه تغییر رمز را در اولین ورود الزامی کرد. شمارهٔ پاک‌شده و نسخهٔ قدیمی اطلاعات تماس نیز مانع بازنشانی شدند.

## 2026-12-01 — ساعت ماهانهٔ برنامه و جزئیات کارکرد روزانه

- در اداری، ماه قبل و بعد را در برنامه‌های کاری انتخاب کنید. جمع زیر هر برنامه و فرم ویرایش با روزهای واقعی همان ماه، تقویم تعطیلی و استراحت شیفت محاسبه می‌شود.
- در گزارش روزانهٔ مدیر، ثبت موفق برنامه و سپس ویرایش آن توسط همان همکار در همان روز باید یک فرم و دو اقدام نشان دهد. در آزمون محلی، خطای اعتبارسنجی و تلاش حساب فاقد دسترسی شمارش نشدند. میانگین تکمیل تنها برای ثبت‌های دارای زمان اندازه‌گیری‌شده در دسترس است.

## 2026-12-01 — نصب آفلاین و حذف ایستگاه

- سرور شرکت درخواست عمومی `/attendance-station/index.html` را به `/attendance-station/` هدایت می‌کند. نسخهٔ ۱۲۳ این پاسخ را پیش از ذخیره رد می‌کرد. در بستهٔ جدید هویت صفحه، سرویس کنترل‌کننده و موجود بودن فایل‌های آفلاین جداگانه بررسی می‌شوند.
- برای پذیرش روی رایانهٔ محل نصب، از ردیف اداری «ادامهٔ نصب» یا «اتصال مجدد» را انتخاب کنید. پس از تأیید فایل‌ها، نصب را از صفحهٔ ایستگاه انجام دهید و برنامه را با اینترنت قطع دوباره باز کنید. در صورت توقف، نام مرحله و فایل نمایش‌داده‌شده را ثبت کنید.
- حذف از ردیف ایستگاه برای اداری در دسترس است. روی مرورگر متصل، ابتدا صف تردد باید ارسال شود. اگر حذف از سیستم دیگری انجام شده، در مرورگر قبلی «تکمیل حذف از این مرورگر» داده‌های محلی آن را پاک می‌کند. سوابق تردد شرکت باقی می‌مانند. حذف میان‌بر نصب‌شده از منوی مدیریت برنامه‌های مرورگر انجام می‌شود.

## 2026-12-01 — نسخهٔ ۱۲۳، نصب برنامهٔ ایستگاه

- آزمون مرورگر، برگشت خطای ۴۰۴ برای فایل اصلی و فایل گفتار، تلاش دوباره بدون صدور اتصال تازه، راهنمای نصب هنگام نبود پنجرهٔ مرورگر و بازکردن آفلاین را پوشش می‌دهد.
- خروجی `npm run build` از نظر وجود و اندازهٔ فایل‌های اصلی، مدل چهره و مدل گفتار بررسی می‌شود. برای نصب روی سرور شرکت کل پوشهٔ `dist/client` را همراه نسخهٔ سرور منتقل کنید.
- برای آزمون سرور شرکت، فایل‌های `/attendance-station/sw.js` و `/attendance-station/manifest.webmanifest` و فایل‌های مدل را با پاسخ مستقیم HTTPS بررسی کنید. درخواست آزمایشی از محیط توسعه پاسخ ۳۰۷ به همان نشانی گرفت و دریافت مستقیم از سرور شرکت هنوز تأیید نشده است.

## 2026-12-01 — نسخهٔ ۱۲۲، اتصال ایستگاه تردد

- آزمون پایگاه داده، ادامهٔ نصب منقضی، تعویض اعتبار همان ایستگاه، محدودیت اداری، استفادهٔ یک‌باره از مجوز نصب و حفظ تاریخ اولیه را پوشش می‌دهد.
- آزمون مرورگر، تلاش مجدد پس از خطای نصب، ادامهٔ نصب از ردیف موجود، باز کردن ایستگاه همین مرورگر و جلوگیری از تعویض در حضور تردد ارسال‌نشده را پوشش می‌دهد. مجوز نصب فقط از مسیر تنظیم روی مرورگر صادر می‌شود و در فهرست و ابزار دستیار نمایش داده نمی‌شود.
- نصب سرور شرکت و آزمون روی سیستم اداری شرکت در انتظار تأیید هستند.

## 2026-12-01 — نسخهٔ ۱۲۱، خانهٔ مدیر فروش و QR کارت

- دامنهٔ بررسی شامل نشست واقعی حساب عادی، نقش ثبت‌شده از «افراد و نقش‌ها»، مجوزهای قبلی کاربران، کارتابل و دسترسی فروش است.
- پیش‌نمایش کارت در زمان انتظار و خطای فایل تماس، خواندن QR، مجوز چاپ، اندازه‌های چاپ و مرورگر موبایل در آزمون رگرسیون پوشش داده شدند.
- نصب سرور شرکت و آزمون با حساب کارمند روی آن سرور در انتظار تأیید هستند.

## 2026-12-01 — نسخهٔ ۱۲۰، مشاهدهٔ کاتالوگ در پروندهٔ رویداد

- «کاتالوگ‌های عمومی» در پروندهٔ رویداد مستقیماً نمایش PDF را باز می‌کند. ویرایش فایل و اطلاعات تماس دکمهٔ جداگانه دارد. پیش‌نمایش کنار هر فایل انتخابی هم پیش از ذخیرهٔ فرم در دسترس است.
- آزمون مرورگر، ورق زدن و ذخیرهٔ فایل انتخابی و فایل ذخیره‌شده را پوشش داد. مشاهدهٔ مدیر فروش با QR عمومی غیرفعال هم از مسیر داخلی مجاز است.

## 2026-12-01 — QR پیش‌نمایش کارت رویداد

- فرم ذخیره‌نشده، QR نمونهٔ وب‌سایت نفس‌یار طب را با برچسب نمونه نشان می‌دهد. چاپ کارت پس از ذخیره و فعال‌کردن صفحهٔ بازدیدکننده در دسترس است. QR رویداد با اطلاعات تماس و بدون فایل PDF هم به صفحهٔ عمومی رویداد می‌رسد.
- آزمون، خواندن مقصد هر دو QR در مرورگر، دو اندازهٔ چاپ، و پاسخ فایل اطلاعات تماس عمومی برای رویداد بدون کاتالوگ را پوشش داد.

## 2026-12-01 — شمارش ثبت‌های موفق در گزارش کارکرد

- شمارش بازدید نمایشگاه، پروندهٔ خریدار و گزارش سرویس و تعمیر، ثبت‌های موفق همان روز تهران را از سوابق عملیات با دادهٔ زمان‌سنج ادغام می‌کند. ثبت تکراری در همان روز به همان حساب و فرم تعلق دارد. ثبت بدون اندازه‌گیری به تعداد اضافه می‌شود و میانگین زمان فقط از نمونه‌های ثبت‌شده محاسبه می‌شود.
- ثبت و ویرایش موفق بازدید همراه وضعیت پیش‌نویس یا نهایی در همان تراکنش ثبت می‌شود. برای سوابق قبلی بازدید، فقط وضعیتی که از ثبت اولیه یا زمان‌سنج قابل اثبات است گزارش می‌شود. مهاجرت `0033_daily_work_audit_index` جست‌وجوی سوابق عملیات را روی نوع و زمان محدود می‌کند.

## 2026-12-01 — نسخهٔ ۱۱۹، خانهٔ مدیر فروش

- خانهٔ مدیر فروش برای حساب دارای نقش و نمای بررسی مدیر سامانه، ۲۹ ابزار را مستقیم نشان می‌دهد. جست‌وجوی نام و توضیح ابزار بدون درخواست سرور انجام می‌شود و با برگشت، عبارت جست‌وجوی همان حساب و نما بازیابی می‌شود. کارتابل و کارهای فرایندی باز زیر ابزارها هستند.
- فهرست رویداد، بازدیدها و کاتالوگ و چاپ، هرکدام از ابزار خود در پوستهٔ هم‌نفس باز می‌شوند. فرم‌ها، مجوزها و داده‌های رویداد از مسیر پیشین استفاده می‌کنند. آزمون مرورگر مسیر مستقیم ابزارها، بازگشت از کاتالوگ به فهرست و خانه، فیلتر فارسی و چیدمان موبایل را بررسی می‌کند.
- اصلاح پاک‌سازی سفارش آزمایشی و گزارش تعداد و زمان ثبت فرم همراه همین نسخه است. برای این بسته مهاجرت پایگاه داده لازم نیست.

## 2026-12-01 — پاک‌سازی سفارش آزمایشی و گزارش ثبت فرم

- ارجاع ردیف سفارش در گزارش فروش از وابستگی عملیاتی جدا شد. پاک‌سازی انتخاب مدیر، ردیف سفارش، آمار مربوط، رزرو، کار و اعلان همان سفارش را در یک تراکنش اصلاح می‌کند. مسیر فاکتور، پرداخت و پرونده‌های وابسته همچنان مانع حذف است و صفحه شناسهٔ مانع را نشان می‌دهد. دکمهٔ حذف پس از پیش‌نمایش موفق در پنجرهٔ تأیید دیده می‌شود. آزمون ساختگی شامل دو سفارش در گزارش، مانع پرداخت و ایجاد وابستگی هم‌زمان بود. هر دو سفارش واقعی باران سلامت برای بررسی پس از استقرار باقی‌اند.
- تعداد فرم‌های ثبت نهایی و میانگین روی ردیف همکار دیده می‌شود. جزئیات بازدید نمایشگاه، پروندهٔ خریدار و گزارش سرویس و تعمیر جداست. حفظ دادهٔ قبلیِ نمایشگاه، شمارش یکتای فرم در روز تهران، حذف اثر ارسال تکراری و باقی ماندن میانگین بدون مقدار در غیاب نمونهٔ زمانی بررسی شد. مهاجرت پایگاه داده لازم نیست.

## 2026-12-01 — چاپ رویداد و جمع هفتگی برنامهٔ کاری

- مدیر فروش از صفحهٔ رویداد کارت کاتالوگ و تماس را برای روی محصول (۷ × ۱۰ سانتی‌متر، چهار کارت در A4) و روی میز (۱۰ × ۱۵ سانتی‌متر، دو کارت در A4) چاپ می‌کند. آزمون مرورگر مقصد QR مشترک، شماره‌های کارت و ابعاد و تعداد نسخه‌ها را پوشش داد. چاپ روی چاپگر و ذخیرهٔ مخاطب روی گوشی‌های شرکت برای بررسی حضوری باقی ماند.
- مدیر فروش در فرم و پروندهٔ رویداد پیش‌نمایش کارت و نمایش ورق‌زدنی PDF دارد. فایل انتخاب‌شده از دستگاه و فایل ذخیره‌شده از مسیر داخلی باز می‌شود. آزمون مرورگر هر دو منبع و آزمون دسترسی، فایل رویداد دیگر، نقش غرفه‌دار و رویداد با صفحهٔ عمومی غیرفعال را بررسی کردند. وب‌سایت شرکت در صفحهٔ بازدیدکننده و فایل مخاطب می‌آید.
- آیکون رویداد در خانهٔ نقش مدیر فروش به همان صفحهٔ مدیریت باز می‌شود. آزمون نمای نقش مدیر سامانه و حساب دارای نقش، مسیر مستقیم و محدودیت نقش‌های دیگر را پوشش داد.
- پاک‌سازی سفارش آزمایشی در خانهٔ مدیر با انتخاب سفارش و پیش‌نمایش اثر اجرا می‌شود. آزمون با دو سفارش ساختگی، حذف کارها و اعلان‌ها، آزادسازی اعتبار و رزرو سریال، باقی ماندن سفارش دیگر، توقف در صورت سند مالی و برگشت کامل تراکنش در صورت وابستگی هم‌زمان را بررسی کرد. بررسی دو سفارش واقعی باران سلامت روی دادهٔ شرکت باقی مانده است.
- فرم و فهرست برنامهٔ کاری، جمع هفتگی را با احتساب استراحت با حقوق نشان می‌دهند. آزمون رابط، استراحت با حقوق، استراحت بدون حقوق و عبور شیفت از نیمه‌شب را پوشش داد. محاسبهٔ حقوق و ساختار داده بدون تغییر است.

## 2026-11-30 — کارکرد روزانه در هم‌نفس

- مدیر سامانه از خانهٔ مدیر روز شمسی و همکار را انتخاب می‌کند. صفحهٔ امروز هر دقیقه تازه می‌شود. آمار زمان به حساب واقعی و روز تهران تعلق دارد و هر بازهٔ ۳۰ ثانیه‌ای میان تب‌ها تنها یک بار منظور می‌شود. فرم‌های نمایشگاه از ذخیرهٔ واقعی شمارش می‌شوند. در میانگین، فرم‌هایی وارد می‌شوند که زمان ثبت‌شده و تکمیل همان روز دارند.
- آزمون‌های `daily-work.cjs` و `exhibition-visits.cjs` مرز روز تهران، بازنویسی و تکرار سیگنال، تکمیل پیش‌نویس و دسترسی مدیر را با دادهٔ ساختگی پوشش می‌دهند. پیمایش با حساب‌های شرکت برای پس از نصب باقی می‌ماند.
- خلاصه‌ها در `flow_entities` هستند و قفل نگهداری و پشتیبان‌گیری فعلی روی آن‌ها اعمال می‌شود. مهاجرت جداگانه لازم نیست.

## 2026-11-29 — Central warehouse receiving and outbound checks

- Reproduced a lost receive response on release 91. Replaying the same operation acknowledged the write but omitted the receipt, leaving the warehouse user without the just-created label. The existing receipt report now resolves the original receipt on an exact same-account retry within its warehouse scope. Receipt, stock and QC writes remain once-only. HTTP and MCP use the same handler. No new migration.
- Verified synthetic receipt replay in API and form, partial QC and shelving, opening counts and concurrent rollback, purchase returns, stock and inter-warehouse transfers, line custody, finished-goods receipt, dispatch and package receipts. The legacy `production` test still stops at its old product-activation fixture. Company warehouse assignments, actual quantities and first real transactions remain for on-site confirmation.

## 2026-11-24 — Single account control in the top bar

The account profile and development-request controls have distinct React keys scoped to the same account. The regression check counts visible controls after loading the profile photo and switching between the administrator home and role previews.

## 2026-11-24 — Real direct contacts in internal role previews

The direct channel reuses the verified signed-in administrator account during internal role preview. Workflow preview and external representative preview remain scoped. Contact cards keep the same member ID, assigned role subtitles and account avatar.

## 2026-11-24 — Legacy activation history import

Preview and import use the same normalized activation identity. New histories and approved agency links use flow_entities, covered by the existing maintenance freeze and backups. Raw workbook/profile columns do not enter the server. Warranty and account creation remain outside the import.

## 2026-11-24 — Customer support workspace

The office scan checks assigned position, domain, receipt stage and current office case. Receiving keeps its existing confirmation and case creation transaction. Existing cases open their current allowed form or the case history as applicable.

## 2026-11-24 — Home service agency workspace

The shared scanner checks current agency-role assignment and service grants. Carton lookup delegates to custody/review, and a device serial resolves to the current agency case and available forms. Opening a form refreshes the record and the owning service API still validates every write.

## 2026-11-24 — Direct-message reply excerpts

Reply excerpts are derived from the original message on the server and only shared within the same authorized pair. Existing inbox message JSON stores the excerpt and identifier, and the current inbox reset and maintenance safeguards continue to apply.

## 2026-11-24 — Product code allocation and accounting export

The sequence and draft record are written in one transaction together with the idempotency audit. The existing reset freeze covers both tables, and both reset scopes preserve the sequence. The scoped accounting preview and Excel export keep source values as text. Existing product codes and serial prefixes are retained.

## 2026-11-24 — Product draft setup

Draft creation, activation, optional family, and serial readiness are covered at the HTTP boundary. Existing products and warranty snapshots retain their original workflow. Manufacturing checks use the selected product and guard the product snapshot at write time.

## 2026-11-23 — Profile photo and personnel document feedback

Isolated checks cover the legacy photo flow, account isolation of original files, saved crop and source retention, confirmed removal, direct-message photo compatibility, and the employee's upload and review feedback. The personnel document approval process and permissions are unchanged.

## 2026-11-22 · Single-column GoDEX label printing

The owner approved the physical 45×30 mm sample on G500. The integrated data-driven rendering passed the direct-label browser test with a decoded asset QR. Company deployment is pending.

Windows installer 1.0.0 built. Bridge tested directly on owner workstation; interactive install and later logon still require an operator check. Real Windows queue discovered on USB001; untrusted web origin rejected. Browser fixture captured actual 45×30 mm batch job, decoded QR and Code 128, plus generic 60×40 mm QR. Physical single-row alignment, feed drift over successive labels and on-paper scanning await owner at office. No physical job sent. Source publication is separate from company-site deployment.

## 2026-11-21 — Personal asset category choices


Personal declarations and direct registration reuse the same visual category component/catalog. Independent per-row selection, explicit empty default, existing category text preserved, disabled while busy. Current-checkout browser test replaces stale hard-coded source import and verifies desktop/mobile categories, payloads, numbered photos and review. SQLite HTTP/MCP and registration UI regressions passed. See quality-reviews/2026-11-21-personal-asset-categories.md. No domain grants, stored schema or approval rules changed; no live records created.

## 2026-11-21 — Personnel work entry after role assignment

The employee home no longer hides all personnel work behind personal services. HR opens the existing administration panel; other existing personnel roles open management with unchanged API controls. No grants come from display metadata. SQLite existing-session grant/revoke and real authorized create/forbidden stale create passed; internal operational profile linked-section access audit and real desktop/mobile component navigation passed. See quality-reviews/2026-11-21-personnel-role-home.md. This is not a full end-to-end audit of every profile workflow or verification of the company domain.

## 2026-11-21 — Visible role-assignment review

Preview now opens in the shared scoped dialog; persistent footer, local pending/error/success feedback, timeout and malformed-response recovery. Existing grants, reviewed removal, open-work guards, idempotent save and audit are unchanged. Browser fixture no longer scrolls the result into view; tests actual LayoutAccountProvider, sticky header, desktop/mobile, retry/cancel/save/conflict and HR-only summary. Details: quality-reviews/2026-11-21-role-preview-feedback.md. Company-domain runtime and release remain separately unverified; no real assignments changed.

## 2026-11-21 — Short personnel numbers

Owner-approved numbering from 1001 with immutable registry/claims/high-water mark, preserved short codes/legacy aliases and atomic new HR allocation. Old HR revisions, IDs, payroll source validity and historical records stay unchanged by the identity backfill. Bounded restartable backfill (100 existing dossiers per read) continues on subsequent HR/admin catalog reads; never silently assign a duplicate old short code to either person. Existing business resets preserve registry identity and freeze applies. Tests: real SQLite concurrency/retry/rollback/old code formats/links/payroll/reset and HTTP/MCP/search; actual role form on desktop/mobile. See quality-reviews/2026-11-21-personnel-codes.md and external report. Company-domain release remains separately verified. Pre-existing role-profile metadata still needs its own mapping into personnel unit/title and responsibility projection; legacy explicit job-role projection remains covered, and no role-grant bypass was reopened to run those tests.

## 2026-11-21 — Administrator profile assignment

Implemented owner-approved one/multiple profile allocation/removal with explicit current scopes, legacy preservation/removal review, exact actor/account/dependency CAS, atomic audit and idempotency. Login editing is separate; all permission changes use the reviewed handler. Own-session role metadata is display-only. No new parallel authorization engine, fake account, organization, mission or production eligibility. Focused SQLite/API/MCP regressions and actual React desktop/mobile fixture; details in quality-reviews/2026-11-21-role-assignment.md. Remaining: physical company-domain version and real rollout verification, separate position/duty-roster maintenance, catalog policy changes require explicit re-review; bounded catalog cap 2,000 and open-task cap 200 fail closed. No production records were assigned or removed during QA.

## 2026-11-21 — Employee home and four-group self-service

Owner-approved presentation implemented with personal ruling UI excluded. Existing personnel forms, workflow handlers, HTTP/MCP, published pay records, role authorization and administrator/external role dashboards remain intact. Home summary/tracking are authenticated GET-only, account-bound and explicitly own-only where personnel responses contain broader authorized data. Focused old form/role/cartable/message-back tests and live-component desktop/mobile fixtures passed. See quality-reviews/2026-11-21-employee-self-service.md; source versus company-server publication is recorded externally. The later owner approval is implemented in the separate role-assignment entry below.

## 2026-11-21 — Personnel form feedback and amount readability

Local confirmation feedback distinguishes pending, committed, rejected and refresh-failed outcomes. Server account states remain authoritative; unresolved account linking/restoration is never called account creation, and document completion is separate. Shared exact money input and adjacent RTL checkboxes; active contract editing through the same HR-authorized confirmed/idempotent HTTP/MCP handler, required reason and before/after history. Locked work, calculated payroll and salary amendments block direct overwrites; payroll rules remain unchanged. Focused UI/domain checks and real-component browser fixture at 1280/430/320px; see quality-reviews/2026-11-21-personnel-form-feedback.md. Company-domain deployment is tracked separately from GitHub and Sites publication.

## 2026-11-21 — Warehouse compact presentation pilot

Scoped warehouse appearance only. Existing receipt, movement, QC/placement, stock grouping and permission tests passed. No domain/API/MCP or persistence changes. Desktop/mobile fixture rendering and source parity recorded externally. Pre-existing warehouse-profile-roles test needs its fixture updated for the approved HR dossier requirement; same failure reproduced on the unchanged baseline. See quality-reviews/2026-11-21-warehouse-compact-pilot.md. Owner acceptance of this warehouse-only pilot precedes any rollout to other roles.

## 2026-11-21 — استقرار اداری و اعلام اموال

مسیرهای مصوب در docs/process-design/ONBOARDING-ASSETS.fa.md و شواهد آزمون در docs/quality-reviews/2026-11-21-onboarding-assets.md ثبت شد. آزمون‌های مستقل نقش، تراکنش، پرونده/حساب، اموال و دوربین/فرم اجرا می‌شوند؛ نتیجه نهایی و شناسه‌های دقیق انتشار در گزارش خارجی. تست فیزیکی دوربین/چاپگر و پذیرش کاربران دفتر با مالک باقی است؛ داده واقعی ایجاد/ریست نشده و قاعده جدیدی برای دسترسی شغلی یا حقوق اعمال نشده است.
## Bale onboarding correction — 2026-11-21

- Changed scope: separate Bale icon from Cursor; one-input initial connection; dependent actions after setup; safe missing-schema readiness and additive authenticated setup using the same idempotent 0029 DDL. Shared domain handler remains authoritative for HTTP/MCP; no caller-provided DDL or secret in responses.
- Completed: bale-ui, bale-integration (real SQLite migration/bootstrap parity, missing/partial schema, admin/role/training/maintenance guards, preserving ciphertext/recipients, repeated deployment, existing pairing/send/replay/FK/reset checks), system-reset and TypeScript. Actual LlmSettings/ProgramWorkspace was walked in a local browser with a synthetic HTTP fixture; no company token, company database, message delivery or server migration was used for that test.
- Screenshot evidence shows the generic read error and hidden token form; the live SQL cause was not inspected. Source/push evidence is separate from company-server deployment. After deployment, verify the owner can enter their token in the secure form and the actual provider can be reached; do not claim live connection from the fixture.
- Future feature scope unchanged: receipt sending and workflow notifications still need their owning domain authorization; do not introduce unrestricted chat/file sends or automatic financial confirmations.

## 2026-11-19 — تکمیل مصوبه‌های پرونده، حقوق و فهرست خزانه

اطلاعات مؤثر بر حقوق در همان پرونده، فرزندان/گواهی شش‌ماهه، سابقه بیمه با مدرک و تأیید، قرارداد و اصلاح مزد تاریخ‌دار، کارکرد و محاسبه قراردادمحور با قواعد نسخه‌دار و مرجع اضافه شد. مأموریت دارای تأیید مدیر از همان داده مشترک در فیش ماهانه دیده می‌شود؛ مبلغ نامعلوم صفر نیست. بررسی فیش یکپارچه، اصلاح کامل با دلیل/قبل‌وبعد/پیوست و بازمحاسبه همان فرد، همراه با تأیید مستقل دوباره و قفل قطعیت مالی است. خزانه فهرست سه‌ستونه با جمع، چاپ و اکسل عمومی دارد؛ پارسر بانک و فرمول مأموریت منتظر تصمیم مالک‌اند. جزئیات و حدود: quality-reviews/2026-11-19-approved-payroll.md و process-design/PAYROLL-APPROVED-IMPLEMENTATION.fa.md.

## 2026-11-18 — بررسی مدیر و تأیید پایان سفر

فرم تصویری مصوب مدیر با مقایسه برنامه/واقعیت، آخرین نتیجه مستقل از صفحه تاریخچه، شرط توضیح برای درخواست تکمیل، زمان و هویت خودکار و تاریخچه تصمیم اضافه شد. پاسخ کارمند با مدرک اختیاری به همان بررسی برمی‌گردد؛ ثبت هم‌زمان/تکراری، نقش و حوزه، تأیید خود فرد، پیوست خصوصی و قفل نگهداری کنترل می‌شوند. تأیید، پرونده مبدأ یا کار ناتمام را نمی‌بندد و اثر مالی ندارد. شواهد و حدود انتشار: quality-reviews/2026-11-18-mission-manager-review.md.

## 2026-11-18 — پایان سفر و بازگشت

دامنه: فرم واکنش‌گرا، handler مشترک HTTP/MCP، پیوست خصوصی نوع finish و صف بررسی مدیر. آزمون نقش/دامنه، شروط فرم، نبود GPS، زمان سرور، تکرار/هم‌زمانی، rollback، قفل نگهداری، پشتیبان و حفظ ویرایش انجام می‌شود. شواهد نهایی در quality-reviews/2026-11-18-mission-return.md است. تصمیم نهایی مدیر و مدل مالی در انتظار بررسی مالک؛ تست فیزیکی GPS/مرورگر و ظرفیت واقعی ادعا نشده است.

## 2026-11-18 — نتیجه بازبینی پایان کار

با دستور مستقیم بعدی مالک، بازبینی منتظر انتشار نماند و انجام شد. اشکال‌های تعمیر کارتابل/رقابت مسئول مبدأ، تقدم فیلتر صف بر صفحه‌بندی، روز تهران، GPS پس از ثبت، تطبیق پاسخ گم‌شده، حفظ ویرایش و تغییر هدف اداری اصلاح و آزموده شدند. برچسب‌های فرم دستیار و کنترل‌های بدون نام تکمیل شدند. ۴۶ مجموعه انتخاب‌شده، typecheck، ۳۶۰ کنترل مأموریت و بازیابی برابر ۱۰۱ جدول ساختگی گذشتند. گزارش کامل و شواهد: quality-reviews/2026-11-18-end-of-day.md و فایل evidence مجاور. انتشار جدا از پایان بازبینی است؛ قطع ارتباط منبع Sites تا موفقیت واقعی، مانع تأیید آنلاین باقی می‌ماند. بار هدف/آزمون طولانی/بازیابی D1/R2 واقعی، تست فیزیکی و بدهی واکشی‌های گسترده همچنان بازند.

## 2026-11-18 — مأموریت تا گزارش بازدید

مبدأ مشترک فروش، خدمات و hospital_job، برنامه با هدف/کار مشخص، تأیید مدیر، شروع مستقل از GPS، گزارش تغییرناپذیر، پیوست خصوصی، صفحه‌بندی گزارش‌ها و کارتابل/MCP اجرا شدند. آزمون‌های مستقل HTTP/SQLite و React، نقش واقعی، تغییر دسترسی، تکرار و هم‌زمانی، بازگشت مغایرت، تأخیر موقعیت و بازیابی شواهد را پوشش دادند. میان‌بر ثبت عمومی وظیفه بسته شد. fixture دو آزمون قدیمی با وابستگی فرم جدید و الزام پرونده پیش از حساب هماهنگ شد.

آزمون قدیمی hospital.cjs در آماده‌سازی training-exercises به علت مجوز مدل نماینده شکست می‌خورد؛ روی منبع مبنای ۳۱۲ نیز همین خطا بازتولید شد. آزمون مستقل جدید hospital_job از رکورد واقعی همان ماژول تا گزارش گذشت؛ این به معنی رفع بدهی fixture آموزشی یا قبولی همه آزمون‌های ERP نیست. تست فیزیکی GPS/چاپگر، بار کاربران واقعی و بازیابی D1/R2 میزبان ادعا نمی‌شود. پایان سفر/بررسی نهایی و فرمول مالی مأموریت منتظر ادامه بررسی مالک‌اند. تغییرات قبلی موتور حقوق در checkout مجزای ناتمام نگهداری شده و وارد این انتشار نمی‌شوند. بازبینی پایان کار پس از تأیید نسخه آنلاین این بسته اجرا و گزارش جدا ثبت می‌شود.

## 2026-11-17 — قرارداد مستقیم اداری

فرم موجود و handler مشترک قرارداد به ثبت مستقیم نسخه فیزیکی امضاشده و نهایی‌سازی پیش‌نویس‌های قدیمی با حقوق پایه اجباری تغییر کرد. شواهد و دامنه آزمون‌ها در quality-reviews/2026-11-17-personnel-contract-direct.md است. واقعیت حقوق پایه/مبنای قراردادی ذخیره می‌شود؛ اتصال به موتور حکم و فیش با تعیین قواعد تبدیل مبنای روزانه/ساعتی و دوره‌های کوتاه باید جدا ادامه یابد؛ این بسته قواعد مالی جدید حدس نمی‌زند و فیش‌های قبلی را تغییر نمی‌دهد. بدهی قبلی فهرست HR با واکشی تاریخچه کامل در این تغییر گسترده‌تر نشده است.

## 2026-11-17 — Passkey و نصب سرور شخصی

شکست آماده‌سازی پیش از فراخوانی دستگاه در newcrm بازتولید شد؛ جدول‌های غایب در بسته مبنا همان شکست را بازتولید کردند. بررسی/تکمیل محدود طرح 0024 و خطای قابل پیگیری تست شد؛ گزارش quality-reviews/2026-11-17-passkey-storage.md. اصلاح startup عمومیِ مهاجرت‌های نصب‌های شخصی مستقل است؛ این تغییر فقط دو جدول Passkey را پوشش می‌دهد. ثبت واقعی با حسگر کاربر و تطبیق منبع کامل سرور شخصی در تست خودکار ادعا نمی‌شوند.

## 2026-11-17 — کنترل محلی شبا

پیشوند ثابت و اعتبارسنجی مشترک UI/سرور در quality-reviews/2026-11-17-local-sheba.md ثبت شد؛ مالکیت و فعال‌بودن حساب همچنان استعلام نشده است. بدهی قبلی production-people: انتظار عنوان دستی Engineer در خط ۳۶، با منبع مبنای ۳۰۹ هم شکست می‌خورد؛ با نمایش مشتق از نقش باید جداگانه هماهنگ شود. اتصال سرویس بانکی خارج دامنه مصوبه فعلی است.

## 2026-11-17 — دستیار و پرونده پرسنلی

کنترل‌های هدفمند چیدمان واقعی، حفظ فرم و میکروفن، پرونده قبل حساب، مدارک خصوصی در انتظار تأیید، گردش کارتابل اداری و تاریخ اثر خانوادگی در quality-reviews/2026-11-17-assistant-personnel.md ثبت شد. بدهی آزمون assistant-assignment-help-ui: ماک قدیمی retainAssistantWorkspace به رشته تبدیل می‌شود؛ شکست با دستیار مبنای ۳۰۸ هم بازتولید شد. بررسی کامل آزمون‌های قبلی یا تغییر منطق پاسخ‌گویی مدل در این بسته ادعا نشده است. آموزش نقش‌ها طبق ROLE-TRAINING-PLAN.md مرحله مستقلی است.

## 2026-11-17 — دسترسی یادآورها و خطای پس‌زمینه

شکست واقعی ۴۰۳ در پروفایل مدیر با آزمون HTTP بازتولید و با حفظ مجوز نقش رفع شد؛ دریافت دوباره مجوز کامل حساب در این مسیر حذف شد. اعلان فنی پس‌زمینه از شمارنده واقعی جدا و مهار تلاش تکراری/تعویض حساب آزموده شد. چهار مجموعه بررسی مرتبط و TypeScript/ساخت، دامنه این انتشارند؛ جزئیات در 2026-11-17-reminder-access.md. بدهی قدیمی مستقل: form-presentation-ui، ورودی جست‌وجوی نام/کد در employee-purchases-panel.tsx فاقد برچسب دسترس‌پذیر؛ هر دو فایل با مبنای ۳۰۷ یکسان‌اند و در این اصلاح تغییر نکرده‌اند.

## 2026-11-17 — قالب مشترک و بررسی پایان روز

دامنه: پوسته مشترک همه نقش‌ها، فهرست اقدام و تاریخچه، ابزارهای موجود در پروفایل، حفظ پیام مرتبط و مجوزهای موجود. آزمون واقعی React در سه عرض و شش نقش، ناوبری دقیق، جست‌وجوی کد فارسی، تاریخچه بدون تأخیر کاذب، پیام‌ها، جزئیات وظیفه، دریافت تنبل ابزارها و منع پاسخ نقش قبلی را بررسی می‌کند. آزمون دستی مجوزها با پرونده اداری تکمیل‌شده ساختگی هماهنگ شد؛ قاعده الزامی ساخت پرونده در کد محصول تضعیف نشد. گزارش مکتوب و شواهد در quality-reviews/2026-11-17-end-of-day.* قرار می‌گیرد. بدهی قبلی فهرست تاریخی نامحدود API و نبود معیار بار کاربران/D1/R2 واقعی همچنان باز است؛ این انتشار مهاجرت یا بازنویسی گسترده ندارد.

## 2026-11-17 — ورودی کارتابل در هوم مسئول اداری

دامنه: اتصال پنل اختصاصی اداری به مسیر tasks موجود، از پروفایل نقش و بخش پرسنل. بررسی‌های هدفمند personnel-admin-ui، role-cartable-ui و personnel-admin-profile: کلیک دکمه، عبور ناوبری واقعی، نبود ثبت ناخواسته، حفظ هویت واقعی و منع دسترسی بدون نقش. هیچ API، داده یا مجوزی اضافه نشده است؛ همتایی MCP تغییری ندارد. طرح تصویری ساده‌سازی همه کارتابل‌ها خارج از این انتشار و منتظر بازبینی مالک است. آزمون زنده با پرونده واقعی انجام نشده است.

## 2026-11-16 — چت خصوصی با نمای تازه و پیام صوتی

همان گفت‌وگوی مستقیم با فهرست همکاران در چپ و مکالمه در راست، نشان نفس‌یار روی ارسالِ سمت راست، پس‌زمینه ملایم و حباب‌های پیام بازطراحی شد. در موبایل انتخاب شخص، مکالمه تمام‌صفحه و کلید برگشت را باز می‌کند. جست‌وجوی نام/سمت و جست‌وجوی پیام‌های بارگذاری‌شده، پیوست و وضعیت خوانده‌شدن حفظ/تکمیل شدند. ضبط صوت فقط با کلیک و اجازه میکروفون، تا پنج دقیقه و ۲۰ مگابایت است؛ توقف، پیش‌شنوی محلی، ارسال صریح، لغو و تلاش دوباره دارد. تغییر مخاطب/بستن صفحه، میکروفون را آزاد می‌کند. فایل صوتی از مسیر خصوصی موجود می‌رود؛ ارسال نخستین پیوست به شخص در یک تراکنش و بدون پیام متنی ساختگی انجام می‌شود. فایل/پیام/صندوق همان انواع موجود و مشمول پشتیبان/بازنشانی/توقف‌اند. هویت واقعی، صندوق پروفایل، نقش‌های محدود و عدم دسترسی مدیرِ غیرطرف حفظ می‌شوند. آزمون‌های دسترسی/تکرار/توقف و چرخه میکروفون و مرورگر واقعی React/MediaRecorder با صدای مصنوعی اجرا می‌شوند؛ میکروفون فیزیکی کاربر یا مرورگر Safari آزمایش نشده است.

## 2026-11-16 — اصلاح دوربین و تأیید عکس در کارت مال دوم

دوربین و ویرایش کادر عکس از چیدمان افقی notice عمومی جدا و عمودی شدند. تصویر به عرض کارت محدود است؛ کادر دارای پیمایش داخلی با ارتفاع متناسب با صفحه و نوار ثابتِ گرفتن/تأیید/انصراف است. شبکه ثبت چند مال نیز در عرض کم سرریز نمی‌کند. آزمون مرورگر با مؤلفه واقعی برای مال دوم در سه اندازه صفحه، دیده‌شدن کنترل‌ها و نبود سرریز را می‌سنجد؛ تست دوربین، برش/چرخش/تأیید و لغو و ثبت چند مال نیز اجرا شدند. هیچ منطق ثبت، فایل اجباری یا مجوزی تغییر نکرده است.

## 2026-11-16 — حفظ اندازه طبیعی صفحه رول در چاپ اموال

پس از گزارش چرخش ۹۰ درجه چاپ واقعی با پیش‌نمایش افقی، تغییر ناخواسته اندازه پیش‌فرض صفحه بررسی شد: نسخه ۳۰۲ برای رول دستی، ارتفاع صفحه را برابر عرض رول می‌گذاشت؛ این حدس حذف شد. پیش‌فرض دوباره ارتفاع طبیعی یک ردیف (ارتفاع لیبل و فاصله ردیف) است. پایین‌چینی و اندازه/جابه‌جایی صریح یا ذخیره‌شده کاربر حفظ می‌شود. خروجی PDF واقعی با اندازه غیرمربع و QR مستقل بررسی می‌شود؛ رفتار درایور و رفع قطعی چاپ فیزیکی از این آزمون نتیجه‌گیری نمی‌شود. کلید «بازگشت به اندازه طبیعی ردیف» برای اصلاح تنظیم موجود بدون دست‌کاری مرورگر اضافه شد؛ فقط پیش‌نمایش را بازسازی می‌کند و چاپ نمی‌فرستد. تنظیمات ذخیره‌شده اشخاص خودکار تغییر نمی‌کنند.

## 2026-11-16 — عکس مستقل تحویل‌دهنده و گیرنده در انتقال اموال

در همان فرم تحویل و تأیید دریافت، عکس اختیاری با دوربین/انتخاب چند فایل (حداکثر پنج عکس تا ۱۰ مگابایت برای هر مرحله) اضافه شد. عکس به شناسه دقیق انتقال، مرحله، نسخه، ثبت‌کننده واقعی و زمان متصل می‌شود؛ گیرنده عکس فرستنده را مقایسه می‌کند و سابقه دارای پیش‌نمایش بزرگ است. عکس و پیوند رویداد در تراکنش تحویل قطعی می‌شوند؛ نه جای عکس شناسنامه می‌نشینند و نه رسید امضا محسوب می‌شوند. دسترسی، تکرار امن، مراحل اشتباه، نسخه کهنه، محدودیت تعداد، حفظ سابقه و بازگشت فایل در شکست/توقف سامانه تست شد. داده همچنان asset_file/asset_event و مشمول پشتیبان، بازنشانی و توقف موجود است.

## 2026-11-16 — تنظیم دستی محل چاپ و پایین‌چینی رول اموال

داخل فرم موجود چاپ: ارتفاع صفحه خروجی، شروع ردیف از بالا/وسط/پایین، جابه‌جایی افقی و عمودی با عدد و کلید ±۰٫۵ و پیش‌نمایش بدون چاپ. تنظیم‌ها در همان قالب نام‌دار چاپگر ذخیره و بازخوانی می‌شوند و از API/MCP و مدیریت قالب نیز در دسترس‌اند. برای تنظیم دستی جدید رول، پایین‌چین و ارتفاع اولیه برابر عرض رول یا حداقل ارتفاع ردیف است؛ برای رول ۱۰۰ فعلی، مقدار اولیه ۱۰۰ میلی‌متر است و ادعای خواندن تنظیم USER نیست. قالب‌های قبلی بدون تنظیم اضافی، جای قبلی خود را حفظ می‌کنند. اندازه خود لیبل و QR تغییر نمی‌کند؛ چاپگر فیزیکی هنوز نیاز به آزمون کاربر دارد.

## 2026-11-16 — واحد و سمت پرسنلی از نقش‌های جاری

واحد و سمت در ثبت اولیه خالی و غیرالزامی شدند؛ همان وضعیت در تکمیل پرونده، ساخت حساب و ابزارها رعایت می‌شود. نمایش فقط‌خواندنی با استفاده از فهرست نقش‌های موجود و رابطه حساب/شخص در زمان خواندن محاسبه می‌شود؛ همه نقش‌ها بدون انتخاب نقش اصلی و با واحدهای یکتا دیده می‌شوند. تغییر بعدی یا حذف نقش در خواندن بعدی منعکس می‌شود؛ کپی در پرونده، سازوکار همگام‌سازی و مجوز تازه ایجاد نشده. سوابق قبلی و مبانی قرارداد/حقوق حفظ‌اند. تست ثبت بدون این فیلدها، ایجاد حساب و تخصیص/تغییر/تعدد/حذف نقش از API موجود، عدم تغییر رکورد ذخیره‌شده و فرم فقط‌خواندنی بررسی شد.

## 2026-11-16 — چاپ PDF لیبل اموال بدون آدرس و تاریخ مرورگر

کلید چاپ لیبل و چاپ آزمایشی از محتوای مجاز همان صفحه، PDF با اندازه واقعی لیبل/رول/A4/A3 می‌سازند و باز می‌کنند؛ دریافت مستقل PDF نیز فراهم است. سربرگ، آدرس، تاریخ و شماره صفحه مرورگر وارد فایل نمی‌شوند. تولید محلی در مرورگر و بدون سرویس بیرونی یا وابستگی تازه است؛ متن فارسی و QR به صورت بدون اتلاف با حاشیه سفید حفظ می‌شوند. نسخه‌های هر مال، شماره تطبیق عکس، آخرین ردیف ناقص و QR مستقل باقی‌اند. اسناد تحویل همچنان مسیر موجود خود را دارند. پنج سناریوی PDF و ده خواندن مستقل QR از خروجی واقعی بررسی شدند؛ تنظیم فیزیکی چاپگر و تست چاپگر واقعی ادعا نشده است.

## 2026-11-16 — انتخاب نوع همکاری پرسنلی

فیلد اجباری نوع همکاری در فرم تشکیل/ویرایش پرونده و مسیر قدیمی به انتخاب تمام‌وقت، پاره‌وقت یا کارآموز تبدیل شد؛ انتخاب پیش‌فرض ندارد. ساعتی مبنای پرداخت است و از این فیلد حقوق محاسبه نمی‌شود. مقدار متنی قبلی بدون تبدیل یا حذف به صورت «ثبت قبلی» حفظ می‌شود. گزینه‌های مشترک از GET پرسنلی و MCP نیز قابل خواندن‌اند. چهار مجموعه آزمون انتخاب جدید، حفظ سابقه، عدم ثبت ضمنی/تغییر حقوق و دسترسی اداری پاس شدند. بنا به دستور جدید مالک، تحویل با تست و پوش پایان می‌یابد؛ منتظر تأیید میزبان نمی‌مانیم.

## 2026-11-16 — شناسنامه تصویری، ثبت گروهی مستقل و اصلاح جاگیری لیبل

گالری عکس مال، سه اقدام اصلی و سایر اقدامات متناسب؛ ثبت ۱ تا ۲۰ مال مشابه با عکس و وضعیت اجباری جدا، UUID/کد/شناسنامه مستقل و تعداد نسخه لیبل؛ ثبت اتمی، تکرار امن، راهنمای تطبیق عکس/شماره/لیبل و MCP همسان. عکس شناسنامه از فاکتور خرید جدا و با مجوز جاری مال دیده می‌شود. بیرون‌زدگی ۳۰×۱۵ با ناحیه‌بندی و برازش واقعی متن اصلاح شد؛ مانع خوانایی لیبل کوچک برنگشته است. کنترل‌های نقش، دریافت صریح، مدارک خصوصی و نسخه اداری پیشین حفظ شده‌اند. گزارش: docs/quality-reviews/2026-11-16-asset-gallery-registration.md.


## 2026-11-16 — مسئول اداری و پرونده پیش از حساب
پنل HR در همان پرتال؛ ثبت شخص بدون حساب، اطلاعات هویتی/تأهل/تولد و چهار مدرک اجباری، ساخت حساب مدیر فقط برای پرونده تکمیل‌شده بدون تکرار، قرارداد مدت‌دار با عنوان ثابت، نسخه تمدید و پیگیری ۳۰/۷ روز و انقضا، درخواست مستند خانوادگی با تصمیم مستقل اداری و مبنای تاریخ‌دار حقوق، فایل خصوصی و برابری HTTP/MCP. اختیار دسترسی به اداری اضافه نشده. محدودیت خوانایی چاپ لیبل کوچک حذف شده است. تغییر نرخ یا مبلغ مزایای خانوادگی و ثبت گروهی/گالری جدید اموال اجرا نشده؛ مرزها در HR-ADMINISTRATION.fa.md و ASSET-GALLERY-BULK-REVIEW.fa.md روشن‌اند. گزارش کنترل: docs/quality-reviews/2026-11-16-hr-administration.md.

## 2026-11-16 — Custodian person follow-up

11 related suites passed plus strengthened mobile receipt/history coverage; stale response and role revocation, pending-vs-received, duplicate/inactive names, bounded pages and day-only history checked. Local real-component render only. Historical data without evidence remains incomplete; no old receipt source is invented. Final native deployment and all-path Git comparison remain release gates.

## 2026-11-16 — Asset passport completion

14 relevant suites passed, including custodian/revocation, registration races/replay, evidence privacy/custody, upload retry, camera/editor and A3 layout. Synthetic records only. Physical printer/camera confirmation remains hardware-dependent; no such test or enterprise scale SLA claimed. Native publication/source equality is required before completion.

## 2026-11-16 — Scan entry simplification

Seven focused UI/domain suites passed: no global/role-shell duplicate, role-owned trigger still opens the shared read-only resolver, exact route/old-role response/driver/service/custodian/label controls preserved. No asset form runtime change or live records/SMS. Final typecheck/build and source/live parity are packaging gates.

## 2026-11-16 — Custodian profile connection

Owner authorized profile/catalog mapping, existing asset workspace and cartable, tests/push/publication. Tested admin without an employee, role switch isolation, real custodian revocation, exact receiver and audit identity, current/shared obligations, clearance routing, bounded queue, UI and MCP. 17 final related suites passed; one old warehouse UI harness failure reproduced on v294 and corrected without warehouse runtime changes. No migration/live writes/SMS/browser claim. Final source build and actual-deployment parity remain release gates.

## 2026-11-16 — Follow-up on the three open nightly checks

Owner explicitly authorized investigation, fixes, testing, push and publication. Exact baseline: Sites v293 f92d786c5c656bc1573b72eb7fa7b69a0e4d60e3 / GitHub fd9a7b27f9dfb43051b00e5b1d9ac8b118c1c746, tree 06905a56f019ff8ab3ac3c82e9e8f030361b82bb. Remove inferred domestic buyer access; keep explicit general/scoped grants and independent management authority. Restore incomplete-round financial rejection. Old tests now exercise the current supplier-selection/financial order and separately preserve legacy clarification controls. Final verification is in quality-reviews/2026-11-16-three-open.md; the prior 71/74 entry remains historical. Existing scale, hardware and remote-recovery limits remain separate from closing these tests.

## 2026-11-15 — Owner-triggered end-of-day review

Reviewed 28 commits/419 files from documented full-review baseline. Fixed operational IDs stripped by currency regex, Persian-code retry signature, active price/invoice gate with unconfigured legacy compatibility, other-work line stock/historical consumption/pending classification, cross-workflow SQL daily-time guard, scoped/paginated daily project queries and invalid FX preview status. Broad matrix 62/74 before, 71/74 after aligned fixtures; all initial failures also reproduced on v290, remaining three reproduced there with aligned test files. No assertion deleted to green role-policy or obsolete quote-workflow assumptions. 300k synthetic multi-year records, 101-table hash/reopen recovery, scoped project read measurement, TypeScript and official build completed. See quality-reviews/2026-11-15-end-of-day.md and evidence JSON. Three named test/policy migrations, broad legacy snapshots, real D1/R2 soak/recovery and hardware remain explicit; no all-green or production-capacity claim. Publication/source parity is recorded separately after native success.

## 2026-11-15 — Reviewed custom operations

Passed real-handler reviewed custom operations, reviewed React form structures, TypeScript, formal build, technical catalog access, material-quality fields, existing custom/base-special-to-bank-production, routine production/planning, project execution, accounting routine, system reset and MCP. Concurrent reports across projects and foreman revocation guarded; multi-slot batch reservations aggregated once and tested; canary monetary fields absent from factory project/batch output. No live synthetic records/SMS/reset. Browser/pixel verification not claimed. `tests/quality.cjs` has an existing incomplete mock loader (Missing import ./workflow-programs), stops before scenarios; retain as test-harness debt, not a passed check. Read-only availability conservatively excludes ambiguous other-order line stock and shows missing warehouse link rather than guessing. Full source parity and actual live deployment remain the release gate, recorded outside the source tree after native publication.

## 2026-11-15 — Routine/general Word extension

SQLite real-handler tests cover manager-only upload/template/sample, scoped staff preview/issue/history, dedicated and general fallback, multi-product values, required quote validity, stale revision, retries, immutable files after new template/order versions, customer privacy and blocked unreviewed/consignment/custom-bypass orders. Component interaction tests exercise actual generic/product upload parameters and publication feedback. Custom-production regression retained. Source/live parity remains a publication gate; browser walkthrough is not claimed (owner retains browser testing).

## 2026-11-15 — Custom production package

Twenty focused suites passed, including SQLite real-handler base/special through quote policies, customer acceptance, actual bank reconciliation, project/BOM/material needs; payment partial/pending/reversal, cumulative stages, CEO duration, decimal quantities, retries, cross-buyer privacy (including version history), private immutable DOCX and reset manifest. TypeScript and official Sites build verified separately. Legacy test fixtures were checked against unchanged baseline and corrected to include required package labels/photo; obsolete sales-bank roleTest expectations now verify shared buyer identity and current revision/account guards. Local homepage rendered HTTP 200; local role-form browser walkthrough was unavailable because local sign-in lacked authorized membership. No live test payment/order, SMS or reset. Remaining: production-sized load/recovery, Word layouts beyond browser renderer capabilities, and material-aware amendments after production begins (blocked safely now). All-file pre-push and actual-live source parity are release gates recorded outside the source commit.

## 2026-11-15 — Accounting core and purchase valuation review

Focused SQLite/real-handler tests cover source outbox, micro-rial conservation, receipt/invoice/advance/partial treasury, consumed-price changes, chained semi production, supplier custody/GRNI/VAT/direct and credit-new-invoice replacements, duplicate/race/revocation/typed-detail gates and reset rollback. Existing cost/production/receiving/QC/financial-control/MCP regressions checked. Local browser component fixture checked; no live multirole workflow claim. Full all-file Git/source and actual live-version parity must be verified in release evidence. Remaining roadmap: broader financial modules/statutory outputs, legacy broad workspace loader scalability, production-size concurrent load and recovery; unknown fact/tax/cost allocation cases stay explicit finance exceptions, never guessed postings.

## 2026-11-15 — Unified procurement and treasury

Automatic source-linked obligations, one treasury payment path for domestic/service/foreign purchasing, source revalidation, atomic partial payment and invoice allocation, deterministic purchase bank matching and agreement/advance delivery trigger. See PURCHASE-TREASURY.md. Focused treasury, procurement, service, settlement and TypeScript checks; browser walkthrough is not claimed. Legacy all-history treasury reads remain scalability debt; new order reconciliation uses bounded keyset batches. No live test payment or SMS sent.

## SMS ordinary sending 2026-11-13

Provider payload/failure tests and asset-link OTP regression passed. No schema/inventory/financial changes. Owner-selected sender and destination required for live sending; provider acceptance and handset receipt remain separate evidence. Procurement form review and domestic role split remain paused.

## Procurement baseline 2026-11-13

Focused automated SQLite/auth/domain and component checks cover normal/urgent purchases, CEO exception/development, permissions/replay/races, holds/concessions and reset. TypeScript and affected delivery, service, settlement, comparison and direct-request regressions checked. Browser-control unavailable: do not claim an actual multi-role browser walkthrough. Existing sourcing all-history loads are legacy debt; new decision arrays are bounded and extra receipt order lookup is SQL-limited to 100. No new migration or live-data mutation. Comprehensive finance and weighted supplier decisions remain deferred.

## Paired phone/desktop work — 2026-11-13

Scope: explicit two-device invite/membership, exact effective role scope, server-mediated work/draft state, typed schema/record keys, conflict and stale-work isolation, stage submission single-flight, unknown-response hold, shared scanner dispatch and one HTTP/MCP handler. Focused API/SQLite, DOM and two-isolated-UI-context tests cover concurrency, unsent edits, freeze and access. No business fixtures on the live site. Phone camera/actual separate-device validation and realistic multi-user network/load/soak are not claimed. File/camera/inner-dialog mirroring is not implemented; current explicit UI guidance and PAIRED-WORKSPACE.md define the boundary. Future per-module custom-widget/file adapters must keep the same server scopes and must not replay automatic business writes.

## 2026-11-13 — Shared workflow scan

Scope: server-authorized read-only resolver, scan UI, external supplier reference, exact warehouse transfer/receipt navigation, five existing label families. New domain/React UI/producer policy tests plus affected regressions pass; see quality-reviews/2026-11-13-shared-scan.md. No schema migration or live business data mutation. Device camera/physical printer verification is not claimed; existing camera component unchanged. Existing broad domain workspace loaders remain prior debt, not used by the new exact resolver.

## Finance navigation and lookup index follow-up — 2026-11-13

Closed the two requested follow-ups from the end-of-day review: explicit shortage workflow participation with server-scoped finance reads/actions and six append-only lookup indexes. Full before/after controlled measurement, logical-row equality, idempotent migration, query plans, index space and write overhead are in quality-reviews/2026-11-13-finance-index-followup.md and index-evidence.json. Existing broad all-history snapshot debt and production workload/soak are separate from these completed changes. Role-training proposal and milestone reminder saved, not implemented.

## End-of-day review — 2026-11-13

Reviewed 33 commits/153 changed files since documented b0f2815 through 0163d3c. Fixed office delivered-before-confirmation list inconsistency and full-permission administrator QC lookup denial, with reproducing regressions. 33/34 initial suites passed; the workflow-role-access purchase_finance/fulfillment invariant also fails unchanged baseline and remains explicitly open. 300k lightweight multi-year synthetic rows, 30 samples/path and complete 94-table local backup/hash/reopen succeeded; query plans identify missing dedicated JSON indexes. No live database mutation/migration or renewed paused transport walkthrough. See quality-reviews/2026-11-13-end-of-day.md and evidence JSON. Next: reconcile shortage navigation invariant, plan/test JSON indexes, production-sized concurrency/soak and D1/R2 recovery with agreed workload/RTO/RPO.

## Incoming receipt QC label scan — 2026-11-13

Scope: existing unique batch code and public label preserved; assigned QC scan resolves exact receipt via bounded queries, existing form/snapshot/revision and existing start marker. Lookup is read-only; opening a ready form uses the existing QC-start lock/timestamp. Incomplete warehouse ingress blocks both UI and direct start/result writes, with atomic quarantine quantity guard. Completed QC is read-only; no scan-driven stock movement. No schema/migration/reset-contract change or live business fixtures.

Focused checks: same-material separate receipts; numeric/Persian/rich/same-site label parsing and external/mismatched denial; role and warehouse assignment; unknown/retired/ambiguous codes; incomplete ingress and concurrent rollback; exact template/revision and partial rejection; idempotent result and completed re-scan; UI existing form routing and locked/result states; receipt identity/edit/completion and batch-label regressions; TypeScript and production build. Existing broad flow snapshot loading remains performance debt; physical phone/printer and high-volume tests deferred. Full tracked-tree checks required before push and after succeeded live deployment.

## Service stage timestamp visibility — 2026-11-13

Scope: existing case history/workLog/intake timestamps, explicit deliveredAt/returnedAt and from/to states, Persian/Tehran second-resolution timeline/list/receipt, exact valid recorded-duration averages and sample counts on existing UI/HTTP/MCP reports. No new persistent type/table/FK or migration; existing as_case backup/reset and 0016 freeze cover atomic fields.

Checks: fixed UTC/offset and Tehran midnight tests, second precision, exact interval arithmetic, missing/invalid/day-only/backdated/negative exclusion, legacy history fallback, actual static timeline render, authenticated office chain and stage transition/exit timestamps, office UI/after-sales regression, TypeScript/build. No live device data changed; physical event time and active technician labor are never inferred from late registration. Existing full-domain service snapshot/report scalability debt remains unchanged.

## Office reception browser follow-up — 2026-11-13

Observed the actual technician home and customer-response reception modal in live v265. Fixed inherited first-province selection for the new office form; blank location and unconfirmed physical receipt now tested through the actual AfterSalesPanel hooks (service-office-intake-ui), including serial seed, explicit reception-date label and cancellation to home. Missing-price input now returns the incomplete-estimate error before integer parsing. Office SQLite scenario and TypeScript/build repeated for the changed paths. No business form was submitted in the browser; no physical camera/printer claim.

## Company-office device service — 2026-11-13

Scope: independent home technician role + response/intake role, office-intake atomic as_case extension, bounded office serial/QR/open/history read API and MCP, permanent manufacturing/service QR printing, existing per-stage service UI/HTTP, performer vs recorder history/report projection, private photo camera and same-file upload retry. Shared application data only; no new entity type/table/FK/migration/reset exemption.

Focused evidence: service-office SQLite scenario covers denied rep/hospital/technician-intake, required physical reception, active-serial duplicate CAS, stable private serial QR across closed/new visits, read-only lookup/print, missing-price/manual fallback denial, snapshot/re-consent, multiple performers and manager-on-behalf reason/member-revision race, actual lot reservation and replay-safe consumption, tests and explicit physical/accessory delivery, performance identities, 20-row search pages, MCP parity and maintenance freeze. UI hook coverage checks scanner/user gesture, exact active-case routing, no implicit reception/writes and separate existing forms. Existing after-sales, commercial/consumer assistant/forms, role/cartable, service-domain/navigation, serial/batch-label and camera regressions; TypeScript/build required.

Limitations/debt: broad legacy AfterSalesPanel domain snapshot and aggregate report still use pre-existing full-domain loading; new office lists are bounded SQL. Historical technician rates/counts are operational evidence, not causal productivity rankings; calendar waiting time includes parts/customer waits. Large-volume plans/load/recovery and real phone/printer trial deferred. The paused cross-role faulty-part transport walkthrough is not resumed; release/browser navigation does not create live business fixtures.

## Home service agency coordinator scanner — 2026-11-13

Scope: scan-first coordinator home in role profile and ordinary service entry; existing carton receive/review forms; SQL carton-level waiting/progress/history counts and search/page; MCP read parity. Shared existing dataset only, no new records/tables/migrations.

Focused checks: real SQLite role/domain denial, separate cartons in one parcel, partial receipt and unfinished review, completed/repacked rejected-item history, search and stable 20-row pages; scan causes no business write, camera mounts only on user scanner entry and unmounts after code recognition, exact carton/case route, explicit company-receipt inputs, existing per-claim observed decision. Existing domain tests cover one credit on approval, none on receipt/rejection and replay/concurrency guards. Role/cartable regression, TypeScript and production build required. Live transport walkthrough remains paused; UI validation does not create live business data.

Deferred: load/query-plan measurements for JSON carton/item membership and aggregate counts, broad soak/recovery and physical camera/printer trials. No measured high-volume capacity claim.

## Scan-first driver dashboard — 2026-11-13

Scope: shared role/real-driver dashboard, typed QR routing + unique authorized barcode lookup, separate operational form launch, own custody/work/history DTO with bounded SQL pagination/search, existing component initial-code props and scoped assigned-mission continuation. New read API has MCP parity; no new records/tables/blobs or reset changes.

Focused checks: SQLite own-driver/other-driver/staff isolation across product packages, faulty-part cartons and initial device receipts, actual-collected serial filtering, assigned work/history, stable pages, unknown and foreign barcode rejection, read-only lookup, own preview next action with foreign denial; dashboard hook routing, camera not mounted on home, default checks and explicit existing confirmations; role/cartable and domain receipt UI/HTTP regression, scanner lifecycle, TypeScript/build. Live cross-profile faulty-part walkthrough remains paused.

Deferred: high-volume query plans for multi-valued carton custody (existing JSON membership design); broad load/soak and physical phone/printer trial. Queries/counts stay in SQL; no new all-history JS list. No guessed shipping data, receiver approval or financial postings added.

## Driver camera test block removal — 2026-11-13

Removed only the role-home test scanner, its local result state and import. Maintained the existing role-cartable UI test; operational scanners, HTTP/MCP and persistence unchanged. No new test suite or broad capacity check needed for this UI cleanup.

## Driver package pickup — 2026-11-13

Focused extension of existing finished-package QR/receipt UI and fulfillment custody handler. Exact assigned carrier identity gates reads and writes, even without a mission. Existing mission assignment cannot be bypassed. Package-level missing rows do not mark other packages missing; same-operation replay and CAS protect custody history. No new entity/table/FK/blob or vehicle-checklist attestation. Automated driver/shared receipt tests and TypeScript/build required; no real camera/physical shipping claimed.

## Finished-product packages — 2026-11-13

Scope: product packageCapacity; immutable sale.shippingPackages/contact snapshots; existing finished warehouse pack/dispatch UI; authenticated A5/QR lookup; representative camera/manual code receipt; package-scoped existing transport receipt and physical package counts. No transport simplification or continuation of the paused live faulty-part walkthrough.

Focused tests: SQLite authenticated pack/print/dispatch/receipt, 4+4+2, mixed-model separation, same UUID replay, no print/pack stock movement, actual dispatch stock movement, denied other representative/driver, duplicate and foreign serial rejection, missing-row explanation, other packages staying pending, receipt during an open discrepancy and later completion, final exactly-once inventory and MCP parity. Transport/scanner regression and TypeScript checked before release. Browser camera/physical printing and actual logistics not claimed.

Deferred: real phone/printer hardware verification and broad enterprise load/soak. Existing all-history fulfillment list query is pre-existing debt; new QR lookup is direct bounded sale ID, max100 serials, no new growing list.

## Faulty-part carton packaging / QR — 2026-11-12

Changed scope: as_return_parcel operational JSON, as_return_destination catalog config, carton label endpoint, representative/expert/driver UI and MCP, guards against parallel legacy shipping/transport, snapshot of each existing return_review decision. Shared application data only. Approved identity is preferred for sender snapshots; legacy agency contact is a compatibility fallback. Company destination must be configured by home-service manager; unknown contact data is never fabricated. A whole claim quantity stays in one carton; splitting a claim across cartons is not implemented.

Focused evidence: real SQLite authenticated HTTP tests for multi-case/two-carton packing, same-agent/domain scope, approved sender snapshot, company-only destination, label/reprint read-only behavior and private content, opaque QR/read without writes, driver independent custody and concurrent claim-once, partial office receipt, existing claim approval/rejection and exactly-once original debt credit, rejection/repacking with preserved old carton decision, cancellation, revision rollback, reset freeze/coverage and MCP parity. The final navigation check adds an explicit service-case deep link so the representative home opens the exact home-service case. Packed claims hide legacy single-row dispatch/receipt controls. UI hook tests verify scanner only reads, explicit driver custody, no driver review, print links, observed-item/reason gates and existing review handler. TypeScript/build and affected domain/navigation/transport regression results are recorded in release audit.

Limits: no real phone camera or printer exercised; no physical shipping or real company records entered. Labels print through browser/PDF. Missing rows remain unresolved until actually received; they are never automatically approved, credited or treated as physical loss. Broader load/soak and batch UX above 100 eligible rows per search remain nightly-review items. Existing unrelated service-support-profile baseline debt remains below.

## Shared representative identity — 2026-11-12

Scope: representative identity UI/API/MCP, explicit sales/service linkage, private attachments, reset/backup coverage. Identity is a separate reviewed record; old login and commercial identity fields are deliberately not rewritten by approval. Existing agent code, activity grants, qualifications, contracts and balances remain authoritative in their original modules. Explicit linked profiles share an identity ID; merging two already distinct dossiers is blocked rather than discarding one history. Commercial unlinking preserves the existing person's identity/history.

Validation: isolated real-SQLite authenticated HTTP checks for own versus assigned sales access, service-domain access, manager/creator access, draft/submit/review/return, retained approved snapshot, legal/natural conditional fields, scoped documents, file idempotency and integrity, stable retries, stale/concurrent updates, pagination, reset preservation/freeze and MCP parity. Hook-based UI checks for no personal-data fetch before opening, own/reviewer controls, unsaved approval protection, retry UUID and late-response scope guards. TypeScript and affected existing linkage/account/reset/navigation tests recorded in release audit. No company records seeded; no browser/physical-device validation claimed.

Deferred: direct merge of already independent identity dossiers needs an explicit owner-approved reconciliation flow. Wider multi-year performance/load targets remain as in ENTERPRISE-QUALITY.md; bounded identity lists/history are implemented, not an enterprise capacity claim. Existing service-support-profile test debt from the previous driver work remains documented below.

## 2026-11-12 — Independent driver initial device receipt

- PASS: driver-receipts.cjs (real SQLite/HTTP handlers): no-mission creation; ownership/domain separation; optional unreadable serial; no premature case/warranty/stock/financial posting; QR label privacy/read-only reprint; intake-only physical confirmation; revision/idempotency races and known-serial active-receipt duplicate guard; atomic case creation/link rollback; active/history scopes; reset freeze and both reset predicates; dedicated intake role grants/domain scoping; MCP tools registered to shared handlers.
- PASS: driver-receipts-ui.cjs: scan/manual receipt workflows, no writes on reading a code, print after save, driver's lack of intake control, explicit physical checkbox and existing service-form handoff. Existing role-cartable-ui.cjs, after-sales-domain-ui.cjs, after-sales-navigation-ui.cjs, transport.cjs and transport-unified.cjs passed. TypeScript/build and native live-version/full-tree evidence recorded separately.
- Existing unrelated failure: service-support-profile.cjs expects old cookie alias home-service~agency to discard agency. It also fails with the HEAD baseline profile-review.ts (same agency != empty assertion); this change does not alter that alias parser. Recorded as stale-test debt, not a passing check.
- Limits: no actual portable printer or phone has been selected/tested. Current print output is browser/PDF, default 60×40 mm, with no claim of direct Bluetooth connection or physical print success. Receipt links do not auto-complete associated mission stages. Lists/alias queries are bounded and domain/owner scoped. No real application data was created for these isolated tests.

## 2026-11-12 — Remove driver entry mission gate

- Scope: role-testing-panel navigation/text and local camera test only. No backend authorization, mission visibility or posting changes; selecting an actual review mission remains scoped.
- PASS: role-cartable-ui.cjs verifies direct driver role entry via POST with no mission selector, missionless camera test result without requests, and required actual mission when explicitly opening scoped review. Existing role/cartable/navigation cases remain passing. TypeScript/build/source/live proof recorded with release.
- No mission or other application data was created for camera testing. Physical phone camera testing is still not claimed.

## 2026-11-12 — Transport phone scanner

- Scope: shared camera code scanner, transport-only camera action on existing carton selection, other mission-item matching, authorized batch alias reads and confirmed-operation scan history. New dependency @zxing/browser 0.2.1 is exact-pinned with the pnpm lockfile; decoder import is deferred until a user click. No new table, inventory formula, automatic confirmation or parallel workflow.
- PASS: transport-scanner.cjs decodes an actual generated Persian QR snapshot and Code 128 image, and checks code matching/ambiguity, duplicate frames, click-only camera access, permission refusal, hidden-page/late-permission cleanup. mission-scan-ui.cjs checks manual/camera selection, deduplication, ambiguity/foreign rejection, no automatic submit, and original serial selection.
- PASS: transport.cjs adds invalid/duplicate/stage-inconsistent scan rollback, authorized batch alias verification and recorded scan history to existing driver/agent isolation, inventory, idempotency and MCP tests; transport-unified.cjs remains passing. TypeScript/build and full source/native publication verification recorded with release.
- Batch alias reads are restricted to IDs already in the authorized mission and batched in two bounded queries. Scan quantities come from the mission; repeated product/batch scans are never treated as counted units. No application records were changed by these isolated SQLite and component tests.
- Limits: no physical phone camera/touch/browser validation claimed. Initial decoder download needs connectivity; the existing manual input and explicit local draft workflow remain. Non-serialized scan evidence is optional and is not proof of physical inspection. Pre-existing unbounded transport mission/source lists are unchanged and remain scaling debt.

## 2026-11-12 — Receipt photo crop and confirmation

- Scope: shared camera/editor UI for both sales and service payment forms. No new business API/MCP capability; the existing upload and payment handlers retain all authorization and financial rules.
- PASS: receipt-photo-editor.cjs covers free-crop bounds with extreme movement, source-pixel export, rotated dimensions, zoom independent of crop pixels, pointer and keyboard handles, explicit confirm, retake/cancel and late export after unmount. receipt-camera.cjs verifies no attachment before confirmation and preservation of an existing receipt on cancel, plus media lifecycle checks.
- PASS: service-payments-ui.cjs and sales-role-navigation-ui.cjs verify submit controls/handlers issue no payment request while editing. TypeScript/build and full Git-tree/native publication evidence recorded with release.
- Limits: physical touchscreen/camera/browser rendering are not proven by mocked component tests. Preview zoom is for precise framing, not upscaling the exported image; working images cap the longest edge at 4096 pixels and JPEGs at 10 MiB. No business records were changed for this feature.

## 2026-11-12 — Shared receipt camera in sales bank payments

- Scope: replace sales capture-hint picker with ReceiptAttachment; extend that component with optional PDF selection while leaving service receipt selection image-only. No new business capability or MCP/API change.
- PASS: receipt-camera.cjs (permission/capture/cleanup plus PDF selection without image rendering), sales-role-navigation-ui.cjs (actual payment form uses camera component and retains PDF), service-payments-ui.cjs (existing service integration). TypeScript/build and full source/publication proof recorded with release.
- Physical camera/device permissions remain unverified by mocked tests. Existing sales receipt size and server validation stay unchanged.

## 2026-11-12 — Receipt camera instead of file-picker capture hint

- Scope: service-payment attachment UI only, with live video, JPEG capture, preview URL lifecycle and separate file selection. Existing upload authorization and payment handler unchanged; no new business MCP capability needed.
- PASS: receipt-camera.cjs mocked media API covers click-only access request, rear-camera preference/no audio, capture, preview, denied permissions, late request cancellation, page hiding, unmount cleanup and disabled state; service-payments-ui.cjs confirms attachment component integration. TypeScript and publication evidence are recorded with release.
- Physical device/browser permission and camera hardware are not validated by mocked component tests. Browser permissions may already be remembered or blocked by embedding policy; errors remain visible and file selection remains available separately.

## 2026-11-12 — Finance navigation, history filters and rejected-deposit deletion

- Scope: financial home with open pending-bank list, new/history navigation, combined server-side search/filter/count/page, and audited rejected-only deletion. UI, HTTP and MCP share domain handlers.
- PASS: service-payments.cjs covers cross-agent scope, filtering before pagination, literal wildcard/injection input, combined date/amount/account filters, derived waiting/review classifications including ready bank evidence, invalid filters, delete permission/state/revision, concurrent rollback, retry idempotency, audit retention and unchanged account balance; existing bank import/reversal cases remain passing. UI/dashboard tests cover navigation and search controls plus prior draft lifecycle/permission cases.
- TypeScript/build and full Git-tree/native live-version publication checks recorded with release evidence. No application records entered/deleted during implementation; isolated SQLite test fixtures only. Component tests do not claim browser rendering.
- Pre-existing scaling debt: bankEntities still loads the bank evidence collection for matching/review metadata. New payment rows/counts are SQL-filtered and bounded, but broad-volume performance of the existing bank matcher has not been measured or guaranteed. Account filter choices currently use assigned approved receiving accounts.

## 2026-11-12 — Service-home tracking summary removal

- Scope: remove the repeated home-page tracking summary and its unused presentation-only list/status mapping. Preserve the existing cartable action, payment schedule, payment history and ledger.
- Verification: existing service-dashboard.cjs navigation and financial presentation test; publication/source comparison recorded separately. No new business operations or persistence.

## 2026-11-12 — Populated material catalog / absent agency regression

- Confirmed cause: orderableCodes dereferenced agent.data when an administrator's unassigned service profile read a nonempty shared material catalog. Before the fix, the new API regression returned 503 with the same service-unavailable message as online.
- Fixed only the absent-agency eligibility calculation: no allowed product codes, no data writes or parallel storage. Existing role, domain, ordinary-account denial and financial/stock guards remain active.
- PASS: service-role-preview.cjs with the new material-present/agency-absent read and the existing full shared catalog/BOM/order/receipt/QC chain. TypeScript --noEmit PASS after the final API error-text change; publication evidence is recorded separately.
- Earlier v247 tests covered empty tables and a fully configured agency, but missed this intermediate state. Do not treat prior checks as proof of this case.

## 2026-11-12 — Representative profile without a shared agency

- Confirmed online alerts from account, commercial, contract and payment reads against the unassigned administrator role marker. This was a regression from the preceding shared-data release; the previous full chain test began with an actual agency and missed the empty starting state.
- Added six empty-workspace GET regression cases and ordinary missing-agency denials. No fake agency, ledger, bank account or stock is created, and write checks remain unchanged.
- PASS: shared-role workflow test including empty reads/no implicit data writes and regular-account denials; service dashboard test; service bank/payment matching and reversal test. TypeScript --noEmit PASS.
- Remaining online proof: the same administrator role opens without those alerts, parts/report/contract/payment pages open in their normal empty state, and a subsequent agency entered through its owning form binds to the same shared records. Earlier pending receipt outcome remains unknown and must be read before any retry.
- Terminology correction: the owner meant the existing central/reference warehouse («انبار مرجع»), not a warehouse named after Parand. Reuse the existing warehouse shown in the application.

## 2026-11-12 — Shared service walkthrough correction

- Replaces the earlier assumption that service-role walkthroughs must use isolated training storage. The owner confirmed all current application records are pre-production test data and specifically requested existing central Parand stock/workflows.
- Removed implicit service-role seed/database redirection and the separate setup UI. Existing isolated records are left untouched; records required for the shared walkthrough must be entered through owning forms, not copied with SQL or an API shortcut.
- PASS: automated shared warehouse/catalog/product/BOM/representative/eligibility/catalog approval/credit/price/order/receipt/QC chain, shared bank role visibility and denial tests; service-payment matching, duplicate/reversal tests; role cartable UI. TypeScript --noEmit PASS.
- Online evidence still pending: open Parand warehouse, inspect shared records, then execute receiving/exit/repair/payment through forms. Prior isolated balances do not establish any shared-system balance.
- Admin role-preview approvals remain actions of the actual administrator; not evidence that separately assigned personnel approved.
- No data deletion, reset, schema migration or automatic transfer between datasets is authorized by this correction.

# صف بازبینی کیفیت

## وضعیت مبنا

- آخرین انتشار تأییدشده: نسخه ۲۳۸، پوش گیت‌هاب `b0f2815031db0ebb2fa2331909c7116d43f8a1c0`؛ برابری تمام ۱۰۶۸ فایل با منبع انتشار تأیید شد.
- این انتشار مبنای عملکرد تأییدشده نیست؛ آزمون بار سازمانی و بازیابی جامع انجام نشده است.
- ایراد گزارش‌شده بازنشدن سایت هنوز علت قطعی ندارد؛ موفقیت انتشار به معنی تأیید دسترسی از مرورگر مالک نیست.

## موارد شناسایی‌شده برای بررسی

| اولویت | مورد | شواهد اولیه | اقدام بعدی |
| --- | --- | --- | --- |
| بالا | خواندن کامل تاریخچه در خدمات | `lib/after-sales.ts`: تابع `list` تمام رکوردهای یک نوع را می‌خواند؛ `ledger` گردش و تهاترها را کامل بارگذاری می‌کند؛ همگام‌سازی کارها چند فهرست کامل می‌خواند. | اندازه‌گیری مسیرهای پرتکرار با داده ساختگی؛ طراحی فیلتر/صفحه‌بندی و تجمیع سمت SQL با حفظ نتیجه حساب |
| بالا | ظرفیت پایگاه اصلی | پیکربندی فعلی D1؛ حجم هدف و کاربران هم‌زمان مشخص نیست. | تعیین بار هدف و ارزیابی ادامه D1 یا پایگاه مناسب‌تر؛ هنوز تصمیم یا مهاجرتی انجام نشده |
| بالا | بازیابی و پایداری | شواهد آزمون جامع بازیابی در این بازبینی جمع‌آوری نشده است. | فهرست پشتیبان‌ها و آزمون بازیابی در محیط جدا، بدون تغییر داده شرکت |

## بسته فعلی

- ثبت قواعد کیفیت و روش دستی آخر وقت در راهنمای مخزن؛ فقط مستندات تغییر کرده است.
- بررسی سند و اختلاف گیت کافی است؛ آزمون اجرایی برای این تغییر مستنداتی لازم نیست.
- بررسی سنگین، اصلاح کد عملکردی و مهاجرت پایگاه داده با این ثبت انجام نشده‌اند.
- عبارت «می‌خوام بخوابم» هنگام پایان کار، دستور شروع بازبینی است؛ پس از ثبت گزارش، فعالیت متوقف می‌شود. این دستور دائمی ثبت شده ولی گفت‌وگوی فعلی درباره تعریف آن، بازبینی را شروع نمی‌کند.


## اصلاح در حال طراحی — ریز سررسید نماینده خدمات خانگی

- هوم: مانده حساب و اعتبار باقی بماند؛ ریز هر سفارش/محموله با سررسید، روزشمار و خط زمان جای کارت مبلغ تجمیعی قابل پرداخت را بگیرد.
- ترتیب مصوب: سررسیدگذشته‌ها، سپس سررسیدهای آینده از نزدیک به دور.
- عنوان مصوب ستون: «پرداخت‌ها و مبالغ کسرشده» به‌جای «تسویه / بستانکاری»؛ فقط پرداخت‌ها و بستانکاری‌های ثبت‌شده و معتبر در محاسبه اثر دارند.
- یادآوری داخل سامانه از هفت روز مانده، با شناسه پایدار و به‌روزرسانی همان کار؛ بسته‌شدن پس از رفع واقعی مانده. اجرا وابسته به زمان‌بند موجود است.
- بخشی از منطق برنامه پرداخت و مسیر API/MCP و همگام‌سازی وظایف به‌صورت محلی تغییر کرده، ولی هنوز آزمون و تکمیل نشده است. هیچ انتشار یا پوش برای این تغییر انجام نشده.
- مالک تصویر اصلاح‌شده، آیکون رسید واریز، نوار اعتبار و امتداد قرمز پس از سررسید را تأیید کرد و سپس اجرا، آزمون، کامیت، پوش و انتشار را صریحاً خواست.

- منطق واریزی فروش برای خدمات با دفتر مالی جدا و گزارش هوم پیاده شد؛ شواهد بررسی محدود به این بسته در `quality-reviews/2026-11-12-service-payments.md` ثبت شده است. وضعیت انتشار مستقل از آزمون اعلام می‌شود.

## بسته بعدی رابط سفارش قطعه — فعلاً اجرا/پوش/انتشار نشود

- مالک اصلاح مسیر را تأیید کرد، ولی خواست برای اجرای یک‌جا نگه داشته شود: «خانه ← نماینده خدمات پس از فروش خانگی ← سفارش قطعه»، عنوان صفحه فقط «سفارش قطعه» و بخش‌های قبلی مسیر قابل برگشت.
- مشکل بعدی گزارش‌شده: هم‌تراز نبودن کادر و دکمه جست‌وجوی قطعه.
- پیشنهاد در انتظار نظر مالک: نوار جست‌وجوی یکپارچه و تمام‌عرض با ذره‌بین، راهنمای «نام یا کد قطعه را وارد کنید»، دکمه جست‌وجوی هم‌ارتفاع در انتهای همان نوار، پاک‌کردن متن و پشتیبانی Enter؛ روی موبایل بدون خروج از عرض صفحه. منطق مجوز قطعه حفظ شود و برای هر کلید، درخواست جدید بانک داده ارسال نشود.
- این بخش فقط ثبت خواسته و پیشنهاد است؛ کد رابط تغییر نکرده و برای این بسته پوش/انتشار انجام نشده است.

- ساده‌سازی جست‌وجو: دکمه مستقل پاک‌کردن ضروری نیست؛ در طرح نوار جست‌وجو اضافه نشود.
- پیام نتیجه خالی برای نماینده نباید راهنمای داخلی مجوز مدل/فهرست مصوب/قیمت‌گذاری را نشان دهد. پیشنهاد متن با عبارت جست‌وجو: «قطعه‌ای با این نام یا کد پیدا نشد. عبارت جست‌وجو را بررسی کنید.»؛ بدون عبارت جست‌وجو: «در حال حاضر قطعه‌ای برای سفارش شما نمایش داده نمی‌شود. برای پیگیری با کارشناس خدمات پس از فروش تماس بگیرید.» راهنمای داخلی فقط برای کارشناس و در جای مرتبط بماند.
- همچنان فقط ثبت در بسته بعدی؛ بدون اصلاح کد، پوش یا انتشار تا دستور اجرای یکجا.

- اصلاح صریح مالک درباره زمان پیام: قبل از انجام جست‌وجو، پیام «پیدا نشد» یا توضیح کمبود مجوز/قیمت نمایش داده نشود. پیام نتیجه خالی فقط پس از جست‌وجوی انجام‌شده با عبارت غیرخالی و پاسخ موفق سرور ظاهر شود؛ صرف خالی بودن فهرست اولیه کافی نیست. متن و نتیجه باید به آخرین عبارتِ جست‌وجوشده تعلق داشته باشند، نه عبارتی که هنوز فقط تایپ شده است. حالت بارگذاری و خطای دریافت از نتیجه خالی جدا بمانند.

## اجرای محلی اصلاحات رابط سفارش قطعه

پس از اعتراض مالک به طولانی‌شدن رسیدگی، سه اصلاح فوق یک‌جا در کد محلی اجرا شد: مسیر فلش‌دار قابل برگشت برای نماینده، عنوان کوتاه صفحه و حذف عنوان‌های میانی، نوار جست‌وجوی یکپارچه بدون دکمه پاک‌کردن، و شرط پیام خالی فقط پس از جست‌وجوی موفق با عبارت غیرخالی. جست‌وجوی تکراری ناشی از refresh دوباره نیز حذف شد.
آزمون‌های `tests/service-parts-search-ui.cjs` و `tests/after-sales-domain-ui.cjs` موفق شدند. فعلاً پوش و انتشار این اصلاحات انجام نشده است؛ نسخه آنلاین همچنان ۲۳۹ است.
بررسی نهایی TypeScript نیز موفق شد. اصلاحات همچنان محلی و منتشرنشده‌اند.


## اجرای بسته تأییدشده جست‌وجو و سفارش — 2026-11-12

مالک پیش‌نمایش کارت کالا و خلاصه سفارش را تأیید و صریحاً اجرا، پوش و انتشار آنلاین را خواست؛ محدودیت قبلی اجرای محلی برای این بسته رفع شد. این ورودی جایگزین وضعیت‌های موقت بخش قبلی است.
کارت‌ها از داده و عکس مجاز سامانه استفاده می‌کنند؛ بدون عکس، نماد خنثی نمایش داده می‌شود. انتخاب مقدار و خلاصه مبلغ بین جست‌وجوها حفظ می‌شود؛ محاسبه ریالی صحیح و تلاش مجدد با شناسه ثابت است. سفارش با تعرفه قدیمی در برابر تعرفه جدیدتر فعال، تراکنشی رد می‌شود. مسیرهای UI/HTTP/MCP همچنان از کنترل‌های مشترک دامنه استفاده می‌کنند.
اعتبارسنجی این بسته: جست‌وجوی اولیه/خالی/خطا، محاسبه مقدار اعشاری و ریال بزرگ، حفظ سبد و تلاش دوباره شبکه، عکس محدود به قطعه مجاز، منع افشای اطلاعات خصوصی، رد تعرفه قدیمی و عدم درج گردش مالی. آزمون دستی مرورگر و آزمون بار سراسری برای این بسته انجام نشده‌اند؛ فهرست قدیمی مواد و تعرفه‌ها همچنان بدهی فنی صفحه‌بندی دارد و در این تغییر بازنویسی نشده است. هیچ داده شرکت برای آزمون ساخته نمی‌شود. وضعیت پوش و انتشار باید مستقل از نتیجه آزمون ثبت و گزارش شود.

نتیجه بررسی پیش از انتشار: آزمون‌های service-parts-search-ui، service-parts، service-commercial، service-role-preview و after-sales-domain-ui موفق شدند؛ TypeScript --noEmit نیز بدون خطا پایان یافت.


## اصلاح سبد خرید اختیاری — 2026-11-12

مالک اجرا، آزمون، پوش و انتشار را صریحاً خواست: خلاصه پیش از انتخاب کالا نمایش داده نشود و بعد با دکمه سبد خرید باز شود. چیدمان جست‌وجو و نتایج تک‌ستونه و تمام‌عرض شد؛ دکمه شامل تعداد اقلام و مبلغ است. باز و بسته‌شدن انتخاب‌ها را تغییر نمی‌دهد؛ حذف آخرین قلم و ثبت موفق سبد را پنهان می‌کند. فقط رابط تغییر کرده؛ هیچ API، مجوز، نرخ، ثبت مالی، داده پایدار یا مهاجرتی تغییر ندارد. آزمون متمرکز رفتار سبد و جست‌وجو، TypeScript و ساخت انتشار اجرا می‌شوند. آزمون مرورگر دستی و بار سراسری جزء شواهد این اصلاح نیستند.

آزمون رفتاری service-parts-search-ui و بررسی TypeScript --noEmit موفق شدند؛ نمایش اولیه، باز و بسته‌شدن با دکمه، حفظ انتخاب، حذف آخرین قلم، ثبت موفق و شروع مجدد سبد بسته بررسی شدند.


## رفع گره اجرای سناریوی بین‌نقشی خدمات — 2026-11-12

مالک اجرای قابل مشاهده فرم‌به‌فرم از انبار تا سفارش نماینده و رفع گره‌های پیدا‌شده را خواست. بررسی مرورگر: هوم نماینده، فهرست ۲۷ نقش و پروفایل انبار مرکزی باز شدند؛ تا این مرحله هیچ داده‌ای با مرورگر ثبت نشده است. بررسی کد جدایی دادهٔ خدمات از انبار/فنی را تأیید کرد.
رفع در مسیر مشترک: انبار مرکزی و فنی در سناریوی خدمات وارد دادهٔ مجزای مشترک می‌شوند؛ APIهای کالا/محصول/BOM/خانواده/عکس/فایل و PATCH محصول یکسان مسیریابی می‌شوند. حساب واقعی مدیر جعل نمی‌شود و نقش عملیات حفظ می‌شود. نمایندهٔ تازه‌ساخته‌شده در دادهٔ آزمایشی، در همان تراکنش به سناریوی موجود training-base متصل می‌شود؛ نوع داده یا جدول جدیدی ایجاد نشده است. مسیرهای عادی کاربران تغییر دامنه ندارند؛ MCP از همان handlerها استفاده می‌کند.
آزمون خودکار service-role-preview: تعریف کالا توسط انبار، محصول/BOM توسط فنی، ساخت نماینده توسط مدیر، صلاحیت و پیشنهاد فهرست توسط کارشناس، تأیید مدیرعامل، پیشنهاد و تأیید اعتبار، پیشنهاد و تأیید قیمت توسط مالی و سفارش نماینده موفق شد؛ جدول‌های واقعی records/flow_entities/app_members/password_accounts/service_ledger بدون درج باقی ماندند. آزمون representative-links نیز موفق شد. این شواهد جای اجرای قابل مشاهده آنلاین در مرحله بعد را نمی‌گیرد.

بررسی تکمیلی: TypeScript --noEmit، service-parts، material-photos و material-files نیز موفق شدند. tests/production.cjs در مرحله جانمایی با خطای نبود محل نگهداری شکست خورد؛ همان شکست با همان خطا با بارگذاری تمام فایل‌های تغییرکرده از HEAD پیش از این اصلاح نیز بازتولید شد. این شکست مربوط به تنظیم قدیمی fixture جانمایی است و در این بسته تغییر گردش فیزیکی تولید یا جانمایی اعمال نشد. اجرای آنلاین فرم‌به‌فرم هنوز پس از انتشار لازم است.


## گره دوم اجرای مرورگر: برگشت ناخواسته انتخاب نقش

پس از انتشار اصلاح اشتراک داده، انتخاب انبار مرکزی در مرورگر چند بار به فهرست نقش‌ها برگشت؛ هنوز هیچ کالایی در مرورگر ساخته نشده است. علت: تازه‌سازی دسترسی پیش از تنظیم مقصد، provider دارای کلید دسترسی را بازسازی می‌کرد؛ نصب دوباره فهرست بدون مقصد، به صورت معتبر اما ناخواسته exit_profile می‌فرستاد. مقصد نقش اکنون قبل از تازه‌سازی دسترسی تنظیم می‌شود؛ آزمون رفتاری ترتیب مقصد و refresh به role-cartable-ui اضافه شد. تغییر صرفاً ترتیب رابط است؛ منطق مجوز سمت سرور تغییر ندارد.

آزمون role-cartable-ui با بررسی مقصد نقش هنگام تازه‌سازی دسترسی موفق شد. آزمون representative-profile-ui درباره نمایش نشان عمومی پیوند فروش/خدمات شکست می‌خورد؛ شکست همان assertion با بارگذاری فایل‌های تغییرکرده از HEAD نیز تکرار شد و به ترتیب انتخاب نقش مربوط نیست. بررسی کامل TypeScript برای بسته قبلی موفق است؛ تغییر حاضر فقط ترتیب دو فراخوانی موجود و بدون تغییر نوع است و JSX در آزمون رفتاری و ساخت انتشار بررسی می‌شود.


## گره‌های مشاهده‌شده بعد از ثبت کالا و BOM

دو شناسنامه 99011 و 99012 از فرم نقش انبار ثبت و با جست‌وجو مشاهده شدند. نقش فنی همان دو کالا را در BOM محصول نمونه TP1 افزود؛ پیام موفقیت و نسخه ۲ شامل ۶ قلم تأیید شد. کوشش اولیه ذخیره از کنترل خارج از دید نتیجه نداشت و تنها بعد از کلیک دکمه قابل مشاهده تأیید شد؛ نتیجه اولیه موفق گزارش نمی‌شود.
دو خطای مسیر مشاهده شد: فرم کیفیت محصول نمونه به API داده واقعی می‌رفت و 404 می‌داد؛ و مدیر خدمات با حق مشاهده دو حوزه، از ورودی بدون target وارد صفحه مستقیم با حوزه خالی می‌شد. فرم کیفیت به مسیر مشترک وصل و ورودی نقش به حوزه عملیاتی تعیین‌شده محدود شد؛ حق مشاهده و عمل سمت سرور تغییر نکرد. در مرورگر هنوز نماینده جدید یا سفارش ساخته نشده است.

بررسی ورودی مدیر همچنین نشان داد حالت embedded زبانه تنظیمات را پنهان می‌کند؛ لینک مدیریت مدیر به مقصد صریح service-settings وصل شد تا بخش تعریف نماینده مستقیماً باز شود و دوباره پشت منوی پنهان نماند. آزمون این مقصد و حفظ حوزه خانگی اضافه شد.

آزمون after-sales-domain-ui برای ورودی مدیر و مقصد تنظیمات، آزمون service-role-preview برای فرم کیفیت مشترک و کل زنجیره، و TypeScript --noEmit موفق شدند.

## ادامه سناریوی سه تعمیر و واریزی — 2026-11-12
سه فعال‌سازی فرضی از فرم مدیر ثبت شد (یک گارانتی جاری، دو منقضی). دریافت انبار در مرورگر به نبود انبار دارای سیاست دریافت و قرنطینه برخورد کرد؛ هیچ رسید/خروج/تعمیر/پرداختی برای این ادامه هنوز ثبت نشده است. تنظیم همان انبار از فرم موجود مدیریت به ورودی مجزای آزمون متصل شد؛ فقط admin واقعی و mode=warehouse. حذف انبار از این ورودی عرضه نمی‌شود. مسئولیت پروفایل انبار و کیفیت پس از ورود به storage آزمون دوباره محاسبه می‌شود. نقش مرکزی به مجوز موجود service_inventory حوزه home و کار آماده‌سازی سفارش خدمات متصل شد؛ مجوز مالی یا مدیر اضافه نشد. مسیرهای حرکت، fulfillment و transport نیز wrapper مجزای مشترک دارند. آزمون service-role-preview دریافت و کنترل کیفیت جدید، مرزبندی شرکت/آزمون و رد دسترسی نامجاز را تأیید کرد؛ role-cartable-ui موفق بود. بازخوانی مرورگر و تکمیل سه تعمیر، خروج انبار و تطبیق بانکی هنوز باقی است.
## 2026-11-12 — Direct service payment entry

- Scope: home navigation, explicit new/list payment view, one-time draft opening and explanatory unassigned-profile form. Existing server authorization and financial matching rules are unchanged.
- PASS: service-payments-ui.cjs and service-dashboard.cjs. Tests include disabled/unsubmitted unassigned drafts, preserved inputs after refresh, cancel without reopening, reviewer scope and history routing. TypeScript and native publication/source evidence recorded with the release.
- No business data writes performed for this UI change. Browser rendering is not claimed by the component tests.

## Asset workflow release — 2026-11-13

Changed scope: assets, shared scanner, private evidence, role delegation, routine/final production equipment counters and task derivation. New focused SQLite/React suites cover two-party revision/race, exact QR and scoped external custody, OTP attempts/rate/expiry/replay with mocked SMS.ir, signed-paper obligation, technical stops/service, counter derivation and freeze rollback. Existing permission/production/personnel/reset/MCP regressions run before release; evidence in quality-reviews/2026-11-13-assets.md. No production test records, reset, real SMS or hardware actions. Deployment requires full GitHub/prepared/live source comparison. Follow-ups: configure SMS.ir key/template securely; verify permitted contractor visitor access and physical phone/printer. Legacy directory and snapshot loaders need measured scale work; do not claim a new throughput benchmark.

## Initial automation review — 2026-11-13

Owner's subsequent sequencing decision: retain this as the finalization task **«بازبینی یکپارچهٔ سیستمی‌سازی و بهینه‌سازی کل سامانه»**. Complete remaining required operational processes first. Proactively remind the owner when finalization/go-live readiness begins; then extend the review to every module and cross-role workflow. No scheduled reminder or comprehensive implementation is started now. Existing source findings below are candidates, not approved changes to business rules. Normal feature-level correctness and existing automation standards remain required throughout development.

Owner requests review of implemented operations for maximum rule-based automation, reducing human entry/checking/decisions and follow-up under owner-defined rules. This is review authorization; proposed changes to mandatory approvals are not approved automatically. No business-code change or release in this review.

Initial source findings, not a complete end-to-end audit:
- sales-bank.ts: existing unique bank matching applies cleared payments atomically; matching stops after 25 ready rows in a call and reports pendingReady. Candidate: permissioned, bounded automatic continuation with the same matching rules/idempotency and explicit exceptions; validate every entry point before choosing execution mechanism.
- replenishment.ts: fully accepted purchase orders and fully covered approved-production supply still expose close/finish human steps. Candidate: automatically perform administrative closure when approved completion conditions, evidence and all discrepancies are resolved. Owner must define closure criteria; physical receipt and quality verdict remain explicit. Existing stock-target scanning is intentionally disabled in favor of approved-production shortage; do not re-enable it as an optimization.
- material-tasks.ts and service-payment-tasks.ts: stage-based task creation/retirement already exists, including missing QC-template routing and overdue unmatched service payments. Candidate: evaluate event-driven targeted synchronization plus scheduled catch-up, and missing-owner/configuration exceptions; avoid assigning a new human task merely to move an already completed record forward.
- Asset QR/recipient confirmation and existing service estimates are established behaviors, not new automation achievements in this review. Preserve approved physical and technical confirmations.

Prioritize by repeated manual actions, duplicate entry, waiting without a responsible owner, and frequency/impact; report measured reductions only after comparison.

## Procurement discovery: manual warehouse request — 2026-11-13

Owner clarified that manual requests complement existing automatic demand and may intentionally add stock. Default: send exactly the entered quantity. Display usable/free stock and let the warehouse requester explicitly choose whether to subtract it; never silently change the quantity. Preserve entered quantity, choice, stock basis and final procurement quantity; downstream steps must not net the same stock twice. Automatic production/project shortage rules remain separate. Rule recorded during process discovery; not yet implemented or published.

## Manual warehouse stock choice implementation — 2026-11-13

Owner explicitly requested implementation followed by the next procurement-design question. Implemented a role-scoped read-only current stock preview, full-quantity default, explicit free-stock subtraction, snapshot freshness/atomic mutation guards, zero-purchase rejection and source/decision/final-quantity snapshots in the existing case/history. Returned cases retain the previous explicit treatment while refreshing stock. Existing stock/production/receipt availability logic is reused; open/incoming stock is context only. No physical stock/reservation/payment mutation or schema migration.

Focused tests cover default vs explicit subtraction, precision, reserved/rejected/expired/quarantined exclusion, stale/invalid inputs, concurrent stock movement rollback, retry, resubmission/history, downstream no repeated netting, role/MCP scope, UI default/stale-response/error/zero behavior and POST payload. Relevant existing sourcing regressions and TypeScript run before release. Initial Sites transport failure was transient; source reopening and release provenance are checked independently. No live business records are inserted for testing; no browser or phone test is claimed by the component/SQLite suites. Canonical shortage/directory/sourcing snapshots retain their existing broad-loader scale debt; this feature does not claim new load metrics. Publication remains unconfirmed until native success and complete source parity proof.


## 2026-11-13 — Paired internal form navigation

Registered view-only actions now mirror exact receipt/form opening, read-only searches, selections and dialog close. Search fields are checkpointed before the next action; commercial POSTs retain single-flight and permission checks. Protocol 2 requires refreshing both devices and reconnecting under the same role. See `quality-reviews/2026-11-13-paired-view-follow.md`. Publication is tracked separately in the external release audit.


## 2026-11-13 — Pairing handshake race

Fixed the phone heartbeat racing an unfinished QR join and invalidating its new device capability. Confirmed handles are persisted only after server acceptance; duplicate scans are deduplicated and old heartbeat responses cannot clear a replacement connection. Reproduced before fix and verified delayed-join, repeat-scan, replacement and existing form-sync scenarios against the UI/SQLite harness. No business data or permissions changed. Physical-device QA remains unverified.


## 2026-11-13 — Role-local pairing and stable scope

Pairing is hidden on the administrator landing page until a role is selected, and shows the active role label. The server and UI use the same canonical role identity: grant lists and warehouse responsibilities compare by content rather than database ordering; display titles are excluded. Account, role/member, representative/mission, warehouse scope and actual permissions remain binding. Scope and two-device regressions cover equivalent reordered grants and rejected genuine scope changes. Refresh and reconnect both devices after this release. Physical-device verification remains pending.


## 2026-11-13 — Pairing placement follows the visible page

Observed in the live browser: home retained a prior driver profile cookie and displayed pairing above PersonalHome. Hide pairing on home and the role catalog regardless of restored role state; show it on the matching selected role page and downstream authorized work. Regression covers retained role on home, empty catalog target, wrong role target and valid role/warehouse work. This corrects the incomplete role-presence-only condition.


## 2026-11-14 — SMS ordinary-send suffix

- Owner confirmed handset receipt for test 819737821 from line 100045715 with exact terminal `لغو11`. Add the same suffix once to the shared asset OTP sender (UI/HTTP/MCP unchanged). Provider acceptance remains distinct from delivery.
- Scope: message text only; existing input, authorization, OTP expiry/rate and provider error handling preserved. Procurement form review remains paused at request assignment.


## Procurement approved implementation — 2026-11-14
- Focused checks: procurement-approved, procurement-decisions, sourcing-delivery, material-flow, material-quality-fields, transport, receipt-camera, receipt-photo-editor; TypeScript.
- The old sourcing-multiple-quotes suite was run against unchanged v281 too and fails at its obsolete CEO award expectation (403 vs 400); never broaden permissions to satisfy that stale expectation. Old pre-v279 finance-before-award fixtures also need separate review.
- Full browser walkthrough is not verified in this change. Private Sites hosting requires sign-in; application capability links alone do not remove that platform boundary. Anonymous companion page awaits owner choice; audience unchanged.
- Existing unbounded sourcing reads remain debt; new history responses are bounded. Modian state is observed/manual until real integration exists; legal automation remains deferred.
# Public cargo companion — 2026-11-14
- Scope: public one-mission handover gateway, existing private shared transport, secure service-access forwarding, configured public SMS origin. CRM audience unchanged; no D1/R2 bindings on companion.
- Checks: anonymous shell and JavaScript parse; exact endpoint and output allowlist; reject arbitrary target/cross-origin/oversized input; no cookie, identity or private-secret leaks; existing domain token/expiry/reissue/photo/duplicate/stock tests through gateway.
- Device camera permission and physical-phone capture require handset verification; automated tests do not claim a real camera/receipt or SMS delivery. Record both native deployment IDs and complete tree comparisons before reporting online completion.

## Employee purchase intake release
- Scope: intake and necessity review only; downstream automatic purchase/stock fulfilment and subcontract manufacturing remain open.
- Tests: internal/external/peer scope, current manager, direct manager route, quantity reduction, conditional date/urgency/service fields, retry and stale revision, no stock/payment posting. Shared operational JSON/reset freeze reused.

## Attendance stations and employee month (73)
Verify station registration, credential revocation, employee binding, retries and out-of-order events, payroll locks, month access, official/company holidays and Friday display. Station recordings are optional and privately cached. Factory webcam, microphone, speakers and acoustic accuracy need local acceptance testing.

## بازبینی پایان روز ۲۰۲۶-۱۱-۳۰

از نسخهٔ ۹۰ تا ۱۰۳، گردش انبار و نقش پرند، ثبت مالی و پروندهٔ نماینده، پروندهٔ بیمارستان، بازیابی حساب و اتصال MCP با دادهٔ ساختگی بررسی شدند. آماده‌سازی پروندهٔ آموزشی خدمات خانگی اصلاح شد. مسیر عمومی MCP همچنان پاسخ ۳۰۷ به خودش می‌دهد. گزارش و اندازه‌گیری‌ها در `quality-reviews/2026-11-30-end-of-day.md` ثبت شده‌اند.

## Exhibition manager settings and booth workspace

- Event creation, scoped catalog staging, anonymous token checks, contact cards and personal reports use the existing event and attendance records. Catalog objects are private and included in reset backup.
- Automated checks cover role permissions, upload retry, token revocation, distinct daily presentations, normalized search, creating an event in the browser and rendering two different PDF pages. Test geolocation and contact import on physical phones after deployment.

## Material passport camera

- The capture action uses the shared live camera and opens the existing framing editor. Multiple-file selection remains available. Chrome with a virtual camera verified capture, cancel, crop, multiple files and upload to the same product at desktop and phone widths. Material photo permissions and attachment tests passed.

## Hospital after-sales manager profile

- The assignable profile reuses hospital management permissions, tools, existing workflow tasks and lower-role reporting rules. Scoped write authority is hospital only. Existing supervisory read policy and role assignment audit are reused.
- Checks cover actual assignment and session, management work in the role cartable, specialist separation, reporting manager, and separate finance permissions. No new schema or data setup is required.

## Hospital manager cartable navigation

- Chrome exercised the assigned manager's actual app shell at 320px and 1280px. Home and the full cartable opened the matching dispatch job and exact parts request. Header Back and browser Back returned to the initiating row and preserved the search. If the task left the list, focus returned to the preserved search instead.

## مراحل اقدام و پایان کار در کارتابل نقش‌ها

- تطبیق مسیر هر گروه از کارتابل تا فرم و وضعیت نهایی در [گزارش بازبینی کارتابل](quality-reviews/2026-11-30-cartable-lifecycle.md) ثبت شده است.

### Release 221 — representative sign-in and administrator preview

Reviewed the password form and users panel against auth/login and users GET. Sign-in remains browser-only. Digit conversion for initial automatic sales logins keeps exact usernames first and shares the attempt counter. No credential tool is appropriate. The administrator-only sales-profiles view combines account status and buyer labels for a read-only role preview. It neither creates a session nor runs role actions. Existing list_users and list_sales_agent_accounts retain their separate scopes and schemas. The preview does not accept a new MCP parameter. Representative fixtures cover denial, hidden credentials, missing and disabled accounts and initial versus changed passwords.

### Release 222 — warehouse requests behind IIS

Reviewed the warehouse dossier and helper actions. The existing get_warehouse_helpers and warehouse_helper_action contracts are unchanged. Only the already validated origin and proxy context follow the internal handoff. No new fields, grants or operations. Warehouse fixtures cover untrusted origins, warehouse isolation, keeper and helper issuance and print access.

### Release 223 — warehouse failure diagnostics

Reviewed GET and POST of warehouse helpers. No MCP contract, permissions or business data changes. Only method and failure status go to the server console once per status per method per minute per worker.

### Staff activity report

Reviewed GET admin/daily-work and get_staff_activity. Administrator only, real session,
one unambiguous member and activity, optional offset timestamps and max 20 recent object events.
No Dot grant or data writes. Classified as heavy for existing MCP concurrency protection.
See STAFF-ACTIVITY-AUDIT.md for evidence and coverage limits.

### Initial sales representative login reset

Reviewed GET and PATCH users. An administrator may confirm reset of an active automatic sales-only representative still on initial credentials. Resolve the current dossier on the server and guard the identity, linkage and revisions in the transaction. No credential fields in the response or audit. Reject MCP and preview contexts. No conversational mutation tool or new grant.

### Release 225 — one administrator reset action

The general user row is the only reset entry. Retired the sales preview and its separate reset.
Reviewed users GET/PATCH. Actual administrator confirmation is required, including for previously changed passwords.
Reject MCP, role preview, stale, disabled and protected accounts. No new tool or grant.
The server resolves current HR or linked sales/service identity, rejects conflicting dossiers and
accepts a manually supplied temporary password only without a personal dossier.

### Release 226 — initial sign-in and reset confirmation

Reviewed auth/login, auth/credentials and users. Mobile formatting applies only to pending
dossier credentials. Manual resets and personal passwords still require exact input.
Login remains browser-only. The existing secure-client change_own_credentials contract
still verifies the current secret and requires a different new password on first use.
Administrator reset still rejects MCP and role preview and now checks persistence before
returning the same saved flag. The sales dialog and home-service shortcut change no grants.
No new endpoint, tool, secret response field or change to the source of the mobile number.

### Home service parts desk · 2026-12-15

- The home service coordinator starts internal replenishment and agency invoicing at one tile. Agency tracking and return history remain available. Orders still use the existing credit, eligible catalog, tariff and invoice checks.
- Internal stock belongs to the shared home office. Central dispatch uses the existing open orders queue and scanned batch picker. It moves only the actual issued quantity into transit. Receipt by the coordinator credits the office lot once. Case-specific shortage fulfillment remains separate.
- HTTP and MCP share handler checks. Reviewed the three supply desk tools, central order pagination and issue semantics. Existing operational backup, deletion and freeze rules cover the JSON, inventory operations, entries and lots.
- Checked TypeScript, build, service-office (also --supply), service parts, sales, commercial, warehouse dispatch and MCP integration with isolated fixtures. Checked home, both orders, case tracking, release and receipt controls at 390 and 1280 in home-parts-desk-browser.cjs. No production writes or publication.
- Follow up at end-of-day review on high-volume catalog and multi-page warehouse queue timings. Company rollout verification remains separate.

## 2026-12-15 · Home sales identity and service order catalog
- Home sales representative and reseller contact details use a scoped single-record view. The approved identity remains distinct from the sales contact. No account or financial edits. Tested assigned and unrelated access, both party types, and the five existing buyer edit paths with linked accounts. Changes to linked mobile and company IDs remain outside this approval.
- The service order desk now searches accounting codes and uses authorized catalog thumbnails. Verified office and agency scope, denied images, thumbnail reads, quantity selection and order flow. Local checks included TypeScript, representative identity, sales network UI, representative accounts, after-sales, service parts, office supply and both role browser tests at 390 and 1280. No production data was used.
- Pending owner review and release verification. Include multi-page catalog search latency and thumbnail loading in the later volume review.

## 2026-12-15 · Updated sales identity approval and initial login policy
- Supersedes the earlier read-only scope for assigned home-sales buyers. The expert may propose edits for all five categories. Sales manager approval commits the dossier and audit together. An automatic initial login follows approved responsible-contact ID and mobile changes until password personalization, including a shared sales/service login. Preserve roles, separate service data, approved evidence and recovery contact. Standalone edits cannot create or replace an account.
- Local visual checks at 390 and 1280 and functional checks passed for the sales editor and manager review. Representative account fixtures cover mobile-only updates, legal status, shared login after sign-in, session revocation, unassigned denial, preserved personalized credentials, legacy accounts and no-account cases. TypeScript, sales network and identity tests passed. The service order prototype includes representative name search with synthetic records only.
- Follow up on shared accounts whose independent service data differ before any later administrative reset. No live data or deployment used. Owner review, release comparison, publication and live checks remain open.
