import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentProvider, PaymentStatus } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import {
  PaymentProviderAdapter,
  TransferRequest,
  TransferResult,
} from './payment-provider.interface';

/**
 * Sandbox payment provider for development and testing.
 * Never performs real bank transfers or uses live payment credentials.
 *
 * Test conventions (sandbox only):
 * - Account ending in "0000" simulates a FAILED transfer.
 * - Account ending in "9999" simulates an unknown / REQUIRES_INVESTIGATION transfer.
 * - All other valid accounts simulate a SUCCESSFUL transfer.
 */
@Injectable()
export class SandboxPaymentProvider implements PaymentProviderAdapter {
  readonly provider = PaymentProvider.SANDBOX;
  private readonly webhookSecret: string;

  constructor(private readonly configService: ConfigService) {
    this.webhookSecret = this.configService.get<string>(
      'PAYMENT_WEBHOOK_SECRET',
      'dev-sandbox-webhook-secret-change-in-prod',
    );
  }

  async initiateTransfer(request: TransferRequest): Promise<TransferResult> {
    const providerReference = `SBX-${randomUUID().slice(0, 12).toUpperCase()}`;

    if (request.accountNumber.endsWith('0000')) {
      return {
        providerReference,
        status: PaymentStatus.FAILED,
        failureReason: 'Sandbox simulated failure: destination account declined transfer.',
      };
    }

    if (request.accountNumber.endsWith('9999')) {
      return {
        providerReference,
        status: PaymentStatus.REQUIRES_INVESTIGATION,
        failureReason:
          'Sandbox simulated timeout: provider status unknown, investigate before retry.',
      };
    }

    return {
      providerReference,
      status: PaymentStatus.SUCCESSFUL,
    };
  }

  signPayload(rawPayload: string): string {
    return createHmac('sha256', this.webhookSecret).update(rawPayload).digest('hex');
  }

  verifyWebhookSignature(rawPayload: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = this.signPayload(rawPayload);
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) {
      return false;
    }
    return timingSafeEqual(sigBuf, expBuf);
  }
}
