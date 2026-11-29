# معمل الراعي الصالح: دقة تستحق الثقة

منصة ويب لمعمل تحاليل طبية: موقع تسويقي وحجز، وبوابة المريض (ملفي الصحي)، ولوحة تحكم للإدارة.

## هيكل المشروع

| المسار            | الوصف                                                 | التقنية                                    |
| ----------------- | ----------------------------------------------------- | ------------------------------------------ |
| `apps/web`        | الموقع العام وبوابة المريض (`localhost:3000`)         | Next.js 16 (App Router) و next-intl        |
| `apps/admin`      | لوحة تحكم الإدارة (`localhost:5173`)                  | React و Vite و TanStack Router/Query/Table |
| `apps/api`        | الـ REST API (`localhost:4000`، والتوثيق على `/docs`) | NestJS 12 و Swagger                        |
| `packages/shared` | Zod schemas وأنواع TypeScript مشتركة                  | Zod 4                                      |
| `packages/ui`     | مكونات مشتركة ومتظبطة لـ RTL، وألوان الهوية           | Tailwind CSS 4 و shadcn/ui                 |

الـ monorepo مبني على **pnpm workspaces** و **Turborepo**.

## التشغيل المحلي

المتطلبات: Node.js 22.12 أو أحدث، و pnpm 10، و Docker.

```bash
cp .env.example .env
```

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

`docker compose up -d` بيشغّل PostgreSQL و Redis و MinIO، وبيعمل bucket خاص (private) للنتايج.

> **ملاحظة عن MinIO:** الشركة بطّلت تنشر image مجاني على Docker Hub، فبنستخدم `pgsty/minio`،
> وهي نسخة مجتمعية مبنية من نفس الكود المفتوح المصدر. ده للتطوير بس. في الإنتاج أي تخزين متوافق مع S3 هيشتغل.

لوحة MinIO على `http://localhost:9001`.

### البيانات التجريبية (seed)

- فرع واحد، و3 مناطق سحب منزلي، و20 تحليل، و4 باقات، وكوبون `WELCOME10`.
- **الأسعار وهمية عن قصد** (111 و 222 و 333 جنيه...).
- المعدلات الطبيعية مرجعية عامة، **ولازم الكيميائي يراجعها** قبل التشغيل الفعلي.
- موظف لكل دور، والإيميلات: `admin@` و `manager@` و `reception@` و `chemist@` و `tech@alraei.local`. الباسورد من `SEED_STAFF_PASSWORD` في `.env`.
- 5 مرضى بأرقام من `+201000000001` لـ `+201000000005`، ليهم نتايج على كذا زيارة خلال آخر سنة (وواحد منهم معاه فرد من عيلته).

لإعادة بناء قاعدة البيانات المحلية من الأول: `pnpm db:reset` (**بيمسح كل البيانات المحلية**).

### أوامر مفيدة

| الأمر             | الوظيفة                                  |
| ----------------- | ---------------------------------------- |
| `pnpm dev`        | تشغيل كل التطبيقات                       |
| `pnpm build`      | بناء كل التطبيقات                        |
| `pnpm lint`       | فحص الكود بـ ESLint                      |
| `pnpm typecheck`  | فحص أنواع TypeScript                     |
| `pnpm test`       | تشغيل كل الاختبارات                      |
| `pnpm format`     | تنسيق الكود بـ Prettier                  |
| `pnpm db:migrate` | إنشاء وتطبيق migration (تطوير)           |
| `pnpm db:deploy`  | تطبيق الـ migrations (إنتاج)             |
| `pnpm db:seed`    | البيانات التجريبية                       |
| `pnpm db:reset`   | مسح قاعدة البيانات المحلية وإعادة بنائها |

### الاختبارات

`pnpm test` محتاج `docker compose up -d` شغال. اختبارات الـ API بتستخدم قاعدة بيانات منفصلة (`alraei_test`)
بتتعمل أوتوماتيك، وقاعدة Redis رقم 15، وعمرها ما بتلمس بيانات التطوير.

## الدخول والصلاحيات

- **المريض**: رقم الموبايل وكود OTP على الواتساب (ولو فشل يتبعت SMS). الكود صالح 5 دقايق، وأقصى 5 محاولات غلط،
  و3 أكواد في ربع الساعة لنفس الرقم. الموافقة على سياسة الخصوصية إلزامية ومتسجلة.
- **الموظفين**: إيميل وباسورد (argon2)، وبعدهم كود OTP كخطوة تانية (`STAFF_OTP_DRIVER`).
- **التوكنز**: JWT عمره 15 دقيقة، و refresh token بيتغير مع كل تجديد. الاتنين في كوكيز `httpOnly` و `SameSite=Lax`
  (و `Secure` في production). لو refresh token قديم اتستخدم تاني (يعني اتسرق)، كل جلسات الشخص بتتقفل.
- **CSRF**: أي طلب بيغير بيانات لازم يبعت هيدر `x-csrf-token` من `GET /api/auth/csrf`.
- **الصلاحيات**: `@Roles('CHEMIST', 'ADMIN')` على الـ endpoint، والتحقق من قاعدة البيانات مع كل طلب.
  الموظف بيشوف بيانات فروعه بس (`branchScope`)، والأدمن بيشوف الكل.
