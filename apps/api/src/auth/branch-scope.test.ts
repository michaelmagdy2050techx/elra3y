import { describe, expect, it } from 'vitest';
import type { AuthenticatedStaff } from './auth.types.js';
import { assertBranchAccess, branchScope, canAccessBranch } from './branch-scope.js';

const staff = (role: AuthenticatedStaff['role'], branchIds: string[]): AuthenticatedStaff => ({
  kind: 'staff',
  staffId: 's1',
  role,
  branchIds,
  sessionId: 'x',
});

describe('branchScope', () => {
  it('does not filter for admins', () => {
    expect(branchScope(staff('ADMIN', []))).toEqual({});
  });

  it('limits other roles to their branches', () => {
    expect(branchScope(staff('BRANCH_MANAGER', ['b1', 'b2']))).toEqual({
      branchId: { in: ['b1', 'b2'] },
    });
    expect(branchScope(staff('RECEPTIONIST', []))).toEqual({ branchId: { in: [] } });
  });

  it('checks access to a specific branch', () => {
    expect(canAccessBranch(staff('ADMIN', []), 'b9')).toBe(true);
    expect(canAccessBranch(staff('CHEMIST', ['b1']), 'b1')).toBe(true);
    expect(() => assertBranchAccess(staff('CHEMIST', ['b1']), 'b2')).toThrow();
  });
});
