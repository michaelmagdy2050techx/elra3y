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
pnpm dev
```

`docker compose up -d` بيشغّل PostgreSQL و Redis و MinIO، وبيعمل bucket خاص (private) للنتايج.

> **ملاحظة عن MinIO:** الشركة بطّلت تنشر image مجاني على Docker Hub، فبنستخدم `pgsty/minio`،
> وهي نسخة مجتمعية مبنية من نفس الكود المفتوح المصدر. ده للتطوير بس. في الإنتاج أي تخزين متوافق مع S3 هيشتغل.

لوحة MinIO على `http://localhost:9001`.

### أوامر مفيدة

| الأمر            | الوظيفة                 |
| ---------------- | ----------------------- |
| `pnpm dev`       | تشغيل كل التطبيقات      |
| `pnpm build`     | بناء كل التطبيقات       |
| `pnpm lint`      | فحص الكود بـ ESLint     |
| `pnpm typecheck` | فحص أنواع TypeScript    |
| `pnpm test`      | تشغيل كل الاختبارات     |
| `pnpm format`    | تنسيق الكود بـ Prettier |

## الأمان

- كل المفاتيح والباسوردات في `.env` بس، و `.env.example` فيه أسماء المتغيرات من غير قيم.
- `OTP_MODE=fixed` بيخلي الـ OTP كود ثابت (`OTP_FIXED_CODE`) للتطوير بس، والـ API **بيرفض يشتغل** بيه لو `NODE_ENV=production`.

## النشر وإعداد الواتساب

هيتكتبوا بالتفصيل في الخطوة 15.
