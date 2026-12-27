import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EmploymentStatus, Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
  UpsertBankAccountDto,
} from './dto/employees.dto';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @Roles(
    Role.ORGANISATION_OWNER,
    Role.COMPANY_ADMIN,
    Role.HR_OFFICER,
    Role.PAYROLL_OFFICER,
    Role.MANAGER_APPROVER,
  )
  @ApiOperation({ summary: 'Search and filter employees in the current organisation' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: EmploymentStatus,
  ) {
    return this.employeesService.listEmployees(user, { search, departmentId, status });
  }

  @Get(':id')
  @Roles(
    Role.ORGANISATION_OWNER,
    Role.COMPANY_ADMIN,
    Role.HR_OFFICER,
    Role.PAYROLL_OFFICER,
    Role.MANAGER_APPROVER,
  )
  @ApiOperation({ summary: 'Get employee profile with masked bank account details' })
  get(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.employeesService.getEmployee(user, id);
  }

  @Post()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Register a new employee' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEmployeeDto, @Req() req: Request) {
    return this.employeesService.createEmployee(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Update employee details' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEmployeeDto,
    @Req() req: Request,
  ) {
    return this.employeesService.updateEmployee(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch(':id/status')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Update employee employment status' })
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEmployeeStatusDto,
    @Req() req: Request,
  ) {
    return this.employeesService.updateStatus(user, id, dto.employmentStatus, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Put(':id/bank-account')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Add or replace employee primary salary bank account (encrypted)' })
  upsertBankAccount(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpsertBankAccountDto,
    @Req() req: Request,
  ) {
    return this.employeesService.upsertBankAccount(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get(':id/bank-account/reveal')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Reveal decrypted primary bank account number (audited)' })
  revealBankAccount(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.employeesService.revealBankAccount(user, id, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post(':id/invite')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Send PayFlow account invitation to an employee' })
  invite(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.employeesService.inviteEmployee(user, id, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
