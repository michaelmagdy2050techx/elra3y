import { AppError } from '../common/app-error.js';
import type { AuthenticatedStaff } from './auth.types.js';

/**
 * فلتر الفروع لأي query: الأدمن يشوف كل الفروع، وأي موظف تاني يشوف فروعه بس.
 * الاستخدام: prisma.booking.findMany({ where: { ...branchScope(staff), ... } })
 */
export function branchScope(staff: AuthenticatedStaff): { branchId?: { in: string[] } } {
  return staff.role === 'ADMIN' ? {} : { branchId: { in: staff.branchIds } };
}

export function canAccessBranch(staff: AuthenticatedStaff, branchId: string): boolean {
  return staff.role === 'ADMIN' || staff.branchIds.includes(branchId);
}

/** لو الموظف مش تبع الفرع ده، بنرجع 404 (مش 403) عشان منأكدش إن الحاجة موجودة أصلاً */
export function assertBranchAccess(staff: AuthenticatedStaff, branchId: string): void {
  if (!canAccessBranch(staff, branchId)) throw AppError.notFound();
}
