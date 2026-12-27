import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { DepartmentsService } from './departments.service';
import {
  CreateDepartmentDto,
  CreatePositionDto,
  UpdateDepartmentDto,
  UpdatePositionDto,
} from './dto/departments.dto';

@ApiTags('Departments & Positions')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Get()
  @Roles(
    Role.ORGANISATION_OWNER,
    Role.COMPANY_ADMIN,
    Role.HR_OFFICER,
    Role.PAYROLL_OFFICER,
    Role.MANAGER_APPROVER,
  )
  @ApiOperation({ summary: 'List departments in the current organisation' })
  list(@CurrentUser() user: AuthUser, @Query('includeArchived') includeArchived?: string) {
    return this.departmentsService.listDepartments(user, includeArchived !== 'false');
  }

  @Post()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Create a department' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDepartmentDto, @Req() req: Request) {
    return this.departmentsService.createDepartment(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Update a department' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDepartmentDto,
    @Req() req: Request,
  ) {
    return this.departmentsService.updateDepartment(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id/archive')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Archive a department' })
  archive(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.departmentsService.setDepartmentArchived(user, id, true, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id/reactivate')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Reactivate an archived department' })
  reactivate(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.departmentsService.setDepartmentArchived(user, id, false, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('positions')
  @Roles(
    Role.ORGANISATION_OWNER,
    Role.COMPANY_ADMIN,
    Role.HR_OFFICER,
    Role.PAYROLL_OFFICER,
    Role.MANAGER_APPROVER,
  )
  @ApiOperation({ summary: 'List job positions in the current organisation' })
  listPositions(@CurrentUser() user: AuthUser, @Query('departmentId') departmentId?: string) {
    return this.departmentsService.listPositions(user, departmentId);
  }

  @Post('positions')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Create a job position' })
  createPosition(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePositionDto,
    @Req() req: Request,
  ) {
    return this.departmentsService.createPosition(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('positions/:id')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Update a job position' })
  updatePosition(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePositionDto,
    @Req() req: Request,
  ) {
    return this.departmentsService.updatePosition(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('positions/:id/archive')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Archive a job position' })
  archivePosition(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.departmentsService.setPositionArchived(user, id, true, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
