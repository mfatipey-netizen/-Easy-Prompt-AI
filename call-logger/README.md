# دفتر کار — ثبت کال (Call Logger PWA)

یک PWA کوچک برای ثبت کال‌های روزانهٔ تویینگ / امدادخودرو روی گوشی. همه‌چیز
آفلاین و روی خود گوشی ذخیره می‌شود؛ هیچ داده‌ای به سرور فرستاده نمی‌شود.

## قابلیت‌ها

- دکمهٔ بزرگ **شروع کال جدید** → تاریخ و ساعت از ساعت گوشی به‌طور خودکار ثبت می‌شود.
- فرم با همهٔ فیلدهای لازم:
  - شمارهٔ کال
  - نوع اشتراک ممبر (Basic / Plus / Premier / Non-Member)
  - شمارهٔ تلفن ممبر
  - ماشین ممبر: برند / مدل / سال
  - محل پیکاپ و مسافت ER تا ممبر (km)
  - محل تحویل و مسافت TOW/RPMS از ممبر تا تحویل (km)
  - یادداشت آزاد
- کارت کال باز با تایمر زنده روی صفحهٔ اصلی.
- آمار امروز: تعداد کال، مجموع کیلومتر، مجموع ساعت کار.
- **هشدار بعد از نیمه‌شب:** اگر از ۱۲ شب گذشت و کالی هنوز بسته نشده، هم در باز
  کردن بعدی هم اگر اپ باز بود، هشدار می‌دهد.
- تاریخچه با فیلتر: امروز / ۷ روز / ۳۰ روز / همه.
- خروجی **CSV** (برای گزارش روز) و **JSON** (برای پشتیبان‌گیری).
- بازیابی از فایل پشتیبان.

## نصب روی آیفون

۱. اپ را روی یک هاست HTTPS مستقر کن (گزینه‌ها پایین).
۲. در Safari آدرس را باز کن.
۳. دکمهٔ Share (مربع با فلش) → **Add to Home Screen**.
۴. آیکون روی صفحهٔ خانه می‌آید؛ باز کردنش اپ را بدون نوار Safari اجرا می‌کند.
۵. کاملاً آفلاین کار می‌کند (بعد از بارگذاری اول).

## استقرار (Deploy)

اپ فقط فایل‌های استاتیک است. ساده‌ترین راه:

### Cloudflare Pages

۱. داشبورد Cloudflare → Workers & Pages → **Pages (legacy)** → Create a project
۲. **Connect to Git** → این ریپو را انتخاب کن
۳. Build settings:
   - Framework preset: **None**
   - Build command: (خالی)
   - Build output directory: `call-logger`
۴. یک دامنهٔ `*.pages.dev` می‌گیری. برای دامنهٔ دلخواه (مثلاً
   `work.easypromptai.net` یا `log.bestapply.app`) Custom domain اضافه کن.

### تست محلی روی گوشی هم‌شبکه

```bash
cd call-logger
npx http-server -p 8080 --ssl
```

Safari آیفون: `https://<ip-لپ‌تاپ>:8080`. (برای Service Worker و
Add-to-Home-Screen نیاز به HTTPS هست؛ HTTP فقط روی localhost کار می‌کند.)

## داده‌ها

- **ذخیره:** `localStorage` مرورگر، کلید `call-logger.v1`.
- **فرمت هر کال:**
  ```jsonc
  {
    "id": "c_xxx",
    "startedAt":   "2026-12-30T19:37:00.000Z",
    "completedAt": null,
    "status": "open" | "completed",
    "callNumber": "8842191",
    "subscriptionType": "Plus",
    "memberPhone": "+1-416-...",
    "vehicleBrand": "Toyota",
    "vehicleModel": "Corolla",
    "vehicleYear":  "2018",
    "pickupLocation":  "Yonge & Dundas, Toronto",
    "erDistance":  "12.4",
    "dropoffLocation": "Canadian Tire, North York",
    "towDistance": "18.7",
    "notes": ""
  }
  ```
- **پشتیبان‌گیری:** از منو → "پشتیبان‌گیری (JSON)" — روی iOS از طریق Share
  Sheet به Files/iCloud فرستاده می‌شود.
- **هشدار:** چون localStorage روی iOS ممکن است اگر چند هفته اپ را باز نکنی
  پاک شود، **هفته‌ای یک بار JSON پشتیبان بگیر و در Files ذخیره کن.**

## توسعه

```bash
node --check call-logger/app.js    # syntax check
node --check call-logger/sw.js
cd call-logger && npx http-server -p 8080 -c-1
```

## محدودیت‌ها

- **کار پس‌زمینه ندارد:** روی iOS، PWA بدون باز بودن اپ هیچ کاری نمی‌تواند
  انجام دهد (نوتیفیکیشن، هشدار نیمه‌شب و غیره روی Safari iOS محدود است). اگر
  اپ باز باشد، چک نیمه‌شب هر دقیقه کار می‌کند. اگر بسته باشد، هنگام باز کردن
  مجدد هشدار داده می‌شود.
- **بدون سینک بین دستگاه‌ها:** اگر روی دو گوشی استفاده کنی، هر کدام داده‌های
  خودش را دارد. برای سینک، فایل JSON را ایمیل کن یا در iCloud Drive بگذار و
  روی گوشی دیگر بازیابی کن.

## معماری

- `index.html` — سه صفحهٔ UI (خانه / فرم کال / تاریخچه) + دو دیالوگ.
- `styles.css` — تم تاریک سبز/فیروزه‌ای، RTL، مناسب iPhone.
- `app.js` — ذخیره‌سازی، فرم، تاریخچه، CSV، چک نیمه‌شب.
- `sw.js` — کش شل برای آفلاین.
- `manifest.webmanifest` — متادیتای PWA.
- `icons/` — آیکون اپ (کلیپ‌بورد + تلفن).
