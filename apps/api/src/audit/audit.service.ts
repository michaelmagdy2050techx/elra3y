import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { RequestMeta } from '../common/request-meta.js';
import type { ActorType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  meta?: RequestMeta;
  metadata?: Prisma.InputJsonValue;
}

/** سجل المراجعة: مين عمل إيه، إمتى، ومن أنهي IP */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          actorType: entry.actorType,
          actorId: entry.actorId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          ip: entry.meta?.ip ?? null,
          userAgent: entry.meta?.userAgent ?? null,
          metadata: entry.metadata,
        },
      });
    } catch (err) {
      // جوه transaction لازم الخطأ يطلع عشان العملية كلها تتلغي
      if (tx) throw err;
      this.logger.error(`Failed to write audit entry ${entry.action}`, err as Error);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
