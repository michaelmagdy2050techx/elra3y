/**
 * إنشاء أول أدمن في الإنتاج (مفيش seed في الإنتاج):
 *   ADMIN_PASSWORD='...' node dist/cli/create-admin.js --email you@lab.com --name "اسمك" --phone 01012345678
 * الباسورد بيتقري من متغير بيئة عشان ميتسجلش في history الـ shell.
 */
import 'reflect-metadata';
import { parseArgs } from 'node:util';
import { egyptianMobileSchema, staffCreateSchema } from '@alraei/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import { PrismaClient } from '../generated/prisma/client.js';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      phone: { type: 'string' },
    },
  });
  const input = staffCreateSchema.safeParse({
    email: values.email,
    fullName: values.name,
    phone: values.phone ? egyptianMobileSchema.parse(values.phone) : null,
    role: 'ADMIN',
    password: process.env['ADMIN_PASSWORD'],
  });
  if (!input.success) {
    console.error('Invalid input:');
    for (const i of input.error.issues) console.error(`  - ${i.path.join('.')}: ${i.message}`);
    console.error(
      'Usage: ADMIN_PASSWORD=... node dist/cli/create-admin.js --email E --name N --phone P',
    );
    process.exit(1);
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] }),
  });
  try {
    const branches = await prisma.branch.findMany({ select: { id: true } });
    const admin = await prisma.staffUser.create({
      data: {
        email: input.data.email,
        fullName: input.data.fullName,
        phone: input.data.phone ?? null,
        role: 'ADMIN',
        passwordHash: await hash(input.data.password),
        branches: { create: branches.map((b) => ({ branchId: b.id })) },
      },
    });
    await prisma.auditLog.create({
      data: {
        actorType: 'SYSTEM',
        action: 'staff.create_admin_cli',
        entityType: 'StaffUser',
        entityId: admin.id,
      },
    });
    console.log(`✔ Admin created: ${admin.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
