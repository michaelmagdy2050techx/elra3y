import { hash } from 'argon2';
import type { StaffRole } from '../../src/generated/prisma/client.js';
import type { TestApp } from './app.js';
import type { TestClient } from './app.js';

export const STAFF_PASSWORD = 'Correct-Horse-Battery-1';
let passwordHash: string | null = null;

export async function createBranch(t: TestApp, slug = 'main') {
  return t.prisma.branch.create({
    data: { name: `فرع ${slug}`, slug, address: 'عنوان', phones: [] },
  });
}

export async function createStaff(
  t: TestApp,
  role: StaffRole,
  branchIds: string[],
  overrides: { email?: string; isActive?: boolean; phone?: string } = {},
) {
  passwordHash ??= await hash(STAFF_PASSWORD);
  return t.prisma.staffUser.create({
    data: {
      email:
        overrides.email ??
        `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.local`,
      passwordHash,
      fullName: role,
      role,
      phone: overrides.phone ?? null,
      isActive: overrides.isActive ?? true,
      branches: { create: branchIds.map((branchId) => ({ branchId })) },
    },
  });
}

/** بيدخل كمريض (بالـ OTP الثابت) وبيرجع العميل بالكوكيز */
export async function loginPatient(t: TestApp, phone = '01012345678'): Promise<TestClient> {
  const c = await t.client();
  await c.post('/api/auth/patient/otp', { phone }).expect(202);
  await c
    .post('/api/auth/patient/verify', { phone, code: '123456', acceptPrivacyPolicy: true })
    .expect(200);
  return c;
}

export async function loginStaff(t: TestApp, email: string): Promise<TestClient> {
  const c = await t.client();
  const res = await c
    .post('/api/auth/staff/login', { email, password: STAFF_PASSWORD })
    .expect(200);
  await c
    .post('/api/auth/staff/verify', {
      challengeId: (res.body as { challengeId: string }).challengeId,
      code: '123456',
    })
    .expect(200);
  return c;
}
