import { expect, type Page } from '@playwright/test';
import { OTP, PORTS, STAFF_PASSWORD } from '../env.js';

export const WEB = `http://localhost:${PORTS.web}`;
export const ADMIN = `http://localhost:${PORTS.admin}`;

export async function staffLogin(page: Page, email: string): Promise<void> {
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel('الإيميل').fill(email);
  await page.getByLabel('الباسورد').fill(STAFF_PASSWORD);
  await page.getByRole('button', { name: 'كمّل' }).click();
  await page.getByLabel('كود التحقق').fill(OTP);
  await page.getByRole('button', { name: 'ادخل' }).click();
  // صفحة الدخول نفسها فيها h1، فنستنى لحد ما نسيبها فعلاً
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(page.locator('main h1').first()).toBeVisible();
}

export async function patientLogin(page: Page, phone: string): Promise<void> {
  await page.goto(`${WEB}/login`);
  await page.getByLabel('رقم الواتساب').fill(phone);
  await page.getByRole('button', { name: 'ابعت الكود' }).click();
  await page.getByLabel('كود التحقق').fill(OTP);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'ادخل' }).click();
  await expect(page.getByRole('heading', { name: 'ملفي الصحي' })).toBeVisible();
}
