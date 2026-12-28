import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentStatus, PayrollRunStatus, Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from './payments.service';
import { SandboxPaymentProvider } from './providers/sandbox-payment.provider';

describe('PaymentsService (safety & security)', () => {
  let service: PaymentsService;
  let prisma: {
    payrollRun: { findFirst: jest.Mock };
    paymentTransaction: { findFirst: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    paymentBatch: { findFirst: jest.Mock };
  };
  let sandboxProvider: SandboxPaymentProvider;

  const payrollOfficer: AuthUser = {
    id: 'user-1',
    sessionId: 'session-1',
    email: 'payroll@orga.ng',
    firstName: 'Kemi',
    lastName: 'Adeyemi',
    role: Role.PAYROLL_OFFICER,
    status: UserStatus.ACTIVE,
    organisationId: 'org-a',
    organisationName: 'Org A Ltd',
    emailVerifiedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      payrollRun: { findFirst: jest.fn() },
      paymentTransaction: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
      paymentBatch: { findFirst: jest.fn() },
    };

    const configService = {
      get: (_key: string, fallback: string) => fallback,
    } as unknown as ConfigService;

    sandboxProvider = new SandboxPaymentProvider(configService);

    service = new PaymentsService(
      prisma as unknown as PrismaService,
      { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService,
      {
        decrypt: jest.fn().mockReturnValue('0123456789'),
        maskAccountNumber: (last4: string) => `••••••${last4}`,
      } as unknown as EncryptionService,
      sandboxProvider,
    );
  });

  it('rejects initiating payment for an unapproved payroll run (BR-08)', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      status: PayrollRunStatus.SUBMITTED,
      items: [],
    });

    await expect(
      service.initiatePayment(payrollOfficer, { payrollRunId: 'run-1' }, {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate payment batch creation for the same payroll run', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-2',
      status: PayrollRunStatus.APPROVED,
      paymentBatch: { id: 'batch-existing' },
      items: [{}],
    });

    await expect(
      service.initiatePayment(payrollOfficer, { payrollRunId: 'run-2' }, {}),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks retrying a SUCCESSFUL transfer (BR-13)', async () => {
    prisma.paymentTransaction.findFirst.mockResolvedValue({
      id: 'tx-1',
      status: PaymentStatus.SUCCESSFUL,
    });

    await expect(service.retryTransaction(payrollOfficer, 'tx-1', {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('blocks blind retrying a REQUIRES_INVESTIGATION transfer', async () => {
    prisma.paymentTransaction.findFirst.mockResolvedValue({
      id: 'tx-2',
      status: PaymentStatus.REQUIRES_INVESTIGATION,
    });

    await expect(service.retryTransaction(payrollOfficer, 'tx-2', {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects webhooks with invalid HMAC signature', async () => {
    await expect(
      service.handleSandboxWebhook(
        '{"paymentReference":"PF-1","status":"SUCCESSFUL"}',
        'invalid-signature',
        { paymentReference: 'PF-1', status: PaymentStatus.SUCCESSFUL },
        {},
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('verifies valid sandbox HMAC webhook signatures', () => {
    const payload = JSON.stringify({ paymentReference: 'PF-1', status: 'SUCCESSFUL' });
    const sig = sandboxProvider.signPayload(payload);
    expect(sandboxProvider.verifyWebhookSignature(payload, sig)).toBe(true);
    expect(sandboxProvider.verifyWebhookSignature(payload, 'wrong')).toBe(false);
  });

  it('computes reconciliation totals and flags variance accurately', async () => {
    prisma.paymentBatch.findFirst.mockResolvedValue({
      id: 'batch-1',
      payrollRun: { totalNet: 300000, items: [{}, {}] },
      transactions: [
        { status: PaymentStatus.SUCCESSFUL, amount: 200000 },
        { status: PaymentStatus.FAILED, amount: 100000 },
      ],
    });

    const result = await service.reconcileBatch(payrollOfficer, 'batch-1');

    expect(result.approvedTotal).toBe(300000);
    expect(result.successfulTotal).toBe(200000);
    expect(result.failedTotal).toBe(100000);
    expect(result.variance).toBe(100000);
    expect(result.isReconciled).toBe(false);
  });
});
