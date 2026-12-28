import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PayrollRunStatus, Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { PayrollCalculatorService } from './payroll-calculator.service';
import { PayrollService } from './payroll.service';

describe('PayrollService (processing workflows)', () => {
  let service: PayrollService;
  let prisma: {
    payrollRun: { findFirst: jest.Mock; update: jest.Mock };
    payrollItem: { findFirst: jest.Mock };
  };
  let auditService: { record: jest.Mock };

  const officer: AuthUser = {
    id: 'officer-1',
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
      payrollRun: { findFirst: jest.fn(), update: jest.fn() },
      payrollItem: { findFirst: jest.fn() },
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new PayrollService(
      prisma as unknown as PrismaService,
      new PayrollCalculatorService(),
      auditService as unknown as AuditService,
    );
  });

  it('rejects submitting a run with blocking calculation issues', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-1',
      organisationId: 'org-a',
      status: PayrollRunStatus.DRAFT,
      employeeCount: 1,
      calculationIssues: [{ blocking: true, code: 'MISSING_SALARY_STRUCTURE' }],
    });

    await expect(service.submitRun(officer, 'run-1', {})).rejects.toThrow(BadRequestException);
  });

  it('rejects submitting a run with zero eligible employees', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-2',
      organisationId: 'org-a',
      status: PayrollRunStatus.READY_FOR_REVIEW,
      employeeCount: 0,
      calculationIssues: [],
    });

    await expect(service.submitRun(officer, 'run-2', {})).rejects.toThrow(BadRequestException);
  });

  it('submits a ready payroll run and records an audit log', async () => {
    prisma.payrollRun.findFirst
      .mockResolvedValueOnce({
        id: 'run-3',
        organisationId: 'org-a',
        status: PayrollRunStatus.READY_FOR_REVIEW,
        employeeCount: 3,
        totalNet: 600000,
        calculationIssues: [],
      })
      .mockResolvedValueOnce({
        id: 'run-3',
        status: PayrollRunStatus.SUBMITTED,
        totalGross: 750000,
        totalTax: 90000,
        totalEmployeePension: 60000,
        totalEmployerPension: 75000,
        totalOtherDeductions: 0,
        totalDeductions: 150000,
        totalNet: 600000,
        items: [],
      });

    prisma.payrollRun.update.mockResolvedValue({ id: 'run-3' });

    const result = await service.submitRun(officer, 'run-3', { ipAddress: '127.0.0.1' });

    expect(result.status).toBe(PayrollRunStatus.SUBMITTED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PAYROLL_SUBMITTED', resourceId: 'run-3' }),
    );
  });

  it('blocks adjusting items on an already submitted payroll run', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue({
      id: 'run-4',
      organisationId: 'org-a',
      status: PayrollRunStatus.SUBMITTED,
    });

    await expect(
      service.adjustItem(officer, 'run-4', 'item-1', { adjustmentBonus: 5000 }, {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('cancels an unsubmitted payroll run with reason', async () => {
    prisma.payrollRun.findFirst
      .mockResolvedValueOnce({
        id: 'run-5',
        organisationId: 'org-a',
        status: PayrollRunStatus.DRAFT,
      })
      .mockResolvedValueOnce({
        id: 'run-5',
        status: PayrollRunStatus.CANCELLED,
        totalGross: 0,
        totalTax: 0,
        totalEmployeePension: 0,
        totalEmployerPension: 0,
        totalOtherDeductions: 0,
        totalDeductions: 0,
        totalNet: 0,
        items: [],
      });

    prisma.payrollRun.update.mockResolvedValue({ id: 'run-5' });

    const result = await service.cancelRun(officer, 'run-5', { reason: 'Wrong period' }, {});

    expect(result.status).toBe(PayrollRunStatus.CANCELLED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PAYROLL_CANCELLED', resourceId: 'run-5' }),
    );
  });

  it('enforces tenant isolation on payroll runs', async () => {
    prisma.payrollRun.findFirst.mockResolvedValue(null);

    await expect(service.submitRun(officer, 'run-other-org', {})).rejects.toThrow(
      NotFoundException,
    );
  });
});
