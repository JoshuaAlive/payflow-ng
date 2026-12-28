import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ApprovalDecision, PayrollRunStatus, Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { PayrollCalculatorService } from './payroll-calculator.service';
import { PayrollService } from './payroll.service';

describe('PayrollService (approval workflow)', () => {
  let service: PayrollService;
  let prisma: {
    payrollRun: { findFirst: jest.Mock; update: jest.Mock };
    payrollApproval: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };

  const preparer: AuthUser = {
    id: 'user-preparer',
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

  const approver: AuthUser = {
    ...preparer,
    id: 'user-approver',
    email: 'manager@orga.ng',
    firstName: 'Tunde',
    lastName: 'Bello',
    role: Role.MANAGER_APPROVER,
  };

  beforeEach(() => {
    prisma = {
      payrollRun: { findFirst: jest.fn(), update: jest.fn() },
      payrollApproval: { create: jest.fn() },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new PayrollService(
      prisma as unknown as PrismaService,
      new PayrollCalculatorService(),
      auditService as unknown as AuditService,
    );
  });

  it('blocks the payroll preparer from approving their own payroll (BR-09)', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organisationId: 'org-a',
      preparedById: preparer.id,
      status: PayrollRunStatus.SUBMITTED,
    });

    await expect(service.approveRun(preparer, 'run-1', {}, {})).rejects.toThrow(ForbiddenException);
  });

  it('blocks approving a payroll run that is not submitted', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-2',
      organisationId: 'org-a',
      preparedById: preparer.id,
      status: PayrollRunStatus.DRAFT,
    });

    await expect(service.approveRun(approver, 'run-2', {}, {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('approves a submitted run, records history, and logs audit event', async () => {
    prisma.payrollRun.findFirst
      .mockResolvedValueOnce({
        id: 'run-3',
        organisationId: 'org-a',
        preparedById: preparer.id,
        status: PayrollRunStatus.SUBMITTED,
        totalNet: 500000,
      })
      .mockResolvedValueOnce({
        id: 'run-3',
        status: PayrollRunStatus.APPROVED,
        totalGross: 600000,
        totalTax: 60000,
        totalEmployeePension: 40000,
        totalEmployerPension: 50000,
        totalOtherDeductions: 0,
        totalDeductions: 100000,
        totalNet: 500000,
        items: [],
        approvals: [],
      });

    const result = await service.approveRun(approver, 'run-3', { comment: 'Looks accurate' }, {});

    expect(result.status).toBe(PayrollRunStatus.APPROVED);
    expect(prisma.payrollApproval.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          payrollRunId: 'run-3',
          reviewerId: approver.id,
          decision: ApprovalDecision.APPROVED,
          comment: 'Looks accurate',
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PAYROLL_APPROVED', resourceId: 'run-3' }),
    );
  });

  it('rejects a submitted run with a reason and returns it to REJECTED state', async () => {
    prisma.payrollRun.findFirst
      .mockResolvedValueOnce({
        id: 'run-4',
        organisationId: 'org-a',
        preparedById: preparer.id,
        status: PayrollRunStatus.SUBMITTED,
      })
      .mockResolvedValueOnce({
        id: 'run-4',
        status: PayrollRunStatus.REJECTED,
        rejectionReason: 'Missing bonus for Sales',
        totalGross: 0,
        totalTax: 0,
        totalEmployeePension: 0,
        totalEmployerPension: 0,
        totalOtherDeductions: 0,
        totalDeductions: 0,
        totalNet: 0,
        items: [],
        approvals: [],
      });

    const result = await service.rejectRun(
      approver,
      'run-4',
      { reason: 'Missing bonus for Sales' },
      {},
    );

    expect(result.status).toBe(PayrollRunStatus.REJECTED);
    expect(prisma.payrollApproval.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          decision: ApprovalDecision.REJECTED,
          comment: 'Missing bonus for Sales',
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PAYROLL_REJECTED', resourceId: 'run-4' }),
    );
  });

  it('blocks the preparer from rejecting their own payroll', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-5',
      organisationId: 'org-a',
      preparedById: preparer.id,
      status: PayrollRunStatus.SUBMITTED,
    });

    await expect(
      service.rejectRun(preparer, 'run-5', { reason: 'Self rejection' }, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks rejecting without a non-empty reason', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-6',
      organisationId: 'org-a',
      preparedById: preparer.id,
      status: PayrollRunStatus.SUBMITTED,
    });

    await expect(service.rejectRun(approver, 'run-6', { reason: '   ' }, {})).rejects.toThrow(
      BadRequestException,
    );
  });
});
