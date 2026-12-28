import { PaymentStatus } from '@prisma/client';
import { createHmac } from 'crypto';
import { PaystackPaymentProvider } from './paystack-payment.provider';

describe('PaystackPaymentProvider', () => {
  const orgSecret = 'sk_test_org_a_webhook_secret';
  const provider = new PaystackPaymentProvider();

  it('reports configured only when an organisation key is supplied', () => {
    expect(provider.isConfigured(orgSecret)).toBe(true);
    expect(provider.isConfigured(null)).toBe(false);
    expect(provider.isConfigured('')).toBe(false);
  });

  it('verifies valid HMAC-SHA512 webhook signatures with the organisation key', () => {
    const rawPayload = JSON.stringify({
      event: 'transfer.success',
      data: { reference: 'PF-PAY-202612-ABC12345' },
    });
    const validSignature = createHmac('sha512', orgSecret).update(rawPayload).digest('hex');

    expect(provider.verifyWebhookSignature(rawPayload, validSignature, orgSecret)).toBe(true);
    expect(provider.verifyWebhookSignature(rawPayload, 'invalid-signature', orgSecret)).toBe(false);
    expect(provider.verifyWebhookSignature(rawPayload, validSignature, 'sk_test_other_org')).toBe(
      false,
    );
    expect(provider.verifyWebhookSignature(rawPayload, undefined, orgSecret)).toBe(false);
  });

  it('maps Paystack transfer webhook events to PaymentStatus', () => {
    expect(provider.mapWebhookEvent('transfer.success')).toBe(PaymentStatus.SUCCESSFUL);
    expect(provider.mapWebhookEvent('transfer.failed')).toBe(PaymentStatus.FAILED);
    expect(provider.mapWebhookEvent('transfer.reversed')).toBe(PaymentStatus.REVERSED);
    expect(provider.mapWebhookEvent('charge.success')).toBeNull();
  });
});
