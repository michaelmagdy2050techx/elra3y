import { Controller, Get } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthenticatedStaff } from '../src/auth/auth.types.js';
import { branchScope } from '../src/auth/branch-scope.js';
import { CurrentStaff, PatientAuth, Roles } from '../src/auth/guards.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, type TestApp } from './helpers/app.js';
import { createBranch, createStaff, loginPatient, loginStaff } from './helpers/fixtures.js';

/** endpoints تجريبية للاختبار بس، عشان نتأكد إن الـ guards بتشتغل صح */
@Controller('test-rbac')
class RbacProbeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('chemist-only')
  @Roles('CHEMIST', 'ADMIN')
  chemistOnly() {
    return { ok: true };
  }

  @Get('any-staff')
  @Roles()
  anyStaff() {
    return { ok: true };
  }

  @Get('patient-only')
  @PatientAuth()
  patientOnly() {
    return { ok: true };
  }

  @Get('branches')
  @Roles()
  async branches(@CurrentStaff() staff: AuthenticatedStaff) {
    const rows = await this.prisma.branchHours.findMany({ where: branchScope(staff) });
    return rows.map((r) => r.branchId).sort();
  }
}

describe('Role-based access control', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ controllers: [RbacProbeController] });
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it('rejects anonymous requests', async () => {
    const c = await t.client();
    await c.get('/api/test-rbac/any-staff').expect(401);
    await c.get('/api/test-rbac/patient-only').expect(401);
  });

  it('enforces roles on the server, not just in the UI', async () => {
    const b = await createBranch(t);
    const tech = await loginStaff(t, (await createStaff(t, 'HOME_TECHNICIAN', [b.id])).email);
    const chemist = await loginStaff(t, (await createStaff(t, 'CHEMIST', [b.id])).email);
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);

    const res = await tech.get('/api/test-rbac/chemist-only').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await tech.get('/api/test-rbac/any-staff').expect(200);
    await chemist.get('/api/test-rbac/chemist-only').expect(200);
    await admin.get('/api/test-rbac/chemist-only').expect(200);
  });

  it('does not let a patient session reach staff endpoints, or the reverse', async () => {
    const patient = await loginPatient(t);
    await patient.get('/api/test-rbac/any-staff').expect(401);
    await patient.get('/api/test-rbac/patient-only').expect(200);

    const staff = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);
    await staff.get('/api/test-rbac/patient-only').expect(401);
  });

  it('applies a role change on the next request', async () => {
    const b = await createBranch(t);
    const user = await createStaff(t, 'CHEMIST', [b.id]);
    const c = await loginStaff(t, user.email);
    await c.get('/api/test-rbac/chemist-only').expect(200);
    await t.prisma.staffUser.update({ where: { id: user.id }, data: { role: 'RECEPTIONIST' } });
    await c.get('/api/test-rbac/chemist-only').expect(403);
  });

  it('scopes queries to the staff member branches', async () => {
    const b1 = await createBranch(t, 'b1');
    const b2 = await createBranch(t, 'b2');
    for (const b of [b1, b2]) {
      await t.prisma.branchHours.create({
        data: {
          branchId: b.id,
          weekday: 0,
          opensAt: '08:00',
          closesAt: '20:00',
          capacityPerHour: 1,
        },
      });
    }
    const manager = await loginStaff(t, (await createStaff(t, 'BRANCH_MANAGER', [b1.id])).email);
    const admin = await loginStaff(t, (await createStaff(t, 'ADMIN', [])).email);

    expect((await manager.get('/api/test-rbac/branches').expect(200)).body).toEqual([b1.id]);
    expect((await admin.get('/api/test-rbac/branches').expect(200)).body).toEqual(
      [b1.id, b2.id].sort(),
    );
  });

  it('rejects a forged access token', async () => {
    const c = await t.client();
    c.agent.jar.setCookie(
      'rs_st_at=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4Iiwic2lkIjoieSJ9.invalid; Path=/',
      '127.0.0.1',
      '/',
    );
    await c.get('/api/test-rbac/any-staff').expect(401);
  });
});
