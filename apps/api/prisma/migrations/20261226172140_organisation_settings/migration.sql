-- CreateEnum
CREATE TYPE "PayrollFrequency" AS ENUM ('MONTHLY', 'BIWEEKLY', 'WEEKLY');

-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "default_pay_day" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "logo_url" TEXT,
ADD COLUMN     "payroll_frequency" "PayrollFrequency" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "registration_number" TEXT;
