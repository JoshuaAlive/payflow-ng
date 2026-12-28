import { PaymentProvider, PaymentStatus } from '@prisma/client';

export interface TransferRequest {
  paymentReference: string;
  idempotencyKey: string;
  amount: number;
  currency: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  narration: string;
}

export interface TransferResult {
  providerReference: string;
  status: PaymentStatus;
  failureReason?: string;
}

/**
 * Adapter interface implemented by each approved payment provider
 * (Sandbox in development; Paystack, Flutterwave, or Monnify for production).
 */
export interface PaymentProviderAdapter {
  readonly provider: PaymentProvider;
  initiateTransfer(request: TransferRequest): Promise<TransferResult>;
  verifyWebhookSignature(rawPayload: string, signature: string | undefined): boolean;
}
