import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { UpdateUserRoleDto, UpdateUserStatusDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({ summary: 'List users within the current organisation' })
  list(@CurrentUser() user: AuthUser) {
    return this.usersService.listOrganisationUsers(user);
  }

  @Patch(':id/status')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({ summary: 'Activate or suspend a user account' })
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request,
  ) {
    return this.usersService.updateStatus(user, id, dto.status, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id/role')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN)
  @ApiOperation({ summary: 'Update a user role within the current organisation' })
  updateRole(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserRoleDto,
    @Req() req: Request,
  ) {
    return this.usersService.updateRole(user, id, dto.role, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
