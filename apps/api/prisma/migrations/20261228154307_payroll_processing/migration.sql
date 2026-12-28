-- AlterTable
ALTER TABLE "payroll_items" ADD COLUMN     "adjustment_bonus" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "adjustment_deduction" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "adjustment_note" TEXT;

-- AlterTable
ALTER TABLE "payroll_runs" ADD COLUMN     "cancellation_reason" TEXT,
ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "submitted_at" TIMESTAMP(3);
