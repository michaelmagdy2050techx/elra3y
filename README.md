# معمل الراعي الصالح: دقة تستحق الثقة

منصة ويب لمعمل تحاليل طبية فيها:

- موقع تسويقي وحجز أونلاين.
- بوابة المريض (ملفي الصحي).
- لوحة تحكم للإدارة.

## هيكل المشروع

| المسار            | الوصف                                                          | التقنية                                    |
| ----------------- | -------------------------------------------------------------- | ------------------------------------------ |
| `apps/web`        | الموقع العام والحجز وبوابة المريض (`localhost:3000`)           | Next.js 16 (App Router) و next-intl        |
| `apps/admin`      | لوحة تحكم الإدارة (`localhost:5173`)                           | React و Vite و TanStack Router/Query/Table |
| `apps/api`        | الـ REST API (`localhost:4000`، التوثيق على `/docs`)           | NestJS 12 و Prisma 7 و BullMQ              |
| `packages/shared` | Zod schemas وأنواع وحسابات مشتركة (الأسعار، التوقيت، المعدلات) | Zod 4                                      |
| `packages/ui`     | مكونات مشتركة متظبطة لـ RTL وألوان الهوية                      | Tailwind CSS 4                             |
| `e2e`             | اختبارات Playwright (رحلة الحجز، ورحلة النتيجة، والصلاحيات)    | Playwright                                 |
| `deploy`          | Dockerfiles و docker-compose للإنتاج و Caddy                   | Docker و Caddy                             |

الواجهتين بيكلموا الـ API على نفس الدومين (`/api`)، فالكوكيز بتبقى same-origin:

- **في التطوير:** Next rewrites في الموقع، و Vite proxy في لوحة الإدارة.
- **في الإنتاج:** Caddy.

## التشغيل المحلي

المتطلبات: Node.js 22.12 أو أحدث، و pnpm 10، و Docker.

```bash
cp .env.example .env
```

املأ `.env`. أقل حاجة للتطوير:

```
DATABASE_URL=postgresql://alraei:alraei_dev_password@localhost:5432/alraei
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=...      # openssl rand -base64 36
JWT_REFRESH_SECRET=...     # openssl rand -base64 36
OTP_SECRET=...             # openssl rand -base64 36
FILE_ENCRYPTION_KEY=...    # openssl rand -base64 32
S3_ENDPOINT=http://localhost:9000
S3_BUCKET=alraei-results
S3_ACCESS_KEY_ID=alraei_minio
S3_SECRET_ACCESS_KEY=alraei_minio_secret
S3_FORCE_PATH_STYLE=true
SEED_STAFF_PASSWORD=...    # باسورد كل موظفين الـ seed
```

بعدين:

```bash
pnpm install
```

```bash
docker compose up -d
```

```bash
pnpm db:migrate
```

```bash
pnpm db:seed
```

```bash
pnpm dev
```

- `docker compose up -d` بيشغّل PostgreSQL و Redis و MinIO، وبيعمل bucket خاص (private) للنتايج.
  لوحة MinIO على `http://localhost:9001`.
- في التطوير، كود التحقق ثابت `123456` (`OTP_MODE=fixed`)، والرسايل بتتكتب في كونسول الـ API بدل ما تتبعت.

> **ملاحظة عن MinIO:** الشركة بطّلت تنشر image مجاني على Docker Hub، فبنستخدم `pgsty/minio`،
> وهي نسخة مجتمعية مبنية من نفس الكود المفتوح المصدر. في الإنتاج تقدر تستخدمها أو أي تخزين متوافق مع S3.

### الحسابات التجريبية (seed)

| الدور         | الدخول                                                      |
| ------------- | ----------------------------------------------------------- |
| أدمن          | `admin@alraei.local`                                        |
| مدير فرع      | `manager@alraei.local`                                      |
| استقبال       | `reception@alraei.local`                                    |
| كيميائي       | `chemist@alraei.local`                                      |
| فني سحب منزلي | `tech@alraei.local`                                         |
| مرضى          | الموبايلات من `01000000001` لـ `01000000005` (كود `123456`) |

