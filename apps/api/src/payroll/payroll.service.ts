import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EmploymentStatus, PayrollRunStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { PayeBandRule, PayrollCalculatorService } from './payroll-calculator.service';

export interface CalculationIssue {
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  code: 'MISSING_SALARY_STRUCTURE' | 'MISSING_BANK_ACCOUNT';
  message: string;
  blocking: boolean;
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculator: PayrollCalculatorService,
    private readonly auditService: AuditService,
  ) {}

  async listRuns(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const runs = await this.prisma.payrollRun.findMany({
      where: { organisationId: orgId },
      include: {
        payrollPeriod: {
          select: { id: true, name: true, startDate: true, endDate: true, payDate: true },
        },
        statutoryRule: {
          select: { id: true, name: true, version: true },
        },
        preparedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return runs.map((run) => this.serializeRun(run));
  }

  async getRun(actor: AuthUser, runId: string) {
    const orgId = this.requireOrganisationId(actor);
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
      include: {
        payrollPeriod: true,
        statutoryRule: {
          select: { id: true, name: true, version: true, roundingMode: true },
        },
        preparedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        items: {
          include: {
            employee: {
              select: {
                id: true,
                employeeNumber: true,
                firstName: true,
                lastName: true,
                email: true,
                department: { select: { name: true } },
              },
            },
          },
          orderBy: { employee: { employeeNumber: 'asc' } },
        },
      },
    });

    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    return {
      ...this.serializeRun(run),
      items: run.items.map((item) => ({
        ...item,
        basicSalary: Number(item.basicSalary),
        totalAllowances: Number(item.totalAllowances),
        grossSalary: Number(item.grossSalary),
        payeTax: Number(item.payeTax),
        employeePension: Number(item.employeePension),
        employerPension: Number(item.employerPension),
        otherDeductions: Number(item.otherDeductions),
        totalDeductions: Number(item.totalDeductions),
        netSalary: Number(item.netSalary),
      })),
    };
  }

  async calculateForPeriod(actor: AuthUser, payrollPeriodId: string, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);

    const period = await this.prisma.payrollPeriod.findFirst({
      where: { id: payrollPeriodId, organisationId: orgId },
    });
    if (!period) {
      throw new NotFoundException('Payroll period not found in this organisation');
    }

    const statutoryRule = await this.prisma.statutoryRuleVersion.findFirst({
      where: {
        organisationId: orgId,
        effectiveFrom: { lte: period.endDate },
      },
      orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }, { version: 'desc' }],
    });

    if (!statutoryRule) {
      throw new BadRequestException(
        'No active statutory rule version covers this payroll period. Configure statutory rules before calculating payroll.',
      );
    }

    const existingRun = await this.prisma.payrollRun.findUnique({
      where: {
        organisationId_payrollPeriodId: { organisationId: orgId, payrollPeriodId: period.id },
      },
    });

    if (
      existingRun &&
      existingRun.status !== PayrollRunStatus.DRAFT &&
      existingRun.status !== PayrollRunStatus.REJECTED &&
      existingRun.status !== PayrollRunStatus.READY_FOR_REVIEW
    ) {
      throw new BadRequestException(
        `Payroll run is currently ${existingRun.status} and cannot be recalculated.`,
      );
    }

    const eligibleEmployees = await this.prisma.employee.findMany({
      where: {
        organisationId: orgId,
        employmentStatus: EmploymentStatus.ACTIVE,
        employmentDate: { lte: period.endDate },
      },
      include: {
        salaryStructures: {
          where: {
            effectiveFrom: { lte: period.endDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.startDate } }],
          },
          include: { components: true },
          orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
          take: 1,
        },
        bankAccounts: {
          where: { isActive: true, isPrimary: true },
          take: 1,
          select: { id: true },
        },
      },
      orderBy: { employeeNumber: 'asc' },
    });

    const ruleInput = {
      id: statutoryRule.id,
      version: statutoryRule.version,
      name: statutoryRule.name,
      payeEnabled: statutoryRule.payeEnabled,
      payeBands: (statutoryRule.payeBands as unknown as PayeBandRule[]) ?? [],
      pensionEnabled: statutoryRule.pensionEnabled,
      employeePensionRate: Number(statutoryRule.employeePensionRate),
      employerPensionRate: Number(statutoryRule.employerPensionRate),
      roundingMode: statutoryRule.roundingMode,
    };

    const issues: CalculationIssue[] = [];
    const itemsToCreate: Prisma.PayrollItemCreateManyPayrollRunInput[] = [];

    let totalGross = 0;
    let totalTax = 0;
    let totalEmployeePension = 0;
    let totalEmployerPension = 0;
    let totalOtherDeductions = 0;
    let totalDeductions = 0;
    let totalNet = 0;

    for (const employee of eligibleEmployees) {
      const fullName = `${employee.firstName} ${employee.lastName}`;
      const structure = employee.salaryStructures[0];

      if (!structure) {
        issues.push({
          employeeId: employee.id,
          employeeNumber: employee.employeeNumber,
          employeeName: fullName,
          code: 'MISSING_SALARY_STRUCTURE',
          message: 'No active salary structure effective for this payroll period.',
          blocking: true,
        });
        continue;
      }

      if (employee.bankAccounts.length === 0) {
        issues.push({
          employeeId: employee.id,
          employeeNumber: employee.employeeNumber,
          employeeName: fullName,
          code: 'MISSING_BANK_ACCOUNT',
          message: 'Primary salary bank account is missing.',
          blocking: false,
        });
      }

      const componentInputs = structure.components.map((c) => ({
        name: c.name,
        category: c.category,
        recurrence: c.recurrence,
        amount: Number(c.amount),
        isTaxable: c.isTaxable,
        isPensionable: c.isPensionable,
      }));

      const calc = this.calculator.calculate({
        basicSalary: Number(structure.basicSalary),
        components: componentInputs,
        statutoryRule: ruleInput,
      });

      totalGross += calc.grossSalary;
      totalTax += calc.payeTax;
      totalEmployeePension += calc.employeePension;
      totalEmployerPension += calc.employerPension;
      totalOtherDeductions += calc.otherDeductions;
      totalDeductions += calc.totalDeductions;
      totalNet += calc.netSalary;

      itemsToCreate.push({
        employeeId: employee.id,
        salaryStructureId: structure.id,
        basicSalary: new Prisma.Decimal(calc.basicSalary.toFixed(2)),
        totalAllowances: new Prisma.Decimal(calc.totalAllowances.toFixed(2)),
        grossSalary: new Prisma.Decimal(calc.grossSalary.toFixed(2)),
        payeTax: new Prisma.Decimal(calc.payeTax.toFixed(2)),
        employeePension: new Prisma.Decimal(calc.employeePension.toFixed(2)),
        employerPension: new Prisma.Decimal(calc.employerPension.toFixed(2)),
        otherDeductions: new Prisma.Decimal(calc.otherDeductions.toFixed(2)),
        totalDeductions: new Prisma.Decimal(calc.totalDeductions.toFixed(2)),
        netSalary: new Prisma.Decimal(calc.netSalary.toFixed(2)),
        earningsBreakdown: calc.earningsBreakdown as unknown as Prisma.InputJsonValue,
        deductionsBreakdown: calc.deductionsBreakdown as unknown as Prisma.InputJsonValue,
        calculationInputs: {
          basicSalary: Number(structure.basicSalary),
          components: componentInputs,
          statutoryRuleVersion: ruleInput.version,
          statutoryRuleName: ruleInput.name,
          employeePensionRate: ruleInput.employeePensionRate,
          employerPensionRate: ruleInput.employerPensionRate,
          roundingMode: ruleInput.roundingMode,
        } as unknown as Prisma.InputJsonValue,
      });
    }

    const hasBlockingIssues = issues.some((i) => i.blocking);
    const nextStatus = hasBlockingIssues
      ? PayrollRunStatus.DRAFT
      : PayrollRunStatus.READY_FOR_REVIEW;

    const savedRun = await this.prisma.$transaction(async (tx) => {
      if (existingRun) {
        await tx.payrollItem.deleteMany({ where: { payrollRunId: existingRun.id } });
        return tx.payrollRun.update({
          where: { id: existingRun.id },
          data: {
            statutoryRuleId: statutoryRule.id,
            preparedById: actor.id,
            status: nextStatus,
            employeeCount: itemsToCreate.length,
            totalGross: new Prisma.Decimal(totalGross.toFixed(2)),
            totalTax: new Prisma.Decimal(totalTax.toFixed(2)),
            totalEmployeePension: new Prisma.Decimal(totalEmployeePension.toFixed(2)),
            totalEmployerPension: new Prisma.Decimal(totalEmployerPension.toFixed(2)),
            totalOtherDeductions: new Prisma.Decimal(totalOtherDeductions.toFixed(2)),
            totalDeductions: new Prisma.Decimal(totalDeductions.toFixed(2)),
            totalNet: new Prisma.Decimal(totalNet.toFixed(2)),
            calculationIssues: issues as unknown as Prisma.InputJsonValue,
            calculatedAt: new Date(),
            items: { createMany: { data: itemsToCreate } },
          },
          include: {
            payrollPeriod: {
              select: { id: true, name: true, startDate: true, endDate: true, payDate: true },
            },
            statutoryRule: { select: { id: true, name: true, version: true } },
            preparedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        });
      }

      return tx.payrollRun.create({
        data: {
          organisationId: orgId,
          payrollPeriodId: period.id,
          statutoryRuleId: statutoryRule.id,
          preparedById: actor.id,
          status: nextStatus,
          employeeCount: itemsToCreate.length,
          totalGross: new Prisma.Decimal(totalGross.toFixed(2)),
          totalTax: new Prisma.Decimal(totalTax.toFixed(2)),
          totalEmployeePension: new Prisma.Decimal(totalEmployeePension.toFixed(2)),
          totalEmployerPension: new Prisma.Decimal(totalEmployerPension.toFixed(2)),
          totalOtherDeductions: new Prisma.Decimal(totalOtherDeductions.toFixed(2)),
          totalDeductions: new Prisma.Decimal(totalDeductions.toFixed(2)),
          totalNet: new Prisma.Decimal(totalNet.toFixed(2)),
          calculationIssues: issues as unknown as Prisma.InputJsonValue,
          calculatedAt: new Date(),
          items: { createMany: { data: itemsToCreate } },
        },
        include: {
          payrollPeriod: {
            select: { id: true, name: true, startDate: true, endDate: true, payDate: true },
          },
          statutoryRule: { select: { id: true, name: true, version: true } },
          preparedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: existingRun ? 'PAYROLL_RECALCULATED' : 'PAYROLL_CALCULATED',
      resourceType: 'PayrollRun',
      resourceId: savedRun.id,
      newValues: {
        payrollPeriodId: period.id,
        statutoryRuleVersion: statutoryRule.version,
        employeeCount: itemsToCreate.length,
        totalGross: Number(totalGross.toFixed(2)),
        totalNet: Number(totalNet.toFixed(2)),
        issueCount: issues.length,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getRun(actor, savedRun.id);
  }

  private serializeRun<
    T extends {
      totalGross: Prisma.Decimal;
      totalTax: Prisma.Decimal;
      totalEmployeePension: Prisma.Decimal;
      totalEmployerPension: Prisma.Decimal;
      totalOtherDeductions: Prisma.Decimal;
      totalDeductions: Prisma.Decimal;
      totalNet: Prisma.Decimal;
    },
  >(run: T) {
    return {
      ...run,
      totalGross: Number(run.totalGross),
      totalTax: Number(run.totalTax),
      totalEmployeePension: Number(run.totalEmployeePension),
      totalEmployerPension: Number(run.totalEmployerPension),
      totalOtherDeductions: Number(run.totalOtherDeductions),
      totalDeductions: Number(run.totalDeductions),
      totalNet: Number(run.totalNet),
    };
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
