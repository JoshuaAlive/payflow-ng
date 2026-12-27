import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ComponentCategory, Prisma, Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { SalariesService } from './salaries.service';

describe('SalariesService', () => {
  let service: SalariesService;
  let prisma: {
    employee: { findFirst: jest.Mock };
    payrollPeriod: { findUnique: jest.Mock; create: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };

  const payrollOfficer: AuthUser = {
    id: 'payroll-1',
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
      employee: { findFirst: jest.fn() },
      payrollPeriod: { findUnique: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new SalariesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  it('archives previous active salary structure when creating a new version', async () => {
    prisma.employee.findFirst.mockResolvedValue({ id: 'emp-1', organisationId: 'org-a' });
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const create = jest.fn().mockResolvedValue({
      id: 'sal-2',
      basicSalary: new Prisma.Decimal('200000.00'),
      components: [
        {
          id: 'c1',
          name: 'Housing',
          category: ComponentCategory.EARNING,
          amount: new Prisma.Decimal('40000.00'),
        },
        {
          id: 'c2',
          name: 'Advance',
          category: ComponentCategory.DEDUCTION,
          amount: new Prisma.Decimal('10000.00'),
        },
      ],
    });

    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ salaryStructure: { updateMany, create } }),
    );

    const result = await service.createSalaryStructure(
      payrollOfficer,
      {
        employeeId: 'emp-1',
        basicSalary: 200000,
        effectiveFrom: '2026-06-01',
        components: [
          { name: 'Housing', category: ComponentCategory.EARNING, amount: 40000 },
          { name: 'Advance', category: ComponentCategory.DEDUCTION, amount: 10000 },
        ],
      },
      {},
    );

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { employeeId: 'emp-1', organisationId: 'org-a', isActive: true },
        data: expect.objectContaining({ isActive: false }),
      }),
    );
    expect(result.summary.grossSalary).toBe(240000);
    expect(result.summary.configuredNetPreview).toBe(230000);
  });

  it('blocks viewing salary history of an employee in another organisation', async () => {
    prisma.employee.findFirst.mockResolvedValue(null);
    await expect(service.listEmployeeSalaryHistory(payrollOfficer, 'emp-org-b')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects payroll period when start date is not before end date', async () => {
    await expect(
      service.createPayrollPeriod(
        payrollOfficer,
        {
          name: 'Invalid Period',
          startDate: '2026-12-31',
          endDate: '2026-12-01',
          payDate: '2026-12-25',
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