- **الموظفين:** الباسورد هو `SEED_STAFF_PASSWORD`، والخطوة التانية بالكود `123456`.
- **أحمد (`01000000001`):** ليه 5 زيارات سكر ودهون، ومعاه ملف مراته منى.
- **الأسعار وهمية عن قصد** (111 و 222 و 333 جنيه...).
- **المعدلات الطبيعية مرجعية عامة، ولازم الكيميائي يراجعها قبل التشغيل الفعلي.**

لإعادة بناء قاعدة البيانات المحلية من الأول: `pnpm db:reset` (**بيمسح كل البيانات المحلية**).

### أوامر مفيدة

| الأمر             | الوظيفة                                  |
| ----------------- | ---------------------------------------- |
| `pnpm dev`        | تشغيل كل التطبيقات                       |
| `pnpm build`      | بناء كل التطبيقات                        |
| `pnpm lint`       | ESLint                                   |
| `pnpm typecheck`  | TypeScript                               |
| `pnpm test`       | اختبارات Vitest و Supertest              |
| `pnpm test:e2e`   | اختبارات Playwright                      |
| `pnpm format`     | Prettier                                 |
| `pnpm db:migrate` | إنشاء وتطبيق migration (تطوير)           |
| `pnpm db:deploy`  | تطبيق الـ migrations (إنتاج)             |
| `pnpm db:seed`    | البيانات التجريبية                       |
| `pnpm db:reset`   | مسح قاعدة البيانات المحلية وإعادة بنائها |

## الاختبارات

- **`pnpm test`:**
  - Vitest للحسابات والمكونات.
  - Supertest للـ API (حوالي 175 اختبار)، على قاعدة بيانات منفصلة (`alraei_test`) بتتعمل أوتوماتيك، وقاعدة Redis رقم 15.
  - محتاج `docker compose up -d`.
- **`pnpm test:e2e`:** Playwright على شاشة موبايل 375px.
  - بيعمل قاعدة بيانات `alraei_e2e` جديدة، ويعمل الـ seed، ويبني الـ 3 تطبيقات، ويشغلهم على بورتات منفصلة (4100 و 3100 و 5180).
  - بيغطي: رحلة الحجز (في أقل من دقيقة، والتأكيد على الواتساب)، ورحلة النتيجة (الاستقبال، والكيميائي، واللينك الآمن بـ OTP)، والرسم البياني، والصلاحيات (مريض ميشوفش نتيجة غيره، والفني ميشوفش النتايج).
  - لو التطبيقات مبنية قبل كده: `E2E_SKIP_BUILD=1 pnpm test:e2e`.
  - لو على جهاز جديد: `pnpm --filter @alraei/e2e exec playwright install chromium` مرة واحدة.

## الأدوار والصلاحيات

| الدور     | يقدر                                                                                        |
| --------- | ------------------------------------------------------------------------------------------- |
| مريض      | حجوزاته ونتايجه ونتايج عيلته بس                                                             |
| استقبال   | الحجوزات والمرضى في فرعه (من غير النتايج والإيراد)                                          |
| فني منزلي | زياراته المتعينة له بس: الاسم والعنوان والتحاليل، ويعلّم "اتسحبت العينة"                     |
| كيميائي   | إدخال النتايج واعتمادها والمعدلات الطبيعية، في فرعه                                         |
| مدير فرع  | كل حاجة في فرعه، والتقارير والإيراد، ومواعيد الفرع ومناطقه (يشوف النتايج من غير ما يعتمدها) |
| أدمن      | كل حاجة، ومعاها الأسعار والموظفين والإعدادات وحذف البيانات                                  |

- الصلاحيات بتتنفذ في الـ API بـ `@Roles()`، ومش معتمدة على إخفاء الزراير.
- كل query بتتفلتر بفروع الموظف (`branchScope`). لو موظف حاول يوصل لحاجة في فرع تاني بياخد 404.

## الأمان وحماية البيانات (قانون 151 لسنة 2020)

