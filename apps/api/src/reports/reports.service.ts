import { ForbiddenException, Injectable } from '@nestjs/common';
import { EmploymentStatus, PaymentStatus, PayrollRunStatus } from '@prisma/client';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardMetrics(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);

    const [
      totalEmployees,
      activeEmployees,
      pendingApprovals,
      latestRun,
      successfulPayments,
      failedPayments,
    ] = await Promise.all([
      this.prisma.employee.count({ where: { organisationId: orgId } }),
      this.prisma.employee.count({
        where: { organisationId: orgId, employmentStatus: EmploymentStatus.ACTIVE },
      }),
      this.prisma.payrollRun.count({
        where: { organisationId: orgId, status: PayrollRunStatus.SUBMITTED },
      }),
      this.prisma.payrollRun.findFirst({
        where: {
          organisationId: orgId,
          status: {
            in: [
              PayrollRunStatus.APPROVED,
              PayrollRunStatus.PAYMENT_PROCESSING,
              PayrollRunStatus.PARTIALLY_PAID,
              PayrollRunStatus.PAID,
            ],
          },
        },
        include: { payrollPeriod: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.paymentTransaction.count({
        where: { organisationId: orgId, status: PaymentStatus.SUCCESSFUL },
      }),
      this.prisma.paymentTransaction.count({
        where: { organisationId: orgId, status: PaymentStatus.FAILED },
      }),
    ]);

    return {
      totalEmployees,
      activeEmployees,
      pendingApprovals,
      successfulPayments,
      failedPayments,
      latestPayroll: latestRun
        ? {
            periodName: latestRun.payrollPeriod.name,
            totalGross: Number(latestRun.totalGross),
            totalDeductions: Number(latestRun.totalDeductions),
            totalNet: Number(latestRun.totalNet),
            totalTax: Number(latestRun.totalTax),
            totalEmployeePension: Number(latestRun.totalEmployeePension),
            totalEmployerPension: Number(latestRun.totalEmployerPension),
          }
        : null,
    };
  }

  async getMonthlyPayrollReport(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const runs = await this.prisma.payrollRun.findMany({
      where: {
        organisationId: orgId,
        status: { not: PayrollRunStatus.CANCELLED },
      },
      include: {
        payrollPeriod: { select: { name: true, startDate: true, endDate: true, payDate: true } },
      },
      orderBy: { payrollPeriod: { startDate: 'desc' } },
    });

    return runs.map((r) => ({
      id: r.id,
      periodName: r.payrollPeriod.name,
      payDate: r.payrollPeriod.payDate,
      status: r.status,
      employeeCount: r.employeeCount,
      totalGross: Number(r.totalGross),
      totalTax: Number(r.totalTax),
      totalEmployeePension: Number(r.totalEmployeePension),
      totalEmployerPension: Number(r.totalEmployerPension),
      totalOtherDeductions: Number(r.totalOtherDeductions),
      totalDeductions: Number(r.totalDeductions),
      totalNet: Number(r.totalNet),
    }));
  }

  async getDepartmentPayrollReport(actor: AuthUser, payrollPeriodId?: string) {
    const orgId = this.requireOrganisationId(actor);

    const items = await this.prisma.payrollItem.findMany({
      where: {
        payrollRun: {
          organisationId: orgId,
          status: { not: PayrollRunStatus.CANCELLED },
          ...(payrollPeriodId ? { payrollPeriodId } : {}),
        },
      },
      include: {
        employee: {
          select: {
            department: { select: { id: true, name: true } },
          },
        },
      },
    });

    const grouped = new Map<
      string,
      {
        departmentId: string | null;
        departmentName: string;
        employeeCount: number;
        totalGross: number;
        totalDeductions: number;
        totalNet: number;
      }
    >();

    for (const item of items) {
      const deptId = item.employee.department?.id ?? 'unassigned';
      const deptName = item.employee.department?.name ?? 'Unassigned';
      const current = grouped.get(deptId) ?? {
        departmentId: item.employee.department?.id ?? null,
        departmentName: deptName,
        employeeCount: 0,
        totalGross: 0,
        totalDeductions: 0,
        totalNet: 0,
      };
      current.employeeCount += 1;
      current.totalGross = Number((current.totalGross + Number(item.grossSalary)).toFixed(2));
      current.totalDeductions = Number(
        (current.totalDeductions + Number(item.totalDeductions)).toFixed(2),
      );
      current.totalNet = Number((current.totalNet + Number(item.netSalary)).toFixed(2));
      grouped.set(deptId, current);
    }

    return Array.from(grouped.values()).sort((a, b) =>
      a.departmentName.localeCompare(b.departmentName),
    );
  }

  async exportMonthlyPayrollCsv(actor: AuthUser): Promise<string> {
    const rows = await this.getMonthlyPayrollReport(actor);
    const headers = [
      'Period',
      'Pay Date',
      'Status',
      'Employees',
      'Gross',
      'PAYE Tax',
      'Employee Pension',
      'Employer Pension',
      'Other Deductions',
      'Total Deductions',
      'Net Pay',
    ];

    const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.periodName,
          r.payDate.toISOString().slice(0, 10),
          r.status,
          r.employeeCount,
          r.totalGross.toFixed(2),
          r.totalTax.toFixed(2),
          r.totalEmployeePension.toFixed(2),
          r.totalEmployerPension.toFixed(2),
          r.totalOtherDeductions.toFixed(2),
          r.totalDeductions.toFixed(2),
          r.totalNet.toFixed(2),
        ]
          .map(escape)
          .join(','),
      ),
    ];

    // UTF-8 BOM so Microsoft Excel opens currency/text cleanly
    return `\uFEFF${lines.join('\r\n')}`;
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
