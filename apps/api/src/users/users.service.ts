import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listOrganisationUsers(actor: AuthUser) {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }

    return this.prisma.user.findMany({
      where: { organisationId: actor.organisationId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateStatus(
    actor: AuthUser,
    targetUserId: string,
    status: UserStatus,
    meta: RequestMetadata,
  ) {
    if (status === UserStatus.PENDING_VERIFICATION) {
      throw new BadRequestException('Cannot manually revert a user to pending verification');
    }

    if (actor.id === targetUserId) {
      throw new BadRequestException('You cannot change your own account status');
    }

    const target = await this.findScopedUser(actor, targetUserId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: { status },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          status: true,
        },
      });

      if (status === UserStatus.SUSPENDED) {
        await tx.session.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return user;
    });

    await this.auditService.record({
      organisationId: target.organisationId,
      userId: actor.id,
      action: status === UserStatus.SUSPENDED ? 'USER_SUSPENDED' : 'USER_ACTIVATED',
      resourceType: 'User',
      resourceId: target.id,
      previousValues: { status: target.status },
      newValues: { status },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async updateRole(actor: AuthUser, targetUserId: string, role: Role, meta: RequestMetadata) {
    if (role === Role.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot assign Super Administrator role from an organisation');
    }

    if (actor.id === targetUserId) {
      throw new BadRequestException('You cannot change your own role');
    }

    const target = await this.findScopedUser(actor, targetUserId);

    if (target.role === Role.ORGANISATION_OWNER && actor.role !== Role.ORGANISATION_OWNER) {
      throw new ForbiddenException('Only an Organisation Owner can modify another owner role');
    }

    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data: { role },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
      },
    });

    await this.auditService.record({
      organisationId: target.organisationId,
      userId: actor.id,
      action: 'USER_ROLE_CHANGED',
      resourceType: 'User',
      resourceId: target.id,
      previousValues: { role: target.role },
      newValues: { role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  private async findScopedUser(actor: AuthUser, targetUserId: string) {
    if (!actor.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }

    const target = await this.prisma.user.findFirst({
      where: {
        id: targetUserId,
        organisationId: actor.organisationId,
      },
    });

    if (!target) {
      throw new NotFoundException('User not found in this organisation');
    }

    return target;
  }
}
