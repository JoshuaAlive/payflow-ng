-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "payment_provider" "PaymentProvider" NOT NULL DEFAULT 'SANDBOX',
ADD COLUMN     "paystack_key_last4" TEXT,
ADD COLUMN     "paystack_secret_key_encrypted" TEXT;
