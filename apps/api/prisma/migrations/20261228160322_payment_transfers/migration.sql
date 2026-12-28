-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('SANDBOX', 'PAYSTACK', 'FLUTTERWAVE', 'MONNIFY');

-- CreateEnum
CREATE TYPE "PaymentBatchStatus" AS ENUM ('PENDING', 'PROCESSING', 'PARTIALLY_PAID', 'PAID', 'FAILED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'REVERSED', 'REQUIRES_INVESTIGATION');

-- CreateTable
CREATE TABLE "payment_batches" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "payroll_run_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL DEFAULT 'SANDBOX',
    "total_amount" DECIMAL(18,2) NOT NULL,
    "employee_count" INTEGER NOT NULL,
    "status" "PaymentBatchStatus" NOT NULL DEFAULT 'PENDING',
    "initiated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "payment_batch_id" UUID NOT NULL,
    "payroll_run_id" UUID NOT NULL,
    "payroll_item_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "payment_reference" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "provider_reference" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "failure_reason" TEXT,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_batches_payroll_run_id_key" ON "payment_batches"("payroll_run_id");

-- CreateIndex
CREATE INDEX "payment_batches_organisation_id_status_idx" ON "payment_batches"("organisation_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_payroll_item_id_key" ON "payment_transactions"("payroll_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_payment_reference_key" ON "payment_transactions"("payment_reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_idempotency_key_key" ON "payment_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "payment_transactions_organisation_id_status_idx" ON "payment_transactions"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "payment_transactions_payment_batch_id_status_idx" ON "payment_transactions"("payment_batch_id", "status");

-- AddForeignKey
ALTER TABLE "payment_batches" ADD CONSTRAINT "payment_batches_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_batches" ADD CONSTRAINT "payment_batches_payroll_run_id_fkey" FOREIGN KEY ("payroll_run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_batches" ADD CONSTRAINT "payment_batches_initiated_by_id_fkey" FOREIGN KEY ("initiated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payment_batch_id_fkey" FOREIGN KEY ("payment_batch_id") REFERENCES "payment_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payroll_run_id_fkey" FOREIGN KEY ("payroll_run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payroll_item_id_fkey" FOREIGN KEY ("payroll_item_id") REFERENCES "payroll_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "employee_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
