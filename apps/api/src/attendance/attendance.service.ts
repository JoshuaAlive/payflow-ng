import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceStatus, LeaveStatus, NotificationType, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateLeaveRequestDto,
  RecordAttendanceDto,
  ReviewLeaveRequestDto,
} from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listMyAttendance(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { organisationId: orgId, OR: [{ userId: actor.id }, { email: actor.email }] },
    });
    if (!employee) {
      return [];
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: { organisationId: orgId, employeeId: employee.id },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    return records.map((r) => ({ ...r, overtimeHours: Number(r.overtimeHours) }));
  }

  async listAttendance(actor: AuthUser, employeeId?: string) {
    const orgId = this.requireOrganisationId(actor);
    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        organisationId: orgId,
        ...(employeeId ? { employeeId } : {}),
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    return records.map((r) => ({ ...r, overtimeHours: Number(r.overtimeHours) }));
  }

  async recordAttendance(actor: AuthUser, dto: RecordAttendanceDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const date = new Date(dto.date);
    const record = await this.prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId: employee.id, date } },
      update: {
        clockIn: dto.clockIn ?? null,
        clockOut: dto.clockOut ?? null,
        overtimeHours: new Prisma.Decimal((dto.overtimeHours ?? 0).toFixed(2)),
        status: dto.status ?? AttendanceStatus.PRESENT,
        notes: dto.notes?.trim() || null,
      },
      create: {
        organisationId: orgId,
        employeeId: employee.id,
        date,
        clockIn: dto.clockIn ?? null,
        clockOut: dto.clockOut ?? null,
        overtimeHours: new Prisma.Decimal((dto.overtimeHours ?? 0).toFixed(2)),
        status: dto.status ?? AttendanceStatus.PRESENT,
        notes: dto.notes?.trim() || null,
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'ATTENDANCE_RECORDED',
      resourceType: 'AttendanceRecord',
      resourceId: record.id,
      newValues: { employeeId: employee.id, date: dto.date, status: record.status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { ...record, overtimeHours: Number(record.overtimeHours) };
  }

  async listMyLeaveRequests(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const employee = await this.prisma.employee.findFirst({
      where: { organisationId: orgId, OR: [{ userId: actor.id }, { email: actor.email }] },
    });
    if (!employee) {
      return [];
    }

    return this.prisma.leaveRequest.findMany({
      where: { organisationId: orgId, employeeId: employee.id },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
        reviewedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listLeaveRequests(actor: AuthUser, status?: LeaveStatus) {
    const orgId = this.requireOrganisationId(actor);
    return this.prisma.leaveRequest.findMany({
      where: {
        organisationId: orgId,
        ...(status ? { status } : {}),
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
        reviewedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createLeaveRequest(actor: AuthUser, dto: CreateLeaveRequestDto, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate > endDate) {
      throw new BadRequestException('Leave start date cannot be after end date');
    }

    let employeeId = dto.employeeId;
    if (!employeeId) {
      const ownEmployee = await this.prisma.employee.findFirst({
        where: { organisationId: orgId, OR: [{ userId: actor.id }, { email: actor.email }] },
      });
      if (!ownEmployee) {
        throw new BadRequestException('Please select an employee for this leave request');
      }
      employeeId = ownEmployee.id;
    }

    const employee = await this.prisma.employee.findFirst({
      where: { id: employeeId, organisationId: orgId },
    });
    if (!employee) {
      throw new NotFoundException('Employee not found in this organisation');
    }

    const leave = await this.prisma.leaveRequest.create({
      data: {
        organisationId: orgId,
        employeeId: employee.id,
        leaveType: dto.leaveType,
        startDate,
        endDate,
        reason: dto.reason.trim(),
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'LEAVE_REQUEST_CREATED',
      resourceType: 'LeaveRequest',
      resourceId: leave.id,
      newValues: { employeeId: employee.id, leaveType: dto.leaveType, startDate: dto.startDate },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return leave;
  }

  async reviewLeaveRequest(
    actor: AuthUser,
    leaveId: string,
    dto: ReviewLeaveRequestDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    if (dto.status !== LeaveStatus.APPROVED && dto.status !== LeaveStatus.REJECTED) {
      throw new BadRequestException('Review status must be APPROVED or REJECTED');
    }

    const existing = await this.prisma.leaveRequest.findFirst({
      where: { id: leaveId, organisationId: orgId },
      include: { employee: true },
    });
    if (!existing) {
      throw new NotFoundException('Leave request not found in this organisation');
    }

    if (existing.status !== LeaveStatus.PENDING) {
      throw new BadRequestException('Only pending leave requests can be reviewed');
    }

    const updated = await this.prisma.leaveRequest.update({
      where: { id: existing.id },
      data: {
        status: dto.status,
        reviewedById: actor.id,
        reviewNote: dto.reviewNote?.trim() || null,
        reviewedAt: new Date(),
      },
      include: {
        employee: {
          select: { id: true, employeeNumber: true, firstName: true, lastName: true },
        },
        reviewedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (existing.employee.userId) {
      await this.notificationsService.create({
        organisationId: orgId,
        userId: existing.employee.userId,
        type: NotificationType.LEAVE,
        title: `Leave request ${dto.status.toLowerCase()}`,
        message: `Your ${existing.leaveType.toLowerCase()} leave request has been ${dto.status.toLowerCase()}.`,
      });
    }

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: dto.status === LeaveStatus.APPROVED ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      resourceType: 'LeaveRequest',
      resourceId: existing.id,
      previousValues: { status: existing.status },
      newValues: { status: dto.status, reviewNote: dto.reviewNote?.trim() || null },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }
    return actor.organisationId;
  }
}
