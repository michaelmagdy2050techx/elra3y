import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { DeletionMode } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EncryptedFileService } from '../storage/encrypted-file.service.js';

/**
 * حذف بيانات مريض. الأدمن بيختار:
 * - ANONYMIZE: بيشيل كل البيانات الشخصية (الرقم، والأسامي، والعناوين، وتاريخ الميلاد) وبيوقف الحساب،
 *   والنتايج بتفضل من غير ما تتربط بشخص (لو القانون بيطلب الاحتفاظ بيها).
 * - HARD_DELETE: بيمسح الحساب وكل حاجة مربوطة بيه، ومنها ملفات النتايج المشفرة.
 * في الحالتين سجل المراجعة بيفضل (من غير بيانات شخصية).
 */
@Injectable()
export class PatientDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: EncryptedFileService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async delete(accountId: string, mode: DeletionMode, staffId: string, meta: RequestMeta) {
    const account = await this.prisma.patientAccount.findUnique({ where: { id: accountId } });
    if (!account) throw AppError.notFound();
    await this.sessions.revokeAll('patient', accountId);

    if (mode === 'ANONYMIZE') {
      await this.prisma.$transaction(async (tx) => {
        await tx.patientAccount.update({
          where: { id: accountId },
          data: { phone: null, anonymizedAt: new Date() },
        });
        await tx.patientProfile.updateMany({
          where: { accountId },
          data: { fullName: 'مريض محذوف', birthDate: null, isActive: false },
        });
        await tx.booking.updateMany({
          where: { accountId },
          data: { address: null, addressNotes: null, notes: null },
        });
        // رسايل الـ OTP بتتبعت قبل ما الحساب يتعمل (من غير accountId)، فبنمسحها برقم الموبايل كمان
        await tx.messageLog.updateMany({
          where: { OR: [{ accountId }, ...(account.phone ? [{ to: account.phone }] : [])] },
          data: { to: 'deleted', variables: {} },
        });
        await tx.otpChallenge.deleteMany({ where: { target: account.phone ?? '' } });
        await tx.testimonial.deleteMany({ where: { accountId } });
        await tx.resultAccessLink.updateMany({
          where: { report: { booking: { accountId } } },
          data: { revokedAt: new Date() },
        });
      });
    } else {
      const reports = await this.prisma.resultReport.findMany({
        where: { booking: { accountId } },
        select: { pdfFileId: true },
      });
      await this.prisma.$transaction(async (tx) => {
        await tx.messageLog.deleteMany({
          where: { OR: [{ accountId }, ...(account.phone ? [{ to: account.phone }] : [])] },
        });
        await tx.testimonial.deleteMany({ where: { accountId } });
        await tx.dataRequest.updateMany({ where: { accountId }, data: { accountId: null } });
        if (account.phone) await tx.otpChallenge.deleteMany({ where: { target: account.phone } });
        // الحجوزات والنتايج والقيم والموافقات بتتمسح معاه (onDelete: Cascade)
        await tx.patientAccount.delete({ where: { id: accountId } });
      });
      for (const r of reports) {
        if (r.pdfFileId) await this.files.remove(r.pdfFileId).catch(() => undefined);
      }
    }

    await this.audit.record({
      actorType: 'STAFF',
      actorId: staffId,
      action: mode === 'ANONYMIZE' ? 'patient.anonymize' : 'patient.hard_delete',
      entityType: 'PatientAccount',
      entityId: accountId,
      meta,
    });
  }
}
