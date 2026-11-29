import { expect, test } from '@playwright/test';
import { query } from '../db.js';
import { ADMIN, patientLogin, staffLogin, WEB } from './helpers.js';

test.describe('الصلاحيات', () => {
  test('المريض ميقدرش يشوف نتيجة مريض تاني', async ({ page }) => {
    const [other] = await query<{ id: string }>(
      `SELECT r.id FROM "ResultReport" r JOIN "Booking" b ON b.id = r."bookingId"
       JOIN "PatientAccount" a ON a.id = b."accountId"
       WHERE r.status = 'RELEASED' AND a.phone = '+201000000002' LIMIT 1`,
    );
    expect(other).toBeTruthy();
    await patientLogin(page, '01000000001');

    const api = await page.request.get(`${WEB}/api/patient/results/${other!.id}`);
    expect(api.status()).toBe(404);
    const pdf = await page.request.get(`${WEB}/api/patient/results/${other!.id}/pdf`);
    expect(pdf.status()).toBe(404);

    await page.goto(`${WEB}/account/results/${other!.id}`);
    await expect(page.getByRole('alert').filter({ hasText: 'النتيجة دي مش موجودة' })).toBeVisible();
  });

  test('الفني بيشوف زياراته بس ومن غير نتايج', async ({ page }) => {
    await staffLogin(page, 'tech@alraei.local');
    await expect(page).toHaveURL(/\/visits$/);
    const nav = page.locator('aside nav a, header + div nav a');
    await expect(page.getByRole('heading', { name: 'زياراتي' })).toBeVisible();
    expect(await nav.allInnerTexts()).not.toContain('الحجوزات');

    const [booking] = await query<{ id: string }>(`SELECT id FROM "Booking" LIMIT 1`);
    for (const path of [
      '/api/admin/bookings',
      `/api/admin/bookings/${booking!.id}`,
      `/api/admin/bookings/${booking!.id}/report`,
      '/api/admin/results/pending',
      '/api/admin/dashboard',
    ]) {
      const res = await page.request.get(`${ADMIN}${path}`);
      expect(res.status(), path).toBe(403);
    }
    const visits = await page.request.get(`${ADMIN}/api/technician/visits`);
    expect(visits.status()).toBe(200);
    expect(JSON.stringify(await visits.json())).not.toMatch(/valueNumeric|phone|total|price/);
  });

  test('صفحات الإدارة مقفولة من غير دخول، والـ API بيرفض من غير CSRF', async ({
    page,
    request,
  }) => {
    await page.goto(`${ADMIN}/`);
    await expect(page).toHaveURL(/\/login$/);
    expect((await request.get(`${ADMIN}/api/admin/dashboard`)).status()).toBe(401);
    const res = await request.post(`${WEB}/api/auth/patient/otp`, {
      data: { phone: '01000000001' },
    });
    expect(res.status()).toBe(403);
  });
});
