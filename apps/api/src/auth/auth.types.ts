import type { StaffRole } from '../generated/prisma/client.js';

export type AuthKind = 'patient' | 'staff';

export interface AuthenticatedPatient {
  kind: 'patient';
  accountId: string;
  sessionId: string;
}

export interface AuthenticatedStaff {
  kind: 'staff';
  staffId: string;
  role: StaffRole;
  branchIds: string[];
  sessionId: string;
}

export type Authenticated = AuthenticatedPatient | AuthenticatedStaff;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: Authenticated;
    }
  }
}
