-- AlterEnum
ALTER TYPE "MessageStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "MessageLog" ADD COLUMN     "scheduledFor" TIMESTAMP(3);
