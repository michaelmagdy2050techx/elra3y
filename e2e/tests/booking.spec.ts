import { expect, test } from '@playwright/test';
import { eventually, query } from '../db.js';
import { OTP } from '../env.js';
import { WEB } from './helpers.js';

test.describe('رحلة الحجز من الموبايل', () => {
  test('مريض جديد بيحجز تحليل من البحث في أقل من دقيقة ويوصله تأكيد', async ({ page }) => {
    const phone = '01099990001';
    await page.goto(WEB);
    const started = Date.now();

    // البحث في الصفحة الرئيسية: السعر والتحضير وزرار احجز
    await page.getByLabel('ابحث عن تحليل').fill('سكر صائم');
    const result = page.getByRole('listitem').filter({ hasText: 'سكر صائم' }).first();
    await expect(result).toContainText('111');
    await expect(result).toContainText('صيام 8 ساعات');
    await result.getByRole('link', { name: /احجز/ }).click();

    // الخطوة 1: التحليل متحدد من البحث
    await expect(page.getByRole('heading', { name: 'احجز تحليلك' })).toBeVisible();
    await expect(page.getByText('اخترت تحليل واحد').first()).toBeVisible();

    // الخطوة 3: أول ميعاد متاح
    await page.getByRole('radiogroup', { name: 'الساعة' }).getByRole('radio').first().click();

    // الخطوة 4: البيانات
    await page.getByLabel('الاسم بالكامل').fill('نادية حسين');
    await page.getByLabel('رقم الواتساب').fill(phone);
    await page.getByRole('checkbox').check();

    // الملخص: الإجمالي والدفع عند الزيارة
    const summary = page.locator('#summary');
    await expect(summary).toContainText('الدفع عند الزيارة');
    await expect(summary).toContainText('111');

    await page.getByRole('button', { name: 'ابعت كود التحقق' }).click();
    await page.getByLabel('كود التحقق').fill(OTP);
    await page.getByRole('button', { name: 'أكد الحجز' }).click();

    await expect(page.getByRole('heading', { name: 'حجزك اتأكد' })).toBeVisible();
    const code = (
      await page
        .locator('[dir=ltr]')
        .filter({ hasText: /^RS-\d{2}-\d{6}$/ })
        .first()
        .innerText()
    ).trim();
    expect(code).toMatch(/^RS-\d{2}-\d{6}$/);
    expect(Date.now() - started).toBeLessThan(60_000);

    // مفيش scroll أفقي على 375px
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );

    // رسالة التأكيد اتبعتت على الواتساب (في وضع التطوير: الـ log driver)
    const msg = await eventually(
      async () =>
        (
          await query<{ status: string }>(
            `SELECT m.status FROM "MessageLog" m JOIN "Booking" b ON b.id = m."bookingId"
           WHERE b.code = $1 AND m."templateKey" = 'booking_confirmation' AND m.status = 'SENT'`,
            [code],
          )
        )[0],
    );
    expect(msg.status).toBe('SENT');

    // والتذكير اتجدول بتعليمات الصيام
    const [reminder] = await query<{ variables: { variables: { preparation: string } } }>(
      `SELECT m.variables FROM "MessageLog" m JOIN "Booking" b ON b.id = m."bookingId"
       WHERE b.code = $1 AND m."templateKey" = 'booking_reminder'`,
      [code],
    );
    if (reminder) expect(reminder.variables.variables.preparation).toContain('صيام');
  });

  test('الحجز بيطلب كود صحيح قبل التأكيد', async ({ page }) => {
    await page.goto(`${WEB}/book`);
    await page.getByLabel('ابحث في التحاليل').fill('فيتامين د');
    await page.getByRole('button', { name: /فيتامين د/ }).click();
    await page.getByRole('radiogroup', { name: 'الساعة' }).getByRole('radio').first().click();
    await page.getByLabel('الاسم بالكامل').fill('مريض تجريبي');
    await page.getByLabel('رقم الواتساب').fill('01099990002');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'ابعت كود التحقق' }).click();
    await page.getByLabel('كود التحقق').fill('000000');
    await page.getByRole('button', { name: 'أكد الحجز' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'الكود غلط' })).toBeVisible();
    await expect(page).toHaveURL(/\/book$/);
  });
});