- **الدخول:**
  - المريض بالموبايل و OTP: صالح 5 دقايق، و5 محاولات، و3 أكواد في ربع الساعة.
  - الموظف بإيميل وباسورد (argon2) و OTP.
  - JWT عمره 15 دقيقة، و refresh token بيتغير مع كل استخدام، والاتنين في كوكيز `httpOnly` و `Secure` و `SameSite=Lax`. مفيش أي توكن في localStorage.
  - لو refresh token قديم اتستخدم تاني، كل جلسات الشخص بتتقفل.
- **CSRF:** أي طلب بيغير بيانات لازم معاه هيدر `x-csrf-token`.
- **Rate limiting:** على الـ OTP والدخول والبحث والكوبونات والحجز، بـ Redis.
- **ملفات النتايج:**
  - بتتشفر بـ AES-256-GCM قبل ما تترفع على تخزين خاص.
  - مبتتفتحش غير من الـ API بعد التحقق من الصلاحية.
  - **عمرها ما بتتبعت على الواتساب**، اللي بيتبعت لينك آمن صالح لمدة محددة ومحتاج OTP.
- **سجل المراجعة:** كل فتح أو تحميل أو تعديل أو اعتماد لنتيجة بيتسجل (مين، إمتى، ومن أنهي IP). وكمان الدخول، وتغيير الأسعار والإعدادات، والحذف.
- **الموافقات:**
  - موافقة صريحة ومسجلة على معالجة البيانات وقت الدخول أو الحجز.
  - موافقة منفصلة على الرسايل التسويقية (تذكير المتابعة مش بيتبعت من غيرها)، وموافقة على نشر التقييم.
  - كل قرار بيتسجل ومبيتمسحش.
- **حقوق المريض:**
  - "حمّل بياناتي" بيطلع ملف JSON بكل بياناته.
  - "اطلب حذف حسابي" بيروح للأدمن، والأدمن يختار:
    - **إخفاء البيانات:** بيشيل الرقم والأسامي والعناوين، والنتايج بتفضل من غير ما تتربط بشخص.
    - **حذف نهائي:** بيمسح كل حاجة، ومنها الملفات المشفرة.
- **HTTPS إجباري في الإنتاج:** Caddy بيحوّل HTTP لـ HTTPS وبيضيف HSTS.
- **إعدادات خطيرة:** الـ API بيرفض يشتغل في production لو `OTP_MODE=fixed` أو `STAFF_OTP_DRIVER=log`، أو لو أي مفتاح ناقص أو قصير.
- **سياسة الخصوصية وشروط الاستخدام:** نص مبدئي في `apps/web/src/content/legal.ar.ts`، **ولازم يتراجع مع المحامي.**
  بعد أي تعديل جوهري، غيّر "إصدار سياسة الخصوصية" من الإعدادات، وكل مريض هيوافق على النسخة الجديدة أول ما يدخل.

## الرسايل والواتساب

كل رسايل الخدمة (تأكيد الحجز، والتذكير، والنتيجة جاهزة، والمتابعة) بتتسجل في `MessageLog` وبتدخل طابور BullMQ:

- لو الإرسال فشل، بيعيد المحاولة `MESSAGE_MAX_ATTEMPTS` مرة بانتظار بيتضاعف.
- لو كل محاولات الواتساب فشلت، الرسالة بتتبعت SMS.
- التذكير بيتجدول قبل الميعاد بيوم وفيه تعليمات التحضير لكل التحاليل. بيتلغي لو الحجز اتلغى، وبيتعمل من جديد لو الميعاد اتغير.
- الـ OTP بس بيتبعت فوراً من غير طابور، والكود عمره ما بيتخزن.

في التطوير، `WHATSAPP_DRIVER=log` بيكتب الرسايل في كونسول الـ API.
الـ SMS ليه driver وهمي بس دلوقتي. لما تحدد مزود الرسايل، يتضاف driver بنفس الـ interface (`MessageChannelDriver`).

### إعداد WhatsApp Cloud API (للتشغيل الفعلي)