- كل محاولات الدخول (الناجحة والفاشلة) متسجلة في الـ audit log.

## الأمان

- كل المفاتيح والباسوردات في `.env` بس، و `.env.example` فيه أسماء المتغيرات من غير قيم.
- الـ API بيرفض يشتغل لو أي مفتاح ناقص أو أقصر من 32 حرف.
- `OTP_MODE=fixed` بيخلي الـ OTP كود ثابت (`OTP_FIXED_CODE`) للتطوير بس، والـ API **بيرفض يشتغل** بيه لو `NODE_ENV=production`،
  ونفس الكلام لـ `STAFF_OTP_DRIVER=log`.

لتوليد مفتاح عشوائي:

```bash
openssl rand -base64 36
```

## الرسايل والواتساب

كل رسايل الخدمة (تأكيد الحجز، والتذكير، والنتيجة جاهزة) بتتسجل في `MessageLog` وبتدخل طابور BullMQ:

- لو الإرسال فشل، بيعيد المحاولة `MESSAGE_MAX_ATTEMPTS` مرة بانتظار بيتضاعف.
- لو كل محاولات الواتساب فشلت، الرسالة بتتبعت SMS.
- التذكيرات بتتجدول بميعادها، وبتتلغي لو الحجز اتلغى.
- الـ OTP بس بيتبعت فوراً من غير طابور، والكود عمره ما بيتخزن.
- **ممنوع** يتبعت ملف PDF النتيجة على الواتساب. رسالة النتيجة فيها لينك آمن بس.

في التطوير، `WHATSAPP_DRIVER=log` بيكتب الرسايل في كونسول الـ API بدل ما يبعتها.

### إعداد WhatsApp Cloud API (للتشغيل الفعلي)

1. اعمل تطبيق من نوع Business على [Meta for Developers](https://developers.facebook.com/)، وضيف له منتج WhatsApp.
2. سجّل رقم المعمل، وخد **Phone number ID**.
3. اعمل **System User** من Business Settings، وولّد له access token دائم بصلاحيتي `whatsapp_business_messaging` و `whatsapp_business_management`.
4. من WhatsApp Manager، اعمل الـ templates دي بالعربي (`ar`)، واستنى لحد ما تتعتمد:

   | اسم الـ template              | النوع          | المتغيرات (named parameters)                 |
   | ----------------------------- | -------------- | -------------------------------------------- |
   | `alraei_otp`                  | Authentication | الكود (بزرار نسخ الكود)                      |
   | `alraei_booking_confirmation` | Utility        | `name` و `code` و `date` و `place` و `total` |
   | `alraei_booking_reminder`     | Utility        | `name` و `date` و `preparation`              |
   | `alraei_result_ready`         | Utility        | `name` و `link`                              |
   | `alraei_follow_up`            | Marketing      | `name` و `interval` و `test` و `link`        |

   أسماء المتغيرات لازم تبقى **نفس الأسماء** اللي في الجدول. لو غيرت اسم template، عدّله من إعدادات لوحة التحكم.
   رسالة المتابعة تسويقية، فمش بتتبعت غير للمرضى اللي وافقوا على الرسايل التسويقية.

5. حط القيم في `.env`:

   ```
   WHATSAPP_DRIVER=meta
   WHATSAPP_PHONE_NUMBER_ID=...
   WHATSAPP_ACCESS_TOKEN=...
   WHATSAPP_APP_SECRET=...            # من App settings > Basic
   WHATSAPP_WEBHOOK_VERIFY_TOKEN=...  # أي نص عشوائي انت تختاره
   ```

6. في إعدادات الـ webhook عند Meta، حط:
   - **Callback URL**: `https://<دومين الـ API>/api/webhooks/whatsapp`
   - **Verify token**: نفس قيمة `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
   - اشترك في حقل `messages`

   الـ API بيتأكد من توقيع كل طلب (`X-Hub-Signature-256`)، وبيحدّث حالة كل رسالة (sent / delivered / read / failed).

## تخزين ملفات النتايج

- الملفات بتتشفر بـ AES-256-GCM جوه الـ API **قبل** ما تترفع، فحتى اللي يوصل للتخزين نفسه ميقدرش يقراها.
- كل ملف بيتسجل معاه hash، وأي تعديل في الملف المتخزن بيتكشف وقت القراية.
- الـ bucket لازم يكون private. في التطوير، `docker compose` بيعمله private أوتوماتيك.
- `FILE_ENCRYPTION_KEY` لازم يكون 32 بايت بصيغة base64، ولو ضاع **الملفات مش هتتقري تاني**. احتفظ بنسخة منه في مكان آمن.

  ```bash
  openssl rand -base64 32
  ```

## الدفع

المرحلة الأولى: الدفع عند الزيارة بس (`PAYMENT_DRIVER=pay_on_visit`). أي طريقة دفع أونلاين (Paymob، فوري، إنستاباي)
تتضاف بعدين كـ driver بنفس الـ interface (`PaymentProvider`).

## النشر

هيتكتب بالتفصيل في الخطوة 15.
