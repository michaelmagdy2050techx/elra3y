import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** أكواد متسلسلة (كود المريض P-000123، كود الحجز RS-26-000123). الزيادة atomic في Postgres. */
@Injectable()
export class CodeSequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(scope: string, year: number, tx?: Prisma.TransactionClient): Promise<number> {
    const row = await (tx ?? this.prisma).codeSequence.upsert({
      where: { scope_year: { scope, year } },
      create: { scope, year, value: 1 },
      update: { value: { increment: 1 } },
    });
    return row.value;
  }

  async nextPatientCode(tx?: Prisma.TransactionClient): Promise<string> {
    return `P-${String(await this.next('patient', 0, tx)).padStart(6, '0')}`;
  }
}