1. اعمل تطبيق من نوع Business على [Meta for Developers](https://developers.facebook.com/)، وضيف له منتج WhatsApp.
2. سجّل رقم المعمل، وخد **Phone number ID**.
3. اعمل **System User** من Business Settings، وولّد له access token دائم بصلاحيتي `whatsapp_business_messaging` و `whatsapp_business_management`.
4. من WhatsApp Manager، اعمل الـ templates دي بالعربي (`ar`) واستنى لحد ما تتعتمد:

   | اسم الـ template              | النوع          | المتغيرات (named parameters)                 |
   | ----------------------------- | -------------- | -------------------------------------------- |
   | `alraei_otp`                  | Authentication | الكود (بزرار نسخ الكود)                      |
   | `alraei_booking_confirmation` | Utility        | `name` و `code` و `date` و `place` و `total` |
   | `alraei_booking_reminder`     | Utility        | `name` و `date` و `preparation`              |
   | `alraei_result_ready`         | Utility        | `name` و `link`                              |
   | `alraei_follow_up`            | Marketing      | `name` و `interval` و `test` و `link`        |

   أسماء المتغيرات لازم تبقى **نفس الأسماء** اللي في الجدول. لو غيرت اسم template، عدّله من إعدادات لوحة التحكم.

5. حط القيم في `.env`:

   ```
   WHATSAPP_DRIVER=meta
   WHATSAPP_PHONE_NUMBER_ID=...
   WHATSAPP_ACCESS_TOKEN=...
   WHATSAPP_APP_SECRET=...            # من App settings > Basic
   WHATSAPP_WEBHOOK_VERIFY_TOKEN=...  # أي نص عشوائي انت تختاره
   WHATSAPP_API_VERSION=v23.0         # اتأكد من الإصدار الحالي عند Meta
   ```

6. في إعدادات الـ webhook عند Meta:
   - **Callback URL**: `https://<DOMAIN>/api/webhooks/whatsapp`
   - **Verify token**: نفس قيمة `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
   - اشترك في حقل `messages`

   الـ API بيتأكد من توقيع كل طلب (`X-Hub-Signature-256`)، وبيسجّل حالة كل رسالة (sent / delivered / read / failed).

## الدفع

المرحلة الأولى فيها الدفع عند الزيارة بس (`PAYMENT_DRIVER=pay_on_visit`)، والاستقبال بيعلّم "اتدفع".
Paymob وفوري وإنستاباي يتضافوا كـ drivers بنفس الـ interface (`PaymentProvider`)، وجدول `Payment` جاهز ليهم.

## النشر على VPS

### 1. المتطلبات

- سيرفر Linux (Ubuntu 24.04 مثلاً)، عليه Docker و Docker Compose.
- 2 جيجا رام على الأقل.
- دومينين بيشاوروا (DNS A record) على IP السيرفر: واحد للموقع (`lab.example.com`)، وواحد للوحة الإدارة (`admin.lab.example.com`).
- البورتات 80 و 443 مفتوحة.

### 2. الإعداد

```bash
git clone <repo> alraei && cd alraei
```

```bash
cp .env.example .env
```

املأ `.env` بقيم الإنتاج:

| المتغير                                                   | القيمة                                                                                       |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `DOMAIN` و `ADMIN_DOMAIN` و `ACME_EMAIL`                  | الدومينات وإيميل شهادات HTTPS                                                                |
| `POSTGRES_USER` و `POSTGRES_PASSWORD` و `POSTGRES_DB`     | بيانات قاعدة البيانات، والباسورد قوي                                                         |
| `JWT_ACCESS_SECRET` و `JWT_REFRESH_SECRET` و `OTP_SECRET` | `openssl rand -base64 36` لكل واحد                                                           |
| `FILE_ENCRYPTION_KEY`                                     | `openssl rand -base64 32`. **احتفظ بنسخة منه في مكان آمن: لو ضاع، ملفات النتايج مش هتتقري.** |
| `S3_BUCKET` و `S3_ACCESS_KEY_ID` و `S3_SECRET_ACCESS_KEY` | لـ MinIO اللي على نفس السيرفر، أو S3 خارجي (ساعتها حط `S3_ENDPOINT` و `S3_REGION`)           |
| متغيرات الواتساب                                          | من القسم اللي فوق                                                                            |
| `STAFF_OTP_DRIVER=whatsapp`                               | ولازم كل موظف يكون ليه رقم موبايل متسجل                                                      |

### 3. التشغيل

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --build
```

الأمر ده:

- بيطبق الـ migrations أوتوماتيك قبل ما الـ API يقوم.
- بيطلع شهادات HTTPS من Let's Encrypt (Caddy بيجددها لوحده).
- بيخلي `/api` على الدومينين يروح للـ API، والموقع على الدومين الأساسي، ولوحة الإدارة على دومين الإدارة.

### 4. أول أدمن

مفيش seed في الإنتاج. اعمل أول أدمن بالأمر ده مرة واحدة. الباسورد 10 حروف على الأقل، وبيتقري من متغير بيئة عشان ميتسجلش في الـ history:

```bash
docker compose -f deploy/docker-compose.prod.yml exec -e ADMIN_PASSWORD='باسورد-قوي-هنا' api node dist/cli/create-admin.js --email you@lab.com --name "اسمك" --phone 01012345678
```

رقم الموبايل مهم: كود الخطوة التانية بيوصل عليه على الواتساب. بعدها ادخل لوحة الإدارة، واعمل من جواها:

- الفروع ومواعيدها، ومناطق السحب.
- التحاليل والأسعار والمعدلات الطبيعية، والباقات.
- الموظفين، والإعدادات.

### 5. التحديث والنسخ الاحتياطي

التحديث:

```bash
git pull
```

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --build
```

نسخة احتياطية من قاعدة البيانات (اعملها يومياً بـ cron، وانقلها برة السيرفر):

```bash
docker compose -f deploy/docker-compose.prod.yml exec -T postgres pg_dump -U $POSTGRES_USER $POSTGRES_DB | gzip > backup-$(date +%F).sql.gz
```

لازم كمان نسخة احتياطية من volume الـ MinIO (`miniodata`)، أو تفعيل النسخ عند مزود S3. ومن غير `FILE_ENCRYPTION_KEY` النسخة دي ملهاش لازمة.

اللوج:

```bash
docker compose -f deploy/docker-compose.prod.yml logs -f api
```

## اللي لسه مطلوب من المعمل

- [ ] ملف اللوجو SVG. استبدل محتوى `LogoMark` في `packages/ui/src/components/logo.tsx`.
- [ ] لقطات التصميم المرجعي، عشان نطابق الصفحات الأربعة عليها.
- [ ] الأسعار الحقيقية، ومراجعة الكيميائي للمعدلات الطبيعية وفترات إعادة التحليل.
- [ ] مراجعة المحامي لسياسة الخصوصية وشروط الاستخدام، ومدة الاحتفاظ بالسجلات الطبية.
- [ ] حساب WhatsApp Business واعتماد الـ templates الخمسة.
- [ ] مزود رسايل SMS (عشان نكتب الـ driver بتاعه).
- [ ] الدومين والسيرفر.
- [ ] نظام المعمل (LIS) لو موجود. وحدة النتايج فيها `ResultImporter` (ومثال CSV)، عشان الاستيراد يتضاف من غير إعادة تصميم.

## المراحل الجاية (التصميم جاهز ليها)

- **الدفع أونلاين:** `PaymentProvider` وجدول `Payment`.
- **"هات صاحبك" كامل ونقاط الولاء:** `referralCode` موجود لكل مريض.
- **النصايح الدورية:** موافقة `MARKETING_WHATSAPP` و template `follow_up` جاهزين.
- **بوابة الأطباء:** جدول `Consent` بيقبل أنواع موافقات جديدة.
- **الشركات:** الحجوزات مربوطة بحسابات، وجدول `Organization` يتضاف.
- **إضافة الإنجليزي:**
  - الموقع: `apps/web/messages/en.json` وتحديد اللغة في `src/i18n/request.ts`.
  - لوحة الإدارة: `apps/admin/src/locales/en.json`.
