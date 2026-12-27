import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ComponentCategory, ComponentRecurrence, Prisma, RoundingMode } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePayrollPeriodDto,
  CreateSalaryStructureDto,
  CreateStatutoryRuleDto,
} from './dto/salaries.dto';

@Injectable()
export class SalariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listEmployeeSalaryHistory(actor: AuthUser, employeeId: string) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const structures = await this.prisma.salaryStructure.findMany({
      where: { organisationId: orgId, employeeId: employee.id },
      include: { components: { orderBy: [{ category: 'asc' }, { name: 'asc' }] } },
      orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
    });

    return structures.map((s) => this.withTotals(s));
  }

  async createSalaryStructure(
    actor: AuthUser,
    dto: CreateSalaryStructureDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const effectiveFrom = new Date(dto.effectiveFrom);
    const previousEndDate = new Date(effectiveFrom.getTime() - 86_400_000);

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.salaryStructure.updateMany({
        where: { employeeId: employee.id, organisationId: orgId, isActive: true },
        data: { isActive: false, effectiveTo: previousEndDate },
      });

      return tx.salaryStructure.create({
        data: {
          organisationId: orgId,
          employeeId: employee.id,
          basicSalary: new Prisma.Decimal(dto.basicSalary.toFixed(2)),
          effectiveFrom,
          isActive: true,
          notes: dto.notes?.trim() || null,
          components: {
            create: (dto.components ?? []).map((comp) => ({
              name: comp.name.trim(),
              category: comp.category,
              recurrence: comp.recurrence ?? ComponentRecurrence.RECURRING,
              amount: new Prisma.Decimal(comp.amount.toFixed(2)),
              isTaxable: comp.isTaxable ?? comp.category === ComponentCategory.EARNING,
              isPensionable: comp.isPensionable ?? false,
            })),
          },
        },
        include: { components: { orderBy: [{ category: 'asc' }, { name: 'asc' }] } },
      });
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'SALARY_STRUCTURE_CREATED',
      resourceType: 'SalaryStructure',
      resourceId: created.id,
      newValues: {
        employeeId: employee.id,
        basicSalary: dto.basicSalary,
        effectiveFrom: dto.effectiveFrom,
        componentCount: dto.components?.length ?? 0,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.withTotals(created);
  }

  async listPayrollPeriods(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    return this.prisma.payrollPeriod.findMany({
      where: { organisationId: orgId },
      orderBy: { startDate: 'desc' },
    });
  }

  async createPayrollPeriod(actor: AuthUser, dto: CreatePayrollPeriodDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    const payDate = new Date(dto.payDate);

    if (startDate >= endDate) {
      throw new BadRequestException('Period start date must be before end date');
    }

    const name = dto.name.trim();
    const existing = await this.prisma.payrollPeriod.findUnique({
      where: { organisationId_name: { organisationId: orgId, name } },
    });
    if (existing) {
      throw new ConflictException('A payroll period with this name already exists');
    }

    const period = await this.prisma.payrollPeriod.create({
      data: {
        organisationId: orgId,
        name,
        startDate,
        endDate,
        payDate,
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'PAYROLL_PERIOD_CREATED',
      resourceType: 'PayrollPeriod',
      resourceId: period.id,
      newValues: { name: period.name, startDate: dto.startDate, endDate: dto.endDate },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return period;
  }

  async listStatutoryRules(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    return this.prisma.statutoryRuleVersion.findMany({
      where: { organisationId: orgId },
      orderBy: [{ isActive: 'desc' }, { version: 'desc' }],
    });
  }

  async createStatutoryRule(actor: AuthUser, dto: CreateStatutoryRuleDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    if (!dto.payeBands || dto.payeBands.length === 0) {
      throw new BadRequestException('At least one PAYE tax band must be provided');
    }

    const effectiveFrom = new Date(dto.effectiveFrom);
    const previousEndDate = new Date(effectiveFrom.getTime() - 86_400_000);

    const rule = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.statutoryRuleVersion.findFirst({
        where: { organisationId: orgId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      await tx.statutoryRuleVersion.updateMany({
        where: { organisationId: orgId, isActive: true },
        data: { isActive: false, effectiveTo: previousEndDate },
      });

      return tx.statutoryRuleVersion.create({
        data: {
          organisationId: orgId,
          version: nextVersion,
          name: dto.name.trim(),
          effectiveFrom,
          isActive: true,
          payeEnabled: dto.payeEnabled ?? true,
          payeBands: dto.payeBands.map((b) => ({
            upTo: b.upTo ?? null,
            rate: b.rate,
          })),
          pensionEnabled: dto.pensionEnabled ?? true,
          employeePensionRate: new Prisma.Decimal((dto.employeePensionRate ?? 8).toFixed(2)),
          employerPensionRate: new Prisma.Decimal((dto.employerPensionRate ?? 10).toFixed(2)),
          roundingMode: dto.roundingMode ?? RoundingMode.HALF_UP,
          notes: dto.notes?.trim() || null,
        },
      });
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'STATUTORY_RULE_VERSION_CREATED',
      resourceType: 'StatutoryRuleVersion',
      resourceId: rule.id,
      newValues: {
        version: rule.version,
        name: rule.name,
        effectiveFrom: dto.effectiveFrom,
        employeePensionRate: rule.employeePensionRate.toString(),
        employerPensionRate: rule.employerPensionRate.toString(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return rule;
  }

  private withTotals<
    T extends {
      basicSalary: Prisma.Decimal;
      components: Array<{ category: ComponentCategory; amount: Prisma.Decimal }>;
    },
  >(structure: T) {
    const basic = Number(structure.basicSalary);
    let totalAllowances = 0;
    let totalDeductions = 0;

    for (const comp of structure.components) {
      if (comp.category === ComponentCategory.EARNING) {
        totalAllowances += Number(comp.amount);
      } else {
        totalDeductions += Number(comp.amount);
      }
    }

    const grossSalary = Number((basic + totalAllowances).toFixed(2));
    const configuredNetPreview = Number((grossSalary - totalDeductions).toFixed(2));

    return {
      ...structure,
      basicSalary: basic,
      components: structure.components.map((c) => ({ ...c, amount: Number(c.amount) })),
      summary: {
        basicSalary: basic,
        totalAllowances: Number(totalAllowances.toFixed(2)),
        totalDeductions: Number(totalDeductions.toFixed(2)),
        grossSalary,
        configuredNetPreview,
      },
    };
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
