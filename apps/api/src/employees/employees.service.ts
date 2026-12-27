import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EmploymentStatus, EmploymentType, Role } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto, UpdateEmployeeDto, UpsertBankAccountDto } from './dto/employees.dto';

export interface EmployeeListFilters {
  search?: string;
  departmentId?: string;
  status?: EmploymentStatus;
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly encryptionService: EncryptionService,
    private readonly authService: AuthService,
  ) {}

  async listEmployees(actor: AuthUser, filters: EmployeeListFilters) {
    const orgId = this.requireOrganisationId(actor);
    const search = filters.search?.trim();

    const employees = await this.prisma.employee.findMany({
      where: {
        organisationId: orgId,
        ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
        ...(filters.status ? { employmentStatus: filters.status } : {}),
        ...(search
          ? {
              OR: [
                { firstName: { contains: search, mode: 'insensitive' } },
                { lastName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { employeeNumber: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        position: { select: { id: true, title: true } },
        bankAccounts: {
          where: { isActive: true, isPrimary: true },
          take: 1,
          select: {
            id: true,
            bankName: true,
            bankCode: true,
            accountName: true,
            accountNumberLast4: true,
            verificationStatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return employees.map((emp) => this.formatEmployeeSummary(emp));
  }

  async getEmployee(actor: AuthUser, employeeId: string) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        position: { select: { id: true, title: true } },
        bankAccounts: {
          orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            bankName: true,
            bankCode: true,
            accountName: true,
            accountNumberLast4: true,
            verificationStatus: true,
            isPrimary: true,
            isActive: true,
            verifiedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const formattedBanks = employee.bankAccounts.map((acc) => ({
      ...acc,
      maskedAccountNumber: this.encryptionService.maskAccountNumber(acc.accountNumberLast4),
    }));

    return {
      ...employee,
      primaryBankAccount: formattedBanks.find((a) => a.isActive && a.isPrimary) ?? null,
      bankAccountHistory: formattedBanks,
      bankAccounts: undefined,
    };
  }

  async createEmployee(actor: AuthUser, dto: CreateEmployeeDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const email = dto.email.trim().toLowerCase();

    const existingEmail = await this.prisma.employee.findUnique({
      where: { organisationId_email: { organisationId: orgId, email } },
    });
    if (existingEmail) {
      throw new ConflictException(
        'An employee with this email already exists in your organisation',
      );
    }

    await this.validateOrgStructure(orgId, dto.departmentId, dto.positionId);

    const employeeNumber = await this.generateNextEmployeeNumber(orgId);

    const employee = await this.prisma.employee.create({
      data: {
        organisationId: orgId,
        employeeNumber,
        firstName: dto.firstName.trim(),
        middleName: dto.middleName?.trim() || null,
        lastName: dto.lastName.trim(),
        email,
        phone: dto.phone?.trim() || null,
        residentialAddress: dto.residentialAddress?.trim() || null,
        departmentId: dto.departmentId ?? null,
        positionId: dto.positionId ?? null,
        employmentType: dto.employmentType ?? EmploymentType.FULL_TIME,
        employmentDate: new Date(dto.employmentDate),
        employmentStatus: EmploymentStatus.ACTIVE,
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        position: { select: { id: true, title: true } },
        bankAccounts: {
          where: { isActive: true, isPrimary: true },
          take: 1,
          select: {
            id: true,
            bankName: true,
            bankCode: true,
            accountName: true,
            accountNumberLast4: true,
            verificationStatus: true,
          },
        },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'EMPLOYEE_CREATED',
      resourceType: 'Employee',
      resourceId: employee.id,
      newValues: { employeeNumber, email, departmentId: employee.departmentId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.formatEmployeeSummary(employee);
  }

  async updateEmployee(
    actor: AuthUser,
    employeeId: string,
    dto: UpdateEmployeeDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    if (dto.email && dto.email.trim().toLowerCase() !== existing.email) {
      const duplicate = await this.prisma.employee.findUnique({
        where: {
          organisationId_email: {
            organisationId: orgId,
            email: dto.email.trim().toLowerCase(),
          },
        },
      });
      if (duplicate) {
        throw new ConflictException('Another employee with this email already exists');
      }
    }

    await this.validateOrgStructure(orgId, dto.departmentId, dto.positionId);

    const updated = await this.prisma.employee.update({
      where: { id: existing.id },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() } : {}),
        ...(dto.middleName !== undefined ? { middleName: dto.middleName.trim() || null } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.residentialAddress !== undefined
          ? { residentialAddress: dto.residentialAddress.trim() || null }
          : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
        ...(dto.positionId !== undefined ? { positionId: dto.positionId } : {}),
        ...(dto.employmentType !== undefined ? { employmentType: dto.employmentType } : {}),
        ...(dto.employmentDate !== undefined
          ? { employmentDate: new Date(dto.employmentDate) }
          : {}),
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        position: { select: { id: true, title: true } },
        bankAccounts: {
          where: { isActive: true, isPrimary: true },
          take: 1,
          select: {
            id: true,
            bankName: true,
            bankCode: true,
            accountName: true,
            accountNumberLast4: true,
            verificationStatus: true,
          },
        },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'EMPLOYEE_UPDATED',
      resourceType: 'Employee',
      resourceId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.formatEmployeeSummary(updated);
  }

  async updateStatus(
    actor: AuthUser,
    employeeId: string,
    status: EmploymentStatus,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const updated = await this.prisma.employee.update({
      where: { id: existing.id },
      data: {
        employmentStatus: status,
        terminatedAt: status === EmploymentStatus.TERMINATED ? new Date() : null,
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'EMPLOYEE_STATUS_CHANGED',
      resourceType: 'Employee',
      resourceId: existing.id,
      previousValues: { employmentStatus: existing.employmentStatus },
      newValues: { employmentStatus: status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async upsertBankAccount(
    actor: AuthUser,
    employeeId: string,
    dto: UpsertBankAccountDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const last4 = dto.accountNumber.slice(-4);
    const encrypted = this.encryptionService.encrypt(dto.accountNumber);

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.employeeBankAccount.updateMany({
        where: { employeeId: employee.id, isActive: true },
        data: { isActive: false, isPrimary: false },
      });

      return tx.employeeBankAccount.create({
        data: {
          organisationId: orgId,
          employeeId: employee.id,
          bankName: dto.bankName.trim(),
          bankCode: dto.bankCode.trim(),
          accountName: dto.accountName.trim(),
          accountNumberEncrypted: encrypted,
          accountNumberLast4: last4,
          isPrimary: true,
          isActive: true,
        },
        select: {
          id: true,
          bankName: true,
          bankCode: true,
          accountName: true,
          accountNumberLast4: true,
          verificationStatus: true,
          isPrimary: true,
          isActive: true,
          createdAt: true,
        },
      });
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'EMPLOYEE_BANK_ACCOUNT_UPDATED',
      resourceType: 'EmployeeBankAccount',
      resourceId: saved.id,
      newValues: {
        employeeId: employee.id,
        bankName: saved.bankName,
        bankCode: saved.bankCode,
        accountNumberLast4: last4,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ...saved,
      maskedAccountNumber: this.encryptionService.maskAccountNumber(saved.accountNumberLast4),
    };
  }

  async revealBankAccount(actor: AuthUser, employeeId: string, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const account = await this.prisma.employeeBankAccount.findFirst({
      where: {
        employeeId,
        organisationId: orgId,
        isActive: true,
        isPrimary: true,
      },
    });

    if (!account) {
      throw new NotFoundException('No active primary bank account found for this employee');
    }

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'EMPLOYEE_BANK_ACCOUNT_VIEWED',
      resourceType: 'EmployeeBankAccount',
      resourceId: account.id,
      newValues: { employeeId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      id: account.id,
      bankName: account.bankName,
      bankCode: account.bankCode,
      accountName: account.accountName,
      accountNumber: this.encryptionService.decrypt(account.accountNumberEncrypted),
      verificationStatus: account.verificationStatus,
    };
  }

  async inviteEmployee(actor: AuthUser, employeeId: string, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    return this.authService.createInvitation(
      actor,
      { email: employee.email, role: Role.EMPLOYEE },
      meta,
    );
  }

  private async validateOrgStructure(
    organisationId: string,
    departmentId?: string,
    positionId?: string,
  ) {
    if (departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: departmentId, organisationId },
      });
      if (!dept) {
        throw new NotFoundException('Selected department not found in this organisation');
      }
      if (dept.isArchived) {
        throw new BadRequestException(
          'Archived departments cannot receive new employee assignments',
        );
      }
    }

    if (positionId) {
      const pos = await this.prisma.position.findFirst({
        where: { id: positionId, organisationId },
      });
      if (!pos) {
        throw new NotFoundException('Selected position not found in this organisation');
      }
    }
  }

  private async generateNextEmployeeNumber(organisationId: string): Promise<string> {
    const count = await this.prisma.employee.count({ where: { organisationId } });
    return `EMP-${String(count + 1).padStart(4, '0')}`;
  }

  private formatEmployeeSummary<
    T extends {
      bankAccounts: Array<{
        id: string;
        bankName: string;
        bankCode: string;
        accountName: string;
        accountNumberLast4: string;
        verificationStatus: string;
      }>;
    },
  >(emp: T) {
    const primary = emp.bankAccounts[0] ?? null;
    return {
      ...emp,
      primaryBankAccount: primary
        ? {
            ...primary,
            maskedAccountNumber: this.encryptionService.maskAccountNumber(
              primary.accountNumberLast4,
            ),
          }
        : null,
      bankAccounts: undefined,
    };
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
