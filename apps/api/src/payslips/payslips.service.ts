import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PayrollRunStatus } from '@prisma/client';
import { AuthUser } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { PayslipPdfService } from './payslip-pdf.service';

const PAYSLIP_ELIGIBLE_STATUSES: PayrollRunStatus[] = [
  PayrollRunStatus.APPROVED,
  PayrollRunStatus.PAYMENT_PROCESSING,
  PayrollRunStatus.PARTIALLY_PAID,
  PayrollRunStatus.PAID,
];

@Injectable()
export class PayslipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
    private readonly pdfService: PayslipPdfService,
  ) {}

  async getMyProfile(actor: AuthUser) {
    const employee = await this.findLinkedEmployee(actor);
    const primaryBank = employee.bankAccounts[0] ?? null;

    return {
      id: employee.id,
      employeeNumber: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      phone: employee.phone,
      employmentType: employee.employmentType,
      employmentStatus: employee.employmentStatus,
      employmentDate: employee.employmentDate,
      department: employee.department?.name ?? null,
      position: employee.position?.title ?? null,
      primaryBankAccount: primaryBank
        ? {
            bankName: primaryBank.bankName,
            bankCode: primaryBank.bankCode,
            accountName: primaryBank.accountName,
            maskedAccountNumber: this.encryptionService.maskAccountNumber(
              primaryBank.accountNumberLast4,
            ),
            verificationStatus: primaryBank.verificationStatus,
          }
        : null,
    };
  }

  async getMySalary(actor: AuthUser) {
    const employee = await this.findLinkedEmployee(actor);
    const structure = await this.prisma.salaryStructure.findFirst({
      where: {
        organisationId: employee.organisationId,
        employeeId: employee.id,
        isActive: true,
      },
      include: { components: { orderBy: [{ category: 'asc' }, { name: 'asc' }] } },
    });

    if (!structure) {
      return null;
    }

    return {
      id: structure.id,
      basicSalary: Number(structure.basicSalary),
      effectiveFrom: structure.effectiveFrom,
      components: structure.components.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        amount: Number(c.amount),
      })),
    };
  }

  async listMyPayslips(actor: AuthUser) {
    const employee = await this.findLinkedEmployee(actor);
    const items = await this.prisma.payrollItem.findMany({
      where: {
        employeeId: employee.id,
        payrollRun: {
          organisationId: employee.organisationId,
          status: { in: PAYSLIP_ELIGIBLE_STATUSES },
        },
      },
      include: {
        payrollRun: {
          include: {
            payrollPeriod: {
              select: { name: true, startDate: true, endDate: true, payDate: true },
            },
            organisation: { select: { name: true, currency: true } },
          },
        },
        payment: {
          select: { status: true, paymentReference: true, paidAt: true },
        },
      },
      orderBy: { payrollRun: { payrollPeriod: { payDate: 'desc' } } },
    });

    return items.map((item) => ({
      id: item.id,
      periodName: item.payrollRun.payrollPeriod.name,
      payDate: item.payrollRun.payrollPeriod.payDate,
      currency: item.payrollRun.organisation.currency,
      basicSalary: Number(item.basicSalary),
      totalAllowances: Number(item.totalAllowances),
      grossSalary: Number(item.grossSalary),
      payeTax: Number(item.payeTax),
      employeePension: Number(item.employeePension),
      otherDeductions: Number(item.otherDeductions),
      totalDeductions: Number(item.totalDeductions),
      netSalary: Number(item.netSalary),
      earningsBreakdown: item.earningsBreakdown,
      deductionsBreakdown: item.deductionsBreakdown,
      payrollStatus: item.payrollRun.status,
      paymentStatus: item.payment?.status ?? 'PENDING',
      paymentReference: item.payment?.paymentReference ?? null,
      paidAt: item.payment?.paidAt ?? null,
    }));
  }

  async getMyPayslipDetail(actor: AuthUser, payrollItemId: string) {
    const employee = await this.findLinkedEmployee(actor);
    const item = await this.prisma.payrollItem.findFirst({
      where: {
        id: payrollItemId,
        employeeId: employee.id,
        payrollRun: {
          organisationId: employee.organisationId,
          status: { in: PAYSLIP_ELIGIBLE_STATUSES },
        },
      },
      include: {
        employee: {
          include: {
            department: { select: { name: true } },
            position: { select: { title: true } },
          },
        },
        payrollRun: {
          include: {
            payrollPeriod: { select: { name: true, payDate: true } },
            organisation: { select: { name: true, email: true, address: true, currency: true } },
          },
        },
        payment: {
          select: { status: true, paymentReference: true, paidAt: true },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Payslip not found or not yet available.');
    }

    return item;
  }

  async generateMyPayslipPdf(actor: AuthUser, payrollItemId: string) {
    const item = await this.getMyPayslipDetail(actor, payrollItemId);

    const buffer = await this.pdfService.generate({
      organisationName: item.payrollRun.organisation.name,
      organisationEmail: item.payrollRun.organisation.email,
      organisationAddress: item.payrollRun.organisation.address,
      currency: item.payrollRun.organisation.currency,
      periodName: item.payrollRun.payrollPeriod.name,
      payDate: item.payrollRun.payrollPeriod.payDate.toISOString().slice(0, 10),
      employeeName: `${item.employee.firstName} ${item.employee.lastName}`,
      employeeNumber: item.employee.employeeNumber,
      departmentName: item.employee.department?.name ?? null,
      positionTitle: item.employee.position?.title ?? null,
      paymentStatus: item.payment?.status ?? 'PENDING',
      paymentReference: item.payment?.paymentReference ?? null,
      basicSalary: Number(item.basicSalary),
      totalAllowances: Number(item.totalAllowances),
      grossSalary: Number(item.grossSalary),
      totalDeductions: Number(item.totalDeductions),
      netSalary: Number(item.netSalary),
      earningsBreakdown:
        (item.earningsBreakdown as unknown as Array<{ name: string; amount: number }>) ?? [],
      deductionsBreakdown:
        (item.deductionsBreakdown as unknown as Array<{ name: string; amount: number }>) ?? [],
    });

    const safePeriod = item.payrollRun.payrollPeriod.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `Payslip_${item.employee.employeeNumber}_${safePeriod}.pdf`;

    return { buffer, filename };
  }

  async listMyPayments(actor: AuthUser) {
    const employee = await this.findLinkedEmployee(actor);
    const payments = await this.prisma.paymentTransaction.findMany({
      where: {
        organisationId: employee.organisationId,
        employeeId: employee.id,
      },
      include: {
        payrollRun: {
          select: {
            payrollPeriod: { select: { name: true, payDate: true } },
          },
        },
        bankAccount: {
          select: { bankName: true, accountNumberLast4: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return payments.map((p) => ({
      id: p.id,
      periodName: p.payrollRun.payrollPeriod.name,
      payDate: p.payrollRun.payrollPeriod.payDate,
      amount: Number(p.amount),
      paymentReference: p.paymentReference,
      status: p.status,
      paidAt: p.paidAt,
      bankName: p.bankAccount.bankName,
      maskedAccountNumber: this.encryptionService.maskAccountNumber(
        p.bankAccount.accountNumberLast4,
      ),
    }));
  }

  private async findLinkedEmployee(actor: AuthUser) {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }

    const employee = await this.prisma.employee.findFirst({
      where: {
        organisationId: actor.organisationId,
        OR: [{ userId: actor.id }, { email: actor.email }],
      },
      include: {
        department: { select: { name: true } },
        position: { select: { title: true } },
        bankAccounts: {
          where: { isActive: true, isPrimary: true },
          take: 1,
        },
      },
    });

    if (!employee) {
      throw new NotFoundException('No employee profile is linked to your account.');
    }

    return employee;
  }
}
