import { describe, expect, it } from 'vitest';
import { can } from '../lib/auth';

describe('UI permissions (display only; the API enforces)', () => {
  it('hides results from technicians and reception', () => {
    expect(can.results('HOME_TECHNICIAN')).toBe(false);
    expect(can.results('RECEPTIONIST')).toBe(false);
    expect(can.results('CHEMIST')).toBe(true);
  });
  it('limits approval to chemists and admins', () => {
    expect(can.approve('BRANCH_MANAGER')).toBe(false);
    expect(can.approve('CHEMIST')).toBe(true);
  });
  it('shows revenue to managers and admins only', () => {
    expect(can.revenue('RECEPTIONIST')).toBe(false);
    expect(can.revenue('BRANCH_MANAGER')).toBe(true);
  });
});
