import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Search and filter append-only audit logs for the current organisation',
  })
  async list(
    @CurrentUser() user: AuthUser,
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('limit') limit?: string,
  ) {
    if (!user.organisationId) {
      throw new ForbiddenException('Organisation context is required');
    }

    const take = Math.min(Math.max(Number(limit) || 100, 1), 250);

    return this.prisma.auditLog.findMany({
      where: {
        organisationId: user.organisationId,
        ...(action ? { action: { contains: action.trim(), mode: 'insensitive' } } : {}),
        ...(resourceType ? { resourceType: resourceType.trim() } : {}),
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
