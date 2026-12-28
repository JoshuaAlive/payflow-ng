import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PaymentProvider, PaymentStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import {
  PaymentProviderAdapter,
  TransferRequest,
  TransferResult,
} from './payment-provider.interface';

export interface BankOption {
  name: string;
  code: string;
  slug: string;
}

export interface ResolvedBankAccount {
  accountNumber: string;
  accountName: string;
  bankCode: string;
}

interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

/**
 * Multi-tenant Paystack adapter.
 * Strictly uses each organisation's own encrypted Paystack secret key
 * so every company pays staff from its own Paystack balance.
 */
@Injectable()
export class PaystackPaymentProvider implements PaymentProviderAdapter {
  readonly provider = PaymentProvider.PAYSTACK;
  private readonly logger = new Logger(PaystackPaymentProvider.name);
  private readonly baseUrl = 'https://api.paystack.co';

  isConfigured(secretKey?: string | null): boolean {
    const key = secretKey?.trim();
    return Boolean(key && key.length > 0);
  }

  private resolveKey(secretKey?: string | null): string {
    const key = secretKey?.trim();
    if (!key) {
      throw new BadRequestException(
        'Paystack secret key is not configured for this organisation. Connect your Paystack account in Organisation Settings.',
      );
    }
    return key;
  }

  private getAuthHeader(secretKeyOverride?: string | null): string {
    return `Bearer ${this.resolveKey(secretKeyOverride)}`;
  }

  async listBanks(secretKeyOverride?: string | null): Promise<BankOption[]> {
    const response = await fetch(`${this.baseUrl}/bank?country=nigeria&perPage=100`, {
      headers: { Authorization: this.getAuthHeader(secretKeyOverride) },
    });

    const body = (await response.json()) as PaystackApiResponse<
      Array<{ name: string; code: string; slug: string; active: boolean }>
    >;

    if (!response.ok || !body.status) {
      throw new BadRequestException(body.message || 'Unable to retrieve bank list from Paystack');
    }

    return body.data
      .filter((b) => b.active !== false)
      .map((b) => ({ name: b.name, code: b.code, slug: b.slug }));
  }

  async resolveAccount(
    accountNumber: string,
    bankCode: string,
    secretKeyOverride?: string | null,
  ): Promise<ResolvedBankAccount> {
    if (!/^\d{10}$/.test(accountNumber)) {
      throw new BadRequestException('Account number must be exactly 10 digits');
    }

    const url = `${this.baseUrl}/bank/resolve?account_number=${encodeURIComponent(
      accountNumber,
    )}&bank_code=${encodeURIComponent(bankCode)}`;

    const response = await fetch(url, {
      headers: { Authorization: this.getAuthHeader(secretKeyOverride) },
    });

    const body = (await response.json()) as PaystackApiResponse<{
      account_number: string;
      account_name: string;
    }>;

    if (!response.ok || !body.status) {
      throw new BadRequestException(
        body.message || 'Unable to verify bank account details with Paystack',
      );
    }

    return {
      accountNumber: body.data.account_number,
      accountName: body.data.account_name,
      bankCode,
    };
  }

  async initiateTransfer(
    request: TransferRequest,
    secretKeyOverride?: string | null,
  ): Promise<TransferResult> {
    try {
      const authHeader = this.getAuthHeader(secretKeyOverride);
      const recipientRes = await fetch(`${this.baseUrl}/transferrecipient`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'nuban',
          name: request.accountName,
          account_number: request.accountNumber,
          bank_code: request.bankCode,
          currency: request.currency || 'NGN',
        }),
      });

      const recipientBody = (await recipientRes.json()) as PaystackApiResponse<{
        recipient_code: string;
      }>;

      if (!recipientRes.ok || !recipientBody.status) {
        return {
          providerReference: '',
          status: PaymentStatus.FAILED,
          failureReason: recipientBody.message || 'Failed to create Paystack transfer recipient',
        };
      }

      const amountKobo = Math.round(request.amount * 100);
      const transferRes = await fetch(`${this.baseUrl}/transfer`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: 'balance',
          amount: amountKobo,
          recipient: recipientBody.data.recipient_code,
          reason: request.narration,
          reference: request.paymentReference,
        }),
      });

      const transferBody = (await transferRes.json()) as PaystackApiResponse<{
        transfer_code: string;
        reference: string;
        status: string;
      }>;

      if (!transferRes.ok || !transferBody.status) {
        return {
          providerReference: '',
          status: PaymentStatus.FAILED,
          failureReason: transferBody.message || 'Paystack rejected transfer initiation',
        };
      }

      const mappedStatus = this.mapPaystackStatus(transferBody.data.status);
      return {
        providerReference: transferBody.data.transfer_code || transferBody.data.reference,
        status: mappedStatus,
      };
    } catch (error) {
      this.logger.error(
        `Paystack transfer request error for ref ${request.paymentReference}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        providerReference: '',
        status: PaymentStatus.REQUIRES_INVESTIGATION,
        failureReason:
          'Network or provider timeout while initiating transfer. Investigate status before retrying.',
      };
    }
  }

  verifyWebhookSignature(
    rawPayload: string,
    signature: string | undefined,
    secretKey?: string | null,
  ): boolean {
    const key = secretKey?.trim();
    if (!key || !signature) return false;
    const expected = createHmac('sha512', key).update(rawPayload).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) {
      return false;
    }
    return timingSafeEqual(sigBuf, expBuf);
  }

  mapWebhookEvent(event: string): PaymentStatus | null {
    switch (event) {
      case 'transfer.success':
        return PaymentStatus.SUCCESSFUL;
      case 'transfer.failed':
        return PaymentStatus.FAILED;
      case 'transfer.reversed':
        return PaymentStatus.REVERSED;
      default:
        return null;
    }
  }

  private mapPaystackStatus(status: string): PaymentStatus {
    switch (status?.toLowerCase()) {
      case 'success':
        return PaymentStatus.SUCCESSFUL;
      case 'failed':
        return PaymentStatus.FAILED;
      case 'reversed':
        return PaymentStatus.REVERSED;
      default:
        return PaymentStatus.PROCESSING;
    }
  }
}
