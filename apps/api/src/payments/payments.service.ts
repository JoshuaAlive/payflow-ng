import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  PaymentBatchStatus,
  PaymentProvider,
  PaymentStatus,
  PayrollRunStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { InitiatePaymentDto, PaymentWebhookDto } from './dto/payments.dto';
import { SandboxPaymentProvider } from './providers/sandbox-payment.provider';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly encryptionService: EncryptionService,
    private readonly sandboxProvider: SandboxPaymentProvider,
  ) {}

  async listBatches(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const batches = await this.prisma.paymentBatch.findMany({
      where: { organisationId: orgId },
      include: {
        payrollRun: {
          select: {
            id: true,
            status: true,
            payrollPeriod: { select: { id: true, name: true, payDate: true } },
          },
        },
        initiatedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return batches.map((b) => ({
      ...b,
      totalAmount: Number(b.totalAmount),
    }));
  }

  async getBatch(actor: AuthUser, batchId: string) {
    const orgId = this.requireOrganisationId(actor);
    const batch = await this.prisma.paymentBatch.findFirst({
      where: { id: batchId, organisationId: orgId },
      include: {
        payrollRun: {
          select: {
            id: true,
            status: true,
            totalNet: true,
            payrollPeriod: { select: { id: true, name: true, payDate: true } },
          },
        },
        initiatedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        transactions: {
          include: {
            employee: {
              select: { id: true, employeeNumber: true, firstName: true, lastName: true },
            },
            bankAccount: {
              select: {
                id: true,
                bankName: true,
                bankCode: true,
                accountName: true,
                accountNumberLast4: true,
              },
            },
          },
          orderBy: { employee: { employeeNumber: 'asc' } },
        },
      },
    });

    if (!batch) {
      throw new NotFoundException('Payment batch not found in this organisation');
    }

    return {
      ...batch,
      totalAmount: Number(batch.totalAmount),
      payrollRun: {
        ...batch.payrollRun,
        totalNet: Number(batch.payrollRun.totalNet),
      },
      transactions: batch.transactions.map((tx) => ({
        ...tx,
        amount: Number(tx.amount),
        bankAccount: {
          ...tx.bankAccount,
          maskedAccountNumber: this.encryptionService.maskAccountNumber(
            tx.bankAccount.accountNumberLast4,
          ),
        },
      })),
    };
  }

  async initiatePayment(actor: AuthUser, dto: InitiatePaymentDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const provider = dto.provider ?? PaymentProvider.SANDBOX;

    if (provider !== PaymentProvider.SANDBOX) {
      throw new BadRequestException(
        'Only SANDBOX provider is enabled in this environment. Confirm provider approval before enabling live payouts.',
      );
    }

    const run = await this.prisma.payrollRun.findFirst({
      where: { id: dto.payrollRunId, organisationId: orgId },
      include: {
        organisation: { select: { currency: true } },
        payrollPeriod: { select: { name: true } },
        paymentBatch: { select: { id: true } },
        items: {
          include: {
            employee: {
              include: {
                bankAccounts: {
                  where: { isActive: true, isPrimary: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (run.status !== PayrollRunStatus.APPROVED) {
      throw new BadRequestException(
        `Only approved payroll runs can initiate payment (BR-08). Current status: ${run.status}.`,
      );
    }

    if (run.paymentBatch) {
      throw new ConflictException('A payment batch has already been created for this payroll run.');
    }

    if (run.items.length === 0) {
      throw new BadRequestException('Approved payroll run contains no payable items.');
    }

    const missingBank = run.items.filter((item) => item.employee.bankAccounts.length === 0);
    if (missingBank.length > 0) {
      const names = missingBank
        .map((i) => `${i.employee.employeeNumber} (${i.employee.firstName} ${i.employee.lastName})`)
        .join(', ');
      throw new BadRequestException(
        `Cannot initiate payment. Missing primary bank account for: ${names}`,
      );
    }

    const batch = await this.prisma.$transaction(async (tx) => {
      const createdBatch = await tx.paymentBatch.create({
        data: {
          organisationId: orgId,
          payrollRunId: run.id,
          provider,
          totalAmount: run.totalNet,
          employeeCount: run.items.length,
          status: PaymentBatchStatus.PROCESSING,
          initiatedById: actor.id,
        },
      });

      for (const item of run.items) {
        const bank = item.employee.bankAccounts[0];
        const paymentReference = this.generatePaymentReference();
        const idempotencyKey = `payflow:${run.id}:${item.id}`;

        await tx.paymentTransaction.create({
          data: {
            organisationId: orgId,
            paymentBatchId: createdBatch.id,
            payrollRunId: run.id,
            payrollItemId: item.id,
            employeeId: item.employeeId,
            bankAccountId: bank.id,
            amount: item.netSalary,
            paymentReference,
            idempotencyKey,
            status: PaymentStatus.PROCESSING,
          },
        });
      }

      await tx.payrollRun.update({
        where: { id: run.id },
        data: { status: PayrollRunStatus.PAYMENT_PROCESSING },
      });

      return createdBatch;
    });

    // Dispatch individual transfers via provider adapter
    const transactions = await this.prisma.paymentTransaction.findMany({
      where: { paymentBatchId: batch.id },
      include: { bankAccount: true },
    });

    for (const txRecord of transactions) {
      const decryptedAccountNumber = this.encryptionService.decrypt(
        txRecord.bankAccount.accountNumberEncrypted,
      );

      const result = await this.sandboxProvider.initiateTransfer({
        paymentReference: txRecord.paymentReference,
        idempotencyKey: txRecord.idempotencyKey,
        amount: Number(txRecord.amount),
        currency: run.organisation.currency,
        bankCode: txRecord.bankAccount.bankCode,
        accountNumber: decryptedAccountNumber,
        accountName: txRecord.bankAccount.accountName,
        narration: `PayFlow Salary - ${run.payrollPeriod.name}`,
      });

      await this.prisma.paymentTransaction.update({
        where: { id: txRecord.id },
        data: {
          providerReference: result.providerReference,
          status: result.status,
          failureReason: result.failureReason ?? null,
          paidAt: result.status === PaymentStatus.SUCCESSFUL ? new Date() : null,
        },
      });
    }

    await this.syncBatchAndRunStatus(batch.id, run.id);

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYMENT_BATCH_INITIATED',
      resourceType: 'PaymentBatch',
      resourceId: batch.id,
      newValues: {
        payrollRunId: run.id,
        provider,
        employeeCount: run.items.length,
        totalAmount: Number(run.totalNet),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getBatch(actor, batch.id);
  }

  async retryTransaction(actor: AuthUser, transactionId: string, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const txRecord = await this.prisma.paymentTransaction.findFirst({
      where: { id: transactionId, organisationId: orgId },
      include: {
        bankAccount: true,
        organisation: { select: { currency: true } },
        payrollRun: { include: { payrollPeriod: { select: { name: true } } } },
      },
    });

    if (!txRecord) {
      throw new NotFoundException('Payment transaction not found in this organisation');
    }

    if (txRecord.status === PaymentStatus.SUCCESSFUL) {
      throw new BadRequestException(
        'Successful transfers cannot be retried as new payments (BR-13).',
      );
    }

    if (txRecord.status === PaymentStatus.REQUIRES_INVESTIGATION) {
      throw new BadRequestException(
        'Unknown transaction status requires investigation before retrying.',
      );
    }

    if (txRecord.status !== PaymentStatus.FAILED) {
      throw new BadRequestException(
        `Only FAILED transactions can be retried. Current status: ${txRecord.status}.`,
      );
    }

    const decryptedAccountNumber = this.encryptionService.decrypt(
      txRecord.bankAccount.accountNumberEncrypted,
    );

    const retryIdempotencyKey = `${txRecord.idempotencyKey}:retry:${txRecord.retryCount + 1}`;
    const result = await this.sandboxProvider.initiateTransfer({
      paymentReference: txRecord.paymentReference,
      idempotencyKey: retryIdempotencyKey,
      amount: Number(txRecord.amount),
      currency: txRecord.organisation.currency,
      bankCode: txRecord.bankAccount.bankCode,
      accountNumber: decryptedAccountNumber,
      accountName: txRecord.bankAccount.accountName,
      narration: `PayFlow Salary Retry - ${txRecord.payrollRun.payrollPeriod.name}`,
    });

    await this.prisma.paymentTransaction.update({
      where: { id: txRecord.id },
      data: {
        providerReference: result.providerReference,
        status: result.status,
        failureReason: result.failureReason ?? null,
        retryCount: { increment: 1 },
        paidAt: result.status === PaymentStatus.SUCCESSFUL ? new Date() : null,
      },
    });

    await this.syncBatchAndRunStatus(txRecord.paymentBatchId, txRecord.payrollRunId);

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYMENT_TRANSACTION_RETRIED',
      resourceType: 'PaymentTransaction',
      resourceId: txRecord.id,
      previousValues: { status: txRecord.status, retryCount: txRecord.retryCount },
      newValues: { status: result.status, retryCount: txRecord.retryCount + 1 },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getBatch(actor, txRecord.paymentBatchId);
  }

  async handleSandboxWebhook(
    rawPayload: string,
    signature: string | undefined,
    dto: PaymentWebhookDto,
    meta: RequestMetadata,
  ) {
    const valid = this.sandboxProvider.verifyWebhookSignature(rawPayload, signature);
    if (!valid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const txRecord = await this.prisma.paymentTransaction.findUnique({
      where: { paymentReference: dto.paymentReference },
    });

    if (!txRecord) {
      throw new NotFoundException('Payment transaction not found for reference');
    }

    if (txRecord.status === PaymentStatus.SUCCESSFUL && dto.status === PaymentStatus.SUCCESSFUL) {
      return { received: true, duplicate: true };
    }

    await this.prisma.paymentTransaction.update({
      where: { id: txRecord.id },
      data: {
        status: dto.status,
        providerReference: dto.providerReference ?? txRecord.providerReference,
        failureReason: dto.failureReason ?? txRecord.failureReason,
        paidAt:
          dto.status === PaymentStatus.SUCCESSFUL
            ? (txRecord.paidAt ?? new Date())
            : txRecord.paidAt,
      },
    });

    await this.syncBatchAndRunStatus(txRecord.paymentBatchId, txRecord.payrollRunId);

    await this.auditService.record({
      organisationId: txRecord.organisationId,
      action: 'PAYMENT_WEBHOOK_PROCESSED',
      resourceType: 'PaymentTransaction',
      resourceId: txRecord.id,
      previousValues: { status: txRecord.status },
      newValues: { status: dto.status, providerReference: dto.providerReference },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { received: true, status: dto.status };
  }

  async reconcileBatch(actor: AuthUser, batchId: string) {
    const orgId = this.requireOrganisationId(actor);
    const batch = await this.prisma.paymentBatch.findFirst({
      where: { id: batchId, organisationId: orgId },
      include: {
        payrollRun: {
          include: { items: true },
        },
        transactions: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Payment batch not found in this organisation');
    }

    const approvedTotal = Number(batch.payrollRun.totalNet);
    const successfulTotal = batch.transactions
      .filter((t) => t.status === PaymentStatus.SUCCESSFUL)
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const failedTotal = batch.transactions
      .filter((t) => t.status === PaymentStatus.FAILED)
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const investigationTotal = batch.transactions
      .filter((t) => t.status === PaymentStatus.REQUIRES_INVESTIGATION)
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const pendingTotal = batch.transactions
      .filter((t) => t.status === PaymentStatus.PENDING || t.status === PaymentStatus.PROCESSING)
      .reduce((sum, t) => sum + Number(t.amount), 0);

    const variance = Number((approvedTotal - successfulTotal).toFixed(2));
    const isReconciled =
      variance === 0 && batch.transactions.length === batch.payrollRun.items.length;

    return {
      batchId: batch.id,
      approvedItemCount: batch.payrollRun.items.length,
      transactionCount: batch.transactions.length,
      approvedTotal,
      successfulTotal: Number(successfulTotal.toFixed(2)),
      failedTotal: Number(failedTotal.toFixed(2)),
      investigationTotal: Number(investigationTotal.toFixed(2)),
      pendingTotal: Number(pendingTotal.toFixed(2)),
      variance,
      isReconciled,
    };
  }

  private async syncBatchAndRunStatus(batchId: string, payrollRunId: string): Promise<void> {
    const transactions = await this.prisma.paymentTransaction.findMany({
      where: { paymentBatchId: batchId },
      select: { status: true },
    });

    const total = transactions.length;
    const successCount = transactions.filter((t) => t.status === PaymentStatus.SUCCESSFUL).length;
    const failedCount = transactions.filter((t) => t.status === PaymentStatus.FAILED).length;
    const processingCount = transactions.filter(
      (t) =>
        t.status === PaymentStatus.PENDING ||
        t.status === PaymentStatus.PROCESSING ||
        t.status === PaymentStatus.REQUIRES_INVESTIGATION,
    ).length;

    let batchStatus: PaymentBatchStatus;
    let runStatus: PayrollRunStatus;

    if (total > 0 && successCount === total) {
      batchStatus = PaymentBatchStatus.PAID;
      runStatus = PayrollRunStatus.PAID;
    } else if (successCount > 0) {
      batchStatus = PaymentBatchStatus.PARTIALLY_PAID;
      runStatus = PayrollRunStatus.PARTIALLY_PAID;
    } else if (processingCount > 0) {
      batchStatus = PaymentBatchStatus.PROCESSING;
      runStatus = PayrollRunStatus.PAYMENT_PROCESSING;
    } else if (failedCount > 0) {
      batchStatus = PaymentBatchStatus.FAILED;
      runStatus = PayrollRunStatus.PARTIALLY_PAID;
    } else {
      batchStatus = PaymentBatchStatus.PENDING;
      runStatus = PayrollRunStatus.PAYMENT_PROCESSING;
    }

    await this.prisma.$transaction([
      this.prisma.paymentBatch.update({
        where: { id: batchId },
        data: { status: batchStatus },
      }),
      this.prisma.payrollRun.update({
        where: { id: payrollRunId },
        data: { status: runStatus },
      }),
    ]);
  }

  private generatePaymentReference(): string {
    const datePart = new Date().toISOString().slice(0, 7).replace('-', '');
    const suffix = randomBytes(4).toString('hex').toUpperCase();
    return `PF-PAY-${datePart}-${suffix}`;
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
