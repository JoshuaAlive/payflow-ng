import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalDecision,
  EmploymentStatus,
  NotificationType,
  PayrollRunStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdjustPayrollItemDto,
  ApprovePayrollRunDto,
  CancelPayrollRunDto,
  RejectPayrollRunDto,
} from './dto/payroll.dto';
import {
  PayeBandRule,
  PayrollCalculatorService,
  SalaryComponentInput,
} from './payroll-calculator.service';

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
    private readonly notificationsService?: NotificationsService,
  ) {}

  async listRuns(actor: AuthUser, status?: PayrollRunStatus) {
    const orgId = this.requireOrganisationId(actor);
    const runs = await this.prisma.payrollRun.findMany({
      where: {
        organisationId: orgId,
        ...(status ? { status } : {}),
      },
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
        approvedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return runs.map((run) => this.serializeRun(run));
  }

  async listPendingApprovals(actor: AuthUser) {
    return this.listRuns(actor, PayrollRunStatus.SUBMITTED);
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
        approvedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        approvals: {
          include: {
            reviewer: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
          orderBy: { decidedAt: 'desc' },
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
        adjustmentBonus: Number(item.adjustmentBonus),
        adjustmentDeduction: Number(item.adjustmentDeduction),
      })),
    };
  }

  async adjustItem(
    actor: AuthUser,
    runId: string,
    itemId: string,
    dto: AdjustPayrollItemDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);

    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
      include: { statutoryRule: true },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (
      run.status !== PayrollRunStatus.DRAFT &&
      run.status !== PayrollRunStatus.READY_FOR_REVIEW &&
      run.status !== PayrollRunStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Payroll run is ${run.status} and cannot be edited before approval.`,
      );
    }

    const item = await this.prisma.payrollItem.findFirst({
      where: { id: itemId, payrollRunId: run.id },
    });
    if (!item) {
      throw new NotFoundException('Payroll item not found in this run');
    }

    const storedInputs = item.calculationInputs as unknown as {
      basicSalary: number;
      components: SalaryComponentInput[];
    };

    const adjustmentBonus = dto.adjustmentBonus ?? Number(item.adjustmentBonus);
    const adjustmentDeduction = dto.adjustmentDeduction ?? Number(item.adjustmentDeduction);
    const adjustmentNote =
      dto.adjustmentNote !== undefined ? dto.adjustmentNote.trim() || null : item.adjustmentNote;

    const calc = this.calculator.calculate({
      basicSalary: storedInputs.basicSalary,
      components: storedInputs.components ?? [],
      statutoryRule: {
        id: run.statutoryRule.id,
        version: run.statutoryRule.version,
        name: run.statutoryRule.name,
        payeEnabled: run.statutoryRule.payeEnabled,
        payeBands: (run.statutoryRule.payeBands as unknown as PayeBandRule[]) ?? [],
        pensionEnabled: run.statutoryRule.pensionEnabled,
        employeePensionRate: Number(run.statutoryRule.employeePensionRate),
        employerPensionRate: Number(run.statutoryRule.employerPensionRate),
        roundingMode: run.statutoryRule.roundingMode,
      },
      attendanceBonus: adjustmentBonus,
      attendanceDeduction: adjustmentDeduction,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.payrollItem.update({
        where: { id: item.id },
        data: {
          basicSalary: new Prisma.Decimal(calc.basicSalary.toFixed(2)),
          totalAllowances: new Prisma.Decimal(calc.totalAllowances.toFixed(2)),
          grossSalary: new Prisma.Decimal(calc.grossSalary.toFixed(2)),
          payeTax: new Prisma.Decimal(calc.payeTax.toFixed(2)),
          employeePension: new Prisma.Decimal(calc.employeePension.toFixed(2)),
          employerPension: new Prisma.Decimal(calc.employerPension.toFixed(2)),
          otherDeductions: new Prisma.Decimal(calc.otherDeductions.toFixed(2)),
          totalDeductions: new Prisma.Decimal(calc.totalDeductions.toFixed(2)),
          netSalary: new Prisma.Decimal(calc.netSalary.toFixed(2)),
          adjustmentBonus: new Prisma.Decimal(adjustmentBonus.toFixed(2)),
          adjustmentDeduction: new Prisma.Decimal(adjustmentDeduction.toFixed(2)),
          adjustmentNote,
          earningsBreakdown: calc.earningsBreakdown as unknown as Prisma.InputJsonValue,
          deductionsBreakdown: calc.deductionsBreakdown as unknown as Prisma.InputJsonValue,
        },
      });

      const allItems = await tx.payrollItem.findMany({ where: { payrollRunId: run.id } });
      const totals = allItems.reduce(
        (acc, row) => ({
          totalGross: acc.totalGross + Number(row.grossSalary),
          totalTax: acc.totalTax + Number(row.payeTax),
          totalEmployeePension: acc.totalEmployeePension + Number(row.employeePension),
          totalEmployerPension: acc.totalEmployerPension + Number(row.employerPension),
          totalOtherDeductions: acc.totalOtherDeductions + Number(row.otherDeductions),
          totalDeductions: acc.totalDeductions + Number(row.totalDeductions),
          totalNet: acc.totalNet + Number(row.netSalary),
        }),
        {
          totalGross: 0,
          totalTax: 0,
          totalEmployeePension: 0,
          totalEmployerPension: 0,
          totalOtherDeductions: 0,
          totalDeductions: 0,
          totalNet: 0,
        },
      );

      await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          totalGross: new Prisma.Decimal(totals.totalGross.toFixed(2)),
          totalTax: new Prisma.Decimal(totals.totalTax.toFixed(2)),
          totalEmployeePension: new Prisma.Decimal(totals.totalEmployeePension.toFixed(2)),
          totalEmployerPension: new Prisma.Decimal(totals.totalEmployerPension.toFixed(2)),
          totalOtherDeductions: new Prisma.Decimal(totals.totalOtherDeductions.toFixed(2)),
          totalDeductions: new Prisma.Decimal(totals.totalDeductions.toFixed(2)),
          totalNet: new Prisma.Decimal(totals.totalNet.toFixed(2)),
        },
      });
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_ITEM_ADJUSTED',
      resourceType: 'PayrollItem',
      resourceId: item.id,
      previousValues: {
        adjustmentBonus: Number(item.adjustmentBonus),
        adjustmentDeduction: Number(item.adjustmentDeduction),
        netSalary: Number(item.netSalary),
      },
      newValues: {
        adjustmentBonus,
        adjustmentDeduction,
        adjustmentNote,
        netSalary: calc.netSalary,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getRun(actor, run.id);
  }

  async submitRun(actor: AuthUser, runId: string, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (
      run.status !== PayrollRunStatus.READY_FOR_REVIEW &&
      run.status !== PayrollRunStatus.DRAFT &&
      run.status !== PayrollRunStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Payroll run is currently ${run.status} and cannot be submitted.`,
      );
    }

    if (run.employeeCount === 0) {
      throw new BadRequestException('Cannot submit a payroll run with zero eligible employees.');
    }

    const issues = (run.calculationIssues as unknown as CalculationIssue[] | null) ?? [];
    if (issues.some((i) => i.blocking)) {
      throw new BadRequestException(
        'Resolve all blocking calculation issues before submitting payroll for approval.',
      );
    }

    const updated = await this.prisma.payrollRun.update({
      where: { id: run.id },
      data: {
        status: PayrollRunStatus.SUBMITTED,
        submittedAt: new Date(),
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_SUBMITTED',
      resourceType: 'PayrollRun',
      resourceId: run.id,
      previousValues: { status: run.status },
      newValues: {
        status: PayrollRunStatus.SUBMITTED,
        employeeCount: run.employeeCount,
        totalNet: Number(run.totalNet),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (this.notificationsService) {
      const approvers = await this.prisma.user.findMany({
        where: {
          organisationId: orgId,
          id: { not: actor.id },
          role: { in: [Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.MANAGER_APPROVER] },
        },
        select: { id: true },
      });
      await Promise.all(
        approvers.map((approver) =>
          this.notificationsService!.create({
            organisationId: orgId,
            userId: approver.id,
            type: NotificationType.PAYROLL,
            title: 'Payroll submitted for approval',
            message: `${actor.firstName} ${actor.lastName} submitted payroll for review (${run.employeeCount} employees).`,
          }),
        ),
      );
    }

    return this.getRun(actor, updated.id);
  }

  async approveRun(
    actor: AuthUser,
    runId: string,
    dto: ApprovePayrollRunDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (run.status !== PayrollRunStatus.SUBMITTED) {
      throw new BadRequestException(
        `Only submitted payroll runs can be approved. Current status: ${run.status}.`,
      );
    }

    if (run.preparedById === actor.id) {
      throw new ForbiddenException(
        'Separation of duties violation: the person who prepared this payroll cannot approve it.',
      );
    }

    const comment = dto.comment?.trim() || null;

    await this.prisma.$transaction([
      this.prisma.payrollRun.update({
        where: { id: run.id },
        data: {
          status: PayrollRunStatus.APPROVED,
          approvedById: actor.id,
          approvedAt: new Date(),
          rejectionReason: null,
          rejectedAt: null,
        },
      }),
      this.prisma.payrollApproval.create({
        data: {
          payrollRunId: run.id,
          reviewerId: actor.id,
          decision: ApprovalDecision.APPROVED,
          comment,
        },
      }),
    ]);

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_APPROVED',
      resourceType: 'PayrollRun',
      resourceId: run.id,
      previousValues: { status: run.status },
      newValues: {
        status: PayrollRunStatus.APPROVED,
        comment,
        totalNet: Number(run.totalNet),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (this.notificationsService) {
      await this.notificationsService.create({
        organisationId: orgId,
        userId: run.preparedById,
        type: NotificationType.PAYROLL,
        title: 'Payroll approved',
        message: `${actor.firstName} ${actor.lastName} approved the payroll run you prepared. It is now ready for payment.`,
      });
    }

    return this.getRun(actor, run.id);
  }

  async rejectRun(actor: AuthUser, runId: string, dto: RejectPayrollRunDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (run.status !== PayrollRunStatus.SUBMITTED) {
      throw new BadRequestException(
        `Only submitted payroll runs can be rejected. Current status: ${run.status}.`,
      );
    }

    if (run.preparedById === actor.id) {
      throw new ForbiddenException(
        'Separation of duties violation: the person who prepared this payroll cannot reject their own submission.',
      );
    }

    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('A rejection reason is required.');
    }

    await this.prisma.$transaction([
      this.prisma.payrollRun.update({
        where: { id: run.id },
        data: {
          status: PayrollRunStatus.REJECTED,
          rejectedAt: new Date(),
          rejectionReason: reason,
        },
      }),
      this.prisma.payrollApproval.create({
        data: {
          payrollRunId: run.id,
          reviewerId: actor.id,
          decision: ApprovalDecision.REJECTED,
          comment: reason,
        },
      }),
    ]);

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_REJECTED',
      resourceType: 'PayrollRun',
      resourceId: run.id,
      previousValues: { status: run.status },
      newValues: {
        status: PayrollRunStatus.REJECTED,
        reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    if (this.notificationsService) {
      await this.notificationsService.create({
        organisationId: orgId,
        userId: run.preparedById,
        type: NotificationType.PAYROLL,
        title: 'Payroll rejected',
        message: `${actor.firstName} ${actor.lastName} rejected the payroll run: ${reason}`,
      });
    }

    return this.getRun(actor, run.id);
  }

  async cancelRun(actor: AuthUser, runId: string, dto: CancelPayrollRunDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organisationId: orgId },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found in this organisation');
    }

    if (
      run.status !== PayrollRunStatus.DRAFT &&
      run.status !== PayrollRunStatus.READY_FOR_REVIEW &&
      run.status !== PayrollRunStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Payroll run is currently ${run.status} and cannot be cancelled.`,
      );
    }

    const updated = await this.prisma.payrollRun.update({
      where: { id: run.id },
      data: {
        status: PayrollRunStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationReason: dto.reason?.trim() || null,
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_CANCELLED',
      resourceType: 'PayrollRun',
      resourceId: run.id,
      previousValues: { status: run.status },
      newValues: {
        status: PayrollRunStatus.CANCELLED,
        reason: dto.reason?.trim() || null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getRun(actor, updated.id);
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
