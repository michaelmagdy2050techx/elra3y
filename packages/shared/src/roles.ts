export const STAFF_ROLES = [
  'RECEPTIONIST',
  'HOME_TECHNICIAN',
  'CHEMIST',
  'BRANCH_MANAGER',
  'ADMIN',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
