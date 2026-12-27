import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import {
  CreatePayrollPeriodDto,
  CreateSalaryStructureDto,
  CreateStatutoryRuleDto,
} from './dto/salaries.dto';
import { SalariesService } from './salaries.service';

@ApiTags('Salaries & Payroll Config')
@ApiBearerAuth()
@Controller('salaries')
export class SalariesController {
  constructor(private readonly salariesService: SalariesService) {}

  @Get('employees/:employeeId')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'Get salary structure history for an employee' })
  listEmployeeHistory(
    @CurrentUser() user: AuthUser,
    @Param('employeeId', new ParseUUIDPipe()) employeeId: string,
  ) {
    return this.salariesService.listEmployeeSalaryHistory(user, employeeId);
  }

  @Post('structures')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Create a new effective-dated salary structure for an employee' })
  createStructure(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSalaryStructureDto,
    @Req() req: Request,
  ) {
    return this.salariesService.createSalaryStructure(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('periods')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List payroll periods for the current organisation' })
  listPeriods(@CurrentUser() user: AuthUser) {
    return this.salariesService.listPayrollPeriods(user);
  }

  @Post('periods')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Create a payroll period' })
  createPeriod(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePayrollPeriodDto,
    @Req() req: Request,
  ) {
    return this.salariesService.createPayrollPeriod(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('statutory-rules')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List statutory rule versions for the current organisation' })
  listStatutoryRules(@CurrentUser() user: AuthUser) {
    return this.salariesService.listStatutoryRules(user);
  }

  @Post('statutory-rules')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Create a new effective-dated statutory rule version' })
  createStatutoryRule(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateStatutoryRuleDto,
    @Req() req: Request,
  ) {
    return this.salariesService.createStatutoryRule(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
