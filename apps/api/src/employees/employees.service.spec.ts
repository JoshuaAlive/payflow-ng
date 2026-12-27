import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmployeesService } from './employees.service';

describe('EmployeesService', () => {
  let service: EmployeesService;
  let prisma: {
    employee: { findFirst: jest.Mock; findUnique: jest.Mock; count: jest.Mock; create: jest.Mock };
    department: { findFirst: jest.Mock };
    position: { findFirst: jest.Mock };
    employeeBankAccount: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };
  let encryptionService: { encrypt: jest.Mock; decrypt: jest.Mock; maskAccountNumber: jest.Mock };

  const hrOrgA: AuthUser = {
    id: 'hr-a',
    sessionId: 'session-a',
    email: 'hr@orga.ng',
    firstName: 'Chidi',
    lastName: 'Nwosu',
    role: Role.HR_OFFICER,
    status: UserStatus.ACTIVE,
    organisationId: 'org-a',
    organisationName: 'Org A Ltd',
    emailVerifiedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      employee: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      department: { findFirst: jest.fn() },
      position: { findFirst: jest.fn() },
      employeeBankAccount: { findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };
    encryptionService = {
      encrypt: jest.fn().mockReturnValue('iv:tag:cipher'),
      decrypt: jest.fn().mockReturnValue('0123456789'),
      maskAccountNumber: jest.fn((last4: string) => `••••••${last4}`),
    };

    service = new EmployeesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      encryptionService as unknown as EncryptionService,
      {} as AuthService,
    );
  });

  it('rejects assigning a new employee to an archived department', async () => {
    prisma.employee.findUnique.mockResolvedValue(null);
    prisma.department.findFirst.mockResolvedValue({
      id: 'dept-archived',
      organisationId: 'org-a',
      isArchived: true,
    });

    await expect(
      service.createEmployee(
        hrOrgA,
        {
          firstName: 'Ada',
          lastName: 'Okafor',
          email: 'ada@orga.ng',
          employmentDate: '2026-01-15',
          departmentId: 'dept-archived',
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks accessing an employee belonging to another organisation', async () => {
    prisma.employee.findFirst.mockResolvedValue(null);

    await expect(service.getEmployee(hrOrgA, 'emp-in-org-b')).rejects.toThrow(NotFoundException);
    expect(prisma.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'emp-in-org-b', organisationId: 'org-a' },
      }),
    );
  });

  it('encrypts bank account number and archives previous primary account', async () => {
    prisma.employee.findFirst.mockResolvedValue({ id: 'emp-1', organisationId: 'org-a' });
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const create = jest.fn().mockResolvedValue({
      id: 'bank-2',
      bankName: 'GTBank',
      bankCode: '058',
      accountName: 'Ada Okafor',
      accountNumberLast4: '6789',
      verificationStatus: 'UNVERIFIED',
      isPrimary: true,
      isActive: true,
      createdAt: new Date(),
    });

    prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ employeeBankAccount: { updateMany, create } }),
    );

    const result = await service.upsertBankAccount(
      hrOrgA,
      'emp-1',
      {
        bankName: 'GTBank',
        bankCode: '058',
        accountName: 'Ada Okafor',
        accountNumber: '0123456789',
      },
      {},
    );

    expect(encryptionService.encrypt).toHaveBeenCalledWith('0123456789');
    expect(updateMany).toHaveBeenCalledWith({
      where: { employeeId: 'emp-1', isActive: true },
      data: { isActive: false, isPrimary: false },
    });
    expect(result.maskedAccountNumber).toBe('••••••6789');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'EMPLOYEE_BANK_ACCOUNT_UPDATED' }),
    );
  });
});
