import { NotFoundException } from '@nestjs/common';
import { PayrollRunStatus, Role, UserStatus } from '@prisma/client';
import { AuthUser } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { PayslipPdfService } from './payslip-pdf.service';
import { PayslipsService } from './payslips.service';

describe('PayslipsService (self-service & BR-15)', () => {
  let service: PayslipsService;
  let prisma: {
    employee: { findFirst: jest.Mock };
    payrollItem: { findMany: jest.Mock; findFirst: jest.Mock };
  };

  const employeeUser: AuthUser = {
    id: 'user-emp-1',
    sessionId: 'session-1',
    email: 'ada@orga.ng',
    firstName: 'Ada',
    lastName: 'Okafor',
    role: Role.EMPLOYEE,
    status: UserStatus.ACTIVE,
    organisationId: 'org-a',
    organisationName: 'Org A Ltd',
    emailVerifiedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      employee: { findFirst: jest.fn() },
      payrollItem: { findMany: jest.fn(), findFirst: jest.fn() },
    };

    service = new PayslipsService(
      prisma as unknown as PrismaService,
      {
        maskAccountNumber: (last4: string) => `••••••${last4}`,
      } as unknown as EncryptionService,
      new PayslipPdfService(),
    );
  });

  it('scopes payslip list to approved/paid runs owned by the signed-in employee', async () => {
    prisma.employee.findFirst.mockResolvedValue({
      id: 'emp-1',
      organisationId: 'org-a',
      bankAccounts: [],
    });
    prisma.payrollItem.findMany.mockResolvedValue([]);

    await service.listMyPayslips(employeeUser);

    expect(prisma.payrollItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: 'emp-1',
          payrollRun: expect.objectContaining({
            organisationId: 'org-a',
            status: {
              in: [
                PayrollRunStatus.APPROVED,
                PayrollRunStatus.PAYMENT_PROCESSING,
                PayrollRunStatus.PARTIALLY_PAID,
                PayrollRunStatus.PAID,
              ],
            },
          }),
        }),
      }),
    );
  });

  it('blocks an employee from accessing another employee payslip (BR-15)', async () => {
    prisma.employee.findFirst.mockResolvedValue({
      id: 'emp-1',
      organisationId: 'org-a',
      bankAccounts: [],
    });
    prisma.payrollItem.findFirst.mockResolvedValue(null);

    await expect(service.getMyPayslipDetail(employeeUser, 'other-employee-item')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('generates a valid PDF buffer for an employee payslip', async () => {
    const pdfService = new PayslipPdfService();
    const buffer = await pdfService.generate({
      organisationName: 'Acme Logistics Ltd',
      organisationEmail: 'payroll@acme.ng',
      currency: 'NGN',
      periodName: 'December 2026',
      payDate: '2026-12-25',
      employeeName: 'Ada Okafor',
      employeeNumber: 'EMP-0001',
      paymentStatus: 'SUCCESSFUL',
      basicSalary: 200000,
      totalAllowances: 60000,
      grossSalary: 260000,
      totalDeductions: 50000,
      netSalary: 210000,
      earningsBreakdown: [
        { name: 'Basic Salary', amount: 200000 },
        { name: 'Housing Allowance', amount: 60000 },
      ],
      deductionsBreakdown: [{ name: 'PAYE Tax', amount: 50000 }],
    });

    expect(buffer.length).toBeGreaterThan(500);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });
});
