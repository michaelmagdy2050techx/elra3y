import { expect, test } from '@playwright/test';
import { eventually, query } from '../db.js';
import { OTP } from '../env.js';
import { ADMIN, patientLogin, staffLogin, WEB } from './helpers.js';

test.describe('رحلة النتيجة', () => {
  test('الاستقبال بيأكد، والكيميائي بيدخل النتيجة ويعتمدها، والمريض بيفتح اللينك بعد OTP', async ({
    browser,
  }) => {
    // حجز جديد لسارة (من الـ seed) بكرة: CBC + مخزون الحديد
    const [booking] = await query<{ id: string; code: string }>(
      `SELECT id, code FROM "Booking" WHERE status = 'CONFIRMED' ORDER BY "scheduledAt" LIMIT 1`,
    );
    expect(booking).toBeTruthy();

    // الاستقبال: العينة اتسحبت
    const reception = await browser.newPage();
    await staffLogin(reception, 'reception@alraei.local');
    await reception.goto(`${ADMIN}/bookings/${booking!.id}`);
    await reception.getByRole('button', { name: 'اتسحبت العينة' }).click();
    await expect(reception.getByRole('status').filter({ hasText: 'اتحفظ' })).toBeVisible();
    // الاستقبال مبيشوفش النتايج
    await expect(reception.getByRole('heading', { name: 'النتيجة' })).toHaveCount(0);

    // الكيميائي: يدخل القيمة ويعتمد
    const chemist = await browser.newPage();
    await staffLogin(chemist, 'chemist@alraei.local');
    await chemist.goto(`${ADMIN}/bookings/${booking!.id}`);
    await chemist.getByLabel('القيمة: مخزون الحديد (فيريتين)').fill('9');
    await chemist.getByLabel('القيمة: صورة دم كاملة').fill('طبيعية');
    await chemist.getByRole('button', { name: 'احفظ القيم' }).click();
    await expect(chemist.getByText('أقل من الطبيعي')).toBeVisible();
    await chemist.getByRole('button', { name: 'اعتماد وإرسال' }).click();
    await expect(chemist.getByText('اتعتمدت واتبعتت للمريض.')).toBeVisible();

    // رسالة النتيجة جاهزة فيها لينك آمن (مش ملف)
    const msg = await eventually(
      async () =>
        (
          await query<{ variables: { variables: { link: string } } }>(
            `SELECT variables FROM "MessageLog" WHERE "bookingId" = $1 AND "templateKey" = 'result_ready' AND status = 'SENT'`,
            [booking!.id],
          )
        )[0],
    );
    const link = msg.variables.variables.link;
    expect(link).toMatch(new RegExp(`^${WEB}/r/[\\w-]{43}$`));

    // المريض: اللينك لوحده مش كفاية، لازم OTP
    const patientCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const patient = await patientCtx.newPage();
    await patient.goto(link);
    await expect(patient.getByRole('heading', { name: 'افتح نتيجتك' })).toBeVisible();
    await expect(patient.getByText(/•/)).toBeVisible(); // الرقم متخبي
    await patient.getByLabel('كود التحقق').fill(OTP);
    await patient.getByRole('button', { name: 'افتح النتيجة' }).click();
    await expect(patient.getByRole('heading', { name: 'نتيجة التحليل' })).toBeVisible();
    const row = patient.getByRole('row').filter({ hasText: 'مخزون الحديد' });
    await expect(row).toContainText('9');
    await expect(row).toContainText('أقل من الطبيعي');

    // الفتح اتسجل في سجل المراجعة
    const audit = await query<{ action: string }>(
      `SELECT action FROM "AuditLog" WHERE action IN ('result.link.open','result.view','result.approve')`,
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['result.approve', 'result.link.open', 'result.view']),
    );
    await patientCtx.close();
  });

  test('المريض بيشوف نتايجه القديمة والرسم البياني', async ({ page }) => {
    await patientLogin(page, '01000000001'); // أحمد من الـ seed
    await expect(page.getByRole('heading', { name: 'تابع أرقامك مع الوقت' })).toBeVisible();
    const chips = page.getByRole('radiogroup', { name: 'تابع أرقامك مع الوقت' });
    await expect(chips.getByRole('radio', { name: 'السكر التراكمي' })).toBeVisible();
    // الوحدات المختلفة مش بتتخلط: سكر صائم ليه رسمين
    await expect(chips.getByRole('radio', { name: /سكر صائم.*mg\/dL/ })).toBeVisible();
    await expect(chips.getByRole('radio', { name: /سكر صائم.*mmol\/L/ })).toBeVisible();
    await expect(
      page.getByText('المقارنة دي للمتابعة بس ومش تشخيص. اسأل دكتورك.').first(),
    ).toBeVisible();
    await expect(page.locator('.recharts-line-curve')).toBeVisible();

    // ملف منى (مراته) من نفس الحساب
    await page.getByRole('radio', { name: /منى أحمد/ }).click();
    await expect(chips.getByRole('radio', { name: 'فيتامين د' })).toBeVisible();
  });
});
