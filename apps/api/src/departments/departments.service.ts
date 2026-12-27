import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDepartmentDto,
  CreatePositionDto,
  UpdateDepartmentDto,
  UpdatePositionDto,
} from './dto/departments.dto';

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listDepartments(actor: AuthUser, includeArchived = true) {
    const orgId = this.requireOrganisationId(actor);
    return this.prisma.department.findMany({
      where: {
        organisationId: orgId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      include: {
        _count: { select: { employees: true, positions: true } },
      },
      orderBy: [{ isArchived: 'asc' }, { name: 'asc' }],
    });
  }

  async createDepartment(actor: AuthUser, dto: CreateDepartmentDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const name = dto.name.trim();

    const existing = await this.prisma.department.findUnique({
      where: { organisationId_name: { organisationId: orgId, name } },
    });
    if (existing) {
      throw new ConflictException('A department with this name already exists');
    }

    const department = await this.prisma.department.create({
      data: {
        organisationId: orgId,
        name,
        description: dto.description?.trim() || null,
      },
      include: { _count: { select: { employees: true, positions: true } } },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'DEPARTMENT_CREATED',
      resourceType: 'Department',
      resourceId: department.id,
      newValues: { name: department.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return department;
  }

  async updateDepartment(
    actor: AuthUser,
    departmentId: string,
    dto: UpdateDepartmentDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.findScopedDepartment(orgId, departmentId);

    if (dto.name && dto.name.trim() !== existing.name) {
      const duplicate = await this.prisma.department.findUnique({
        where: { organisationId_name: { organisationId: orgId, name: dto.name.trim() } },
      });
      if (duplicate) {
        throw new ConflictException('Another department with this name already exists');
      }
    }

    const updated = await this.prisma.department.update({
      where: { id: existing.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      },
      include: { _count: { select: { employees: true, positions: true } } },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'DEPARTMENT_UPDATED',
      resourceType: 'Department',
      resourceId: updated.id,
      previousValues: { name: existing.name },
      newValues: { name: updated.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async setDepartmentArchived(
    actor: AuthUser,
    departmentId: string,
    isArchived: boolean,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.findScopedDepartment(orgId, departmentId);

    const updated = await this.prisma.department.update({
      where: { id: existing.id },
      data: { isArchived },
      include: { _count: { select: { employees: true, positions: true } } },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: isArchived ? 'DEPARTMENT_ARCHIVED' : 'DEPARTMENT_REACTIVATED',
      resourceType: 'Department',
      resourceId: updated.id,
      previousValues: { isArchived: existing.isArchived },
      newValues: { isArchived },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async listPositions(actor: AuthUser, departmentId?: string) {
    const orgId = this.requireOrganisationId(actor);
    return this.prisma.position.findMany({
      where: {
        organisationId: orgId,
        ...(departmentId ? { departmentId } : {}),
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        _count: { select: { employees: true } },
      },
      orderBy: [{ isArchived: 'asc' }, { title: 'asc' }],
    });
  }

  async createPosition(actor: AuthUser, dto: CreatePositionDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const department = await this.findScopedDepartment(orgId, dto.departmentId);

    if (department.isArchived) {
      throw new BadRequestException('Cannot add positions to an archived department');
    }

    const title = dto.title.trim();
    const existing = await this.prisma.position.findUnique({
      where: {
        organisationId_departmentId_title: {
          organisationId: orgId,
          departmentId: department.id,
          title,
        },
      },
    });
    if (existing) {
      throw new ConflictException('This position already exists in the selected department');
    }

    const position = await this.prisma.position.create({
      data: {
        organisationId: orgId,
        departmentId: department.id,
        title,
        description: dto.description?.trim() || null,
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        _count: { select: { employees: true } },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'POSITION_CREATED',
      resourceType: 'Position',
      resourceId: position.id,
      newValues: { title: position.title, departmentId: department.id },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return position;
  }

  async updatePosition(
    actor: AuthUser,
    positionId: string,
    dto: UpdatePositionDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.prisma.position.findFirst({
      where: { id: positionId, organisationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Position not found in this organisation');
    }

    if (dto.departmentId) {
      const dept = await this.findScopedDepartment(orgId, dto.departmentId);
      if (dept.isArchived) {
        throw new BadRequestException('Cannot move a position into an archived department');
      }
    }

    const updated = await this.prisma.position.update({
      where: { id: existing.id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
      },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        _count: { select: { employees: true } },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'POSITION_UPDATED',
      resourceType: 'Position',
      resourceId: updated.id,
      previousValues: { title: existing.title, departmentId: existing.departmentId },
      newValues: { title: updated.title, departmentId: updated.departmentId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async setPositionArchived(
    actor: AuthUser,
    positionId: string,
    isArchived: boolean,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.prisma.position.findFirst({
      where: { id: positionId, organisationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Position not found in this organisation');
    }

    const updated = await this.prisma.position.update({
      where: { id: existing.id },
      data: { isArchived },
      include: {
        department: { select: { id: true, name: true, isArchived: true } },
        _count: { select: { employees: true } },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: isArchived ? 'POSITION_ARCHIVED' : 'POSITION_REACTIVATED',
      resourceType: 'Position',
      resourceId: updated.id,
      previousValues: { isArchived: existing.isArchived },
      newValues: { isArchived },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  private async findScopedDepartment(organisationId: string, departmentId: string) {
    const department = await this.prisma.department.findFirst({
      where: { id: departmentId, organisationId },
    });
    if (!department) {
      throw new NotFoundException('Department not found in this organisation');
    }
    return department;
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
